import 'server-only';
import { allFabricRecords, validateFabricRecord } from './fabric-records';
import { draftCollection } from './admin-drafts';
import { HttpError } from './http';
import { exportFabricImagePaths } from '@/lib/fabric-images';
import { categoryId, type FabricCategory } from '@/lib/curtains/categories';
import { assignFabricCategory, matchFabricCategory, type FabricData } from '@/lib/fabric-import';
import { fabricCsv } from '@/lib/fabric-csv';

export async function exportableFabrics() {
  const [published, drafts] = await Promise.all([allFabricRecords(), (await draftCollection()).find({ kind: 'fabric' }).toArray()]);
  const merged = new Map<string, { record: unknown; status: 'published' | 'draft' }>(published.map(record => [record.id, { record, status: 'published' }]));
  for (const draft of drafts) merged.set(draft.id, { record: draft.payload, status: 'draft' });
  return merged;
}
export async function prepareFabricExport(merged: Awaited<ReturnType<typeof exportableFabrics>>, ids: unknown, categories?: readonly FabricCategory[], format: 'json' | 'csv' = 'json') {
  if (!Array.isArray(ids) || !ids.length || ids.length > 10000 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new HttpError(400, 'Select one or more distinct fabrics.');
  const records = [];
  for (const id of ids as string[]) {
    const entry = merged.get(id);
    if (!entry) throw new HttpError(409, 'The catalogue changed. Reopen export and select fabrics again.');
    const validated = await validateFabricRecord(entry.record, { allowDraftImages: entry.status === 'draft', knownCategories: categories });
    if (validated.id !== id) throw new HttpError(400, 'A selected fabric has a mismatched ID.');
    if (format === 'csv') {
      const match = matchFabricCategory({ categoryId: validated.categoryId }, categories).category ||
        matchFabricCategory({ category: validated.category }, categories).category ||
        matchFabricCategory({ categoryId: categoryId(validated) }, categories).category;
      if (!match) throw new HttpError(400, 'Assign an existing category to “' + validated.name + '” before exporting.');
      records.push(assignFabricCategory(entry.record as FabricData, match));
    } else records.push(entry.status === 'draft' ? exportFabricImagePaths(entry.record) : entry.record);
  }
  const complete = ids.length === merged.size;
  return { complete, data: complete ? records : { type: 'partial-fabric-export', warning: 'Partial export: merge these records into the complete catalogue. Do not replace fabrics.json.', records } };
}

export async function prepareFabricCsv(merged: Awaited<ReturnType<typeof exportableFabrics>>, ids: unknown, categories: readonly FabricCategory[]) {
  if (!merged.size && Array.isArray(ids) && !ids.length) return fabricCsv([]);
  const { data } = await prepareFabricExport(merged, ids, categories, 'csv');
  return fabricCsv((Array.isArray(data) ? data : data.records) as FabricData[]);
}
