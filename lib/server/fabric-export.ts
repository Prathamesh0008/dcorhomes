import 'server-only';
import { isDeepStrictEqual } from 'node:util';
import { allFabricRecords, validateFabricRecord } from './fabric-records';
import { draftCollection, notDeleted } from './admin-drafts';
import { HttpError } from './http';
import { draftImageName, exportFabricImagePaths, fabricImagePaths, imagePaths } from '@/lib/fabric-images';
import { categoryId, type FabricCategory } from '@/lib/curtains/categories';
import { assignFabricCategory, matchFabricCategory, type FabricData } from '@/lib/fabric-import';
import { fabricCsv } from '@/lib/fabric-csv';
import { fabricDisplayIds } from './fabric-display-id';
import { savedFabricImage } from './fabric-draft-images';
import { fabricWorkbook } from './fabric-import-workbook';

export async function exportableFabrics() {
  const [published, drafts] = await Promise.all([allFabricRecords(), (await draftCollection()).find({ kind: 'fabric', ...notDeleted }, { projection: { id: 1, payload: 1, publicPayload: 1 } }).toArray()]);
  const merged = new Map<string, { record: unknown; status: 'published' | 'draft'; stored?: boolean }>(published.map(record => [record.id, { record, status: 'published' }]));
  for (const draft of drafts) merged.set(draft.id, { record: draft.payload, stored: true,
    status: draft.publicPayload?.active !== false && isDeepStrictEqual(draft.payload, draft.publicPayload) ? 'published' : 'draft' });
  return merged;
}
export async function prepareFabricExport(merged: Awaited<ReturnType<typeof exportableFabrics>>, ids: unknown, categories?: readonly FabricCategory[], format: 'json' | 'spreadsheet' = 'json') {
  if (!Array.isArray(ids) || !ids.length || ids.length > 10000 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new HttpError(400, 'Select one or more distinct fabrics.');
  const records = [];
  for (const id of ids as string[]) {
    const entry = merged.get(id);
    if (!entry) throw new HttpError(409, 'The catalogue changed. Reopen export and select fabrics again.');
    const usesStoredImages = entry.stored || entry.status === 'draft';
    const validated = await validateFabricRecord(entry.record, { allowDraftImages: usesStoredImages, knownCategories: categories });
    if (validated.id !== id) throw new HttpError(400, 'A selected fabric has a mismatched ID.');
    if (format === 'spreadsheet') {
      const match = matchFabricCategory({ categoryId: validated.categoryId }, categories).category ||
        matchFabricCategory({ category: validated.category }, categories).category ||
        matchFabricCategory({ categoryId: categoryId(validated) }, categories).category;
      if (!match) throw new HttpError(400, 'Assign an existing category to “' + validated.name + '” before exporting.');
      records.push(assignFabricCategory(entry.record as FabricData, match));
    } else records.push(usesStoredImages ? exportFabricImagePaths(entry.record) : entry.record);
  }
  const complete = ids.length === merged.size;
  return { complete, data: complete ? records : { type: 'partial-fabric-export', warning: 'Partial export: merge these records into the complete catalogue. Do not replace fabrics.json.', records } };
}

export async function prepareFabricSpreadsheet(merged: Awaited<ReturnType<typeof exportableFabrics>>, ids: unknown, categories: readonly FabricCategory[], format: 'csv' | 'xlsx') {
  const { data } = await prepareFabricExport(merged, ids, categories, 'spreadsheet');
  const records = (Array.isArray(data) ? data : data.records) as FabricData[];
  const displayIds = await fabricDisplayIds(records.map(record => String(record.id)));
  const rows: FabricData[] = records.map(record => ({ ...record, displayId: displayIds.get(String(record.id)),
    publicationStatus: merged.get(String(record.id))?.status, primaryImage: imagePaths(record.images)[0] || fabricImagePaths(record)[0] }));
  if (format === 'csv') return fabricCsv(rows);

  const assets: Parameters<typeof fabricWorkbook>[1] = [];
  let remaining = 700_000;
  for (const record of records) {
    for (const path of fabricImagePaths(record)) {
      const name = draftImageName(path);
      if (remaining <= 0 || assets.length >= 100 || !name || !/\.(jpg|png)$/.test(name)) continue;
      const id = String(record.id);
      const asset = await savedFabricImage(name, id);
      if (asset.size > remaining) continue;
      remaining -= asset.size;
      assets.push({ id, path, extension: name.endsWith('.png') ? 'png' : 'jpeg', bytes: Buffer.from(asset.bytes.value()) });
    }
  }
  return fabricWorkbook(rows, assets);
}
