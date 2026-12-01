// View changes in three tiers (Display options, View changes: Morph, Fade, Instant):
//   - the default, Morph, makes its view changes as view transitions
//   - Fade and Instant never call document.startViewTransition for a view change (it is
//     wrapped to count its calls), over list, calendar, scopes, day tabs, All week,
//     Horizontal/Vertical and Sessions/Talks
//   - Fade's own animations of the view (#main and what is in it) are opacity alone (and the
//     toolbar glide's translate of the page under it), and each view change has one
//   - Instant animates nothing of the view, and a Vertical day comes in without its slide
//   - the reader's place is kept in every tier as in Morph (the first item under the
//     toolbar, its top on the screen and the scroll, after each press)
//   - auto step down: with the update callback held (a slow device's pause), two slow morphs
//     (in a row, or in three, taking turns with a quick one) step it down to Fade, which the Display options show with the measured pause; it
//     is kept for the next visit; a slow redraw twice under Fade steps on to Instant
//   - the pause counted is the browser's pictures alone: a slow redraw of our own inside the
//     update callback, with quick pictures, never steps down (r48); nor does the visit's
//     first morph count; a step down stored by the older measure (no v: 2) is forgotten once
//   - a tier chosen by hand turns the step down off (and hides the note), as does choosing
//     the tier the page stepped down to; Reset forgets it
//   - reduced motion: every tier instant, the control still there with its line
//   - a phone's taps, Fade: no snapshot either
// usage: node tests/viewtiers.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl } = require('./lib/paths');
const repo = require('./lib/paths').repo(process.argv[2]);
const NOW = '2026-11-26T15:00', DAY = '2026-12-08';
const LAY = l => `#scheduleLayout [data-layout=${l}]`, SC = n => `#scheduleScope > button:nth-of-type(${n})`;
const TAB = d => `#daytabs .daytab[data-day="${d}"]`, ORI = o => `#programOrient [data-orient=${o}]`, LEV = l => `#programLevel [data-level=${l}]`;

let fail = 0;
function check(ok, name, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
}
const errs = [];
const DESK = { viewport: { width: 1280, height: 800 } };
// AIP_ENGINE=flip (tests/run.js --engine flip): Morph is the r47 engine. A "morph" is then a
// change it ran (a txprof record of kind flip), counted where the view-transition run counts
// startViewTransition calls (svt); window.__hold holds the engine's own work at the press (in
// its first scan inside flipStart), which its step down judges (flipJudgeTier), as it holds the
// pictures' update callback for a view transition
const FLIP = process.env.AIP_ENGINE === 'flip';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

