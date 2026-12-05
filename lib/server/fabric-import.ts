// lib\server\fabric-import.ts
import 'server-only';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { catalogueRecords } from '@/data/catalogue';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { draftImageName, fabricImagePaths, mapFabricImagePaths } from '@/lib/fabric-images';
import {
  approvedImagePath, assignFabricCategory, clearableFabricFields, fabricBatchSize, fabricIdPattern, fabricRecordBytes, importedFabricShade, matchFabricCategory, type ImportCheck, type ImportEntry, type ImportResult,
  type FabricData,
} from '@/lib/fabric-import';
import { draftCollection, validateDraft } from './admin-drafts';
import { attachableFabricImages, withFabricImageTransaction } from './fabric-draft-images';
import { writeFabricDrafts } from './fabric-draft-write';
import { logDatabaseFailure } from './database-diagnostics';
import { HttpError } from './http';
import { mongoDatabase } from './mongodb';
import { adminFabricCategories } from './fabric-category-drafts';

type Candidate = { entry: ImportEntry; check: ImportCheck; payload?: FabricRecord };
type Receipt = { _id: ObjectId; action: 'fabric_import'; actor: string; target: string; at: Date; result: ImportResult };
const repositoryRecords = new Map(catalogueRecords.map(record => [record.id, record]));
const validToken = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const receiptId = (actor: string, token: string) => new ObjectId(createHash('sha256').update(actor + ':' + token.toLowerCase()).digest('hex').slice(0, 24));
const identifier = (entry: ImportEntry) => typeof entry.payload.id === 'string' ? entry.payload.id : '';

export function importEntries(input: unknown): ImportEntry[] {
  if (!Array.isArray(input) || !input.length || input.length > fabricBatchSize) throw new HttpError(400, 'Send between 1 and ' + fabricBatchSize + ' fabric records at a time.');
  const rows = new Set<number>(), tokens = new Set<string>();
  for (const entry of input) {
    if (!entry || !Number.isSafeInteger(entry.row) || entry.row < 1 || typeof entry.token !== 'string' ||
      !validToken.test(entry.token) || !entry.payload || typeof entry.payload !== 'object' ||
      Array.isArray(entry.payload) || rows.has(entry.row) || tokens.has(entry.token.toLowerCase()) ||
      (entry.primaryOnly !== undefined && typeof entry.primaryOnly !== 'boolean') ||
      (entry.changes !== undefined && (!Array.isArray(entry.changes) || entry.changes.length > 160 || entry.changes.some((key: unknown) => typeof key !== 'string' || !Object.hasOwn(entry.payload, key)))) ||
      (entry.clear !== undefined && (!Array.isArray(entry.clear) || entry.clear.length > clearableFabricFields.length || entry.clear.some((key: unknown) => typeof key !== 'string' || !clearableFabricFields.includes(key))))) {
      throw new HttpError(400, 'The import batch has invalid or repeated row identifiers.');
    }
    rows.add(entry.row);
    tokens.add(entry.token.toLowerCase());
  }
  return input.map(entry => {
    if (entry.payload.id !== undefined && entry.payload.id !== '') return entry;
    const id = entry.token.toLowerCase();
    return { ...entry, payload: { ...entry.payload, id, slug: entry.payload.slug || id } };
  });
}

