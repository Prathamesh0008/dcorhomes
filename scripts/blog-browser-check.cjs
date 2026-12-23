const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

module.exports = async function checkBrowser(base, username, password) {
  assert.match(base, /^http:\/\/localhost:\d+$/);
  const executable = [process.env.DCORHOME_TEST_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && fs.existsSync(p));
  assert(executable, 'Set DCORHOME_TEST_BROWSER to a Chromium browser.');
  const directory = path.resolve('.test-data');
  fs.mkdirSync(directory,{recursive:true});
  const profile = fs.mkdtempSync(path.join(directory,'blog-browser-'));
  const browser = spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--disable-extensions',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
  let ws, sequence = 0;
  const pending = new Map();
  function call(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++sequence, timer=setTimeout(()=>reject(Error(method+' timeout')),15000);
      pending.set(id,data=>{clearTimeout(timer);pending.delete(id);data.error?reject(Error(method)):resolve(data.result);});
      ws.send(JSON.stringify({id,method,params}));
    });
  }
  async function evaluate(expression) {
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || 'Browser evaluation failed');
    return r.result.value;
  }
  async function wait(expression) {
    for(let i=0;i<150;i++){if(await evaluate(expression))return;await sleep(100);}
    throw Error('Missing '+expression+' '+await evaluate("document.querySelector('[role=alert]')?.textContent||location.pathname"));
  }
  const click = text => evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()==="+JSON.stringify(text)+").click()");
  const fill = (selector,value) => evaluate("(()=>{const el="+selector+";Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('input',{bubbles:true}))})()");
  const field = label => "[...document.querySelectorAll('form label')].find(l=>l.textContent.startsWith("+JSON.stringify(label)+")).querySelector('input,textarea')";
  const size = width => call('Emulation.setDeviceMetricsOverride',{width,height:960,deviceScaleFactor:1,mobile:width<640});
  const fits = async () => assert(await evaluate('document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll("form")].every(f=>f.scrollWidth<=f.clientWidth+1)'), 'Horizontal overflow');
  try {
    const file=path.join(profile,'DevToolsActivePort');
    for(let i=0;i<120&&!fs.existsSync(file);i++)await sleep(100);
    const port=fs.readFileSync(file,'utf8').split(/\r?\n/)[0];
    const target=await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
    ws=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
    ws.onmessage=e=>{const data=JSON.parse(e.data);pending.get(data.id)?.(data);};
    await size(1280);
    await call('Page.navigate',{url:base+'/admin/login'});
    await wait("document.readyState==='complete' && document.querySelector('input[name=userId]')!==null");
    await sleep(600);
    await fill("document.querySelector('input[name=userId]')",username);
    await fill("document.querySelector('input[name=password]')",password);
    await evaluate("document.querySelector('form').requestSubmit()");
    await wait("location.pathname==='/admin' && !!document.querySelector('a[href=\"/admin/blogs\"]')");
    await evaluate("document.querySelector('a[href=\"/admin/blogs\"]').click()");
    await wait("document.querySelectorAll('article').length===4");
    await click('create blog');
    await size(390);
    await wait("!!document.querySelector('input[type=file]')");
    await fits();
    await fill(field('Blog title'),'Browser curtain sample');
    assert.equal(await evaluate(field('URL slug')+'.value'),'browser-curtain-sample');
    await fill(field('URL slug'),'browser-guide');
    await fill(field('Category'),'Design');
    await fill(field('Author name'),'Local editor');
    await fill(field('Short description'),'Local browser description');
    await click('paragraph');
    await fill("document.querySelector('textarea[aria-label=paragraph]')",'A browser-published paragraph.');
    const {root}=await call('DOM.getDocument');
    const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector:'input[type=file]'});
    await call('DOM.setFileInputFiles',{nodeId,files:[path.resolve('public/images/hero/hero-01-after-640.webp')]});
    await wait("document.querySelector('img[alt=\"Cover image preview\"]')?.naturalWidth>0");
    await fits();
    await click('save draft');
    await wait("document.body.innerText.includes('Saved as a private draft')");
    await fill("document.querySelector('input[type=search]')",'Browser curtain');
    await wait("document.querySelectorAll('article').length===1");
    await click('publish');
    await wait("document.body.innerText.includes('Blog published.')");
    await call('Page.navigate',{url:base+'/blog'});
    await wait("!!document.querySelector('article a[href=\"/blog/browser-guide\"]')");
    await fits();
    await evaluate("document.querySelector('article a[href=\"/blog/browser-guide\"]').click()");
    await wait("document.body.innerText.includes('A browser-published paragraph.')");
    await fits();
    await size(1440);
    await fits();
    console.log('PASS browser login, sidebar, mobile form, slug, upload, draft, search, publish, card click and responsive article');
  } finally {
    ws?.close();
    browser.kill();
  }
};
