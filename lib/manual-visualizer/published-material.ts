import type { FabricRecord, FabricVariant } from '../curtains/catalogue';
import type { FabricMaterial, LayerSelection } from './types';

export type StudioLayer = 'main' | 'sheer';
export type StudioShadePreview = { hex: string; texture?: string; image?: string };
export type StudioFabric = FabricRecord & { studioPreviews: Record<string, StudioShadePreview> };
export const publishedMaterialId = (id: string, layer: StudioLayer) => 'published:' + layer + ':' + id;
export const previewHex = (value: string | undefined): value is string => /^#[0-9a-f]{6}$/i.test(value || '');

export function studioShadeImage(fabric: FabricRecord, shade: FabricVariant) {
  return shade.swatchImage || shade.mainImage || shade.textureImage || shade.digitalPreviewImage ||
    shade.images?.[0] || shade.digitalPreviewImages?.[0] ||
    (fabric.colors.filter(item => item.active !== false).length === 1 ? fabric.images[0] : undefined);
}

export function studioShadePreview(fabric: FabricRecord, variantId: string | undefined) {
  const previews = (fabric as Partial<StudioFabric>).studioPreviews;
  return previews && variantId && Object.hasOwn(previews, variantId) ? previews[variantId] : undefined;
}

export function publishedMaterial(fabric: FabricRecord, layer: StudioLayer): FabricMaterial | undefined {
  if (fabric.active === false || !fabric.usage.includes(layer) ||
      !fabric.colors.some(shade => shade.active !== false && shade.available !== false && studioShadePreview(fabric, shade.id))) return;
  return {
    id: publishedMaterialId(fabric.id, layer), fabricId: fabric.id, name: fabric.name, layer,
    catalogueSource: fabric.source, status: 'sample', colorMode: 'tint', published: true,
    texture: '/images/manual-visualizer/v1/materials/' + (layer === 'sheer' ? 'plain-voile' : 'linen') + '.webp',
    opacity: layer === 'sheer' ? .32 : 1, sheen: 0, textureStrength: .15, repeat: 96,
  };
}

export function publishedLayer(fabric: FabricRecord, variantId: string, layer: StudioLayer): LayerSelection | undefined {
  const shade = fabric.colors.find(item => item.id === variantId && item.active !== false && item.available !== false);
  const material = shade && studioShadePreview(fabric, shade.id) && publishedMaterial(fabric, layer);
  if (material) return { enabled: true, fabricId: fabric.id, materialId: material.id, variantId };
}

export function publishedFabricIds(input: unknown): string[] {
  if (!input || typeof input !== 'object') return [];
  return [...new Set((['main', 'sheer'] as const).flatMap(layer => {
    const selection = (input as Partial<Record<StudioLayer, Partial<LayerSelection>>>)[layer];
    const id = selection?.fabricId;
    return typeof id === 'string' && selection?.materialId === publishedMaterialId(id, layer) ? [id] : [];
  }))];
}
