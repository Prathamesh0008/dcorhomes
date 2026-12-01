import { NextRequest, NextResponse } from 'next/server';
import { addCatalogueDesign, catalogueFailure, catalogueOwner, listCatalogue } from '@/lib/server/design-catalogue';
import { privateHeaders } from '@/lib/server/http';
import { memberJson } from '@/lib/server/members';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const items = await listCatalogue(await catalogueOwner());
    return NextResponse.json(items, { headers: privateHeaders });
  } catch (error) { return catalogueFailure(error); }
}

export async function POST(request: NextRequest) {
  try {
    const owner = await catalogueOwner();
    const result = await addCatalogueDesign(owner, await memberJson(request, 3_500_000));
    return NextResponse.json(result, { status: result.existing ? 200 : 201, headers: privateHeaders });
  } catch (error) { return catalogueFailure(error); }
}
