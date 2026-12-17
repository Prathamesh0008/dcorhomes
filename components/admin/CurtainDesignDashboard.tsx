
// components\admin\CurtainDesignDashboard.tsx
"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Search, LayoutGrid, List, ImageIcon, MoreHorizontal, ArrowLeft } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useAdminData } from './AdminData';
import { CardsSkeleton, StatSkeleton } from './AdminSkeleton';
import { AdminPagination, adminPageSize } from './AdminPagination';
import type { DesignList, DesignListItem as Item } from '@/lib/admin-draft-list';
import { scenes } from '@/lib/manual-visualizer/manifest';
import type { VisualizerDesign } from '@/lib/manual-visualizer/model';
import DesignCatalogue from '@/components/design-catalogue/DesignCatalogue';
import DesignEditor from '@/components/design-catalogue/DesignEditor';
import { catalogueRecords } from '@/data/catalogue';
import { catalogueImage, curtainCatalogueImage, notifyCurtainCatalogueChanged } from '@/lib/design-catalogue';
import { previewData } from '@/lib/design-preview';
import { CurtainDisplayId } from '@/components/design-catalogue/controls';
import DesignSaveConfirmation, { type SavedDesignPreview } from '@/components/design-catalogue/DesignSaveConfirmation';
import SavedImageGallery from '@/components/design-catalogue/SavedImageGallery';
import FabricImages, { type SelectedFabricImage } from './FabricImages';
import { uploadFabricImage } from '@/lib/fabric-image-upload';

