export const fabricImageLimit = 5 * 1024 * 1024;
export const fabricImageChunkSize = 3 * 1024 * 1024;
export const fabricImageTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const imageFolder = '/api/admin/fabric-images/';
const publicImageFolder = '/api/fabrics/images/';
const uploadName = /^draft-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(jpg|png|webp)$/;

export function draftImageName(path: string | undefined) {
  if (!path) return;
  const name = path.slice(imageFolder.length);
  return path.startsWith(imageFolder) && uploadName.test(name) ? name : undefined;
}

export function draftImagePath(name: string) {
  return imageFolder + name;
}

export function publicFabricImagePath(name: string) {
  return publicImageFolder + name;
}

export function isPublicFabricImage(path: string | undefined) {
  return !!path?.startsWith(publicImageFolder) && uploadName.test(path.slice(publicImageFolder.length));
}

export function publicFabricImageName(path: string) {
  return isPublicFabricImage(path) ? path.slice(publicImageFolder.length) : undefined;
}

export const shadeImageFields = ['swatchImage', 'mainImage', 'textureImage', 'drapedImage', 'digitalPreviewImage', 'digitalSwatchImage'] as const;
export const shadeImageLists = ['images', 'digitalPreviewImages'] as const;

export function mapFabricImagePaths(record: Record<string, unknown>, map: (path: string) => string | undefined) {
  const list = (value: unknown) => Array.isArray(value) ? value.flatMap(path => {
    const next = typeof path === 'string' ? map(path) : path;
    return next === undefined ? [] : [next];
  }) : value;
  const colors = Array.isArray(record.colors) ? record.colors.map(shade => {
    if (!shade || typeof shade !== 'object' || Array.isArray(shade)) return shade;
    const next = { ...shade };
    for (const key of shadeImageFields) {
      if (typeof next[key] !== 'string') continue;
      const path = map(next[key]);
      if (path === undefined) delete next[key];
      else next[key] = path;
    }
    for (const key of shadeImageLists) if (key in next) next[key] = list(next[key]);
    return next;
  }) : record.colors;
  return { ...record, images: list(record.images), colors };
}

export function exportFabricImagePaths(record: unknown) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
  return mapFabricImagePaths(record as Record<string, unknown>, path => {
    const name = draftImageName(path);
    return name ? '/images/catalogue/' + name : path;
  });
}

export function imagePaths(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((path): path is string => typeof path === 'string' && path.length > 0) : [];
}

export function fabricImagePaths(record: { images?: unknown; colors?: unknown }) {
  const shades = Array.isArray(record.colors) ? record.colors : [];
  return [...new Set([...imagePaths(record.images), ...shades.flatMap(value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const shade = value as Record<string, unknown>;
    return [...imagePaths(shadeImageFields.map(field => shade[field])), ...shadeImageLists.flatMap(field => imagePaths(shade[field]))];
  })])];
}
