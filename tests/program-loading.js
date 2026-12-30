// Real localhost service worker with the deployed subpath, a cold slow start,
// immutable asset cache, offline launch, and a release changing only the data.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('./lib/pw');
const { repo, fileUrl } = require('./lib/paths');
const root = repo(process.argv[2]);
const hosted = fs.readFileSync(path.join(root,'index.html'), 'utf8');
const worker = fs.readFileSync(path.join(root,'sw.js'), 'utf8');
const rev = /name="aip-program-build" content="([a-f0-9]+)"/.exec(hosted)[1];
const data = /src="(program-assets\/data-[a-f0-9]+\.js)"/.exec(hosted)[1];
const app = /src="(program-assets\/app-[a-f0-9]+\.js)"/.exec(hosted)[1];
const newDataBody = fs.readFileSync(path.join(root,data),'utf8') + '\n// Test revision\n';
const nextData = 'program-assets/data-' + createHash('sha256').update(newDataBody).digest('hex').slice(0,16) + '.js';
const nextRev = 'a'.repeat(16);
const sub = '/timetable/';
const log = [];
let stage = 'cold', newRelease = false;
let allowData;
const dataGate = new Promise(resolve => { allowData = resolve; });
const keys = {
  '.js':'application/javascript; charset=utf-8', '.html':'text/html; charset=utf-8',
  '.webmanifest':'application/manifest+json', '.png':'image/png'
};
const server = http.createServer((req,res) => {
  if (stage === 'offline') { req.socket.destroy(); return; }
  const url = new URL(req.url, 'http://localhost');
  const name = url.pathname.startsWith(sub) ? url.pathname.slice(sub.length) || 'index.html' : '';
  if (!name || name.includes('..')) { res.writeHead(404).end(); return; }
  log.push(name);
  const h = { 'content-type':keys[path.extname(name)] || 'text/plain', 'cache-control':'no-store' };
  if (name === data && stage === 'failed') { res.writeHead(503,h).end(); return; }
  const response = () => {
    try {
      const content = newRelease && name === 'index.html' ? hosted.replaceAll(rev,nextRev).replaceAll(data,nextData)
        : newRelease && name === 'sw.js' ? worker.replaceAll(rev,nextRev).replaceAll(data,nextData)
        : newRelease && name === nextData ? newDataBody : fs.readFileSync(path.join(root,name));
      res.writeHead(200,h).end(content);
    } catch (_) { res.writeHead(404,h).end(); }
  };
  if (stage === 'slow' && name === data) void dataGate.then(response); else response();
});
const opt = { viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce' };
const ready = p => p.waitForFunction(() => document.body.classList.contains('ready') &&
  !!document.querySelector('#agenda [data-sid]') && !document.querySelector('.sticky-wrap').inert);
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = 'http://localhost:' + server.address().port + sub;
  const wk = process.env.AIP_PHONE_WEBKIT === '1';
  const browser = await (wk ? webkit : chromium).launch(!wk && process.env.AIP_CHROME ? {executablePath:process.env.AIP_CHROME} : {});
  try {
    assert.ok([Buffer.byteLength(hosted),fs.statSync(path.join(root,data)).size,fs.statSync(path.join(root,app)).size].every(x=>x<1_900_000));
    // The old download still opens directly, completely independent of the hosted assets.
    const single = await browser.newPage(opt);
    await single.goto(fileUrl(path.join(root,'aip-2026-program.html'))+'?now=2026-12-08T11:40');
    await ready(single); assert.equal(await single.locator('#programLoad').count(),0);
    await single.close(); console.log('PASS self-contained download and crawl size budgets');

    stage = 'slow';
    const ctx = await browser.newContext(opt), p = await ctx.newPage();
    await p.goto(base+'?now=2026-12-08T11:40',{waitUntil:'commit'});
    await p.locator('h1').waitFor({state:'visible',timeout:5000});
    assert.equal(await p.locator('#agenda [data-sid]').count(),0);
    await p.getByRole('status').filter({hasText:'Loading the timetable'}).waitFor({state:'visible',timeout:5000});
    allowData();
    await ready(p); await p.locator('#programLoad').waitFor({state:'hidden'});
    assert.equal(await p.locator('#programLoadError').isVisible(),false);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    console.log('PASS visible header while data waits, then working timetable');

    stage = 'cold'; log.length=0;
    await p.reload(); await ready(p);
    assert.ok(log.includes('index.html'));
    assert.ok(!log.includes(data) && !log.includes(app), JSON.stringify(log));
    console.log('PASS warm reload fetched no data or app files');

    // Flip the origin to a new deploy, changing only the data bytes.
    log.length=0; newRelease=true;
    const mainCache = 'aip2026-bundle-'+nextRev;
    // A populated cache does not mean the installing worker has activated.
    // The previous controller must keep serving its own coherent snapshot.
    await p.evaluate(async () => {
      window.previousTimetableController = navigator.serviceWorker.controller;
      await (await navigator.serviceWorker.ready).update();
    });
    // Poll synchronously: a Promise returned by waitForFunction may be
    // truthy before its asynchronous predicate has actually resolved.
    await p.waitForFunction(() => {
      const controller = navigator.serviceWorker.controller;
      return !!controller && controller !== window.previousTimetableController &&
        controller.state === 'activated';
    });
    const installed = await p.evaluate(async ([key, name]) => {
      const registration = await navigator.serviceWorker.ready;
      if (navigator.serviceWorker.controller !== registration.active) return false;
      if (!(await caches.keys()).includes(key)) return false;
      const hit = await (await caches.open(key)).match(new URL(name, location.href).href);
      return !!hit && (await hit.text()).includes('Test revision');
    }, [mainCache, nextData]);
    assert.equal(installed, true, 'activated worker must have installed the new complete data bundle');
    await p.reload(); await ready(p);
    assert.ok(log.includes(nextData) && !log.includes(app), JSON.stringify(log));
    assert.equal(await p.locator('meta[name="aip-program-build"]').getAttribute('content'),nextRev);
    console.log('PASS updated bundle fetched changed data and reused unchanged code');

    stage = 'offline';
    const offline = await ctx.newPage();
    await offline.goto(base+'#layout=calendar&orient=v&day=2026-12-08'); await ready(offline);
    assert.equal(await offline.locator('meta[name="aip-program-build"]').getAttribute('content'),nextRev);
    assert.equal(await offline.locator('#scheduleLayout [data-layout=calendar]').getAttribute('aria-pressed'),'true');
    assert.equal(await offline.locator('#programLoad').isVisible(),false);
    await offline.close(); await ctx.close();
    console.log('PASS fresh offline open restores complete current timetable from browser cache');

    newRelease=false; stage='failed';
    const err = await browser.newPage(opt);
    await err.goto(base+'?now=2026-12-08T11:40');
    await err.locator('#programLoadError').waitFor({state:'visible'});
    assert.equal(await err.locator('#programLoadWait').isVisible(),false);
    stage='cold'; await err.locator('#programLoadRetry').click(); await ready(err);
    await err.close(); console.log('PASS download error stops spinner and retry recovers');
  } finally { await browser.close(); }
  console.log('ALL PASS');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
