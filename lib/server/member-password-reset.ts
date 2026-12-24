// lib\server\member-password-reset.ts
import 'server-only';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { APIError } from 'better-auth/api';
import { customerAuth } from './customer-auth';
import { loginLimit, claimPasswordResetApproval, finishPasswordResetApproval } from './members';
import { mongoDatabase } from './mongodb';
import { authConfiguration, emailLinkOrigin } from './auth-configuration';
import { HttpError } from './security';
import { passwordProblem } from './member-policy';

const resetWindow = 30 * 60 * 1000;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function requestMemberPasswordReset(email: string, source: string) {
  try {
    await loginLimit(email, source);
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) throw new HttpError(429, 'Too many password reset requests. Please try again later.');
    throw error;
  }
  const now = new Date(), cutoff = new Date(now.getTime() - resetWindow);
  const db = await mongoDatabase();
  const updated = await db.collection('users').updateOne({
    email, role: 'admin', status: 'active',
    $or: [
      { passwordResetRequest: { $exists: false } },
      { 'passwordResetRequest.status': { $in: ['email_failed', 'completed'] } },
      { 'passwordResetRequest.status': 'approved', 'passwordResetRequest.approvedAt': { $lte: cutoff } },
      { 'passwordResetRequest.status': 'approved', 'passwordResetRequest.approvedAt': { $exists: false } },
    ],
  }, { $set: { passwordResetRequest: { status: 'pending', requestedAt: now } } });
  if (updated.modifiedCount) {
    const user = await db.collection('users').findOne({ email, role: 'admin', status: 'active' }, { projection: { _id: 1 } });
    if (user) await db.collection('member_audit').insertOne({
      action: 'request-password-reset', actor: 'password-reset-request', target: String(user._id), at: now,
    });
  }
}

export async function approveMemberPasswordReset(actor: { id: string; version: number }, id: string, retry: boolean) {
  const claim = await claimPasswordResetApproval(actor, id, retry);
  if (claim.alreadySent) return { emailStatus: 'already-sent' as const };
  let result: Awaited<ReturnType<Awaited<ReturnType<typeof customerAuth>>['api']['requestPasswordReset']>>;
  try {
    const { issues } = authConfiguration();
    if (issues.length) throw new Error('Authentication configuration is incomplete.');
    const origin = emailLinkOrigin();
    result = await (await customerAuth()).api.requestPasswordReset({
      body: { email: claim.email, redirectTo: `${origin}/reset-password` },
    });
  } catch {
    await finishPasswordResetApproval(id, claim.attemptId, false);
    console.error(JSON.stringify({ event: 'admin_password_reset_request_failure', category: 'better_auth_request_failed' }));
    throw new HttpError(503, 'Better Auth could not issue the reset email. Retry from the Admin Panel.');
  }
  if (!result.status) {
    await finishPasswordResetApproval(id, claim.attemptId, false);
    throw new HttpError(503, 'Better Auth did not issue the reset email. Retry from the Admin Panel.');
  }
  const db = await mongoDatabase();
  const delivery = await db.collection('users').findOne({
    _id: new ObjectId(id), 'passwordResetRequest.status': 'sending', 'passwordResetRequest.attemptId': claim.attemptId,
  }, { projection: { 'passwordResetRequest.emailDeliveryStatus': 1, 'passwordResetRequest.emailFailureMessage': 1,
    'passwordResetRequest.emailFailureCategory': 1, 'passwordResetRequest.emailFailureStatus': 1,
    'passwordResetRequest.resendMessageId': 1, 'passwordResetRequest.resendStatus': 1 } });
  if (delivery?.passwordResetRequest?.emailDeliveryStatus !== 'sent' ||
      typeof delivery.passwordResetRequest.resendMessageId !== 'string') {
    await finishPasswordResetApproval(id, claim.attemptId, false);
    const message = typeof delivery?.passwordResetRequest?.emailFailureMessage === 'string'
      ? delivery.passwordResetRequest.emailFailureMessage
      : 'Resend did not confirm accepting the approval email. Retry from the Admin Panel.';
    throw new HttpError(503, message);
  }
  await finishPasswordResetApproval(id, claim.attemptId, true);
  return {
    emailStatus: 'sent' as const,
    provider: 'resend' as const,
    providerStatus: delivery.passwordResetRequest.resendStatus,
    messageId: delivery.passwordResetRequest.resendMessageId,
  };
}

export async function completeMemberPasswordReset(token: unknown, newPassword: unknown) {
  if (typeof token !== 'string' || !token || token.length > 200) throw new HttpError(400, 'This reset link is invalid or expired.');
  if (typeof newPassword !== 'string') throw new HttpError(400, 'Enter a new password.');
  const db = await mongoDatabase();
  const verification = await db.collection('verification').findOne({
    identifier: `reset-password:${token}`, expiresAt: { $gt: new Date() },
  });
  if (!verification || typeof verification.value !== 'string' || !ObjectId.isValid(verification.value)) {
    throw new HttpError(400, 'This reset link is invalid or expired.');
  }
  const userId = new ObjectId(verification.value);
  const user = await db.collection('users').findOne({
    _id: userId, status: 'active',
    $or: [
      { role: 'admin', 'passwordResetRequest.status': 'approved', 'passwordResetRequest.tokenHash': tokenHash(token) },
      { role: { $in: ['admin', 'user'] }, 'invitation.status': 'sent', 'invitation.tokenHash': tokenHash(token) },
    ],
  });
  if (!user) throw new HttpError(400, 'This reset or setup link is invalid or expired.');
  const problem = passwordProblem(newPassword, { userId: user.userId, name: user.name, email: user.email });
  if (problem) throw new HttpError(400, problem);

  try {
    await (await customerAuth()).api.resetPassword({ body: { token, newPassword } });
  } catch (error) {
    if (error instanceof APIError) throw new HttpError(400, 'This reset link is invalid or expired.');
    throw error;
  }
  const completed = await db.collection('users').findOne({ _id: userId }, { projection: {
    'passwordResetRequest.confirmationEmailStatus': 1, 'invitation.status': 1,
  } });
  return {
    confirmationEmailSent: completed?.passwordResetRequest?.confirmationEmailStatus === 'sent',
    invitationCompleted: user.invitation?.status === 'sent',
    role: user.role === 'user' ? 'user' : 'admin',
    userId: String(user.userId),
  };
}
