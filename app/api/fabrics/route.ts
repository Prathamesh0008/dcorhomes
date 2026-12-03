import { NextRequest,NextResponse } from 'next/server';
import { memorySwatchSearch, searchSwatches } from '@/lib/server/swatch-search';
import { categories, fabricRecords } from '@/lib/server/fabric-records';
import { liveFabricCategory, publishedFabrics } from '@/lib/server/published-fabrics';
import { parseSwatchQuery } from '@/lib/curtains/swatch-query';
import { failure } from '@/lib/server/http';
import { readFabricDisplayIds } from '@/lib/server/fabric-display-id';
import { mongoConfigured } from '@/lib/server/mongodb';
const headers = { 'Cache-Control': 'no-store' };
export async function GET(request: NextRequest) {
  try {
    const raw: Record<string, string[]> = Object.create(null);
    request.nextUrl.searchParams.forEach((value, key) => (raw[key] ||= []).push(value));
    const query = parseSwatchQuery(raw);
    if (request.nextUrl.searchParams.get('live') !== '1') return NextResponse.json(await searchSwatches(query), { headers });

    const [repository, live, baseCategories] = await Promise.all([fabricRecords(), publishedFabrics(), categories()]);
    const records = new Map(repository.map(record => [record.id, record]));
    const available = new Map(baseCategories.map(category => [category.id, category]));
    for (const record of live) {
      if (record.active === false) { records.delete(record.id); continue; }
      records.set(record.id, record);
      const category = liveFabricCategory(record);
      if (!available.has(category.id)) available.set(category.id, category);
    }
    const displayIds = mongoConfigured() ? await readFabricDisplayIds([...records.keys()]).catch(() => undefined) : undefined;
    const result = memorySwatchSearch([...records.values()], query, displayIds);
    const liveIds = new Set(live.map(record => record.id));
    result.items = result.items.map(item => liveIds.has(item.fabric.id) ? { ...item, live: true } : item);
    return NextResponse.json({ result, categories: [...available.values()] }, { headers });
  } catch (error) {
    return failure(error);
  }
}
