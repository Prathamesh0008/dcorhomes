import 'server-only';
import { allFabricRecords, validateFabricRecord } from './fabric-records';
import { validateDesign } from '@/lib/manual-visualizer/model';
import { mongoDatabase } from './mongodb';
import { HttpError } from './http';
import { catalogueRecords, catalogueCategories } from '@/data/catalogue';
import type { FabricListItem } from '@/lib/admin-draft-list';
import type { FabricCategory } from '@/lib/curtains/categories';
import { adminFabricCategories } from './fabric-category-drafts';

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
export type DraftDocument = { _id: string; kind: 'fabric' | 'design'; id: string; name: string; payload: unknown; revision: number; updatedAt: Date; updatedBy: string };
export async function draftCollection() {
  return (await mongoDatabase()).collection<DraftDocument>('admin_content_drafts');
}

const publishedFabrics = new Map(catalogueRecords.map(record => [record.id, record]));
const publishedList = new Map<string, FabricListItem>(catalogueRecords.map(record => [record.id, {
  id: record.id, name: record.name, record: { category: record.category, description: record.description, images: record.images.slice(0, 1) },
  revision: 0, status: 'published',
}]));
let listIndex: Promise<string> | undefined;

export async function draftList(kind: 'fabric' | 'design') {
  const collection = await draftCollection();
  listIndex ??= collection.createIndex({ kind: 1, updatedAt: -1, _id: -1 }).catch(error => { listIndex = undefined; throw error; });
  await listIndex;
  const ordered = collection.find({ kind }).sort({ updatedAt: -1, _id: -1 });
  if (kind === 'design') {
    const rows = await ordered.project<{ id: string; name: string; revision: number; payload?: { sceneId?: string } }>({
      _id: 0, id: 1, name: 1, revision: 1, 'payload.sceneId': 1,
    }).toArray();
    return { items: rows.map(({ id, name, revision, payload }, index) => ({
      id, name, design: { sceneId: payload?.sceneId }, ...(index < 100 ? { revision } : {}),
    })) };
  }
  const rows = await ordered.project<{ id: string; name: string; revision: number; record?: FabricListItem['record'] }>({
    _id: 0, id: 1, name: 1, revision: 1,
    record: { $cond: [{ $eq: [{ $type: '$payload' }, 'object'] }, {
      category: '$payload.category', description: '$payload.description',
      images: { $cond: [{ $isArray: '$payload.images' }, { $slice: ['$payload.images', 1] }, []] },
    }, '$$REMOVE'] },
  }).toArray();
  // MongoDB returns drafts newest-first. Insert them before repository records.
  // If a published record has a draft, show only its draft in the editor list.
  const merged = new Map<string, FabricListItem>();
  for (const { id, name, revision, record } of rows) {
    if (record) merged.set(id, { id, name, revision, record, status: 'draft' });
  }
  for (const [id, item] of publishedList) {
    if (!merged.has(id)) merged.set(id, item);
  }
  return { items: [...merged.values()], publishedCount: catalogueRecords.length };
}

export async function draftRecord(kind: 'fabric' | 'design', id: string) {
  if (kind === 'fabric' && id === '') return { payload: catalogueRecords[0] || {}, revision: 0 };
  const draft = await (await draftCollection()).findOne({ _id: `${kind}:${id}` }, { projection: { _id: 0, payload: 1, name: 1, revision: 1 } });
  if (draft && (kind === 'design' || (draft.payload && typeof draft.payload === 'object' && !Array.isArray(draft.payload)))) {
    return { payload: draft.payload, name: draft.name, revision: draft.revision };
  }
  const published = kind === 'fabric' ? publishedFabrics.get(id) : undefined;
  if (!published) throw new HttpError(404, 'Record not found. Reload records to refresh the list.');
  return { payload: published, name: published.name, revision: 0 };
}
