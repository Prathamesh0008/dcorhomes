// app\api\admin\drafts

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { requireMemberAdmin, memberJson } from '@/lib/server/members';
import { draftCollection, draftKind, draftList, draftRecord, fabricListItem, isRepositoryFabric, notDeleted, validateDraft } from '@/lib/server/admin-drafts';
import { fabricDisplayId } from '@/lib/server/fabric-display-id';
import { manualFabricErrors, normalizeManualFabric } from '@/lib/admin-fabric-form';
import { allFabricRecords } from '@/lib/server/fabric-records';
import { failure, HttpError, privateHeaders } from '@/lib/server/http';
import { draftImageName, exportFabricImagePaths, fabricImagePaths } from '@/lib/fabric-images';
import { draftImageForSaving, reconcileFabricImages, withFabricImageTransaction } from '@/lib/server/fabric-draft-images';
import { writeFabricDrafts } from '@/lib/server/fabric-draft-write';
import { importEntries, saveFabricImport } from '@/lib/server/fabric-import';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import type { ClientSession } from 'mongodb';
import { curtainDraftImage, curtainDraftPreviews, listCurtainDesigns } from '@/lib/server/design-catalogue';
import { ensureCurtainDisplayIds, newCurtainDisplayId } from '@/lib/server/curtain-display-id';
import { prepareFabricPublication } from '@/lib/server/prepare-fabric-publication';
import { logDatabaseFailure } from '@/lib/server/database-diagnostics';
export const runtime = 'nodejs';

