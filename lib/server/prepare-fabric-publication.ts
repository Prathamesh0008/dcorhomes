import 'server-only';
import { basicFabricErrors } from '@/lib/admin-fabric-form';
import { fabricImagePaths, imagePaths } from '@/lib/fabric-images';
import { cleanCategoryText, matchFabricCategory, newFabricData } from '@/lib/fabric-import';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { adminFabricCategories } from './fabric-category-drafts';

const fields = ['name', 'category', 'description', 'sku', 'usage', 'compatibleHeadingStyles', 'active', 'images'] as const;
const generatedShadeId = 'fabric-colour';

export async function prepareFabricPublication(raw: Record<string, unknown>, id: string, existing?: FabricRecord, published?: FabricRecord) {
  const creating = !existing;
  const fieldsToSave = Object.fromEntries(fields.filter(key => Object.hasOwn(raw, key)).map(key => [key, raw[key]]));
  const payload: Record<string, unknown> = {
    ...(existing || newFabricData()), ...fieldsToSave, id, slug: id,
    ...(creating ? { source: raw.source, active: true } : {}),
  };
  if (creating || payload.category !== existing.category) {
    payload.category = cleanCategoryText(payload.category);
    const known = await adminFabricCategories();
    const { category } = matchFabricCategory({ category: payload.category }, known);
    payload.categoryId = category?.id || 'unclassified';
  }
  const publish = creating || !!published;
  const errors = basicFabricErrors(payload, creating);
  if (publish && payload.active !== false && !fabricImagePaths(payload).length) errors.images = 'Keep at least one fabric image.';
  if (creating && (typeof payload.description !== 'string' || !payload.description.trim())) {
    errors.description = 'Enter a fabric description.';
  }
  if (Object.keys(errors).length) return { payload, publish, errors };

  const images = imagePaths(payload.images);
  if (creating) {
    const sku = (payload.sku as string).trim();
    payload.sku = sku;
    payload.colors = [{
      id: generatedShadeId, name: (payload.name as string).trim(), colorCode: sku, variantSku: sku,
      family: 'Unspecified', available: null, mainImage: images[0], images,
    }];
  } else if (published?.colors.some(shade => shade.id === generatedShadeId)) {
    payload.colors = existing.colors.map(shade => shade.id === generatedShadeId ? {
      ...shade, mainImage: images[0], images,
    } : shade);
  }
  if (publish) payload.publishedAt = published?.publishedAt || new Date().toISOString();
  return { payload, publish, errors };
}
