"use client";
import { Check, ArrowRight } from 'lucide-react';
import { studioPhotoScenes } from '@/lib/manual-visualizer/manifest';
import StudioImage from './StudioImage';
import { useSelectionRail } from './useSelectionRail';

export default function RoomChoices({value,onChange,onNext}:{value:string;onChange:(id:string)=>void;onNext:()=>void}){
 const rail=useSelectionRail(value,true,'auto');
 return <div>
  <p className="mb-4 mt-0 text-[13px] leading-6 text-muted">A room to inspire your own. Select a photograph to explore.</p>
  <div ref={rail} role="group" aria-label="Room inspirations" className="flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto overscroll-x-contain scroll-smooth pb-3 [scrollbar-width:thin] motion-reduce:scroll-auto">
   {studioPhotoScenes.map(scene=><button type="button" key={scene.id} data-scene-id={scene.id} aria-pressed={value===scene.id} onClick={()=>onChange(scene.id)} className="group flex w-[clamp(136px,44%,176px)] shrink-0 snap-center flex-col rounded-xl border-0 bg-transparent p-0 text-left">
    <span className="block aspect-[4/3] w-full shrink-0 rounded-xl border-2 border-solid border-transparent bg-cream p-1 group-aria-pressed:border-ink">
     <StudioImage src={scene.thumbnail || scene.photo?.after || scene.base} alt={scene.name} className="block h-full w-full object-contain object-center"/>
    </span>
    <span className="mt-2 flex min-h-9 w-full items-start gap-1.5 text-[12px] leading-[1.4] group-aria-pressed:font-semibold">
     <span className="min-w-0 flex-1 break-words">{scene.name}</span>
     <span aria-hidden="true" className="invisible grid size-4 shrink-0 place-items-center rounded-full bg-ink text-paper group-aria-pressed:visible"><Check size={11}/></span>
    </span>
   </button>)}
  </div>
  <button type="button" onClick={onNext} className="mt-3 flex min-h-11 items-center gap-2 border-0 bg-transparent p-0 text-[12px] font-medium">Choose your sheer<ArrowRight size={14}/></button>
 </div>;
}
