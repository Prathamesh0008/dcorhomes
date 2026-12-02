import 'server-only';
import { cache } from 'react';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { FabricRecord, FabricVariant } from '@/lib/curtains/catalogue';
import { publicFabricImageName } from '@/lib/fabric-images';
import { previewHex, publishedFabricIds, studioShadeImage, type StudioFabric, type StudioShadePreview } from '@/lib/manual-visualizer/published-material';
import { savedFabricImage } from './fabric-draft-images';
import { findPublishedFabric } from './published-fabrics';

async function imageBytes(src: string, fabricId: string) {
  const upload = publicFabricImageName(src);
  if (upload) return (await savedFabricImage(upload, fabricId)).bytes.value();
  if (!/^\/images\/[a-zA-Z0-9_./-]+\.(jpg|jpeg|png|webp|avif)$/.test(src) || src.split('/').includes('..')) return;
  return readFile(path.join('public', src.slice(1)));
}

async function sample(src: string, fabricId: string) {
  const bytes = await imageBytes(src, fabricId);
  if (!bytes) return;
  const pixels = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate()
    .resize(12, 12, { fit: 'cover' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const rgb = [0, 0, 0];
  for (let row = 3; row < 9; row++) for (let col = 3; col < 9; col++) {
    const start = (row * 12 + col) * 3;
    for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[start + channel];
  }
  return '#' + rgb.map(sum => Math.round(sum / 36).toString(16).padStart(2, '0')).join('');
}

async function shadePreview(fabric: FabricRecord, variant: FabricVariant): Promise<StudioShadePreview | undefined> {
  if (variant.active === false || variant.available === false) return;
  const texture = variant.textureImage;
  const image = studioShadeImage(fabric, variant);
  const authored = previewHex(variant.hexPreview) ? variant.hexPreview : undefined;
  const textureHex = texture && await sample(texture, fabric.id).catch(() => undefined);
  if (textureHex) return { hex: authored || textureHex, texture, image };
  const hex = authored || (image && await sample(image, fabric.id).catch(() => undefined));
  if (hex) return { hex, image };
}

export const studioFabric = cache(async (id: string): Promise<StudioFabric | undefined> => {
  const fabric = await findPublishedFabric(id);
  if (!fabric) return;
  const shades: [string, StudioShadePreview][] = [];
  for (const variant of fabric.colors) {
    const preview = await shadePreview(fabric, variant);
    if (preview) shades.push([variant.id, preview]);
  }
  return { ...fabric, studioPreviews: Object.fromEntries(shades) };
});

export async function studioRecordsForDesign(input: unknown, records: FabricRecord[]) {
  const ids = publishedFabricIds(input);
  if (!ids.length) return records;
  const live = (await Promise.all(ids.map(studioFabric))).filter((item): item is StudioFabric => Boolean(item));
  const replaced = new Set(live.map(item => item.id));
  return [...records.filter(item => !replaced.has(item.id)), ...live];
}
