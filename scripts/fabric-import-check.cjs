// Run after npm run build. The browser and database are isolated fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { MongoClient, ObjectId } = require('mongodb');
const { Workbook } = require('exceljs');
const sharp = require('sharp');
require('./auth-loader.cjs');
const { detectFabricColumns, mapFabricRows } = require('../lib/fabric-import.ts');

const base = 'http://localhost:3358';
const dbName = 'dcorhome_fabric_import_test';
const endpoint = '/api/admin/fabric-import';
const output = path.resolve('.test-data/fabric-import');
const username = 'fabric-import-fixture';
const password = randomBytes(24).toString('base64url');
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let mongo, client, server, browser, socket, cookie;
let stage = 'isolated infrastructure';

async function waitFor(condition, description, tries = 180) {
  for (let attempt = 0; attempt < tries; attempt++) {
    if (await condition()) return;
    await delay(125);
  }
  throw Error('Timed out waiting for ' + description);
}

function api(route, { method = 'GET', body, anonymous = false, raw = false, origin = base } = {}) {
  return fetch(base + route, {
    method, redirect: 'manual', signal: AbortSignal.timeout(25000),
    headers: { origin, ...(cookie && !anonymous ? { cookie } : {}), ...(body && !raw ? { 'Content-Type': 'application/json' } : {}) },
    body: body && (raw ? body : JSON.stringify(body)),
  });
}

async function json(response, status = 200) {
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data).slice(0, 300));
  return data;
}

function fixture(id, name = id) {
  return { id, slug: id, name, category: 'Linen', categoryId: 'linen', description: 'Fixture only', source: 'demo',
    usage: ['main'], compatibleHeadingStyles: ['Wave Pleat'], images: [],
    colors: [{ id: 'ivory', name: 'Ivory', colorCode: 'IV', family: 'White', hexPreview: '#ECE4CE', available: null }] };
}

async function launchBrowser() {
  const executable = [process.env.DCORHOME_TEST_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
    .find(file => file && fs.existsSync(file));
  assert.ok(executable, 'Install Edge or Chrome or set DCORHOME_TEST_BROWSER.');
  const port = 23000 + Math.floor(Math.random() * 6000);
  browser = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + fs.mkdtempSync(path.join(output, 'profile-')), 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let launchError, target;
  browser.on('error', error => { launchError = error; });
  await waitFor(async () => {
    if (launchError) throw launchError;
    try {
      target = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(response => response.json());
      return target.webSocketDebuggerUrl;
    } catch { return false; }
  }, 'browser process');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let sequence = 0;
  const pending = new Map(), errors = [];
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => { pending.delete(id); reject(Error('Browser timeout: ' + method)); }, 25000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const item = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(item.timeout);
      if (message.error) item.reject(Error(message.error.message));
      else item.resolve(message.result);
    } else if (message.method === 'Page.javascriptDialogOpening') void call('Page.handleJavaScriptDialog', { accept: true });
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  };
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Browser evaluation failed.');
    return result.result.value;
  };
  const until = async (expression, label) => {
    try { await waitFor(() => evaluate('Boolean(' + expression + ')'), label); }
    catch (error) { throw Error(error.message + ' ' + await evaluate('document.body.innerText.slice(-800)')); }
  };
  const button = async (text, root = 'document') => {
    const action = 'Array.from((' + root + ')?.querySelectorAll("button") || []).find(button => button.textContent.trim() === ' + JSON.stringify(text) + ')';
    await until(action + ' && !(' + action + ').disabled', text + ' to be enabled');
    await evaluate(action + '.click()');
  };
  const fill = (selector, value, root = 'document') => evaluate('(() => {' +
    'const target=(' + root + ')?.querySelector(' + JSON.stringify(selector) + ');' +
    'if(!target)throw Error("Missing editor field " + ' + JSON.stringify(selector + ' in ' + root) + ');' +
    'Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target),"value").set.call(target,' + JSON.stringify(value) + ');' +
    'target.dispatchEvent(new Event(target.tagName === "SELECT" ? "change" : "input",{bubbles:true}));})()');
  const upload = async (selector, ...files) => {
    const { root } = await call('DOM.getDocument');
    const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector });
    assert.ok(nodeId, selector);
    await call('DOM.setFileInputFiles', { nodeId, files });
  };
  const visit = async route => {
    await call('Page.navigate', { url: base + route });
    await until('location.pathname === ' + JSON.stringify(route) + ' && document.readyState === "complete"', route);
    await delay(300);
  };
  await call('Page.enable');
  await call('Runtime.enable');
  await call('DOM.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['https://fonts.googleapis.com/*', 'https://fonts.gstatic.com/*'] });
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output });
  return { call, button, fill, errors, evaluate, until, upload, visit };
}

