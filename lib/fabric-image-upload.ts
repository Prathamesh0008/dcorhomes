import { draftImagePath, fabricImageChunkSize, fabricImageLimit, fabricImageTypes } from './fabric-images';

type FileType = keyof typeof fabricImageTypes;
export type SelectedFabricImage = { path: string; file: File; contentType: FileType; preview: string };

export function selectFabricImage(file: File): SelectedFabricImage {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const contentType = Object.hasOwn(fabricImageTypes, file.type) ? file.type as FileType :
    !file.type || file.type === 'application/octet-stream'
      ? (Object.keys(fabricImageTypes) as FileType[]).find(type => fabricImageTypes[type] === extension || (type === 'image/jpeg' && extension === 'jpeg'))
      : undefined;
  if (!contentType) throw Error(file.name + ': choose JPG, PNG or WebP.');
  if (!file.size || file.size > fabricImageLimit) throw Error(file.name + ': choose an image up to 5 MB.');
  return { path: draftImagePath('draft-' + crypto.randomUUID() + '.' + fabricImageTypes[contentType]), file, contentType, preview: URL.createObjectURL(file) };
}

export async function uploadFabricImage(fabricId: string, image: SelectedFabricImage, kind: 'fabric' | 'design' = 'fabric') {
  const { file, contentType, path } = image;
  for (let offset = 0, part = 0; offset < file.size; offset += fabricImageChunkSize, part++) {
    const params = new URLSearchParams({ fabric: fabricId, size: String(file.size), part: String(part) });
    if (kind === 'design') params.set('kind', kind);
    const response = await fetch(path + '?' + params, {
      method: 'PUT', headers: { 'Content-Type': contentType }, body: file.slice(offset, offset + fabricImageChunkSize),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(file.name + ': ' + (result.error || 'Unable to upload the image.'));
    }
  }
}
