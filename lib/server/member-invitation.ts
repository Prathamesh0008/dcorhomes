import 'server-only';
import { ObjectId } from 'mongodb';
import { customerAuth } from './customer-auth';
import { authConfiguration, emailLinkOrigin } from './auth-configuration';
import { finishMemberInvitation, claimMemberInvitation } from './members';
import { mongoDatabase } from './mongodb';

export async function sendMemberInvitation(actor: { id: string; version: number }, id: string, retry: boolean) {
  const claim = await claimMemberInvitation(actor, id, retry);
  if (claim.alreadySent) return { emailStatus: 'already-sent' as const };

  try {
    const { issues } = authConfiguration();
    if (issues.length) throw new Error('Authentication configuration is incomplete.');
    const origin = emailLinkOrigin();
    const result = await (await customerAuth()).api.requestPasswordReset({
      body: { email: claim.email, redirectTo: `${origin}/reset-password` },
    });
    if (!result.status) throw new Error('Better Auth did not issue the setup link.');
  } catch {
    await finishMemberInvitation(id, claim.attemptId, false, 'setup_link_request_failed');
    console.error(JSON.stringify({ event: 'admin_user_invitation_failure', category: 'setup_link_request_failed' }));
    return { emailStatus: 'failed' as const };
  }

  const delivery = await (await mongoDatabase()).collection('users').findOne({
    _id: new ObjectId(id), 'invitation.status': 'sending', 'invitation.attemptId': claim.attemptId,
  }, { projection: { 'invitation.emailDeliveryStatus': 1, 'invitation.resendMessageId': 1, 'invitation.resendStatus': 1 } });
  if (delivery?.invitation?.emailDeliveryStatus !== 'sent' ||
      typeof delivery.invitation.resendMessageId !== 'string') {
    await finishMemberInvitation(id, claim.attemptId, false);
    console.error(JSON.stringify({ event: 'admin_user_invitation_failure', category: 'email_not_accepted' }));
    return { emailStatus: 'failed' as const };
  }

  await finishMemberInvitation(id, claim.attemptId, true);
  return {
    emailStatus: 'sent' as const,
    provider: 'resend' as const,
    providerStatus: delivery.invitation.resendStatus,
    messageId: delivery.invitation.resendMessageId,
  };
}
