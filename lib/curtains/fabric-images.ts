import type { FabricRecord } from './catalogue';
export type FabricImage = {src:string;kind:string;mode:'photograph'|'digital'|'reference'};
export function resolveFabricImages(fabric:FabricRecord,variantId:string,includeGallery=false): FabricImage[] {
 const variant=fabric.colors.find(v=>v.id===variantId&&v.active!==false);
 if(!variant)return [];
 const actual=[variant.mainImage,variant.drapedImage,variant.textureImage,...(variant.images||[]),variant.swatchImage].filter((src):src is string=>Boolean(src));
 const digital=[variant.digitalPreviewImage,...(variant.digitalPreviewImages||[]),...(includeGallery?[variant.digitalSwatchImage]:[])].filter((src):src is string=>Boolean(src));
 const photos:FabricImage[]=[...new Set(actual)].map(src=>({src,kind:'Selected shade photograph',mode:'photograph'}));
 if(includeGallery||!photos.length)photos.push(...[...new Set(digital)].map((src,i):FabricImage=>({src,kind:i===0?'Digital color preview':'Digital texture close-up',mode:'digital'})));
 // A missing variant visualization is explicit; never silently use another shade.
 if(includeGallery||!photos.length)photos.push(...fabric.images.map((src):FabricImage=>({src,kind:includeGallery?'Fabric reference photograph':'Fabric reference; selected shade photograph unavailable',mode:'reference'})));
 const seen=new Set<string>();
 return photos.filter(({src})=>{if(seen.has(src))return false;seen.add(src);return true;});
}
export function variantSwatch(fabric:FabricRecord,id:string){const v=fabric.colors.find(v=>v.id===id);return v?.swatchImage||v?.digitalSwatchImage;}
