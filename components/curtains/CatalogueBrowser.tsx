    "use client";
    import { useEffect,useState,useTransition } from 'react';
    import Link from 'next/link';
    import { useRouter } from 'next/navigation';
    import type { FabricCategory } from '@/lib/curtains/categories';
    import { parseSwatchQuery,swatchHref,swatchParams,type SwatchQuery,type SwatchResult } from '@/lib/curtains/swatch-query';
    import { useLiveFabrics } from '@/lib/curtains/use-live-fabrics';
    import Container from '@/components/ui/Container';
    import SwatchFilters,{facetLabels,visibleFacets} from './SwatchFilters';
    import FabricSwatchGrid from './FabricSwatchGrid';
    import SwatchPagination from './SwatchPagination';
    import { SavedFabricsProvider } from './SavedFabrics';
    import { SwatchToolbar,AppliedSwatchFilters,swatchControl as control } from './SwatchToolbar';
    export default function CatalogueBrowser({result:repositoryResult,query,categories:repositoryCategories}:{result:SwatchResult;query:SwatchQuery;categories:FabricCategory[]}){
    const router=useRouter(),[filters,setFilters]=useState(query),[pending,start]=useTransition();
    const queryKey=swatchParams(query).toString();
    const live=useLiveFabrics<{result:SwatchResult;categories:FabricCategory[]}>(queryKey);
    const result=live?.result??repositoryResult;
    const categories=live?.categories??repositoryCategories;
    useEffect(()=>setFilters(query),[query]);
    function change(next:SwatchQuery){
    setFilters(next);
    start(()=>router.push(swatchHref(next),{scroll:false}));
    }
    function clear(){change({...filters,page:1,filters:parseSwatchQuery({}).filters});}
    const chips=visibleFacets.flatMap(key=>filters.filters[key].map(value=>({id:key+value,label:`${facetLabels[key]}: ${key==='category'?categories.find(c=>c.id===value)?.name||value:value}`,remove:()=>change({...filters,page:1,filters:{...filters.filters,[key]:filters.filters[key].filter(v=>v!==value)}})})));
    return <SavedFabricsProvider><div className="bg-white"><Container className="max-w-[1480px] pb-12 pt-5"><nav aria-label="Breadcrumb" className="flex gap-2 text-[12px] text-muted"><Link href="/">Home</Link><span>/</span><Link href="/collections">Fabrics</Link><span>/</span><span aria-current="page">Swatch Search</span></nav><div className="mb-5 mt-4 flex flex-wrap items-center justify-between gap-3 bg-[#263b30] px-5 py-4 text-white"><h1 className="m-0 text-[23px] font-medium tracking-[-.3px] md:text-[27px]">Fabric Swatch Search</h1></div><p className="mb-5 max-w-3xl text-[13px] leading-6 text-muted"></p>
    <section aria-label="Fabric swatch results" aria-busy={pending} className="min-w-0">
    <SwatchFilters query={filters} result={result} categories={categories} onChange={change}/>
    <AppliedSwatchFilters chips={chips} onClear={clear}/>
    <SwatchToolbar query={filters} result={result} pending={pending} onChange={change}/>
    {result.items.length?<FabricSwatchGrid items={result.items}/>:<div className="bg-cream p-7 md:p-12"><h2 className="text-[24px] font-medium">No matching fabric shades</h2><button type="button" onClick={clear} className="min-h-11 underline">Clear filters</button></div>}
    <SwatchPagination query={filters} pages={result.pages} page={result.page} total={result.total}/><div className="mt-5 flex justify-end"><label className="flex items-center gap-3 text-[12px]">Show<select aria-label="Items per page" value={filters.pageSize} onChange={e=>change({...filters,pageSize:Number(e.target.value),page:1})} className={control}>{[12,24,48,90].map(n=><option key={n} value={n}>{n}</option>)}</select>per page</label></div></section></Container></div></SavedFabricsProvider>;
    }

