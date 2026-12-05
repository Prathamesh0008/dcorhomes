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
  async function startApplication() {
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3358'], {
      env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let logs = '';
    for (const output of [server.stdout, server.stderr]) output.on('data', bytes => { logs += bytes; });
    await waitFor(async () => {
      if (server.exitCode !== null) throw Error(logs.slice(-1200));
      try { return (await api(endpoint, { anonymous: true })).status === 401; } catch { return false; }
    }, 'production server');
  }
  await startApplication();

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
  const draftCollection = db.collection('admin_content_drafts');
  await draftCollection.insertMany(Array.from({ length: 25 }, (_, index) => {
    const id = 'older-private-fabric-' + index;
    return { _id: 'fabric:' + id, id, kind: 'fabric', name: id, payload: fixture(id), revision: 1, updatedAt: at, updatedBy: user.toHexString() };
  }));
  const { call, button, fill, evaluate, until, upload, visit, errors } = await launchBrowser();
  await visit('/admin/login');
  await fill('input[name=userId]', username);
  await fill('input[name=password]', password);
  await button('SIGN IN');
  await until('location.pathname === "/admin"', 'sign-in redirect');
  await visit('/admin/fabrics');
  stage = 'responsive catalogue toolbar, reload and Excel download';
  const toolbar = 'document.querySelector(\'[aria-label="Fabric catalogue actions"]\')';
  await until(toolbar, 'catalogue toolbar');
  for (const width of [390, 1440]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const layout = await evaluate(`(() => {
      const controls = [...(${toolbar}).querySelectorAll('a, button')];
      return {
        labels: controls.map(control => control.textContent.trim()),
        fits: controls.every(control => {
          const bounds = control.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.height >= 44;
        }),
      };
    })()`);
    assert.deepEqual(layout.labels, ['Export Excel', 'Reload Records', 'Import Excel', 'Import From Images', 'Add Fabric']);
    assert.ok(layout.fits, `Catalogue actions should fit at ${width}px`);
  }
  await call('Emulation.clearDeviceMetricsOverride');
  await button('Reload Records', toolbar);
  await until('document.body.innerText.includes("Records reloaded.")', 'catalogue reload confirmation');
  const exportExcelPath = path.join(output, 'dcorhome-fabrics.xlsx');
  if (fs.existsSync(exportExcelPath)) fs.unlinkSync(exportExcelPath);
  await evaluate(`(${toolbar}).querySelector('a[download]').click()`);
  await waitFor(() => fs.existsSync(exportExcelPath), 'downloaded catalogue workbook');
  const toolbarWorkbook = new Workbook();
  await toolbarWorkbook.xlsx.readFile(exportExcelPath);
  assert.ok(toolbarWorkbook.getWorksheet('Fabrics').rowCount > 1);
  await button('Add Fabric', toolbar);
  await until('document.querySelector("form h2")?.textContent === "Add Fabric"', 'manual fabric form');
  const field = name => 'Array.from(document.querySelectorAll("form label")).find(label => label.firstChild?.textContent.trim().toLowerCase() === ' + JSON.stringify(name.toLowerCase()) + ')';
  stage = 'manual fabric creation, generated shade, publishing and refresh';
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
  await until('document.querySelector("form").textContent.includes("Upload or select at least one fabric image")', 'required image message');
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
      return Promise.resolve(new Response('Function did not respond', {status:504}));
    };
  })()`);
  await button('Save', fabricForm);
  await until('document.body.innerText.includes("The server could not confirm the operation")', 'non-JSON production error feedback');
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
  await until('document.querySelector("dialog[open] h2")?.textContent === "Fabric Saved Successfully!"', 'manual fabric success popup');
  assert.ok(await evaluate('document.querySelector("dialog[open]").textContent.includes("Your fabric has been added to the catalogue successfully.")'));
  assert.ok(await evaluate('document.querySelector("dialog[open] [role=status]")?.textContent.includes("Fabric published successfully!")'));
  assert.ok(await evaluate('[...document.querySelectorAll("dialog[open] button")].some(button => button.textContent === "View Catalogue")'));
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
  await button('Add Another Fabric', 'document.querySelector("dialog[open]")');
  await until('document.querySelector("form h2")?.textContent === "Add Fabric"', 'add another opens a new fabric editor');
  await button('Back to catalogue');
  const manualCard = '[...document.querySelectorAll("article")].find(card => card.querySelector("h2")?.textContent==="Manual Silk Fixture")';
  await until('[...document.querySelectorAll("p")].some(node => node.textContent.trim() === "25" && node.previousElementSibling?.textContent === "Draft Fabrics")', 'catalogue refreshed with more than one page of older drafts');
  await until(`(${manualCard})?.textContent.includes(${JSON.stringify(confirmed.displayId)})`, 'immediately visible fabric card');
  assert.equal((await api(publicImage, { anonymous: true })).status, 200);
  assert.equal((await api('/api/admin/fabric-images/' + pending._id, { anonymous: true })).status, 401);
  assert.equal((await api('/collections/' + draft.id, { anonymous: true })).status, 200);
  const manualLive = await json(await api('/api/fabrics?live=1&q=Manual%20Silk%20Fixture', { anonymous: true }));
  assert.equal(manualLive.result.items[0].displayId, confirmed.displayId);
  await visit('/collections/category/silk');
  await until(`document.querySelector('a[href="/collections/${draft.id}?live=1"]')?.textContent === "Manual Silk Fixture"`, 'published fabric is linked in its category');
  const categoryListing = await json(await api('/api/fabrics?live=1&categoryListing=linen', { anonymous: true }));
  assert.ok(!categoryListing.some(item => item.id.startsWith('older-private-fabric-') || item.id === draft.id));
  await draftCollection.deleteMany({ _id: /^fabric:older-private-fabric-/ });
  await visit('/collections');
  const publicCard = '[...document.querySelectorAll("[data-testid=swatch-card]")].find(card => card.textContent.includes("Manual Silk Fixture"))';
  await until(publicCard, 'published manual fabric is in the public swatch results');
  await evaluate(`(${publicCard}).scrollIntoView({ block: 'center' })`);
  await until(`(${publicCard})?.textContent.includes("Silk") && (${publicCard}).textContent.includes("Verified textured sample.") && (${publicCard}).textContent.includes("SKU SILK-401") && (${publicCard}).querySelector("img").naturalWidth===222`, 'fresh public catalogue shows saved fabric, SKU and cover');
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
  await draftCollection.updateOne({ _id: draft._id }, { $set: { publicPayload: draft.publicPayload } });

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
  fs.writeFileSync(csvPath, 'Fabric ID,Title, Category, Source, SKU, Description, Image URL\nsingle-linen,Single Linen,Linen,supplier,CSV-101,Single row textile,/images/living-drapery.jpg\n');
  await upload('input[aria-label="Choose spreadsheet"]', csvPath);
  await until('document.querySelector("form h2")?.textContent === "Add Fabric" && ' + field('Name') + '?.querySelector("input").value === "Single Linen"', 'automatically populated form');
  assert.equal(await evaluate('(' + field('ID') + ').querySelector("input").value'), 'single-linen');
  assert.equal(await evaluate('(' + field('Category ID') + ').querySelector("input").value'), 'linen');
  await fill('input', 'Single Linen (reviewed)', field('Name'));
  await button('Save draft', 'document.querySelector("form")');
  await until('Array.from(document.querySelectorAll("[aria-label]")).some(element => element.getAttribute("aria-label") === "Import results" && element.innerText.includes("1 imported"))', 'single row saved');
  const drafts = db.collection('admin_content_drafts');
  const single = await drafts.findOne({ _id: 'fabric:single-linen' });
  assert.equal(single.payload.name, 'Single Linen (reviewed)');
  assert.equal(single.payload.colors[0].variantSku, 'CSV-101');
  await until('[...document.querySelectorAll("article h2")].some(title=>title.textContent==="Single Linen (reviewed)")', 'single import refreshes the admin catalogue');
  const importDialog = 'document.querySelector("dialog[aria-labelledby=fabric-import-confirmation][open]")';
  await until(importDialog + '?.textContent.includes("Fabric Saved Successfully!")', 'single import confirmation');
  assert.ok(await evaluate(importDialog + '?.textContent.includes("Imported fabrics are private until published.")'));
  await button('Done', importDialog);
  await button('Remove file');
  await until('!document.body.innerText.includes("single.csv")', 'removed spreadsheet');

  stage = 'multi-row XLSX mapping, images, validation and partial failure';
  const input = new Workbook();
  const sheet = input.addWorksheet('Fabrics');
  const columns = ['Fabric code', 'Textile label', 'Category', 'Source', 'Shade ID', 'Colour', 'Colour Code', 'Colour Family', 'Image URLs', 'Weight Gsm', 'SKU', 'Shade SKU', 'Description'];
  sheet.addRow(columns);
  const data = (id, name, image = '', weight = '') => [id, name, 'Linen', 'DEMO', 'ivory', 'Ivory', 'IV', 'White', image, weight, 'XLS-201', 'XLS-201-IV', 'Imported linen sample'];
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
  await until('[...document.querySelectorAll("article h2")].some(title=>title.textContent==="Bulk Linen reviewed")', 'bulk import refreshes the admin catalogue');
  await until(importDialog + '?.textContent.includes("Failed2") && ' + importDialog + '?.textContent.includes("Total processed5")', 'accurate partial import confirmation');
  await button('Done', importDialog);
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
  await button('Done', importDialog);
  const recovered = await drafts.findOne({ _id: 'fabric:reject-linen' });
  assert.equal((await api(recovered.payload.images[0])).status, 200);
  await button('Edit', row('missing-linen'));
  await until('document.querySelector("form h2")', 'invalid row editor');
  await fill('input', 'Missing Linen corrected', field('Name'));
  await button('Apply edits', 'document.querySelector("form")');
  await until('document.querySelector("tbody")?.innerText.includes("Missing Linen corrected")', 'corrected row');
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("3 imported")', 'corrected import');
  await button('Done', importDialog);
  const duplicateControl = 'Array.from(document.querySelectorAll("label")).find(label => label.firstChild?.textContent === "Duplicate records")';
  await fill('select', 'update', duplicateControl);
  await button('Import Selected Fabrics');
  await until('document.body.innerText.includes("1 updated")', 'confirmed duplicate update');
  await button('Done', importDialog);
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

  stage = 'publishing imported drafts and validating the public product flow';
  const importedCard = '[...document.querySelectorAll("article")].find(card=>card.querySelector("h2")?.textContent==="Bulk Linen reviewed")';
  const publicImportImage = privateImage.replace('/api/admin/fabric-images/', '/api/fabrics/images/');
  const jsonResponse = async route => json(await api(route, { anonymous: true }));
  const liveSearch = query => jsonResponse('/api/fabrics?live=1&q=' + encodeURIComponent(query));
  const publishDraft = (id, revision, options = {}) => api('/api/admin/drafts', { method: 'PATCH', body: { kind: 'fabric', id, revision }, ...options });
  assert.equal((await liveSearch('Bulk Linen reviewed')).result.total, 0);
  assert.equal((await api(publicImportImage, { anonymous: true })).status, 404);
  assert.equal((await submitFabricEnquiry(saved.id, 'ivory')).status, 400);
  assert.equal((await publishDraft(saved.id, saved.revision, { anonymous: true })).status, 401);
  assert.equal((await publishDraft(saved.id, saved.revision, { origin: 'http://example.invalid' })).status, 403);
  await evaluate(importedCard + '.querySelector("summary").click()');
  await button('Publish fabric', importedCard);
  await until('document.querySelector("dialog[open] h2")?.textContent === "Fabric Published Successfully!"', 'publication confirmation');
  await button('Done', 'document.querySelector("dialog[open]")');
  await until(importedCard + '?.textContent.includes("published")', 'imported fabric is marked published after saving');
  assert.equal((await publishDraft(saved.id, saved.revision)).status, 409);
  const [liveImport] = (await liveSearch('XLS-201-IV')).result.items;
  assert.equal(liveImport.live, true);
  assert.equal(liveImport.fabric.description, 'Imported linen sample');
  assert.equal(liveImport.fabric.category, 'Linen');
  assert.equal(liveImport.fabric.sku, 'XLS-201');
  assert.equal(liveImport.variant.variantSku, 'XLS-201-IV');
  assert.equal((await api(publicImportImage, { anonymous: true })).status, 200);
  await call('Page.navigate', { url: base + '/collections?q=Bulk%20Linen%20reviewed' });
  const liveCard = 'document.querySelector("[data-testid=swatch-card]")';
  await until(liveCard + '?.querySelector("img")?.naturalWidth === 64', 'public catalogue card loads the uploaded gallery image');
  await evaluate(liveCard + '.querySelector("a").click()');
  const zoom = 'document.querySelector(\'[aria-label="Fabric photograph gallery"] button[tabindex="0"]\')';
  await until(zoom + ' && !' + zoom + '.disabled', 'public imported product photo is ready');
  assert.equal(await evaluate('document.querySelector("[data-testid=fabric-sku]").textContent'), 'XLS-201');
  await evaluate(zoom + '.click()');
  await until(zoom + '.querySelector("img").parentElement.style.transform.includes("scale(2)")', 'imported fabric zooms to 200%');
  for (const [purpose, open, close] of [['quote', 'Request a Quote', 'Close quote'], ['swatch', 'Request a Swatch', 'Close swatch enquiry']]) {
    await button(open);
    await fill('[name=name]', 'Imported Fabric ' + purpose, dialog);
    await fill('[name=email]', 'imported.' + purpose + '@example.invalid', dialog);
    await evaluate(dialog + '.querySelector("[name=consent]").click();' + dialog + '.querySelector("form").requestSubmit()');
    await until(dialog + '?.querySelector("[role=status]")?.textContent.includes("has been saved")', 'imported fabric ' + purpose);
    await button(close, dialog);
  }
  assert.equal(await db.collection('enquiries').countDocuments({ 'data.selectedFabric.fabricId': saved.id, 'data.selectedFabric.variantSku': 'XLS-201-IV' }), 2);
  await evaluate('[...document.querySelectorAll("summary")].find(node=>node.textContent==="Visualize this Fabric").click()');
  await button('Design Curtains With This Fabric');
  await until(`location.pathname==="/studio" && (${studioConfig})?.main.materialId==="published:main:bulk-linen" && document.querySelector("[data-render-state=ready]")`, 'imported fabric opens in Studio with a compatible preview');
  assert.equal(await evaluate(`(${studioConfig}).main.variantId`), 'ivory');
  assert.match(await evaluate('document.querySelector("#studio-main-panel").innerText'), /XLS-201-IV/);

  stage = 'duplicate import updates preserve publication and images until republish';
  const liveDraft = await drafts.findOne({ _id: saved._id });
  const replacement = { row: 8, token: randomUUID(), revision: liveDraft.revision,
    payload: { ...liveDraft.payload, name: 'Republished Bulk Linen', colors: [], images: [] } };
  assert.equal((await json(await bulk([replacement])))[0].status, 'skipped');
  assert.equal((await json(await bulk([replacement], true)))[0].status, 'updated');
  assert.equal((await liveSearch('Republished Bulk Linen')).result.total, 0);
  assert.equal((await liveSearch('Bulk Linen reviewed')).result.total, 1);
  const pendingUpdate = await drafts.findOne({ _id: saved._id });
  assert.deepEqual(pendingUpdate.payload.colors, liveDraft.payload.colors);
  assert.deepEqual(pendingUpdate.payload.images, liveDraft.payload.images);
  await json(await publishDraft(saved.id, pendingUpdate.revision));
  const republished = await drafts.findOne({ _id: saved._id });
  assert.equal(republished.publicPayload.publishedAt, liveDraft.publicPayload.publishedAt);
  assert.equal((await liveSearch('Bulk Linen reviewed')).result.total, 0);
  assert.equal((await liveSearch('Republished Bulk Linen')).result.total, 1);
  assert.equal((await api(publicImportImage, { anonymous: true })).status, 200);
  const overlayDraft = await drafts.findOne({ _id: 'fabric:' + firstPublic.id });
  await json(await publishDraft(firstPublic.id, overlayDraft.revision));
  const [overlay] = (await liveSearch('Private replacement draft')).result.items;
  assert.equal(overlay.fabric.id, firstPublic.id);
  assert.equal(overlay.live, true);
  const overlayUrl = `/collections/${firstPublic.id}?shade=${overlay.variant.id}&live=1`;
  assert.match(await (await api(overlayUrl, { anonymous: true })).text(), /Private replacement draft/);
  const revisedSingle = await drafts.findOne({ _id: single._id });
  await json(await publishDraft(revisedSingle.id, revisedSingle.revision));
  assert.equal((await liveSearch('Explicit revision')).result.items[0].fabric.id, revisedSingle.id);
  await visit('/admin/fabrics');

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
  await until('!document.querySelector("tbody tr:nth-child(2) select") && document.querySelector("tbody tr:nth-child(2)").innerText.includes("Will create")', 'automatic row revalidation');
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
  await button('Done', importDialog);
  const stored = await drafts.find({ id: /^category-/ }).sort({ id: 1 }).toArray();
  assert.deepEqual(stored.map(doc => [doc.payload.categoryId, doc.payload.category]), [
    ['polyester-blends', 'Polyester and blends'], ['cotton', 'Cotton'], ['silk', 'Silk'], ['silk', 'Silk'], ['new-weave', 'New Weave'],
  ]);
  assert.equal((await api('/api/catalogue', { anonymous: true }).then(response => response.json())).categories.some(category => category.id === 'new-weave'), false);

  stage = 'CSV download, template and re-import';
  const csvExport = await api('/api/admin/fabric-export?format=csv');
  assert.equal(csvExport.status, 200);
  assert.match(csvExport.headers.get('content-disposition'), /dcorhome-fabrics\.csv/);
  const availableCategories = await json(await categoryApi('categories'));
  async function parseCsvRows(bytes) {
    const sheet = await json(await parse(bytes, 'csv'));
    return mapFabricRows(sheet, detectFabricColumns(sheet.headers), base, availableCategories);
  }
  const roundTrip = await parseCsvRows(Buffer.from(await csvExport.arrayBuffer()));
  assert.ok(roundTrip.some(({ payload }) => payload.categoryId === 'unclassified' && payload.category === 'Other curtain fabrics'));
  assert.ok(roundTrip.some(({ payload }) => payload.categoryId === 'new-weave' && payload.category === 'New Weave'));
  assert.deepEqual(roundTrip.find(({ payload }) => payload.id === 'bulk-linen').payload, republished.payload);
  const duplicateFile = await parseCsvRows(Buffer.from('Name,Category,Source\nCategory Stable ID,Linen,demo\nCategory Stable ID,linen,demo'));
  assert.notEqual(duplicateFile[0].payload.id, duplicateFile[1].payload.id);
  assert.ok(duplicateFile.every(row => /^[a-f\d-]{36}$/.test(row.payload.id)));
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

  stage = 'XLSX export, embedded images and partial updates';
  const xlsxExport = await api('/api/admin/fabric-export', { method: 'POST', body: { ids: [saved.id], format: 'xlsx' } });
  assert.equal(xlsxExport.status, 200);
  const xlsxBytes = Buffer.from(await xlsxExport.arrayBuffer());
  const exportBook = new Workbook();
  await exportBook.xlsx.load(xlsxBytes);
  assert.equal(exportBook.getWorksheet('Image Files').getImages().length, 1);
  const exportSheet = await json(await parse(xlsxBytes));
  const columnsExported = exportSheet.headers;
  assert.ok(columnsExported.includes('Display ID') && columnsExported.includes('Publication Status') && columnsExported.includes('Primary Image'));
  assert.deepEqual(columnsExported, (await json(await parse(template))).headers);
  const xlsxRows = mapFabricRows(exportSheet, detectFabricColumns(columnsExported), base, availableCategories);
  assert.deepEqual(xlsxRows[0].payload, republished.payload);
  const xlsxEntries = xlsxRows.map(row => ({ ...row, token: randomUUID() }));
  const [xlsxCheck] = await json(await api(endpoint + '?action=validate', { method: 'POST', body: { entries: xlsxEntries } }));
  assert.deepEqual(xlsxCheck.errors, []);
  assert.equal((await json(await bulk([{ ...xlsxEntries[0], revision: xlsxCheck.revision }])))[0].status, 'skipped');
  assert.equal((await json(await bulk([{ ...xlsxEntries[0], revision: xlsxCheck.revision }], true)))[0].status, 'updated');
  const afterRoundTrip = await drafts.findOne({ _id: saved._id });
  assert.deepEqual(afterRoundTrip.payload, republished.payload);
  const displayColumn = columnsExported.indexOf('Display ID');
  const displayId = exportSheet.rows[0].cells[displayColumn];
  assert.match(displayId, /^DCR-FB-\d{4,}$/);
  assert.equal(exportSheet.rows[0].cells[columnsExported.indexOf('Publication Status')], 'published');
  const [partialRow] = await parseCsvRows(Buffer.from('Fabric ID,Name,Clear Fields\nbulk-linen,Bulk Linen With A Short Update,weightGsm'));
  const partialEntry = { ...partialRow, token: randomUUID(), revision: afterRoundTrip.revision };
  assert.equal((await json(await bulk([partialEntry], true)))[0].status, 'updated');
  const patched = await drafts.findOne({ _id: saved._id });
  assert.equal(patched._id, saved._id);
  assert.equal(patched.payload.name, 'Bulk Linen With A Short Update');
  assert.equal(patched.payload.weightGsm, undefined);
  assert.equal(patched.payload.description, republished.payload.description);
  assert.equal(patched.payload.sku, republished.payload.sku);
  assert.deepEqual(patched.payload.colors, republished.payload.colors);
  assert.deepEqual(patched.payload.images, republished.payload.images);
  assert.equal((await json(await api('/api/admin/drafts?kind=fabric&id=' + saved.id))).displayId, displayId);
  assert.equal((await liveSearch(displayId)).result.items[0].fabric.name, republished.payload.name);

  stage = 'all detected rows accounted for and all-skipped confirmation';
  const rowAuditPath = path.join(output, 'row-audit.csv');
  const duplicateRows = Array.from({ length: 16 }, () => 'bulk-linen,Duplicate row,Linen,demo');
  fs.writeFileSync(rowAuditPath, ['Fabric ID,Name,Category,Source', ...duplicateRows, 'last-invalid,,,'].join('\n'));
  await button('Remove file');
  await upload('input[aria-label="Choose spreadsheet"]', rowAuditPath);
  await until('document.body.innerText.includes("17 records detected") && document.querySelectorAll("tbody tr").length === 17', 'all 17 spreadsheet rows are visible');
  await button('Import Selected Fabrics');
  await until(importDialog + '?.textContent.includes("Total processed17") && ' + importDialog + '?.textContent.includes("Skipped16") && ' + importDialog + '?.textContent.includes("Failed1")', '17 row audit accounts for duplicate and invalid rows');
  await button('Done', importDialog);
  await button('Remove file');
  const skipsPath = path.join(output, 'all-skipped.csv');
  fs.writeFileSync(skipsPath, ['Fabric ID,Name,Category,Source', ...duplicateRows.slice(0, 2)].join('\n'));
  await upload('input[aria-label="Choose spreadsheet"]', skipsPath);
  await until('document.querySelector("tbody")?.innerText.includes("Will skip")', 'duplicate action is shown before saving');
  await fill('select', 'new', duplicateControl);
  await until('[...document.querySelectorAll("tbody input")].every(input => input.disabled && !input.checked)', 'import new records only excludes existing IDs');
  await fill('select', 'skip', duplicateControl);
  await button('Import Selected Fabrics');
  await until(importDialog + '?.textContent.includes("No new records imported")', 'all-skipped confirmation');
  await button('View Fabric Catalogue', importDialog);

  stage = 'an open public page refreshes after publication';
  await call('Page.navigate', { url: base + '/collections?q=' + encodeURIComponent(displayId) });
  await until('document.querySelector("[data-testid=swatch-card]")?.textContent.includes("Republished Bulk Linen")', 'display ID search loads current publication');
  await json(await publishDraft(saved.id, patched.revision));
  await until('document.querySelector("[data-testid=swatch-card]")?.textContent.includes("Bulk Linen With A Short Update")', 'open public page receives publication without reload');
  await call('Page.reload');
  await until('document.querySelector("[data-testid=swatch-card]")?.textContent.includes("Bulk Linen With A Short Update")', 'latest published fabric persists after browser reload');
  const stopped = new Promise(resolve => server.once('exit', resolve));
  server.kill();
  await stopped;
  await startApplication();
  assert.equal((await liveSearch(displayId)).result.items[0].fabric.name, 'Bulk Linen With A Short Update');
  assert.equal((await api(publicImportImage, { anonymous: true })).status, 200);
  const activeRevision = (await drafts.findOne({ _id: saved._id })).revision;
  const [deactivateRow] = await parseCsvRows(Buffer.from('Fabric ID,Active\nbulk-linen,false'));
  assert.equal((await json(await bulk([{ ...deactivateRow, token: randomUUID(), revision: activeRevision }], true)))[0].status, 'updated');
  assert.equal((await liveSearch(displayId)).result.total, 1);
  await json(await publishDraft(saved.id, activeRevision + 1));
  assert.equal((await liveSearch(displayId)).result.total, 0);
  assert.equal((await api(publicImportImage, { anonymous: true })).status, 404);

  stage = 'curated Curtains and Sheer image replacement';
  const libraryEndpoint = '/api/admin/fabric-library';
  assert.equal((await api(libraryEndpoint, { anonymous: true })).status, 401);
  const library = await json(await api(libraryEndpoint));
  for (const [label, folder] of Object.entries({ Curtains: 'curtains1', Sheer: 'sheer' })) {
    const directory = path.join('public', 'images', folder);
    const expected = fs.existsSync(directory) ? fs.readdirSync(directory, { withFileTypes: true })
      .filter(file => file.isFile() && /\.(?:jpe?g|png|webp|avif)$/i.test(file.name)).map(file => file.name).sort() : [];
    assert.deepEqual(library[label].map(image => image.name).sort(), expected);
  }
  if (library.Curtains.length && library.Sheer.length) {
    const curtains = library.Curtains[0], sheer = library.Sheer[0];
    const original = '/images/linen-detail.jpg', secondaryImage = '/images/dark-textile.jpg';
    const galleryFixture = { ...fixture('image-library-test', 'Image Library Fixture'), sku: 'GALLERY-001', weightGsm: 210,
      images: [original], colors: [{ ...fixture('unused').colors[0], mainImage: original, textureImage: secondaryImage }] };
    const saveGallery = (payload, revision, imageEdits) => api('/api/admin/drafts', { method: 'POST', body: {
      kind: 'fabric', id: payload.id, name: payload.name, payload, revision,
      ...(imageEdits === undefined ? {} : { editor: 'basic', imageEdits }),
    } });
    await json(await saveGallery(galleryFixture, 0));
    await json(await publishDraft(galleryFixture.id, 1));
    await json(await saveGallery({ ...galleryFixture, images: [curtains.path, curtains.path] }, 2, []), 400);
    await json(await saveGallery({ ...galleryFixture, images: ['/images/fabric-library/sheer/missing.webp'] }, 2, []), 400);
    await visit('/admin/fabrics');
    const fixtureCard = '[...document.querySelectorAll("article")].find(card=>card.querySelector("h2")?.textContent==="Image Library Fixture")';
    await button('Edit Fabric', fixtureCard);
    const assigned = filename => `[...document.querySelectorAll('[aria-label="Fabric Images"] li')].find(node=>node.querySelector('p')?.textContent===${JSON.stringify(filename)})`;
    const picker = 'document.querySelector(\'[aria-label="Fabric image library"]\')';
    await button('Replace from gallery', assigned('linen-detail.jpg'));
    await button(curtains.name, picker);
    await until(picker + '?.querySelector("img[alt]:not([alt=\'\'])")?.naturalWidth > 0', 'selected library image preview');
    await button('Replace with this image', picker);
    await button('Choose from gallery');
    await button(curtains.name + ' · Assigned', picker);
    assert.ok(await evaluate(picker + ' && [...' + picker + '.querySelectorAll("button")].some(button=>button.disabled&&button.textContent==="Already assigned")'));
    await button('Sheer', picker);
    await button(sheer.name, picker);
    await button('Add this image', picker);
    await button('Set as cover', assigned(sheer.path.split('/').pop()));
    await button('Remove', assigned('dark-textile.jpg'));
    assert.equal(await evaluate('document.querySelector("dialog[open]") === null'), true);
    await button('Save', fabricForm);
    await until('document.querySelector("dialog[open] h2")?.textContent === "Fabric Images Updated Successfully!"', 'confirmed image save');
    await button('View Catalogue', 'document.querySelector("dialog[open]")');
    await visit('/admin/fabrics');
    await until(`(${fixtureCard})?.querySelector("img")?.getAttribute("src")===${JSON.stringify(sheer.path)}`, 'catalogue uses saved cover after reload');
    const editedGallery = await drafts.findOne({ _id: 'fabric:' + galleryFixture.id });
    assert.deepEqual(editedGallery.payload.images, [sheer.path, curtains.path]);
    assert.deepEqual(editedGallery.payload.colors, [{ ...galleryFixture.colors[0], mainImage: curtains.path, textureImage: undefined }].map(shade =>
      Object.fromEntries(Object.entries(shade).filter(([, value]) => value !== undefined))));
    assert.equal(editedGallery.payload.weightGsm, galleryFixture.weightGsm);
    assert.equal(editedGallery.payload.sku, galleryFixture.sku);
    assert.deepEqual(editedGallery.publicPayload, editedGallery.payload);
    const publicGallery = await liveSearch(galleryFixture.sku);
    assert.deepEqual(publicGallery.result.items[0].fabric.images, [sheer.path, curtains.path]);
    await call('Page.navigate', { url: base + '/collections?' + new URLSearchParams({ q: galleryFixture.sku }) });
    await until(`[...document.querySelectorAll('[data-testid="swatch-card"]')].some(node=>node.textContent.includes(${JSON.stringify(galleryFixture.name)}) &&
      node.querySelector('img')?.naturalWidth > 0 && decodeURIComponent(node.querySelector('img').getAttribute('src')).includes(${JSON.stringify(sheer.path)}))`,
      'public swatch card shows the selected cover');
    await visit('/collections/' + galleryFixture.id);
    await until(`document.querySelector('[data-testid="fabric-viewer"] img')?.getAttribute('src')===${JSON.stringify(sheer.path)}`, 'product details use the selected primary image');
    assert.equal((await api(original, { anonymous: true })).status, 200);
    assert.equal((await api(secondaryImage, { anonymous: true })).status, 200);
    for (const candidate of require('../data/catalogue/fabrics.json')) {
      if (candidate.active === false || !candidate.images.length || await drafts.findOne({ _id: 'fabric:' + candidate.id })) continue;
      await json(await saveGallery({ ...candidate, images: [sheer.path, ...candidate.images.slice(1)] }, 0, [[candidate.images[0], sheer.path]]));
      const overlay = await drafts.findOne({ _id: 'fabric:' + candidate.id });
      assert.equal(overlay.publicPayload.images[0], sheer.path);
      await visit('/collections/' + candidate.slug);
      await until(`document.querySelector('[data-testid="fabric-viewer"] img')?.getAttribute('src')===${JSON.stringify(sheer.path)}`, 'canonical repository product details refresh their cover');
      break;
    }
    console.log('PASS: Curtains and Sheer selection, preview, replacement, primary image, removal, MongoDB persistence, and public cover.');
  }
  stage = 'deleting admin-added draft and published fabrics';
  const deletion = (id, revision, options = {}) => api('/api/admin/drafts', { method: 'DELETE', body: { kind: 'fabric', id, revision }, ...options });
  const adminSummary = () => api('/api/admin/drafts?kind=fabric&summary=1').then(response => json(response));
  const storedManual = await drafts.findOne({ _id: draft._id });
  await json(await api('/api/admin/drafts', { method: 'POST', body: {
    kind: 'fabric', editor: 'basic', id: draft.id, name: storedManual.payload.name,
    revision: storedManual.revision, payload: { ...storedManual.payload, active: true },
  } }));
  const beforeDelete = await adminSummary();
  const liveItem = beforeDelete.items.find(item => item.id === draft.id);
  const privateItem = beforeDelete.items.find(item => item.id === old.id);
  const repositoryItem = beforeDelete.items.find(item => item.id === firstPublic.id);
  assert.equal(liveItem.status, 'published');
  assert.equal(privateItem.status, 'draft');
  assert.equal(liveItem.canDelete && privateItem.canDelete, true);
  assert.equal(repositoryItem.canDelete, false);
  assert.equal((await deletion(draft.id, liveItem.revision, { anonymous: true })).status, 401);
  assert.equal((await deletion(draft.id, liveItem.revision, { origin: 'https://example.invalid' })).status, 403);
  assert.equal((await deletion(draft.id, liveItem.revision - 1)).status, 409);
  assert.equal((await deletion(firstPublic.id, repositoryItem.revision)).status, 409);
  assert.equal((await api(publicImage, { anonymous: true })).status, 200);
  assert.ok((await liveSearch(draft.id)).result.items.some(item => item.fabric.id === draft.id));

  await visit('/admin/fabrics');
  const searchInput = 'input[placeholder="Search fabrics"]';
  const deleteDialog = 'document.querySelector("dialog[open]")';
  const counters = (total, published) => `[...document.querySelectorAll('p')].some(p=>p.textContent === 'Total Fabrics' && p.nextElementSibling?.textContent === '${total}') &&
    [...document.querySelectorAll('p')].some(p=>p.textContent === 'Published Fabrics' && p.nextElementSibling?.textContent === '${published}')`;
  async function openDelete(card, name) {
    await fill(searchInput, name);
    await until(card, 'fabric appears in the filtered admin catalogue');
    await evaluate(card + '.querySelector("summary").click()');
    await button('Delete Fabric', card);
    await until(deleteDialog + '?.textContent.includes("Delete fabric?")', 'delete confirmation');
  }
  await openDelete(manualCard, 'Manual Silk Fixture');
  await button('Cancel', deleteDialog);
  assert.equal((await adminSummary()).items.length, beforeDelete.items.length);
  // The menu remains focused after cancellation. Confirm from that same menu.
  await button('Delete Fabric', manualCard);
  await button('Delete Fabric', deleteDialog);
  await until('document.querySelector("[role=status]")?.textContent.includes("Fabric Deleted Successfully!")', 'confirmed fabric deletion');
  await until(counters(beforeDelete.items.length - 1, beforeDelete.publishedCount - 1), 'total and published counts update');
  assert.ok(!(await adminSummary()).items.some(item => item.id === draft.id));
  assert.equal((await api('/api/admin/drafts?kind=fabric&id=' + draft.id)).status, 404);
  assert.equal((await api('/collections/' + draft.id, { anonymous: true })).status, 404);
  assert.equal((await api('/collections/' + draft.id + '?live=1', { anonymous: true })).status, 404);
  assert.equal((await liveSearch(draft.id)).result.total, 0);
  assert.equal((await json(await api('/api/fabrics?q=' + draft.id, { anonymous: true }))).total, 0);
  assert.equal((await api('/collections/' + firstPublic.id, { anonymous: true })).status, 200);
  assert.equal((await api('/images/linen-detail.jpg', { anonymous: true })).status, 200);
  assert.equal((await api(publicImage, { anonymous: true })).status, 404);
  assert.ok(await db.collection('admin_fabric_draft_images').findOne({ _id: pending._id }));
  for (const reference of receipts) assert.ok(await db.collection('enquiries').findOne({ reference }));
  const archived = await drafts.findOne({ _id: draft._id });
  assert.ok(archived.deletedAt instanceof Date);
  assert.equal((await publishDraft(draft.id, archived.revision)).status, 409);

  await openDelete(oldCard, 'Earlier Fabric');
  await button('Delete Fabric', deleteDialog);
  await until(counters(beforeDelete.items.length - 2, beforeDelete.publishedCount - 1), 'total count updates for a private draft');
  const deletedDraft = await drafts.findOne({ _id: 'fabric:' + old.id });
  assert.ok(deletedDraft.deletedAt instanceof Date);
  assert.equal((await deletion(old.id, deletedDraft.revision)).status, 409);
  const importedAgain = await json(await bulk([{ row: 20, token: randomUUID(), payload: old, revision: deletedDraft.revision }], true));
  assert.equal(importedAgain[0].status, 'failed');
  assert.match(importedAgain[0].message, /deleted/i);
  const exportedAfterDelete = await json(await api('/api/admin/drafts?kind=fabric&export=1'));
  assert.ok(exportedAfterDelete.every(item => item.id !== old.id && item.id !== draft.id));
  await visit('/admin/fabrics');
  assert.ok((await adminSummary()).items.every(item => item.id !== old.id && item.id !== draft.id));
  await call('Page.navigate', { url: base + '/collections?' + new URLSearchParams({ q: draft.id }) });
  await until('location.pathname === "/collections" && document.body.innerText.includes("No matching fabric shades") && !document.querySelector(\'[data-testid="swatch-card"]\')', 'deleted fabric is absent from public results');
  console.log('PASS: draft and published deletion, cancellation, authorization, stale revisions, counts, public removal, preserved enquiries and images, and reserved IDs.');
  stage = 'publishing one demo fabric per image from both library folders';
  const sourceImages = Object.entries(library).flatMap(([category, images]) => images.map(image => ({ ...image, category })));
  if (sourceImages.length) {
    const beforeBulkImages = await adminSummary();
    await visit('/admin/fabrics');
    await button('Import From Images');
    const bulkImagePanel = 'document.querySelector(\'[aria-label="Import from images"]\')';
    await until(bulkImagePanel + '?.textContent.includes(' + JSON.stringify('Curtains (' + library.Curtains.length + ')') + ')', 'image import previews both folder groups');
    await button('Select all', bulkImagePanel);
    await button('Save and publish ' + sourceImages.length + ' fabrics', bulkImagePanel);
    const publicationDialog = 'document.querySelector(\'dialog[aria-labelledby="fabric-library-published"][open]\')';
    await until(publicationDialog + '?.textContent.includes("Fabrics Saved and Published Successfully!")', 'success after all image publications');
    await button('View Catalogue', publicationDialog);
    const ids = sourceImages.map(image => 'library-' + image.original.replace(/^\/images\//, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '').slice(0, 52));
    const byId = new Map((await drafts.find({ id: { $in: ids } }).toArray()).map(row => [row.id, row]));
    const summary = await adminSummary();
    const created = summary.items.filter(row => ids.includes(row.id));
    assert.equal(byId.size, sourceImages.length);
    assert.equal(created.length, sourceImages.length);
    assert.equal(summary.items.length, beforeBulkImages.items.length + sourceImages.length);
    assert.equal(new Set(created.map(row => row.displayId)).size, sourceImages.length);
    assert.equal(new Set([...byId.values()].map(row => row.payload.sku)).size, sourceImages.length);
    for (const [index, image] of sourceImages.entries()) {
      const row = byId.get(ids[index]);
      const record = row.publicPayload;
      assert.deepEqual(record, row.payload);
      assert.equal(record.slug, ids[index]);
      assert.equal(record.category, image.category);
      assert.equal(record.categoryId, image.category.toLowerCase());
      assert.equal(record.source, 'demo');
      assert.deepEqual(record.images, [image.path]);
      assert.equal(record.colors[0].mainImage, image.path);
      assert.equal((await liveSearch(record.sku)).result.total, 1);
      const page = await api('/collections/' + record.slug, { anonymous: true });
      assert.equal(page.status, 200);
      assert.ok((await page.text()).includes(record.sku));
      assert.equal((await api(image.path, { anonymous: true })).status, 200);
    }
    for (const [label, images] of Object.entries(library)) {
      const result = await json(await api('/api/fabrics?live=1&size=90&category=' + label.toLowerCase(), { anonymous: true }));
      assert.equal(result.result.items.filter(item => ids.includes(item.fabric.id)).length, images.length);
    }
    await visit('/admin/fabrics');
    await button('Import From Images');
    await until(bulkImagePanel + '?.textContent.includes("Already in catalogue")', 'existing image products recognised after browser refresh');
    await button('Select all', bulkImagePanel);
    assert.ok(await evaluate(`[...document.querySelectorAll('section[aria-label="Import from images"] button')].some(button=>button.disabled && button.textContent==='Save and publish 0 fabrics')`));
    const duplicate = byId.get(ids[0]).payload;
    assert.equal((await api('/api/admin/drafts', { method: 'POST', body: {
      kind: 'fabric', editor: 'basic', id: duplicate.id, name: duplicate.name, revision: 0, payload: duplicate,
    } })).status, 409);
    await visit('/admin/fabrics');
    assert.equal((await adminSummary()).items.filter(row => ids.includes(row.id)).length, sourceImages.length);
    console.log('PASS: all ' + sourceImages.length + ' library images created once each, published with unique references and SKUs, and available in Admin, category searches and product details.');
  }
  assert.deepEqual(errors, []);
  console.log('PASS: CSV/XLSX round trips, embedded images, immediate admin and open public catalogue refresh, permissions, duplicate updates and field clearing, row accounting, confirmation popup, product zoom, enquiries and Studio handoff.');
}

run().catch(error => {
  console.error('FAIL at ' + stage + ': ' + String(error.stack || error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g, '[redacted]'));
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
