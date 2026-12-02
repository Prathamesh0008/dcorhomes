"use client";
import { useEffect, useRef, useState } from 'react';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { saveLocalDesign } from '@/lib/local-designs';
import { defaultSelection } from '@/lib/design-options';
import { scenes } from '@/lib/manual-visualizer/manifest';
import { hasLayerShade, resolveLayer, validateDesign, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import { exportDesign } from '@/lib/manual-visualizer/renderer';
import { catalogueChanged, catalogueImage, catalogueMutation, type CatalogueDesign, type PublishedCurtainSelection } from '@/lib/design-catalogue';
import { previewData } from '@/lib/design-preview';
import type { SavedDesignPreview } from '@/components/design-catalogue/DesignSaveConfirmation';

export function useDesignActions(design:VisualizerDesign,records:FabricRecord[],published:PublishedCurtainSelection|null){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [saved,setSaved]=useState<SavedDesignPreview|null>(null),inFlight=useRef(false);
 const urls=useRef(new Map<string,ReturnType<typeof setTimeout>>()),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;urls.current.forEach((timer,url)=>{clearTimeout(timer);URL.revokeObjectURL(url);});urls.current.clear();};},[]);
 useEffect(()=>{setMessage('');setError('');},[design]);
 async function perform(task:()=>Promise<string>){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setMessage('');setError('');
  try{const text=await task();if(mounted.current)setMessage(text);}
  catch(error){if(mounted.current)setError(error instanceof Error?error.message:'Please try again in a moment.');}
  finally{inFlight.current=false;if(mounted.current)setBusy(false);}
 }
 async function saveDevice(clean=validateDesign(design,records)){
  const source=publishedSource(clean);
  const main=hasLayerShade(clean.main)?resolveLayer(clean.main,records):null;
  await saveLocalDesign({id:source?.displayId ?? crypto.randomUUID(),created:Date.now(),name:source?.name,displayId:source?.displayId,selection:{...defaultSelection,fabric:clean.main.fabricId??'',color:main?.hex??'',roomType:scenes.find(scene=>scene.id===clean.sceneId)!.name},status:'manual',visualizer:clean});
  return 'Your design is saved on this device. Find it in Saved designs.';
 }
 function publishedSource(clean:VisualizerDesign){
  return published && JSON.stringify(clean) === JSON.stringify(validateDesign(published.design,records)) ? published : null;
 }
 return {busy,message,error,saved,dismissSaved:()=>setSaved(null),
  download:()=>perform(async()=>{
   const blob=await exportDesign(design,records),url=URL.createObjectURL(blob),anchor=document.createElement('a');
   anchor.href=url;anchor.download='dcorhome-curtains-'+design.sceneId+'.png';anchor.click();
   const timer=setTimeout(()=>{URL.revokeObjectURL(url);urls.current.delete(url);},10000);urls.current.set(url,timer);
   return 'Your curtain design has been downloaded.';
  }),
  save:()=>perform(async()=>{
   const response=await fetch('/api/auth/get-session',{cache:'no-store'});
   if(!response.ok)throw Error('Could not verify your session. Try again or save on this device.');
   if(!(await response.json())?.user)return saveDevice();
   const clean=validateDesign(design,records);
   const source=publishedSource(clean);
   const name=scenes.find(scene=>scene.id===clean.sceneId)?.name || 'Curtain design';
   const input=source ? {publishedId:source.displayId} : {name,design:clean,image:await previewData(clean,records)};
   const {item}=await catalogueMutation<{item:CatalogueDesign}>('POST',input);
   window.dispatchEvent(new CustomEvent(catalogueChanged,{detail:item}));
   if(mounted.current)setSaved({...item,image:catalogueImage(item.id,true)});
   return '';
  }),
  saveDevice:()=>perform(()=>saveDevice()),
 };
}
