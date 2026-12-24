import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { ObjectId, type ClientSession, type Document } from 'mongodb';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { mongoClient, mongoDatabase } from './mongodb';
import { accountSession } from './account-session';
import { activeSession, normalizeUserId, passwordProblem, validUserId } from './member-policy';
import { HttpError } from './security';
import { jsonInput } from './security';
import type { NextRequest } from 'next/server';
import { generatePassword, type PasswordContext } from '../password-policy';
const passwordContext = (user: Document): PasswordContext => ({ userId: user.userId, name: user.name, email: user.email });

export async function memberJson(request: NextRequest, maxBytes: number) {
  if (!process.env.SITE_URL || request.headers.get('origin') !== new URL(process.env.SITE_URL).origin || !request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(403, 'Same-origin JSON request required.');
  return jsonInput(request, maxBytes);
}

let indexes: Promise<unknown> | undefined;
export async function memberIndexes() {
  if (!indexes) indexes = (async () => {
    const db = await mongoDatabase();
    await db.collection('users').createIndex({ normalizedUserId: 1 }, { unique: true, partialFilterExpression: { normalizedUserId: { $type: 'string' } } });
    await db.collection('users').createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
    await db.collection('users').createIndex({ role: 1, createdAt: -1 });
    await db.collection('accounts').createIndex({ userId: 1, providerId: 1 }, { unique: true });
    await db.collection('sessions').createIndex({ token: 1 }, { unique: true });
    await db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await db.collection('member_login_limits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await db.collection('member_login_limits').createIndex({ key: 1 }, { unique: true });
    await db.collection('member_audit').createIndex({ at: -1 });
    await db.collection('member_control').createIndex({ key: 1 }, { unique: true });
    try { await db.collection('member_control').updateOne({ key: 'administration' }, { $setOnInsert: { revision: 0 } }, { upsert: true }); }
    catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  })().catch(error => { indexes = undefined; throw error; });
  await indexes;
}
export async function requireMemberAdmin() {
  const account = await accountSession();
  if (!account) throw new HttpError(401, 'Sign in with an authorized administrator account.');
  if (account.user.role !== 'admin') throw new HttpError(403, 'Administrator access required.');
  return { id: account.user.id, version: account.user.sessionVersion };
}
export function publicMember(user: Document) {
  return { id: String(user._id), userId: String(user.userId || ''), fullName: String(user.name || ''),
    email: user.email?.endsWith('@members.invalid') ? '' : String(user.email || ''), role: user.role,
    status: user.status, mustChangePassword: Boolean(user.mustChangePassword),
    invitationStatus: user.invitation?.status || null,
    passwordResetStatus: user.passwordResetRequest?.status || null,
    createdAt: user.createdAt, lastLoginAt: user.lastLoginAt || null, createdBy: user.createdBy || null };
}
type Actor = { id: string; version: number };
async function administrative<T>(actor: Actor | null, action: (session: ClientSession) => Promise<T>) {
  await memberIndexes();
  const client = await mongoClient(), db = await mongoDatabase(), session = client.startSession();
  try { return await session.withTransaction(async () => {
    // Serialize administration, including simultaneous attempts to disable the last admins.
    await db.collection('member_control').updateOne({ key: 'administration' }, { $inc: { revision: 1 } }, { session });
    if (actor) {
      const admin = await db.collection('users').findOne({ _id: new ObjectId(actor.id), role: 'admin', mustChangePassword: false }, { session });
      if (!activeSession(admin, actor.version)) throw new HttpError(403, 'Administrator access required.');
    }
    return action(session);
  }); } finally { await session.endSession(); }
}
function memberInput(input: Record<string, unknown>) {
  const userId = typeof input.userId === 'string' ? input.userId.trim() : '';
  const name = typeof input.fullName === 'string' ? input.fullName.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!validUserId(userId)) throw new HttpError(400, 'User ID must be 3–30 letters, numbers, dots, underscores or hyphens, starting with a letter or number.');
  if (name.length < 2 || name.length > 100) throw new HttpError(400, 'Enter a full name between 2 and 100 characters.');
  if (!email || (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith('@members.invalid'))) throw new HttpError(400, 'Enter a valid email address.');
  const role = input.role === undefined ? 'user' : input.role;
  if (role !== 'user' && role !== 'admin') throw new HttpError(400, 'Choose a valid account role.');
  return { userId, name, email, role };
}
export async function provisionMember(actor: Actor | null, input: Record<string, unknown>, bootstrapPassword?: string) {
  const data = memberInput(input), password = bootstrapPassword ?? generatePassword(data);
  if (!actor && !bootstrapPassword) throw new HttpError(403, 'Local bootstrap password required.');
  const problem = passwordProblem(password, data); if (problem) throw new HttpError(400, problem);
  const hash = await hashPassword(password), id = new ObjectId(), now = new Date(), db = await mongoDatabase();
  try {
    await administrative(actor, async session => {
      if (!actor && await db.collection('users').findOne({ role: 'admin' }, { session })) throw new HttpError(409, 'An administrator already exists. Bootstrap refused.');
      const user = { _id: id, userId: data.userId, normalizedUserId: normalizeUserId(data.userId), name: data.name,
        // Better Auth requires a real internal contact email; it is not the login identifier.
        email: data.email, emailVerified: false,
        role: actor ? data.role : 'admin', status: 'active', mustChangePassword: Boolean(actor), sessionVersion: 1,
        ...(actor ? { invitation: { status: 'pending' } } : {}),
        createdAt: now, updatedAt: now, createdBy: actor?.id || 'local-bootstrap' };
      await db.collection('users').insertOne(user, { session });
      await db.collection('accounts').insertOne({ _id: new ObjectId(), userId: id, accountId: id.toHexString(), providerId: 'credential', password: hash, createdAt: now, updatedAt: now }, { session });
      await db.collection('member_audit').insertOne({ action: actor ? 'create-user' : 'bootstrap-admin', actor: actor?.id || 'local-bootstrap', target: id.toHexString(), at: now }, { session });
    });
  } catch (error) { if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'That User ID or email is already in use.'); throw error; }
  return { id: id.toHexString(), role: actor ? data.role : 'admin' };
}
export async function manageMember(actor: Actor, id: string, action: unknown, newPassword?: unknown) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, 'User not found.');
  if (!['disable', 'enable', 'reset-password', 'revoke-sessions'].includes(String(action))) throw new HttpError(400, 'Invalid administrative action.');
  if (action === 'reset-password' && new ObjectId(id).toHexString() === actor.id) throw new HttpError(409, 'To change your own password, use Change Password in Administration.');
  const db = await mongoDatabase(), userId = new ObjectId(id);
  const target = action === 'reset-password' ? await db.collection('users').findOne({ _id: userId }, { projection: { userId: 1, name: 1, email: 1 } }) : null;
  if (action === 'reset-password' && !target) throw new HttpError(404, 'User not found.');
  const temporaryPassword = action === 'reset-password' ? newPassword === undefined ? generatePassword(passwordContext(target!)) : newPassword : undefined;
  if (action === 'reset-password') { const problem = passwordProblem(temporaryPassword, passwordContext(target!)); if (problem) throw new HttpError(400, problem); }
  const password = typeof temporaryPassword === 'string' ? await hashPassword(temporaryPassword) : undefined;
  await administrative(actor, async session => {
    const user = await db.collection('users').findOne({ _id: userId, role: { $in: ['admin', 'user'] } }, { session });
    if (!user) throw new HttpError(404, 'User not found.');
    if (password) { const problem = passwordProblem(temporaryPassword, passwordContext(user)); if (problem) throw new HttpError(400, problem); }
    if (action === 'disable' && user.role === 'admin' && user.status === 'active' && await db.collection('users').countDocuments({ role: 'admin', status: 'active' }, { session }) <= 1) throw new HttpError(409, 'The final active administrator cannot be disabled.');
    if (password) {
      const result = await db.collection('accounts').updateOne({ userId, providerId: 'credential' }, { $set: { password, updatedAt: new Date() } }, { session });
      if (!result.matchedCount) throw new HttpError(409, 'Credential account is missing; no password was reset.');
    }
    await db.collection('users').updateOne({ _id: userId }, {
      $set: { updatedAt: new Date(), ...(password ? { mustChangePassword: true } : action === 'revoke-sessions' ? {} : { status: action === 'disable' ? 'disabled' : 'active' }) },
      $inc: { sessionVersion: 1 },
      ...(password ? { $unset: { passwordResetRequest: '' } } : {}),
    }, { session });
    if (password) await db.collection('verification').deleteMany({ value: userId.toHexString(), identifier: /^reset-password:/ }, { session });
    await db.collection('sessions').deleteMany({ userId }, { session });
    await db.collection('member_audit').insertOne({ action, actor: actor.id, target: id, at: new Date() }, { session });
  });
  return { temporaryPassword: newPassword === undefined ? temporaryPassword : undefined };
}
export async function claimPasswordResetApproval(actor: Actor, id: string, retry: boolean) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, 'User not found.');
  if (new ObjectId(id).toHexString() === actor.id) throw new HttpError(409, 'Ask another administrator to approve your password reset.');
  const db = await mongoDatabase(), userId = new ObjectId(id), attemptId = randomUUID();
  return administrative(actor, async session => {
    const user = await db.collection('users').findOne({ _id: userId, role: 'admin', status: 'active' }, { session });
    if (!user) throw new HttpError(404, 'Administrator not found.');
    const resetRequest = user.passwordResetRequest;
    if (resetRequest?.status === 'approved' && !retry) return { alreadySent: true as const };
    const expected = retry ? 'email_failed' : 'pending';
    const previousStatus = resetRequest?.status;
    if (previousStatus !== expected && !(previousStatus === 'email_failed' && !retry)) {
      if (resetRequest?.status === 'sending') throw new HttpError(409, 'A reset email is already being processed.');
      throw new HttpError(409, retry ? 'There is no failed reset email to retry.' : 'There is no pending password reset request to approve.');
    }
    const claimed = await db.collection('users').updateOne({ _id: userId, 'passwordResetRequest.status': previousStatus }, {
      $set: { 'passwordResetRequest.status': 'sending', 'passwordResetRequest.attemptId': attemptId },
      $unset: {
        'passwordResetRequest.tokenHash': '', 'passwordResetRequest.approvedAt': '',
        'passwordResetRequest.emailFailure': '', 'passwordResetRequest.emailDeliveryStatus': '',
        'passwordResetRequest.emailFailureCategory': '', 'passwordResetRequest.emailFailureStatus': '',
        'passwordResetRequest.emailFailureProviderError': '', 'passwordResetRequest.emailFailureMessage': '',
        'passwordResetRequest.resendMessageId': '', 'passwordResetRequest.resendStatus': '',
      },
    }, { session });
    if (!claimed.modifiedCount) throw new HttpError(409, 'The password reset request changed before it could be approved.');
    await db.collection('member_audit').insertOne({
      action: retry ? 'retry-password-reset-email' : 'approve-password-reset',
      actor: actor.id, target: id, at: new Date(),
    }, { session });
    return { alreadySent: false as const, attemptId, email: String(user.email), name: String(user.name || user.userId) };
  });
}
export async function finishPasswordResetApproval(id: string, attemptId: string, sent: boolean) {
  const db = await mongoDatabase(), userId = new ObjectId(id), now = new Date();
  const result = await db.collection('users').updateOne({
    _id: userId, 'passwordResetRequest.status': 'sending', 'passwordResetRequest.attemptId': attemptId,
    ...(sent ? { 'passwordResetRequest.tokenHash': { $type: 'string' }, 'passwordResetRequest.emailDeliveryStatus': 'sent' } : {}),
  }, {
    $set: { 'passwordResetRequest.status': sent ? 'approved' : 'email_failed',
      ...(sent ? { 'passwordResetRequest.approvedAt': now } : { 'passwordResetRequest.emailFailure': 'delivery_failed' }) },
    $unset: { 'passwordResetRequest.attemptId': '' },
  });
  if (!result.matchedCount) throw new HttpError(409, 'The password reset request changed before it could be updated.');
}
export async function claimMemberInvitation(actor: Actor, id: string, retry: boolean) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, 'User not found.');
  const db = await mongoDatabase(), userId = new ObjectId(id), attemptId = randomUUID();
  return administrative(actor, async session => {
    const user = await db.collection('users').findOne({ _id: userId, role: { $in: ['admin', 'user'] }, status: 'active' }, { session });
    if (!user) throw new HttpError(404, 'User not found.');
    const invitation = user.invitation;
    if (invitation?.status === 'sent' || invitation?.status === 'completed') return { alreadySent: true as const };
    const expected = retry ? 'email_failed' : 'pending';
    if (invitation?.status !== expected) {
      if (invitation?.status === 'sending') throw new HttpError(409, 'An invitation email is already being processed.');
      throw new HttpError(409, retry ? 'There is no failed invitation email to retry.' : 'This invitation has already been processed.');
    }
    const claimed = await db.collection('users').updateOne({ _id: userId, 'invitation.status': expected }, {
      $set: { 'invitation.status': 'sending', 'invitation.attemptId': attemptId },
      $unset: {
        'invitation.tokenHash': '', 'invitation.emailDeliveryStatus': '',
        'invitation.emailFailureCategory': '', 'invitation.emailFailureStatus': '',
        'invitation.emailFailureProviderError': '', 'invitation.emailFailureMessage': '',
        'invitation.resendMessageId': '', 'invitation.resendStatus': '',
      },
    }, { session });
    if (!claimed.modifiedCount) throw new HttpError(409, 'The invitation changed before it could be sent.');
    await db.collection('member_audit').insertOne({
      action: retry ? 'retry-user-invitation' : 'send-user-invitation',
      actor: actor.id, target: id, at: new Date(),
    }, { session });
    return {
      alreadySent: false as const, attemptId, email: String(user.email),
      name: String(user.name || user.userId), userId: String(user.userId),
    };
  });
}
export async function finishMemberInvitation(id: string, attemptId: string, sent: boolean, failureCategory?: string) {
  const db = await mongoDatabase(), userId = new ObjectId(id), now = new Date();
  const result = await db.collection('users').updateOne({
    _id: userId, 'invitation.status': 'sending', 'invitation.attemptId': attemptId,
    ...(sent ? { 'invitation.tokenHash': { $type: 'string' }, 'invitation.emailDeliveryStatus': 'sent' } : {}),
  }, {
    $set: { 'invitation.status': sent ? 'sent' : 'email_failed',
      ...(sent ? { 'invitation.sentAt': now, 'invitation.emailDeliveryStatus': 'sent' } : {
        'invitation.emailDeliveryStatus': 'failed',
        ...(failureCategory ? { 'invitation.emailFailureCategory': failureCategory } : {}),
      }) },
    $unset: { 'invitation.attemptId': '', ...(!sent ? { 'invitation.tokenHash': '' } : {}) },
  });
  if (!result.matchedCount) throw new HttpError(409, 'The invitation changed before its delivery status could be updated.');
}
export async function editMember(actor: Actor, id: string, input: Record<string, unknown>) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, 'User not found.');
  const db = await mongoDatabase(), userId = new ObjectId(id);
  try { await administrative(actor, async session => {
    const user = await db.collection('users').findOne({ _id: userId }, { session });
    if (!user) throw new HttpError(404, 'User not found.');
    const data = memberInput({ userId: user.userId, fullName: input.fullName, email: input.email, role: user.role });
    const emailChanged = data.email !== user.email;
    await db.collection('users').updateOne({ _id: userId }, {
      $set: { name: data.name, email: data.email, ...(emailChanged ? { emailVerified: false } : {}), updatedAt: new Date() },
      ...(emailChanged ? { $unset: { passwordResetRequest: '' } } : {}),
    }, { session });
    if (emailChanged) await db.collection('verification').deleteMany({ value: userId.toHexString(), identifier: /^reset-password:/ }, { session });
    await db.collection('member_audit').insertOne({ action: 'edit-user', actor: actor.id, target: id, at: new Date() }, { session });
  }); } catch (error) { if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'That email is already in use.'); throw error; }
  return { success: true };
}
export async function changeMemberPassword(actor: Actor & { role: 'admin' | 'user' }, currentPassword: unknown, newPassword: unknown) {
  const problem = passwordProblem(newPassword); if (problem) throw new HttpError(400, problem);
  if (typeof currentPassword !== 'string' || currentPassword.length > 128 || currentPassword === newPassword) throw new HttpError(400, 'Confirm your current password and choose a different new password.');
  const db = await mongoDatabase(), userId = new ObjectId(actor.id);
  const user = await db.collection('users').findOne({ _id: userId });
  if (!user) throw new HttpError(404, 'User not found.');
  const contextualProblem = passwordProblem(newPassword, passwordContext(user)); if (contextualProblem) throw new HttpError(400, contextualProblem);
  const account = await db.collection('accounts').findOne({ userId, providerId: 'credential' });
  if (!account?.password || !await verifyPassword({ hash: account.password, password: currentPassword })) throw new HttpError(400, 'Your current password could not be verified.');
  const password = await hashPassword(newPassword as string), session = (await mongoClient()).startSession();
  try { await session.withTransaction(async () => {
    await replaceMemberPassword(db, session, userId, account, password, actor.version, false, actor.role);
  }); } finally { await session.endSession(); }
}
async function replaceMemberPassword(db: Awaited<ReturnType<typeof mongoDatabase>>, session: ClientSession, userId: ObjectId, account: Document, password: string, version: number, localRecovery = false, role: 'admin' | 'user' = 'admin') {
    const result = await db.collection('users').updateOne({ _id: userId, role, status: 'active', sessionVersion: version }, { $set: { mustChangePassword: false, updatedAt: new Date() }, $inc: { sessionVersion: 1 } }, { session });
    if (!result.matchedCount) throw new HttpError(401, 'Session changed. Please sign in again.');
    const changed = await db.collection('accounts').updateOne({ _id: account._id, password: account.password }, { $set: { password, updatedAt: new Date() } }, { session });
    if (!changed.matchedCount) throw new HttpError(409, 'Password changed. Please sign in again.');
    await db.collection('sessions').deleteMany({ userId }, { session });
    await db.collection('member_audit').insertOne({ action: localRecovery ? 'local-reset-admin-password' : 'change-password', actor: localRecovery ? 'local-recovery' : userId.toHexString(), target: userId.toHexString(), at: new Date() }, { session });
}
// Trusted local recovery CLI only; deliberately not exposed through any HTTP route.
export async function resetLocalAdminPassword(id: string, version: number, newPassword: string) {
  const problem = passwordProblem(newPassword); if (problem) throw new HttpError(400, problem);
  const db = await mongoDatabase(), userId = new ObjectId(id);
  const password = await hashPassword(newPassword);
  await administrative(null, async session => {
    const user = await db.collection('users').findOne({ _id: userId, role: 'admin', status: 'active', sessionVersion: version }, { session });
    if (!user) throw Error('Administrator changed; inspect again before resetting.');
    const contextualProblem = passwordProblem(newPassword, passwordContext(user)); if (contextualProblem) throw new HttpError(400, contextualProblem);
    const accounts = await db.collection('accounts').find({ userId: { $in: [userId, id] }, providerId: 'credential' }, { session }).toArray();
    if (accounts.length !== 1 || !accounts[0].userId?.equals?.(userId) || accounts[0].accountId !== id) throw Error('Reset refused: credential records need investigation.');
    // Reuse the existing password-change transaction and session-revocation path.
    await replaceMemberPassword(db, session, userId, accounts[0], password, version, true);
  });
}
export async function loginLimit(userId: string, source: string) {
  await memberIndexes(); const db = await mongoDatabase(), now = new Date();
  for (const [kind, identity, max] of [['user', normalizeUserId(userId), 8], ['ip', source, 30]] as const) {
    const key = `${kind}:${createHash('sha256').update(identity).digest('hex')}`;
    const limits = db.collection('member_login_limits');
    await limits.updateOne({ key, expiresAt: { $lte: now } }, { $set: { count: 0, expiresAt: new Date(Date.now() + 900000) } });
    try { await limits.updateOne({ key }, { $setOnInsert: { count: 0, expiresAt: new Date(Date.now() + 900000) } }, { upsert: true }); }
    catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
    const consumed = await limits.findOneAndUpdate({ key, count: { $lt: max } }, { $inc: { count: 1 } }, { returnDocument: 'after' });
    if (!consumed) throw new HttpError(429, 'Too many sign-in attempts. Please try again in 15 minutes.');
  }
}


