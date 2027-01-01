"use client";
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FabricCategory } from '@/lib/curtains/categories';
import { type SwatchQuery, type SwatchResult } from '@/lib/curtains/swatch-query';
import FabricColorFilter from './FabricColorFilter';
export const visibleFacets = ['category','color'] as const;
type FacetKey = typeof visibleFacets[number];
export const facetLabels:Record<FacetKey,string>={category:'Fabric category',color:'Colour'};

export default function SwatchFilters({query,result,categories,onChange}:{
 query:SwatchQuery;
 result:SwatchResult;
 categories:FabricCategory[];
 onChange:(q:SwatchQuery)=>void;
}){
 const [open,setOpen]=useState<FacetKey>();
 const button="min-h-11 shrink-0 whitespace-nowrap border border-solid border-[#263b30] bg-white px-1 text-[11px] font-medium text-[#263b30] min-[410px]:px-2 min-[410px]:text-[12px] sm:px-4 sm:text-[13px]";
 const values=open ? [...result.facets[open]] : [];
 if(open) for(const value of query.filters[open]){
  if(!values.some(v=>v.value===value)) values.push({value,count:0});
 }
 function toggle(key:FacetKey,value:string){const selected=query.filters[key];onChange({...query,page:1,filters:{...query.filters,[key]:selected.includes(value)?selected.filter(v=>v!==value):[...selected,value]}});}
 return (
  <div className="mb-4">
   <div className="flex gap-1 overflow-x-auto sm:gap-2">
    <div role="group" aria-label="Curtain layer" className="flex shrink-0 gap-1 sm:gap-2">
     {([[undefined,'All'],['sheer','Sheer'],['main','Curtain']] as const).map(([layer,label])=>(
      <button key={label} type="button" aria-pressed={query.layer===layer}
       onClick={()=>onChange({...query,layer,page:1})}
       className={button+" min-w-8 min-[800px]:w-28 aria-pressed:bg-[#263b30] aria-pressed:text-white"}>
       {label}
      </button>
     ))}
    </div>
    <div role="group" aria-label="Fabric filters" className="flex shrink-0 gap-1 sm:gap-2">
     {visibleFacets.map(key=>(
      <button key={key} type="button" aria-expanded={open===key} aria-controls="fabric-filter-options"
       onClick={()=>setOpen(open===key ? undefined : key)}
       className={button+" flex items-center justify-between gap-1 aria-expanded:bg-[#263b30] aria-expanded:text-white min-[800px]:w-44"}>
       {facetLabels[key]}
       <ChevronDown aria-hidden="true" size={16} className={open===key?'max-[350px]:hidden rotate-180':'max-[350px]:hidden'}/>
      </button>
     ))}
    </div>
   </div>
   <div id="fabric-filter-options" hidden={!open} className="mt-2 max-h-60 max-w-[320px] overflow-y-auto border border-solid border-[#dedbd2] p-3">
       {!values.length ? <p className="m-0 text-[12px] text-muted">No verified options available.</p> :
        open==='color' ? <FabricColorFilter options={values} selected={query.filters.color} onToggle={value=>toggle('color',value)}/> :
        values.map(option=>(
         <label key={option.value} className="flex min-h-8 cursor-pointer items-center gap-2 py-1 text-[12px] leading-5">
          <input type="checkbox" checked={query.filters.category.includes(option.value)} onChange={()=>toggle('category',option.value)} className="h-3.5 w-3.5 shrink-0 accent-[#263b30]"/>
          <span className="min-w-0 flex-1 break-words">{categories.find(c=>c.id===option.value)?.name||option.value}</span>
          <span className="text-[11px] tabular-nums text-muted">({option.count})</span>
         </label>
        ))}
   </div>
  </div>
 );
}
