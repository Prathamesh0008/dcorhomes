import { NextRequest,NextResponse } from 'next/server';
import { memorySwatchSearch, searchSwatches } from '@/lib/server/swatch-search';
import { categories, fabricRecords } from '@/lib/server/fabric-records';
import { findPublishedFabric, liveFabricCategory, publishedFabrics } from '@/lib/server/published-fabrics';
import { parseSwatchQuery } from '@/lib/curtains/swatch-query';
import { failure } from '@/lib/server/http';
import { readFabricDisplayIds } from '@/lib/server/fabric-display-id';
import { mongoConfigured } from '@/lib/server/mongodb';
import { categoryId } from '@/lib/curtains/categories';
import { categoryFabrics } from '@/lib/seo-catalogue';
const headers = { 'Cache-Control': 'no-store' };
export async function GET(request: NextRequest) {
  try {
    const raw: Record<string, string[]> = Object.create(null);
    request.nextUrl.searchParams.forEach((value, key) => (raw[key] ||= []).push(value));
    const query = parseSwatchQuery(raw);
    if (request.nextUrl.searchParams.get('live') !== '1') return NextResponse.json(await searchSwatches(query), { headers });
    const imageRecord = request.nextUrl.searchParams.get('imageRecord');
    if (imageRecord !== null) {
      const fabric = await findPublishedFabric(imageRecord);
      return NextResponse.json(fabric && typeof fabric.productImageFirst === 'boolean'
        ? { id: fabric.id, images: fabric.images, colors: fabric.colors, productImageFirst: fabric.productImageFirst } : null, { headers });
    }

    const [repository, live, baseCategories] = await Promise.all([fabricRecords(), publishedFabrics(), categories()]);
    const records = new Map(repository.map(record => [record.id, record]));
    const available = new Map(baseCategories.map(category => [category.id, category]));
    const liveIds = new Set(live.map(record => record.id));
    for (const record of live) {
      if (record.active === false) { records.delete(record.id); continue; }
      records.set(record.id, record);
      const category = liveFabricCategory(record);
      if (!available.has(category.id)) available.set(category.id, category);
    }
    const listing = request.nextUrl.searchParams.get('categoryListing');
    if (listing !== null) {
      const documentedIds = new Set(categoryFabrics(repository, listing).map(record => record.id));
      const items = [...records.values()].filter(record => categoryId(record) === listing &&
        (documentedIds.has(record.id) || liveIds.has(record.id)));
      return NextResponse.json(items.map(({ id, slug, name, description }) => ({
        id, slug, name, description, live: liveIds.has(id),
      })), { headers });
    }
    const displayIds = mongoConfigured() ? await readFabricDisplayIds([...records.keys()]).catch(() => undefined) : undefined;
    const result = memorySwatchSearch([...records.values()], query, displayIds);
    result.items = result.items.map(item => liveIds.has(item.fabric.id) ? { ...item, live: true } : item);
    return NextResponse.json({ result, categories: [...available.values()] }, { headers });
  } catch (error) {
    return failure(error);
  }
}
