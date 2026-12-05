// components\admin\FabricCatalogue.tsx
"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, Search, RefreshCw, Download, Layers3, FileEdit, BookOpen, ImageIcon, MoreHorizontal, ArrowLeft, FileSpreadsheet, Trash2 } from 'lucide-react';
import schema from '@/lib/curtains/supplier-catalogue.schema.json';
import dynamic from 'next/dynamic';
import { useAdminData } from './AdminData';
import { CardsSkeleton, StatSkeleton } from './AdminSkeleton';
import { AdminPagination, adminPageSize } from './AdminPagination';
import type { FabricList, FabricListItem as Item } from '@/lib/admin-draft-list';
import { draftImageName, fabricImagePaths, imagePaths, mapFabricImagePaths } from '@/lib/fabric-images';
import { uploadFabricImage } from '@/lib/fabric-image-upload';
import { approvedImagePath, fabricPreviewImage, importedFabricShade, newFabricData } from '@/lib/fabric-import';
import type { FabricImportEditor } from './FabricImport';
import FabricImages, { type SelectedFabricImage } from './FabricImages';
import FabricImageLibrary from './FabricImageLibrary';
import FabricBulkImageImport from './FabricBulkImageImport';
import { basicFabricErrors, fabricCover } from '@/lib/admin-fabric-form';
import { CurtainDisplayId, dialogClass, useCatalogueDialog } from '@/components/design-catalogue/controls';
import DesignSaveConfirmation, { type SavedDesignPreview } from '@/components/design-catalogue/DesignSaveConfirmation';
import SavedImageGallery from '@/components/design-catalogue/SavedImageGallery';
import { fabricCatalogueChanged } from '@/lib/curtains/swatch-query';
const FabricImport = dynamic(() => import('./FabricImport'), { loading: () => <p role="status">Opening fabric import…</p> });
const draftUrl = '/api/admin/drafts?kind=fabric';
const listUrl = draftUrl + '&summary=1';
type RecordData = Record<string, unknown>;
type FabricDetail = { payload: RecordData; revision: number; displayId?: string; live?: boolean; repository?: boolean };
type Rule = { type?: string; enum?: string[]; items?: { type?: string; enum?: string[] }; minimum?: number; maximum?: number; exclusiveMinimum?: number };
const fields = schema.items.properties as Record<string, Rule>;
const basic = ['id', 'name', 'category', 'categoryId', 'description', 'source', 'active', 'sku', 'usage', 'compatibleHeadingStyles'];
const propertyKeys = Object.keys(fields).filter(key => !basic.includes(key) && !['id', 'slug', 'images', 'colors', 'customProperties', 'productImageFirst'].includes(key));
const hasValue = (value: unknown) => value !== undefined && value !== null && value !== '' && (!Array.isArray(value) || value.length > 0);
const objectValue = (value: unknown): RecordData => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : {};
const control = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#DFE4DA] bg-white px-3 py-2 text-sm outline-none focus:border-[#20372E]';
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm hover:bg-[#F5F6F2] disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#20372E] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50';
const title = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const parse = (text: string): RecordData | null => { try { const value: unknown = JSON.parse(text); return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : null; } catch { return null; } };
function notifyPublicCatalogue() {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(fabricCatalogueChanged);
    channel.postMessage(true);
    channel.close();
  } catch {
    // Open catalogue pages also refresh periodically.
  }
}
async function fabricResponse(response: Response) {
  const data = await response.json().catch(() => null);
  if (!data && response.status === 413) throw Error('The fabric details exceed the request size limit.');
  if (!data || (response.ok && data.success !== true)) {
    throw Error('The server could not confirm the operation. Reload records to check for changes before trying again.');
  }
  return data;
}
function Picture({ record, preview }: { record: RecordData; preview?: string }) {
  const src = preview || fabricPreviewImage(fabricCover(record) || '');
  return <div className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-[#F5F6F2]">{src
    ? <img src={src} alt="" loading={preview ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover"/>
    : <ImageIcon size={25} className="text-[#738377]"/>}</div>;
}

function detailValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(detailValue).filter(Boolean).join(', ');
  if (value && typeof value === 'object') return Object.entries(value).map(([key, item]) => {
    const formatted = detailValue(item);
    return formatted ? title(key) + ' ' + formatted : '';
  }).filter(Boolean).join(' ? ');
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function DetailRows({ rows }: { rows: [string, unknown][] }) {
  const details = rows.map(([label, value]) => [label, detailValue(value)]).filter(([, value]) => value);
  if (!details.length) return null;
  return <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1 text-sm">
    {details.map(([label, value], index) => <div key={label + index} className="contents">
      <dt className="break-words font-medium">{label}</dt><dd className="m-0 break-words whitespace-pre-wrap text-[#516458]">{value}</dd>
    </div>)}
  </dl>;
}

function PreviewDialog({ record, displayId, close }: { record: RecordData; displayId: string; close: () => void }) {
  const dialog = useCatalogueDialog();
  const id = useId();
  const name = String(record.name ?? '');
  const images = fabricImagePaths(record).map(fabricPreviewImage).filter((image): image is string => Boolean(image));
  const shades = Array.isArray(record.colors) ? record.colors.map(objectValue) : [];
  const custom = Array.isArray(record.customProperties) ? record.customProperties.map(objectValue) : [];
  const specifications = propertyKeys.flatMap((key): [string, unknown][] => detailValue(record[key]) ? [[title(key), record[key]]] : []);
  return <dialog ref={dialog} aria-labelledby={id} onCancel={event => { event.preventDefault(); close(); }} className={dialogClass}>
    <div className="space-y-4 p-5">
      <div>
        <h2 id={id} className="m-0 break-words text-lg font-medium">{name}</h2>
        <CurtainDisplayId value={displayId}/>
      </div>
      <SavedImageGallery images={images} name={name}/>
      <DetailRows rows={[
        ['Internal fabric ID', record.id], ['Category', record.category], ['Description', record.description],
        ['Source', record.source], ['Usage', record.usage], ['Heading styles', record.compatibleHeadingStyles],
        ['Fabric SKU', record.sku], ['Active', record.active],
      ]}/>
      {shades.length > 0 && <section className="space-y-2">
        <h3 className="m-0 text-sm font-medium">Colours</h3>
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
          {shades.map((shade, index) => <li key={String(shade.id ?? index)} className="min-w-0 rounded-md border border-[#DFE4DA] p-2 text-sm">
            <p className="m-0 flex items-center gap-2 break-all font-medium">
              {typeof shade.hexPreview === 'string' && /^#[0-9a-f]{6}$/i.test(shade.hexPreview) && <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-[#DFE4DA]" style={{ backgroundColor: shade.hexPreview }}/>}
              {String(shade.name ?? shade.colorCode ?? 'Shade')}
            </p>
            <DetailRows rows={[['Code', shade.colorCode], ['Family', shade.family], ['SKU', shade.variantSku], ['Availability', shade.available === true ? 'Available' : shade.available === false ? 'Unavailable' : undefined]]}/>
          </li>)}
        </ul>
      </section>}
      {specifications.length > 0 && <section><h3 className="mb-2 text-sm font-medium">Specifications</h3><DetailRows rows={specifications}/></section>}
      {custom.some(entry => detailValue(entry.label) && detailValue(entry.value)) && <section>
        <h3 className="mb-2 text-sm font-medium">Custom properties</h3>
        <DetailRows rows={custom.flatMap(entry => detailValue(entry.label) ? [[detailValue(entry.label), entry.value]] : [])}/>
      </section>}
      <button type="button" autoFocus className={secondary} onClick={close}>Close</button>
    </div>
  </dialog>;
}
function DeleteFabricDialog({ item, busy, close, confirm }: { item: Item; busy: boolean; close: () => void; confirm: () => void }) {
  const dialog = useCatalogueDialog();
  const titleId = useId(), descriptionId = useId();
  return <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId} className={dialogClass + ' sm:max-w-sm'}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="space-y-4 p-5">
      <h2 id={titleId} className="m-0 text-lg font-medium">Delete fabric?</h2>
      <p id={descriptionId} className="break-words text-sm">
        Delete {item.name} from the Fabric Catalogue? This also removes its public listing if it is published.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus className={secondary} disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#99463b] px-4 text-sm font-medium text-white disabled:opacity-50"
          disabled={busy} onClick={confirm}><Trash2 size={16} aria-hidden="true"/>{busy ? 'Deleting…' : 'Delete Fabric'}</button>
      </div>
    </div>
  </dialog>;
}

export default function FabricCatalogue() {
  const adminData = useAdminData();
  const [list, setList] = useState(() => adminData.cached<FabricList>(listUrl)), [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!list), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [query, setQuery] = useState(''), [category, setCategory] = useState('all'), [status, setStatus] = useState('all');
  const [editing, setEditing] = useState(false), [editingId, setEditingId] = useState(''), [revision, setRevision] = useState(0), [json, setJson] = useState(''), [initial, setInitial] = useState(''), [preview, setPreview] = useState<{ record: RecordData; displayId: string } | null>(null);
  const [displayId, setDisplayId] = useState<string>();
  const [live, setLive] = useState(false);
  const [repository, setRepository] = useState(false);
  const [libraryTarget, setLibraryTarget] = useState<string | null>();
  const [imageEdits, setImageEdits] = useState<[string, string | null][]>([]);
  const [saved, setSaved] = useState<{ item: SavedDesignPreview; title: string; message: string; notice?: string; added?: boolean } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const saving = useRef(false), form = useRef<HTMLFormElement>(null);
  const [addedKeys, setAddedKeys] = useState<string[]>([]);
  const [propertyToAdd, setPropertyToAdd] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [bulkImagesOpen, setBulkImagesOpen] = useState(false);
  const [importSaved, setImportSaved] = useState(false);
  const [importEditing, setImportEditing] = useState<FabricImportEditor | null>(null);
  const [selectedImages, setSelectedImages] = useState<Record<string, SelectedFabricImage>>({});
  const selectedImageUrls = useRef(new Set<string>());
  const revokeSelectedImages = useCallback(() => {
    for (const url of selectedImageUrls.current) URL.revokeObjectURL(url);
    selectedImageUrls.current.clear();
  }, []);
  useEffect(() => revokeSelectedImages, [revokeSelectedImages]);
  function clearSelectedImages() { revokeSelectedImages(); setSelectedImages({}); }
  const record = useMemo(() => parse(json), [json]), dirty = editing && json !== initial;
  const load = useCallback(async () => {
    try { setList(await adminData.read<FabricList>(listUrl, 10_000)); }
    finally { setLoading(false); }
  }, [adminData]);
  const reload = useCallback(() => { adminData.invalidate(draftUrl); adminData.invalidate('/api/admin/fabric-export'); return load(); }, [adminData, load]);
  useEffect(() => { void reload().catch(error => setMessage(error.message)); }, [reload]);
  const refreshSavedRecords = useCallback(async () => {
    await reload();
    setPage(1);
    setQuery('');
    setCategory('all');
    setStatus('all');
  }, [reload]);
  const refreshImportedRecords = useCallback(async () => {
    await refreshSavedRecords();
    setImportSaved(true);
  }, [refreshSavedRecords]);
  useEffect(() => { if (!dirty) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); }; const navigate = (event: MouseEvent) => { const target = event.target; if (!(target instanceof Element)) return; const link = target.closest('a[href]'); if (link && !link.hasAttribute('download') && !window.confirm('Discard unsaved fabric changes?')) { event.preventDefault(); event.stopPropagation(); } }; window.addEventListener('beforeunload', warn); document.addEventListener('click', navigate, true); return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate, true); }; }, [dirty]);
  function canLeave() { return !dirty || window.confirm('Discard unsaved fabric changes?'); }
  function closeEditor() { if (canLeave()) { clearSelectedImages(); setEditing(false); setImportEditing(null); setMessage(''); setFieldErrors({}); } }
  function openImport() {
    if (!canLeave()) return;
    clearSelectedImages();
    setEditing(false);
    setMessage('');
    setFieldErrors({});
    setImportSaved(false);
    setImportOpen(true);
  }
  function editImport(options: FabricImportEditor) {
    clearSelectedImages();
    setSelectedImages(options.images);
    setAddedKeys([]); setPropertyToAdd('');
    const initial = JSON.stringify(options.entry.payload, null, 2);
    setJson(initial); setInitial(initial); setRevision(options.entry.revision || 0);
    setDisplayId(undefined); setFieldErrors({});
    setEditingId(''); setMessage(''); setEditing(true); setImportEditing(options);
  }
  function readFabric(id: string) {
    return adminData.read<FabricDetail>(draftUrl + '&id=' + encodeURIComponent(id));
  }
  async function open(item?: Item) {
    if (busy || refreshing || !canLeave()) return;
    setBusy(true); setMessage('');
    try {
      const id = item?.id ?? crypto.randomUUID();
      const detail: FabricDetail = item ? await readFabric(item.id) : { payload: { ...newFabricData(), id, slug: id }, revision: 0 };
      clearSelectedImages();
      setAddedKeys([]); setPropertyToAdd('');
      const text = JSON.stringify(detail.payload, null, 2);
      setJson(text); setInitial(text); setEditingId(item?.id || ''); setRevision(detail.revision); setEditing(true);
      setDisplayId(detail.displayId); setLive(detail.live === true); setRepository(detail.repository === true); setFieldErrors({});
      setLibraryTarget(undefined); setImageEdits([]);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to open fabric.'); }
    finally { setBusy(false); }
  }
  async function openPreview(item: Item) {
    if (busy || refreshing) return;
    setBusy(true); setMessage('');
    try { const detail = await readFabric(item.id); setPreview({ record: detail.payload, displayId: detail.displayId || item.displayId }); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to preview fabric.'); }
    finally { setBusy(false); }
  }
  function update(key: string, value: unknown, errorKey = key) {
    if (!record) return;
    const next = { ...record }; if (value === undefined) delete next[key]; else next[key] = value;
    if (key === 'id' && !editingId) next.slug = value;
    setJson(JSON.stringify(next, null, 2));
    setFieldErrors(previous => Object.fromEntries(Object.entries(previous).filter(([field]) => field !== key && field !== errorKey && !field.startsWith(errorKey + '.'))));
  }
  function showFieldErrors(errors: Record<string, string>) {
    setFieldErrors(errors);
    setMessage('');
    requestAnimationFrame(() => {
      const invalid = form.current?.querySelector<HTMLElement>('[data-invalid="true"]');
      invalid?.scrollIntoView({ block: 'center' });
      invalid?.querySelector<HTMLElement>('input:not([hidden]), select, textarea, button')?.focus({ preventScroll: true });
    });
  }
  function fieldError(key: string) {
    return fieldErrors[key] && <span role="alert" className="mt-1 block text-xs text-[#99463b]">{fieldErrors[key]}</span>;
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!record || busy || saving.current) return;
    const original = parse(initial);
    const changingImages = Boolean(editingId && !importEditing &&
      (imageEdits.length || record.productImageFirst !== original?.productImageFirst ||
        JSON.stringify(imagePaths(record.images)) !== JSON.stringify(imagePaths(original?.images))));
    const normalized = importEditing ? mapFabricImagePaths(record, path => approvedImagePath(path, window.location.origin)) as RecordData
      : { ...record, name: typeof record.name === 'string' ? record.name.trim() : record.name };
    if (importEditing?.duplicate && normalized.id !== importEditing.entry.payload.id) { setMessage('The stable ID of an existing fabric cannot be changed.'); return; }
    if (importEditing && (!importEditing.single || importEditing.duplicate)) {
      Object.values(selectedImages).forEach(image => selectedImageUrls.current.delete(image.preview));
      importEditing.apply(normalized, selectedImages);
      clearSelectedImages(); setEditing(false); setImportEditing(null); setMessage('');
      return;
    }
    if (typeof record.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(record.id)) { setMessage('Enter a stable lowercase fabric ID.'); return; }
    if (editingId && record.id !== editingId) { setMessage('The stable ID of an existing fabric cannot be changed.'); return; }
    if (!importEditing && !editingId && list?.items.some(item => item.id === record.id)) { setMessage('This fabric ID already exists. Use Edit Fabric to update it.'); return; }
    if (!importEditing) {
      const errors = basicFabricErrors(normalized, !editingId);
      if (live && normalized.active !== false && !fabricImagePaths(normalized).length) errors.images = 'Keep at least one fabric image.';
      if (!editingId && (typeof normalized.description !== 'string' || !normalized.description.trim())) errors.description = 'Enter a fabric description.';
      if (Object.keys(errors).length) { showFieldErrors(errors); return; }
    } else {
      if (typeof record.name !== 'string' || record.name.trim().length < 2) { setMessage('Enter a fabric name of at least two characters.'); return; }
      if ((!Array.isArray(normalized.colors) || !normalized.colors.length) && !importedFabricShade(normalized)) { setMessage('Add a colour shade, or provide a fabric SKU and image to generate one.'); return; }
      if (normalized.source === 'supplier' && !normalized.sku) { setMessage('Supplier records require an actual SKU.'); return; }
    }
    saving.current = true;
    setBusy(true); setMessage('');
    try {
      for (const path of fabricImagePaths(normalized)) {
        const selected = selectedImages[path];
        if (selected) await uploadFabricImage(record.id, selected);
      }
      const response = await fetch('/api/admin/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        kind: 'fabric', id: record.id, name: normalized.name, payload: normalized,
        revision: importEditing && record.id !== importEditing.entry.payload.id ? 0 : revision,
        ...(importEditing ? { fabricImport: { row: importEditing.entry.row, token: importEditing.entry.token, update: false, clear: importEditing.entry.clear } } :
          { editor: 'basic', ...(changingImages ? { imageEdits } : {}) }),
      }) });
      const data = await fabricResponse(response);
      if (!response.ok) {
        if (data.fields) { showFieldErrors(data.fields); return; }
        const error = String(data.error || 'Unable to save draft.');
        const match = error.match(/^fabric\.([\w.\[\]]+):/);
        if (!importEditing && match) {
          const path = match[1].replace(/\[(\d+)\]/g, '.$1');
          showFieldErrors({ [path.startsWith('images.') ? 'images' : path]: error });
        }
        throw Error(error);
      }
      if (importEditing ? !data.result : !data.item?.id || !data.payload) {
        throw Error('The server could not confirm the save. Reload records before trying again.');
      }
      clearSelectedImages();
      if (importEditing) {
        importEditing.saved(data.result, normalized);
        setImportEditing(null);
        setEditing(false);
        try { await refreshImportedRecords(); } catch { setMessage('Draft saved, but the catalogue could not be refreshed. Reload records to try again.'); }
        return;
      }
      const item: Item = data.item;
      notifyPublicCatalogue();
      const savedText = JSON.stringify(data.payload, null, 2);
      setJson(savedText); setInitial(savedText); setEditingId(item.id); setRevision(item.revision); setDisplayId(item.displayId);
      setLibraryTarget(undefined); setImageEdits([]); setRepository(false);
      if (item.status === 'published') setLive(true);
      setFieldErrors({});
      setList(previous => {
        const wasPublished = previous?.items.some(row => row.id === item.id && row.status === 'published');
        const publishedCount = (previous?.publishedCount ?? 0) + Number(item.status === 'published') - Number(Boolean(wasPublished));
        return { items: [item, ...(previous?.items ?? []).filter(row => row.id !== item.id)], publishedCount };
      });
      setPage(1); setQuery(''); setCategory('all'); setStatus('all');
      if (!editingId) setEditing(false);
      setSaved({ item: { name: item.name, displayId: item.displayId, image: fabricPreviewImage(item.record.images?.[0] ?? '') },
        title: changingImages ? 'Fabric Images Updated Successfully!' : editingId ? 'Fabric updated' : 'Fabric Saved Successfully!',
        message: changingImages ? 'Your fabric images have been saved.' : editingId ? 'Fabric updated successfully!' : 'Your fabric has been added to the catalogue successfully.',
        notice: !editingId && item.status === 'published' ? 'Fabric published successfully! It is now available on the public Fabrics page.' : undefined,
        added: !editingId });
      try {
        await refreshSavedRecords();
      } catch { setMessage('Draft saved, but the catalogue could not be refreshed. Reload records to try again.'); }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to save draft.'); } finally { saving.current = false; setBusy(false); }
  }
  async function remove(item: Item) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/drafts', { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'fabric', id: item.id, revision: item.revision }) });
      const data = await fabricResponse(response);
      if (!response.ok) throw Error(data.error || 'Unable to delete fabric.');
      setList(previous => previous && {
        items: previous.items.filter(row => row.id !== item.id),
        publishedCount: Math.max(0, previous.publishedCount - Number(data.wasPublished === true)),
      });
      setDeleteTarget(null);
      setMessage('Fabric Deleted Successfully!');
      notifyPublicCatalogue();
      try { await reload(); }
      catch { setMessage('Fabric Deleted Successfully! Use Reload records to refresh the catalogue counts.'); }
    } catch (error) {
      setDeleteTarget(null);
      setMessage(error instanceof Error ? error.message : 'Unable to delete fabric.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function publish(item: Item) {
    if (saving.current || !window.confirm(`Publish ${item.name} to the public Fabrics page?`)) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/drafts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'fabric', id: item.id, revision: item.revision }) });
      const data = await fabricResponse(response);
      if (!response.ok) throw Error(data.error || 'Unable to publish fabric.');
      if (typeof data.published !== 'boolean') throw Error('The server could not confirm publication. Reload records before trying again.');
      notifyPublicCatalogue();
      if (data.published === true) {
        setSaved({ item: { name: item.name, displayId: item.displayId, image: fabricPreviewImage(item.record.images?.[0] ?? '') },
          title: 'Fabric Published Successfully!', message: 'Your fabric is now available on the public Fabrics page.' });
      } else {
        setMessage('Fabric removed from the public Fabrics page.');
      }
      try { await refreshSavedRecords(); }
      catch { setMessage('Change saved. Use Reload records to refresh the catalogue.'); }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to publish fabric.'); }
    finally { saving.current = false; setBusy(false); }
  }
  const categories = useMemo(() => [...new Set(list?.items.map(item => String(item.record.category || '')).filter(Boolean))].sort(), [list]);
  const draftCount = useMemo(() => list?.items.filter(item => item.status === 'draft').length, [list]);
  const visible = useMemo(() => {
    const search = query.trim().toLowerCase();
    return (list?.items || []).filter(item => (status === 'all' || item.status === status) && (category === 'all' || item.record.category === category) && [item.name, item.id, item.displayId, item.record.category].join(' ').toLowerCase().includes(search));
  }, [list, query, category, status]);
  const pages = Math.max(1, Math.ceil(visible.length / adminPageSize));
  const activePage = Math.min(page, pages);
  const pageItems = visible.slice((activePage - 1) * adminPageSize, activePage * adminPageSize);
  function field(key: string) {
    const rule = fields[key], value = record?.[key], required = schema.items.required.includes(key) || record?.source === 'supplier' && (key === 'sku' || key === 'categoryId'), readOnly = !!(editingId || importEditing?.duplicate) && (key === 'id' || key === 'slug');
    if (!rule || !record) return null;
    if (key === 'colors' || key === 'customProperties') return null;
    const invalid = Boolean(fieldErrors[key]);
    let input;
    if (key === 'patternRepeatCm') input = <div className="grid grid-cols-2 gap-2">{['horizontal','vertical'].map(axis => <label key={axis} className="text-xs capitalize">{axis} (cm)<input aria-invalid={invalid} type="number" min={0} step="any" className={control} value={String(objectValue(value)[axis] ?? '')} onChange={e => update(key, { horizontal: 0, vertical: 0, ...objectValue(value), [axis]: e.target.value === '' ? undefined : Number(e.target.value) })}/></label>)}</div>;
    else if (rule.enum) input = <select aria-invalid={invalid} className={control} value={typeof value === 'string' ? value : ''} onChange={e => update(key, e.target.value)}><option value="">Select</option>{rule.enum.map(option => <option key={option} value={option}>{option}</option>)}</select>;
    else if (rule.type === 'boolean') input = <select aria-invalid={invalid} className={control} value={value === undefined ? '' : String(value)} onChange={e => update(key, e.target.value === '' ? undefined : e.target.value === 'true')}><option value="">Default</option><option value="true">Yes</option><option value="false">No</option></select>;
    else if (rule.type === 'array' && rule.items?.enum) input = <div className="mt-2 flex flex-wrap gap-3">{rule.items.enum.map(option => <label key={option} className="flex items-center gap-2 text-sm font-normal"><input aria-invalid={invalid} type="checkbox" checked={Array.isArray(value) && value.includes(option)} onChange={e => { const previous = Array.isArray(value) ? value : []; update(key, e.target.checked ? [...previous, option] : previous.filter(v => v !== option)); }} className="accent-[#20372E]"/>{option}</label>)}</div>;
    else if (rule.type === 'array') input = <textarea aria-invalid={invalid} className={`${control} min-h-24`} value={Array.isArray(value) ? value.join('\n') : ''} onChange={e => update(key, e.target.value === '' ? [] : e.target.value.split('\n'))} placeholder="One value per line"/>;
    else if (key === 'description' || key === 'careInstructions') input = <textarea aria-invalid={invalid} className={`${control} min-h-24`} value={typeof value === 'string' ? value : ''} onChange={e => update(key, e.target.value)}/>;
    else input = <input aria-invalid={invalid} className={control} readOnly={readOnly} type={rule.type === 'number' ? 'number' : 'text'} step={rule.type === 'number' ? 'any' : undefined} min={rule.minimum ?? (rule.exclusiveMinimum !== undefined ? rule.exclusiveMinimum : undefined)} max={rule.maximum} value={typeof value === 'string' || typeof value === 'number' ? value : ''} onChange={e => update(key, rule.type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : (e.target.value === '' && !required ? undefined : e.target.value))}/>;
    return <label key={key} data-invalid={Boolean(fieldErrors[key])} className="block min-w-0 text-xs font-medium data-[invalid=true]:text-[#99463b] data-[invalid=true]:[&_input]:border-[#99463b] data-[invalid=true]:[&_select]:border-[#99463b] data-[invalid=true]:[&_textarea]:border-[#99463b]">
      {title(key)}{required ? ' *' : ''}{input}{fieldError(key)}
    </label>;
  }
  const shownKeys = propertyKeys.filter(key => addedKeys.includes(key) || hasValue(record?.[key]));
  const shades = Array.isArray(record?.colors) ? record.colors.map(objectValue) : [];
  const gallery = imagePaths(record?.images);
  const canBrowse = !importEditing;
  const editingExistingImages = Boolean(editingId && canBrowse);
  const assignedImages = editingExistingImages && record ? fabricImagePaths(record) : gallery;
  const shadeUses = shades.flatMap((shade, index) => (['swatchImage', 'textureImage'] as const).map(field => ({
    value: `${index}:${field}`,
    label: `${String(shade.name || shade.colorCode || `Shade ${index + 1}`)} · ${field === 'swatchImage' ? 'Swatch' : 'Texture'}`,
    path: shade[field],
  })));
  const custom = Array.isArray(record?.customProperties) ? record.customProperties.map(objectValue) : [];
  function editImage(index: number, replacement?: string) {
    if (!record) return;
    const path = assignedImages[index];
    if (!path || (replacement && assignedImages.includes(replacement))) return;
    const images = gallery.flatMap(item => item !== path ? [item] : replacement ? [replacement] : []);
    const next = editingExistingImages || importEditing && draftImageName(path) && !images.includes(path)
      ? mapFabricImagePaths(record, value => value === path ? replacement : value)
      : record;
    if (editingExistingImages) {
      const original = parse(initial);
      const targets = original ? fabricImagePaths(original) : [];
      setImageEdits(previous => {
        const next = new Map(previous);
        for (const originalPath of targets) {
          if ((next.has(originalPath) ? next.get(originalPath) : originalPath) !== path) continue;
          if (originalPath === replacement) next.delete(originalPath);
          else next.set(originalPath, replacement ?? null);
        }
        return [...next];
      });
    }
    if (libraryTarget === path) setLibraryTarget(undefined);
    setJson(JSON.stringify({ ...next, images }, null, 2));
    setFieldErrors(previous => Object.fromEntries(Object.entries(previous).filter(([field]) => field !== 'images')));
    const old = selectedImages[path];
    if (old && !images.includes(path)) {
      if (selectedImageUrls.current.delete(old.preview)) URL.revokeObjectURL(old.preview);
      setSelectedImages(previous => { const next = { ...previous }; delete next[path]; return next; });
    }
  }
  function chooseLibraryImage(path: string) {
    if (assignedImages.includes(path)) return;
    if (libraryTarget) editImage(assignedImages.indexOf(libraryTarget), path);
    else update('images', [...gallery, path]);
    setLibraryTarget(undefined);
  }
  function selectCover(index: number) {
    const path = assignedImages[index];
    if (!record || !path) return;
    const images = [path, ...gallery.filter(value => value !== path)];
    if (!editingExistingImages) return update('images', images);
    setJson(JSON.stringify({ ...record, images, productImageFirst: true }, null, 2));
    setFieldErrors(previous => Object.fromEntries(Object.entries(previous).filter(([field]) => field !== 'images')));
  }
  function selectImages(files: SelectedFabricImage[], index?: number) {
    files.forEach(file => selectedImageUrls.current.add(file.preview));
    setSelectedImages(previous => ({ ...previous, ...Object.fromEntries(files.map(file => [file.path, file])) }));
    if (index === undefined) update('images', [...gallery, ...files.map(file => file.path)]);
    else editImage(index, files[0].path);
  }
  function changeShade(index: number, key: string, value: unknown) {
    update('colors', shades.map((shade, i) => i === index ? { ...shade, [key]: value } : shade), 'colors.' + index + '.' + key);
  }
  function changeCustom(index: number, key: string, value: string) {
    update('customProperties', custom.map((entry, i) => i === index ? { ...entry, [key]: value } : entry));
  }
  return <div className="min-w-0 space-y-6 text-[#20372E]">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 text-[10px] uppercase tracking-[.22em] text-[#738377]">Administration</p>
        <h1 className="text-3xl font-medium tracking-tight">Fabric Catalogue</h1>
        <p className="mt-2 text-sm text-[#738377]">Manage private fabric drafts and prepare catalogue changes for review.</p>
      </div>
      <div role="group" aria-label="Fabric catalogue actions" className="flex max-w-full flex-wrap items-stretch gap-2">
        <a className={secondary} download href="/api/admin/fabric-export?format=xlsx">
          <Download size={16}/>Export Excel
        </a>
        <button type="button" className={secondary} disabled={busy || loading || refreshing} onClick={() => {
          setRefreshing(true);
          void reload()
            .then(() => setMessage('Records reloaded.'))
            .catch(e => setMessage(e.message))
            .finally(() => setRefreshing(false));
        }}>
          <RefreshCw size={16}/>Reload Records
        </button>
        <button type="button" className={secondary} disabled={busy || importOpen || bulkImagesOpen} onClick={openImport}>
          <FileSpreadsheet size={16}/>Import Excel
        </button>
        <button type="button" className={secondary} disabled={busy || refreshing || editing || importOpen || bulkImagesOpen || loading} onClick={() => setBulkImagesOpen(true)}>
          <ImageIcon size={16}/>Import From Images
        </button>
        <button type="button" className={primary} disabled={busy || importOpen || bulkImagesOpen} onClick={() => void open()}>
          <Plus size={16}/>Add Fabric
        </button>
      </div>
    </div>
  {!editing && message && <p role="status" className="rounded-lg border border-[#DFE4DA] bg-white p-3 text-sm">{message}</p>}
  {importOpen && <div hidden={editing}><FabricImport close={() => setImportOpen(false)} addAnother={() => { setImportOpen(false); void open(); }} addingDisabled={busy || refreshing} edit={editImport} refresh={refreshImportedRecords}/></div>}
  {bulkImagesOpen && <FabricBulkImageImport close={() => setBulkImagesOpen(false)} existingIds={list?.items.map(item => item.id) ?? []} refresh={async () => { notifyPublicCatalogue(); await refreshSavedRecords(); }}/> }
  {bulkImagesOpen || importOpen && !importSaved && !editing ? null : editing ? <><button type="button" className={secondary} disabled={busy} onClick={closeEditor}><ArrowLeft size={16}/>{importEditing ? 'Back to import' : 'Back to catalogue'}</button><form ref={form} onSubmit={save} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"><fieldset disabled={busy} className="m-0 min-w-0 space-y-4 p-0"><div className="rounded-xl border border-[#DFE4DA] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="m-0 text-lg font-medium">{editingId ? 'Edit Fabric' : 'Add Fabric'}</h2><CurtainDisplayId value={displayId}/></div></div>{importEditing && <p className="mt-2 text-xs">Spreadsheet row {importEditing.entry.row}{importEditing.duplicate ? ' ? Existing ' + importEditing.duplicate + '. Use the import preview to approve updates.' : ''}</p>}<p className="mt-1 text-xs text-[#738377]">{repository ? 'Image changes are applied to this published fabric when saved.' : importEditing || editingId && !live ? 'Changes remain private drafts.' : editingId ? 'Saving updates this fabric on the public Fabrics page while it is active.' : 'Saving publishes this fabric and its photos to the Fabrics page.'}</p><h3 className="mb-4 mt-6 text-sm font-medium">Basic Information</h3>{record ? <div className="grid gap-4 sm:grid-cols-2">{basic.filter(key => importEditing || !['id', 'categoryId'].includes(key) && (editingId ? key !== 'source' : key !== 'active')).map(field)}</div> : <p role="alert" className="text-sm text-[#99463b]">Unable to load the fabric fields.</p>}</div><div data-invalid={Boolean(fieldErrors.images)} className="rounded-xl data-[invalid=true]:outline data-[invalid=true]:outline-[#99463b]">{fieldError('images')}<FabricImages
      paths={assignedImages} selected={selectedImages} shades={importEditing ? shadeUses : []} disabled={busy || !record}
      onSelect={selectImages} onRemove={editImage} cover={editingExistingImages && record?.productImageFirst !== true ? undefined : gallery[0]}
      onCover={selectCover}
      onBrowse={canBrowse ? index => setLibraryTarget(index === undefined ? null : assignedImages[index]) : undefined}
      library={canBrowse && libraryTarget !== undefined && <FabricImageLibrary key={libraryTarget ?? 'add'} assigned={assignedImages}
        replacing={libraryTarget ?? undefined} onChoose={chooseLibraryImage} onClose={() => setLibraryTarget(undefined)}/>}
      onShade={(value, path) => {
      const [index, field] = value.split(':');
      if (field) changeShade(Number(index), field, path);
    }}>{importEditing && record && field('images')}</FabricImages></div>{importEditing && <><section aria-label="Colour shades" data-invalid={Boolean(fieldErrors.colors)} className="rounded-xl border border-[#DFE4DA] bg-white p-5 data-[invalid=true]:border-[#99463b]">
      <h3 className="mb-3 text-sm font-medium">Colour shades</h3>
      {fieldError('colors')}
      <p className="mb-3 text-xs text-[#738377]">Add actual shade details. Supplier shades require their own SKU. Use approved image paths or assign uploaded swatches and textures from Fabric Images.</p>
      {record && shades.map((shade, index) => <div key={index} className="mb-3 rounded-lg border border-[#DFE4DA] p-3">
        <div className="mb-2 flex justify-between"><span className="text-sm font-medium">Shade {index + 1}</span><button type="button" className="text-xs text-[#99463b] underline" onClick={() => { if (window.confirm('Remove this shade?')) update('colors', shades.filter((_, i) => i !== index)); }}>Remove shade</button></div>
        <div className="grid gap-3 sm:grid-cols-2">{['id','name','colorCode','family','variantSku','hexPreview','swatchImage'].map(key => {
          const path = 'colors.' + index + '.' + key;
          const required = ['name', 'colorCode', 'family'].includes(key) || key === 'variantSku' && record.source === 'supplier';
          return <label key={key} data-invalid={Boolean(fieldErrors[path])} className="text-xs font-medium">
            {key === 'id' ? 'Shade ID' : title(key)}{required ? ' *' : ''}
            <input aria-invalid={Boolean(fieldErrors[path])} className={control + ' aria-invalid:border-[#99463b]'} value={String(shade[key] ?? '')}
              placeholder={key === 'id' ? 'Generated if empty' : undefined} onChange={e => changeShade(index, key, e.target.value || undefined)}/>
            {fieldError(path)}
          </label>;
        })}
        <label data-invalid={Boolean(fieldErrors['colors.' + index + '.available'])} className="text-xs font-medium">Availability<select aria-invalid={Boolean(fieldErrors['colors.' + index + '.available'])} className={control + ' aria-invalid:border-[#99463b]'} value={String(shade.available ?? 'unknown')} onChange={e => changeShade(index, 'available', e.target.value === 'unknown' ? null : e.target.value === 'true')}><option value="unknown">Unknown</option><option value="true">Available</option><option value="false">Unavailable</option></select>{fieldError('colors.' + index + '.available')}</label></div>
      </div>)}
      <button type="button" className={secondary} disabled={!record} onClick={() => update('colors', [...shades, { id: '', name: '', colorCode: '', family: '', available: null }])}><Plus size={16}/>Add shade</button>
    </section>
    <section className="rounded-xl border border-[#DFE4DA] bg-white p-5">
      <h3 className="mb-2 text-sm font-medium">Fabric Properties</h3>
      <p className="mb-4 text-xs text-[#738377]">Add only the specifications you need. Existing values are preserved.</p>
      {record && <><div className="grid gap-3 sm:grid-cols-2">{shownKeys.map(key => <div key={key} className="min-w-0 rounded-lg border border-[#DFE4DA] p-3">{field(key)}<button type="button" className="mt-2 text-xs text-[#99463b] underline" onClick={() => { if (!hasValue(record[key]) || window.confirm('Remove this property and its saved value from the draft?')) { update(key, undefined); setAddedKeys(old => old.filter(k => k !== key)); } }}>Remove property</button></div>)}</div>
      <div className="mt-4 flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-xs font-medium">Choose property<select className={control} value={propertyToAdd} onChange={e => setPropertyToAdd(e.target.value)}><option value="">Select property</option>{propertyKeys.filter(key => !shownKeys.includes(key)).map(key => <option key={key} value={key}>{title(key)}</option>)}</select></label><button type="button" className={secondary} disabled={!propertyToAdd || shownKeys.includes(propertyToAdd)} onClick={() => { setAddedKeys(old => [...old, propertyToAdd]); if (propertyToAdd === 'patternRepeatCm') update(propertyToAdd, { horizontal: 0, vertical: 0 }); setPropertyToAdd(''); }}><Plus size={16}/>Add Property</button></div>
      <h4 className="mb-2 mt-5 text-sm font-medium">Custom properties</h4><p className="mb-3 text-xs text-[#738377]">Create your own property name and value without editing code.</p>
      {custom.map((entry, index) => <div key={index} className="mb-2 grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"><label className="text-xs">Property name<input required className={control} value={String(entry.label ?? '')} onChange={e => changeCustom(index, 'label', e.target.value)}/></label><label className="text-xs">Value<input required className={control} value={String(entry.value ?? '')} onChange={e => changeCustom(index, 'value', e.target.value)}/></label><button type="button" className={secondary} onClick={() => update('customProperties', custom.filter((_, i) => i !== index))}>Remove</button></div>)}
      <button type="button" className={`${secondary} mt-2`} onClick={() => update('customProperties', [...custom, { label: '', value: '' }])}><Plus size={16}/>Add custom property</button></>}
    </section></>}{message && <p role="alert" className="rounded-lg border border-[#DFE4DA] bg-white p-3 text-sm">{message}</p>}<div className="flex flex-wrap gap-2"><button type="submit" className={primary} disabled={busy || !record}>{busy ? 'Saving…' : importEditing && (!importEditing.single || importEditing.duplicate) ? 'Apply edits' : importEditing ? 'Save draft' : 'Save'}</button>{importEditing && <button type="button" className={secondary} disabled={busy} onClick={closeEditor}>Cancel</button>}</div></fieldset><aside aria-label="Fabric Preview" className="min-w-0 overflow-hidden rounded-xl border border-[#DFE4DA] bg-white"><Picture record={record || {}} preview={selectedImages[fabricCover(record || {}) || '']?.preview}/><div className="p-4"><h2 className="break-words font-medium">{typeof record?.name === 'string' && record.name || 'Fabric preview'}</h2><p className="mt-1 break-words text-sm text-[#738377]">{typeof record?.category === 'string' ? record.category : ''}</p><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[#738377]">{typeof record?.description === 'string' ? record.description : ''}</p></div></aside></form></> : <><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{([['Total Fabrics', list?.items.length, Layers3], ['Draft Fabrics', draftCount, FileEdit], ['Published Fabrics', list?.publishedCount, BookOpen]] as const).map(([label,count,Icon]) => <div key={label} className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE4DA] bg-white p-4"><div><p className="text-xs text-[#738377] sm:text-sm">{label}</p><p className="mt-2 text-2xl font-medium">{loading ? <StatSkeleton/> : count ?? '—'}</p></div><Icon size={20} className="text-[#738377]"/></div>)}</div><div className="flex flex-wrap gap-3 rounded-xl border border-[#DFE4DA] bg-white p-4"><label className="relative min-w-0 flex-1 basis-full sm:basis-64"><span className="sr-only">Search fabrics</span><Search size={16} className="absolute left-3 top-3.5 text-[#738377]"/><input className={`${control} !mt-0 pl-10`} value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder="Search fabrics"/></label><label><span className="sr-only">Filter category</span><select className={`${control} !mt-0`} value={category} onChange={e => { setCategory(e.target.value); setPage(1); }}><option value="all">All categories</option>{categories.map(c => <option key={c} value={c}>{c}</option>)}</select></label><label><span className="sr-only">Filter status</span><select className={`${control} !mt-0`} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select></label></div>{loading ? <CardsSkeleton label="Loading fabrics"/> : !visible.length ? <p className="rounded-xl border border-[#DFE4DA] bg-white p-8 text-center text-sm text-[#738377]">{list ? 'No fabrics found.' : 'Fabrics unavailable.'}</p> : <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {pageItems.map(item => (
          <article key={item.id} className="flex min-w-0 flex-col rounded-xl border border-[#DFE4DA] bg-white">
            <div className="overflow-hidden rounded-t-xl"><Picture record={item.record}/></div>
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="m-0 truncate font-medium" title={item.name}>{item.name}</h2>
                  <CurtainDisplayId value={item.displayId}/>
                  <p className="mt-1 truncate text-xs text-[#738377]" title={item.id}>{item.id}</p>
                  <p className="mt-1 truncate text-xs text-[#738377]" title={item.record.category}>{item.record.category || 'Unclassified'}</p>
                </div>
                <span className="shrink-0 rounded-md bg-[#E8F0E3] px-2 py-1 text-xs capitalize">{item.status}</span>
              </div>
              <div className="mt-auto flex items-center gap-1 pt-4">
                <button type="button" className={`${primary} shrink-0 whitespace-nowrap px-1.5! text-xs!`} disabled={busy || refreshing} onClick={() => void open(item)}>Edit Fabric</button>
                <button type="button" className={`${secondary} shrink-0 whitespace-nowrap px-1.5! text-xs!`} disabled={busy || refreshing} onClick={() => void openPreview(item)}>Preview</button>
                <details className="relative ml-auto shrink-0">
                  <summary aria-label={`Actions for ${item.name}`} className="grid h-11 w-8 cursor-pointer list-none place-items-center rounded-lg hover:bg-[#F5F6F2]"><MoreHorizontal size={19}/></summary>
                  <div className="absolute right-0 z-10 w-44 rounded-lg border border-[#DFE4DA] bg-white p-1 shadow-lg">
                    <button type="button" className="min-h-11 w-full whitespace-nowrap px-3 text-left text-sm" disabled={busy || refreshing} onClick={() => void open(item)}>Edit Fabric</button>
                    <button type="button" className="min-h-11 w-full px-3 text-left text-sm" disabled={busy || refreshing} onClick={() => void openPreview(item)}>Preview</button>
                    {item.canPublish && <button type="button" disabled={busy || refreshing} className="min-h-11 w-full px-3 text-left text-sm" onClick={() => void publish(item)}>{item.status === 'published' ? 'Publish changes' : 'Publish fabric'}</button>}
                    {item.canDelete && <button type="button" disabled={busy || refreshing} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-[#99463b]" onClick={() => setDeleteTarget(item)}><Trash2 size={16} aria-hidden="true"/>Delete Fabric</button>}
                  </div>
                </details>
              </div>
            </div>
          </article>
        ))}
      </div>
      <AdminPagination page={activePage} pages={pages} onChange={setPage}/></>}</>}
  {saved && <DesignSaveConfirmation item={saved.item} message={saved.message} titleText={saved.title} notice={saved.notice} savedDesigns={false}
    close={() => setSaved(null)} viewCatalogue={() => { setSaved(null); setEditing(false); }}
    followUp={saved.added ? { label: 'Add Another Fabric', disabled: busy || refreshing, action: () => { setSaved(null); void open(); } } : undefined}/>}
  {preview && <PreviewDialog {...preview} close={() => setPreview(null)}/>}
  {deleteTarget && <DeleteFabricDialog item={deleteTarget} busy={busy} close={() => setDeleteTarget(null)} confirm={() => void remove(deleteTarget)}/>}</div>;
}
