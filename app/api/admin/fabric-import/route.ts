import { NextRequest, NextResponse } from 'next/server';
import { importEntries, previewFabricImport, saveFabricImport } from '@/lib/server/fabric-import';
import { fabricErrorWorkbook, fabricImportLimits, fabricWorkbookTemplate, parseFabricWorkbook } from '@/lib/server/fabric-import-workbook';
import { fabricBatchSize, fabricRecordBytes } from '@/lib/fabric-import';
import { failure, HttpError, mutation, privateHeaders } from '@/lib/server/http';
import { memberJson, requireMemberAdmin } from '@/lib/server/members';
import { adminFabricCategories, createFabricCategory } from '@/lib/server/fabric-category-drafts';
import { fabricCsvTemplate } from '@/lib/fabric-csv';
import { draftImageName } from '@/lib/fabric-images';
import { attachableFabricImages } from '@/lib/server/fabric-draft-images';

export const runtime = 'nodejs';

function workbook(bytes: unknown, filename: string) {
  return new NextResponse(new Uint8Array(bytes as ArrayLike<number>), { headers: {
    ...privateHeaders,
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': 'attachment; filename="' + filename + '"',
  } });
}

export async function GET(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const action = request.nextUrl.searchParams.get('action');
    if (action === 'template') return workbook(await fabricWorkbookTemplate(), 'dcorhome-fabric-import.xlsx');
    if (action === 'categories') return NextResponse.json(await adminFabricCategories(), { headers: privateHeaders });
    if (action === 'csv-template') return new NextResponse(fabricCsvTemplate(), { headers: {
      ...privateHeaders, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="dcorhome-fabric-import.csv"',
    } });
    return NextResponse.json(fabricImportLimits(), { headers: privateHeaders });
  } catch (error) { return failure(error); }
}

async function readWorkbook(request: NextRequest, max: number) {
  const site = process.env.SITE_URL;
  if (!site) throw new HttpError(403, 'Same-origin upload required.');
  mutation(request, max, new URL(site).origin);
  const extension = request.nextUrl.searchParams.get('extension');
  if (extension !== 'xlsx' && extension !== 'csv') throw new HttpError(400, 'Choose an .xlsx or .csv file.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'Choose a spreadsheet to upload.');
  const pieces: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, 'The spreadsheet exceeds the configured upload size.');
    }
    pieces.push(chunk.value);
  }
  if (!size) throw new HttpError(400, 'The spreadsheet is empty.');
  return parseFabricWorkbook(Buffer.concat(pieces), extension);
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireMemberAdmin();
    const action = request.nextUrl.searchParams.get('action');
    if (action === 'create-category') {
      const category = await createFabricCategory(await memberJson(request, 2048), actor.id);
      return NextResponse.json(category, { status: 201, headers: privateHeaders });
    }
    if (action === 'parse') {
      const sheet = await readWorkbook(request, fabricImportLimits().maxBytes);
      if (sheet.images?.length) {
        const saved = await attachableFabricImages(sheet.images.map(image => draftImageName(image.path)!), actor.id);
        sheet.images = sheet.images.filter(image => saved.get(draftImageName(image.path)!) !== image.id);
      }
      return NextResponse.json(sheet, { headers: privateHeaders });
    }
    if (action === 'report') {
      const { rows } = await memberJson(request, 4_000_000);
      if (!Array.isArray(rows) || !rows.length || rows.length > fabricImportLimits().rows || rows.some(row => !row ||
        !Number.isSafeInteger(row.row) || ['id', 'name', 'message', 'payload'].some(key => typeof row[key] !== 'string') ||
        row.id.length > 100 || row.name.length > 160 || row.message.length > 4000 || row.payload.length > fabricRecordBytes)) {
        throw new HttpError(400, 'Invalid error report rows.');
      }
      return workbook(await fabricErrorWorkbook(rows), 'dcorhome-fabric-import-errors.xlsx');
    }
    const input = await memberJson(request, fabricBatchSize * (fabricRecordBytes + 256) + 40000);
    const entries = importEntries(input.entries);
    if (action === 'validate') {
      return NextResponse.json(await previewFabricImport(entries, actor.id, input.pending), { headers: privateHeaders });
    }
    if (action === 'save') {
      if (input.update !== false && input.update !== true) throw new HttpError(400, 'Choose how to handle duplicates.');
      return NextResponse.json(await saveFabricImport(entries, actor.id, input.update), { headers: privateHeaders });
    }
    throw new HttpError(400, 'Choose an import action.');
  } catch (error) { return failure(error); }
}
