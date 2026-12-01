// Run after npm run build. Uses an isolated MongoDB and a fresh Chromium profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { MongoClient, ObjectId } = require('mongodb');
const sharp = require('sharp');
require('./auth-loader.cjs');

const base = 'http://localhost:3357';
const catalogue = '/api/design-catalogue';
const database = 'dcorhome_design_catalogue_test';
const output = path.resolve('.test-data/design-catalogue');
const password = randomBytes(24).toString('base64url');
const secondPassword = randomBytes(24).toString('base64url');
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let mongo, client, server, browser, socket, stage = 'start isolated database';

async function waitFor(task, label, tries = 250) {
  for (let i = 0; i < tries; i++) {
    if (await task()) return;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

function api(route, { method = 'GET', body, cookie, origin = base } = {}) {
  return fetch(base + route, {
    method, redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function login(username, secret) {
  const response = await api('/api/auth/sign-in/username', { method: 'POST', body: { username, password: secret } });
  assert.equal(response.status, 200);
  return response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
}

async function launchBrowser(profile) {
  const executable = [
    process.env.DCORHOME_TEST_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find(file => file && fs.existsSync(file));
  assert.ok(executable, 'Install Chrome or Edge or set DCORHOME_TEST_BROWSER.');
  const port = 23000 + Math.floor(Math.random() * 7000);
  browser = spawn(executable, [
    '--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let startupError;
  browser.on('error', error => { startupError = error; });
  let target;
  await waitFor(async () => {
    if (startupError) throw startupError;
    try {
      target = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(response => response.json());
      return target.webSocketDebuggerUrl;
    } catch { return false; }
  }, 'browser debugging endpoint');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  return socket;
}

async function checkPdf(call, evaluate, count, filename) {
  const link = 'document.querySelector("dialog[open] a[download]")';
  await waitFor(() => evaluate('!!' + link), 'PDF download link');
  assert.equal(await evaluate(link + '.download'), filename);
  assert.match(await evaluate('document.querySelector("dialog[open] a[target=_blank]").textContent'), /Open \/ Print PDF/);
  await evaluate('Array.from(document.querySelectorAll("dialog[open] button")).find(button => button.textContent === "Next").click()');
  await waitFor(() => evaluate('Array.from(document.querySelectorAll("dialog[open] img")).some(image => image.alt === "Catalogue page 2" && image.naturalWidth === 1600)'), 'second PDF preview page');
  const target = path.join(output, filename);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output });
  await evaluate(link + '.click()');
  await waitFor(() => fs.existsSync(target), 'downloaded PDF');
  const pdf = fs.readFileSync(target);
  const raw = pdf.toString('latin1');
  assert.ok(raw.startsWith('%PDF-'));
  assert.match(raw, /\/MediaBox \[0 0 595\.\d+ 841\.\d+\]/);
  assert.equal([...raw.matchAll(/\/Type \/Page\b/g)].length, count);
  assert.match(raw, /\/Count \d+/);
  const streams = [...raw.matchAll(/\/Filter \/DCTDecode\s*>>\s*stream\r?\n/g)];
  assert.equal(streams.length, count);
  for (const [index, marker] of streams.entries()) {
    const start = marker.index + marker[0].length;
    const end = pdf.indexOf(Buffer.from([0xff, 0xd9]), start);
    assert.ok(end > start);
    const bytes = pdf.subarray(start, end + 2);
    const image = await sharp(bytes).metadata();
    assert.equal(image.width, 1600);
    assert.equal(image.height, 2263);
    if (filename === 'atelier-complete.pdf') await sharp(bytes).resize(690).png().toFile(path.join(output, `page-${index + 1}.png`));
  }
  await evaluate('Array.from(document.querySelectorAll("dialog[open] button")).find(button => button.textContent === "Back to Export").click()');
}

async function run() {
  fs.mkdirSync(output, { recursive: true });
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('node_modules/.cache/mongodb-memory-server');
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' }, binary: { version: '7.0.24' } });
  const uri = mongo.getUri(database);
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  const env = {
    ...process.env, SITE_URL: base, BETTER_AUTH_URL: base, MONGODB_URI: uri, MONGODB_DB: database, ALLOW_LOCAL_HTTP: 'true',
    VERCEL: '1', BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), SESSION_SECRET: randomBytes(32).toString('hex'),
    DCORHOME_AI_ENABLED: 'false', OPENAI_API_KEY: '', RESEND_API_KEY: '',
  };
  const { hashPassword } = await import('better-auth/crypto');
  client = await new MongoClient(uri).connect();
  const db = client.db(database);
  for (const [username, secret] of [['catalogue-owner', password], ['catalogue-other', secondPassword]]) {
    const id = new ObjectId();
    const at = new Date();
    await db.collection('users').insertOne({
      _id: id, userId: username, normalizedUserId: username, email: username + '@example.invalid', name: username,
      role: 'admin', status: 'active', mustChangePassword: false, sessionVersion: 1, createdAt: at, updatedAt: at,
    });
    await db.collection('accounts').insertOne({
      _id: new ObjectId(), userId: id, accountId: id.toHexString(), providerId: 'credential',
      password: await hashPassword(secret), createdAt: at, updatedAt: at,
    });
  }
  stage = 'start production build';
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3357'], {
    env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs += chunk; });
  await waitFor(async () => {
    if (server.exitCode !== null) throw Error(logs.slice(-1200));
    try { return (await api(catalogue)).status === 401; } catch { return false; }
  }, 'production server');

  stage = 'browser login and Studio save';
  await launchBrowser(fs.mkdtempSync(path.join(output, 'profile-')));
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Browser timeout: ' + method)); }, 25000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(Error(message.error.message));
      else request.resolve(message.result);
    } else if (message.method === 'Page.javascriptDialogOpening') {
      void call('Page.handleJavaScriptDialog', { accept: true });
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  };
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Browser evaluation failed.');
    return result.result.value;
  }
  const until = async (expression, label) => {
    try { await waitFor(() => evaluate('Boolean(' + expression + ')'), label); }
    catch (error) {
      const context = await evaluate('({path: location.pathname, notice: document.querySelector("[role=alert]")?.textContent, render: document.querySelector("[data-render-state]")?.dataset.renderState, dialog: document.querySelector("dialog[open]")?.innerText.slice(0, 350)})');
      throw Error(error.message + ' ' + JSON.stringify(context) + (errors.length ? ' Browser exceptions: ' + errors.join(', ') : ''));
    }
  };
  const top = 'Array.from(document.querySelectorAll("dialog[open]")).at(-1)';
  const button = (text, root = 'document') => evaluate(`Array.from((${root}).querySelectorAll("button")).find(button => button.textContent.trim() === ${JSON.stringify(text)})?.click()`);
  const fill = (selector, value) => evaluate(`(() => {
    const target = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), 'value').set.call(target, ${JSON.stringify(value)});
    target.dispatchEvent(new Event(target.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  })()`);
  const visit = async route => {
    await call('Page.navigate', { url: base + route });
    await until(`location.href === ${JSON.stringify(base + route)} && document.readyState === "complete"`, route);
    await delay(350);
  };
  const openDialog = text => until(`(${top})?.querySelector("h2")?.textContent === ${JSON.stringify(text)}`, text);
  const normal = 'document.querySelector("main") || document';
  const area = 'Array.from(document.querySelectorAll("section")).find(section => section.querySelector("h2")?.textContent === "Design Catalogue")';
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['https://fonts.googleapis.com/*', 'https://fonts.gstatic.com/*'] });
  await visit('/admin/login?returnTo=studio');
  await fill('input[name=userId]', 'catalogue-owner');
  await fill('input[name=password]', password);
  await button('SIGN IN');
  await until('location.pathname === "/studio"', 'successful sign-in redirect');
  await visit('/studio?trackWidth=180&curtainDrop=240&measurementUnit=cm');
  await until('document.querySelector("[data-render-state=ready]")', 'signed-in Studio preview');
  await evaluate('document.querySelector("[data-studio-step=sheer]").click(); document.querySelector("[data-material-id=library-sheer-plain-voile]").click()');
  await until('document.querySelector("[data-render-state=ready]") && JSON.parse(localStorage.getItem("dcorhome-visualizer-v1")).photoCustomized', 'customized preview');
  await button('Add to Catalogue', normal);
  await openDialog('Add Design');
  await fill('dialog[open] input', 'Champagne Study');
  await fill('dialog[open] textarea', 'Warm layers for the reception room.');
  await button('Save Design', top);
  await until('document.body.innerText.includes("Design saved to your catalogue.")', 'save confirmation');
  await button('Save on this device', normal);
  await until('document.body.innerText.includes("Your design is saved on this device.")', 'device-saved design');

  stage = 'persistence and user access restrictions';
  const owner = await login('catalogue-owner', password);
  const other = await login('catalogue-other', secondPassword);
  const [item] = await (await api(catalogue, { cookie: owner })).json();
  assert.equal(item.name, 'Champagne Study');
  assert.equal(item.description, 'Warm layers for the reception room.');
  assert.ok(item.fabrics.some(fabric => fabric.image && fabric.shade && fabric.pattern));
  assert.equal(item.details.find(detail => detail.label === 'Measurements')?.value, 'Track 180 cm · Drop 240 cm');
  assert.deepEqual(await (await api(catalogue, { cookie: other })).json(), []);
  for (const endpoint of ['/' + item.id, '/' + item.id + '/image', '/' + item.id + '/image?thumbnail=1']) {
    assert.equal((await api(catalogue + endpoint, { cookie: other })).status, 404);
    assert.equal((await api(catalogue + endpoint)).status, 401);
  }
  const preview = await api(catalogue + '/' + item.id + '/image', { cookie: owner });
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
  assert.match(preview.headers.get('cache-control'), /private, no-store/);
  assert.ok((await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).width >= 1000);
  const edit = { name: 'Another name', revision: item.revision };
  assert.equal((await api(catalogue + '/' + item.id, { method: 'PATCH', body: edit, cookie: other })).status, 404);
  assert.equal((await api(catalogue + '/' + item.id, { method: 'DELETE', body: edit, cookie: other })).status, 404);
  assert.equal((await api(catalogue, { method: 'POST', body: { ...edit, copyId: item.id }, cookie: other })).status, 404);
  assert.equal((await api(catalogue + '/' + item.id, { method: 'PATCH', body: edit, cookie: owner, origin: 'http://example.invalid' })).status, 403);
  const configuration = await (await api(catalogue + '/' + item.id, { cookie: owner })).json();
  assert.equal(configuration.design.photoCustomized, true);
  const draft = { ...configuration.design, sheer: { ...configuration.design.sheer, enabled: false }, sheerOptOut: true };
  const createdDraft = await api('/api/admin/drafts', {
    method: 'POST', cookie: owner, body: { kind: 'design', id: 'catalogue-draft-fixture', name: 'Daylight Study', payload: draft, revision: 0 },
  });
  assert.equal(createdDraft.status, 200);

  stage = 'empty state, searching, adding from saved designs and mobile layout';
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await visit('/admin/designs');
  await until(`(${area})?.innerText.includes("Champagne Study")`, 'persisted design after navigation');
  await button('Export Designs', area);
  await openDialog('Export Designs');
  assert.equal(await evaluate(`Array.from((${top}).querySelectorAll("button")).find(button => button.textContent.trim() === "Export Selected").disabled`), true);
  await button('Add Design', top);
  await openDialog('Add Design');
  await until('document.querySelectorAll("dialog[open] select option").length >= 4', 'available current, on-device and draft designs');
  const deviceId = await evaluate('Array.from(document.querySelectorAll("dialog[open] select option")).find(option => option.value.startsWith("local:")).value');
  await fill('dialog[open] select', deviceId);
  await button('Save Design', top);
  await until(`(${top})?.innerText.includes("already in your catalogue") && (${top}).innerText.includes("1 selected")`, 'deduplication and selection');
  await fill('dialog[open] input[placeholder="Search designs"]', 'nothing matches');
  assert.match(await evaluate(`(${top}).innerText`), /1 selected/);
  await button('Deselect All', top);
  assert.match(await evaluate(`(${top}).innerText`), /0 selected/);
  await button('Add Design', top);
  await openDialog('Add Design');
  await until('Array.from(document.querySelectorAll("dialog[open] option")).some(option => option.value === "draft:catalogue-draft-fixture")', 'existing administrator draft');
  await fill('dialog[open] select', 'draft:catalogue-draft-fixture');
  await button('Save Design', top);
  await until(`(${top})?.innerText.includes("Design saved to your catalogue.") && (${top}).innerText.includes("Daylight Study")`, 'newly saved draft in open export modal');
  assert.match(await evaluate(`(${top}).innerText`), /1 selected/);
  assert.equal(await evaluate(`(${top}).scrollWidth <= (${top}).clientWidth && document.documentElement.scrollWidth <= innerWidth`), true);
  const mobile = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'export-mobile.png'), Buffer.from(mobile.data, 'base64'));
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  stage = 'single and multi-design PDF downloads';
  await fill('dialog[open] label input:not([placeholder]):not([type=checkbox])', 'Atelier Single');
  await button('Export Selected', top);
  await checkPdf(call, evaluate, 2, 'atelier-single.pdf');
  await button('Select All', top);
  await fill('dialog[open] label input:not([placeholder]):not([type=checkbox])', 'Atelier Selection');
  await button('Export Selected', top);
  await checkPdf(call, evaluate, 3, 'atelier-selection.pdf');
  await button('Cancel', top);

  stage = 'edit, preview, duplicate and export entire catalogue';
  const card = 'Array.from(document.querySelectorAll("article")).find(item => item.textContent.includes("Champagne Study"))';
  await button('Edit', card);
  await openDialog('Edit Design');
  await fill('dialog[open] input', 'Champagne Atelier');
  await fill('dialog[open] textarea', 'Revised reception room description.');
  await button('Save Design', top);
  await until(`(${area}).innerText.includes("Champagne Atelier") && (${area}).innerText.includes("Revised reception room description.")`, 'edited design');
  const renamed = card.replace('Champagne Study', 'Champagne Atelier');
  await button('Preview', renamed);
  await until('document.querySelector("dialog[open] img")?.naturalWidth >= 1000', 'saved preview image');
  await button('Close', top);
  await button('Duplicate', renamed);
  await openDialog('Duplicate Design');
  await button('Save Copy', top);
  await until(`(${area}).innerText.includes("Champagne Atelier (copy)")`, 'copied design');
  await button('Export Designs', area);
  await openDialog('Export Designs');
  await fill('dialog[open] label input:not([placeholder]):not([type=checkbox])', 'Atelier Complete');
  await button('Export All', top);
  await checkPdf(call, evaluate, 4, 'atelier-complete.pdf');
  await button('Cancel', top);
  const copy = card.replace('Champagne Study', 'Champagne Atelier (copy)');
  await button('Remove', copy);
  await until(`!(${area}).innerText.includes("Champagne Atelier (copy)")`, 'confirmed removal');
  await visit('/designs');
  await until(`(${area})?.innerText.includes("Champagne Atelier") && (${area}).innerText.includes("Daylight Study")`, 'public saved designs page shows account catalogue');
  assert.equal(await evaluate(`(${area}).innerText.includes("Champagne Atelier (copy)")`), false);
  assert.deepEqual(errors, []);

  stage = 'signed-in empty export modal';
  await call('Network.clearBrowserCookies');
  await visit('/admin/login?returnTo=designs');
  await fill('input[name=userId]', 'catalogue-other');
  await fill('input[name=password]', secondPassword);
  await button('SIGN IN');
  await until('location.pathname === "/designs" && document.body.innerText.includes("No designs added to your catalogue yet.")', 'isolated empty catalogue');
  await button('Export Designs', area);
  await openDialog('Export Designs');
  assert.match(await evaluate(`(${top}).innerText`), /No designs added to your catalogue yet\./);
  await button('Add Design', top);
  await openDialog('Add Design');
  console.log('PASS: Studio save, account isolation, persistence after relogin/navigation, device deduplication, admin draft import, modal selection/search, mobile layout, edit/duplicate/remove and A4 PDF downloads for single, selected and all designs.');
}

run().catch(error => {
  console.error('FAIL at ' + stage + ': ' + String(error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g, '[redacted]'));
  process.exitCode = 1;
}).finally(async () => {
  socket?.close();
  browser?.kill();
  if (server && server.exitCode === null) {
    const closed = new Promise(resolve => server.once('exit', resolve));
    server.kill();
    await closed;
  }
  if (client) await client.close();
  if (mongo) await mongo.stop();
});
