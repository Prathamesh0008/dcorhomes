import 'server-only';
import { betterAuth } from 'better-auth/minimal';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { username } from 'better-auth/plugins';
import { APIError } from 'better-auth/api';
import { ObjectId } from 'mongodb';
import { createHash } from 'node:crypto';
import { mongoDatabase } from './mongodb';
import { authConfiguration, authConfigurationIssues, emailLinkOrigin } from './auth-configuration';
import { activeSession, normalizeUserId, validUserId } from './member-policy';
import { EmailDeliveryError, sendMemberInvitationEmail, sendPasswordResetConfirmation, sendPasswordResetEmail } from '../send-email';
import { AsyncLocalStorage } from 'node:async_hooks';
type MemberRole = 'admin' | 'user';
const credentialAttempt = new AsyncLocalStorage<{ id: string; version: number; role: MemberRole } | null>();
export async function runMemberLogin<T>(userId: string, action: () => Promise<T>) {
  const user = await (await mongoDatabase()).collection('users').findOne({
    normalizedUserId: normalizeUserId(userId), role: { $in: ['admin', 'user'] }, status: 'active',
  });
  const role = user?.role === 'admin' || user?.role === 'user' ? user.role : null;
  const result = await credentialAttempt.run(user && role
    ? { id: String(user._id), version: user.sessionVersion, role }
    : null, action);
  return { result, role };
}

