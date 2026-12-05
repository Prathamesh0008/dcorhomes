// lib\server\prepare-fabric-publication.ts
import 'server-only';
import { basicFabricErrors } from '@/lib/admin-fabric-form';
import { fabricImagePaths, imagePaths, mapFabricImagePaths } from '@/lib/fabric-images';
import { cleanCategoryText, matchFabricCategory, newFabricData } from '@/lib/fabric-import';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { adminFabricCategories } from './fabric-category-drafts';
import { HttpError } from './http';
import { fabricLibraryImageIdentity } from './fabric-library';

const fields = ['name', 'category', 'description', 'sku', 'usage', 'compatibleHeadingStyles', 'active', 'images'] as const;
const generatedShadeId = 'fabric-colour';

export async function prepareFabricPublication(raw: Record<string, unknown>, id: string, existing?: FabricRecord, published?: FabricRecord, imageEdits?: unknown) {
  const creating = !existing;
  const editingImages = imageEdits !== undefined && !!existing;
  let original = existing;
  if (editingImages) {
    const assigned = new Set(fabricImagePaths(existing));
    const changes = new Map<string, string | undefined>();
    if (!Array.isArray(imageEdits)) throw new HttpError(400, 'Invalid fabric image changes.');
    for (const edit of imageEdits) {
      if (!Array.isArray(edit) || edit.length !== 2 || !assigned.has(edit[0]) ||
          changes.has(edit[0]) || !(edit[1] === null || typeof edit[1] === 'string' && edit[1] && edit[1] !== edit[0])) {
        throw new HttpError(400, 'Choose distinct replacement images for this fabric.');
      }
      changes.set(edit[0], edit[1] ?? undefined);
    }
    const replacements = [...changes.values()].filter((path): path is string => !!path);
    const gallery = imagePaths(raw.images);
    const untouched = new Set([...assigned].filter(path => !changes.has(path)).map(fabricLibraryImageIdentity));
    if (new Set(replacements.map(fabricLibraryImageIdentity)).size !== replacements.length ||
        new Set(gallery.map(fabricLibraryImageIdentity)).size !== gallery.length ||
        replacements.some(path => untouched.has(fabricLibraryImageIdentity(path)))) {
      throw new HttpError(400, 'Choose distinct fabric images.');
    }
    original = mapFabricImagePaths(existing, path => changes.has(path) ? changes.get(path) : path) as FabricRecord;
  }
  const fieldsToSave = Object.fromEntries(fields.filter(key => Object.hasOwn(raw, key)).map(key => [key, raw[key]]));
  const payload: Record<string, unknown> = {
    ...(original || newFabricData()), ...fieldsToSave, id, slug: id,
    ...(editingImages ? { productImageFirst: imagePaths(raw.images).length > 0 } : {}),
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
  } else if ((published || editingImages) && original?.colors.some(shade => shade.id === generatedShadeId)) {
    payload.colors = original.colors.map(shade => shade.id === generatedShadeId ? {
      ...shade, mainImage: images[0], images,
    } : shade);
  }
  if (publish) payload.publishedAt = published?.publishedAt || new Date().toISOString();
  return { payload, publish, errors };
}
