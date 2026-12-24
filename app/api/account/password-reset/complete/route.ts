import { NextRequest, NextResponse } from 'next/server';
import { memberJson } from '@/lib/server/members';
import { completeMemberPasswordReset } from '@/lib/server/member-password-reset';
import { failure, privateHeaders } from '@/lib/server/security';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const input = await memberJson(request, 4096);
    const result = await completeMemberPasswordReset(input.token, input.newPassword);
    return NextResponse.json({ success: true, ...result }, { headers: privateHeaders });
  } catch (error) {
    return failure(error);
  }
}
