// Run after npm run build. All writes are scoped to a disposable local replica set.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const sharp = require('sharp');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
require('./auth-loader.cjs');

const base = 'http://localhost:3367';
const endpoint = '/api/admin/blogs';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let server, repl, client, cookie = '';
async function api(path, status, method = 'GET', data, origin = base) {
  const image = Buffer.isBuffer(data);
  const response = await fetch(base + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(25000),
    headers: { origin, cookie, 'Content-Type': image ? 'image/png' : 'application/json' },
    body: image ? data : JSON.stringify(data),
  });
  assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status);
  return response;
}
async function run() {
  repl = await MongoMemoryReplSet.create({ binary: { version: '7.0.24',
    downloadDir: require('node:path').resolve('node_modules/.cache/mongodb-memory-server') }, replSet: { count: 1 } });
  Object.assign(process.env, { MONGODB_URI: repl.getUri(), MONGODB_DB: 'blog_test', NODE_ENV: 'test',
    SITE_URL: base, BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    ALLOW_LOCAL_HTTP: 'true', TRUST_PROXY: 'false', RESEND_API_KEY: '', RESEND_ADMIN_API_KEY: '' });
  client = await require('../lib/server/mongodb.ts').mongoClient();
  const password = randomBytes(24).toString('hex');
  const username = 'blog-owner';
  await require('../lib/server/members.ts').provisionMember(null, {
    userId: username, fullName: 'Blog Owner', email: 'blog@example.invalid',
  }, password);
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3367'],
    { windowsHide: true, env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore','pipe','pipe'] });
  let ready = false;
  server.stdout.on('data', data => { if (String(data).includes('Ready in')) ready = true; });
  server.stderr.on('data', data => process.stderr.write(data));
  for (let i = 0; i < 120 && !ready && server.exitCode === null; i++) await sleep(250);
  assert(ready, 'Next.js did not start');
  assert.equal((await api('/admin/blogs',307)).headers.get('location'), '/admin/login');
  for (const method of ['GET','POST','DELETE']) await api(endpoint,401,method);
  await api(endpoint+'/images',401,'POST',Buffer.from('invalid'));
  await api(endpoint+'/images?id=test',401);
  const login = await api('/api/auth/sign-in/username',200,'POST',{ username, password });
  cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert(cookie);
  assert.match(await (await api('/admin/blogs',200)).text(), /Manage Blogs/);
  const list = async () => (await api(endpoint,200)).json();
  const originals = await list();
  assert.equal(originals.length,4);
  console.log('PASS admin login, protected page and anonymous API boundaries');
  if (process.argv.includes('--browser')) {
    await require('./blog-browser-check.cjs')(base, username, password);
    const sample = (await list()).find(post => post.slug === 'browser-guide');
    assert.equal(sample.status, 'published');
    await api(endpoint,200,'DELETE',sample);
  }
  await api(endpoint,403,'POST',{},'https://outside.example');
  await api(endpoint+'/images',400,'POST',Buffer.from('wrong format'));
  const png = await sharp({create:{width:120,height:75,channels:3,background:'#ab9574'}}).png().toBuffer();
  const upload = async () => (await (await api(endpoint+'/images',200,'POST',png)).json()).src;
  const cover = await upload(), src = await upload();
  await api(cover,404);
  await api(endpoint+'/images?id='+cover.split('/').pop(),200);
  const input = {id:'',revision:0,status:'draft',title:'Unique fixture title',slug:'fixture-room',
    category:'Living rooms',author:'Fixture writer',description:'An editorial test',cover,
    seoTitle:'Fixture SEO title',metaDescription:'Fixture search summary',
    blocks:[{type:'heading',text:'Fixture section'},{type:'paragraph',text:'Fixture paragraph'},
      {type:'list',text:'First item\nSecond item'},{type:'image',src,alt:'Fixture illustration'}]};
  await api(endpoint,400,'POST',{...input,slug:'../invalid'});
  await api(endpoint,400,'POST',{...input,cover:'https://outside.example/image'});
  await api(endpoint,400,'POST',{...input,blocks:[{type:'html',text:'raw'}]});
  const save = async b => (await (await api(endpoint,200,'POST',b)).json()).post;
  let post = await save(input);
  const publicPage = async (url,status=200) => {
    const auth = cookie;
    cookie = '';
    try { return await (await api(url,status)).text(); }
    finally { cookie = auth; }
  };
  const path = '/blog/'+input.slug;
  assert(!(await publicPage('/blog')).includes(input.title));
  assert(!(await publicPage('/sitemap.xml')).includes(path));
  await publicPage(path,404);
  await api(src,404);
  await api(endpoint,409,'POST',{...input,cover:'',blocks:[]});
  post = await save({...post,status:'published'});
  const page = await publicPage(path);
  for (const expected of [input.title,input.author,input.seoTitle,input.metaDescription,'Fixture paragraph','Second item',src]) assert(page.includes(expected),expected);
  assert((await publicPage('/blog')).includes('href="'+path+'"'));
  assert((await publicPage('/sitemap.xml')).includes(path));
  assert.equal((await api(cover,200)).headers.get('content-type'),'image/webp');
  await api(src,200);
  console.log('PASS private drafts, validation, uploads, publication, listing, slug, SEO and sitemap');
  const old = post;
  post = await save({...post,slug:'fixture-updated',title:'Changed article',blocks:post.blocks.slice(0,2)});
  await api(endpoint,409,'POST',old);
  await api(src,404);
  await publicPage(path,404);
  assert((await publicPage('/blog/'+post.slug)).includes(post.title));
  post = await save({...post,status:'draft'});
  await publicPage('/blog/'+post.slug,404);
  await api(cover,404);
  assert(!(await publicPage('/blog')).includes(post.title));
  await api(endpoint,200,'DELETE',post);
  assert.equal((await list()).length,4);
  for (const original of [originals[1],originals[2]]) {
    const url = (original.id.startsWith('blog:')?'/blog/':'/inspiration/')+original.slug;
    await publicPage(url);
    const hidden = await save({...original,status:'draft'});
    await publicPage(url,404);
    assert(!(await publicPage('/blog')).includes('href="'+url+'"'));
    const restored = await save({...hidden,status:'published',blocks:[...hidden.blocks,{type:'paragraph',text:'Extra guide note'}]});
    assert((await publicPage(url)).includes('Extra guide note'));
    await api(endpoint,200,'DELETE',restored);
    await publicPage(url,404);
  }
  console.log('PASS editing, stale revisions, unpublish, delete and both original URL formats');
}
run().catch(error => { console.error(error); process.exitCode=1; }).finally(async () => {
  server?.kill();
  await client?.close();
  await repl?.stop();
});
