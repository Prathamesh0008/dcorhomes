import { NextRequest, NextResponse } from 'next/server';
import { memberJson } from '@/lib/server/members';
import { requestMemberPasswordReset } from '@/lib/server/member-password-reset';
import { failure, HttpError, privateHeaders } from '@/lib/server/security';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const input = await memberJson(request, 2048);
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'Enter a valid email address.');
    }
    const source = process.env.TRUST_PROXY === 'true'
      ? (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim()
      : 'shared';
    await requestMemberPasswordReset(email, source);
    return NextResponse.json({ success: true, message: 'If this address belongs to an active account, a password reset request has been sent to an administrator for approval.' }, { headers: privateHeaders });
  } catch (error) {
    return failure(error);
  }
}