async function run() {
  fs.mkdirSync(output, { recursive: true });
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('node_modules/.cache/mongodb-memory-server');
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' }, binary: { version: '7.0.24' } });
  const uri = mongo.getUri(dbName);
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  const env = { ...process.env, SITE_URL: base, BETTER_AUTH_URL: base, MONGODB_URI: uri, MONGODB_DB: dbName,
    VERCEL: '1', ALLOW_LOCAL_HTTP: 'true', BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), SESSION_SECRET: randomBytes(32).toString('hex'),
    FABRIC_IMPORT_MAX_ROWS: '30', FABRIC_IMPORT_MAX_BYTES: '1000000', DCORHOME_AI_ENABLED: 'false', RESEND_API_KEY: '' };
  client = await new MongoClient(uri).connect();
  const db = client.db(dbName);
  const { hashPassword } = await import('better-auth/crypto');
  const user = new ObjectId(), at = new Date();
  await db.collection('users').insertOne({ _id: user, userId: username, normalizedUserId: username, email: username + '@example.invalid',
    name: username, role: 'admin', status: 'active', mustChangePassword: false, sessionVersion: 1, createdAt: at, updatedAt: at });
  await db.collection('accounts').insertOne({ _id: new ObjectId(), userId: user, accountId: user.toHexString(), providerId: 'credential',
    password: await hashPassword(password), createdAt: at, updatedAt: at });
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3358'], {
    env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const output of [server.stdout, server.stderr]) output.on('data', bytes => { logs += bytes; });
  await waitFor(async () => {
    if (server.exitCode !== null) throw Error(logs.slice(-1200));
    try { return (await api(endpoint)).status === 401; } catch { return false; }
  }, 'production server');

  stage = 'authorization, limits, template and spreadsheet safety';
  for (const action of ['template', 'validate', 'save', 'report', 'parse']) {
    assert.equal((await api(endpoint + '?action=' + action, { method: action === 'template' ? 'GET' : 'POST', body: action === 'template' ? undefined : {} })).status, 401);
  }
  const login = await api('/api/auth/sign-in/username', { method: 'POST', body: { username, password } });
  assert.equal(login.status, 200);
  cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  assert.deepEqual(await json(await api(endpoint)), { maxBytes: 1000000, rows: 30 });
  const templateResponse = await api(endpoint + '?action=template');
  assert.equal(templateResponse.status, 200);
  assert.match(templateResponse.headers.get('content-disposition'), /dcorhome-fabric-import\.xlsx/);
  const template = Buffer.from(await templateResponse.arrayBuffer());
  const book = new Workbook();
  await book.xlsx.load(template);
  assert.ok(book.getWorksheet('Instructions'));
  assert.ok(book.getWorksheet('Fabrics').getRow(1).values.includes('Shade Variant SKU'));
  assert.ok(book.getWorksheet('Fabrics').getRow(1).values.includes('Custom Properties'));
  const parse = (body, extension = 'xlsx') => api(endpoint + '?action=parse&extension=' + extension, { method: 'POST', body, raw: true });
  assert.equal((await json(await parse(template))).rows.length, 1);
  assert.equal((await parse(Buffer.from('bad ZIP'))).status, 400);
  assert.equal((await parse(Buffer.alloc(1_000_001), 'csv')).status, 413);
  assert.equal((await parse(Buffer.from('Name\n' + Array.from({ length: 31 }, (_, i) => 'Row ' + i).join('\n')), 'csv')).status, 413);
  assert.equal((await api(endpoint + '?action=save', { method: 'POST', body: {}, origin: 'http://example.invalid' })).status, 403);
  const formulaBook = new Workbook();
  const formula = formulaBook.addWorksheet('Fabrics');
  formula.addRow(['Name']);
  formula.addRow([{ formula: 'A1', result: 'cached data' }]);
  assert.deepEqual((await json(await parse(await formulaBook.xlsx.writeBuffer()))).rows[0].cells[0], { formula: true });

  stage = 'browser single CSV, existing editor and draft save';
  const { call, button, fill, evaluate, until, upload, visit, errors } = await launchBrowser();
  await visit('/admin/login');
  await fill('input[name=userId]', username);
  await fill('input[name=password]', password);
  await button('SIGN IN');
  await until('location.pathname === "/admin"', 'sign-in redirect');
  await visit('/admin/fabrics');
  await button('Add Fabric');
  await until('document.querySelector("form h2")?.textContent === "Add Fabric"', 'manual fabric form');
  const field = name => 'Array.from(document.querySelectorAll("form label")).find(label => label.firstChild?.textContent.trim().toLowerCase() === ' + JSON.stringify(name.toLowerCase()) + ')';
  stage = 'manual fabric creation, generated shade, publishing and refresh';
  const draftCollection = db.collection('admin_content_drafts');
  const fabricForm = 'document.querySelector("form")';
  assert.equal(await evaluate('/Advanced JSON Configuration|Colour shades|Fabric Properties|Custom properties/i.test(document.querySelector("form").innerText)'), false);
  await button('Save', fabricForm);
  await until('document.activeElement?.closest("label")?.textContent.includes("Enter a fabric name")', 'required name focus');
  assert.equal(await evaluate('document.querySelector("dialog[open]")===null'), true);
  await fill('input', 'Manual Silk Fixture', field('Name'));
  await fill('input', 'Silk', field('Category'));
  await fill('textarea', 'Verified textured sample.', field('Description'));
  await fill('input', 'SILK-401', field('Sku'));
  await evaluate(`[...(${field('Usage')}).querySelectorAll('label')].find(label=>label.textContent.trim()==='sheer').querySelector('input').click()`);
  await button('Save', fabricForm);
  await until('document.querySelector("form").textContent.includes("Upload at least one fabric image")', 'required image message');
  const fabricImage1 = path.join(output, 'manual-view.png');
  const fabricImage2 = path.join(output, 'manual-cover.png');
  await Promise.all([
    sharp({ create: { width: 111, height: 64, channels: 3, background: '#ad3638' } }).png().toFile(fabricImage1),
    sharp({ create: { width: 222, height: 64, channels: 3, background: '#365ead' } }).png().toFile(fabricImage2),
  ]);
  await upload('input[aria-label="Select fabric images"]', fabricImage1, fabricImage2);
  await button('Set as cover');
  await evaluate(`(() => {
    const original = window.fetch;
    window.fetch = (route, options) => {
      if (route !== '/api/admin/drafts' || options?.method !== 'POST') return original(route, options);
      window.fetch = original;
      return Promise.resolve(Response.json({error:'Fixture database save failed.'}, {status:503}));
    };
  })()`);
  await button('Save', fabricForm);
  await until('document.body.innerText.includes("Fixture database save failed.")', 'fabric failure feedback');
  assert.equal(await evaluate('document.querySelector("dialog[open]")===null'), true);
  assert.equal(await draftCollection.countDocuments({ name: 'Manual Silk Fixture' }), 0);
  const pending = await db.collection('admin_fabric_draft_images').findOne({ expiresAt: { $exists: true } });
  assert.ok(pending);
  const publicImage = '/api/fabrics/images/' + pending._id;
  assert.equal((await api(publicImage, { anonymous: true })).status, 404);
  const wronglyOwned = { kind: 'fabric', editor: 'basic', id: 'wrong-image-owner', revision: 0,
    name: 'Wrong image owner', payload: { ...fixture('wrong-image-owner', 'Wrong image owner'),
      sku: 'WRONG-1', images: ['/api/admin/fabric-images/' + pending._id] } };
  assert.equal((await api('/api/admin/drafts', { method: 'POST', body: wronglyOwned, anonymous: true })).status, 401);
  assert.equal((await api('/api/admin/drafts', { method: 'POST', body: wronglyOwned, origin: 'https://example.invalid' })).status, 403);
  assert.equal((await api('/api/admin/drafts', { method: 'POST', body: wronglyOwned })).status, 400);
  assert.equal(await draftCollection.countDocuments({ id: 'wrong-image-owner' }), 0);
  await evaluate(fabricForm + '.requestSubmit(); ' + fabricForm + '.requestSubmit()');
  await until('document.querySelector("dialog[open]")?.textContent.includes("Fabric published successfully!")', 'manual fabric success popup');
  const draft = await draftCollection.findOne({ name: 'Manual Silk Fixture' });
  assert.equal(draft.payload.colors[0].id, 'fabric-colour');
  assert.equal(draft.payload.colors[0].variantSku, 'SILK-401');
  assert.equal(draft.payload.colors[0].mainImage, draft.payload.images[0]);
  assert.equal(draft.payload.colors[0].available, null);
  assert.equal(draft.payload.description, 'Verified textured sample.');
  assert.equal(draft.payload.images.length, 2);
  assert.equal(await draftCollection.countDocuments({ name: 'Manual Silk Fixture' }), 1);
  const confirmed = await json(await api('/api/admin/drafts?kind=fabric&id=' + draft.id));
  assert.match(confirmed.displayId, /^DCR-FB-\d{4,}$/);
  await until('document.querySelector("dialog[open] img")?.naturalWidth===222', 'confirmation uses the designated cover');
  await button('View Catalogue', 'document.querySelector("dialog[open]")');
  const manualCard = '[...document.querySelectorAll("article")].find(card => card.querySelector("h2")?.textContent==="Manual Silk Fixture")';
  await until(`(${manualCard})?.textContent.includes(${JSON.stringify(confirmed.displayId)})`, 'immediately visible fabric card');
  assert.equal((await api(publicImage, { anonymous: true })).status, 200);
  assert.equal((await api('/api/admin/fabric-images/' + pending._id, { anonymous: true })).status, 401);
  assert.equal((await api('/collections/' + draft.id, { anonymous: true })).status, 200);
  await visit('/collections');
  const publicCard = '[...document.querySelectorAll("[data-testid=swatch-card]")].find(card => card.textContent.includes("Manual Silk Fixture"))';
  await until(`(${publicCard})?.textContent.includes("Silk") && (${publicCard}).textContent.includes("Verified textured sample.") && (${publicCard}).querySelector("img").naturalWidth===222`, 'fresh public catalogue shows saved fabric and cover');
  await visit('/collections/' + draft.id);
  await until('document.querySelector("[data-testid=fabric-viewer] img")?.naturalWidth===222', 'public product primary image');
  await evaluate('document.querySelector(\'[aria-label="View fabric reference 2"]\').click()');
  await until('document.querySelector(\'[aria-label="Fabric photograph gallery"] button[tabindex="0"] img\')?.naturalWidth===111', 'public product additional image');

  stage = 'published fabric handoff to Design Studio';
  const previewPath = '/api/fabrics/studio?id=' + draft.id;
  const [studioRecord] = await json(await api(previewPath, { anonymous: true }));
  assert.equal(studioRecord.studioPreviews['fabric-colour'].hex, '#365ead');
  assert.equal(studioRecord.studioPreviews['fabric-colour'].texture, undefined);
  const studioConfig = 'JSON.parse(localStorage.getItem("dcorhome-visualizer-v1")||"null")';
  const studioKey = layer => JSON.stringify('published:' + layer + ':' + draft.id);
  const showStudio = async layer => {
    await evaluate('[...document.querySelectorAll("summary")].find(node=>node.textContent==="Visualize this Fabric").click()');
    await fill('[aria-label="Apply fabric to layer"]', layer);
    await button('Design Curtains With This Fabric');
    await until(`location.pathname==="/studio" && (${studioConfig})?.${layer}.materialId===${studioKey(layer)} && document.querySelector("[data-render-state=ready]")`, 'ready Studio ' + layer + ' preview');
    const chosen = await evaluate(`(${studioConfig}).${layer}`);
    assert.equal(chosen.fabricId, draft.id);
    assert.equal(chosen.variantId, 'fabric-colour');
    assert.match(await evaluate(`document.querySelector("#studio-${layer}-panel").innerText`), /Manual Silk Fixture.*SILK-401/s);
  };
  await showStudio('main');
  assert.match(await evaluate('document.querySelector("#studio-main-panel").innerText'), /Approximate colour preview/);
  const studioDesign = await evaluate(studioConfig);
  const studioImage = fs.readFileSync(fabricImage2).toString('base64');
  const savedStudio = await json(await api('/api/design-catalogue', { method: 'POST', body: { name: 'Published fabric study', design: studioDesign, image: studioImage } }), 201);
  assert.ok(savedStudio.item.fabrics.some(layer => layer.fabric === draft.name && layer.shade === 'Manual Silk Fixture'));
  await call('Page.navigate', { url: base + '/studio?catalogue=' + savedStudio.item.id });
  await until(`location.search.includes(${JSON.stringify(savedStudio.item.id)}) && document.querySelector("[data-render-state=ready]")`, 'saved published fabric design reopens');
  await evaluate('[...document.querySelectorAll("a")].find(link=>link.textContent.trim()==="Enquire About This Design").click()');
  await until('location.pathname==="/contact" && document.body.innerText.includes("SILK-401")', 'Studio enquiry retains published fabric SKU');
  const studioTexture = draft.payload.images[1];
  await draftCollection.updateOne({ _id: draft._id }, { $set: { 'publicPayload.colors.0.textureImage': studioTexture } });
  const [withTexture] = await json(await api(previewPath, { anonymous: true }));
  const textureUrl = withTexture.studioPreviews['fabric-colour'].texture;
  assert.equal(textureUrl, studioTexture.replace('/api/admin/fabric-images/', '/api/fabrics/images/'));
  await visit('/collections/' + draft.id);
  await showStudio('sheer');
  await until('document.querySelector("#studio-sheer-panel [data-material-id][aria-pressed=true]")', 'sheer material selected');
  assert.ok((await evaluate('document.querySelector("#studio-sheer-panel [data-material-id][aria-pressed=true] img").getAttribute("src")')).includes(textureUrl));
  assert.match(await evaluate('document.querySelector("#studio-sheer-panel").innerText'), /Confirm your shade and texture/);
  const sheerHandoff = await evaluate('location.href');
  await draftCollection.updateOne({ _id: draft._id }, { $set: { 'publicPayload.usage': ['main'] } });
  await call('Page.navigate', { url: sheerHandoff });
  await until('document.querySelector("[role=alert]")?.textContent.includes("selected curtain layer")', 'incompatible sheer handoff rejected');
  await draftCollection.updateOne({ _id: draft._id }, { $set: { 'publicPayload.usage': draft.payload.usage }, $unset: { 'publicPayload.colors.0.textureImage': '' } });
  await visit('/collections/' + draft.id);

  stage = 'published fabric quotation and swatch requests';
  const submitFabricEnquiry = (fabricId, variantId, consent = true) => fetch(base + '/api/enquiries', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      name: 'Fabric enquiry fixture', email: 'fixture@example.invalid', catalogueFabricId: fabricId, variantId,
      requestPurpose: 'quote', enquiryType: 'Request a Quotation', consent,
    }),
  });
  const generated = draft.publicPayload.colors[0];
  await draftCollection.updateOne({ _id: draft._id }, { $push: { 'publicPayload.colors': { $each: [
    { ...generated, id: 'unavailable', available: false },
    { ...generated, id: 'inactive', active: false },
  ] } } });
  for (const variantId of ['unknown', 'unavailable', 'inactive', '']) {
    assert.equal((await submitFabricEnquiry(draft.id, variantId)).status, 400);
  }
  assert.equal((await submitFabricEnquiry(draft.id, generated.id, false)).status, 400);
  assert.equal(await db.collection('enquiries').countDocuments({ kind: 'customer-enquiry' }), 0);

  const dialog = 'document.querySelector("dialog[open]")';
  const receipts = [];
  for (const [purpose, open, close] of [
    ['quote', 'Request a Quote', 'Close quote'],
    ['swatch', 'Request a Swatch', 'Close swatch enquiry'],
  ]) {
    await button(open, 'document');
    await until(dialog + '?.querySelector("form")', purpose + ' form');
    await fill('[name=name]', 'Published Fabric ' + purpose, dialog);
    await fill('[name=email]', purpose + '.fixture@example.invalid', dialog);
    if (purpose === 'quote') await fill('[name=quantityMetres]', '12', dialog);
    await evaluate(dialog + '.querySelector("[name=consent]").click()');
    await evaluate(dialog + '.querySelector("form").requestSubmit();' + dialog + '.querySelector("form").requestSubmit()');
    await until(dialog + '?.querySelector("[role=status]")?.textContent.includes("has been saved")', purpose + ' saved receipt');
    const receipt = await evaluate(dialog + '.querySelector("[role=status]").textContent');
    receipts.push(receipt.match(/DCOR-\d{8}-[A-F0-9]{24}/)[0]);
    await button(close, dialog);
  }
  const submitted = await db.collection('enquiries').find({ reference: { $in: receipts } }).toArray();
  assert.equal(await db.collection('enquiries').countDocuments({ 'data.selectedFabric.fabricId': draft.id }), 2);
  assert.equal(submitted.length, 2);
  for (const enquiry of submitted) {
    const selected = enquiry.data.selectedFabric;
    assert.equal(selected.name, draft.name);
    assert.equal(selected.variantId, generated.id);
    assert.equal(selected.variantSku, generated.variantSku);
    assert.equal(selected.quantityMetres, enquiry.data.requestPurpose === 'quote' ? 12 : null);
    assert.ok(enquiry.data.consentAt);
  }
  const studioEnquiry = await fetch(base + '/api/enquiries', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({ name: 'Studio enquiry fixture', email: 'studio.fixture@example.invalid', consent: true, visualizer: studioDesign }),
  });
  const savedEnquiry = await json(studioEnquiry, 201);
  const savedDesignDetails = await db.collection('enquiries').findOne({ reference: savedEnquiry.reference });
  assert.ok(savedDesignDetails.data.designDetails.rows.some(row => row.label === 'Main Curtain SKU' && row.value === 'SILK-401'));
  await visit('/admin/enquiries');
  for (const [index, reference] of receipts.entries()) {
    const row = '[...document.querySelectorAll("tbody tr, [aria-label=\\"Customer enquiries\\"] article")].find(row=>row.getClientRects().length && row.textContent.includes(' + JSON.stringify(reference) + '))';
    await button('View', row);
    const details = 'document.querySelector(\'[aria-label="Enquiry details"]\')';
    await until(details + '?.textContent.includes("SILK-401")', 'admin details show published shade and SKU');
    assert.match(await evaluate(details + '.textContent'), index === 0 ? /Request a Quotation/ : /Curtain Fabric Enquiry/);
    if (index < receipts.length - 1) await visit('/admin/enquiries');
  }

  stage = 'fabric preview and editing retain published images';
  await visit('/admin/fabrics');
  await until(`(${manualCard})?.querySelector("img").naturalWidth === 222`, 'cover persists after refresh');
  await button('Preview', manualCard);
  await until('document.querySelector("dialog[open]")?.textContent.includes("Verified textured sample.")', 'formatted full fabric details');
  assert.equal(await evaluate('!!document.querySelector("dialog[open] pre")'), false);
  assert.equal(await evaluate('document.querySelectorAll(\'dialog[open] [aria-label="Saved images"] button\').length'), 2);
  await evaluate('document.querySelector(\'dialog[open] [aria-label="Show image 2"]\').click()');
  await until('document.querySelector("dialog[open] [aria-label=\\\"Saved images\\\"] > div img")?.naturalWidth===111', 'second uploaded fabric image');
  await button('Close', 'document.querySelector("dialog[open]")');
  await button('Edit Fabric', manualCard);
  await until(`document.querySelector("form")?.textContent.includes(${JSON.stringify(confirmed.displayId)})`, 'fabric ID appears in editor');
  await fill('textarea', 'Updated textured sample.', field('Description'));
  await button('Save', fabricForm);
  await until(`document.querySelector("dialog[open]")?.textContent.includes("Fabric updated successfully!") && document.querySelector("dialog[open]").textContent.includes(${JSON.stringify(confirmed.displayId)})`, 'edit keeps ID and shows confirmation');
  await button('View Catalogue', 'document.querySelector("dialog[open]")');
  const edited = await draftCollection.findOne({ _id: draft._id });
  assert.deepEqual(edited.payload.images, draft.payload.images);
  assert.equal(edited.publicPayload.description, 'Updated textured sample.');
  stage = 'deactivating a published fabric hides its page and images';
  await button('Edit Fabric', manualCard);
  await until(field('Active') + '?.querySelector("select")', 'active field to open');
  await fill('select', 'false', field('Active'));
  await button('Save', fabricForm);
  await button('View Catalogue', 'document.querySelector("dialog[open]")');
  assert.equal((await api(publicImage, { anonymous: true })).status, 404);
  assert.equal((await api('/collections/' + draft.id, { anonymous: true })).status, 404);
  assert.deepEqual(await json(await api(previewPath, { anonymous: true })), []);
  assert.equal((await submitFabricEnquiry(draft.id, generated.id)).status, 400);

  stage = 'editing a previously saved private fabric preserves shades and specifications';
  const old = { ...fixture('earlier-fabric', 'Earlier Fabric'), weightGsm: 210, customProperties: [{ label: 'Finish', value: 'Brushed' }] };
  await json(await api('/api/admin/drafts', { method: 'POST', body: { kind: 'fabric', id: old.id, name: old.name, revision: 0, payload: old } }));
  await visit('/admin/fabrics');
  const oldCard = '[...document.querySelectorAll("article")].find(card => card.querySelector("h2")?.textContent==="Earlier Fabric")';
  await button('Edit Fabric', oldCard);
  await until('document.querySelector("form h2")?.textContent==="Edit Fabric"', 'earlier fabric editor');
  assert.equal(await evaluate('/Colour shades|Fabric Properties|Custom properties/i.test(document.querySelector("form").innerText)'), false);
  await fill('textarea', 'Edited earlier fabric.', field('Description'));
  await button('Save', fabricForm);
  await button('View Catalogue', 'document.querySelector("dialog[open]")');
  const preserved = await draftCollection.findOne({ id: old.id });
  assert.deepEqual(preserved.payload.colors, old.colors);
  assert.deepEqual(preserved.payload.customProperties, old.customProperties);
  assert.equal(preserved.payload.weightGsm, old.weightGsm);
  assert.equal((await api('/collections/' + old.id, { anonymous: true })).status, 404);
  assert.deepEqual(await json(await api('/api/fabrics/studio?id=' + old.id, { anonymous: true })), []);
  assert.equal((await submitFabricEnquiry(old.id, old.colors[0].id)).status, 400);
  stage = 'browser single CSV, existing editor and draft save';
  await button('Import Excel');
  await until('document.querySelector("#fabric-import-title")', 'import section');
  const downloadedTemplate = path.join(output, 'dcorhome-fabric-import.xlsx');
  if (fs.existsSync(downloadedTemplate)) fs.unlinkSync(downloadedTemplate);
  await evaluate('Array.from(document.querySelectorAll("a[download]")).find(link => link.textContent.trim() === "Download Excel Template").click()');
  await waitFor(() => fs.existsSync(downloadedTemplate), 'downloaded template');
  const browserTemplate = new Workbook();
  await browserTemplate.xlsx.readFile(downloadedTemplate);
  assert.ok(browserTemplate.getWorksheet('Instructions'));
  const csvPath = path.join(output, 'single.csv');
  fs.writeFileSync(csvPath, 'Title, Category, Source, Shade ID, Color, Color Code, Shade Family, Hex, Image URL\nSingle Linen,Linen,demo,ivory,Ivory,IV,White,#ECE4CE,/images/living-drapery.jpg\n');
  await upload('input[aria-label="Choose spreadsheet"]', csvPath);
  await until('document.querySelector("form h2")?.textContent === "Add Fabric" && ' + field('Name') + '?.querySelector("input").value === "Single Linen"', 'automatically populated form');
  assert.equal(await evaluate('(' + field('ID') + ').querySelector("input").value'), 'single-linen');
  assert.equal(await evaluate('(' + field('Category ID') + ').querySelector("input").value'), 'linen');
  await fill('input', 'Single Linen (reviewed)', field('Name'));
  await button('Save draft', 'document.querySelector("form")');
  await until('Array.from(document.querySelectorAll("[aria-label]")).some(element => element.getAttribute("aria-label") === "Import results" && element.innerText.includes("1 imported"))', 'single row saved');
  const drafts = db.collection('admin_content_drafts');
  assert.equal((await drafts.findOne({ _id: 'fabric:single-linen' })).payload.name, 'Single Linen (reviewed)');
  await button('Remove file');
  await until('!document.body.innerText.includes("single.csv")', 'removed spreadsheet');

  stage = 'multi-row XLSX mapping, images, validation and partial failure';
  const input = new Workbook();
  const sheet = input.addWorksheet('Fabrics');
  const columns = ['Fabric code', 'Textile label', 'Category', 'Source', 'Shade ID', 'Colour', 'Colour Code', 'Colour Family', 'Image URLs', 'Weight Gsm'];
  sheet.addRow(columns);
  const data = (id, name, image = '', weight = '') => [id, name, 'Linen', 'DEMO', 'ivory', 'Ivory', 'IV', 'White', image, weight];
  sheet.addRows([data('bulk-linen', 'Bulk Linen', 'warehouse-cover.jpg', 180), data('bulk-linen', 'Duplicate Linen'),
    data('reject-linen', 'Temporarily rejected'), data('missing-linen', ''), data('single-linen', 'Explicit revision')]);
  const xlsxPath = path.join(output, 'bulk.xlsx');
  await input.xlsx.writeFile(xlsxPath);
  await upload('input[aria-label="Choose spreadsheet"]', xlsxPath);
  await until('document.body.innerText.includes("5 records detected") && document.body.innerText.includes("Column mapping")', 'multi-row preview');
  const mapping = 'Array.from(document.querySelectorAll("details label")).find(label => label.firstChild?.textContent === "Textile label")';
  await evaluate('Array.from(document.querySelectorAll("summary")).find(summary => summary.textContent.includes("Column mapping")).click()');
  await fill('select', 'name', mapping);
  await button('Apply mappings');
  await until('document.querySelector("tbody")?.innerText.includes("Bulk Linen") && document.querySelector("tbody").innerText.includes("Repeated in this file") && document.querySelector("tbody").innerText.includes("Invalid")', 'custom mapping, duplicate status and required field validation');
  const image = path.join(output, 'warehouse-cover.jpg');
  await sharp({ create: { width: 64, height: 42, channels: 3, background: '#b3a57f' } }).jpeg().toFile(image);
  await upload('input[type=file][multiple]', image);
  await until('document.querySelector("tbody img")?.src.startsWith("blob:")', 'matched image thumbnail');
  await until('!document.querySelector("input[type=file][multiple]").disabled', 'ready for second image');
  const instanceImage = path.join(output, 'reject-linen__detail.png');
  await sharp({ create: { width: 48, height: 32, channels: 3, background: '#809080' } }).png().toFile(instanceImage);
  await upload('input[type=file][multiple]', instanceImage);
  await until('document.querySelectorAll("tbody img").length === 2', 'ID-based image match');
  const row = id => 'Array.from(document.querySelectorAll("tbody tr")).find(row => row.textContent.includes(' + JSON.stringify(id) + '))';
  await button('Edit', row('Bulk Linen'));
  await until('document.querySelector("form h2")?.textContent === "Add Fabric"', 'imported row editor');
  await fill('input', 'Bulk Linen reviewed', field('Name'));
  await button('Apply edits', 'document.querySelector("form")');
  await until('document.querySelector("tbody")?.innerText.includes("Bulk Linen reviewed")', 'retained edits');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await until('innerWidth === 390', 'mobile viewport');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await evaluate('document.querySelector("table").scrollIntoView({ block:"center" })');
  const mobile = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'mobile-import.png'), Buffer.from(mobile.data, 'base64'));
  await button('Deselect All');
  assert.equal(await evaluate('document.querySelectorAll("tbody input:checked").length'), 0);
  await evaluate('document.querySelector("tbody input[type=checkbox]").click()');
  assert.equal(await evaluate('document.querySelectorAll("tbody input:checked").length'), 1);
  await button('Select All');
  await db.command({ collMod: 'admin_content_drafts', validator: { _id: { $ne: 'fabric:reject-linen' } }, validationAction: 'error' });
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("1 imported") && document.body.innerText.includes("2 skipped") && document.body.innerText.includes("2 failed")', 'partial import result');
  const saved = await drafts.findOne({ _id: 'fabric:bulk-linen' });
  assert.equal(saved.payload.name, 'Bulk Linen reviewed');
  assert.equal(saved.payload.weightGsm, 180);
  assert.equal(await drafts.findOne({ _id: 'fabric:reject-linen' }), null);
  const imageResponse = await api(saved.payload.images[0]);
  assert.equal(imageResponse.status, 200);
  assert.equal((await sharp(Buffer.from(await imageResponse.arrayBuffer())).metadata()).width, 64);
  assert.equal((await api(saved.payload.images[0], { anonymous: true })).status, 401);

  stage = 'report, retry and confirmed duplicate update';
  const reportPath = path.join(output, 'dcorhome-fabric-import-errors.xlsx');
  if (fs.existsSync(reportPath)) fs.unlinkSync(reportPath);
  await button('Download Excel Error Report');
  await waitFor(() => fs.existsSync(reportPath), 'downloaded error report');
  const report = new Workbook();
  await report.xlsx.readFile(reportPath);
  assert.equal(report.getWorksheet('Failed fabrics').rowCount, 3);
  await db.command({ collMod: 'admin_content_drafts', validator: {} });
  await button('Retry failed rows');
  await until('document.body.innerText.includes("2 imported") && document.body.innerText.includes("1 failed")', 'isolated retry result');
  const recovered = await drafts.findOne({ _id: 'fabric:reject-linen' });
  assert.equal((await api(recovered.payload.images[0])).status, 200);
  await button('Edit', row('missing-linen'));
  await until('document.querySelector("form h2")', 'invalid row editor');
  await fill('input', 'Missing Linen corrected', field('Name'));
  await button('Apply edits', 'document.querySelector("form")');
  await until('document.querySelector("tbody")?.innerText.includes("Missing Linen corrected")', 'corrected row');
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("3 imported")', 'corrected import');
  const duplicateControl = 'Array.from(document.querySelectorAll("label")).find(label => label.firstChild?.textContent === "Duplicate records")';
  await fill('select', 'update', duplicateControl);
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("1 updated")', 'confirmed duplicate update');
  assert.equal((await drafts.findOne({ _id: 'fabric:single-linen' })).payload.name, 'Explicit revision');

  stage = 'private drafts, manual editing, export and idempotency';
  assert.ok(await db.collection('member_audit').countDocuments({ action: 'fabric_import', actor: user.toHexString(), at: { $type: 'date' } }) >= 5);
  const privateImage = saved.payload.images[0];
  const entries = [{ row: 2, token: randomUUID(), payload: fixture('api-linen'), revision: 0 }];
  const bulk = (entries, update = false) => api(endpoint + '?action=save', { method: 'POST', body: { entries, update } });
  assert.equal((await json(await bulk(entries)))[0].status, 'imported');
  assert.equal((await json(await bulk(entries)))[0].status, 'imported');
  assert.equal((await drafts.findOne({ _id: 'fabric:api-linen' })).revision, 1);
  const unsafe = [{ row: 3, token: randomUUID(), payload: { ...fixture('unsafe-linen'), images: ['https://example.invalid/image.png', privateImage] }, revision: 0 }];
  assert.equal((await json(await bulk(unsafe)))[0].status, 'failed');
  const wrongImage = [{ row: 3, token: randomUUID(), payload: { ...fixture('wrong-image-linen'), images: [privateImage] }, revision: 0 }];
  assert.match((await json(await bulk(wrongImage)))[0].message, /belongs to another fabric/);
  const update = { ...fixture('api-linen'), name: 'Manually edited' };
  const manual = await api('/api/admin/drafts', { method: 'POST', body: { kind: 'fabric', id: update.id, name: update.name, payload: update, revision: 1 } });
  assert.equal(manual.status, 200);
  const manualNew = fixture('manual-linen', 'Manually created');
  assert.equal((await api('/api/admin/drafts', { method: 'POST', body: { kind: 'fabric', id: manualNew.id, name: manualNew.name, payload: manualNew, revision: 0 } })).status, 200);
  const stale = [{ ...entries[0], token: randomUUID(), revision: 1 }];
  assert.equal((await json(await bulk(stale, true)))[0].status, 'failed');
  const exported = await json(await api('/api/admin/drafts?kind=fabric&export=1'));
  assert.ok(exported.find(fabric => fabric.id === 'bulk-linen').images[0].startsWith('/images/catalogue/'));
  assert.equal(exported.find(fabric => fabric.id === 'api-linen').name, 'Manually edited');
  assert.equal(exported.find(fabric => fabric.id === 'manual-linen').name, 'Manually created');
  const subset = await json(await api('/api/admin/fabric-export', { method: 'POST', body: { ids: ['bulk-linen'] } }));
  assert.equal(subset.records[0].id, 'bulk-linen');
  const firstPublic = (await json(await api('/api/catalogue', { anonymous: true }))).records.items.find(fabric => fabric.category !== 'Blackout');
  const published = [{ row: 7, token: randomUUID(), payload: fixture(firstPublic.id, 'Private replacement draft'), revision: 0 }];
  assert.equal((await json(await bulk(published)))[0].status, 'skipped');
  assert.equal((await json(await bulk(published, true)))[0].status, 'updated');
  const publicList = await json(await api('/api/catalogue', { anonymous: true }));
  assert.equal(publicList.records.items.find(fabric => fabric.id === firstPublic.id).name, firstPublic.name);
  assert.equal(publicList.records.items.some(fabric => ['bulk-linen', 'api-linen'].includes(fabric.id)), false);
  await visit('/admin/fabrics');
  await fill('input[placeholder="Search fabrics"]', 'Bulk Linen reviewed');
  await until('document.body.innerText.includes("Bulk Linen reviewed")', 'private catalogue refreshed after browser navigation');

  stage = 'category correction, bulk assignment and private creation';
  const categoryApi = query => api(endpoint + '?action=' + query);
  const create = (name, confirm = true) => api(endpoint + '?action=create-category', { method: 'POST', body: { name, confirm } });
  assert.equal((await api(endpoint + '?action=categories', { anonymous: true })).status, 401);
  assert.equal((await create('Linen ', false)).status, 400);
  assert.equal((await create('  LiNeN  ')).status, 409);
  const concurrent = await Promise.all([create('Duplicate   Fixture'), create('  duplicate fixture  ')]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [201, 409]);
  await button('Import Excel');
  await until('document.querySelector("#fabric-import-title")', 'category import section');
  const categoryFile = path.join(output, 'categories.csv');
  fs.writeFileSync(categoryFile, 'Fabric ID,Name,Category Name,Category ID,Source,Shade ID,Colour,Colour Code,Colour Family\n' +
    'category-1,Case and spaces,  pOLYester  AND   blends  ,  POLYESTER-BLENDS  ,demo,ivory,Ivory,IV,White\n' +
    'category-2,Row correction,Unknown,,demo,ivory,Ivory,IV,White\n' +
    'category-3,Bulk correction one,,Unknown ID,demo,ivory,Ivory,IV,White\n' +
    'category-4,Bulk correction two,Linen,silk,demo,ivory,Ivory,IV,White\n' +
    'category-5,New category,New Weave,,demo,ivory,Ivory,IV,White\n');
  await upload('input[aria-label="Choose spreadsheet"]', categoryFile);
  await until('document.querySelectorAll("tbody select").length === 4', 'category errors and row dropdowns');
  await until('Array.from(document.querySelectorAll("tbody option")).some(option => option.value === "cotton")', 'available categories');
  await fill('select[aria-label="Category for row 3"]', 'cotton');
  await until('!document.querySelector("tbody tr:nth-child(2) select") && document.querySelector("tbody tr:nth-child(2)").innerText.includes("Valid")', 'automatic row revalidation');
  await button('Deselect All');
  for (const number of [4, 5]) await evaluate('document.querySelector(' + JSON.stringify('input[aria-label="Select row ' + number + '"]') + ').click()');
  const byLabel = text => 'Array.from(document.querySelectorAll("label")).find(label => label.firstChild?.textContent === ' + JSON.stringify(text) + ')';
  await fill('select', 'silk', byLabel('Assign category to selected rows'));
  await until('document.querySelectorAll("tbody select").length === 1', 'selected rows revalidated');
  await button('Deselect All');
  await evaluate('Array.from(document.querySelectorAll("tbody input")).at(-1).click()');
  await fill('input', '  New   Weave  ', byLabel('New category name'));
  await button('Create category and assign');
  await until('document.body.innerText.includes("Category created and selected rows revalidated.")', 'confirmed category creation');
  assert.equal(await evaluate('document.querySelectorAll("tbody select").length'), 0);
  await button('Select All');
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("5 imported")', 'corrected rows saved');
  const stored = await drafts.find({ id: /^category-/ }).sort({ id: 1 }).toArray();
  assert.deepEqual(stored.map(doc => [doc.payload.categoryId, doc.payload.category]), [
    ['polyester-blends', 'Polyester and blends'], ['cotton', 'Cotton'], ['silk', 'Silk'], ['silk', 'Silk'], ['new-weave', 'New Weave'],
  ]);
  assert.equal((await api('/api/catalogue', { anonymous: true }).then(response => response.json())).categories.some(category => category.id === 'new-weave'), false);

  stage = 'CSV download, template and re-import';
  const exportCsvPath = path.join(output, 'dcorhome-fabrics.csv');
  if (fs.existsSync(exportCsvPath)) fs.unlinkSync(exportCsvPath);
  await evaluate('Array.from(document.querySelectorAll("a[download]")).find(link => link.textContent.trim() === "Export CSV").click()');
  await waitFor(() => fs.existsSync(exportCsvPath), 'downloaded catalogue CSV');
  const availableCategories = await json(await categoryApi('categories'));
  async function parseCsvRows(bytes) {
    const sheet = await json(await parse(bytes, 'csv'));
    return mapFabricRows(sheet, detectFabricColumns(sheet.headers), base, availableCategories);
  }
  const roundTrip = await parseCsvRows(fs.readFileSync(exportCsvPath));
  assert.ok(roundTrip.some(({ payload }) => payload.categoryId === 'unclassified' && payload.category === 'Other curtain fabrics'));
  assert.ok(roundTrip.some(({ payload }) => payload.categoryId === 'new-weave' && payload.category === 'New Weave'));
  assert.deepEqual(roundTrip.find(({ payload }) => payload.id === 'bulk-linen').payload, saved.payload);
  const duplicateFile = await parseCsvRows(Buffer.from('Name,Category,Source\nCategory Stable ID,Linen,demo\nCategory Stable ID,linen,demo'));
  assert.equal(duplicateFile[0].payload.id, duplicateFile[1].payload.id);
  for (let offset = 0; offset < roundTrip.length; offset += 15) {
    const batch = roundTrip.slice(offset, offset + 15).map(row => ({ ...row, token: randomUUID() }));
    const checked = await json(await api(endpoint + '?action=validate', { method: 'POST', body: { entries: batch } }));
    assert.ok(checked.every(row => row.errors.length === 0), JSON.stringify(checked.filter(row => row.errors.length)));
    const replay = await json(await bulk(batch.map((row, index) => ({ ...row, revision: checked[index].revision }))));
    assert.ok(replay.every(row => row.status === 'skipped'));
  }
  const csvTemplate = await categoryApi('csv-template');
  assert.match(csvTemplate.headers.get('content-disposition'), /\.csv/);
  const templateRows = await parseCsvRows(Buffer.from(await csvTemplate.arrayBuffer()));
  assert.deepEqual(templateRows.map(({ payload }) => [payload.categoryId, payload.category]), [['linen', 'Linen'], ['velvet', 'Velvet']]);
  const templated = await json(await api(endpoint + '?action=validate', { method: 'POST', body: {
    entries: templateRows.map(row => ({ ...row, token: randomUUID() })),
  } }));
  assert.ok(templated.every(row => !row.errors.length));
  assert.deepEqual(errors, []);
  console.log('PASS: workbook and CSV templates, row and bulk category correction, private category creation and duplicate protection, CSV download and re-import, uploaded images, partial database failure and retry, manual editing and export.');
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
