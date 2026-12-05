import 'server-only';
import { isDeepStrictEqual } from 'node:util';
import type { Binary } from 'mongodb';
import { allFabricRecords, validateFabricRecord } from './fabric-records';
import { validateDesign } from '@/lib/manual-visualizer/model';
import { mongoDatabase } from './mongodb';
import { HttpError } from './http';
import { catalogueRecords, catalogueCategories } from '@/data/catalogue';
import type { FabricListItem } from '@/lib/admin-draft-list';
import type { FabricCategory } from '@/lib/curtains/categories';
import { adminFabricCategories } from './fabric-category-drafts';
import { ensureCurtainDisplayIds } from './curtain-display-id';
import { curtainCatalogueImage } from '@/lib/design-catalogue';
import { fabricDisplayId, fabricDisplayIds } from './fabric-display-id';
import { fabricCover } from '@/lib/admin-fabric-form';
import type { FabricRecord } from '@/lib/curtains/catalogue';

export function draftKind(value: unknown): 'fabric' | 'design' {
  if (value !== 'fabric' && value !== 'design') throw new HttpError(400, 'Choose fabrics or curtain designs.');
  return value;
}
export async function validateDraft(input: Record<string, unknown>, fabricCategories?: readonly FabricCategory[]) {
  const kind = draftKind(input.kind);
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(input.id)) throw new HttpError(400, 'Use a stable ID of 2–60 lowercase letters, numbers or hyphens.');
  if (typeof input.name !== 'string' || input.name.trim().length < 2 || input.name.length > 100) throw new HttpError(400, 'Enter a name of 2–100 characters.');
  if (kind === 'fabric') {
    const fabric = await validateFabricRecord(input.payload, { allowDraftImages: true, knownCategories: fabricCategories ??
      (catalogueCategories.some(category => category.id === (input.payload as { categoryId?: unknown } | null)?.categoryId) ? catalogueCategories : await adminFabricCategories()) });
    if (fabric.id !== input.id || fabric.name !== input.name.trim()) throw new HttpError(400, 'Fabric ID and name must match the form.');
    return { kind, id: input.id, name: input.name.trim(), payload: fabric };
  }
  try {
    const payload = validateDesign(input.payload, await allFabricRecords());
    return { kind, id: input.id, name: input.name.trim(), payload };
  } catch { throw new HttpError(400, 'The curtain design configuration is invalid.'); }
}
export type DraftDocument = {
  _id: string; kind: 'fabric' | 'design'; id: string; name: string; payload: unknown; revision: number; updatedAt: Date; updatedBy: string;
  displayId?: string; published?: boolean; image?: Binary; thumbnail?: Binary; gallery?: string[];
  publicPayload?: FabricRecord;
  deletedAt?: Date;
  deletedBy?: string;
};
export async function draftCollection() {
  return (await mongoDatabase()).collection<DraftDocument>('admin_content_drafts');
}

const publishedFabrics = new Map(catalogueRecords.map(record => [record.id, record]));
export function isRepositoryFabric(id: string) {
  return publishedFabrics.has(id);
}

export const notDeleted = { deletedAt: { $exists: false } } as const;
export function fabricListItem(record: { id: string; name: string; category?: string; description?: string; images?: unknown; colors?: unknown },
  displayId: string, revision: number, published = revision === 0, canPublish = false): FabricListItem {
  const cover = fabricCover(record);
  return { id: record.id, displayId, name: record.name, revision, status: published ? 'published' : 'draft', canPublish,
    canDelete: revision > 0 && !isRepositoryFabric(record.id),
    record: { category: record.category, description: record.description, images: cover ? [cover] : [] } };
}
let listIndex: Promise<string> | undefined;

