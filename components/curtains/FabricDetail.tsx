"use client";
import { fabricLabel, shadeLabel } from '@/lib/curtains/fabric-labels';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { activeVariants,variantPhotos, type FabricCategory } from '@/lib/curtains/categories';
import { fabricEnquiry,whatsappHref } from '@/lib/curtains/enquiry';
import { manualSelection,normalizeManual,readManual,storageKey } from '@/lib/curtains/manual-config';
import { studioHref } from '@/lib/design-options';
import { useFabricRecords } from './FabricCatalogueProvider';
import FabricGallery from './FabricGallery';
import { SavedFabricsProvider,SaveFabric,SavedFabricStatus } from './SavedFabrics';
import FabricColorSelector from './FabricColorSelector';
import FabricQuote from './FabricQuote';
import FabricSpecifications from './FabricSpecifications';
import Container from '@/components/ui/Container';
import { previewHex, studioShadeImage } from '@/lib/manual-visualizer/published-material';
import { useLiveFabrics } from '@/lib/curtains/use-live-fabrics';
export default function FabricDetail({record:initialRecord,published,category,initialVariant,canonicalUrl,whatsappNumber}:{record:FabricRecord;published?:boolean;category:FabricCategory|undefined;initialVariant?:string;canonicalUrl:string;whatsappNumber?:string}) {
 const liveImages=useLiveFabrics<Pick<FabricRecord,'id'|'images'|'colors'|'productImageFirst'>|null>(published ? undefined : new URLSearchParams({imageRecord:initialRecord.id}).toString());
 const record=fabricLabel(liveImages ? {...initialRecord,...liveImages} : initialRecord);
 const records=useFabricRecords(),router=useRouter(),rawVariants=activeVariants(record),variants=rawVariants.map(shadeLabel),[variantId,setVariantId]=useState(variants.find(v=>v.id===initialVariant)?.id||variants.find(v=>v.available!==false)?.id||variants[0]?.id||''),[target,setTarget]=useState<'main'|'sheer'>(record.usage[0]);
 const variant=variants.find(v=>v.id===variantId),photos=variantPhotos(record,variantId,published),productUrl=canonicalUrl+(variant?`?shade=${encodeURIComponent(variant.id)}${published?'&live=1':''}`:''),message=fabricEnquiry(record,variant,productUrl),whatsapp=whatsappHref(whatsappNumber,message);
 const canVisualize=record.active!==false&&record.usage.includes(target)&&variant&&variant.available!==false&&
  (published?Boolean(previewHex(variant.hexPreview)||variant.textureImage||studioShadeImage(record,variant)):record.compatibleHeadingStyles.length>0);
 useEffect(()=>{const sync=()=>{const id=new URL(location.href).searchParams.get('shade');setVariantId(variants.find(v=>v.id===id)?.id||variants.find(v=>v.available!==false)?.id||variants[0]?.id||'');};window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[record.id]);
 function choose(id:string){setVariantId(id);const url=new URL(location.href);url.searchParams.set('shade',id);window.history.pushState(window.history.state,'',url.pathname+url.search);}
 function visualize(){
  if(!canVisualize)return;
  if(published){
   router.push('/studio?'+new URLSearchParams({studioFabric:record.id,studioShade:variantId,studioLayer:target}));
   return;
  }
  const current=readManual(undefined,records),next=normalizeManual({...current,...(target==='main'?{mainFabric:record.id,mainColor:variantId,mainEnabled:true}:{sheerFabric:record.id,sheerColor:variantId,sheerEnabled:true})},records);
  try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
  router.push(studioHref(manualSelection(next,records))+'&mode=sample');
 }
 return <SavedFabricsProvider><Container as="section" className="py-7 md:py-10"><nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-2 text-[13px] leading-6 text-muted"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/collections">Curtain fabrics</Link><span aria-hidden="true">/</span><Link href={`/collections?category=${category?.id||'unclassified'}`}>{category?.name||record.category}</Link><span aria-hidden="true">/</span><span aria-current="page">{record.name}</span></nav><div className="grid items-start gap-8 lg:grid-cols-[1.2fr_1fr] lg:gap-14 xl:gap-20"><div className="min-w-0 lg:sticky lg:top-28"><FabricGallery key={variantId} photos={photos} name={`${record.name}${variant?' / '+variant.name:''}`}/>{photos[0]?.mode==='digital'&&<p className="mt-4 text-[13px] leading-6 text-muted">Approximate digital color visualization from photographed fabric. Confirm shade and construction with a physical sample.</p>}{photos[0]?.mode==='reference'&&<p className="mt-4 text-[13px] leading-6 text-muted">Selected shade photograph unavailable. Ask us for a sample.</p>}</div><div className="min-w-0 lg:pt-3"><p className="text-[12px] uppercase tracking-[2.5px] text-bronze">{category?.name||record.category} / {record.collection||record.brand||'The Dcorhome fabric library'}</p><h1 className="mb-5 mt-4 text-[44px] font-medium leading-[1.07] tracking-[-1.4px] md:text-[52px] lg:text-[56px]">{record.name}</h1><p className="text-[16px] leading-7 text-[#626b62]">{record.description}</p>{record.sku&&<p className="my-5 text-[13px] leading-6 text-muted">Fabric SKU: <span data-testid="fabric-sku">{record.sku}</span></p>}
 <div className="my-7 border-t border-solid border-[#dedbd2] pt-6"><FabricColorSelector variants={variants} selectedId={variantId} onChange={choose}/></div>
 <div aria-live="polite" data-testid="selected-shade" className="mb-7 border-b border-solid border-[#ddded3] pb-6 text-[14px] leading-7"><p className="mb-1 text-[12px] uppercase tracking-[1.8px] text-[#8d745c]">YOUR SELECTED SHADE</p><strong className="text-[23px] font-medium tracking-[-.4px]">{variant?.name||'Choose a shade'}</strong><div className="mt-3 grid grid-cols-[1fr_1.6fr] gap-x-5 text-[13px]">{variant?.colorCode&&<><span className="text-muted">Shade code</span><span>{variant.colorCode}</span></>}{variant?.variantSku&&<><span className="text-muted">{record.source==='demo'?'Reference':'Variant SKU'}</span><span className="break-words">{variant.variantSku}</span></>}<span className="text-muted">Availability</span><span>{record.source==='demo'?'Enquire to confirm':variant?.availability||(variant?.available===true?'Available':variant?.available===false?'Currently unavailable':'Enquire to confirm')}</span></div></div>
 <div className="mb-5"><SavedFabricStatus/>{variant&&<SaveFabric fabricId={record.id} variantId={variant.id} variantSku={rawVariants.find(v=>v.id===variantId)?.variantSku}/>}</div><div className="space-y-3"><a href={'mailto:sales@dcorhome.com?subject='+encodeURIComponent('Fabric enquiry: '+record.name+' / '+(variant?.name||''))+'&body='+encodeURIComponent(message)} className="block min-h-11 py-3 text-center text-[13px] underline">Enquire about this fabric</a><FabricQuote key={variantId+'-swatch'} fabric={record} variant={variant} published={published} purpose="swatch"/>{whatsapp&&<a href={whatsapp} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center justify-center rounded-none bg-ink px-6 text-center text-[15px] text-paper">Enquire on WhatsApp</a>}{variant&&<FabricQuote key={variantId} fabric={record} variant={variant} published={published} primary={!whatsapp}/>}<Link href={`/contact?${new URLSearchParams({interest:record.name,message}).toString()}`} className="block min-h-11 py-3 text-center text-[13px] underline">Discuss this fabric with our atelier</Link></div>
 <section aria-labelledby="fabric-specifications-title" className="mt-9"><h2 id="fabric-specifications-title" className="text-[26px] font-medium tracking-[-.5px]">Fabric specifications</h2><FabricSpecifications fabric={record} variant={variant}/>{record.technicalSheet&&<a href={record.technicalSheet} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[13px] underline">Supplier technical sheet (PDF)</a>}</section>
 <details open className="my-7 border-y border-solid border-[#dedbd2] py-4"><summary className="min-h-11 cursor-pointer py-3 text-[13px]">Visualize this Fabric</summary><p className="text-[12px] leading-6 text-muted">Keep this fabric and shade in the existing Design Studio. A matching photographic preview requires compatible assets; the sample room is an approximate color study.</p><label className="text-[12px]">Apply to<select aria-label="Apply fabric to layer" value={target} onChange={e=>setTarget(e.target.value as 'main'|'sheer')} className="ml-3 h-11 border border-solid border-[#dedbd2] bg-paper px-3">{record.usage.map(u=><option key={u} value={u}>{u==='main'?'Main curtain':'Sheer curtain'}</option>)}</select></label><button type="button" disabled={!canVisualize} onClick={visualize} className="mt-4 block min-h-11 rounded-full border border-solid border-ink px-5 text-[12px] disabled:opacity-40">Design Curtains With This Fabric</button></details></div></div></Container></SavedFabricsProvider>;
}