// A page with the given display settings stored before its first load (unless some are
// stored by then); startViewTransition counted (and its update callback held `hold` ms
// when window.__hold is set); every Element.animate's target and properties logged.
async function open(b, { display = null, dev = DESK, reduce = false, hash = `day=${DAY}` } = {}) {
  const ctx = await b.newContext({ ...dev, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([display, flip]) => {
    // (a new context starts with nothing stored: no clearing, and no marker to tell a reload,
    // which on a file page was lost now and then, clearing what the test had stored)
    if (display && !localStorage.getItem('aip2026-display')) localStorage.setItem('aip2026-display', JSON.stringify(display));
    window.__svt = []; window.__hold = 0; window.__anims = [];
    const o = Document.prototype.startViewTransition;
    if (o) Document.prototype.startViewTransition = function (cb) {
      window.__svt.push(document.documentElement.dataset.viewTx || '');
      const h = window.__hold;
      return o.call(this, h && cb ? () => { const t = performance.now(); while (performance.now() - t < h); return cb(); } : cb);
    };
    // (the engine's work at the press, held: window.__hold in all, spent by its scans inside
    // flipStart; not the old view's scan made while the switch is held down (flipPrepare,
    // pointerdown), which is no stand-still of the screen and is not what the step down judges)
    if (flip) addEventListener('load', () => {
      const f = window.flipScan, st = window.flipStart;
      if (typeof f !== 'function' || typeof st !== 'function') return;
      let left = 0;
      window.flipStart = function (){ left = window.__hold; try { return st.apply(this, arguments); } finally { left = 0; } };
      window.flipScan = function (){ const h = left, t = performance.now(); left = 0; if (h) while (performance.now() - t < h); return f.apply(this, arguments); };
    });
    const a = Element.prototype.animate;
    Element.prototype.animate = function (kf, opt) {
      try {
        const props = new Set();
        for (const f of Array.isArray(kf) ? kf : [kf || {}]) for (const k of Object.keys(f)) if (!['offset', 'easing', 'composite'].includes(k)) props.add(k);
        const main = document.getElementById('main');
        window.__anims.push({ el: this.id || this.className && String(this.className).split(' ')[0] || this.tagName, main: !!main && (this === main || main.contains(this)), isMain: this === main, pseudo: opt && opt.pseudoElement || '', props: [...props] });
      } catch (e) {}
      return a.apply(this, arguments);
    };
  }, [display, FLIP]);
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${pageUrl(repo)}?now=${NOW}&txprof=1${hash ? '#' + hash : ''}`);
  await p.waitForTimeout(900);
  return { ctx, p };
}
async function settle(p, n0) {
  const t = Date.now();
  while (Date.now() - t < 8000) {
    // (and the engine's change at rest: flipCur gone; none with the flag off)
    const done = await p.evaluate(n0 => { const r = window.__txprof.slice(n0).filter(r => r.sw !== 'fold'); return r.length && r.every(r => r.end !== undefined) && (typeof flipCur === 'undefined' || !flipCur); }, n0);
    if (done) break;
    await p.waitForTimeout(40);
  }
  await p.waitForTimeout(700);
}
// One press: what it did (view transitions, animations, the record's tier and kind) and the
// reader's place after it
async function press(p, sel, phone = false) {
  const n0 = await p.evaluate(() => { window.__svt0 = window.__svt.length; window.__a0 = window.__anims.length; return window.__txprof.length; });
  const l = p.locator(sel).first();
  if (phone) await l.tap(); else await l.click();
  await settle(p, n0);
  return await p.evaluate(([n0, flip]) => {
    const bar = stickyWrap.getBoundingClientRect().bottom;
    const els = [...document.querySelectorAll('#main [data-sid], #main [data-tid], #main [data-s], #main li')].filter(e => { const r = e.getBoundingClientRect(); return r.height && r.top >= bar - 1 && r.top < innerHeight; });
    els.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const e = els[0], recs = window.__txprof.slice(n0).filter(r => r.sw !== 'fold');
    return {
      svt: flip ? recs.filter(r => r.kind === 'flip').length : window.__svt.length - window.__svt0, anims: window.__anims.slice(window.__a0),
      tier: recs.map(r => r.tier || '-').join(','), kind: recs.map(r => (r.kind || '-') + '/' + (r.level || '-')).join(','),
      view: [state.scope, state.layout, state.day, state.orient, state.programTalks ? 't' : 's'].join('/'),
      ghost: !!document.querySelector('.vt-ghost'),
      y: Math.round(scrollY), first: e ? (e.dataset.sid || e.dataset.tid || e.dataset.s || e.textContent.trim().slice(0, 30)) : null, top: e ? Math.round(e.getBoundingClientRect().top) : null,
    };
  }, [n0, FLIP]);
}
// the press series: [label, selector, a view change that fades under Fade]
const SEQ = [
  ['list->cal', LAY('calendar')], ['cal->list', LAY('list')],
  ['prog->agenda', SC(2)], ['agenda->prog', SC(1)],
  ['day next (list)', TAB(3)], ['day->week (list)', TAB('all')], ['week->day (list)', TAB(2)],
  ['list->cal 2', LAY('calendar')], ['day next (cal)', TAB(3)], ['h->v', ORI('v')], ['day prev (vertical)', TAB(2)], ['v->h', ORI('h')],
  ['sess->talks', LEV('talks')], ['talks->sess', LEV('sessions')],
  ['day->week (cal)', TAB('all')], ['week->day (cal)', TAB(2)], ['cal->list 2', LAY('list')],
];
async function series(b, vx) {
  const { ctx, p } = await open(b, { display: vx ? { vx } : null });
  // (the default, unchosen: no step down here, which a busy machine's pauses could set off;
  // the step down has its own checks below)
  if (!vx) await p.evaluate(() => { VX_PAUSE[0] = VX_PAUSE[1] = 1e9; });
  await p.evaluate(() => window.scrollTo({ top: programTop() + 900, behavior: 'instant' }));
  await p.waitForTimeout(500);
  const out = [];
  for (const [name, sel] of SEQ) out.push({ name, ...(await press(p, sel)) });
  await ctx.close();
  return out;
}
async function dialogState(p) {
  await p.click('#displayBtn');
  await p.waitForTimeout(400);
  const st = await p.evaluate(() => ({
    checked: (document.querySelector('input[name="dsVx"]:checked') || {}).value || null,
    note: document.getElementById('dsVxNote').textContent, shown: !!document.getElementById('dsVxGroup').getClientRects().length,
    vx: display.vx || null, auto: localStorage.getItem('aip2026-vx-auto'),
  }));
  return st;
}
// (a reload, a moment after the page's last writes to its storage)
const reload = async p => { await p.waitForTimeout(1500); await p.reload(); };
const closeDialog = async p => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); };

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });

  // --- the three tiers over the same presses (VT_NOSERIES=1 skips them) ---
  if (!process.env.VT_NOSERIES) {
  const M = await series(b, null), F = await series(b, 'fade'), I = await series(b, 'instant');
  const mv = M.filter(r => r.svt > 0).length;
  const tiers = R => R.flatMap(r => r.tier.split(',')).filter(t => t !== '-');
  check(mv >= SEQ.length - 3 && tiers(M).every(t => t === 'morph'), FLIP ? 'Morph (default, the engine): view changes are the engine\'s' : 'Morph (default): view changes are view transitions', `${mv}/${SEQ.length} with one; tiers ${[...new Set(M.map(r => r.tier))].join(' ')}`);
  for (const [T, R] of [['Fade', F], ['Instant', I]]) {
    const vt = R.filter(r => r.svt > 0);
    check(!vt.length, `${T}: no startViewTransition for any view change`, vt.map(r => r.name + ' x' + r.svt).join(', ') || `${R.length} presses, kinds ${[...new Set(R.map(r => r.kind))].join(' ')}`);
    const tierOk = tiers(R).length >= SEQ.length - 2 && tiers(R).every(t => t === T.toLowerCase());
    check(tierOk, `${T}: each record's tier is ${T.toLowerCase()}`, [...new Set(R.map(r => r.tier))].join(' '));
  }
  // Fade: opacity alone on the view (and the glide's translate of #main), one fade each
  const vxProps = new Set(), noFade = [];
  for (const r of F) {
    // (the Vertical day's slide, which takes no snapshot, is kept under Fade: below)
    if (/vertical/.test(r.name)) continue;
    const inView = r.anims.filter(a => a.main && !a.pseudo);
    for (const a of inView) for (const k of a.props) if (!(k === 'opacity' || (a.isMain && k === 'translate'))) vxProps.add(`${r.name}: ${a.el} ${k}`);
    if (!inView.some(a => a.isMain && a.props.includes('opacity'))) noFade.push(r.name);
  }
  check(!vxProps.size, 'Fade: the view animates opacity only', [...vxProps].slice(0, 8).join('; ') || 'opacity (+ glide translate)');
  check(!noFade.length, 'Fade: every view change fades #main in', noFade.join(', ') || `${F.length - 1} fades`);
  // Instant: nothing of the view animates; the Vertical day without its slide
  const iAn = I.filter(r => r.anims.some(a => a.main && !a.pseudo));
  check(!iAn.length, 'Instant: no animation of the view', iAn.map(r => r.name + ': ' + r.anims.filter(a => a.main).map(a => a.el + ' ' + a.props).join(' ')).join('; '));
  const vtI = I.find(r => /vertical/.test(r.name)), vtF = F.find(r => /vertical/.test(r.name));
  check(vtI && !vtI.ghost && !vtI.anims.some(a => a.main), 'Instant: a Vertical day comes in without its slide', JSON.stringify(vtI && { ghost: vtI.ghost, n: vtI.anims.length }));
  check(vtF && vtF.anims.some(a => a.main), 'Fade: a Vertical day keeps its slide (no snapshot)', JSON.stringify(vtF && vtF.anims.filter(a => a.main).map(a => a.el)));
  // place kept: as Morph keeps it
  for (const [T, R] of [['Fade', F], ['Instant', I]]) {
    const diff = [];
    R.forEach((r, i) => {
      const m = M[i];
      if (r.view !== m.view || r.first !== m.first || Math.abs(r.top - m.top) > 3 || Math.abs(r.y - m.y) > 3) diff.push(`${r.name}: ${r.view} ${r.first}@${r.top} y${r.y} vs morph ${m.view} ${m.first}@${m.top} y${m.y}`);
    });
    check(!diff.length, `${T}: the place is kept as Morph keeps it`, diff.slice(0, 4).join(' | ') || `${R.length} presses`);
  }
  console.log('morph   ' + M.map(r => `${r.name}:${r.kind}`).join(' '));
  console.log('fade    ' + F.map(r => `${r.name}:${r.first}@${r.top}`).join(' '));
  }

  // --- auto step down: a slow pause twice running ---
  {
    const { ctx, p } = await open(b);
    await p.evaluate(() => window.scrollTo({ top: programTop() + 900, behavior: 'instant' }));
    await p.waitForTimeout(300);
    const a0 = await press(p, LAY('calendar'));
    check(a0.svt === 1 && a0.tier === 'morph', 'auto: a quick morph keeps Morph', JSON.stringify({ svt: a0.svt, tier: a0.tier }));
    // (a pause between the two thresholds: the single-strike one set out of reach here)
    // (and the run so far forgotten: the quick one's pause, on a busy machine, may be over)
    const P = await p.evaluate(() => { VX_PAUSE[1] = 1e9; vxRun = []; return VX_PAUSE[0]; });
    await p.evaluate(h => { window.__hold = h; }, P + 20);
    const a1 = await press(p, LAY('list'));
    const mid = await p.evaluate(() => localStorage.getItem('aip2026-vx-auto'));
    check(a1.svt === 1 && !mid, 'auto: one slow pause alone does not step down', JSON.stringify({ svt: a1.svt, auto: mid }));
    const a2 = await press(p, LAY('calendar'));
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem('aip2026-vx-auto') || 'null'));
    check(a2.svt === 1 && st && st.tier === 'fade' && st.ms >= P + 20, 'auto: a second slow pause steps down to Fade', JSON.stringify(st));
    const a3 = await press(p, LAY('list'));
    check(a3.svt === 0 && a3.tier === 'fade' && a3.anims.some(a => a.isMain && a.props.includes('opacity')), 'auto: the next change fades, no snapshot', JSON.stringify({ svt: a3.svt, tier: a3.tier }));
    let d = await dialogState(p);
    const m = /paused for about (\d+)ms/.exec(d.note);
    check(d.shown && d.checked === 'fade' && !d.vx && m && +m[1] === st.ms, 'auto: Display options show Fade and the pause measured', JSON.stringify(d));
    await closeDialog(p);
    // kept for the next visit
    await reload(p);
    await p.waitForTimeout(900);
    const a4 = await press(p, LAY('calendar'));
    d = await dialogState(p);
    check(a4.svt === 0 && a4.tier === 'fade' && d.checked === 'fade' && /paused for about/.test(d.note), 'auto: kept for the next visit', JSON.stringify({ svt: a4.svt, tier: a4.tier, note: d.note }));
    // Morph chosen by hand: auto off, the note gone, slow pauses no longer step down
    await p.click('#dsVxGroup label:has(input[value="morph"])');
    await p.waitForTimeout(300);
    const d2 = await p.evaluate(() => ({ vx: display.vx, auto: localStorage.getItem('aip2026-vx-auto'), note: document.getElementById('dsVxNote').textContent, stored: localStorage.getItem('aip2026-display') }));
    check(d2.vx === 'morph' && !d2.auto && !/paused/.test(d2.note) && /"vx":"morph"/.test(d2.stored), 'manual Morph: auto off, note hidden', JSON.stringify(d2));
    await closeDialog(p);
    await p.evaluate(() => { window.__hold = 300; });
    const r1 = await press(p, LAY('list')), r2 = await press(p, LAY('calendar')), r3 = await press(p, LAY('list'));
    const after = await p.evaluate(() => localStorage.getItem('aip2026-vx-auto'));
    check(r1.svt + r2.svt + r3.svt === 3 && !after, 'manual Morph: slow pauses keep morphing', JSON.stringify({ svt: [r1.svt, r2.svt, r3.svt], auto: after }));
    // Reset: back to the page's own choice (Morph, stepping down again)
    await p.evaluate(() => { window.__hold = 0; });
    await p.click('#displayBtn'); await p.waitForTimeout(300);
    await p.click('#dsReset'); await p.waitForTimeout(600);
    const d3 = await p.evaluate(() => ({ vx: display.vx || null, checked: document.querySelector('input[name="dsVx"]:checked').value }));
    check(!d3.vx && d3.checked === 'morph', 'Reset: back to Morph, chosen by the page', JSON.stringify(d3));
    await closeDialog(p);
    await ctx.close();
  }
  // --- auto step down: slow and quick taking turns, two slow in three ---
  {
    const { ctx, p } = await open(b);
    const P = await p.evaluate(() => { VX_PAUSE[1] = 1e9; return VX_PAUSE[0]; });
    const hold = h => p.evaluate(h => { window.__hold = h; }, h);
    await press(p, LAY('calendar'));
    await p.evaluate(() => { vxRun = []; });
    await hold(P + 20); const t1 = await press(p, LAY('list'));
    await hold(0); const t2 = await press(p, LAY('calendar'));
    const mid = await p.evaluate(() => localStorage.getItem('aip2026-vx-auto'));
    await hold(P + 20); const t3 = await press(p, LAY('list'));
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem('aip2026-vx-auto') || 'null'));
    check(t1.svt + t2.svt + t3.svt === 3 && !mid && st && st.tier === 'fade', 'auto: slow, quick, slow steps down to Fade', JSON.stringify({ mid, st }));
    await ctx.close();
  }
  // --- auto step down: one pause over the higher threshold, but not the visit's first ---
  {
    const { ctx, p } = await open(b);
    const P = await p.evaluate(() => VX_PAUSE[1]);
    // (the visit's first, slow: not counted alone; then a quick one; then one slow)
    await p.evaluate(h => { window.__hold = h; }, P + 20);
    const f1 = await press(p, LAY('calendar'));
    await p.evaluate(() => { window.__hold = 0; });
    await press(p, LAY('list'));
    await p.evaluate(() => { vxRun = []; });
    const st1 = await p.evaluate(() => localStorage.getItem('aip2026-vx-auto'));
    await p.evaluate(h => { window.__hold = h; }, P + 20);
    const f2 = await press(p, LAY('calendar'));
    const st2 = await p.evaluate(() => JSON.parse(localStorage.getItem('aip2026-vx-auto') || 'null'));
    check(f1.svt === 1 && !st1 && f2.svt === 1 && st2 && st2.tier === 'fade' && st2.ms >= P + 20, `auto: one pause over ${P}ms steps down, but not the visit's first`, JSON.stringify({ st1, st2 }));
    await ctx.close();
  }
  // --- r48: our own redraw is not counted, only the pictures: a slow redraw (400ms, over
  // both thresholds) inside the update callback, with quick pictures, keeps Morph ---
  {
    const { ctx, p } = await open(b);
    await press(p, LAY('calendar'));
    await p.evaluate(() => { vxRun = []; const f = window.showView; window.showView = function () { const t = performance.now(); while (performance.now() - t < 400); return f.apply(this, arguments); }; });
    const rs = [];
    for (const l of ['list', 'calendar', 'list']) rs.push(await press(p, LAY(l)));
    const st = await p.evaluate(() => ({ auto: localStorage.getItem('aip2026-vx-auto'), run: vxRun.map(Math.round), recs: window.__txprof.filter(r => r.vt).slice(-3).map(r => ({ cb: Math.round(r.cb - r.svt), ours: Math.round(r.after1 - r.cb), nw: Math.round(r.ready - r.after1) })) }));
    const vts = rs.reduce((n, r) => n + r.svt, 0);
    check(vts >= 2 && !st.auto && (FLIP || st.recs.some(r => r.ours >= 400)) && st.run.every(x => x < 400), FLIP ? 'engine: a slow redraw with quick scans does not step down' : 'r48: a slow redraw with quick pictures does not step down', JSON.stringify({ svt: rs.map(r => r.svt), ...st }));
    await ctx.close();
  }
  // --- r48: the visit's first morph is not counted, even in two in three ---
  {
    const { ctx, p } = await open(b);
    const P = await p.evaluate(() => { VX_PAUSE[1] = 1e9; return VX_PAUSE[0]; });
    await p.evaluate(h => { window.__hold = h; }, P + 20);
    await press(p, LAY('calendar'));
    await p.evaluate(() => { window.__hold = 0; });
    await press(p, LAY('list'));
    await p.evaluate(h => { window.__hold = h; }, P + 20);
    await press(p, LAY('calendar'));
    const st = await p.evaluate(() => ({ auto: localStorage.getItem('aip2026-vx-auto'), run: vxRun.map(Math.round) }));
    check(!st.auto && st.run.length === 2, "r48: the visit's first morph is not counted in two in three", JSON.stringify(st));
    await ctx.close();
  }
  // --- r48: a step down stored by the older measure (no v) is forgotten once ---
  {
    const { ctx, p } = await open(b);
    await p.evaluate(() => { localStorage.setItem('aip2026-vx-auto', JSON.stringify({ tier: 'fade', ms: 210, why: 'pause', at: Date.now() })); });
    await reload(p); await p.waitForTimeout(900);
    const o = await press(p, LAY('calendar'));
    const d = await dialogState(p);
    check(o.svt === 1 && o.tier === 'morph' && !d.auto && d.checked === 'morph' && !/paused/.test(d.note), 'r48: an older step down is forgotten, Morph back', JSON.stringify({ svt: o.svt, tier: o.tier, auto: d.auto, checked: d.checked }));
    await closeDialog(p);
    await ctx.close();
  }
  // --- the tier the page chose, chosen again by hand: kept, auto off ---
  {
    const { ctx, p } = await open(b);
    await p.evaluate(() => { localStorage.setItem('aip2026-vx-auto', JSON.stringify({ tier: 'fade', ms: 333, why: 'pause', at: Date.now(), v: 2 })); });
    await reload(p); await p.waitForTimeout(900);
    let d = await dialogState(p);
    check(d.checked === 'fade' && /about 333ms/.test(d.note), 'stored step down read at load', JSON.stringify(d));
    await p.click('#dsVxGroup label:has(input[value="fade"])');
    await p.waitForTimeout(300);
    d = await p.evaluate(() => ({ vx: display.vx, auto: localStorage.getItem('aip2026-vx-auto'), note: document.getElementById('dsVxNote').textContent }));
    check(d.vx === 'fade' && !d.auto && !/about/.test(d.note), 'manual Fade (the one shown): auto off, note hidden', JSON.stringify(d));
    await closeDialog(p);
    // an old step down (over a week) is not used
    await p.evaluate(() => { localStorage.removeItem('aip2026-display'); localStorage.setItem('aip2026-vx-auto', JSON.stringify({ tier: 'fade', ms: 333, why: 'pause', at: Date.now() - 8 * 864e5, v: 2 })); });
    await reload(p); await p.waitForTimeout(900);
    const o = await press(p, LAY('calendar'));
    check(o.svt === 1 && o.tier === 'morph', 'a step down over a week old is forgotten', JSON.stringify({ svt: o.svt, tier: o.tier }));
    await ctx.close();
  }
  // --- Fade to Instant: two slow redraws under Fade ---
  {
    const { ctx, p } = await open(b);
    await p.evaluate(() => { localStorage.setItem('aip2026-vx-auto', JSON.stringify({ tier: 'fade', ms: 300, why: 'pause', at: Date.now(), v: 2 })); });
    await reload(p); await p.waitForTimeout(900);
    await p.evaluate(() => { const f = window.showView; window.showView = function () { const t = performance.now(); while (performance.now() - t < 560); return f.apply(this, arguments); }; });
    const s1 = await press(p, LAY('calendar')), s2 = await press(p, LAY('list'));
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem('aip2026-vx-auto') || 'null'));
    const s3 = await press(p, LAY('calendar'));
    const d = await dialogState(p);
    check(s1.tier === 'fade' && s2.tier === 'fade' && st && st.tier === 'instant' && s3.tier === 'instant' && !s3.anims.some(a => a.main) && d.checked === 'instant' && /Redrawing a view took about \d+ms/.test(d.note),
      'auto: two slow redraws under Fade step on to Instant', JSON.stringify({ st, s3: s3.tier, note: d.note }));
    await ctx.close();
  }
  // --- reduced motion: instant whatever the tier, the control still there ---
  for (const vx of [null, 'morph', 'fade']) {
    const { ctx, p } = await open(b, { reduce: true, display: vx ? { vx } : null });
    const r1 = await press(p, LAY('calendar')), r2 = await press(p, SC(2)), r3 = await press(p, TAB('all'));
    const rs = [r1, r2, r3];
    const d = await dialogState(p);
    check(rs.every(r => !r.svt && !r.anims.some(a => a.main)) && d.shown && /Reduce motion is on/.test(d.note),
      `reduced motion (${vx || 'default'}): instant, the control shows its line`, JSON.stringify({ svt: rs.map(r => r.svt), kinds: rs.map(r => r.kind), note: d.note, checked: d.checked }));
    await ctx.close();
  }
  // --- the control: a segmented radio group, keyboard ---
  {
    const { ctx, p } = await open(b);
    await p.click('#displayBtn'); await p.waitForTimeout(300);
    await p.focus('input[name="dsVx"][value="morph"]');
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(300);
    const k = await p.evaluate(() => ({ vx: display.vx, focus: document.activeElement.value, legend: document.querySelector('#dsVxGroup legend').textContent, issue: issueDisplay() }));
    check(k.vx === 'fade' && k.focus === 'fade' && k.legend === 'View changes' && /view changes fade/.test(k.issue), 'the control: arrow keys choose, stored, in the issue summary', JSON.stringify(k));
    await ctx.close();
  }
  // --- a phone, Fade: taps, no snapshot ---
  {
    const { ctx, p } = await open(b, { dev: PHONE, display: { vx: 'fade' } });
    const rs = [];
    for (const sel of [LAY('calendar'), SC(2), SC(1), TAB('all'), TAB(2), LAY('list')]) rs.push(await press(p, sel, true));
    check(rs.every(r => !r.svt && r.tier === 'fade'), 'phone, Fade: no snapshot for taps', JSON.stringify(rs.map(r => [r.svt, r.tier, r.view])));
    await ctx.close();
  }

  check(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(`FAILS ${fail}`);
  process.exit(fail ? 1 : 0);
})();
