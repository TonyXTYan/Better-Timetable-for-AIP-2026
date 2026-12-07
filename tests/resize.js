// Resizes as a foldable phone (narrow outer screen, wide near-square inner one) and an
// iPad (Split View, Slide Over, Stage Manager) make them, in Chromium on file://:
//  1. --toolbar-h on the root matches the toolbar after a resize, folded or not, at rest
//     or mid-fold (the unfold that crossing the phone width sets off kept the slim 49px).
//  2. With side insets (set on the root as the safe-area variables, as WebKit would
//     report them), the details (each pop-up width), Display options, Move and Build stay
//     inside the usable width.
// usage: node tests/resize.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const REPO = repo(process.argv[2]);
const BASE = pageUrl(REPO) + '?now=2026-12-08T11:40';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
// the safe-area variables the page reads (set inline on the root: they win over env())
const INSET_VARS = ['--app-safe-t', '--app-safe-r', '--app-safe-b', '--app-safe-l'];
const ready = async p => { await p.waitForFunction(() => document.body.classList.contains('ready')); await p.waitForTimeout(200); };

(async () => {
  const b = await chromium.launch();
  const open = async (w, h, hash = '', o = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, ...o });
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.errs = errs;
    await p.goto(BASE + hash); await ready(p);
    return [c, p];
  };
  // the root's --toolbar-h against the bar as it shows (TB.h too), once all is still
  const bar = p => p.evaluate(() => ({ on: TB.on, anim: !!TB.anim, h: TB.h,
    root: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toolbar-h')),
    wrap: Math.round(stickyWrap.getBoundingClientRect().height) }));
  const still = p => p.waitForFunction(() => !TB.anim && !TB.shift && !stickyWrap.classList.contains('tb-anim'), null, { timeout: 3000 }).then(() => p.waitForTimeout(250));
  const fold = async p => {
    await p.evaluate(() => scrollTo({ top: programTop() + 2400, behavior: 'instant' }));
    await p.waitForTimeout(200);
    await p.evaluate(() => tbCompact(true));
    await still(p);
  };
  try {
    // 1. --toolbar-h after a resize
    for (const [what, w0, h0, w1, h1, mid, motion] of [
      ['folded phone, opened to a wide screen', 390, 844, 800, 900, false, 'no-preference'],
      ['folded phone, opened to a wide screen (reduced motion)', 390, 844, 800, 900, false, 'reduce'],
      ['folded phone, to the 690px inner screen (still a phone)', 390, 844, 690, 840, false, 'no-preference'],
      ['folded wide window, narrowed to a phone', 1024, 900, 390, 844, false, 'no-preference'],
      ['mid-fold, opened to a wide screen', 390, 844, 840, 690, true, 'no-preference'],
    ]){
      const [c, p] = await open(w0, h0, '', { reducedMotion: motion });
      try {
        if (mid){
          await p.evaluate(() => scrollTo({ top: programTop() + 2400, behavior: 'instant' }));
          await p.waitForTimeout(200);
          await p.evaluate(() => tbCompact(true));
        } else await fold(p);
        const f = await bar(p);
        await p.setViewportSize({ width: w1, height: h1 });
        await p.waitForTimeout(100);
        await still(p);
        const a = await bar(p);
        ok((mid || f.on) && a.root === a.wrap && a.h === a.wrap && !p.errs.length,
          `1. ${what}: --toolbar-h ${a.root}px, bar ${a.wrap}px, TB.h ${a.h} (folded ${f.wrap}px, root ${f.root}px; after: folded ${a.on})${p.errs.length ? ' errors ' + p.errs : ''}`);
      } finally { await c.close(); }
    }
    // unfolded, a change of width that changes the bar's height (it wraps to more rows)
    {
      const [c, p] = await open(1280, 900);
      try {
        await p.evaluate(() => scrollTo({ top: programTop() + 600, behavior: 'instant' }));
        await p.waitForTimeout(200);
        const f = await bar(p);
        await p.setViewportSize({ width: 760, height: 800 });
        await p.waitForTimeout(100); await still(p);
        const a = await bar(p);
        ok(!a.on && a.root === a.wrap && f.wrap !== a.wrap, `1. unfolded bar, 1280 -> 760 wide: --toolbar-h ${a.root}px, bar ${a.wrap}px (was ${f.wrap}px)`);
      } finally { await c.close(); }
    }
    // 2. Dialogs inside the usable width with side insets
    for (const [w, h, ins] of [[951, 585, [20, 59, 16, 59]], [1024, 768, [0, 59, 0, 59]], [760, 800, [24, 59, 24, 59]], [844, 390, [0, 59, 21, 59]], [690, 840, [24, 30, 24, 30]]]){
      const [c, p] = await open(w, h, '', { reducedMotion: 'reduce' });
      try {
        await p.evaluate(([v, ins]) => v.forEach((n, i) => document.documentElement.style.setProperty(n, ins[i] + 'px')), [INSET_VARS, ins]);
        const inside = sel => p.evaluate(([sel, [t, r, b, l]]) => {
          const q = document.querySelector(sel).getBoundingClientRect();
          return { ok: q.left >= l - 1 && q.right <= innerWidth - r + 1 && q.top >= t - 1 && q.bottom <= innerHeight - b + 1, at: [q.left, q.top, q.right, q.bottom].map(Math.round) };
        }, [sel, ins]);
        const sid = await p.evaluate(() => document.querySelector('#agenda .card[data-sid]').dataset.sid);
        for (const popw of ['', 'narrow', 'full']){
          await p.evaluate(([popw, sid]) => { if (popw) document.documentElement.dataset.popw = popw; else delete document.documentElement.dataset.popw; openEventDialog(null, sid, ''); }, [popw, sid]);
          await p.waitForTimeout(300);
          const r = await inside('#eventDialog');
          // (a phone's, upright or on its side, is a sheet across the usable width)
          const sheet = w <= 720 || h <= 500;
          ok(r.ok && (!sheet || (Math.abs(r.at[0] - ins[3]) <= 1 && Math.abs(r.at[2] - (w - ins[1])) <= 1)), `2. ${w}x${h} insets ${ins}: details (${popw || 'wide'})${sheet ? ', a sheet across the usable width,' : ''} at ${r.at}`);
          await p.evaluate(() => closeEventDialog()); await p.waitForTimeout(250);
        }
        for (const [name, go, sel, close] of [
          ['Display options', () => displayBtn.click(), '#displayDialog', () => displayDialog.close()],
          ['Move', () => openMoveDialog(null), '#moveDialog', () => moveDialog.close()],
          ['Build', () => openBuild(null), '#buildDialog', () => buildDialog.close()],
        ]){
          await p.evaluate(go); await p.waitForTimeout(300);
          const r = await inside(sel);
          ok(r.ok, `2. ${w}x${h} insets ${ins}: ${name} at ${r.at}`);
          await p.evaluate(close); await p.waitForTimeout(250);
        }
        ok(!p.errs.length, `2. ${w}x${h}: no page errors ${p.errs}`);
      } finally { await c.close(); }
    }
  } finally { await b.close(); }
  console.log('FAILS', fails);
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
