import { NextResponse } from 'next/server';
import { requireMemberAdmin } from '@/lib/server/members';
import { fabricLibrary } from '@/lib/server/fabric-library';
import { failure, privateHeaders } from '@/lib/server/http';

export async function GET() {
  try {
    await requireMemberAdmin();
    return NextResponse.json(fabricLibrary, { headers: privateHeaders });
  } catch (error) {
    return failure(error);
  }
}
