"use client";
import { useEffect, useReducer, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { localDesigns } from '@/lib/local-designs';
import { readManual } from '@/lib/curtains/manual-config';
import { curtainMeasurements, defaultDesign, fromManual, matchSheerToMain, validateDesign, type LayerSelection, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import { configurationReducer, restoreStudioVisit, type ConfigurationAction } from '@/lib/manual-visualizer/configuration';
import { catalogueImage, catalogueRequest, studioConfigurationKey as storageKey, type CatalogueConfiguration, type PublishedCurtainSelection } from '@/lib/design-catalogue';
import { publishedFabricIds, publishedLayer, type StudioLayer } from '@/lib/manual-visualizer/published-material';
import { loadStudioRecords } from '@/lib/manual-visualizer/studio-records-client';
export function useVisualizerConfiguration(records:FabricRecord[]){
 const params=useSearchParams(),query=params.toString();
 const [studioRecords,setStudioRecords]=useState(records);
 const [handoffLayer,setHandoffLayer]=useState<StudioLayer|null>(null);
 const [design,dispatch]=useReducer((design:VisualizerDesign,action:ConfigurationAction)=>configurationReducer(design,action,studioRecords),defaultDesign,design=>structuredClone(design));
 const [initialized,setInitialized]=useState(false),[restoreError,setRestoreError]=useState(''),[originalContact,setOriginalContact]=useState('');
 const [legacy,setLegacy]=useState<{original:string;result?:string;name:string;filename?:string}|null>(null);
 const [published,setPublished]=useState<PublishedCurtainSelection|null>(null);
 useEffect(()=>{
  const search=new URLSearchParams(query),controller=new AbortController(),urls:string[]=[];
  setInitialized(false);setRestoreError('');setOriginalContact('');setLegacy(null);setPublished(null);setHandoffLayer(null);
  let available=records;
  const loaded=new Set<string>();
  async function loadFabrics(ids:string[]){
   const missing=ids.filter(id=>!loaded.has(id));
   if(!missing.length)return;
   available=await loadStudioRecords(available,missing,controller.signal);
   missing.forEach(id=>loaded.add(id));
  }
  (async()=>{try{
   let restored:unknown;
   let source:PublishedCurtainSelection|undefined;
   const catalogueId = search.get('catalogue');
   const publishedId = search.get('curtain');
   const handoffId=search.get('studioFabric');
   if(handoffId){
    const target=search.get('studioLayer'), shade=search.get('studioShade');
    if((target!=='main'&&target!=='sheer')||!shade)throw Error('Choose a fabric shade and curtain layer.');
    await loadFabrics([handoffId]);
    const fabric=available.find(item=>item.id===handoffId);
    const selected=fabric&&publishedLayer(fabric,shade,target);
    if(!selected)throw Error('This shade is unavailable or does not have a supported preview for the selected curtain layer.');
    restored={...structuredClone(defaultDesign),[target]:selected,photoCustomized:true,...(target==='sheer'?{sheerColorMode:'manual'}:{})};
    if(!controller.signal.aborted)setHandoffLayer(target);
   }else if(publishedId){
    source = await catalogueRequest<PublishedCurtainSelection>('/published?id=' + encodeURIComponent(publishedId), { signal: controller.signal });
    restored = source.design;
   }else if(catalogueId){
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
    if(saved.visualizer){
     restored=saved.visualizer;
     if(saved.displayId&&saved.name)source={displayId:saved.displayId,name:saved.name,design:saved.visualizer};
    }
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
     const stored:unknown=JSON.parse(saved);
     await loadFabrics(publishedFabricIds(stored));
     const previous=validateDesign(stored,available);
     restored=search.has('resumeCatalogue')?previous:restoreStudioVisit(previous);
    }
   }
   await loadFabrics(publishedFabricIds(restored));
   if(!controller.signal.aborted){
    const design=restored?validateDesign(restored,available):structuredClone(defaultDesign);
    if(!design.sheer.enabled)design.sheerOptOut=true;
    if(source)setPublished({...source,design:matchSheerToMain(design,available)});
    const measurements=curtainMeasurements({ width:Number(search.get('trackWidth')), drop:Number(search.get('curtainDrop')), unit:search.get('measurementUnit') });
    setStudioRecords(available);
    dispatch({type:'restore',design:measurements?{...design,measurements}:design});
   }
  }catch(error){if(!controller.signal.aborted)setRestoreError(error instanceof Error?error.message:'Your previous design could not be opened.');}
  finally{if(!controller.signal.aborted)setInitialized(true);}})();
  return()=>{controller.abort();urls.forEach(url=>URL.revokeObjectURL(url));};
 },[query,records]);
 useEffect(()=>{if(!initialized||restoreError||new URLSearchParams(query).has('catalogue'))return;try{localStorage.setItem(storageKey,JSON.stringify(validateDesign(design,studioRecords)));}catch{}},[design,initialized,restoreError,studioRecords,query]);
 function change(action:ConfigurationAction){setRestoreError('');setOriginalContact('');dispatch(action);}
 return {design,initialized,restoreError,originalContact,legacy,published,records:studioRecords,handoffLayer,
  selectRoom:(id:string)=>change({type:'scene',id}),
  selectLayer:(layer:'main'|'sheer',value:LayerSelection,sheerColorMode?:VisualizerDesign['sheerColorMode'])=>change({type:'layer',layer,value,sheerColorMode}),
  startFresh:()=>change({type:'restore',design:structuredClone(defaultDesign)}),
 };
}