function fabricWriteFailure(operation: string, error: unknown, message: string) {
  if (error instanceof HttpError) return failure(error);
  logDatabaseFailure(operation, error);
  if ((error as { code?: number } | null)?.code === 20) {
    return failure(new HttpError(503, 'Fabric storage requires a MongoDB deployment that supports transactions. Contact your site administrator.'));
  }
  return failure(new HttpError(503, message));
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireMemberAdmin();
    const params = request.nextUrl.searchParams;
    const kind = draftKind(params.get('kind'));
    if (kind === 'design') {
      const image = params.get('image');
      if (image !== null) {
        const bytes = await curtainDraftImage(image, params.get('full') !== '1', true);
        return new NextResponse(bytes, { headers: { ...privateHeaders, 'Content-Type': 'image/jpeg' } });
      }
      if (params.get('showcase') === '1') return NextResponse.json(await listCurtainDesigns(actor.id), { headers: privateHeaders });
    }
    if (params.get('summary') === '1') return NextResponse.json(await draftList(kind), { headers: privateHeaders });
    const id = params.get('id');
    if (id !== null) return NextResponse.json(await draftRecord(kind, id), { headers: privateHeaders });
    const collection = await draftCollection();
    // Exports must include every draft, even when the editor's recent-record list is capped.
    const query = collection.find(kind === 'fabric' ? { kind, ...notDeleted } : { kind }, { projection: { image: 0, thumbnail: 0, publicPayload: 0 } }).sort({ updatedAt: -1 });
    const drafts = await (request.nextUrl.searchParams.get('export') === '1' || (kind === 'fabric' && request.nextUrl.searchParams.get('all') === '1') ? query : query.limit(100)).toArray();
    const published = kind === 'fabric' ? await allFabricRecords() : [];
    if (request.nextUrl.searchParams.get('export') === '1') {
      const merged = new Map<string, unknown>(published.map(record => [record.id, record]));
      for (const draft of drafts) merged.set(draft.id, kind === 'fabric' ? exportFabricImagePaths(draft.payload) : { id: draft.id, name: draft.name, design: draft.payload });
      return new NextResponse(JSON.stringify([...merged.values()], null, 2), { headers: { ...privateHeaders, 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${kind === 'fabric' ? 'fabrics' : 'curtain-designs'}.json"` } });
    }
    return NextResponse.json({ drafts: drafts.map(({ _id, ...draft }) => draft), published }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  let savingFabric = false;
  try {
    const actor = await requireMemberAdmin();
    const designPreview = request.nextUrl.searchParams.get('kind') === 'design';
    const input = await memberJson(request, designPreview ? 3_500_000 : 64000);
    savingFabric = input.kind === 'fabric';
    if (designPreview && input.kind !== 'design') throw new HttpError(400, 'Choose curtain designs.');
    if (input.kind === 'fabric' && input.fabricImport && typeof input.fabricImport === 'object') {
      const entry = input.fabricImport as Record<string, unknown>;
      const [result] = await saveFabricImport(importEntries([{ row: entry.row, token: entry.token, payload: input.payload, revision: input.revision, clear: entry.clear }]), actor.id, entry.update === true);
      if (result.status === 'failed' || result.status === 'skipped') throw new HttpError(409, result.message);
      return NextResponse.json({ success: true, result }, { headers: privateHeaders });
    }
    if (!Number.isInteger(input.revision) || Number(input.revision) < 0) throw new HttpError(400, 'Reload this draft before saving.');
    if (!input.id && input.revision === 0 && (input.kind === 'fabric' || input.kind === 'design')) {
      input.id = randomUUID();
      if (input.kind === 'fabric' && input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)) {
        input.payload = { ...input.payload, id: input.id, slug: input.id };
      }
    }
    let publishFabric = false;
    const basicEditor = input.kind === 'fabric' && input.editor === 'basic';
    if (basicEditor && typeof input.id === 'string' && input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)) {
      const prior = await (await draftCollection()).findOne({ _id: 'fabric:' + input.id }, { projection: { revision: 1, payload: 1, publicPayload: 1, deletedAt: 1 } });
      if (prior?.deletedAt) throw new HttpError(409, 'This fabric was deleted. Reload the catalogue.');
      if ((prior?.revision || 0) !== input.revision) throw new HttpError(409, 'This fabric has changed. Reload before saving.');
      const existing = (prior?.payload as FabricRecord | undefined) ?? (await allFabricRecords()).find(fabric => fabric.id === input.id);
      const published = prior && isDeepStrictEqual(prior.payload, prior.publicPayload) ? prior.publicPayload :
        !prior && input.imageEdits !== undefined && existing?.active !== false ? existing : undefined;
      const prepared = await prepareFabricPublication(input.payload as Record<string, unknown>, input.id, existing, published, input.imageEdits);
      if (Object.keys(prepared.errors).length) {
        return NextResponse.json({ error: Object.values(prepared.errors)[0], fields: prepared.errors }, { status: 400, headers: privateHeaders });
      }
      input.payload = prepared.payload;
      publishFabric = prepared.publish;
    }
    if (input.kind === 'fabric' && input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)) {
      input.payload = normalizeManualFabric(input.payload as Record<string, unknown>);
      const errors = manualFabricErrors(input.payload as Record<string, unknown>);
      if (Object.keys(errors).length) return NextResponse.json({ error: Object.values(errors)[0], fields: errors }, { status: 400, headers: privateHeaders });
    }
    const data = await validateDraft(input);
    if (data.kind === 'fabric') {
      const payload = data.payload as FabricRecord;
      const displayId = await fabricDisplayId(payload.id);
      await withFabricImageTransaction(session => writeFabricDrafts([{ payload, revision: Number(input.revision), publish: publishFabric }], actor.id, session));
      const item = fabricListItem(payload, displayId, Number(input.revision) + 1, publishFabric && payload.active !== false);
      return NextResponse.json({ success: true, item, payload }, { headers: privateHeaders });
    }
    const collection = await draftCollection();
    const key = `${data.kind}:${data.id}`;
    await ensureCurtainDisplayIds();
    const previous = input.revision === 0 ? null : await collection.findOne({ _id: key, revision: Number(input.revision) }, {
      projection: { displayId: 1, gallery: 1, published: 1 },
    });
    if (input.revision !== 0 && !previous) throw new HttpError(409, 'This draft has changed. Reload before saving.');
    if (input.gallery !== undefined && (!Array.isArray(input.gallery) || input.gallery.length > 30 ||
        input.gallery.some(path => typeof path !== 'string' || !draftImageName(path)) || new Set(input.gallery).size !== input.gallery.length)) {
      throw new HttpError(400, 'Choose up to 30 distinct curtain images.');
    }
    const gallery = (input.gallery as string[] | undefined) ?? previous?.gallery ?? [];
    const storageKey = 'design:' + data.id;
    const published = input.published === undefined ? previous?.published === true : input.published === true;
    const first = gallery[0];
    const uploaded = first ? await draftImageForSaving(first, storageKey, actor.id) : undefined;
    const preview = uploaded ? await curtainDraftPreviews(uploaded)
      : published || input.image !== undefined ? await curtainDraftPreviews(input.image) : {};
    const revision = Number(input.revision) + 1;
    const displayId = previous?.displayId ?? await newCurtainDisplayId();
    const fields = { ...data, ...preview, gallery, displayId, published, updatedAt: new Date(), updatedBy: actor.id, revision };
    async function writeDesign(session?: ClientSession) {
      if (input.revision === 0) {
        try { await collection.insertOne({ _id: key, ...fields }, { session }); }
        catch (error) { if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'This draft has changed. Reload before saving.'); throw error; }
      } else {
        const result = await collection.updateOne({ _id: key, revision: Number(input.revision) }, {
          $set: fields,
          ...(!('image' in preview) && previous?.gallery?.length ? { $unset: { image: '', thumbnail: '' } } : {}),
        }, { session });
        if (!result.matchedCount) throw new HttpError(409, 'This draft has changed. Reload before saving.');
      }
      if (session) await reconcileFabricImages(storageKey, gallery, actor.id, session);
    }
    if (gallery.length || previous?.gallery?.length) await withFabricImageTransaction(writeDesign);
    else await writeDesign();
    return NextResponse.json({ success: true, id: data.id, displayId, revision, published }, { headers: privateHeaders });
  } catch (error) {
    return savingFabric ? fabricWriteFailure('fabric_save', error, 'The fabric save could not be confirmed. Your changes are still in the form. Try saving again.') : failure(error);
  }
}
export async function PATCH(request: NextRequest) {
  try {
    const actor = await requireMemberAdmin();
    const { kind, id, revision } = await memberJson(request, 2048);
    if (kind !== 'fabric' || typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(id) ||
        typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) {
      throw new HttpError(400, 'Choose a saved fabric before publishing.');
    }
    const draft = await (await draftCollection()).findOne({ _id: 'fabric:' + id, revision, ...notDeleted });
    if (!draft) throw new HttpError(409, 'This fabric has changed. Reload before publishing.');
    const { payload } = await validateDraft({ kind, id, name: draft.name, payload: draft.payload });
    const fabric = payload as FabricRecord;
    if (fabric.active === false && !draft.publicPayload && !(await allFabricRecords()).some(record => record.id === id)) {
      throw new HttpError(400, 'Activate this draft before publishing.');
    }
    if (fabric.active !== false && !fabricImagePaths({ images: fabric.images, colors: fabric.colors.filter(shade => shade.active !== false) }).length) {
      throw new HttpError(400, 'Add a fabric image or a shade photo before publishing.');
    }
    fabric.publishedAt = draft.publicPayload?.publishedAt || new Date().toISOString();
    await fabricDisplayId(id);
    await withFabricImageTransaction(session => writeFabricDrafts([{ payload: fabric, revision, publish: true }], actor.id, session));
    return NextResponse.json({ success: true, published: fabric.active !== false }, { headers: privateHeaders });
  } catch (error) {
    return fabricWriteFailure('fabric_publish', error, 'Publication could not be confirmed. Reload the catalogue before trying again.');
  }
}
export async function DELETE(request: NextRequest) {
  try {
    const actor = await requireMemberAdmin();
    const input = await memberJson(request, 2048), kind = draftKind(input.kind);
    if (typeof input.id !== 'string' || !Number.isInteger(input.revision)) throw new HttpError(400, 'Reload this draft before deleting.');
    const id = input.id, collection = await draftCollection();
    if (kind === 'fabric') {
      if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(id) || !Number.isSafeInteger(input.revision) || Number(input.revision) < 1) {
        throw new HttpError(400, 'Choose a saved fabric before deleting.');
      }
      // An admin overlay can share a repository ID. Deleting that row would reveal
      // the repository product again through the public catalogue fallback.
      if (isRepositoryFabric(id)) throw new HttpError(409, 'Only administrator-added fabrics can be deleted.');
      const deleted = await collection.findOneAndUpdate(
        { _id: 'fabric:' + id, kind, revision: Number(input.revision), ...notDeleted },
        { $set: { deletedAt: new Date(), deletedBy: actor.id }, $inc: { revision: 1 } },
        { returnDocument: 'before', projection: { publicPayload: 1 }, writeConcern: { w: 'majority' } },
      );
      if (!deleted) throw new HttpError(409, 'This fabric has changed or was deleted. Reload the catalogue.');
      return NextResponse.json({ success: true, wasPublished: !!deleted.publicPayload && deleted.publicPayload.active !== false }, { headers: privateHeaders });
    }
    async function deleteDraft(session?: ClientSession) {
      const result = await collection.deleteOne({
        _id: 'design:' + id, revision: Number(input.revision),
      }, { session });
      if (!result.deletedCount) throw new HttpError(409, 'This draft has changed. Reload before deleting.');
      if (session) await reconcileFabricImages('design:' + id, [], actor.id, session);
    }
    const design = await collection.findOne({ _id: 'design:' + id, revision: Number(input.revision) }, { projection: { gallery: 1 } });
    if (design?.gallery?.length) await withFabricImageTransaction(deleteDraft);
    else await deleteDraft();
    return NextResponse.json({ success: true }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
