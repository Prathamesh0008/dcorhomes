import 'server-only';
import { allocateDisplayId } from './curtain-display-id';
import { mongoDatabase } from './mongodb';

let index: Promise<string> | undefined;
async function registry() {
  const collection = (await mongoDatabase()).collection<{ _id: string; displayId: string }>('fabric_display_ids');
  index ??= collection.createIndex({ displayId: 1 }, { unique: true }).catch(error => { index = undefined; throw error; });
  await index;
  return collection;
}

export async function fabricDisplayIds(ids: string[]) {
  const collection = await registry();
  const rows = await collection.find({ _id: { $in: ids } }).toArray();
  const result = new Map(rows.map(row => [row._id, row.displayId]));
  for (const id of new Set(ids)) {
    if (result.has(id)) continue;
    const displayId = await allocateDisplayId('fabric');
    const identity = await collection.findOneAndUpdate({ _id: id }, { $setOnInsert: { displayId } }, {
      returnDocument: 'after', upsert: true, writeConcern: { w: 'majority' },
    }).catch(error => {
      if (error.code !== 11000) throw error;
      return collection.findOne({ _id: id });
    });
    if (!identity) throw Error('Unable to assign a fabric display ID.');
    result.set(id, identity.displayId);
  }
  return result;
}

export async function fabricDisplayId(id: string) {
  return (await fabricDisplayIds([id])).get(id)!;
}

export async function readFabricDisplayIds(ids: string[]) {
  const collection = (await mongoDatabase()).collection<{ _id: string; displayId: string }>('fabric_display_ids');
  const rows = await collection.find({ _id: { $in: ids } }).toArray();
  return new Map(rows.map(row => [row._id, row.displayId]));
}
