// Disposable local database only. Never loads real environment credentials.
const assert = require('node:assert/strict'), crypto = require('node:crypto'), path = require('node:path'), fs = require('node:fs');
const { spawn } = require('node:child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
require('./auth-loader.cjs');
let repl, client, server, chrome, ws, stage = 'setup', serverDiagnostics = '';
const base = 'http://localhost:3358', randomPassword = () => crypto.randomBytes(24).toString('base64url');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const invitationOnly = process.argv.includes('--invitation-only');
(async () => {
  repl = await MongoMemoryReplSet.create({ binary: { version: '7.0.24', downloadDir: path.resolve('.test-data/mongodb-binaries') }, replSet: { count: 1 } });
  Object.assign(process.env, {
    MONGODB_URI: repl.getUri(), MONGODB_DB: 'user_management_check', SITE_URL: base, BETTER_AUTH_URL: base,
    BETTER_AUTH_SECRET: crypto.randomBytes(32).toString('hex'), ALLOW_LOCAL_HTTP: 'true', NODE_ENV: 'production',
    RESEND_API_KEY: 're_test_user_management', RESEND_FROM_EMAIL: 'sales@dcorhome.com',
    DCORHOME_TEST_RESEND_FAILURE_RECIPIENT: 'invitation@example.invalid',
  });
  const store = require('../lib/server/mongodb.ts'); client = await store.mongoClient(); const db = await store.mongoDatabase();
  const { provisionMember } = require('../lib/server/members.ts');
  const password = randomPassword(); const admin = await provisionMember(null, { userId: 'dashboard-admin', fullName: 'Dashboard Admin', email: 'admin@example.invalid' }, password);
  let ready = false;
  server = spawn(process.execPath, ['--require', path.resolve('scripts/resend-test-provider.cjs'), 'node_modules/next/dist/bin/next', invitationOnly ? 'dev' : 'start', '-p', '3358'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_ENV: invitationOnly ? 'development' : 'production' } });
  server.stdout.on('data', b => { if (b.toString().includes('Ready in')) ready = true; });
  server.stderr.on('data', b => { serverDiagnostics = (serverDiagnostics + b.toString()).slice(-1500); });
  for (let i = 0; i < 120 && !ready; i++) {
    assert.equal(server.exitCode, null);
    try {
      const response = await fetch(base + '/api/admin/users', { signal: AbortSignal.timeout(1500) });
      ready = response.status === 401;
    } catch { /* The development server is still starting. */ }
    if (!ready) await delay(250);
  }
  assert.ok(ready);
  const api = (route, method = 'GET', body, cookie = '', origin = base) => fetch(base + route, { method, redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { Origin: origin, 'Content-Type': 'application/json', cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const login = (username, password) => api('/api/auth/sign-in/username', 'POST', { username, password });
  const cookieOf = response => response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  stage = 'administrator authorization';
  const signedIn = await login('dashboard-admin', password); assert.equal(signedIn.status, 200); const cookie = cookieOf(signedIn);
  assert.equal((await api('/api/admin/users')).status, 401);
  assert.equal((await api('/api/admin/users/' + admin.id, 'PATCH', { action: 'disable' }, cookie)).status, 409);
  assert.equal((await api('/api/admin/users/' + admin.id, 'PATCH', { action: 'reset-password', newPassword: randomPassword() }, cookie)).status, 409);
  const protectedAdmin = await db.collection('users').findOne({ userId: 'dashboard-admin' }); assert.equal(protectedAdmin.sessionVersion, 1); assert.equal(protectedAdmin.mustChangePassword, false);
  assert.equal((await api('/api/admin/users/' + admin.id, 'PATCH', { action: 'reset-password', newPassword: randomPassword() }, cookie, 'https://foreign.invalid')).status, 403);
  if (invitationOnly) {
    stage = 'failed invitation after successful account creation';
    const created = await api('/api/admin/users', 'POST', {
      userId: 'invitation-member', fullName: 'Invitation Member', email: 'invitation@example.invalid',
    }, cookie);
    assert.equal(created.status, 201);
    const member = await created.json();
    assert.equal(member.temporaryPassword, undefined);
    assert.equal(member.role, 'user');
    assert.equal(member.invitationStatus, 'email_failed');
    const memberId = new (require('mongodb').ObjectId)(member.id);
    const countBeforeRetry = await db.collection('users').countDocuments({ _id: memberId });
    assert.equal(countBeforeRetry, 1);
    let record = await db.collection('users').findOne({ _id: memberId });
    assert.equal(record.role, 'user');
    assert.equal(record.email, 'invitation@example.invalid');
    assert.equal(record.invitation.status, 'email_failed');
    assert.equal(record.mustChangePassword, true);

    stage = 'retry invitation without duplicate account';
    const resent = await api(`/api/admin/users/${member.id}`, 'PATCH', { action: 'retry-user-invitation' }, cookie);
    assert.equal(resent.status, 200);
    assert.equal((await resent.json()).emailStatus, 'sent');
    assert.equal(await db.collection('users').countDocuments({ _id: memberId }), 1);
    record = await db.collection('users').findOne({ _id: memberId });
    assert.equal(record.invitation.status, 'sent');
    const verification = await db.collection('verification').findOne(
      { value: member.id, identifier: /^reset-password:/ },
      { sort: { expiresAt: -1 } },
    );
    assert.ok(verification);
    const setupToken = verification.identifier.slice('reset-password:'.length);
    assert.equal(crypto.createHash('sha256').update(setupToken).digest('hex'), record.invitation.tokenHash);
    assert.ok(verification.expiresAt.getTime() <= Date.now() + 30 * 60 * 1000);
    assert.ok(verification.expiresAt.getTime() > Date.now() + 29 * 60 * 1000);

    stage = 'single-use setup and subsequent login';
    const setupPassword = randomPassword();
    const completed = await api('/api/account/password-reset/complete', 'POST', { token: setupToken, newPassword: setupPassword });
    assert.equal(completed.status, 200);
    record = await db.collection('users').findOne({ _id: memberId });
    assert.equal(record.invitation.status, 'completed');
    assert.equal(record.mustChangePassword, false);
    assert.equal((await api('/api/account/password-reset/complete', 'POST', { token: setupToken, newPassword: randomPassword() })).status, 400);
    const signedInMember = await login('invitation-member', setupPassword);
    assert.equal(signedInMember.status, 200);
    assert.equal((await signedInMember.clone().json()).role, 'user');
    const memberCookie = cookieOf(signedInMember);
    assert.equal((await api('/account', 'GET', undefined, memberCookie)).status, 200);
    assert.equal((await api('/admin/users', 'GET', undefined, memberCookie)).status, 404);
    assert.equal((await api('/api/admin/users', 'GET', undefined, memberCookie)).status, 403);
    assert.equal((await api('/api/admin/users', 'POST', {
      userId: 'forbidden-admin', fullName: 'Forbidden Administrator', email: 'forbidden-admin@example.invalid', role: 'admin',
    }, memberCookie)).status, 403);
    assert.equal((await api(`/api/admin/users/${member.id}`, 'PATCH', { action: 'retry-user-invitation' }, memberCookie)).status, 403);
    const members = await (await api('/api/admin/users', 'GET', undefined, cookie)).json();
    assert.ok(members.users.some(user => user.id === member.id && user.role === 'user'));

    stage = 'authorized administrator role creation';
    assert.equal((await api('/api/admin/users', 'POST', {
      userId: 'invalid-role', fullName: 'Invalid Role', email: 'invalid-role@example.invalid', role: 'superadmin',
    }, cookie)).status, 400);
    const createdAdmin = await api('/api/admin/users', 'POST', {
      userId: 'invited-admin', fullName: 'Invited Administrator', email: 'invited-admin@example.invalid', role: 'admin',
    }, cookie);
    assert.equal(createdAdmin.status, 201);
    const invitedAdmin = await createdAdmin.json();
    assert.equal((await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(invitedAdmin.id) })).role, 'admin');
    assert.equal((await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(admin.id) })).role, 'admin');

    stage = 'duplicate invitation suppression';
    const duplicate = await api(`/api/admin/users/${member.id}`, 'PATCH', { action: 'retry-user-invitation' }, cookie);
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).emailStatus, 'already-sent');
    assert.equal(await db.collection('users').countDocuments({ _id: memberId }), 1);
    console.log('PASS: invitation recipient/sender/template, create despite delivery failure, retry, token expiry/single use, password setup, login and duplicate-account suppression.');
    return;
  }
  stage = 'create and edit';
  const created = await api('/api/admin/users', 'POST', { userId: 'dashboard-member', fullName: 'Original Name', email: 'member@example.invalid', role: 'user' }, cookie);
  assert.equal(created.status, 201); const member = await created.json();
  assert.equal(member.temporaryPassword, undefined);
  const action = (body, auth = cookie) => api('/api/admin/users/' + member.id, 'PATCH', body, auth);
  assert.equal((await action({ action: 'edit', fullName: 'Updated Name', email: 'updated@example.invalid', role: 'admin', userId: 'tampered' })).status, 200);
  const { ObjectId } = require('mongodb'), id = new ObjectId(member.id);
  let record = await db.collection('users').findOne({ _id: id }); assert.equal(record.role, 'user'); assert.equal(record.userId, 'dashboard-member'); assert.equal(record.name, 'Updated Name');
  const initialPassword = randomPassword();
  assert.equal((await action({ action: 'reset-password', newPassword: initialPassword })).status, 200);
  const oldSession = await login('dashboard-member', initialPassword); assert.equal(oldSession.status, 200); const oldCookie = cookieOf(oldSession);
  stage = 'password and session protection';
  assert.equal((await action({ action: 'reset-password', newPassword: 'tiny' })).status, 400);
  const weakResponse = await action({ action: 'reset-password', newPassword: 'passwordpasswordpassword2026!' }); assert.equal(weakResponse.status, 400);
  const accountResponse = await action({ action: 'reset-password', newPassword: 'dashboard-member2026!' }); assert.equal(accountResponse.status, 400);
  const passphraseResponse = await action({ action: 'reset-password', newPassword: 'welcome timber orbit kiln heron pebble' }); assert.equal(passphraseResponse.status, 200);
  assert.equal((await login('dashboard-member', 'welcome timber orbit kiln heron pebble')).status, 200);
  const newPassword = randomPassword(); const changed = await action({ action: 'reset-password', newPassword }); assert.equal(changed.status, 200); assert.equal((await changed.json()).temporaryPassword, undefined);
  assert.equal((await login('dashboard-member', initialPassword)).status, 401);
  assert.equal(await (await api('/api/auth/get-session', 'GET', undefined, oldCookie)).json(), null);
  record = await db.collection('users').findOne({ _id: id }); assert.equal(record.mustChangePassword, true);
  const { verifyPassword } = await import('better-auth/crypto'); const credential = await db.collection('accounts').findOne({ userId: id, providerId: 'credential' }); assert.ok(await verifyPassword({ hash: credential.password, password: newPassword }));
  const nextLogin = await login('dashboard-member', newPassword); assert.equal(nextLogin.status, 200); let memberCookie = cookieOf(nextLogin);
  assert.equal((await api('/account', 'GET', undefined, memberCookie)).headers.get('location'), '/account/change-password');
  const established = randomPassword(); assert.equal((await api('/api/account/password', 'POST', { currentPassword: newPassword, newPassword: established }, memberCookie)).status, 200);
  memberCookie = cookieOf(await login('dashboard-member', established));
  assert.equal((await api('/api/admin/users', 'GET', undefined, memberCookie)).status, 403);
  for (const body of [{ action: 'edit', fullName: 'Forbidden', email: 'forbidden@example.invalid' }, { action: 'reset-password', newPassword: randomPassword() }, { action: 'disable' }, { action: 'enable' }, { action: 'revoke-sessions' }]) assert.equal((await action(body, memberCookie)).status, 403);
  assert.equal((await api('/api/admin/users', 'POST', { userId: 'forbidden', fullName: 'Forbidden', email: 'forbidden@example.invalid' }, memberCookie)).status, 403);
  assert.equal((await action({ action: 'revoke-sessions' })).status, 200); assert.equal(await (await api('/api/auth/get-session', 'GET', undefined, memberCookie)).json(), null);
  assert.equal((await action({ action: 'disable' })).status, 200); assert.equal((await login('dashboard-member', established)).status, 401);
  assert.equal((await action({ action: 'enable' })).status, 200);
  const generated = await action({ action: 'reset-password' }); assert.equal(generated.status, 200); const generatedData = await generated.json(); assert.equal(typeof generatedData.temporaryPassword, 'string');
  const { assessPassword } = require('../lib/password-policy.ts');
  assert.equal(assessPassword(generatedData.temporaryPassword, { userId: 'dashboard-member', name: 'Updated Name', email: 'updated@example.invalid' }).label, 'STRONG');
  assert.equal(assessPassword(initialPassword, { userId: 'dashboard-member', name: 'Original Name', email: 'member@example.invalid' }).label, 'STRONG');
  const listing = await (await api('/api/admin/users', 'GET', undefined, cookie)).json(); assert.ok(listing.users.every(u => !('password' in u) && !('temporaryPassword' in u)));
  console.log('PASS: create/edit, immutable identifiers/roles, strong custom and generated passwords, hash verification, forced change, session revocation, non-admin/CSRF denial and last-admin protection.');
  stage = 'browser dashboard';
  const directory = path.resolve('.test-data/user-management'); fs.mkdirSync(directory, { recursive: true });
  const port = 24900 + Math.floor(Math.random() * 500);
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + fs.mkdtempSync(path.join(directory, 'profile-')), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let target; for (let i = 0; i < 80; i++) { try { target = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json()); break; } catch { await delay(200); } }
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map(), errors = [];
  ws.onmessage = event => { const data = JSON.parse(event.data); if (data.id) { const entry = pending.get(data.id); if (entry) { clearTimeout(entry.timer); pending.delete(data.id); data.error ? entry.reject(Error('Browser command failed')) : entry.resolve(data.result); } } else if (data.method === 'Runtime.exceptionThrown') errors.push('Browser exception'); };
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => reject(Error('Browser timeout')), 20000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw Error('Browser evaluation failed'); return result.result.value; };
  const until = async expression => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await delay(100); } throw Error('UI readiness timeout'); };
  const clickText = text => evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(text)}).click()`);
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  for (const pair of cookie.split('; ')) { const index = pair.indexOf('='); await call('Network.setCookie', { name: pair.slice(0, index), value: pair.slice(index + 1), url: base, secure: pair.startsWith('__Secure-'), httpOnly: true }); }
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  stage = 'browser authenticated navigation';
  await call('Page.navigate', { url: base + '/admin/users' }); await until(`document.querySelector('table tbody tr') !== null`);
  await until(`[...document.querySelectorAll('header summary')].some(e=>e.textContent.trim()==='My Account')`);
  assert.equal(await evaluate(`document.querySelector('header a[href="/admin/users"]').textContent`), 'Manage Users');
  assert.equal(await evaluate(`document.querySelector('h1').textContent`), 'User Management'); assert.equal(await evaluate(`document.querySelector('dialog')`), null);
  stage = 'browser create modal';
  await clickText('Add User'); await until(`document.querySelector('dialog[open]') !== null`); assert.equal(await evaluate(`document.querySelectorAll('dialog input').length`), 3);
  stage = 'browser modal Escape';
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' }); await until(`document.querySelector('dialog') === null`);
  stage = 'browser password modal';
  await evaluate(`document.querySelector('table button[aria-label="Actions for dashboard-member"]').click()`); await clickText('Change Password');
  const typePassword = value => evaluate(`(()=>{const input=document.querySelector('dialog input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  for (const [value,label,color] of [['tiny','WEAK','rgb(220, 69, 69)'],['staplecinema','FAIR','rgb(237, 150, 59)'],['copper meadow','GOOD','rgb(232, 188, 71)'],['otter lantern copper meadow orbit','STRONG','rgb(39, 132, 91)']]) { await typePassword(value); await until(`document.querySelector('[role=meter]')?.getAttribute('aria-valuetext')===${JSON.stringify(label)}`); assert.equal(await evaluate(`document.querySelector('[role=meter] > div').style.backgroundColor`), color); assert.equal(await evaluate(`document.querySelector('#admin-password-strength').textContent.includes(${JSON.stringify(value)})`),false); }
  await clickText('Generate'); await until(`document.querySelector('[role=meter]')?.getAttribute('aria-valuetext')==='STRONG'`); assert.equal(await evaluate(`document.querySelector('dialog input').value.length`), 48); assert.equal(await evaluate(`document.querySelector('dialog input').type`), 'password'); await clickText('Show'); assert.equal(await evaluate(`document.querySelector('dialog input').type`), 'text'); await clickText('Hide');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true}); assert.equal(await evaluate(`document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth`),true);
  await evaluate(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copiedFixture=value;}}})`); await clickText('Copy Password'); await until(`document.querySelector('dialog').textContent.includes('Copied')`); assert.equal(await evaluate(`window.__copiedFixture===document.querySelector('dialog input').value`),true); await evaluate(`delete window.__copiedFixture`);
  await call('Page.captureScreenshot',{format:'png'}).then(r=>fs.writeFileSync(path.join(directory,'password-mobile.png'),Buffer.from(r.data,'base64'))); await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false}); await clickText('Cancel');
  console.log('PASS: all four live strength levels/colors, safe feedback, STRONG generator, Show/Hide/Copy and mobile password modal.');
  await call('Page.captureScreenshot', { format: 'png' }).then(r => fs.writeFileSync(path.join(directory, 'desktop.png'), Buffer.from(r.data, 'base64')));
  stage = 'browser mobile';
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('table')).display`), 'none'); assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
  assert.equal(await evaluate(`document.querySelectorAll('article').length`), 2);
  await clickText('Disabled'); assert.equal(await evaluate(`document.body.textContent.includes('No users found')`), true); await clickText('All users');
  await call('Page.captureScreenshot', { format: 'png' }).then(r => fs.writeFileSync(path.join(directory, 'mobile.png'), Buffer.from(r.data, 'base64')));
  assert.deepEqual(errors, []);
  console.log('PASS: desktop table, mobile cards without overflow, creation dialog/Escape, password generation/show/hide, status filtering and no browser exceptions. Screenshots in .test-data/user-management.');
  stage = 'own-password navigation';
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.querySelector('table button[aria-label="Actions for dashboard-admin"]').click()`); await clickText('Change Password');
  await until(`location.pathname==='/account/change-password'&&document.querySelector('input[name="currentPassword"]')!==null`);
  stage = 'administrator invitation and password gate';
  const other = await api('/api/admin/users', 'POST', { userId: 'temporary-admin', fullName: 'Temporary Admin', email: 'temporary@example.invalid', role: 'admin' }, cookie); assert.equal(other.status, 201);
  const otherData = await other.json(); assert.equal(otherData.temporaryPassword, undefined);
  const initialAdminPassword = await api('/api/admin/users/' + otherData.id, 'PATCH', { action: 'reset-password' }, cookie);
  assert.equal(initialAdminPassword.status, 200); const initialAdminCredential = await initialAdminPassword.json();
  const firstAdminLogin = await login('temporary-admin', initialAdminCredential.temporaryPassword); assert.equal(firstAdminLogin.status, 200); const temporaryCookie = cookieOf(firstAdminLogin);
  for (const route of ['/account', '/admin/users']) { const page = await api(route, 'GET', undefined, temporaryCookie); assert.equal(new URL(page.headers.get('location'), base).pathname, '/account/change-password'); }
  assert.equal((await api('/account/change-password', 'GET', undefined, temporaryCookie)).status, 200);
  assert.equal((await api('/api/admin/users', 'GET', undefined, temporaryCookie)).status, 401);
  assert.equal((await api('/api/account/password', 'POST', { currentPassword: initialAdminCredential.temporaryPassword, newPassword: 'TemporaryAdmin2026!' }, temporaryCookie)).status, 400);
  const finalPassword = randomPassword(); assert.equal((await api('/api/account/password', 'POST', { currentPassword: initialAdminCredential.temporaryPassword, newPassword: finalPassword }, temporaryCookie)).status, 200);
  assert.equal(await (await api('/api/auth/get-session', 'GET', undefined, temporaryCookie)).json(), null);
  const establishedAdmin = await login('temporary-admin', finalPassword); assert.equal(establishedAdmin.status, 200); const establishedCookie = cookieOf(establishedAdmin);
  for (const route of ['/account', '/admin/users', '/api/admin/users']) assert.equal((await api(route, 'GET', undefined, establishedCookie)).status, 200);
  assert.equal(new URL((await api('/login', 'GET', undefined, establishedCookie)).headers.get('location'), base).pathname, '/account');
  for (const route of ['/api/auth/sign-up/email', '/api/auth/sign-up/username', '/api/auth/request-password-reset']) assert.equal((await api(route, 'POST', {})).status, 403);
  console.log('PASS: navbar recognizes server-authorized admin; self-reset blocked without changing credentials; own-password UI uses current-password flow; forced-change admin signs in, changes password, regains private access without redirect loops; public signup remains blocked.');
})().catch(error => { const location = error.stack?.split('\n')[1]?.trim() || 'check failed'; const detail = typeof error.message === 'string' ? error.message.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]').replace(/\bre_[A-Za-z0-9_-]+\b/g, '[redacted]').replace(/token[=:]\s*[^&\s"'<>]+/gi, 'token=[redacted]').replace(/[\r\n\t]+/g, ' ').slice(0, 200) : 'check failed'; const diagnostics = serverDiagnostics.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]').replace(/\bre_[A-Za-z0-9_-]+\b/g, '[redacted]').replace(/token[=:]\s*[^&\s"'<>]+/gi, 'token=[redacted]').replace(/[\r\n\t]+/g, ' ').slice(-500); console.error('FAIL at ' + stage + ' (' + error.name + '; ' + location + '; ' + detail + (diagnostics ? '; ' + diagnostics : '') + '). No credentials printed.'); process.exitCode = 1; }).finally(async () => { if (ws) ws.close(); if (chrome) chrome.kill(); if (server && server.exitCode === null) { const stopped = new Promise(r => server.once('exit', r)); server.kill(); await stopped; } if (client) await client.close(); if (repl) await repl.stop(); });
