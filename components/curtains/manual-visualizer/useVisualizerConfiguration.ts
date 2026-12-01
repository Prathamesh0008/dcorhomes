"use client";
import { useEffect, useReducer, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { localDesigns } from '@/lib/local-designs';
import { readManual } from '@/lib/curtains/manual-config';
import { curtainMeasurements, defaultDesign, fromManual, validateDesign, type LayerSelection, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import { configurationReducer, restoreStudioVisit, type ConfigurationAction } from '@/lib/manual-visualizer/configuration';
import { catalogueImage, catalogueRequest, studioConfigurationKey as storageKey, type CatalogueConfiguration } from '@/lib/design-catalogue';
export function useVisualizerConfiguration(records:FabricRecord[]){
 const params=useSearchParams(),query=params.toString();
 const [design,dispatch]=useReducer((design:VisualizerDesign,action:ConfigurationAction)=>configurationReducer(design,action,records),defaultDesign,design=>structuredClone(design));
 const [initialized,setInitialized]=useState(false),[restoreError,setRestoreError]=useState(''),[originalContact,setOriginalContact]=useState('');
 const [legacy,setLegacy]=useState<{original:string;result?:string;name:string;filename?:string}|null>(null);
 useEffect(()=>{
  const search=new URLSearchParams(query),controller=new AbortController(),urls:string[]=[];
  setInitialized(false);setRestoreError('');setOriginalContact('');setLegacy(null);
  (async()=>{try{
   let restored:unknown;
   const catalogueId = search.get('catalogue');
   if(catalogueId){
    const saved = await catalogueRequest<CatalogueConfiguration>('/' + encodeURIComponent(catalogueId), { signal: controller.signal });
    restored = saved.design;
    if (!restored) {
     const response = await fetch(catalogueImage(catalogueId), { signal: controller.signal, cache: 'no-store' });
     if (!response.ok) throw Error('Unable to reopen the saved room preview.');
     const blob = await response.blob();
     if (controller.signal.aborted) return;
     const original = URL.createObjectURL(blob);
     urls.push(original);
     setLegacy({ original, name: saved.selection?.roomType || 'catalogue', filename: 'dcorhome-catalogue-design.jpg' });
    }
   }else if(search.get('local')){
    const saved=(await localDesigns()).find(item=>item.id===search.get('local'));
    if(!saved)throw Error('This saved design is no longer on this device.');
    if(saved.visualizer)restored=saved.visualizer;
    else if(saved.original){
     const original=URL.createObjectURL(saved.original),result=saved.result?URL.createObjectURL(saved.result):undefined;
     urls.push(original,...(result?[result]:[]));
     if(!controller.signal.aborted)setLegacy({original,result,name:saved.selection.fabric});
    }
   }else if(search.get('saved')||search.get('design')){
    throw Error('This is an earlier cloud design. Ask Dcorhome for a private export, then import it in My Saved Designs. The cloud record has not been deleted.');
   }else if(search.get('visualizer'))restored=JSON.parse(search.get('visualizer')!);
   else if(search.get('manual')||search.get('fabric')){
    const config=readManual(Object.fromEntries(search.entries()),records);
    const inspiration={style:(search.get('style')||'').slice(0,100),pattern:(search.get('inspirationPattern')||config.pattern).slice(0,100),room:config.room};
    if(!controller.signal.aborted)setOriginalContact('/contact?'+new URLSearchParams({interest:'Curtain design consultation',designUnavailable:'1'}).toString());
    restored=fromManual(config,records,inspiration);
   }else{
    // Disabled browser storage must not prevent an otherwise working studio.
    let saved:string|null=null;try{saved=localStorage.getItem(storageKey);}catch{}
    if(saved){
     const previous=validateDesign(JSON.parse(saved),records);
     restored=search.has('resumeCatalogue')?previous:restoreStudioVisit(previous);
    }
   }
   if(!controller.signal.aborted){
    const design=restored?validateDesign(restored,records):structuredClone(defaultDesign);
    const measurements=curtainMeasurements({ width:Number(search.get('trackWidth')), drop:Number(search.get('curtainDrop')), unit:search.get('measurementUnit') });
    if(measurements)design.measurements=measurements;
    if(!design.sheer.enabled)design.sheerOptOut=true;
    dispatch({type:'restore',design});
   }
  }catch(error){if(!controller.signal.aborted)setRestoreError(error instanceof Error?error.message:'Your previous design could not be opened.');}
  finally{if(!controller.signal.aborted)setInitialized(true);}})();
  return()=>{controller.abort();urls.forEach(url=>URL.revokeObjectURL(url));};
 },[query,records]);
 useEffect(()=>{if(!initialized||restoreError||new URLSearchParams(query).has('catalogue'))return;try{localStorage.setItem(storageKey,JSON.stringify(validateDesign(design,records)));}catch{}},[design,initialized,restoreError,records,query]);
 function change(action:ConfigurationAction){setRestoreError('');setOriginalContact('');dispatch(action);}
 return {design,initialized,restoreError,originalContact,legacy,
  selectRoom:(id:string)=>change({type:'scene',id}),
  selectLayer:(layer:'main'|'sheer',value:LayerSelection,sheerColorMode?:VisualizerDesign['sheerColorMode'])=>change({type:'layer',layer,value,sheerColorMode}),
  startFresh:()=>change({type:'restore',design:structuredClone(defaultDesign)}),
 };
}
