import 'server-only';
import { Binary, type ClientSession } from 'mongodb';
import type { NextRequest } from 'next/server';
import sharp from 'sharp';
import { draftImageName, draftImagePath, fabricImageChunkSize, fabricImageLimit, fabricImageTypes } from '@/lib/fabric-images';
import { HttpError, mutation } from './http';
import { mongoClient, mongoDatabase } from './mongodb';

type ContentType = keyof typeof fabricImageTypes;
type ImageDocument = {
  _id: string;
  fabricId: string;
  uploader: string;
  contentType: ContentType;
  size: number;
  ready: boolean;
  bytes: Binary;
  expiresAt?: Date;
};

let indexes: Promise<unknown> | undefined;
async function images() {
  const collection = (await mongoDatabase()).collection<ImageDocument>('admin_fabric_draft_images');
  indexes ??= Promise.all([
    collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    collection.createIndex({ fabricId: 1 }),
  ]).catch(error => { indexes = undefined; throw error; });
  await indexes;
  return collection;
}

export async function withFabricImageTransaction(action: (session: ClientSession) => Promise<void>) {
  await images();
  const client = await mongoClient();
  await client.withSession(session => session.withTransaction(() => action(session)));
}

async function readPart(request: NextRequest, size: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'Select an image to upload.');
  const bytes = Buffer.alloc(size);
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.length > size) {
      await reader.cancel();
      throw new HttpError(413, 'The image upload exceeds its declared size.');
    }
    bytes.set(value, received);
    received += value.length;
  }
  if (received !== size) throw new HttpError(400, 'The image upload is incomplete. Try again.');
  return bytes;
}

async function validateImage(bytes: Buffer, contentType: ContentType) {
  try {
    const image = sharp(bytes);
    const { format } = await image.metadata();
    if (`image/${format}` !== contentType) throw Error();
    await image.resize(1, 1).png().toBuffer();
  } catch {
    throw new HttpError(400, 'Use a valid JPG, PNG or WEBP image.');
  }
}

export async function stageFabricImage(request: NextRequest, name: string, uploader: string) {
  const origin = process.env.SITE_URL;
  if (!origin) throw new HttpError(403, 'Same-origin upload required.');
  mutation(request, fabricImageChunkSize, new URL(origin).origin);
  const { searchParams } = request.nextUrl;
  const idValue = searchParams.get('fabric') ?? '';
  const fabricId = searchParams.get('kind') === 'design' ? 'design:' + idValue : idValue;
  const part = searchParams.get('part');
  const size = Number(searchParams.get('size'));
  const contentType = request.headers.get('content-type') as ContentType;
  if (!Object.hasOwn(fabricImageTypes, contentType) || !draftImageName(draftImagePath(name)) || !name.endsWith('.' + fabricImageTypes[contentType])) {
    throw new HttpError(400, 'Use JPG, PNG or WEBP images.');
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > fabricImageLimit) throw new HttpError(413, 'Images must be no larger than 5 MB.');
  if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(idValue) || (part !== '0' && (part !== '1' || size <= fabricImageChunkSize))) {
    throw new HttpError(400, 'Invalid fabric image upload.');
  }
  const bytes = await readPart(request, part === '0' ? Math.min(size, fabricImageChunkSize) : size - fabricImageChunkSize);
  const collection = await images();
  const id = { _id: name, fabricId, uploader, contentType, size };
  const pending = { ...id, expiresAt: { $gt: new Date() } };
  if (part === '0') {
    const ready = size <= fabricImageChunkSize;
    if (ready) await validateImage(bytes, contentType);
    try {
      await collection.insertOne({ ...id, ready, bytes: new Binary(bytes), expiresAt: new Date(Date.now() + 86_400_000) });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const retry = { _id: name, uploader, contentType, size,
        $or: [{ expiresAt: pending.expiresAt }, { expiresAt: { $exists: false }, fabricId, ready: true }] };
      const previous = await collection.findOne(retry);
      if (!previous || !bytes.equals(previous.bytes.value().subarray(0, bytes.length))) throw new HttpError(409, 'This image upload has already started. Replace the image and try again.');
      if (previous.fabricId !== fabricId) {
        const result = await collection.updateOne({ ...retry, fabricId: previous.fabricId }, { $set: { fabricId } });
        if (!result.matchedCount) throw new HttpError(409, 'Restart the incomplete image upload.');
      }
    }
    return;
  }
  const first = await collection.findOne({ ...id, $or: [
    { expiresAt: pending.expiresAt }, { expiresAt: { $exists: false }, ready: true },
  ] });
  if (!first) throw new HttpError(409, 'Restart the incomplete image upload.');
  if (first.ready) {
    if (bytes.equals(first.bytes.value().subarray(fabricImageChunkSize))) return;
    throw new HttpError(409, 'This image already exists. Replace it and try again.');
  }
  const complete = Buffer.concat([first.bytes.value(), bytes]);
  await validateImage(complete, contentType);
  const result = await collection.updateOne({ ...pending, ready: false }, { $set: { ready: true, bytes: new Binary(complete) } });
  if (!result.matchedCount) {
    const finished = await collection.findOne({ ...pending, ready: true });
    if (!finished || !complete.equals(finished.bytes.value())) throw new HttpError(409, 'Restart the incomplete image upload.');
  }
}

export async function reconcileFabricImages(fabricId: string, paths: string[], uploader: string, session: ClientSession, preserveDetached = false) {
  const names = paths.flatMap(path => draftImageName(path) ?? []);
  const collection = await images();
  if (names.length) {
    const attachable = {
      _id: { $in: names }, fabricId, ready: true,
      $or: [{ expiresAt: { $exists: false } }, { uploader, expiresAt: { $gt: new Date() } }],
    };
    const { matchedCount } = await collection.updateMany(attachable, { $unset: { expiresAt: '' } }, { session });
    if (matchedCount !== names.length) throw new HttpError(400, 'One or more draft images are missing. Replace them and save again.');
  }
  if (!preserveDetached) {
    await collection.deleteMany({ fabricId, _id: { $nin: names }, expiresAt: { $exists: false } }, { session });
  }
}

export async function attachableFabricImages(names: string[], uploader: string) {
  if (!names.length) return new Map<string, string>();
  const rows = await (await images()).find({
    _id: { $in: names }, ready: true,
    $or: [{ expiresAt: { $exists: false } }, { uploader, expiresAt: { $gt: new Date() } }],
  }).project<{ _id: string; fabricId: string }>({ _id: 1, fabricId: 1 }).toArray();
  return new Map(rows.map(row => [row._id, row.fabricId]));
}

export async function savedFabricImage(name: string, storageKey?: string) {
  if (!draftImageName(draftImagePath(name))) throw new HttpError(404, 'Image not found.');
  const image = await (await images()).findOne({ _id: name, ready: true, expiresAt: { $exists: false }, ...(storageKey ? { fabricId: storageKey } : {}) });
  if (!image) throw new HttpError(404, 'Image not found.');
  return image;
}

export async function draftImageForSaving(path: string, storageKey: string, uploader: string) {
  const name = draftImageName(path);
  const image = name && await (await images()).findOne({
    _id: name, fabricId: storageKey, ready: true,
    $or: [{ expiresAt: { $exists: false } }, { uploader, expiresAt: { $gt: new Date() } }],
  });
  if (!image) throw new HttpError(400, 'One or more curtain images are missing. Replace them and save again.');
  return image.bytes.value();
}
