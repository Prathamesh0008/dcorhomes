"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { deleteLocalDesign, localDesigns } from '@/lib/local-designs';
import { useFabricRecords } from '../FabricCatalogueProvider';
import { scenes } from '@/lib/manual-visualizer/manifest';
import { hasLayerShade, resolveLayer, validateDesign, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import DesignEnquiryLink from './DesignEnquiryLink';
import { exportDesign } from '@/lib/manual-visualizer/renderer';
import { CurtainDisplayId } from '@/components/design-catalogue/controls';
import { publishedFabricIds } from '@/lib/manual-visualizer/published-material';
import { loadStudioRecords } from '@/lib/manual-visualizer/studio-records-client';
type Saved={id:string;name?:string;displayId?:string;created:number;design:VisualizerDesign;local:boolean};
export default function ManualSavedDesigns({onCount}:{onCount:(count:number)=>void}){
 const catalogue=useFabricRecords(),[records,setRecords]=useState(catalogue),[saved,setSaved]=useState<Saved[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{const changed=()=>setRevision(value=>value+1);window.addEventListener('dcorhome-designs-changed',changed);return()=>window.removeEventListener('dcorhome-designs-changed',changed);},[]);
 useEffect(()=>{const controller=new AbortController();(async()=>{const items:Saved[]=[];const errors:string[]=[];
  try{items.push(...(await localDesigns()).filter(item=>item.visualizer).map(item=>({id:item.id,name:item.name,displayId:item.displayId,created:item.created,design:item.visualizer!,local:true})));}catch{errors.push('On-device designs could not be read.');}
  const available=await loadStudioRecords(catalogue,items.flatMap(item=>publishedFabricIds(item.design)),controller.signal).catch(()=>catalogue);
  if(!controller.signal.aborted){setRecords(available);setSaved(items);onCount(items.length);setMessage(errors.join(' '));}
 })();return()=>controller.abort();},[catalogue,onCount,revision]);
 async function perform(task:()=>Promise<void>){setBusy(true);setMessage('');try{await task();}catch(error){setMessage(error instanceof Error?error.message:'Could not complete this action.');}finally{setBusy(false);}}
 return <section aria-label="Saved manual curtain designs" className="mb-8"><p role="status" className="text-[13px] text-muted">{message}</p>{saved.length>0&&<><h2 className="text-[25px] font-medium">Your manual curtain designs</h2><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{saved.map(item=>{
  const scene=scenes.find(s=>s.id===item.design.sceneId);let summary='';
  try{validateDesign(item.design,records);summary=(['sheer','main'] as const).map(key=>{if(!item.design[key].enabled)return 'No '+key;if(!hasLayerShade(item.design[key]))return 'Choose your main fabric and colour';const layer=resolveLayer(item.design[key],records);return layer.fabric.name+' / '+layer.shadeName;}).join(' · ');}catch{summary='Some original assets or catalogue shades are no longer available.';}
  return <article key={(item.local?'local:':'account:')+item.id} className="min-w-0 border-b border-solid border-[#dedbd2] pb-5"><Link href={'/studio?'+(item.local?'local=':'saved=')+encodeURIComponent(item.id)}><img src={scene?.base} alt="Window reference for this saved curtain configuration" loading="lazy" className="aspect-[4/3] w-full object-cover"/><h3 className="mb-2 mt-3 text-[16px] font-medium">{item.name||scene?.name||'Saved window'}</h3><CurtainDisplayId value={item.displayId}/></Link><p className="text-[12px] leading-6 text-muted">{summary}</p><p className="text-[11px] text-muted">{item.local?'On this device':'In your account'} · {new Date(item.created).toLocaleDateString('en-IN')}<br/>Window reference shown; reopen to reconstruct your curtains.</p><div className="flex flex-wrap gap-x-4 text-[12px]"><Link href={'/studio?'+(item.local?'local=':'saved=')+encodeURIComponent(item.id)} className="inline-flex min-h-11 items-center underline">Reopen</Link><button disabled={busy} className="min-h-11 bg-transparent underline disabled:opacity-40" onClick={()=>perform(async()=>{const blob=await exportDesign(item.design,records),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download='dcorhome-saved-curtains.png';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),10000);})}>Download</button><DesignEnquiryLink design={item.design} records={records} className="inline-flex min-h-11 items-center underline">Enquire</DesignEnquiryLink><button disabled={busy} className="min-h-11 bg-transparent underline disabled:opacity-40" onClick={()=>{if(!confirm('Delete this saved curtain design?'))return;void perform(async()=>{await deleteLocalDesign(item.id);const next=saved.filter(other=>other!==item);setSaved(next);onCount(next.length);});}}>Delete</button></div></article>;
 })}</div></>}</section>;
}
