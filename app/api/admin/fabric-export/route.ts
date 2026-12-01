import { NextRequest, NextResponse } from 'next/server';
import { requireMemberAdmin, memberJson } from '@/lib/server/members';
import { exportableFabrics, prepareFabricCsv, prepareFabricExport } from '@/lib/server/fabric-export';
import { adminFabricCategories } from '@/lib/server/fabric-category-drafts';
import { failure, privateHeaders } from '@/lib/server/http';
import { draftImageName, fabricImagePaths } from '@/lib/fabric-images';
export const runtime = 'nodejs';
function csv(body: string) {
  return new NextResponse(body, { headers: { ...privateHeaders, 'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="dcorhome-fabrics.csv"' } });
}
export async function GET(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const merged = await exportableFabrics();
    if (request.nextUrl.searchParams.get('format') === 'csv') return csv(await prepareFabricCsv(merged, [...merged.keys()], await adminFabricCategories()));
    const fabrics = [...merged.entries()].map(([id, entry]) => {
      const record = entry.record as { name?: unknown; category?: unknown; images?: unknown; colors?: unknown } | null;
      const imageFiles = entry.status === 'draft' && record ? fabricImagePaths(record).filter(path => draftImageName(path)) : [];
      return { id, name: typeof record?.name === 'string' ? record.name : id, category: typeof record?.category === 'string' ? record.category : '', image: Array.isArray(record?.images) && typeof record.images[0] === 'string' ? record.images[0] : '', status: entry.status, imageFiles };
    });
    return NextResponse.json({ fabrics }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    await requireMemberAdmin();
    const input = await memberJson(request, 262144);
    const [merged, categories] = await Promise.all([exportableFabrics(), adminFabricCategories()]);
    if (input.format === 'csv') return csv(await prepareFabricCsv(merged, input.ids, categories));
    const result = await prepareFabricExport(merged, input.ids, categories);
    return new NextResponse(JSON.stringify(result.data, null, 2), { headers: { ...privateHeaders, 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${result.complete ? 'fabrics.json' : 'fabric-selection-partial.json'}"` } });
  } catch (error) { return failure(error); }
}
