import type { FabricRecord, FabricVariant } from '@/lib/curtains/catalogue';
import type { ManualConfig } from '@/lib/curtains/manual-config';
import { assetVersion, rendererVersion, demoColors, materials, scenes, studioPhotoScenes, type Material } from './manifest';
import { visualizerFabric } from './library';
import { recommendedSheerColors } from './sheer-shades';
import { publishedMaterial, publishedMaterialId, studioShadePreview } from './published-material';
import type { CurtainInstallation, CurtainMeasurements, LayerSelection, VisualizerConfiguration } from './types';
export type { LayerSelection } from './types';
export type VisualizerDesign = VisualizerConfiguration;
export const defaultDesign:VisualizerDesign={version:1,assetVersion,rendererVersion,sceneId:studioPhotoScenes[0].id,main:{enabled:true,materialId:null,fabricId:null,variantId:null},sheer:{enabled:true,materialId:'library-sheer-plain-voile',fabricId:'library-sheer-plain-voile',variantId:'champagne'},sheerColorMode:'auto'};
export function hasLayerShade(layer:LayerSelection){
 return Boolean(layer.variantId || layer.previewColorId);
}
export function mainPreviewSelection(main:LayerSelection){
 return main.enabled && main.materialId && hasLayerShade(main) ? main : null;
}
export function photoSheerSelection(design:VisualizerDesign){
 const customized=hasLayerShade(design.main)||design.photoCustomized||design.sheerColorMode==='manual';
 return design.sheer.enabled&&customized?design.sheer:null;
}
// These After photographs already include both layers. Never bake them into a custom study.
export function usesOriginalAfter(design:VisualizerDesign){
 const {main,sheer}=design;
 return (design.sceneId==='hero-01'||design.sceneId==='hero-02'||design.sceneId==='hero-03') && main.enabled && main.materialId===null
  && sheer.enabled && !design.photoCustomized && design.sheerColorMode==='auto'
  && sheer.materialId===defaultDesign.sheer.materialId && sheer.variantId===defaultDesign.sheer.variantId
  && !sheer.previewColorId;
}
export function designPreviewKey(design:VisualizerDesign,photo:boolean){
 if(photo&&usesOriginalAfter(design))return JSON.stringify([design.sceneId,'original-after']);
 const main=mainPreviewSelection(design.main);
 const sheer=photo?photoSheerSelection(design):design.sheer;
 return JSON.stringify([design.sceneId,main,sheer]);
}
export function materialShades(material:Material,fabric:FabricRecord){
 if(material.published)return fabric.colors.filter(variant=>variant.active!==false && studioShadePreview(fabric,variant.id));
 return fabric.colors.filter(variant=>variant.active!==false&&(material.colorMode==='tint'?/^#[0-9a-f]{6}$/i.test(variant.hexPreview||''):Boolean(variant.textureImage)));
}
export function matchingMaterialShade(variants:FabricVariant[],id?:string,name?:string){
 const available=variants.filter(variant=>variant.available!==false);
 const normalize=(value:string)=>value.trim().toLowerCase().replace(/[\s-]+/g,'-');
 return available.find(variant=>variant.id===id)||(name?available.find(variant=>normalize(variant.name)===normalize(name)):undefined);
}
export function availableMaterial(material:Material,records:FabricRecord[]){const f=visualizerFabric(material.fabricId,records);return material.status==='sample'&&Boolean(material.texture)&&Boolean(f&&f.source===material.catalogueSource&&f.active!==false&&(material.colorMode!=='tint'||!f.pattern||['plain','solid'].includes(f.pattern.toLowerCase()))&&materialShades(material,f).some(v=>v.available!==false));}
export function resolveLayerMaterial(layer:LayerSelection,records:FabricRecord[]){
 const fabric=visualizerFabric(layer.fabricId,records);
 if(fabric){
  const target=(['main','sheer'] as const).find(key=>layer.materialId===publishedMaterialId(fabric.id,key));
  const material=target&&publishedMaterial(fabric,target);
  if(material)return {material,fabric};
 }
 const material=materials.find(m=>m.id===layer.materialId);
 if(!material||!fabric||fabric.active===false||material.fabricId!==fabric.id||!availableMaterial(material,records))throw Error('This material needs compatible preview assets.');
 return {material,fabric};
}
export function resolveLayer(layer:LayerSelection,records:FabricRecord[]){
 const {material,fabric}=resolveLayerMaterial(layer,records);
 const variant=layer.variantId?fabric.colors.find(v=>v.id===layer.variantId&&v.active!==false&&v.available!==false):undefined;
 const preview=layer.previewColorId?demoColors.find(c=>c.id===layer.previewColorId):undefined;
 if((Boolean(variant)===Boolean(preview))||(layer.variantId&&!variant)||(layer.previewColorId&&!preview))throw Error('Choose an available shade or a preview colour.');
 if(material.published){
  const asset=variant&&studioShadePreview(fabric,variant.id);
  if(!asset||!variant||layer.previewColorId)throw Error('Choose an available shade with a compatible preview.');
  const effective=asset.texture?{...material,colorMode:'texture' as const,texture:asset.texture}:material;
  return {material:effective,fabric,variant:asset.texture?{...variant,textureImage:asset.texture}:variant,preview:undefined,hex:asset.hex,shadeName:variant.name,commercial:fabric.source==='supplier'};
 }
 const hex=preview?.hex||variant?.hexPreview;
 if(material.colorMode!=='tint'&&(!variant?.textureImage||preview))throw Error('This material requires its supplied shade-specific texture.');
 if(material.colorMode==='tint'&&!/^#[0-9a-f]{6}$/i.test(hex||''))throw Error('This shade requires a prepared photographic texture.');
 return {material,fabric,variant,preview,hex:hex||'#ffffff',shadeName:preview?.name||variant!.name,commercial:Boolean(variant&&fabric.source==='supplier')};
}
export function matchSheerToMain(design:VisualizerDesign,records:FabricRecord[]):VisualizerDesign{
 const main=mainPreviewSelection(design.main);
 if(!design.sheer.enabled||design.sheerColorMode!=='auto'||!main)return design;
 const {shadeName}=resolveLayer(main,records);
 const {material,fabric}=resolveLayerMaterial(design.sheer,records);
 if(material.published)return design;
 const sheer=design.sheer;
 if(sheer.previewColorId){
  const [shade]=recommendedSheerColors(demoColors,shadeName);
  return shade?{...design,sheer:{...sheer,previewColorId:shade.id}}:design;
 }
 const [shade]=recommendedSheerColors(materialShades(material,fabric),shadeName);
 return shade?{...design,sheer:{...sheer,variantId:shade.id}}:design;
}
export function curtainMeasurements(value: unknown): CurtainMeasurements | undefined {
 if (!value || typeof value !== 'object') return;
 const { width, drop, unit } = value as CurtainMeasurements;
 if ((unit === 'cm' || unit === 'in') && [width, drop].every(size => Number.isFinite(size) && size > 0 && size <= 100000)) {
  return { width, drop, unit };
 }
}
function curtainInstallation(value: unknown): CurtainInstallation | undefined {
 if (!value || typeof value !== 'object') return;
 const { heading, sheerHeading, panels, curtainLength, fullness } = value as CurtainInstallation;
 if ((panels === 'Single' || panels === 'Pair') &&
  [heading, sheerHeading, curtainLength, fullness].every(text => typeof text === 'string' && text.length <= 100)) {
  return { heading, sheerHeading, panels, curtainLength, fullness };
 }
}
export function validateDesign(input:unknown,records:FabricRecord[]):VisualizerDesign{
 if(!input||typeof input!=='object')throw Error('Invalid saved design.');
 const raw=input as VisualizerDesign;
 if(raw.version!==1||raw.assetVersion!==assetVersion||(raw.rendererVersion&&raw.rendererVersion!==rendererVersion))throw Error('This saved design uses unavailable preview assets.');
 if(!scenes.some(s=>s.id===raw.sceneId&&s.status==='sample'))throw Error('This window scene is not yet preview-supported.');
 const clean=(key:'main'|'sheer'):LayerSelection=>{
  const layer=raw[key];
  if(!layer||typeof layer.enabled!=='boolean')throw Error('Invalid curtain selection.');
  const {enabled,materialId,fabricId,variantId,previewColorId}=layer;
  if(key==='main'&&materialId===null&&fabricId===null&&variantId==null&&previewColorId===undefined){
   return {enabled,materialId,fabricId,variantId:null};
  }
  if(typeof materialId!=='string'||typeof fabricId!=='string')throw Error('Invalid curtain selection.');
  const selection:LayerSelection={enabled,materialId,fabricId,
   ...(typeof variantId==='string'||variantId===null?{variantId}:{}),
   ...(typeof previewColorId==='string'?{previewColorId}:{})};
  const resolved=key==='main'&&variantId==null&&previewColorId===undefined
   ?resolveLayerMaterial(selection,records)
   :resolveLayer(selection,records);
  if(resolved.material.layer!==key)throw Error('Fabric does not match the curtain layer.');
  return selection;
 };
 let inspiration:VisualizerDesign['inspiration'];if(raw.inspiration){const value=raw.inspiration;if(typeof value!=='object'||[value.style,value.pattern,value.room].some(text=>typeof text!=='string'||text.length>100))throw Error('Invalid design inspiration.');inspiration={style:value.style,pattern:value.pattern,room:value.room};}
 const sheerColorMode=raw.sheerColorMode;
 const sheer=clean('sheer');
 const installation=curtainInstallation(raw.installation),measurements=curtainMeasurements(raw.measurements);
 return {version:1,assetVersion,rendererVersion,sceneId:raw.sceneId,main:clean('main'),sheer,...(sheerColorMode==='auto'||sheerColorMode==='manual'?{sheerColorMode}:{}),...(!sheer.enabled&&raw.sheerOptOut===true?{sheerOptOut:true}:{}),...(raw.photoCustomized===true?{photoCustomized:true}:{}),...(inspiration?{inspiration}:{}),...(installation?{installation}:{}),...(measurements?{measurements}:{})};
}
export function fromManual(config:ManualConfig,records:FabricRecord[],inspiration?:VisualizerDesign['inspiration']):VisualizerDesign{
 const design=structuredClone(defaultDesign);
 delete design.sheerColorMode;
 design.photoCustomized=true;
 design.installation=curtainInstallation(config);
 for(const key of ['main','sheer'] as const){const id=key==='main'?config.mainFabric:config.sheerFabric,variantId=key==='main'?config.mainColor:config.sheerColor,enabled=key==='main'?config.mainEnabled:config.sheerEnabled,material=materials.find(m=>m.layer===key&&m.fabricId===id&&availableMaterial(m,records));if(!material&&enabled)throw Error('Your selected '+key+' fabric needs compatible room-preview assets. Your original fabric is retained in the enquiry. Choose a supported material to start a new sample study.');if(material)design[key]={enabled,materialId:material.id,fabricId:id,variantId};else design[key].enabled=false;}
 if(inspiration)design.inspiration=inspiration;
 return design;
}
export function designSummary(design:VisualizerDesign,records:FabricRecord[]){
 const scene=scenes.find(s=>s.id===design.sceneId)!;
 const preview=scene.photo
  ?'Preview: Original room photograph with illustrative main and sheer curtain selections.'
  :scene.previewSupport==='base-only'
   ?'Preview: Room reference only. Selected curtains have NOT been rendered.'
   :'Construction: sample wave drape; colour and fit are approximate.';
 return ['Window reference: '+scene.name+' (illustrative sample)',...(design.inspiration?['Consultation inspiration (not represented by the sample geometry): '+[design.inspiration.style,design.inspiration.pattern,design.inspiration.room].filter(Boolean).join(' / ')]:[]),...(['sheer','main'] as const).map(key=>{const selection=design[key];if(!selection.enabled)return key+': Not included';if(!hasLayerShade(selection))return key+': Choose your fabric and colour';const layer=resolveLayer(selection,records);return key+': '+layer.fabric.name+' / '+layer.shadeName+'; fabric ID: '+layer.fabric.id+'; '+(layer.commercial?'variant ID: '+layer.variant!.id+'; SKU: '+(layer.variant!.variantSku||layer.variant!.colorCode):'DEMONSTRATION ONLY, availability to confirm'+(layer.variant?'; reference shade ID: '+layer.variant.id:'; preview colour: '+layer.preview!.id));}),preview,'Contact: sales@dcorhome.com'].join('\n');
}
