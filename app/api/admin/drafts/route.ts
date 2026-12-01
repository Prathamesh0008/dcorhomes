// app\api\admin\drafts

import { NextRequest, NextResponse } from 'next/server';
import { requireMemberAdmin, memberJson } from '@/lib/server/members';
import { draftCollection, draftKind, draftList, draftRecord, validateDraft } from '@/lib/server/admin-drafts';
import { allFabricRecords } from '@/lib/server/fabric-records';
import { failure, HttpError, privateHeaders } from '@/lib/server/http';
import { exportFabricImagePaths } from '@/lib/fabric-images';
import { reconcileFabricImages, withFabricImageTransaction } from '@/lib/server/fabric-draft-images';
import { writeFabricDrafts } from '@/lib/server/fabric-draft-write';
import { importEntries, saveFabricImport } from '@/lib/server/fabric-import';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import type { ClientSession } from 'mongodb';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const params = request.nextUrl.searchParams;
    const kind = draftKind(params.get('kind'));
    if (params.get('summary') === '1') return NextResponse.json(await draftList(kind), { headers: privateHeaders });
    const id = params.get('id');
    if (id !== null) return NextResponse.json(await draftRecord(kind, id), { headers: privateHeaders });
    const collection = await draftCollection();
    // Exports must include every draft, even when the editor's recent-record list is capped.
    const query = collection.find({ kind }).sort({ updatedAt: -1 });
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
  try {
    const actor = await requireMemberAdmin(), input = await memberJson(request, 64000);
    if (input.kind === 'fabric' && input.fabricImport && typeof input.fabricImport === 'object') {
      const entry = input.fabricImport as Record<string, unknown>;
      const [result] = await saveFabricImport(importEntries([{ row: entry.row, token: entry.token, payload: input.payload, revision: input.revision }]), actor.id, entry.update === true);
      if (result.status === 'failed' || result.status === 'skipped') throw new HttpError(409, result.message);
      return NextResponse.json({ success: true, result }, { headers: privateHeaders });
    }
    const data = await validateDraft(input);
    if (!Number.isInteger(input.revision) || Number(input.revision) < 0) throw new HttpError(400, 'Reload this draft before saving.');
    if (data.kind === 'fabric') {
      await withFabricImageTransaction(session => writeFabricDrafts([{ payload: data.payload as FabricRecord, revision: Number(input.revision) }], actor.id, session));
      return NextResponse.json({ success: true }, { headers: privateHeaders });
    }
    const collection = await draftCollection();
    const key = `${data.kind}:${data.id}`;
    const fields = { ...data, updatedAt: new Date(), updatedBy: actor.id, revision: Number(input.revision) + 1 };
    async function writeDraft() {
      if (input.revision === 0) {
        try { await collection.insertOne({ _id: key, ...fields }); }
        catch (error) { if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'This draft has changed. Reload before saving.'); throw error; }
      } else {
        const result = await collection.updateOne({ _id: key, revision: Number(input.revision) }, { $set: fields });
        if (!result.matchedCount) throw new HttpError(409, 'This draft has changed. Reload before saving.');
      }
    }
    await writeDraft();
    return NextResponse.json({ success: true }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
export async function DELETE(request: NextRequest) {
  try {
    const actor = await requireMemberAdmin();
    const input = await memberJson(request, 2048), kind = draftKind(input.kind);
    if (typeof input.id !== 'string' || !Number.isInteger(input.revision)) throw new HttpError(400, 'Reload this draft before deleting.');
    const id = input.id, collection = await draftCollection();
    async function deleteDraft(session?: ClientSession) {
      const result = await collection.deleteOne({ _id: `${kind}:${id}`, revision: Number(input.revision) }, { session });
      if (!result.deletedCount) throw new HttpError(409, 'This draft has changed. Reload before deleting.');
      if (kind === 'fabric' && session) await reconcileFabricImages(id, [], actor.id, session);
    }
    if (kind === 'fabric') await withFabricImageTransaction(deleteDraft);
    else await deleteDraft();
    return NextResponse.json({ success: true }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