const LayerChoices = dynamic(() => import('@/components/curtains/manual-visualizer/LayerChoices'));
const WindowPreview = dynamic(() => import('@/components/curtains/manual-visualizer/WindowPreview'));
const draftUrl = '/api/admin/drafts?kind=design';
const listUrl = draftUrl + '&summary=1';
async function editorData() {
  const model = await import('@/lib/manual-visualizer/model');
  return { ...model, catalogueRecords };
}
const primary='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#20372E] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50';
const secondary='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm hover:bg-[#F5F6F2] disabled:opacity-50';
const control='mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#DFE4DA] bg-white px-3 py-2 text-sm outline-none focus:border-[#20372E]';
function object(text:string):Record<string,unknown>|null {try{const value:unknown=JSON.parse(text);return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;}catch{return null;}}
function retained(original:unknown, normalized:unknown):boolean {if(original===null||typeof original!=='object')return Object.is(original,normalized);if(!normalized||typeof normalized!=='object'||Array.isArray(original)!==Array.isArray(normalized))return false;return Object.entries(original).every(([key,value])=>retained(value,(normalized as Record<string,unknown>)[key]));}
const scenesById = new Map<string, (typeof scenes)[number]>(scenes.map(scene => [scene.id, scene]));
function sceneFor(design: unknown) {
  return design && typeof design === 'object' ? scenesById.get((design as { sceneId?: string }).sceneId || '') : undefined;
}
const sceneImage = (design: unknown) => {
  const scene = sceneFor(design);
  return scene?.thumbnail || scene?.base;
};
function Thumbnail({design,image}:{design:unknown;image?:string}){const src=image||sceneImage(design);return <div className="grid aspect-[16/10] place-items-center overflow-hidden bg-[#F5F6F2]">{src?<img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover"/>:<ImageIcon size={24} className="text-[#738377]"/>}</div>;}
function PreviewDialog({item,close}:{item:Item;close:()=>void}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const el=ref.current!,previous=document.activeElement as HTMLElement|null;el.showModal();return()=>{el.close();previous?.focus();};},[]);return <dialog ref={ref} aria-labelledby="design-preview-title" onCancel={e=>{e.preventDefault();close();}} className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#DFE4DA] bg-white p-0 text-[#20372E] backdrop:bg-black/40"><div className="space-y-3 p-5"><h2 id="design-preview-title" className="m-0 text-lg font-medium">{item.name}</h2><CurtainDisplayId value={item.displayId}/><SavedImageGallery images={item.images?.length ? item.images : [item.image || sceneImage(item.design)].filter((source): source is string => Boolean(source))} name={item.name}/><p className="mt-2 text-sm text-[#738377]">{sceneFor(item.design)?.name || 'Room reference unavailable'}{!item.image && ' ? Room reference'}</p><button autoFocus type="button" onClick={close} className={`${secondary} mt-4`}>Close</button></div></dialog>;}
export default function CurtainDesignDashboard(){
 const adminData = useAdminData();
 const [list,setList]=useState(() => adminData.cached<DesignList>(listUrl)),[page,setPage]=useState(1),
 [editor,setEditor]=useState<Awaited<ReturnType<typeof editorData>> | null>(null),[loading,setLoading]=useState(!list),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[query,setQuery]=useState(''),[view,setView]=useState<'grid'|'list'>('grid'),[adding,setAdding]=useState(false),[preview,setPreview]=useState<Item|null>(null);
 const draftSource = useMemo(() => ({
   list: async () => (await adminData.read<DesignList>(listUrl)).items,
   read: async (id: string) => (await adminData.read<{ payload: unknown }>(draftUrl + '&id=' + encodeURIComponent(id))).payload,
 }), [adminData]);
 const [refreshing,setRefreshing]=useState(false);
 const [displayId,setDisplayId]=useState<string>(),[published,setPublished]=useState(false);
 const [saved,setSaved]=useState<{item:SavedDesignPreview;draftStatus?:string}|null>(null);
 const saving=useRef(false);
 const [gallery,setGallery]=useState<string[]>([]);
 const [selectedImages,setSelectedImages]=useState<Record<string,SelectedFabricImage>>({});
 const selectedImageUrls=useRef(new Set<string>());
 const releaseImages=useCallback(() => {
   for (const url of selectedImageUrls.current) URL.revokeObjectURL(url);
   selectedImageUrls.current.clear();
 }, []);
 useEffect(() => releaseImages, [releaseImages]);
 function clearImages() { releaseImages(); setSelectedImages({}); }
 function replaceImage(index:number,replacements:string[] = []) {
   const path = gallery[index];
   const old = selectedImages[path];
   if (old && selectedImageUrls.current.delete(old.preview)) URL.revokeObjectURL(old.preview);
   if (old) setSelectedImages(previous => { const next = { ...previous }; delete next[path]; return next; });
   setGallery(paths => paths.flatMap((value,i) => i === index ? replacements : [value]));
 }
 function selectImages(files:SelectedFabricImage[],replaceIndex?:number) {
   const paths = files.map(file => file.path);
   if (replaceIndex === undefined) setGallery(previous => [...previous, ...paths]);
   else replaceImage(replaceIndex, paths);
   for (const file of files) selectedImageUrls.current.add(file.preview);
   setSelectedImages(previous => ({ ...previous, ...Object.fromEntries(files.map(file => [file.path,file])) }));
 }
 const [editing,setEditing]=useState(false),[id,setId]=useState(''),[name,setName]=useState(''),[revision,setRevision]=useState(0),[json,setJson]=useState(''),[initial,setInitial]=useState('');
 const data=useMemo(()=>object(json),[json]), dirty=editing&&JSON.stringify([id,name,json,published,gallery])!==initial;
 const validated=useMemo(()=>{if(!data||!editor)return null;try{return editor.validateDesign(data,editor.catalogueRecords);}catch{return null;}},[data,editor]);
  const load = useCallback(async () => {
    try { setList(await adminData.read<DesignList>(listUrl, 10_000)); }
    finally { setLoading(false); }
  }, [adminData]);
  const reload = useCallback(() => { adminData.invalidate(draftUrl); return load(); }, [adminData, load]);
  useEffect(() => { void load().catch(error => setMessage(error.message)); }, [load]);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>event.preventDefault();const navigate=(event:MouseEvent)=>{if(event.target instanceof Element && event.target.closest('a[href]')&&!window.confirm('Discard unsaved design changes?')){event.preventDefault();event.stopPropagation();}};window.addEventListener('beforeunload',warn);document.addEventListener('click',navigate,true);return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',navigate,true);};},[dirty]);
 const canLeave=()=>!dirty||window.confirm('Discard unsaved design changes?');
 async function open(item?: Item) {
   if (busy || refreshing || !canLeave()) return;
   setBusy(true); setMessage('');
   try {
     const [tools, draft] = await Promise.all([
       editor || editorData(),
       item ? adminData.read<{ payload: unknown; name: string; revision: number; displayId: string; published: boolean; gallery?: string[] }>(draftUrl + '&id=' + encodeURIComponent(item.id)) : null,
     ]);
     const nextId = item?.id || crypto.randomUUID(), nextName = draft?.name || '', text = JSON.stringify(draft?.payload || tools.defaultDesign, null, 2);
     const nextGallery = draft?.gallery || [];
     clearImages(); setGallery(nextGallery);
     setEditor(tools); setId(nextId); setName(nextName); setRevision(draft?.revision || 0);
     setDisplayId(draft?.displayId); setPublished(draft?.published === true);
     setJson(text); setInitial(JSON.stringify([nextId, nextName, text, draft?.published === true, nextGallery])); setEditing(true);
   } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to open design.'); }
   finally { setBusy(false); }
 }
 function update(key:string,value:unknown){if(!data)return;setJson(JSON.stringify({...data,[key]:value},null,2));}
 function updateLayer(key:'main'|'sheer',value:VisualizerDesign['main'],mode?:VisualizerDesign['sheerColorMode']){if(!data)return;const old=data[key]&&typeof data[key]==='object'?data[key] as Record<string,unknown>:{};const next={...old,...value};if(value.previewColorId!==undefined)delete next.variantId;else if(value.variantId!==undefined)delete next.previewColorId;setJson(JSON.stringify({...data,[key]:next,...(mode?{sheerColorMode:mode}:{})},null,2));}
 async function save(event:FormEvent) {
   event.preventDefault();
   if (saving.current || busy) return;
   if (!data || !validated) { setMessage('Correct the configuration before saving.'); return; }
   if (!retained(data, validated)) { setMessage('This configuration contains values that the existing save validator would change or remove. Review Advanced Configuration before saving.'); return; }
   if (gallery.length > 30) { setMessage('Choose up to 30 curtain images.'); return; }
   saving.current = true;
   setBusy(true);
   setMessage('');
   try {
     for (const path of gallery) {
       if (selectedImages[path]) await uploadFabricImage(id, selectedImages[path], 'design');
     }
     const image = gallery.length ? undefined : await previewData(validated, catalogueRecords).catch(error => {
       if (published) throw error;
       return undefined;
     });
     const response = await fetch(draftUrl, {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ kind: 'design', id, name, payload: data, revision, published, image, gallery }),
     });
     const result = await response.json();
     if (!response.ok || !result.success) throw Error(result.error || 'Unable to save design.');
     setDisplayId(result.displayId);
     setRevision(result.revision);
     setInitial(JSON.stringify([id, name, json, published, gallery]));
     clearImages();
     notifyCurtainCatalogueChanged();
     setSaved({
       item: { name: name.trim(), displayId: result.displayId, image: gallery[0] || (image ? curtainCatalogueImage(result.displayId, true, true, result.revision) : sceneImage(validated)) },
       draftStatus: revision ? 'Curtain design updated successfully!' : 'Curtain design saved successfully!',
     });
     try { await reload(); }
     catch { setMessage('Design saved. Reload records to refresh the dashboard.'); }
   } catch (error) {
     setMessage(error instanceof Error ? error.message : 'Unable to save design.');
   } finally {
     saving.current = false;
     setBusy(false);
   }
 }
 async function remove(item:Item){if(item.revision===undefined||!window.confirm('Remove this private draft?'))return;setBusy(true);try{const response=await fetch('/api/admin/drafts',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'design',id:item.id,revision:item.revision})}),result=await response.json();if(!response.ok)throw Error(result.error||'Unable to remove draft.');notifyCurtainCatalogueChanged();await reload();setMessage('Draft removed.');}catch(e){setMessage(e instanceof Error?e.message:'Unable to remove draft.');}finally{setBusy(false);}}
 const visible = useMemo(() => {
   const search = query.trim().toLowerCase();
   return (list?.items || []).filter(item => [item.name, item.id, item.displayId, sceneFor(item.design)?.name].join(' ').toLowerCase().includes(search));
 }, [list, query]);
 const limited = useMemo(() => list?.items.some(item => item.revision === undefined), [list]);
  const pages = Math.max(1, Math.ceil(visible.length / adminPageSize));
  const activePage = Math.min(page, pages);
  const pageItems = visible.slice((activePage - 1) * adminPageSize, activePage * adminPageSize);
 return <div className="min-w-0 space-y-6 text-[#20372E]"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-[10px] uppercase tracking-[.22em] text-[#738377]">Administration</p><h1 className="text-3xl font-medium tracking-tight">Curtain Designs</h1><p className="mt-2 text-sm text-[#738377]">Manage your private catalogue and publish designs to Fabrics.</p></div><div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={busy} onClick={()=>void reload().then(()=>setMessage('Records reloaded.')).catch(e=>setMessage(e.message))}><RefreshCw size={16}/>Reload Records</button><button type="button" className={primary} disabled={busy} onClick={() => void open()}><Plus size={16}/>Create Draft</button></div></div>
 {!editing && <DesignCatalogue records={catalogueRecords} drafts={draftSource}/>} {adding && validated && <DesignEditor options={{ current: validated }} records={catalogueRecords} close={() => setAdding(false)} onSaved={(item, status) => { setAdding(false); setMessage(status); setSaved({ item: { ...item, image: catalogueImage(item.id, true) } }); }}/>}
 {saved && <DesignSaveConfirmation item={saved.item} close={() => setSaved(null)} message={saved.draftStatus} savedDesigns={!saved.draftStatus} catalogueHref={saved.draftStatus ? '/admin/fabrics#curtain-designs' : undefined}/>} {message&&<p role="status" className="rounded-lg border border-[#DFE4DA] bg-white p-3 text-sm">{message}</p>}
 {editing&&editor?<><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={secondary} onClick={()=>{if(canLeave()){clearImages();setEditing(false);setMessage('');}}}><ArrowLeft size={16}/>Back to designs</button><button type="button" className={primary} disabled={!validated || busy} onClick={() => setAdding(true)}><Plus size={16}/>Add Current Design to Catalogue</button></div><form onSubmit={save} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]"><div className="min-w-0 space-y-4"><section className="rounded-xl border border-[#DFE4DA] bg-white p-5"><h2 className="text-lg font-medium">{revision?'Edit Design':'Add Design'}</h2><h3 className="mb-4 mt-5 text-sm font-medium">General Information</h3><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-medium">Internal ID<input className={control} value={id} readOnly pattern="[a-z0-9][a-z0-9-]{1,59}"/></label><label className="text-xs font-medium">Name<input className={control} value={name} required minLength={2} maxLength={100} onChange={e=>setName(e.target.value)}/><CurtainDisplayId value={displayId}/></label><label className="text-xs font-medium">Room<select className={control} value={typeof data?.sceneId==='string'?data.sceneId:''} onChange={e=>update('sceneId',e.target.value)} disabled={!data}><option value="">Choose room</option>{scenes.filter(s=>s.status==='sample').map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="text-xs font-medium">Sheer colour mode<select className={control} value={typeof data?.sheerColorMode==='string'?data.sheerColorMode:''} disabled={!data} onChange={e=>{if(!data)return;const next={...data};if(e.target.value)next.sheerColorMode=e.target.value;else delete next.sheerColorMode;setJson(JSON.stringify(next,null,2));}}><option value="">Default</option><option value="auto">Automatic</option><option value="manual">Manual</option></select></label>{(['style','pattern','room'] as const).map(key => <label key={key} className="text-xs font-medium">Inspiration {key}<input className={control} maxLength={100} disabled={!data} value={data?.inspiration && typeof data.inspiration === 'object' ? String((data.inspiration as Record<string, unknown>)[key] || '') : ''} onChange={e => { if (!data) return; const existing = data.inspiration && typeof data.inspiration === 'object' ? data.inspiration as Record<string, unknown> : {}; update('inspiration', { style: '', pattern: '', room: '', ...existing, [key]: e.target.value }); }}/></label>)}</div></section><section className="rounded-xl border border-[#DFE4DA] bg-white p-5"><h3 className="text-sm font-medium">Fabric and Style</h3>{validated?(['main','sheer'] as const).map(layer=><div key={layer} className="mt-5 border-t border-[#DFE4DA] pt-4"><h4 className="mb-3 text-sm font-medium capitalize">{layer} curtain</h4><LayerChoices layer={layer} value={validated[layer]} records={editor.catalogueRecords} sheerColorMode={validated.sheerColorMode} onChange={(value,mode)=>updateLayer(layer,value,mode)}/></div>):<p className="mt-3 text-sm text-[#738377]">Correct the configuration in Advanced Configuration to use fabric controls.</p>}</section><FabricImages subject="Curtain" paths={gallery} selected={selectedImages} shades={[]} disabled={busy}
   onSelect={selectImages} onRemove={replaceImage} onCover={index => setGallery(paths => [paths[index], ...paths.filter((_, i) => i !== index)])}/><details className="rounded-xl border border-[#DFE4DA] bg-white p-5"><summary className="cursor-pointer text-sm font-medium">Advanced Configuration</summary><label className="mt-4 block text-xs font-medium">Design JSON<textarea className={`${control} min-h-96 font-mono`} value={json} onChange={e=>setJson(e.target.value)} spellCheck={false} aria-invalid={!data}/></label><p className="mt-2 text-xs leading-5 text-[#738377]">Nested configuration is retained when using the visual controls. The existing validator rejects unsupported or unavailable values.</p></details><label className="flex items-start gap-2 text-sm">
   <input type="checkbox" checked={published} disabled={busy} onChange={event => setPublished(event.target.checked)} className="mt-1 size-4 shrink-0 accent-[#20372E]"/>
   <span>Publish to the Fabrics catalogue<span className="mt-1 block text-xs text-[#516458]">Published designs are visible to customers.</span></span>
 </label><div className="flex flex-wrap gap-2"><button type="submit" className={primary} disabled={busy||!data}>{busy ? 'Saving?' : published ? 'Save and Publish' : 'Save draft'}</button><button type="button" className={secondary} disabled={busy} onClick={()=>{if(canLeave()){clearImages();setEditing(false);}}}>Cancel</button><button type="button" className={secondary} disabled={busy} onClick={()=>{if(window.confirm('Replace the current configuration with the starter design?'))setJson(JSON.stringify(editor.defaultDesign,null,2));}}>Use starter design</button>{revision>0&&<button type="button" disabled={busy} className="min-h-11 px-3 text-sm text-[#99463b] underline" onClick={()=>{const item=list?.items.find(i=>i.id===id);if(item&&window.confirm('Remove this private draft?')){setBusy(true);void fetch('/api/admin/drafts',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'design',id,revision})}).then(async r=>{const result=await r.json();if(!r.ok)throw Error(result.error||'Unable to delete draft.');setEditing(false);notifyCurtainCatalogueChanged();await reload();setMessage('Draft removed.');}).catch(e=>setMessage(e.message)).finally(()=>setBusy(false));}}}>Delete draft</button>}</div></div><aside className="min-w-0 rounded-xl border border-[#DFE4DA] bg-white p-4"><h2 className="mb-4 text-sm font-medium">Design preview</h2>{gallery.length ? <SavedImageGallery key={gallery.join('|')} images={gallery.map(path => selectedImages[path]?.preview || path)} name={name || 'Curtain preview'}/> : validated?<WindowPreview design={validated} records={editor.catalogueRecords} onReady={()=>{}} onSelectSample={()=>update('sceneId',scenes.find(s=>s.status==='sample')?.id)}/>:<><Thumbnail design={data}/><p className="mt-3 text-xs leading-5 text-[#738377]">Room reference shown. Correct the configuration to render the design.</p></>}</aside></form></>:<details className="space-y-4 rounded-xl border border-[#DFE4DA] p-4"><summary className="cursor-pointer font-medium">Administration Drafts</summary><div className="grid grid-cols-2 gap-3"><div className="rounded-xl border border-[#DFE4DA] bg-white p-4"><p className="text-sm text-[#738377]">Total Designs</p><p className="mt-2 text-2xl font-medium">{loading ? <StatSkeleton/> : list?.items.length ?? '—'}</p></div><div className="rounded-xl border border-[#DFE4DA] bg-white p-4"><p className="text-sm text-[#738377]">Draft Designs</p><p className="mt-2 text-2xl font-medium">{loading ? <StatSkeleton/> : list?.items.filter(item => !item.published).length ?? '—'}</p></div></div><div className="flex flex-wrap gap-2 rounded-xl border border-[#DFE4DA] bg-white p-4"><label className="relative min-w-0 flex-1 basis-full sm:basis-64"><span className="sr-only">Search designs</span><Search size={16} className="absolute left-3 top-3.5 text-[#738377]"/><input className={`${control} !mt-0 pl-10`} placeholder="Search designs" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><button type="button" aria-label="Grid view" aria-pressed={view==='grid'} className={secondary} onClick={()=>setView('grid')}><LayoutGrid size={17}/></button><button type="button" aria-label="List view" aria-pressed={view==='list'} className={secondary} onClick={()=>setView('list')}><List size={17}/></button></div>{limited&&<p className="text-xs leading-5 text-[#738377]">All designs are available to export. Editing and deletion are available for the 100 most recently updated drafts supplied by the existing editor API.</p>}{loading?<CardsSkeleton label="Loading designs"/>:!visible.length?<p className="rounded-xl border border-[#DFE4DA] bg-white p-8 text-center text-sm text-[#738377]">{list ? 'No designs found.' : 'Designs unavailable.'}</p> : <><div className={view==='grid'?'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4':'grid gap-3'}>{pageItems.map(item=><article key={item.id} className={`flex min-w-0 flex-col rounded-xl border border-[#DFE4DA] bg-white ${view==='list'?'sm:flex-row sm:items-center':''}`}><div className={view==='list'?'overflow-hidden rounded-t-xl sm:w-40 sm:shrink-0 sm:rounded-l-xl sm:rounded-tr-none':'overflow-hidden rounded-t-xl'}><Thumbnail design={item.design} image={item.image}/></div><div className="flex min-w-0 flex-1 flex-col p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="m-0 break-words font-medium">{item.name}</h2><CurtainDisplayId value={item.displayId}/><p className="mt-1 text-xs text-[#738377]">{sceneFor(item.design)?.name || 'Room reference unavailable'}</p></div><span className="rounded-md bg-[#E8F0E3] px-2 py-1 text-xs">{item.published ? 'Published' : 'Draft'}</span></div><div className="mt-auto flex items-center gap-1 pt-4"><button type="button" disabled={item.revision===undefined||busy} title={item.revision===undefined?'Outside the recent editing limit':undefined} onClick={() => void open(item)} className={`${primary} shrink-0 whitespace-nowrap px-1.5! text-xs!`}>Edit Design</button><button type="button" onClick={()=>setPreview(item)} className={`${secondary} shrink-0 whitespace-nowrap px-1.5! text-xs!`}>Preview</button><details className="relative ml-auto shrink-0"><summary aria-label={`Actions for ${item.name}`} className="grid h-11 w-8 cursor-pointer list-none place-items-center rounded-lg hover:bg-[#F5F6F2]"><MoreHorizontal size={19}/></summary><div className="absolute right-0 z-10 w-40 rounded-lg border border-[#DFE4DA] bg-white p-1 shadow-lg"><button type="button" onClick={()=>setPreview(item)} className="min-h-11 w-full px-3 text-left text-sm">Preview</button><button type="button" disabled={busy||item.revision===undefined} onClick={()=>void remove(item)} className="min-h-11 w-full px-3 text-left text-sm text-[#99463b] disabled:opacity-50">Delete draft</button></div></details></div></div></article>)}</div><AdminPagination page={activePage} pages={pages} onChange={setPage}/></>}</details>}{preview&&<PreviewDialog item={preview} close={()=>setPreview(null)}/>}</div>;
}
