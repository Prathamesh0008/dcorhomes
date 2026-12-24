import { NextRequest, NextResponse } from 'next/server';
import { memberJson, manageMember, editMember, requireMemberAdmin, deleteMember } from '@/lib/server/members';
import { failure, HttpError, privateHeaders } from '@/lib/server/security';
import { approveMemberPasswordReset } from '@/lib/server/member-password-reset';
import { sendMemberInvitation } from '@/lib/server/member-invitation';
export const runtime = 'nodejs';
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireMemberAdmin();
    const input = await memberJson(request, 4096);
    const { id } = await context.params;
    if (input.action === 'delete-user') {
      return NextResponse.json(await deleteMember(actor, id), { headers: privateHeaders });
    }
    if (input.action === 'approve-password-reset' || input.action === 'retry-password-reset') {
      const result = await approveMemberPasswordReset(actor, id, input.action === 'retry-password-reset');
      console.info(JSON.stringify({ event: 'admin_password_reset_approval', ...result }));
      return NextResponse.json(result, { headers: privateHeaders });
    }
    if (input.action === 'retry-user-invitation') {
      const result = await sendMemberInvitation(actor, id, true);
      if (result.emailStatus === 'failed') throw new HttpError(503, 'Invitation email was not accepted. Retry from the Admin Panel.');
      return NextResponse.json(result, { headers: privateHeaders });
    }
    if (input.action === 'edit') return NextResponse.json(await editMember(actor, id, input), { headers: privateHeaders });
    return NextResponse.json(await manageMember(actor, id, input.action, input.newPassword), { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
