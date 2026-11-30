import 'server-only';
import { betterAuth } from 'better-auth/minimal';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { username } from 'better-auth/plugins';
import { APIError } from 'better-auth/api';
import { ObjectId } from 'mongodb';
import { mongoDatabase } from './mongodb';
import { authConfiguration, authConfigurationIssues } from './auth-configuration';
import { activeSession, normalizeUserId, validUserId } from './member-policy';
import { AsyncLocalStorage } from 'node:async_hooks';
const credentialAttempt = new AsyncLocalStorage<{ id: string; version: number } | null>();
export async function runMemberLogin<T>(userId: string, action: () => Promise<T>) {
  const user = await (await mongoDatabase()).collection('users').findOne({ normalizedUserId: normalizeUserId(userId), role: 'admin', status: 'active' });
  return credentialAttempt.run(user ? { id: String(user._id), version: user.sessionVersion } : null, action);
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
    database: mongodbAdapter(db), logger: { disabled: true },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128, autoSignIn: false },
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
        const user = await db.collection('users').findOne({ _id: new ObjectId(session.userId), role: 'admin', status: 'active', sessionVersion: attempt.version });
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
  if (!activeSession(current, result.session.sessionVersion) || current.role !== 'admin') return null;
  if (current.mustChangePassword && !allowPasswordChange) return null;
  return { ...result, user: { ...current, name: String(current.name),
    userId: String(current.displayUsername), email: String(current.email || ''), role: 'admin' as const,
    mustChangePassword: Boolean(current.mustChangePassword), sessionVersion: Number(current.sessionVersion) } };
}
