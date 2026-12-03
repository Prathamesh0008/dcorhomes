import { NextRequest, NextResponse } from 'next/server';
import { requireMemberAdmin, memberJson } from '@/lib/server/members';
import { exportableFabrics, prepareFabricSpreadsheet, prepareFabricExport } from '@/lib/server/fabric-export';
import { adminFabricCategories } from '@/lib/server/fabric-category-drafts';
import { failure, privateHeaders } from '@/lib/server/http';
import { draftImageName, fabricImagePaths } from '@/lib/fabric-images';
import { fabricCover } from '@/lib/admin-fabric-form';
export const runtime = 'nodejs';
async function spreadsheet(merged: Awaited<ReturnType<typeof exportableFabrics>>, ids: unknown, format: 'csv' | 'xlsx') {
  const data = await prepareFabricSpreadsheet(merged, ids, await adminFabricCategories(), format);
  const body = typeof data === 'string' ? data : new Uint8Array(data);
  return new NextResponse(body, { headers: { ...privateHeaders,
    'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="dcorhome-fabrics.${format}"` } });
}
export async function GET(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const merged = await exportableFabrics();
    const format = request.nextUrl.searchParams.get('format');
    if (format === 'csv' || format === 'xlsx') return spreadsheet(merged, [...merged.keys()], format);
    const fabrics = [...merged.entries()].map(([id, entry]) => {
      const record = entry.record as { name?: unknown; category?: unknown; images?: unknown; colors?: unknown } | null;
      const imageFiles = record ? fabricImagePaths(record).filter(path => draftImageName(path)) : [];
      return { id, name: typeof record?.name === 'string' ? record.name : id, category: typeof record?.category === 'string' ? record.category : '', image: record && fabricCover(record) || '', status: entry.status, imageFiles };
    });
    return NextResponse.json({ fabrics }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const input = await memberJson(request, 262144);
    const merged = await exportableFabrics();
    if (input.format === 'csv' || input.format === 'xlsx') return spreadsheet(merged, input.ids, input.format);
    const categories = await adminFabricCategories();
    const result = await prepareFabricExport(merged, input.ids, categories);
    return new NextResponse(JSON.stringify(result.data, null, 2), { headers: { ...privateHeaders, 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${result.complete ? 'fabrics.json' : 'fabric-selection-partial.json'}"` } });
  } catch (error) { return failure(error); }
}
