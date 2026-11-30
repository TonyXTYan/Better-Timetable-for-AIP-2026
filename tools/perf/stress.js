// The engines against N moving items (r47): tools/perf/stress.html, each press screencast
// and read by frames.py.
// node tools/perf/stress.js [--dev d1280|p390] [--cpu 1|4] [--n 50,100,200,400]
//   [--engines vt,flip,fade] [--reps 4] [--warm 1] [--work 0] [--browser chromium] [--out <dir>]
//   [--extra clip=0|ghosts=0]  (flip without its clips, or its ghosts: what costs)
// Prints, per engine and N, medians (p90 of the gap): first (press -> the page's first
// visible change), gap (longest time nothing on screen moved, press to rest), p50/p95/fmax
// (frame intervals while it moves), busy (main thread held by the change), pause (vt:
// startViewTransition -> ready), items.
const path = require('path'), fs = require('fs');
const { execFileSync } = require('child_process');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(__dirname, '..', '..');
const pw = require(W + '/tests/lib/pw');
const { fileUrl } = require(W + '/tests/lib/paths');
const DEV = arg('dev', 'd1280'), CPU = +arg('cpu', 1), NS = arg('n', '50,100,200,400').split(',').map(Number), ENGINES = arg('engines', 'vt,flip,fade').split(',');
const EXTRA = arg('extra', ''), REPS = +arg('reps', 4), WARM = +arg('warm', 1), WORK = +arg('work', 0), BR = arg('browser', 'chromium');
const OUT = path.resolve(arg('out', path.join(__dirname, 'out', 'stress')));
fs.mkdirSync(OUT, { recursive: true });
const phone = DEV.startsWith('p');
const ctxOpts = phone ? { viewport: { width: 390, height: 844 }, isMobile: BR !== 'firefox', hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const q = (xs, f) => { const v = xs.filter(x => typeof x === 'number' && isFinite(x)).sort((a, b) => a - b); if (!v.length) return null; const i = (v.length - 1) * f, lo = Math.floor(i), hi = Math.ceil(i); return +(v[lo] + (v[hi] - v[lo]) * (i - lo)).toFixed(1); };
(async () => {
  const b = await pw[BR].launch();
  const rows = [];
  for (const n of NS) for (const engine of ENGINES){
    const ctx = await b.newContext(ctxOpts), p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${fileUrl(path.join(__dirname, 'stress.html'))}?n=${n}&engine=${engine}&work=${WORK}${EXTRA ? '&' + EXTRA : ''}`);
    await p.waitForTimeout(600);
    const cdp = BR === 'chromium' ? await ctx.newCDPSession(p) : null;
    if (cdp && CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await p.waitForTimeout(300 * CPU);
    const origin = await p.evaluate(() => performance.timeOrigin), casts = [];
    for (let i = 0; i < WARM + REPS; i++){
      const sel = `#sw button[data-l="${i % 2 ? 'a' : 'b'}"]`, dir = path.join(OUT, `f-${DEV}-${CPU}x-${n}-${engine}-${i}`);
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      const frames = [];
      const h = f => { cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); const nm = `${String(frames.length).padStart(3, '0')}.jpg`; fs.writeFileSync(path.join(dir, nm), Buffer.from(f.data, 'base64')); frames.push([nm, f.metadata.timestamp]); };
      if (cdp){ cdp.on('Page.screencastFrame', h); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: ctxOpts.viewport.width, maxHeight: ctxOpts.viewport.height, everyNthFrame: 1 }); await sleep(150); }
      const k = await p.evaluate(() => window.__st.length);
      if (phone) await p.locator(sel).tap(); else await p.locator(sel).click();
      await sleep(900 + 400 * CPU);
      if (cdp){ await cdp.send('Page.stopScreencast').catch(() => {}); cdp.off('Page.screencastFrame', h); }
      const rec = await p.evaluate(k => window.__st[k], k);
      if (i >= WARM && rec) casts.push({ dir, frames, tbY: 50, w: ctxOpts.viewport.width, t0e: origin + rec.t0, rec });
      else fs.rmSync(dir, { recursive: true, force: true });
      await sleep(200 * CPU);
    }
    await ctx.close();
    let fm = casts.map(() => ({}));
    if (cdp){
      const bf = path.join(OUT, `stress-${DEV}-${CPU}x-${n}-${engine}.json`);
      fs.writeFileSync(bf, JSON.stringify(casts.map(({ rec, ...c }) => c)));
      fm = JSON.parse(execFileSync('python3', ['-I', path.join(__dirname, 'frames.py'), bf], { encoding: 'utf8', maxBuffer: 1 << 26 }));
      for (const c of casts) fs.rmSync(c.dir, { recursive: true, force: true });
    }
    const S = casts.map((c, i) => ({ ...c.rec, ...fm[i] }));
    const row = { dev: DEV, cpu: CPU, n, engine, errors: errs.length, items: q(S.map(s => s.items), .5), busy: q(S.map(s => s.busy), .5), pause: q(S.map(s => s.pause), .5),
      first: q(S.map(s => s.first), .5), gap: q(S.map(s => s.gap), .5), gap90: q(S.map(s => s.gap), .9), p50: q(S.map(s => s.p50), .5), p95: q(S.map(s => s.p95), .5), fmax: q(S.map(s => s.fmax), .5), samples: S };
    rows.push(row);
    console.error(`${DEV} ${CPU}x n=${n} ${engine}: first ${row.first} gap ${row.gap} (p90 ${row.gap90}) p50 ${row.p50} p95 ${row.p95} fmax ${row.fmax} busy ${row.busy} pause ${row.pause}${errs.length ? ' ERR ' + errs[0] : ''}`);
  }
  await b.close();
  fs.writeFileSync(path.join(OUT, `stress-${DEV}-${CPU}x-${WORK}.json`), JSON.stringify(rows, null, 1));
  console.log('| config | N | engine | items | press->first | screen pause (gap) med/p90 | frame p50 | frame p95 | frame max | main thread held | vt pause |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|');
  const f = x => x === null ? '-' : Math.round(x);
  for (const r of rows) console.log(`| ${r.dev} ${r.cpu}x | ${r.n} | ${r.engine} | ${f(r.items)} | ${f(r.first)} | ${f(r.gap)}/${f(r.gap90)} | ${f(r.p50)} | ${f(r.p95)} | ${f(r.fmax)} | ${f(r.busy)} | ${f(r.pause)} |`);
})();
