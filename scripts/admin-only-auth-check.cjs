// Production HTTP integration against a disposable MongoDB replica set only.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
require('./auth-loader.cjs');
let repl, client, server, stage = 'setup', logs = '';
const base = 'http://localhost:3361';
const productionOrigin = 'https://www.dcorhome.com';
const loginRoute = '/api/auth/sign-in/username';
const logoutRoute = '/api/auth/sign-out';
const protectedPages = ['/admin', '/admin/users', '/admin/fabrics', '/admin/designs', '/admin/enquiries', '/admin/enquiries/history', '/admin/change-password'];
const protectedReads = ['/api/admin', '/api/admin/users', '/api/admin/drafts?kind=fabric', '/api/admin/fabric-export', '/api/admin/enquiries', '/api/admin/enquiries/history'];
const api = (route, method = 'GET', body, cookie) => fetch(base + route, { method, redirect: 'manual', headers: { origin: base, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
const cookieOf = response => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
const randomPassword = () => crypto.randomBytes(24).toString('base64url');
(async () => {
  repl = await MongoMemoryReplSet.create({ binary: { version: '7.0.24', downloadDir: path.resolve('.test-data/mongodb-binaries') }, replSet: { count: 1 } });
  Object.assign(process.env, { MONGODB_URI: repl.getUri(), MONGODB_DB: 'admin_only_check', SITE_URL: base, BETTER_AUTH_SECRET: crypto.randomBytes(32).toString('hex'), NODE_ENV: 'test', ALLOW_LOCAL_HTTP: 'true', TRUST_PROXY: 'false', RESEND_API_KEY: '', RESEND_ADMIN_API_KEY: '', RESEND_FROM_EMAIL: '', ENQUIRY_FROM_EMAIL: '', EMAIL_FROM: '' });
  delete process.env.BETTER_AUTH_URL;
  const { mongoDatabase, mongoClient } = require('../lib/server/mongodb.ts');
  const { provisionMember } = require('../lib/server/members.ts');
  client = await mongoClient(); const db = await mongoDatabase();
  const password = randomPassword(), owner = await provisionMember(null, { userId: 'fixture-owner', fullName: 'Fixture Owner', email: 'owner@example.invalid' }, password);
  const { ObjectId } = require('mongodb');
  const customerId = new ObjectId(), now = new Date();
  const customer = { _id: customerId, userId: 'legacy-customer', normalizedUserId: 'legacy-customer', name: 'Preserved customer', email: 'customer@example.invalid', role: 'user', status: 'active', sessionVersion: 1, mustChangePassword: false, createdAt: now, updatedAt: now };
  await db.collection('users').insertOne(customer);
  await db.collection('accounts').insertOne({ userId: customerId, accountId: String(customerId), providerId: 'credential', password: await require('better-auth/crypto').hashPassword(password), createdAt: now, updatedAt: now });
  await assert.rejects(() => provisionMember(null, { userId: 'another-owner', fullName: 'Another Owner', email: 'another@example.invalid' }, randomPassword()), /already exists/);
  stage = 'origin configuration';
  const { authConfiguration, authConfigurationIssues: issues } = require('../lib/server/auth-configuration.ts');
  assert.deepEqual(authConfiguration(), { origin: base, issues: [] });
  const { NextRequest } = require('next/server');
  const { POST } = require('../app/api/auth/[...all]/route.ts');
  const localLogin = new NextRequest(base + loginRoute, { method: 'POST', headers: { origin: base }, body: '{}' });
  assert.equal((await POST(localLogin)).status, 401); // Reaches credential validation over local HTTP.
  delete process.env.SITE_URL;
  assert.deepEqual(authConfiguration(), { origin: null, issues: ['SITE_URL'] });
  process.env.SITE_URL = base;
  Object.assign(process.env, { NODE_ENV: 'production', ALLOW_LOCAL_HTTP: 'false' });
  assert.deepEqual(authConfiguration(), { origin: null, issues: ['SITE_URL'] });
  for (const invalid of ['', 'dcorhome.com', 'http://www.dcorhome.com', `${productionOrigin}/api/auth`, `${productionOrigin}?x=1`]) {
    process.env.BETTER_AUTH_URL = invalid;
    assert.deepEqual(authConfiguration(), { origin: null, issues: ['BETTER_AUTH_URL'] });
  }
  process.env.BETTER_AUTH_URL = `${productionOrigin}/`;
  assert.deepEqual(authConfiguration(), { origin: productionOrigin, issues: [] });
  const secret = process.env.BETTER_AUTH_SECRET; process.env.BETTER_AUTH_SECRET = 'short'; assert.ok(issues().includes('BETTER_AUTH_SECRET')); process.env.BETTER_AUTH_SECRET = secret;
  const uri = process.env.MONGODB_URI; process.env.MONGODB_URI = 'mongodb+srv://owner:YOUR_PASSWORD@fixture.invalid/db'; assert.ok(issues().includes('MONGODB_URI/MONGODB_DB')); process.env.MONGODB_URI = uri;
  stage = 'production origin and CSRF boundaries';
  const authPost = (route, headers, body = {}) => POST(new NextRequest(base + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  }));
  const sameOrigin = { origin: productionOrigin, 'sec-fetch-site': 'same-origin' };
  assert.equal((await authPost(loginRoute, sameOrigin)).status, 401);
  for (const origin of ['https://outside.example', 'https://dcorhome.com', base, 'null', undefined]) {
    const response = await authPost(loginRoute, { ...(origin === undefined ? {} : { origin }), 'x-forwarded-host': 'www.dcorhome.com', 'x-forwarded-proto': 'https' });
    assert.equal(response.status, 403, origin);
    assert.deepEqual(await response.json(), { error: 'Same-origin request required.' });
  }
  assert.equal((await authPost(loginRoute, { origin: productionOrigin, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await authPost(logoutRoute, { origin: 'https://outside.example' })).status, 403);
  const productionLogin = await authPost(loginRoute, sameOrigin, { username: 'fixture-owner', password });
  assert.equal(productionLogin.status, 200);
  assert.ok(productionLogin.headers.getSetCookie().some(cookie => /HttpOnly/i.test(cookie) && /Secure/i.test(cookie)));
  const ownerSessions = { userId: new ObjectId(owner.id) };
  assert.equal(await db.collection('sessions').countDocuments(ownerSessions), 1);
  const productionCookie = { ...sameOrigin, cookie: cookieOf(productionLogin) };
  stage = 'sign-out deletion failure';
  const { customerAuth } = require('../lib/server/customer-auth.ts');
  const { internalAdapter } = await (await customerAuth()).$context;
  const deleteSession = internalAdapter.deleteSession;
  try {
    internalAdapter.deleteSession = async () => { throw Error('Fixture session deletion failed'); };
    const failedLogout = await authPost(logoutRoute, productionCookie);
    assert.equal(failedLogout.status, 503);
    assert.equal(failedLogout.headers.getSetCookie().length, 0);
    assert.equal(await db.collection('sessions').countDocuments(ownerSessions), 1);
  } finally {
    internalAdapter.deleteSession = deleteSession;
  }
  assert.equal((await authPost(logoutRoute, productionCookie)).status, 200);
  assert.equal(await db.collection('sessions').countDocuments(ownerSessions), 0);

  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3361'], { env: { ...process.env, BETTER_AUTH_URL: base, ALLOW_LOCAL_HTTP: 'true' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { logs += data; }); server.stderr.on('data', data => { logs += data; });
  for (let i = 0; i < 120 && !logs.includes('Ready in'); i++) { if (server.exitCode !== null) throw Error('Server exited'); await new Promise(resolve => setTimeout(resolve, 250)); }
  assert.ok(logs.includes('Ready in'));
  stage = 'anonymous boundaries';
  assert.equal((await api('/admin/login')).status, 200);
  for (const route of protectedPages) assert.equal((await api(route)).headers.get('location'), '/admin/login', route);
  for (const route of protectedReads) assert.equal((await api(route)).status, 401, route);
  for (const [route, method] of [['/api/admin/users','POST'],['/api/admin/users/'+owner.id,'PATCH'],['/api/admin/drafts','POST'],['/api/admin/drafts','DELETE'],['/api/admin/enquiries','PATCH'],['/api/account/password','POST'],['/api/admin/session','POST']]) assert.equal((await api(route,method,{})).status,401,route);
  for (const route of ['/login', '/signup', '/account']) assert.equal((await api(route)).headers.get('location'), '/admin/login');
  assert.equal((await api('/forgot-password')).status, 200);
  assert.equal((await api('/reset-password')).status, 200);
  for (const route of ['/api/auth/sign-up/email','/api/auth/sign-in/email','/api/auth/request-password-reset','/api/auth/update-user']) assert.equal((await api(route,'POST',{})).status,403);
  const home = await (await api('/')).text(); const header = home.match(/<header[\s\S]*?<\/header>/)?.[0] || ''; assert.ok(header); assert.ok(!/href="\/(?:login|signup|account)"/.test(header)); assert.ok(home.includes('Your room.'));
  const signIn = (username, password) => api(loginRoute,'POST',{username,password});
  const rejected = await signIn('legacy-customer', password); assert.equal(rejected.status,401); assert.equal(cookieOf(rejected),'');
  const invalidLogin = await signIn('fixture-owner','incorrect'); assert.equal(invalidLogin.status,401); assert.equal(cookieOf(invalidLogin),'');
  const login = await signIn('fixture-owner',password); assert.equal(login.status,200); let ownerCookie = cookieOf(login); assert.ok(ownerCookie); assert.ok(login.headers.getSetCookie().some(cookie=>/HttpOnly/i.test(cookie)&&/Secure/i.test(cookie))); assert.equal((await login.json()).token,undefined);
  assert.equal((await api('/admin/login','GET',undefined,ownerCookie)).headers.get('location'),'/admin');
  stage = 'refresh and logout through the client';
  for (let refresh = 0; refresh < 2; refresh++) {
    const page = await api('/admin','GET',undefined,ownerCookie);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('cache-control') || '', /\bno-store\b/);
    assert.equal((await (await api('/api/auth/get-session','GET',undefined,ownerCookie)).json()).user.role, 'admin');
  }
  const transport = global.fetch;
  let logoutResponse;
  global.window = { location: { origin: base }, addEventListener() {}, removeEventListener() {} };
  global.fetch = async (url, init) => {
    assert.equal(String(url), base + logoutRoute);
    assert.equal(init.method, 'POST');
    assert.equal(init.credentials, 'same-origin');
    assert.equal(init.mode, 'same-origin');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('content-type'), 'application/json');
    headers.set('origin', base);
    headers.set('sec-fetch-site', 'same-origin');
    headers.set('cookie', ownerCookie);
    logoutResponse = await transport(url, { ...init, headers });
    return logoutResponse;
  };
  try {
    const { authClient } = require('../lib/auth-client.ts');
    const result = await authClient.signOut();
    assert.equal(result.error, null);
    assert.equal(result.data.success, true);
  } finally {
    global.fetch = transport;
    delete global.window;
  }
  assert.equal(logoutResponse.status, 200);
  const clearCookie = logoutResponse.headers.getSetCookie().find(value => value.startsWith('__Secure-better-auth.session_token=') && /\bMax-Age=0\b/i.test(value));
  assert.ok(clearCookie);
  assert.match(clearCookie, /\bPath=\/;/i);
  assert.match(clearCookie, /\bSecure\b/i);
  assert.equal(await db.collection('sessions').countDocuments(ownerSessions), 0);
  assert.equal(await(await api('/api/auth/get-session','GET',undefined,ownerCookie)).json(), null);
  assert.equal((await api('/admin/login','GET',undefined,ownerCookie)).status, 200);
  for (const route of protectedPages) assert.equal((await api(route,'GET',undefined,ownerCookie)).headers.get('location'), '/admin/login', route);
  for (const route of protectedReads) assert.equal((await api(route,'GET',undefined,ownerCookie)).status, 401, route);
  assert.equal((await api('/api/admin/session','POST',{},ownerCookie)).status, 401);
  const relogin = await signIn('fixture-owner',password);
  assert.equal(relogin.status, 200);
  assert.notEqual(cookieOf(relogin), ownerCookie);
  ownerCookie = cookieOf(relogin);
  if(process.argv.includes('--browser')) {
    stage='navigation and enquiry browser';
    const browser=spawn(process.execPath,['scripts/navigation-enquiry-browser-check.cjs'],{env:{...process.env,DCORHOME_TEST_BASE_URL:base,DCORHOME_FIXTURE_USER:'fixture-owner',DCORHOME_FIXTURE_PASSWORD:password},windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='';browser.stdout.on('data',data=>output+=data);browser.stderr.on('data',data=>output+=data);
    assert.equal(await new Promise(resolve=>browser.once('exit',resolve)),0,output);process.stdout.write(output);
  }
  for(const route of ['/admin','/admin/users','/admin/fabrics','/admin/designs','/admin/enquiries']) assert.equal((await api(route,'GET',undefined,ownerCookie)).status,200,route);
  assert.equal((await api('/api/admin/users/'+owner.id,'PATCH',{action:'disable'},ownerCookie)).status,409);
  assert.equal((await api('/api/admin/users','POST',{userId:'forbidden-user',fullName:'Forbidden User',email:'forbidden@example.invalid',role:'user'},ownerCookie)).status,400);
  stage = 'administrator provisioning and password change';
  const created = await api('/api/admin/users','POST',{userId:'fixture-admin',fullName:'Fixture Admin',email:'admin@example.invalid'},ownerCookie); assert.equal(created.status,201); const admin = await created.json();
  assert.equal((await db.collection('users').findOne({_id:new ObjectId(admin.id)})).role,'admin');
  const first = await signIn('FIXTURE-ADMIN',admin.temporaryPassword); assert.equal(first.status,200); const firstCookie = cookieOf(first);
  assert.equal((await api('/admin','GET',undefined,firstCookie)).headers.get('location'),'/admin/change-password');
  assert.equal((await api('/admin/change-password','GET',undefined,firstCookie)).status,200);
  assert.equal((await api('/api/admin/users','GET',undefined,firstCookie)).status,401);
  const established = randomPassword();
  assert.equal((await api('/api/account/password','POST',{currentPassword:admin.temporaryPassword,newPassword:established},firstCookie)).status,200);
  assert.equal(await(await api('/api/auth/get-session','GET',undefined,firstCookie)).json(),null);
  const signed = await signIn('fixture-admin',established); assert.equal(signed.status,200); let adminCookie=cookieOf(signed);
  stage = 'live role validation';
  await db.collection('users').updateOne({_id:new ObjectId(admin.id)},{$set:{role:'user'}});
  assert.equal(await(await api('/api/auth/get-session','GET',undefined,adminCookie)).json(),null);
  assert.equal((await api('/api/admin/users','GET',undefined,adminCookie)).status,401);
  assert.equal((await api('/api/account/password','POST',{currentPassword:established,newPassword:randomPassword()},adminCookie)).status,401);
  assert.equal((await api('/admin','GET',undefined,adminCookie)).headers.get('location'),'/admin/login');
  await db.collection('users').updateOne({_id:new ObjectId(admin.id)},{$set:{role:'admin'}});
  stage = 'validated drafts';
  const record = require('../data/catalogue/fabrics.json')[0];
  const draft = {kind:'fabric',id:record.id,name:record.name,payload:record,revision:0};
  assert.equal((await api('/api/admin/drafts','POST',draft,ownerCookie)).status,200);
  assert.equal((await api('/api/admin/drafts','POST',draft,ownerCookie)).status,409);
  assert.equal((await api('/api/admin/drafts','POST',{...draft,revision:1,payload:{invalid:true}},ownerCookie)).status,400);
  const exported=await(await api('/api/admin/drafts?kind=fabric&export=1','GET',undefined,ownerCookie)).json();assert.ok(exported.some(f=>f.id===record.id));
  const design={kind:'design',id:'fixture-curtain',name:'Fixture curtain',payload:require('../lib/manual-visualizer/model.ts').defaultDesign,revision:0};
  assert.equal((await api('/api/admin/drafts','POST',design,ownerCookie)).status,200);
  assert.equal((await api('/api/admin/drafts','DELETE',{kind:'design',id:design.id,revision:1},ownerCookie)).status,200);
  assert.equal((await api('/api/admin/enquiries','GET',undefined,ownerCookie)).status,200);
  assert.equal((await api('/api/admin/enquiries','PATCH',{id:'bad',status:'closed',note:''},ownerCookie)).status,400);
  stage = 'disable, revoke and reset';
  for(const action of ['revoke-sessions','disable']) {
    assert.equal((await api('/api/admin/users/'+admin.id,'PATCH',{action},ownerCookie)).status,200);
    assert.equal(await(await api('/api/auth/get-session','GET',undefined,adminCookie)).json(),null);
    const result=await signIn('fixture-admin',established);assert.equal(result.status,action==='disable'?401:200);if(result.ok)adminCookie=cookieOf(result);
  }
  assert.equal((await api('/api/admin/users/'+admin.id,'PATCH',{action:'enable'},ownerCookie)).status,200);
  const reset=await api('/api/admin/users/'+admin.id,'PATCH',{action:'reset-password'},ownerCookie);assert.equal(reset.status,200);const resetPassword=(await reset.json()).temporaryPassword;
  assert.equal((await signIn('fixture-admin',established)).status,401);
  const last=await signIn('fixture-admin',resetPassword);assert.equal(last.status,200);
  assert.equal((await api(logoutRoute,'POST',{},cookieOf(last))).status,200);
  assert.equal(await(await api('/api/auth/get-session','GET',undefined,cookieOf(last))).json(),null);
  assert.deepEqual(await db.collection('users').findOne({_id:customerId}),customer);
  assert.equal(await db.collection('accounts').countDocuments({userId:customerId}),1);
  assert.equal((await(await api('/api/admin/users','GET',undefined,ownerCookie)).json()).users.some(user=>user.id===String(customerId)),false);
  console.log('PASS: origin, HTTPS and CSRF checks, admin login/refresh/redirects, client sign-out, cookie clearing, MongoDB revocation and failure handling, stale cookie rejection, re-login, admin API guards, and existing admin lifecycle checks.');
})().catch(error=>{console.error('FAIL at '+stage+': '+String(error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g,'[redacted]'));process.exitCode=1;}).finally(async()=>{if(server&&server.exitCode===null){const done=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGINT');await done;}if(client)await client.close();if(repl)await repl.stop();});
