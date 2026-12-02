import 'server-only';
import { mongoDatabase } from './mongodb';

type Identity = { _id: string; kind: string; displayId?: string; sourceDisplayId?: string };
let ready: Promise<void> | undefined;

async function identities() {
  return (await mongoDatabase()).collection<Identity>('admin_content_drafts');
}

export async function allocateDisplayId(kind: 'curtain' | 'fabric') {
  const counters = (await mongoDatabase()).collection<{ _id: string; value: number }>('counters');
  const filter = { _id: kind + '-display-id' };
  const options = { returnDocument: 'after' as const, writeConcern: { w: 'majority' as const } };
  const increment = { $inc: { value: 1 } };
  const sequence = await counters.findOneAndUpdate(filter, increment, { ...options, upsert: true }).catch(error => {
    if (error.code !== 11000) throw error;
    return counters.findOneAndUpdate(filter, increment, options);
  });
  if (!sequence || !Number.isSafeInteger(sequence.value) || sequence.value < 1) throw Error('Unable to allocate a display ID.');
  return (kind === 'curtain' ? 'DCR-CT-' : 'DCR-FB-') + String(sequence.value).padStart(4, '0');
}

async function initialize() {
  const collection = await identities();
  await collection.createIndex({ displayId: 1 }, {
    name: 'unique_curtain_display_id',
    unique: true,
    partialFilterExpression: { displayId: { $type: 'string' } },
  });
  const missing = { displayId: { $exists: false }, sourceDisplayId: { $exists: false } };
  const rows = collection.find({ kind: { $in: ['design', 'catalogue-design'] }, ...missing }, { projection: { _id: 1 } });
  for await (const row of rows) {
    const displayId = await allocateDisplayId('curtain');
    await collection.updateOne({ _id: row._id, ...missing }, { $set: { displayId } });
  }
}

export function ensureCurtainDisplayIds() {
  ready ??= initialize().catch(error => { ready = undefined; throw error; });
  return ready;
}

export async function newCurtainDisplayId() {
  await ensureCurtainDisplayIds();
  return allocateDisplayId('curtain');
}