async function review(entries: ImportEntry[], actor: string, pending: Set<string>) {
  const ids = [...new Set(entries.map(identifier).filter(id => fabricIdPattern.test(id)))];
  const origin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : '';
  const previews = entries.map(entry => {
    const payload: FabricData = mapFabricImagePaths(entry.payload, path => approvedImagePath(path, origin));
    return { entry, payload, images: fabricImagePaths(payload).flatMap(path => draftImageName(path) ?? []) };
  });
  const names = [...new Set(previews.flatMap(item => item.images))].filter(name => !pending.has(name));
  const [rows, references, categories] = await Promise.all([
    ids.length ? (await draftCollection()).find({ _id: { $in: ids.map(id => 'fabric:' + id) } })
      .project<{ id: string; revision: number; payload: FabricRecord; deletedAt?: Date }>({ _id: 0, id: 1, revision: 1, payload: 1, deletedAt: 1 }).toArray() : [],
    attachableFabricImages(names, actor),
    adminFabricCategories(),
  ]);
  const drafts = new Map(rows.map(row => [row.id, row]));
  return Promise.all(previews.map(async ({ entry, payload, images }): Promise<Candidate> => {
    const id = identifier(entry);
    const draft = drafts.get(id);
    const revision = draft?.revision ?? 0;
    const existing = draft?.payload ?? repositoryRecords.get(id);
    const check: ImportCheck = { row: entry.row, revision, errors: [] };
    if (draft?.deletedAt) {
      check.errors.push('This fabric was deleted. Choose a new fabric ID.');
      return { entry, check };
    }
    if (revision) check.duplicate = 'draft';
    else if (existing) check.duplicate = 'published';
    try {
      const changes = new Set(entry.changes ?? Object.keys(payload));
      const categoryInput = existing && !changes.has('category') && !changes.has('categoryId')
        ? { categoryId: existing.categoryId, category: existing.category } : payload;
      const match = matchFabricCategory(categoryInput, categories);
      if (!match.category) {
        check.categoryError = match.error;
        throw new HttpError(400, match.error);
      }
      check.category = { id: match.category.id, name: match.category.name };
      const values = existing ? Object.fromEntries([...changes].map(key => [key, payload[key]])) : payload;
      const record = assignFabricCategory({ ...existing, ...values, id, slug: payload.slug || id }, match.category);
      if (existing && Array.isArray(record.images) && !record.images.length) record.images = existing.images;
      if (existing && entry.primaryOnly && Array.isArray(record.images) && record.images.length === 1) {
        record.images = [...new Set([...record.images, ...existing.images.slice(1)])];
      }
      if (record.patternRepeatCm && typeof record.patternRepeatCm === 'object' && !Array.isArray(record.patternRepeatCm)) {
        record.patternRepeatCm = { horizontal: 0, vertical: 0, ...existing?.patternRepeatCm, ...record.patternRepeatCm };
      }
      if (Array.isArray(record.colors) && record.colors.length) {
        const shades = new Map(existing?.colors.map(shade => [shade.id, shade]));
        const updated = record.colors.map(shade => shade && typeof shade === 'object' && !Array.isArray(shade)
          ? { available: null, ...shades.get(shade.id), ...shade } : shade);
        const supplied = new Set(updated.map(shade => shade?.id));
        record.colors = [...updated, ...(existing?.colors.filter(shade => !supplied.has(shade.id)) ?? [])];
      } else if (Array.isArray(record.colors)) {
        const generated = importedFabricShade(record);
        const original = existing?.colors[0];
        if (generated && (!existing || (existing.colors.length === 1 && original?.id === generated.id))) {
          record.colors = [original ? { ...original, ...generated, family: original.family, available: original.available } : generated];
        } else if (existing) record.colors = existing.colors;
      }
      for (const key of entry.clear ?? []) {
        if (key === 'description') record[key] = '';
        else if (key === 'images' || key === 'compatibleHeadingStyles') record[key] = [];
        else delete record[key];
      }
      if (Buffer.byteLength(JSON.stringify(record), 'utf8') > fabricRecordBytes - 1024) throw new HttpError(413, 'This fabric exceeds the draft size limit.');
      const data = await validateDraft({ kind: 'fabric', id, name: record.name, payload: record }, categories);
      const fabric = data.payload as FabricRecord;
      if (images.some(image => !pending.has(image) && references.get(image) !== id)) {
        throw new HttpError(400, 'A private image is missing or belongs to another fabric. Upload or replace it.');
      }
      return { entry, check, payload: fabric };
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      check.errors.push(error.message);
      return { entry, check };
    }
  }));
}

