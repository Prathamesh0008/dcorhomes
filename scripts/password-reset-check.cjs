// Isolated Better Auth and MongoDB password-reset approval flow. Never loads production credentials or sends real email.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let repl, client;
const base = 'http://localhost:3362';
const password = 'violet timber orbit kiln heron pebble 2026';
const acceptedEmails = [], attemptedEmails = [];
let failNextEmail = false;
let stage = 'setup';

(async () => {
  repl = await MongoMemoryReplSet.create({
    binary: { version: '7.0.24', downloadDir: path.resolve('.test-data/mongodb-binaries') },
    replSet: { count: 1 },
  });
  Object.assign(process.env, {
    MONGODB_URI: repl.getUri(),
    MONGODB_DB: 'password_reset_check',
    SITE_URL: base,
    BETTER_AUTH_SECRET: crypto.randomBytes(32).toString('hex'),
    RESEND_API_KEY: 're_test_password_reset',
    RESEND_FROM_EMAIL: 'sales@dcorhome.com',
    ALLOW_LOCAL_HTTP: 'true',
    NODE_ENV: 'production',
    TRUST_PROXY: 'false',
  });
  require('./auth-loader.cjs');
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const body = JSON.parse(options.body);
    attemptedEmails.push(body);
    if (failNextEmail) {
      failNextEmail = false;
      return new Response(JSON.stringify({ message: 'fixture provider failure' }), { status: 500 });
    }
    acceptedEmails.push(body);
    return new Response(JSON.stringify({ id: `fixture-email-${acceptedEmails.length}` }), { status: 200 });
  };

  const { mongoClient, mongoDatabase } = require('../lib/server/mongodb.ts');
  client = await mongoClient();
  const db = await mongoDatabase();
  const { provisionMember } = require('../lib/server/members.ts');
  const { requestMemberPasswordReset, approveMemberPasswordReset, completeMemberPasswordReset } = require('../lib/server/member-password-reset.ts');
  const ownerPassword = crypto.randomBytes(24).toString('base64url');
  const owner = await provisionMember(null, {
    userId: 'reset-owner', fullName: 'Reset Owner', email: 'owner@example.test',
  }, ownerPassword);
  const actor = { id: owner.id, version: 1 };
  const target = await provisionMember(actor, {
    userId: 'reset-member', fullName: 'Reset Member', email: 'member@example.test',
  });

  stage = 'approval gate';
  await requestMemberPasswordReset('member@example.test', 'fixture-source');
  let member = await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(target.id) });
  assert.equal(member.passwordResetRequest.status, 'pending');
  await assert.rejects(
    completeMemberPasswordReset('not-approved-token', password),
    error => error.status === 400,
  );

  stage = 'failed email outcome';
  failNextEmail = true;
  let firstApprovalError;
  try { await approveMemberPasswordReset(actor, target.id, false); } catch (error) { firstApprovalError = error; }
  if (!firstApprovalError) throw Error(`approval resolved without failure (attempts=${attemptedEmails.length}, accepted=${acceptedEmails.length})`);
  assert.equal(firstApprovalError.status, 503);
  member = await db.collection('users').findOne({ _id: member._id });
  assert.equal(member.passwordResetRequest.status, 'email_failed');
  assert.equal(acceptedEmails.length, 0);

  stage = 'token retry and duplicate approval';
  assert.deepEqual(await approveMemberPasswordReset(actor, target.id, true), {
    emailStatus: 'sent', provider: 'resend', providerStatus: 200, messageId: 'fixture-email-1',
  });
  assert.equal(acceptedEmails.length, 1);
  const email = acceptedEmails[0];
  assert.equal(email.from, 'DcorHome <sales@dcorhome.com>');
  assert.equal(email.to[0], 'member@example.test');
  assert.match(email.subject, /Password Reset Approved/);
  const resetUrl = new URL(email.html.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&'));
  assert.equal(resetUrl.pathname, '/reset-password');
  const token = resetUrl.searchParams.get('token');
  assert.ok(token);
  const verification = await db.collection('verification').findOne({ identifier: `reset-password:${token}` });
  assert.ok(verification);
  assert.ok(verification.expiresAt.getTime() <= Date.now() + 30 * 60 * 1000);
  assert.ok(verification.expiresAt.getTime() > Date.now() + 29 * 60 * 1000);

  stage = 'failed token and duplicate suppression';
  const failedToken = new URL(attemptedEmails[0].html.match(/href="([^"]+)"/)[1]).searchParams.get('token');
  await assert.rejects(completeMemberPasswordReset(failedToken, password), error => error.status === 400);
  assert.deepEqual(await approveMemberPasswordReset(actor, target.id, false), { emailStatus: 'already-sent' });
  assert.equal(acceptedEmails.length, 1);

  stage = 'successful password reset';
  const ObjectId = require('mongodb').ObjectId;
  await db.collection('sessions').insertOne({
    _id: new ObjectId(), userId: member._id, token: 'fixture-session-token',
    expiresAt: new Date(Date.now() + 60000), createdAt: new Date(), updatedAt: new Date(),
  });
  assert.deepEqual(await completeMemberPasswordReset(token, password), { confirmationEmailSent: true });
  assert.equal(acceptedEmails.length, 2);
  assert.match(acceptedEmails[1].subject, /Password Reset Successful/);
  assert.equal(await db.collection('sessions').countDocuments({ userId: member._id }), 0);
  member = await db.collection('users').findOne({ _id: member._id });
  assert.equal(member.passwordResetRequest.status, 'completed');
  assert.equal(member.passwordResetRequest.confirmationEmailStatus, 'sent');
  assert.equal(member.mustChangePassword, false);
  assert.equal(member.sessionVersion, 2);
  stage = 'single use';
  await assert.rejects(completeMemberPasswordReset(token, 'another secure password 2026'), error => error.status === 400);

  console.log('PASS: approval-only enforcement, sender and reset template, 30-minute Better Auth token, failed-email retry, duplicate approval suppression, single use, confirmation email and session revocation.');
})().catch(error => {
  console.error(`FAIL during ${stage}: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  if (client) await client.close();
  if (repl) await repl.stop();
});
