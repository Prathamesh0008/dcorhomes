"use client";

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Download, ImageIcon, Plus, Search } from 'lucide-react';
import {
  catalogueChanged, catalogueImage, catalogueMutation, catalogueRequest, CatalogueRequestError, matchesDesign, notifyCurtainCatalogueChanged, type CatalogueDesign,
} from '@/lib/design-catalogue';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import DesignEditor, { type DesignEditorOptions, type DraftSource } from './DesignEditor';
import { control, CurtainDisplayId, DesignImage, dialogClass, primary, secondary, useCatalogueDialog } from './controls';
import DesignSaveConfirmation from './DesignSaveConfirmation';

const DesignExportModal = dynamic(() => import('./DesignExportModal'));

function DesignPreview({ item, close }: { item: CatalogueDesign; close: () => void }) {
  const ref = useCatalogueDialog();
  const title = useId();
  return <dialog ref={ref} className={dialogClass} aria-labelledby={title} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="p-5">
      <h3 id={title} className="break-words text-lg font-medium">{item.name}</h3>
      <CurtainDisplayId value={item.displayId}/>
      <p className="mt-1 text-sm text-[#516458]">{item.room} · {item.preview === 'reference' ? 'Room reference' : 'Room visualization'}</p>
      <div className="relative mt-4 grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-[#F5F6F2]">
        <span className="text-sm text-[#516458]">Room preview unavailable</span>
        <DesignImage src={catalogueImage(item.id)} alt={item.room} className="absolute inset-0 h-full w-full bg-[#F5F6F2] object-contain"/>
      </div>
      {item.description && <p className="mt-4 whitespace-pre-wrap break-words text-sm">{item.description}</p>}
      <dl className="mt-4 space-y-2 text-sm">
        {item.fabrics.map(fabric => <div key={fabric.label}>
          <dt className="font-medium">{fabric.label}</dt>
          <dd>{[fabric.fabric, fabric.shade, fabric.pattern].filter(Boolean).join(' · ')}</dd>
        </div>)}
        {item.details.map(detail => <div key={detail.label}><dt className="font-medium">{detail.label}</dt><dd>{detail.value}</dd></div>)}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={secondary} onClick={close}>Close</button>
        <Link prefetch={false} className={secondary} href={'/studio?catalogue=' + item.id}>Reopen in Studio</Link>
      </div>
    </div>
  </dialog>;
}

