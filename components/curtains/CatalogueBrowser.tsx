"use client";
import { useEffect,useRef,useState,useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import type { FabricCategory } from '@/lib/curtains/categories';
import { fabricCatalogueChanged,facetKeys,numericKeys,swatchHref,swatchParams,type SwatchQuery,type SwatchResult } from '@/lib/curtains/swatch-query';
import Container from '@/components/ui/Container';
import SwatchFilters,{facetLabels} from './SwatchFilters';
import FabricSwatchGrid from './FabricSwatchGrid';
import SwatchPagination from './SwatchPagination';
import { SavedFabricsProvider } from './SavedFabrics';
import { SwatchToolbar,AppliedSwatchFilters,swatchControl as control } from './SwatchToolbar';
export default function CatalogueBrowser({result:repositoryResult,query,categories:repositoryCategories}:{result:SwatchResult;query:SwatchQuery;categories:FabricCategory[]}){
 const router=useRouter(),dialog=useRef<HTMLDialogElement>(null),draft=useRef(query),timer=useRef<ReturnType<typeof setTimeout>|null>(null),[filters,setFilters]=useState(query),[pending,start]=useTransition();
 const queryKey=swatchParams(query).toString();
 const [live,setLive]=useState<{key:string;result:SwatchResult;categories:FabricCategory[]}>();
 const result=live?.key===queryKey?live.result:repositoryResult;
 const categories=live?.key===queryKey?live.categories:repositoryCategories;
 useEffect(()=>{
  let request:AbortController|undefined;
  async function refresh(){
   if(request)return;
   const current=new AbortController();
   request=current;
   try{
    const response=await fetch('/api/fabrics?live=1&'+queryKey,{cache:'no-store',signal:current.signal});
    if(!response.ok)return;
    const {result,categories}=await response.json();
    if(!current.signal.aborted)setLive({key:queryKey,result,categories});
   }catch{/* Repository results remain available. */}
   finally{if(request===current)request=undefined;}
  }
  void refresh();
  window.addEventListener('focus',refresh);
  const channel=typeof BroadcastChannel==='undefined'?undefined:new BroadcastChannel(fabricCatalogueChanged);
  channel?.addEventListener('message',refresh);
  document.addEventListener('visibilitychange',refresh);
  const poll=window.setInterval(refresh,15000);
  return()=>{request?.abort();window.clearInterval(poll);channel?.close();window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[queryKey]);
 useEffect(()=>{draft.current=query;setFilters(query);},[query]);useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 function change(next:SwatchQuery){const slow=next.q!==draft.current.q||numericKeys.some(k=>next[k]!==draft.current[k]);draft.current=next;setFilters(next);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>start(()=>router.push(swatchHref(next),{scroll:false})),slow?350:0);}
 function clear(){change({...draft.current,q:'',page:1,filters:Object.fromEntries(facetKeys.map(k=>[k,[] as string[]])) as SwatchQuery['filters'],...Object.fromEntries(numericKeys.map(k=>[k,undefined]))});}
 const chips=[...(filters.q?[{id:'q',label:`Search: ${filters.q}`,remove:()=>change({...filters,q:'',page:1})}]:[]),...facetKeys.flatMap(key=>filters.filters[key].map(value=>({id:key+value,label:`${facetLabels[key]}: ${key==='category'?categories.find(c=>c.id===value)?.name||value:value}`,remove:()=>change({...filters,page:1,filters:{...filters.filters,[key]:filters.filters[key].filter(v=>v!==value)}})}))),...numericKeys.filter(k=>filters[k]!==undefined).map(k=>({id:k,label:`${k.startsWith('width')?'Width (cm)':k.startsWith('gsm')?'Weight (GSM)':'Rub count'} ${k.endsWith('Min')?'≥':'≤'} ${filters[k]}`,remove:()=>change({...filters,[k]:undefined,page:1})}))];
 const panel=<><AppliedSwatchFilters chips={chips} onClear={clear}/><SwatchFilters query={filters} result={result} categories={categories} onChange={change} onClear={clear}/></>;
 return <SavedFabricsProvider><div className="bg-white"><Container className="max-w-[1480px] pb-12 pt-5"><nav aria-label="Breadcrumb" className="flex gap-2 text-[12px] text-muted"><Link href="/">Home</Link><span>/</span><Link href="/collections">Fabrics</Link><span>/</span><span aria-current="page">Swatch Search</span></nav><div className="mb-5 mt-4 flex flex-wrap items-center justify-between gap-3 bg-[#263b30] px-5 py-4 text-white"><h1 className="m-0 text-[23px] font-medium tracking-[-.3px] md:text-[27px]">Fabric Swatch Search</h1></div><p className="mb-5 max-w-3xl text-[13px] leading-6 text-muted">Explore curtain fabric textures and colour directions, then compare physical samples before making a final choice. Use the filters to narrow your references; ask Dcorhome to confirm materials and technical details.</p>{result.demo&&<p className="mb-5 text-[12px] leading-5 text-muted">Demo fabric references are shown while the supplier catalogue is being prepared. Digital shades are approximate; availability and technical specifications require confirmation.</p>}
 <div className="grid items-start gap-6 lg:grid-cols-[210px_minmax(0,1fr)] xl:gap-7"><aside aria-label="Fabric filters" className="hidden lg:block">{panel}</aside><section aria-label="Fabric swatch results" aria-busy={pending} className="min-w-0"><SwatchToolbar query={filters} result={result} pending={pending} filterCount={chips.length} onFilters={()=>dialog.current?.showModal()} onChange={change}/>
 {result.items.length?<FabricSwatchGrid items={result.items}/>:<div className="bg-cream p-7 md:p-12"><h2 className="text-[24px] font-medium">No matching fabric shades</h2><p className="text-[14px] leading-7 text-muted">Remove a filter or search another fabric, shade or code. Technical ranges only match supplier-confirmed specifications.</p><button type="button" onClick={clear} className="min-h-11 underline">Clear filters</button><Link href="/contact?interest=Curtain%20fabrics" className="ml-5 inline-flex min-h-11 items-center underline">Contact us</Link></div>}
 <SwatchPagination query={filters} pages={result.pages} page={result.page} total={result.total}/><div className="mt-5 flex justify-end"><label className="flex items-center gap-3 text-[12px]">Show<select aria-label="Items per page" value={filters.pageSize} onChange={e=>change({...draft.current,pageSize:Number(e.target.value),page:1})} className={control}>{[12,24,48,90].map(n=><option key={n} value={n}>{n}</option>)}</select>per page</label></div></section></div>
 <dialog ref={dialog} aria-labelledby="swatch-filter-title" className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(92vw,390px)] overflow-y-auto border-0 bg-paper p-5 text-ink backdrop:bg-black/40"><div className="mb-4 flex items-center justify-between"><h2 id="swatch-filter-title" className="text-[24px] font-medium">Filter fabrics</h2><button type="button" aria-label="Close filters" onClick={()=>dialog.current?.close()} className="grid h-11 w-11 place-items-center"><X size={20}/></button></div>{panel}<button type="button" onClick={()=>dialog.current?.close()} className="sticky bottom-0 mt-5 min-h-12 w-full bg-ink px-5 text-[14px] text-paper">{pending?'Updating…':`View ${result.total} shades`}</button></dialog></Container></div></SavedFabricsProvider>;
}
