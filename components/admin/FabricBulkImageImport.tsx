'use client';
import { useEffect, useRef, useState } from 'react';
import { useAdminData } from './AdminData';
import { isLibraryFabricImage } from '@/lib/admin-fabric-form';
import schema from '@/lib/curtains/supplier-catalogue.schema.json';
import productCopy from '@/data/catalogue/library-product-copy.json';
import { dialogClass, useCatalogueDialog } from '@/components/design-catalogue/controls';

type Image = { path: string; original: string; name: string };
type Library = Record<'Curtains' | 'Sheer', Image[]>;
type Row = Image & { id: string; group: keyof Library; name: string; category: string; description: string; sku: string; source: 'demo' | 'supplier'; headings: string[]; selected: boolean; result?: string; saved?: boolean };
const headingOptions = schema.items.properties.compatibleHeadingStyles.items.enum as string[];
const control = 'w-full min-w-0 rounded-lg border border-[#DFE4DA] bg-white p-2 text-sm';
const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-[#20372E] px-4 text-sm text-white disabled:opacity-50';
const copyByFile: Record<string, { name: string; description: string }> = productCopy;
const categoriesUrl = '/api/admin/fabric-import?action=categories';
function imageId(original: string) {
  return 'library-' + original.replace(/^\/images\//, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '').slice(0, 52);
}
function PublishedConfirmation({ count, close }: { count: number; close: () => void }) {
  const dialog = useCatalogueDialog();
  return <dialog ref={dialog} className={dialogClass + ' sm:max-w-sm'} aria-labelledby="fabric-library-published"
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="space-y-4 p-5">
      <h2 id="fabric-library-published" className="m-0 text-lg font-medium">Fabrics Saved and Published Successfully!</h2>
      <p className="text-sm">{count} new {count === 1 ? 'fabric is' : 'fabrics are'} available on the public Fabrics page.</p>
      <button type="button" className={primary} autoFocus onClick={close}>View Catalogue</button>
    </div>
  </dialog>;
}

async function ensureCurtainsCategory() {
  async function exists() {
    const response = await fetch(categoriesUrl, { cache: 'no-store' });
    if (!response.ok) throw Error('Unable to verify the Curtains category.');
    const categories: { id: string; name: string; active?: boolean }[] = await response.json();
    return categories.some(category => category.name.trim().toLowerCase() === 'curtains' && category.active !== false);
  }
  if (await exists()) return;
  const response = await fetch('/api/admin/fabric-import?action=create-category', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Curtains', confirm: true }),
  });
  if (response.ok || response.status === 409 && await exists()) return;
  const body = await response.json().catch(() => null);
  throw Error(body?.error || 'Unable to create the Curtains category.');
}

export default function FabricBulkImageImport({ close, existingIds, refresh }: { close: () => void; existingIds: string[]; refresh: () => Promise<void> }) {
  const admin = useAdminData();
  const [rows, setRows] = useState<Row[]>([]);
  const [group, setGroup] = useState<keyof Library>('Curtains');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmed, setConfirmed] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let mounted = true;
    void admin.read<Library>('/api/admin/fabric-library', 60000).then(library => {
      if (!mounted) return;
      const next = (['Curtains', 'Sheer'] as const).flatMap(group => library[group].filter(image => isLibraryFabricImage(image.path)).map(image => {
        const id = imageId(image.original);
        const filename = image.original.split('/').pop() ?? '';
        const copy = copyByFile[filename];
        return { ...image, id, group, category: group, name: copy?.name ?? '', description: copy?.description ?? '',
          sku: 'DCOR-DEMO-' + id.slice('library-'.length).toUpperCase(), source: 'demo' as const, headings: [], selected: false };
      }));
      setRows(next);
    }).catch(error => { if (mounted) setMessage(error instanceof Error ? error.message : 'Unable to load images.'); }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [admin]);
  const unavailable = (row: Row) => !!row.saved || existingIds.includes(row.id);
  const selected = rows.filter(row => row.selected && !unavailable(row));
  const update = (id: string, change: Partial<Row>) => setRows(old => old.map(row => row.id === id ? { ...row, ...change } : row));
  async function save() {
    if (lock.current || !selected.length) return;
    if (new Set(selected.map(row => row.id)).size !== selected.length) { setMessage('Some image filenames generate the same ID. Import those separately.'); return; }
    if (selected.some(row => row.name.trim().length < 2 || !row.category.trim() || !row.description.trim() || !row.sku.trim())) { setMessage('Complete the name, category, description and SKU for every selected image.'); return; }
    if (new Set(selected.map(row => row.sku.trim().toLowerCase())).size !== selected.length) { setMessage('Use a different SKU for each selected fabric.'); return; }
    if (!window.confirm(`Save and publish ${selected.length} new fabrics to the public Fabrics page?`)) return;
    lock.current = true; setBusy(true); setMessage('');
    let savedCount = 0, publishedCount = 0;
    try {
      if (selected.some(row => row.category.trim().toLowerCase() === 'curtains')) await ensureCurtainsCategory();
      for (const row of selected) {
        try {
          const payload = { id: row.id, slug: row.id, name: row.name.trim(), category: row.category.trim(), description: row.description.trim(), source: row.source, sku: row.sku.trim(), usage: [row.group === 'Sheer' ? 'sheer' : 'main'], compatibleHeadingStyles: row.headings, images: [row.path], active: true };
          const response = await fetch('/api/admin/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'fabric', id: row.id, name: payload.name, payload, revision: 0, editor: 'basic' }) });
          const data = await response.json().catch(() => null);
          if (!response.ok || data?.success !== true || data.item?.id !== row.id) throw Error(data?.error || 'Save could not be confirmed. Reload records before retrying.');
          savedCount++;
          if (data.item.status === 'published') publishedCount++;
          update(row.id, { saved: true, selected: false, result: data.item.status === 'published' ? 'Published successfully' : 'Saved; publication not confirmed' });
        } catch (error) { update(row.id, { result: error instanceof Error ? error.message : 'Save failed' }); }
      }
      setMessage(`${publishedCount} of ${selected.length} fabrics published. Review individual results below.`);
      if (savedCount) {
        try { await refresh(); }
        catch { setMessage(`${publishedCount} publications confirmed. Reload the catalogue to refresh the listing.`); }
      }
      if (publishedCount === selected.length) setConfirmed(publishedCount);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to prepare the image import.');
    } finally { lock.current = false; setBusy(false); }
  }
  return <section className="space-y-4 rounded-xl border border-[#DFE4DA] bg-white p-5" aria-label="Import from images">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="m-0 text-xl">Import From Images</h2><button type="button" className={button} disabled={busy} onClick={close}>Close</button></div>
    <p className="text-sm text-muted">Select photos and confirm product details before publishing. Use demo for illustrative fabrics; supplier details must be verified.</p>
    <div className="flex flex-wrap gap-2">{(['Curtains','Sheer'] as const).map(value => <button type="button" key={value} className={group === value ? primary : button} aria-pressed={group === value} onClick={() => setGroup(value)}>{value} ({rows.filter(row => row.group === value).length})</button>)}<button type="button" className={button} disabled={busy || loading} onClick={() => setRows(old => old.map(row => ({ ...row, selected: !unavailable(row) })))}>Select all</button><button type="button" className={button} disabled={busy} onClick={() => setRows(old => old.map(row => ({ ...row, selected: false })))}>Clear selection</button></div>
    {loading && <p role="status">Loading images…</p>}{message && <p role="status" className="text-sm">{message}</p>}
    <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">{rows.filter(row => row.group === group).map(row => <article key={row.id} className="min-w-0 space-y-2 overflow-hidden rounded-lg border border-[#DFE4DA] p-3">
      <img src={row.path} alt={row.name} className="aspect-[4/3] w-full object-cover" loading="lazy"/>
      <label className="flex gap-2 text-sm"><input type="checkbox" disabled={unavailable(row)} checked={row.selected && !unavailable(row)} onChange={event => update(row.id,{selected:event.target.checked})}/>{row.original.split('/').pop()}</label>
      {unavailable(row) ? <p className="text-sm">{row.result || 'Already in catalogue'}</p> : row.selected && <div className="space-y-2">
      {(['name','category','sku','description'] as const).map(key => <label key={key} className="block text-xs capitalize">{key}{key === 'description' ? <textarea className={control} value={row[key]} onChange={event => update(row.id,{[key]:event.target.value})}/> : <input className={control} value={row[key]} onChange={event => update(row.id,{[key]:event.target.value})}/>}</label>)}
      <label className="block text-xs">Source<select className={control} value={row.source} onChange={event => update(row.id,{source:event.target.value as Row['source']})}><option value="demo">Demo</option><option value="supplier">Supplier</option></select></label>
      <p className="text-xs">Compatible heading styles</p>{headingOptions.map(style => <label key={style} className="flex gap-2 text-xs"><input type="checkbox" checked={row.headings.includes(style)} onChange={event => update(row.id,{headings:event.target.checked ? [...row.headings,style] : row.headings.filter(value => value !== style)})}/>{style}</label>)}
      {row.result && <p role="alert" className="text-sm text-[#99463b]">{row.result}</p>}</div>}
    </article>)}</fieldset>
    <button type="button" className={primary} disabled={busy || !selected.length} onClick={() => void save()}>{busy ? 'Saving…' : `Save and publish ${selected.length} fabrics`}</button>
    {confirmed > 0 && <PublishedConfirmation count={confirmed} close={close}/>}
  </section>;
}