export async function deleteMember(actor: Actor, id: string) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, 'User not found.');
  const userId = new ObjectId(id), canonicalId = userId.toHexString();
  if (canonicalId === actor.id) throw new HttpError(409, 'You cannot delete your own account.');
  const db = await mongoDatabase();
  await administrative(actor, async session => {
    const user = await db.collection('users').findOne({ _id: userId, role: { $in: ['admin', 'user'] } }, { session });
    if (!user) throw new HttpError(404, 'User not found.');
    if (user.role === 'admin' && user.status === 'active' && await db.collection('users').countDocuments({ role: 'admin', status: 'active' }, { session }) <= 1) {
      throw new HttpError(409, 'The final active administrator cannot be deleted.');
    }
    if (user.passwordResetRequest?.status === 'sending') throw new HttpError(409, 'A password reset email is being processed. Try again later.');
    await db.collection('accounts').deleteMany({ userId: { $in: [userId, canonicalId] } }, { session });
    await db.collection('sessions').deleteMany({ userId: { $in: [userId, canonicalId] } }, { session });
    await db.collection('verification').deleteMany({ value: canonicalId, identifier: /^reset-password:/ }, { session });
    const deleted = await db.collection('users').deleteOne({ _id: userId, role: user.role }, { session });
    if (deleted.deletedCount !== 1) throw new HttpError(409, 'User changed before deletion.');
    await db.collection('member_audit').insertOne({ action: 'delete-user', actor: actor.id, target: canonicalId, at: new Date() }, { session });
  });
  return { success: true };
}