export function customerAuthReady() {
  return authConfigurationIssues().length === 0;
}
let instance: ReturnType<typeof createCustomerAuth> | undefined;
export async function customerAuth() {
  const { origin, issues } = authConfiguration();
  if (!origin || issues.length) throw Error('Member authentication is awaiting configuration.');
  return instance ||= createCustomerAuth(origin).catch(error => { instance = undefined; throw error; });
}
async function createCustomerAuth(origin: string) {
  const db = await mongoDatabase();
  return betterAuth({
    appName: 'Dcorhome', baseURL: origin, secret: process.env.BETTER_AUTH_SECRET,
  database: mongodbAdapter(db),
logger: {
  disabled: false,
  level: 'error',
},
    emailAndPassword: {
      enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128, autoSignIn: false,
      resetPasswordTokenExpiresIn: 30 * 60,

   sendResetPassword: async ({ user, token }) => {
  console.info(JSON.stringify({
    event: 'password_reset_callback_started',
    provider: 'resend',
  }));

        if (!ObjectId.isValid(user.id)) throw new Error('Reset approval is unavailable.');
        const userId = new ObjectId(user.id), tokenHash = createHash('sha256').update(token).digest('hex');
     const invitation = await db.collection('users').findOne({
       _id: userId, role: { $in: ['admin', 'user'] }, status: 'active', 'invitation.status': 'sending',
     }, { projection: { name: 1, userId: 1, email: 1, 'invitation.attemptId': 1 } });
     if (invitation) {
       const attemptId = invitation.invitation?.attemptId;
       if (typeof attemptId !== 'string') throw new Error('Invitation is unavailable.');
       const marked = await db.collection('users').updateOne({
         _id: userId, 'invitation.status': 'sending', 'invitation.attemptId': attemptId,
       }, { $set: { 'invitation.tokenHash': tokenHash } });
       if (!marked.matchedCount) throw new Error('Invitation is unavailable.');
       const origin = emailLinkOrigin();
       let delivery: { id: string; status: number };
       try {
         delivery = await sendMemberInvitationEmail(
           String(invitation.email),
           String(invitation.name || invitation.userId),
           String(invitation.userId),
           `${origin}/reset-password?token=${encodeURIComponent(token)}`,
           `${origin}${invitation.role === 'admin' ? '/admin/login' : '/login'}`,
           `dcorhome-user-invitation-${attemptId}`
         );
       } catch (error) {
         const failure = error instanceof EmailDeliveryError
           ? { category: error.category, status: error.httpStatus, providerError: error.providerError, message: error.message }
           : { category: 'email_callback_failure', status: null, providerError: 'unknown', message: 'Invitation email could not be sent.' };
         await db.collection('users').updateOne({
           _id: userId, 'invitation.status': 'sending', 'invitation.attemptId': attemptId,
           'invitation.tokenHash': tokenHash,
         }, { $set: { 'invitation.emailDeliveryStatus': 'failed',
           'invitation.emailFailureCategory': failure.category,
           'invitation.emailFailureStatus': failure.status,
           'invitation.emailFailureProviderError': failure.providerError,
           'invitation.emailFailureMessage': failure.message } });
         console.error(JSON.stringify({
           event: 'admin_user_invitation_email_failure',
           category: failure.category,
           status: failure.status,
           providerError: failure.providerError,
         }));
         return;
       }
       const recorded = await db.collection('users').updateOne({
         _id: userId, 'invitation.status': 'sending', 'invitation.attemptId': attemptId,
         'invitation.tokenHash': tokenHash,
       }, { $set: { 'invitation.emailDeliveryStatus': 'sent',
         'invitation.resendMessageId': delivery.id, 'invitation.resendStatus': delivery.status } });
       if (!recorded.matchedCount) throw new Error('Invitation acceptance could not be recorded.');
       console.info(JSON.stringify({
         event: 'admin_user_invitation_email_accepted',
         provider: 'resend',
         status: delivery.status,
         messageId: delivery.id,
       }));
       return;
     }
        const marked = await db.collection('users').updateOne({
          _id: userId, role: 'admin', status: 'active', 'passwordResetRequest.status': 'sending',
        }, { $set: { 'passwordResetRequest.tokenHash': tokenHash } });
        if (!marked.matchedCount) throw new Error('Reset approval is unavailable.');
        const request = await db.collection('users').findOne({ _id: userId }, { projection: { 'passwordResetRequest.attemptId': 1 } });
        const attemptId = request?.passwordResetRequest?.attemptId;
        if (typeof attemptId !== 'string') throw new Error('Reset approval is unavailable.');
        const origin = emailLinkOrigin();
        let delivery: { id: string; status: number };
        try {
          delivery = await sendPasswordResetEmail(user.email, user.name, `${origin}/reset-password?token=${encodeURIComponent(token)}`,
            `dcorhome-password-reset-${attemptId}`);
        } catch (error) {
          const failure = error instanceof EmailDeliveryError
            ? { category: error.category, status: error.httpStatus, providerError: error.providerError, message: error.message }
            : { category: 'email_callback_failure', status: null, providerError: 'unknown', message: 'Email sending failed before Resend acceptance.' };
          await db.collection('users').updateOne({
            _id: userId, 'passwordResetRequest.status': 'sending', 'passwordResetRequest.attemptId': attemptId,
            'passwordResetRequest.tokenHash': tokenHash,
          }, { $set: { 'passwordResetRequest.emailDeliveryStatus': 'failed',
            'passwordResetRequest.emailFailureCategory': failure.category,
            'passwordResetRequest.emailFailureStatus': failure.status,
            'passwordResetRequest.emailFailureProviderError': failure.providerError,
            'passwordResetRequest.emailFailureMessage': failure.message } });
          console.error(JSON.stringify({ event: 'admin_password_reset_email_failure', provider: 'resend', ...failure }));
          return;
        }
        const recorded = await db.collection('users').updateOne({
          _id: userId, 'passwordResetRequest.status': 'sending', 'passwordResetRequest.attemptId': attemptId,
          'passwordResetRequest.tokenHash': tokenHash,
        }, { $set: { 'passwordResetRequest.emailDeliveryStatus': 'sent',
          'passwordResetRequest.resendMessageId': delivery.id, 'passwordResetRequest.resendStatus': delivery.status } });
        if (!recorded.matchedCount) throw new Error('Resend accepted the email, but its result could not be recorded.');
        console.info(JSON.stringify({ event: 'admin_password_reset_email_accepted', provider: 'resend',
          status: delivery.status, messageId: delivery.id }));
      },
      onPasswordReset: async ({ user }) => {
        if (!ObjectId.isValid(user.id)) throw new Error('Password reset could not be finalized.');
        const userId = new ObjectId(user.id), now = new Date();
        const existing = await db.collection('users').findOne({
          _id: userId, role: { $in: ['admin', 'user'] }, status: 'active',
        }, { projection: { 'invitation.status': 1 } });
        const completingInvitation = existing?.invitation?.status === 'sent';
        const updated = await db.collection('users').updateOne({
          _id: userId, role: { $in: ['admin', 'user'] }, status: 'active',
          $or: [
            { role: 'admin', 'passwordResetRequest.status': 'approved' },
            { 'invitation.status': 'sent' },
          ],
        }, {
          $set: {
            mustChangePassword: false,
            updatedAt: now,
            ...(completingInvitation ? {
              'invitation.status': 'completed',
              'invitation.completedAt': now,
            } : {}),
            ...(!completingInvitation ? {
              passwordResetRequest: { status: 'completed', completedAt: now, confirmationEmailStatus: 'pending' },
            } : {}),
          },
          ...(completingInvitation ? { $unset: { 'invitation.tokenHash': '' } } : {}),
          $inc: { sessionVersion: 1 },
        });
        if (!updated.matchedCount) throw new Error('Password reset could not be finalized.');
        await db.collection('sessions').deleteMany({ userId });
        await db.collection('member_audit').insertOne({
          action: completingInvitation ? 'complete-user-invitation' : 'approved-password-reset',
          actor: completingInvitation ? 'member-invitation' : 'password-reset-request',
          target: userId.toHexString(), at: now,
        });
        if (completingInvitation) {
          return;
        }
        let confirmationEmailStatus = 'sent';
        try {
          const origin = emailLinkOrigin();
          const confirmation = await sendPasswordResetConfirmation(
            user.email,
            user.name,
            `${origin}/admin/login`
          );

          console.info(JSON.stringify({
            event: 'password_reset_confirmation_accepted',
            provider: 'resend',
            status: confirmation.status,
            messageId: confirmation.id,
          }));
        } catch {
          confirmationEmailStatus = 'failed';
          console.error(JSON.stringify({ event: 'password_reset_confirmation_email_failure' }));
        }
        await db.collection('users').updateOne({
          _id: userId, 'passwordResetRequest.status': 'completed', 'passwordResetRequest.completedAt': now,
        }, { $set: { 'passwordResetRequest.confirmationEmailStatus': confirmationEmailStatus } });
      },
    },
    plugins: [username({ usernameNormalization: normalizeUserId, usernameValidator: validUserId, immutableUsername: true,
      schema: { user: { fields: { username: 'normalizedUserId', displayUsername: 'userId' } } } })],
    user: { modelName: 'users', additionalFields: {
      role: { type: 'string', defaultValue: 'user', input: false },
      status: { type: 'string', defaultValue: 'disabled', input: false },
      mustChangePassword: { type: 'boolean', defaultValue: true, input: false },
      sessionVersion: { type: 'number', defaultValue: 0, input: false },
    } },
    account: { modelName: 'accounts' },
    session: { modelName: 'sessions', expiresIn: 60 * 60 * 24, updateAge: 60 * 60,
      cookieCache: { enabled: false }, additionalFields: { sessionVersion: { type: 'number', input: false } } },
    verification: { modelName: 'verification' },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 30,
      // The explicit member limiter enforces 8/User ID and 30/source per 15 minutes.
      // Keep the library's additional source ceiling above those limits.
      customRules: { '/sign-in/username': { window: 900, max: 60 } } },
    advanced: {
      database: { joins: true },
      useSecureCookies: process.env.NODE_ENV === 'production',
      ipAddress: { ipAddressHeaders: process.env.TRUST_PROXY === 'true' ? ['x-forwarded-for'] : [] },
    },
    databaseHooks: { session: { create: {
      before: async session => {
        const attempt = credentialAttempt.getStore();
        if (!attempt || attempt.id !== session.userId) throw new APIError('UNAUTHORIZED', { message: 'Unable to sign in.' });
        const user = await db.collection('users').findOne({ _id: new ObjectId(session.userId), role: attempt.role, status: 'active', sessionVersion: attempt.version });
        if (!user) throw new APIError('UNAUTHORIZED', { message: 'Unable to sign in. Check your User ID and password.' });
        return { data: { ...session, sessionVersion: attempt.version } };
      },
      after: async session => { await db.collection('users').updateOne({ _id: new ObjectId(session.userId) }, { $set: { lastLoginAt: new Date() } }); },
    } } },
  });
}
export function hasCustomerSessionCookie(requestHeaders: Headers) {
  return /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(requestHeaders.get('cookie') || '');
}
export async function validatedCustomerSession(requestHeaders: Headers, allowPasswordChange = false) {
  if (!hasCustomerSessionCookie(requestHeaders)) return null;
  if (!customerAuthReady()) throw Error('Member authentication is awaiting configuration.');
  const result = await (await customerAuth()).api.getSession({ headers: requestHeaders });
  if (!result || !ObjectId.isValid(result.user.id)) return null;
  // Cookie caching is disabled. The adapter reads the current account with
  // the signed session, including status and version, on every authorized request.
  const current = result.user;
  const role: MemberRole | null = current.role === 'admin' || current.role === 'user' ? current.role : null;
  if (!activeSession(current, result.session.sessionVersion) || !role) return null;
  if (current.mustChangePassword && !allowPasswordChange) return null;
  return { ...result, user: { ...current, name: String(current.name),
    userId: String(current.displayUsername), email: String(current.email || ''), role,
    mustChangePassword: Boolean(current.mustChangePassword), sessionVersion: Number(current.sessionVersion) } };
}
