// The prototype engine (?engine=flip, src/js/35-flip.js) in every browser Playwright has here:
// chromium, firefox, webkit (each skipped when it is not installed: locally only Chromium is;
// the workflow .github/workflows/xbrowser.yml installs all three).
// node tools/perf/xbrowser.js [--browsers chromium,firefox,webkit] [--devs d1280,p390]
//   [--out <file.json>] [--repo <dir>] [--cases a,b] [--trace-place] [--hold N] [--holds 1]
//   --hud 1: the flag-on (engine) runs also take ?d22=1&hud=1 and print, per press, the page's own readout: hit or miss
//     (and why), press -> first moving frame, click -> first frame painted with the new view (WebKit on CI: the Mac numbers)
//   --hold N: every press is held N ms (mouse down, wait, up; on the phone size too: a mouse or pen press
//   at that width, as touch has no hold here) before it is released. 0 (the default): a click or tap, as before.
//   --holds 1: adds one hold case per device (layout-day-hold, List <-> Calendar, and orient-hold, the
//   Horizontal <-> Vertical day calendar; 120ms holds), run in every browser like the others, with the
//   same checks; a case's own hold wins over --hold. Off by default, so a run without it is as it was.
//   --trace-place: for each step, the place's trail (every scroll the page makes, with its
//   caller; scroll events; the engine's phases and the anchor it keeps; layPrep/layLand/
//   showView), and for a step that does not settle, what is still busy; printed under a
//   failing case and kept in the report
// For each browser, device and case: the page at a scrolled place, a series of switches,
// each run once with the flag on (engine=flip) and once off (engine=vt: view transitions
// where the browser has them, else the page's own fallback), and checked:
//   errors   no page errors, and no console errors but a resource the browser would not
//            load (WebKit refuses some fetches it would make from file://; the page is served
//            over http://127.0.0.1 by a tiny static server here, so that should not happen)
//   engine   flip: the engine ran (a txprof record of kind flip for each change of the kinds
//            it takes), and left nothing behind (no ghost layer, no script animation running
//            in #main 1.6s on; the page's own CSS animations, a star's, are not its)
//   place    (where this browser's flag-off page lands elsewhere than Chromium's, the flag-on
//            page matching Chromium's flag on and off is noted, not failed: the check needs
//            Chromium in the same run, run first)
//   place    the place kept: the first item under the toolbar (its key and screen top) after
//            each switch is the same with the flag on as off (2px); with no item, the page's
//            scroll. (A list's scroll itself can differ while the item stays put: time blocks
//            above it are at their estimated heights until drawn, seen once, 193px)
//   frames   from the press to 1.2s on, by requestAnimationFrame: the longest frame gap
//            (gapMax) and a rough fps while the view moves (the first 600ms after the press)
// Exits 1 if any check failed in a browser that ran. Writes a JSON report (--out).
const path = require('path'), fs = require('fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const HUD = +arg('hud', 0);   // --hud 1: the flag-on runs add ?d22=1&hud=1 (Decision 22) and report the page's press timings (see below)
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const pw = require(W + '/tests/lib/pw');
// (the page over http from a tiny static server of the repo folder, not file://: WebKit
// refuses a null origin's fetches, a console error with the flag on and off alike)
const http = require('http');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
let BASE = '';
const pageUrl = () => BASE + '/index.html';
function serve(){
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(W, path.normalize(u).replace(/^([/\\])+/, ''));
    if (!f.startsWith(W) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => { BASE = `http://127.0.0.1:${srv.address().port}`; ok(srv); }));
}
const KNOWN = /Failed to load resource|Access-Control-Allow-Origin/;
const REF = new Map();   // (Chromium's steps, flag on and off, by device and case: the reference, run first)
const ONLY = arg('cases', ''), TRACE = process.argv.includes('--trace-place');
const BROWSERS = (b => b.includes('chromium') ? ['chromium', ...b.filter(x => x !== 'chromium')] : b)(arg('browsers', 'chromium,firefox,webkit').split(',')), DEVS = arg('devs', 'd1280,p390').split(',');
const OUT = path.resolve(arg('out', path.join(W, 'tools', 'perf', 'out', 'xbrowser.json')));
const HOLD = +arg('hold', 0), HOLDS = +arg('holds', 0) ? 1 : 0;
const NOW = '2026-11-26T15:00', DAY = '2026-12-08';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORI = o => `#programOrient [data-orient=${o}]`, LEV = l => `#programLevel [data-level=${l}]`;
const LAY = l => `#scheduleLayout [data-layout=${l}]`, SC = n => `#scheduleScope > button:nth-of-type(${n})`, TAB = d => `#daytabs .daytab[data-day="${d}"]`;
const STARS = ['s187737', 'c187740', 'c187610', 's187549', 's187506'];
const CASES = [
  { name: 'layout-day', hash: `day=${DAY}`, at: 900, seq: [LAY('calendar'), LAY('list'), LAY('calendar'), LAY('list')] },
  { name: 'layout-day-v', hash: `day=${DAY}&orient=v`, at: 900, seq: [LAY('calendar'), LAY('list')] },
  { name: 'layout-week', hash: '', at: 900, seq: [LAY('calendar'), LAY('list')] },
  { name: 'scope-list', hash: `day=${DAY}`, at: 600, seq: [SC(2), SC(1), SC(2), SC(1)] },
  { name: 'scope-cal', hash: `layout=calendar&day=${DAY}&orient=h`, at: 0, seq: [SC(2), SC(1)] },
  { name: 'day-tabs', hash: `layout=calendar&day=${DAY}&orient=h`, at: 0, seq: [TAB(3), TAB(4), TAB(2)] },
  { name: 'day-tabs-list', hash: `day=${DAY}`, at: 400, seq: [TAB(3), TAB(2)] },
  { name: 'orient', hash: `layout=calendar&day=${DAY}&orient=h`, at: 200, seq: [ORI('v'), ORI('h')] },
  { name: 'level-h', hash: `layout=calendar&day=${DAY}&orient=h`, at: 200, seq: [LEV('talks'), LEV('sessions')] },
  { name: 'level-v', hash: `layout=calendar&day=${DAY}&orient=v`, at: 200, seq: [LEV('talks'), LEV('sessions')] },
  { name: 'week-cal', hash: `layout=calendar&day=${DAY}&orient=h`, at: 0, seq: [TAB('all'), TAB(2)] },
  { name: 'week-list', hash: `day=${DAY}`, at: 400, seq: [TAB('all'), TAB(2)] },
];
// (--holds 1: held presses, on each device in each browser: the layout switch, and Horizontal <-> Vertical)
if (HOLDS) CASES.push(
  { name: 'layout-day-hold', hash: `day=${DAY}`, at: 900, seq: [LAY('calendar'), LAY('list'), LAY('calendar'), LAY('list')], hold: 120 },
  { name: 'orient-hold', hash: `layout=calendar&day=${DAY}&orient=h`, at: 200, seq: [ORI('v'), ORI('h')], hold: 120 },
);
// (the cases whose switches the engine takes; one with no withTransition record (a change the
// page applies at once) is not asked to)
const FLIP_KINDS = new Set(['layout-day-hold', 'orient-hold', 'layout-day', 'layout-day-v', 'layout-week', 'scope-list', 'scope-cal', 'day-tabs', 'day-tabs-list', 'orient', 'level-h', 'level-v', 'week-cal', 'week-list']);
async function run(b, name, dev, c, engine){
  const phone = dev === 'p390';
  const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: name !== 'firefox', deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(st => { if (!sessionStorage.getItem('__x')){ sessionStorage.setItem('__x', '1'); localStorage.setItem('aip2026-stars', JSON.stringify(st)); localStorage.setItem('aip2026-display', JSON.stringify({ vx: 'morph' })); } }, STARS);
  if (TRACE) await ctx.addInitScript(() => {
    window.__pt = []; const now = () => Math.round(performance.now()), who = () => (new Error().stack || '').split('\n').slice(2, 5).map(l => (l.match(/(?:at |^)([\w$.<>]+)[ @(]/) || [])[1] || '?').join('<');
    const log = (...a) => { const t = window.__pt; if (t.length < 400) t.push(now() + ' ' + a.join(' ')); };
    for (const [o, ks] of [[window, ['scrollTo', 'scrollBy']], [Element.prototype, ['scrollIntoView', 'scrollTo', 'scrollBy']]]) for (const k of ks){ const f = o[k]; o[k] = function(...a){ const y = scrollY; const r = f.apply(this, a); log(k, JSON.stringify(a).slice(0, 60), this === window ? 'win' : (this.id || this.className || '').toString().slice(0, 20), 'y' + Math.round(y) + '->' + Math.round(scrollY), who()); return r; }; }
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get(){ return d.get.call(this); }, set(v){ const y = scrollY; d.set.call(this, v); if (this === document.scrollingElement || this === document.documentElement) log('scrollTop=', Math.round(v), 'y' + Math.round(y) + '->' + Math.round(scrollY), who()); } });
    addEventListener('scroll', e => { if (e.target === document) log('scroll y' + Math.round(scrollY)); }, { capture: true, passive: true });
    addEventListener('load', () => {
      for (const n of ['layAnchor', 'flipStart', 'flipScan', 'flipLayer', 'flipAnchorKeep', 'layPrep', 'layLand', 'showView', 'scopeGo', 'dayScroll', 'scrollToProgramTop', 'tbShiftGo', 'tbShiftEnd']){
        const f = window[n]; if (typeof f !== 'function') continue;
        window[n] = function(...a){
          if (n === 'flipAnchorKeep' && a[0]) log('anchor', (a[0].el.dataset.sid || a[0].el.dataset.tid || a[0].el.className), 'was@' + Math.round(a[0].top), 'now@' + Math.round(a[0].el.getBoundingClientRect().top));
          log('>' + n, 'y' + Math.round(scrollY)); const r = f.apply(this, a);
          // (the place read and what straight back has: layAnchor's answer and layBack)
          const lb = typeof layBack !== 'undefined' && layBack ? ` layBack ${layBack.key} top${Math.round(layBack.top)} now${layBack.el.isConnected ? Math.round(layBack.el.getBoundingClientRect().top) : 'gone'} left${Math.round(layBack.left)}/${layBack.el.isConnected ? Math.round(layBack.el.getBoundingClientRect().left) : '-'} y${Math.round(layBack.y)} ret ${layBack.ret}` : '';
          log('<' + n, 'y' + Math.round(scrollY) + (n === 'layAnchor' && r ? ` -> ${r.key} y${Math.round(r.y)} from${Math.round(r.from)} again ${r.again} keys ${r.keys.slice(0, 3).join(',')}` : '') + (n === 'layAnchor' || n === 'layLand' ? lb : '')); return r;
        };
      }
    });
  });
  await ctx.addInitScript(() => {
    addEventListener('click', () => { window.__xbPress = performance.now(); }, true);
    // (a list's lazy fill finished: listLazyDone, wrapped once the page's scripts are in)
    addEventListener('DOMContentLoaded', () => { const f = window.listLazyDone; if (typeof f === 'function') window.listLazyDone = function(){ window.__xbLazy = performance.now(); return f.apply(this, arguments); }; });
  });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !KNOWN.test(m.text())) errs.push('console: ' + m.text()); });
  await p.goto(`${pageUrl()}?now=${NOW}&engine=${engine}&txprof=1&txmo=0${HUD && engine === 'flip' ? '&d22=1&hud=1' : ''}${c.hash ? '#' + c.hash : ''}`);
  await p.waitForTimeout(1500);
  // (the page at rest before the first press: a list (All week's above all) fills its time
  // blocks lazily after load, and then measures their heights in idle time; on a runner that
  // stalls (macOS WebKit, 1s and more) the first press could land before or after that, and
  // the place it reads, with the flag on or off alike, differed by run (y350 / y436). Wait for
  // the fill's end, then a second of quiet)
  await p.waitForFunction(() => !document.querySelector('#agenda .block, #agenda .day-section') || state.layout !== 'list' || window.__xbLazy, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await p.waitForFunction(() => !window.__xbLazy || performance.now() - window.__xbLazy > 1000, null, { timeout: 30000, polling: 100 }).catch(() => {});
  // (and only then scrolled to the case's place: scrolled before, the place read at the first
  // press depended on whether the fill's heights came in above it before or after the
  // scroll, and WebKit, with no scroll anchoring, kept the scroll, not what was under it: the
  // phone's All week list, macOS, 27px either way between runs, flag on or off alike)
  if (c.at){
    await p.evaluate(at => window.scrollTo({ top: programTop() + at, behavior: 'instant' }), c.at);
    await p.waitForTimeout(600);
  }
  const steps = [];
  // (each press out of the page's undo window for the one before it: List <-> Calendar
  // pressed back within 1000ms x motionK (2 at Normal) undoes it, from where it began
  // (layUndo); a press landing on one side of that line or the other, by a runner's speed,
  // took one path with the flag on and the other with it off: Windows Firefox, #2 and #3
  // 420px apart. Every press now lands after it, the same way each time)
  let lastPress = 0;
  const undoMs = await p.evaluate(() => 1000 * (typeof motionK === 'function' ? motionK() : 2) + 300);
  for (const sel of c.seq){
    await p.evaluate(() => {
      window.__rf = [];
      const t0 = performance.now();
      const tick = t => { window.__rf.push(t - t0); if (t - t0 < 1200) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const r0 = await p.evaluate(() => { window.__flipStat = null; if (window.__pt) window.__pt = []; return window.__txprof.length; });
    const l = p.locator(sel).first();
    // (timed in the page, from when its click handler saw the last press: the runner's own
    // clock starts earlier than a slow browser's dispatch, which shortened the wait there
    // (Windows Firefox: the flag-on page then took the undo path))
    if (lastPress) await p.waitForFunction(ms => performance.now() - (window.__xbPress || 0) >= ms, undoMs, { timeout: 15000, polling: 50 }).catch(() => {});
    lastPress = 1;
    const hold = c.hold ?? HOLD;
    if (hold > 0){
      // (held: the pointer on the middle of it, down, wait, up)
      const bb = await l.boundingBox();
      await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await p.mouse.down(); await sleep(hold); await p.mouse.up();
    } else if (phone) await l.tap(); else await l.click();
    await sleep(1600);
    // (then settled: no change pending or moving (viewTx, the engine's flipCur, data-flip),
    // no finite animation running in #main, and two quiet frames; WebKit, rendering in
    // software in CI, is given up to 10s, the others 4s. One that never settles is a failure)
    const settled = await p.evaluate(lim => new Promise(ok => {
      const t0 = performance.now();
      const busy = () => (typeof viewTx !== 'undefined' && viewTx) || (typeof flipCur !== 'undefined' && flipCur) || (typeof flipKindNow !== 'undefined' && !!flipKindNow) || document.documentElement.dataset.flip !== undefined
        // (script animations only, the engine's and the page's own: a CSS animation (a star's
        // pop) can stay 'running' at 0 in Firefox while its element is not drawn)
        || document.getElementById('main').getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect && a.animationName === undefined && a.transitionProperty === undefined && a.effect.getComputedTiming().iterations !== Infinity);
      let quiet = 0;
      const tick = () => {
        quiet = busy() ? 0 : quiet + 1;
        if (quiet >= 2) ok(Math.round(performance.now() - t0));
        else if (performance.now() - t0 > lim){
          // (what is still busy, for --trace-place)
          if (window.__pt) window.__pt.push('UNSETTLED viewTx=' + !!(typeof viewTx !== 'undefined' && viewTx) + ' flipCur=' + !!(typeof flipCur !== 'undefined' && flipCur) + ' flip=' + (typeof flipKindNow !== 'undefined' ? flipKindNow : document.documentElement.dataset.flip) + ' y' + Math.round(scrollY) + ' anims: '
            + document.getElementById('main').getAnimations({ subtree: true }).filter(a => a.playState === 'running').slice(0, 8).map(a => (a.animationName || a.transitionProperty || 'js') + '@' + ((a.effect.target && (a.effect.target.className || a.effect.target.id)) + '').slice(0, 30) + ' t' + Math.round(a.currentTime) + '/' + JSON.stringify(a.effect.getComputedTiming().endTime)).join(' | '));
          ok(-1);
        }
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), name === 'webkit' ? 10000 : 4000);
    const st = await p.evaluate(r0 => {
      const bar = stickyWrap.getBoundingClientRect().bottom;
      const els = [...document.querySelectorAll('#main [data-sid], #main [data-tid]')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 2 && r.top >= bar - 1 && r.top < innerHeight; });
      els.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const e = els[0], rf = window.__rf;
      const gaps = rf.slice(1).map((t, i) => t - rf[i]);
      const mv = rf.filter(t => t < 600);
      const running = [...document.getElementById('main').getAnimations({ subtree: true })].filter(a => a.playState === 'running' && a.effect && a.animationName === undefined && a.transitionProperty === undefined && a.effect.getComputedTiming().iterations !== Infinity && !(a.effect.target && a.effect.target.closest && a.effect.target.closest('.sticky-wrap')))
        .map(a => `${a.animationName || a.transitionProperty || 'js'}@${a.effect.target && (a.effect.target.id || a.effect.target.className || a.effect.target.tagName)}`.slice(0, 60));
      return { view: [state.scope, state.layout, state.day].join('/'), y: Math.round(scrollY), first: e ? (e.dataset.tid ? 't' + e.dataset.tid : 's' + e.dataset.sid) : null, top: e ? Math.round(e.getBoundingClientRect().top) : null,
        flip: window.__flipStat, layers: document.querySelectorAll('.flip-layer').length, running, vt: !!document.startViewTransition,
        gapMax: gaps.length ? Math.round(Math.max(...gaps)) : null, fps: mv.length > 1 ? Math.round((mv.length - 1) / ((mv[mv.length - 1] - mv[0]) / 1000)) : null,
        // (the switch went through withTransition: a txprof record of a kind the engine takes)
        tx: window.__txprof.slice(r0).map(r => r.kind || r.sw).join(',') };
    }, r0);
    // (--hud 1: the page's own readout of this press, ?hud=1: hit or miss, press -> the first
    // frame the view moved, click -> the first frame painted with the new view)
    if (HUD && engine === 'flip'){ await sleep(300); st.hud = await p.evaluate(() => (window.__hud || []).slice(-1)[0] || null); }
    if (TRACE) st.trail = await p.evaluate(() => { const t = window.__pt || []; window.__pt = []; return t; });
    steps.push({ sel, settled, ...(hold ? { hold } : {}), ...st });
  }
  await ctx.close();
  return { steps, errs };
}
(async () => {
  const srv = await serve();
  const report = { at: new Date().toISOString(), base: BASE, browsers: {} };
  let bad = 0;
  for (const name of BROWSERS){
    let b;
    try { b = await pw[name].launch(); }
    catch (e){ report.browsers[name] = { skipped: String(e.message).split('\n')[0] }; console.log(`${name}: skipped (${String(e.message).split('\n')[0].slice(0, 120)})`); continue; }
    const R = report.browsers[name] = { version: b.version(), cases: [] };
    for (const dev of DEVS) for (const c of CASES.filter(c => !ONLY || ONLY.split(',').includes(c.name))){
      const on = await run(b, name, dev, c, 'flip'), off = await run(b, name, dev, c, 'vt');
      const checks = [], notes = [];
      if (on.errs.length) checks.push('errors(flip): ' + on.errs.slice(0, 3).join(' | '));
      if (off.errs.length) checks.push('errors(off): ' + off.errs.slice(0, 3).join(' | '));
      on.steps.forEach((s, i) => {
        const z = off.steps[i];
        if (FLIP_KINDS.has(c.name) && s.tx && !s.tx.includes('flip')) checks.push(`#${i} flip did not run (${s.tx})`);
        if (s.settled < 0) checks.push(`#${i} did not settle`);
        if (s.layers || s.running.length) checks.push(`#${i} left behind: ${s.layers} layers, animations ${s.running.join(' ')}`);
        const same = (a, b) => a && b && a.view === b.view && a.first === b.first && Math.abs(a.top - b.top) <= 2 && (a.first !== null || Math.abs(a.y - b.y) <= 2);
        // (the place: the same as with the flag off; or, where this browser's flag-off page
        // itself lands elsewhere than Chromium's, the same as the flag-on page in Chromium,
        // which is the same as Chromium's off: the engine then keeps the page's place as it is
        // meant to be, and it is the view transition path that differs here (WebKit's misses
        // List <-> Calendar's straight back that Chromium's takes). Noted, not failed)
        const ref = REF.get(`${dev}/${c.name}`), rs = ref && ref.flip[i], ro = ref && ref.off[i];
        if (z && !same(s, z)){
          if (name !== 'chromium' && same(s, rs) && same(rs, ro) && !same(z, ro)) notes.push(`#${i} place: off differs from Chromium (off ${z.view} ${z.first}@${z.top} y${z.y}; flip here = Chromium's flip and off ${s.first}@${s.top} y${s.y})`);
          else checks.push(`#${i} place: flip ${s.view} ${s.first}@${s.top} y${s.y} / off ${z.view} ${z.first}@${z.top} y${z.y}`);
        }
      });
      const gap = Math.max(...on.steps.map(s => s.gapMax || 0)), gapOff = Math.max(...off.steps.map(s => s.gapMax || 0));
      const fps = on.steps.map(s => s.fps).filter(Boolean).sort((a, b) => a - b), fpsOff = off.steps.map(s => s.fps).filter(Boolean).sort((a, b) => a - b);
      const med = xs => xs.length ? xs[Math.floor(xs.length / 2)] : null;
      if (name === 'chromium') REF.set(`${dev}/${c.name}`, { flip: on.steps, off: off.steps });
      const row = { dev, case: c.name, ok: !checks.length, checks, notes, gapMax: gap, gapMaxOff: gapOff, fps: med(fps), fpsOff: med(fpsOff), items: on.steps.map(s => s.flip ? s.flip.items : null), steps: { flip: on.steps, off: off.steps } };
      R.cases.push(row);
      if (!row.ok) bad++;
      if (HUD) for (const [k, st] of on.steps.entries()) if (st.hud) console.log(`    hud #${k} ${st.hud.name}: ${st.hud.res}, press→move ${st.hud.move}ms, click→paint ${st.hud.paint}ms`);
      console.log(`${name} ${R.version} ${dev} ${c.name}: ${row.ok ? 'PASS' : 'FAIL'} gapMax ${gap}ms (off ${gapOff}) fps ${row.fps} (off ${row.fpsOff}) items ${row.items.join(',')}${checks.length ? '\n    ' + checks.join('\n    ') : ''}${notes.length ? '\n    note ' + notes.join('\n    note ') : ''}`);
      if (TRACE && !row.ok) for (const [eng, r] of [['flip', on], ['off', off]]) r.steps.forEach((st, k) => { console.log(`    -- ${eng} #${k} ${st.sel} settled ${st.settled} -> ${st.view} ${st.first}@${st.top} y${st.y}`); for (const l of st.trail || []) console.log('       ' + l); });
    }
    await b.close();
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
  const ran = Object.values(report.browsers).filter(x => !x.skipped).length;
  console.log(`xbrowser: ${ran} browser(s) ran, ${bad} case(s) failed; report ${OUT}`);
  srv.close();
  process.exit(bad || !ran ? 1 : 0);
})();
