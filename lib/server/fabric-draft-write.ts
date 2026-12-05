// lib\server\fabric-draft-write.ts
import 'server-only';
import type { ClientSession, InsertOneModel, UpdateOneModel } from 'mongodb';
import { draftCollection, notDeleted, type DraftDocument } from './admin-drafts';
import { reconcileFabricImages } from './fabric-draft-images';
import { fabricImagePaths } from '@/lib/fabric-images';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { HttpError } from './http';

type FabricWrite = { payload: FabricRecord; revision: number; publish?: boolean };

export async function writeFabricDrafts(entries: FabricWrite[], actor: string, session: ClientSession) {
  const collection = await draftCollection();
  const at = new Date();
  const operations = entries.map(({ payload, revision, publish }) => {
    const key = 'fabric:' + payload.id;
    const fields = { kind: 'fabric' as const, id: payload.id, name: payload.name, payload, updatedAt: at, updatedBy: actor, revision: revision + 1,
      ...(publish ? { publicPayload: payload } : {}),
    };
    return revision === 0
      ? { insertOne: { document: { _id: key, ...fields } } as InsertOneModel<DraftDocument> }
      : { updateOne: { filter: { _id: key, revision, ...notDeleted }, update: { $set: fields } } as UpdateOneModel<DraftDocument> };
  });
  try {
    const result = await collection.bulkWrite(operations, { session, ordered: true });
    if (result.insertedCount + result.matchedCount !== entries.length) throw new HttpError(409, 'This draft has changed. Reload before saving.');
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'This draft has changed. Reload before saving.');
    throw error;
  }
  const retained = entries.filter(entry => entry.revision && !entry.publish).map(entry => 'fabric:' + entry.payload.id);
  const snapshots = retained.length ? await collection.find({ _id: { $in: retained }, publicPayload: { $exists: true } },
    { session, projection: { id: 1, publicPayload: 1 } }).toArray() : [];
  const publicImages = new Map(snapshots.map(row => [row.id, fabricImagePaths(row.publicPayload!)]));
  for (const { payload } of entries) {
    await reconcileFabricImages(payload.id, [...new Set([...fabricImagePaths(payload), ...(publicImages.get(payload.id) || [])])], actor, session, payload.productImageFirst !== undefined);
  }
}
