import { NextRequest, NextResponse } from 'next/server';
import { catalogueBytes, catalogueFailure, catalogueOwner } from '@/lib/server/design-catalogue';
import { privateHeaders } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const bytes = await catalogueBytes(await catalogueOwner(), (await params).id, request.nextUrl.searchParams.get('thumbnail') === '1');
    return new NextResponse(bytes, { headers: { ...privateHeaders, 'Content-Type': 'image/jpeg' } });
  } catch (error) { return catalogueFailure(error); }
}
