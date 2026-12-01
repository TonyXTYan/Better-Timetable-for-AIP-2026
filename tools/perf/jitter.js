// The day tabs' highlight, frame by frame, during day-tab presses (r47 diagnosis).
// node tools/perf/jitter.js [--dev d1280|p390] [--cpu 1|4] [--view cal|list] [--vx morph|fade]
//   [--engine vt|flip] [--reps 4] [--out <dir>] [--keep 1] [--nopress 1] [--hold 100]
//   [--group daytabs|scope|layout|level|orient] [--css '<rule>']
// (r48: --group reads another segmented switch's highlight the same way, pressing its two
// options in turn: scope #scheduleScope, layout #scheduleLayout, level #programLevel, orient
// #programOrient; --css adds a style rule first, e.g. the old press feedback back)
// For each press: a CDP screencast (every frame the compositor sends, 1 CSS px per pixel)
// and, in the page, each rAF's main-thread reading of the highlight (#daytabs::before: its
// transform and clip), the transition state and the tabs' rects. jitter.py reads the pill's
// left and right edges along one row of each screencast frame (the accent's runs) and
// reports, per press: frames, frames with two pill runs (a doubled pill), edge steps against
// the way (BACK), width wobble (the width not going monotonically from start to end), the
// longest stand-still between first move and 95% of the travel (gap), and where the
// main-thread reading disagreed with the screen.
const path = require('path'), fs = require('fs');
const { execFileSync } = require('child_process');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const { chromium } = require(W + '/tests/lib/pw');
const { pageUrl } = require(W + '/tests/lib/paths');
const DEV = arg('dev', 'd1280'), CPU = +arg('cpu', 1), VIEW = arg('view', 'cal'), VX = arg('vx', 'morph'), ENGINE = arg('engine', 'vt');
const NOPRESS = +arg('nopress', 0), REPS = +arg('reps', 4), OUT = path.resolve(arg('out', path.join(__dirname, 'out', 'jitter'))), KEEP = +arg('keep', 0), HOLD = +arg('hold', 100);
const GROUP = arg('group', 'daytabs'), CSS = arg('css', '');
const GID = { daytabs: 'daytabs', scope: 'scheduleScope', layout: 'scheduleLayout', level: 'programLevel', orient: 'programOrient' }[GROUP];
const phone = DEV.startsWith('p');
const ctxOpts = phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = '2026-12-08';
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext(ctxOpts);
  await ctx.addInitScript(([vx, engine]) => {
    if (!sessionStorage.getItem('__j')){ sessionStorage.setItem('__j', '1'); localStorage.setItem('aip2026-display', JSON.stringify(engine === 'flip' ? { vx, engine } : { vx })); }
  }, [VX, ENGINE]);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const hash = VIEW === 'cal' ? `layout=calendar&day=${DAY}&orient=h` : `day=${DAY}`;
  await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00${ENGINE === 'flip' ? '&engine=flip' : ''}#${hash}`);
  await p.waitForTimeout(1500);
  // (--nopress 1: the experiment, a pressed tab without its press scale and filter)
  if (NOPRESS) await p.addStyleTag({ content: `#${GID}>*:active{scale:none!important;filter:none!important}` });
  if (CSS) await p.addStyleTag({ content: CSS });
  await p.evaluate(v => window.scrollTo({ top: programTop() + (v === 'list' ? 400 : 0), behavior: 'instant' }), VIEW);
  await p.waitForTimeout(500);
  const cdp = await ctx.newCDPSession(p);
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.waitForTimeout(400 * CPU);
  const origin = await p.evaluate(() => performance.timeOrigin);
  const seq = [3, 2, 4, 2];
  const casts = [];
  for (let i = 0; i < REPS; i++){
    const d = GROUP === 'daytabs' ? seq[i % seq.length] : 2 - i % 2;
    const sel = GROUP === 'daytabs' ? `#daytabs .daytab[data-day="${d}"]` : `#${GID} > button:nth-of-type(${d})`;
    const dir = path.join(OUT, `f-${GROUP}-${DEV}-${CPU}x-${VIEW}-${VX}-${ENGINE}-${i}`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const geo = await p.evaluate(sel => {
      const t = document.querySelector(sel), g = t.parentElement, r = g.getBoundingClientRect(), tb = t.getBoundingClientRect();
      const on = g.querySelector('.daytab.on, :scope>button[aria-pressed="true"]'), ob = on.getBoundingClientRect();
      return { y: tb.top + 3, x0: Math.max(0, r.left), x1: Math.min(innerWidth, r.right), onX: ob.left + ob.width / 2, toX: tb.left + tb.width / 2, from: [ob.left, ob.right], to: [tb.left, tb.right], w: innerWidth, h: innerHeight };
    }, sel);
    const frames = [];
    const h = f => { cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); const n = `${String(frames.length).padStart(3, '0')}.jpg`; fs.writeFileSync(path.join(dir, n), Buffer.from(f.data, 'base64')); frames.push([n, f.metadata.timestamp]); };
    cdp.on('Page.screencastFrame', h);
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: geo.w, maxHeight: geo.h, everyNthFrame: 1 });
    await sleep(200);
    // the main thread's own reading, each frame
    await p.evaluate(gid => {
      const g = document.getElementById(gid); window.__jl = []; const t0 = performance.now();
      const tick = () => {
        const cs = getComputedStyle(g, '::before'), m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform);
        const er = g.getBoundingClientRect(), x = er.left + g.clientLeft - g.scrollLeft + m.m41;
        const c = /inset\(([-\d.]+)px ([-\d.]+)px/.exec(cs.clipPath || ''), bw = parseFloat(cs.width);
        window.__jl.push({ t: performance.timeOrigin + performance.now(), l: x, r: x + bw - (c ? +c[2] : 0), vt: document.documentElement.dataset.viewTx || '', frz: !!(g._segFrz), fl: (typeof flipKindNow !== 'undefined' && flipKindNow) || document.documentElement.dataset.flip || '' });
        if (performance.now() - t0 < 1800 * (window.__cpu || 1)) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, GID);
    await p.evaluate(c => { window.__cpu = c; }, CPU);
    const t0 = await p.evaluate(() => performance.timeOrigin + performance.now());
    const loc = p.locator(sel).first();
    if (phone) await loc.tap();
    else { const bb = await loc.boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await sleep(HOLD); await p.mouse.up(); }
    await sleep(1400 * CPU);
    await cdp.send('Page.stopScreencast').catch(() => {}); cdp.off('Page.screencastFrame', h);
    const jl = await p.evaluate(() => window.__jl);
    casts.push({ dir, frames, geo, t0e: t0 / 1000, jl, press: d });
    await sleep(500 * CPU);
  }
  const mf = path.join(OUT, `jitter-${GROUP}-${DEV}-${CPU}x-${VIEW}-${VX}-${ENGINE}${NOPRESS ? '-nopress' : ''}${CSS ? '-css' : ''}.json`);
  fs.writeFileSync(mf, JSON.stringify(casts));
  const res = JSON.parse(execFileSync('python3', ['-I', path.join(__dirname, 'jitter.py'), mf], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  if (!KEEP) for (const c of casts) fs.rmSync(c.dir, { recursive: true, force: true });
  const sum = { group: GROUP, dev: DEV, cpu: CPU, view: VIEW, vx: VX, engine: ENGINE, errors: errs, presses: res };
  fs.writeFileSync(mf.replace('.json', '-res.json'), JSON.stringify(sum, null, 1));
  console.log(JSON.stringify({ group: GROUP, nopress: NOPRESS, css: !!CSS, dev: DEV, cpu: CPU, view: VIEW, vx: VX, engine: ENGINE, errors: errs.length }));
  for (const r of res) console.log('  ' + Object.entries(r).filter(([k]) => k !== 'trace').map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v * 10) / 10 : v}`).join(' '));
  await b.close();
})();
