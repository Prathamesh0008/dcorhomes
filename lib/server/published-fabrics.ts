import 'server-only';
import { cache } from 'react';
import { unstable_noStore as noStore } from 'next/cache';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { categoryId, type FabricCategory } from '@/lib/curtains/categories';
import { draftImageName, draftImagePath, fabricImagePaths, mapFabricImagePaths, publicFabricImagePath } from '@/lib/fabric-images';
import { draftCollection, notDeleted } from './admin-drafts';
import { savedFabricImage } from './fabric-draft-images';
import { HttpError } from './http';
import { mongoConfigured } from './mongodb';

const published = { kind: 'fabric', 'publicPayload.name': { $exists: true }, ...notDeleted } as const;
const active = { ...published, 'publicPayload.active': { $ne: false } } as const;
const projection = { publicPayload: 1 } as const;

function publicRecord(record: FabricRecord): FabricRecord {
  const { supplierReference, stockQuantityMetres, ...visible } = record;
  return mapFabricImagePaths(visible, path => {
    const name = draftImageName(path);
    return name ? publicFabricImagePath(name) : path;
  }) as FabricRecord;
}

export function liveFabricCategory(record: FabricRecord): FabricCategory {
  return { id: categoryId(record), name: record.category, description: '' };
}

export async function publishedFabrics() {
  if (!mongoConfigured()) return [];
  try {
    const rows = await (await draftCollection()).find(published, { projection }).toArray();
    return rows.map(row => publicRecord(row.publicPayload!));
  } catch {
    return [];
  }
}

export async function findPublishedFabric(id: string) {
  if (!mongoConfigured() || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(id)) return undefined;
  const row = await (await draftCollection()).findOne({ _id: 'fabric:' + id, ...active }, { projection });
  return row?.publicPayload && publicRecord(row.publicPayload);
}

export const publishedFabric = cache(async (id: string) => {
  noStore();
  try {
    return await findPublishedFabric(id);
  } catch {
    return undefined;
  }
});

export async function publishedFabricImage(name: string) {
  if (!mongoConfigured()) throw new HttpError(404, 'Image not found.');
  const asset = await savedFabricImage(name);
  const row = await (await draftCollection()).findOne({ _id: 'fabric:' + asset.fabricId, ...active }, { projection });
  if (!row?.publicPayload || !fabricImagePaths(row.publicPayload).includes(draftImagePath(name))) {
    throw new HttpError(404, 'Image not found.');
  }
  return asset;
}
