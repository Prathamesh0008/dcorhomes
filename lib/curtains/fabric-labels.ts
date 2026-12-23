import type { FabricRecord, FabricVariant } from './catalogue';

// Keep the original IDs for routing, saved shades and enquiry submissions.
export function isImageLabel(value?: string | null) {
  return !!value && /^(?:DCOR-DEMO-|library-.*-(?:jpe?g|png|webp|avif)$)|\.(?:jpe?g|png|webp|avif)$/i.test(value.trim());
}

export function fabricLabel<T extends Omit<FabricRecord, 'colors'>>(fabric: T) {
  return {
    ...fabric,
    name: isImageLabel(fabric.name) ? fabric.category : fabric.name,
    description: isImageLabel(fabric.description) ? '' : fabric.description,
    sku: isImageLabel(fabric.sku) ? undefined : fabric.sku,
  };
}

export function shadeLabel(shade: FabricVariant) {
  return {
    ...shade,
    name: isImageLabel(shade.name) ? 'As shown' : shade.name,
    colorCode: isImageLabel(shade.colorCode) ? '' : shade.colorCode,
    variantSku: isImageLabel(shade.variantSku) ? undefined : shade.variantSku,
  };
}
