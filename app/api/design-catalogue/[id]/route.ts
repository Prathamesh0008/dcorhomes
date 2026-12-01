import { NextRequest, NextResponse } from 'next/server';
import { catalogueFailure, catalogueOwner, catalogueRecord, changeCatalogueDesign } from '@/lib/server/design-catalogue';
import { privateHeaders } from '@/lib/server/http';
import { memberJson } from '@/lib/server/members';

export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const result = await catalogueRecord(await catalogueOwner(), (await params).id);
    return NextResponse.json(result, { headers: privateHeaders });
  } catch (error) { return catalogueFailure(error); }
}

async function mutate(request: NextRequest, { params }: Context) {
  try {
    const owner = await catalogueOwner();
    const result = await changeCatalogueDesign(owner, (await params).id, await memberJson(request, 8192), request.method === 'DELETE');
    return NextResponse.json(result, { headers: privateHeaders });
  } catch (error) { return catalogueFailure(error); }
}

export const PATCH = mutate;
export const DELETE = mutate;
