import { NextRequest, NextResponse } from 'next/server';
import { failure, HttpError } from '@/lib/server/http';
import { studioFabric } from '@/lib/server/studio-fabrics';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const ids = [...new Set(request.nextUrl.searchParams.getAll('id'))];
    if (!ids.length || ids.length > 2 || ids.some(id => !/^[a-z0-9][a-z0-9-]{1,59}$/.test(id))) {
      throw new HttpError(400, 'Choose a published fabric.');
    }
    const records = await Promise.all(ids.map(studioFabric));
    return NextResponse.json(records.filter(Boolean), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}