export default function DesignCatalogue({ records, drafts }: { records: FabricRecord[]; drafts?: DraftSource }) {
  const title = useId();
  const request = useRef<AbortController | null>(null);
  const removing = useRef(false);
  const [entries, setEntries] = useState<CatalogueDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [message, setMessage] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<DesignEditorOptions | null>(null);
  const [preview, setPreview] = useState<CatalogueDesign | null>(null);
  const [saved, setSaved] = useState<CatalogueDesign | null>(null);
  const [exportIds, setExportIds] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const visible = entries.filter(item => matchesDesign(item, query));
  const selection = entries.filter(item => selected.has(item.id));

  const reload = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError('');
    try {
      const items = await catalogueRequest<CatalogueDesign[]>('', { signal: controller.signal });
      if (controller.signal.aborted) return;
      setEntries(items);
      setSignedOut(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      const out = error instanceof CatalogueRequestError && error.status === 401;
      setSignedOut(out);
      if (out) {
        setEntries([]);
        setSelected(new Set());
        setExportIds(null);
      } else setLoadError(error instanceof Error ? error.message : 'Could not load the catalogue.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void reload();
    const change = (event: Event) => {
      const item: CatalogueDesign = (event as CustomEvent<CatalogueDesign>).detail;
      setEntries(previous => {
        if (previous.some(entry => entry.id === item.id)) return previous.map(entry => entry.id === item.id ? item : entry);
        return [item, ...previous];
      });
      if (request.current) void reload();
    };
    window.addEventListener(catalogueChanged, change);
    return () => {
      request.current?.abort();
      window.removeEventListener(catalogueChanged, change);
    };
  }, [reload]);

  async function remove(item: CatalogueDesign) {
    if (removing.current || !window.confirm(`Remove “${item.name}” from your catalogue?`)) return;
    removing.current = true;
    setBusy(true);
    setMessage('');
    setMutationError('');
    try {
      await catalogueMutation('DELETE', { revision: item.revision }, '/' + item.id);
      notifyCurtainCatalogueChanged();
      setEntries(previous => previous.filter(entry => entry.id !== item.id));
      setSelected(previous => {
        const next = new Set(previous);
        next.delete(item.id);
        return next;
      });
      if (request.current) void reload();
      setMessage('Design removed.');
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : 'Could not remove the design. Try again.');
    } finally {
      removing.current = false;
      setBusy(false);
    }
  }

  const startEdit = (options: DesignEditorOptions) => {
    setMessage('');
    setMutationError('');
    setEditor(options);
  };

  return <section aria-labelledby={title} className="mb-8 min-w-0 space-y-4 rounded-xl border border-[#DFE4DA] bg-white p-4 text-[#20372E] sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 id={title} className="text-xl font-medium">Design Catalogue</h2>
      {!signedOut && <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => startEdit({})} className={primary} disabled={busy}><Plus size={16}/>Add Design</button>
        <button type="button" onClick={() => setExportIds(selection.map(item => item.id))} className={secondary} disabled={busy}><Download size={16}/>Export Designs</button>
      </div>}
    </header>
    {signedOut && <p className="text-sm"><Link href="/admin/login?returnTo=designs" className="underline">Sign in</Link> to access your private design catalogue.</p>}
    {loading && <p role="status" className="text-sm">Loading designs…</p>}
    {loadError && <p role="alert" className="text-sm text-red-800">{loadError} <button type="button" className="underline" onClick={() => void reload()}>Retry</button></p>}
    {mutationError && <p role="alert" className="text-sm text-red-800">{mutationError} <button type="button" className="underline" onClick={() => void reload()}>Reload catalogue</button></p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {!signedOut && !loading && !loadError && !entries.length && <p className="text-sm text-[#516458]">No designs added to your catalogue yet.</p>}
    {entries.length > 0 && <>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block min-w-0 flex-1 basis-44"><span className="sr-only">Search designs</span><Search size={16} className="absolute left-3 top-3.5 text-[#738377]"/>
          <input className={control + ' !mt-0 pl-10'} placeholder="Search designs" value={query} onChange={event => setQuery(event.target.value)}/>
        </label>
        <span aria-live="polite" className="text-sm">{selection.length} selected</span>
        <button type="button" className={secondary} onClick={() => setSelected(new Set(entries.map(item => item.id)))}>Select All</button>
        <button type="button" className={secondary} disabled={!selection.length} onClick={() => setSelected(new Set())}>Deselect All</button>
      </div>
      {!visible.length && <p className="text-sm text-[#516458]">No designs match your search.</p>}
      <div className="grid max-h-[70dvh] gap-3 overflow-y-auto sm:grid-cols-2 2xl:grid-cols-3">
        {visible.map(item => <article key={item.id} className="min-w-0 overflow-hidden rounded-lg border border-[#DFE4DA]">
          <div className="relative grid aspect-[16/10] place-items-center overflow-hidden bg-[#F5F6F2]">
            <ImageIcon className="text-[#738377]" aria-hidden="true"/>
            <DesignImage src={catalogueImage(item.id, true)} alt="" className="absolute inset-0 h-full w-full object-contain"/>
          </div>
          <div className="p-3">
            <label className="flex items-start gap-2 font-medium">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[#20372E]" checked={selected.has(item.id)} onChange={event => {
                const checked = event.target.checked;
                setSelected(previous => {
                  const next = new Set(previous);
                  if (checked) next.add(item.id);
                  else next.delete(item.id);
                  return next;
                });
              }}/>
              <span className="min-w-0 break-words">{item.name}</span>
            </label>
            <CurtainDisplayId value={item.displayId}/>
            <p className="mt-1 text-xs text-[#516458]">{item.room} · {new Date(item.createdAt).toLocaleDateString('en-IN')}</p>
            {item.description && <p className="mt-2 line-clamp-2 break-words text-sm">{item.description}</p>}
            <div className="mt-3 flex flex-wrap gap-x-4 text-sm">
              <button type="button" className="min-h-11 underline" onClick={() => setPreview(item)}>Preview</button>
              <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => startEdit({ item, action: 'edit' })}>Edit</button>
              <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => startEdit({ item, action: 'duplicate' })}>Duplicate</button>
              <button type="button" className="min-h-11 underline" onClick={() => setExportIds([item.id])}>Export</button>
              <button type="button" className="min-h-11 text-red-800 underline" disabled={busy} onClick={() => void remove(item)}>Remove</button>
            </div>
          </div>
        </article>)}
      </div>
    </>}
    {editor && <DesignEditor options={editor} records={records} drafts={drafts} close={() => setEditor(null)} onSaved={(item, status) => {
      setEditor(null);
      setQuery('');
      setMessage(status);
      setSaved(item);
    }}/>}
    {saved && <DesignSaveConfirmation item={{ ...saved, image: catalogueImage(saved.id, true) }} close={() => setSaved(null)}/>}
    {preview && <DesignPreview item={preview} close={() => setPreview(null)}/>}
    {exportIds && <DesignExportModal entries={entries} initial={exportIds} records={records} drafts={drafts} loading={loading} loadError={loadError} reload={() => void reload()} close={() => setExportIds(null)}/>}
  </section>;
}
