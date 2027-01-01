// app\studio\page.tsx
import { Suspense } from 'react';
import ManualCurtainStudio from '@/components/curtains/manual-visualizer/ManualCurtainStudio';
import Link from 'next/link';
import Container from '@/components/ui/Container';
import DesignEnquiryLink from '@/components/curtains/manual-visualizer/DesignEnquiryLink';
export default function StudioPage(){
 return <><Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-[13px] text-muted">Opening your curtain studio...</div>}><ManualCurtainStudio/></Suspense><Container as="section" className="py-12"><h2 className="text-2xl">Explore a curtain direction before choosing your fabric.</h2><p className="max-w-3xl leading-8 text-muted">Choose a room reference, then explore main curtains and an optional sheer layer. Supported sample-room combinations update the illustrative preview; other room views remain references. Compare before and after, download supported designs and save choices in this browser. Screen colours and digital textures are not a guarantee of a physical fabric's appearance, fit or light control.</p><div className="flex flex-wrap gap-6"><Link href="/collections" className="inline-flex min-h-11 items-center underline">Browse fabric references</Link><Link href="/inspiration/layer-sheer-main-curtains" className="inline-flex min-h-11 items-center underline">Learn to layer sheers and main curtains</Link><Link href="/measure" className="inline-flex min-h-11 items-center underline">Measure your window</Link><DesignEnquiryLink className="inline-flex min-h-11 items-center underline">Enquire about your design</DesignEnquiryLink></div></Container></>;
}
