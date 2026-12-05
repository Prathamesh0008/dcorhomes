import { draftImageName, fabricImagePaths, imagePaths, shadeImageFields, shadeImageLists } from './fabric-images';

type FabricInput = Record<string, unknown>;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const shadeSlug = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Client-side shape check only. The existing server validator must verify
// the actual path against the approved library manifest before saving.
export function isLibraryFabricImage(path: string) {
  return /^\/images\/(?:curtains1|sheer|fabric-library\/(?:curtains1|sheer))\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:jpe?g|png|webp|avif)$/i.test(path);
}

export function normalizeManualFabric(record: FabricInput): FabricInput {
  const colors = record.colors;
  if (!Array.isArray(colors)) return { ...record, ...(typeof record.name === 'string' ? { name: text(record.name) } : {}) };
  const ids = new Set(colors.map(shade => text(shade?.id)).filter(Boolean));
  return { ...record, ...(typeof record.name === 'string' ? { name: text(record.name) } : {}),
    colors: colors.map(shade => {
      if (!shade || typeof shade !== 'object' || Array.isArray(shade)) return shade;
      const name = text(shade.name), code = text(shade.colorCode), family = text(shade.family);
      if (text(shade.id) || !name || !code || !family) return shade;
      const base = shadeSlug(code) || shadeSlug(name) || 'shade';
      let id = base, suffix = 2;
      while (ids.has(id)) id = base + '-' + suffix++;
      ids.add(id);
      return { ...shade, id };
    }),
  };
}

export function basicFabricErrors(record: FabricInput, creating = false) {
  const errors: Record<string, string> = {};
  if (text(record.name).length < 2 || text(record.name).length > 100) errors.name = 'Enter a fabric name of 2 to 100 characters.';
  if (!text(record.category)) errors.category = 'Enter the fabric category.';
  if (record.source !== 'demo' && record.source !== 'supplier') errors.source = 'Choose a fabric source.';
  if (!Array.isArray(record.usage) || !record.usage.length) errors.usage = 'Select at least one use.';
  const supplier = record.source === 'supplier';
  if (supplier && !text(record.categoryId)) errors.categoryId = 'Choose a material category ID.';
  if ((supplier || creating) && !text(record.sku)) errors.sku = 'Enter the fabric SKU.';
  if (creating && !imagePaths(record.images).some(path => draftImageName(path) || isLibraryFabricImage(path))) errors.images = 'Upload or select at least one fabric image.';
  return errors;
}

export function manualFabricErrors(record: FabricInput) {
  const errors = basicFabricErrors(record);
  const supplier = record.source === 'supplier';
  if (!Array.isArray(record.colors) || !record.colors.length) errors.colors = 'Add at least one colour shade.';
  else {
    const values = new Map<string, number>();
    record.colors.forEach((shade, i) => {
      const prefix = `colors.${i}.`;
      const required = { name: 'a shade name', colorCode: 'a shade code', family: 'a colour family', ...(supplier ? { variantSku: 'the supplier shade SKU' } : {}) };
      for (const [key, label] of Object.entries(required)) if (!text(shade?.[key])) errors[prefix + key] = 'Enter ' + label + '.';
      for (const key of ['id', 'colorCode', 'variantSku']) {
        const value = text(shade?.[key]);
        if (!value) continue;
        const token = key + ':' + value;
        if (values.has(token)) errors[prefix + key] = 'Use a unique value for this shade.';
        values.set(token, i);
      }
      if (shade?.available === true && shade.active !== false &&
          ![...shadeImageFields.filter(key => key !== 'digitalSwatchImage').map(key => shade[key]), ...shadeImageLists.flatMap(key => Array.isArray(shade[key]) ? shade[key] : [])].some(Boolean)) {
        errors[prefix + 'available'] = 'Attach a shade photograph or preview before marking it available.';
      }
    });
    if (record.active !== false && !record.colors.some(shade => shade && shade.active !== false && shade.available !== false)) {
      errors.colors = 'Keep at least one selectable shade, or deactivate the fabric.';
    }
  }
  return errors;
}

export function fabricCover(record: { images?: unknown; colors?: unknown }) {
  return fabricImagePaths(record)[0];
}