export async function previewFabricImport(entries: ImportEntry[], actor: string, pending: unknown) {
  if (pending !== undefined && (!Array.isArray(pending) || pending.length > 500 ||
    pending.some(path => typeof path !== 'string' || !draftImageName(path)))) throw new HttpError(400, 'Invalid pending image references.');
  const names = new Set((Array.isArray(pending) ? pending : []).map(path => draftImageName(path)!));
  return (await review(entries, actor, names)).map(item => item.check);
}

const result = (entry: ImportEntry, status: ImportResult['status'], message: string): ImportResult =>
  ({ row: entry.row, id: identifier(entry), status, message });

export async function saveFabricImport(entries: ImportEntry[], actor: string, update: boolean): Promise<ImportResult[]> {
  const audit = (await mongoDatabase()).collection<Receipt>('member_audit');
  const keys = new Map(entries.map(entry => [entry.token, receiptId(actor, entry.token)]));
  const saved = await audit.find({ _id: { $in: [...keys.values()] }, actor, action: 'fabric_import' }).toArray();
  const cached = new Map(saved.map(receipt => [receipt._id.toHexString(), receipt.result]));
  const results = new Map<number, ImportResult>();
  const unprocessed = entries.filter(entry => {
    const previous = cached.get(keys.get(entry.token)!.toHexString());
    if (previous) results.set(entry.row, previous.id === identifier(entry)
      ? { ...previous, row: entry.row } : result(entry, 'failed', 'This row was already imported under another fabric ID.'));
    return !previous;
  });
  if (!unprocessed.length) return entries.map(entry => results.get(entry.row)!);
  const candidates = await review(unprocessed, actor, new Set());
  const seen = new Set<string>();
  const writable = candidates.filter(({ entry, check, payload }) => {
    const id = identifier(entry);
    let row: ImportResult | undefined;
    if (seen.has(id)) row = result(entry, 'skipped', 'Duplicate fabric ID in this batch.');
    else if (check.duplicate && !update) row = result(entry, 'skipped', 'An existing ' + check.duplicate + ' uses this ID.');
    else if (!payload) row = result(entry, 'failed', check.errors.join(' '));
    else if (!Number.isSafeInteger(entry.revision) || check.revision !== entry.revision) {
      row = result(entry, 'failed', 'The draft changed after review. Validate the row again before retrying.');
    }
    if (row) { results.set(entry.row, row); return false; }
    seen.add(id);
    return true;
  });
  async function commit(batch: Candidate[]) {
    const receipts = batch.map(({ entry, check }) => ({
      _id: keys.get(entry.token)!, action: 'fabric_import' as const, actor, target: identifier(entry), at: new Date(),
      result: result(entry, check.duplicate ? 'updated' : 'imported', check.duplicate ? 'Saved an updated private draft.' : 'Saved a private draft.'),
    }));
    await withFabricImageTransaction(async session => {
      await audit.insertMany(receipts, { session, ordered: true });
      await writeFabricDrafts(batch.map(({ payload, check }) => ({ payload: payload!, revision: check.revision })), actor, session);
    });
    receipts.forEach(receipt => results.set(receipt.result.row, receipt.result));
  }
  if (writable.length) {
    try { await commit(writable); }
    catch {
      // Preserve independent rows when a revision, image, or write rejects the batch.
      for (const candidate of writable) {
        const { entry } = candidate;
        try { await commit([candidate]); }
        catch (error) {
          const previous = await audit.findOne({ _id: keys.get(entry.token)!, actor, action: 'fabric_import' }).catch(() => null);
          if (previous?.target === identifier(entry)) results.set(entry.row, { ...previous.result, row: entry.row });
          else {
            if (!(error instanceof HttpError)) logDatabaseFailure('fabric_import', error);
            results.set(entry.row, result(entry, 'failed', error instanceof HttpError ? error.message : 'The database could not save this row. You can retry it.'));
          }
        }
      }
    }
  }
  return entries.map(entry => results.get(entry.row)!);
}