export async function draftList(kind: 'fabric' | 'design') {
  const collection = await draftCollection();
  listIndex ??= collection.createIndex({ kind: 1, updatedAt: -1, _id: -1 }).catch(error => { listIndex = undefined; throw error; });
  await listIndex;
  const ordered = collection.find(kind === 'fabric' ? { kind, ...notDeleted } : { kind }).sort({ updatedAt: -1, _id: -1 });
  if (kind === 'design') {
    await ensureCurtainDisplayIds();
    const rows = await ordered.project<{ id: string; displayId: string; published?: boolean; hasThumbnail: boolean; name: string; revision: number; gallery?: string[]; payload?: { sceneId?: string } }>({
      _id: 0, id: 1, displayId: 1, published: 1, name: 1, revision: 1, 'payload.sceneId': 1,
      gallery: 1, hasThumbnail: { $ne: [{ $type: '$thumbnail' }, 'missing'] },
    }).toArray();
    return { items: rows.map(({ id, displayId, name, published, hasThumbnail, revision, payload, gallery }, index) => ({
      id, displayId, name, published: published === true,
      image: hasThumbnail ? curtainCatalogueImage(displayId, true, true, revision) : undefined,
      images: gallery?.length ? gallery : hasThumbnail ? [curtainCatalogueImage(displayId, false, true, revision)] : [],
      design: { sceneId: payload?.sceneId }, ...(index < 100 ? { revision } : {}),
    })) };
  }
  const rows = await ordered.project<{ id: string; name: string; revision: number; live: boolean; inactive: boolean; canPublish: boolean; payload?: FabricListItem['record'] & { colors?: unknown } }>({
    _id: 0, id: 1, name: 1, revision: 1, 'payload.category': 1, 'payload.description': 1, 'payload.images': 1, 'payload.colors': 1,
    live: { $and: [{ $eq: [{ $type: '$publicPayload' }, 'object'] }, { $ne: ['$publicPayload.active', false] }] },
    inactive: { $eq: ['$publicPayload.active', false] },
    canPublish: { $and: [
      { $or: [{ $ne: ['$payload.active', false] }, { $eq: [{ $type: '$publicPayload' }, 'object'] }, { $in: ['$id', catalogueRecords.map(record => record.id)] }] },
      { $or: [{ $ne: ['$payload', '$publicPayload'] }, { $ne: [{ $type: '$publicPayload' }, 'object'] }] },
    ] },
  }).toArray();
  const ids = await fabricDisplayIds([...catalogueRecords.map(row => row.id), ...rows.map(row => row.id)]);
  // MongoDB returns drafts newest-first. Insert them before repository records.
  // If a published record has a draft, show only its draft in the editor list.
  const merged = new Map<string, FabricListItem>();
  for (const { id, name, revision, live, canPublish, payload } of rows) {
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) merged.set(id, fabricListItem({ ...payload, id, name }, ids.get(id)!, revision, live, canPublish));
  }
  for (const record of catalogueRecords) {
    if (!merged.has(record.id)) merged.set(record.id, fabricListItem(record, ids.get(record.id)!, 0));
  }
  const publicIds = new Set(catalogueRecords.filter(record => record.active !== false).map(record => record.id));
  for (const row of rows) {
    if (row.live) publicIds.add(row.id);
    if (row.inactive) publicIds.delete(row.id);
  }
  return { items: [...merged.values()], publishedCount: publicIds.size };
}

export async function draftRecord(kind: 'fabric' | 'design', id: string) {
  if (kind === 'fabric' && id === '') return { payload: catalogueRecords[0] || {}, revision: 0 };
  if (kind === 'design') await ensureCurtainDisplayIds();
  const draft = await (await draftCollection()).findOne({ _id: `${kind}:${id}` }, { projection: { _id: 0, payload: 1, name: 1, revision: 1, displayId: 1, published: 1, gallery: 1, publicPayload: 1, deletedAt: 1 } });
  if (draft?.deletedAt) throw new HttpError(404, 'Fabric not found.');
  if (draft && (kind === 'design' || (draft.payload && typeof draft.payload === 'object' && !Array.isArray(draft.payload)))) {
    return { payload: draft.payload, name: draft.name, revision: draft.revision,
      ...(kind === 'design' ? { displayId: draft.displayId, published: draft.published === true, gallery: draft.gallery || [] } : { displayId: await fabricDisplayId(id), live: isDeepStrictEqual(draft.payload, draft.publicPayload) }),
    };
  }
  const published = kind === 'fabric' ? publishedFabrics.get(id) : undefined;
  if (!published) throw new HttpError(404, 'Record not found. Reload records to refresh the list.');
  return { payload: published, name: published.name, revision: 0, repository: published.active !== false, displayId: await fabricDisplayId(id) };
}
