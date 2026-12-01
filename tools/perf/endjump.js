// The end of a morph against the page it leaves, for the page's view transitions (Morph):
// does anything the morph moved jump when it ends? A morph's moves are worked out from where
// the named items are when its new picture is taken (mx.after, at the end of the update), and
// end there; the live page shows from the end on. So an item that has moved meanwhile (the
// page scrolled, or laid out again under the transition: lazy fills, a late scroll restore,
// scroll anchoring) jumps from where the morph left it to where it is. For each switch, each
// named item's box at the transition's ready (its new picture just taken: where the morph
// ends), at finished (the last frame, the live page about to show) and two frames on, and the
// page's scroll at each. Per item, the jump in px (the larger of |dx|, |dy|, |dw|, |dh|).
// Fails (exit 1) on any jump over --max (1px), or a switch with no view transition seen.
// (Ported from the flip engine's tools/perf/endjump.js on proto/flip-engine-r47, which
// measured the engine's ghosts at flipEnd; the same cases.)
// node tools/perf/endjump.js [--dev d1280|p390] [--cases a,b] [--max 1] [--v 1] [--repo dir]
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const { chromium } = require(W + '/tests/lib/pw');
const { pageUrl } = require(W + '/tests/lib/paths');
const DEV = arg('dev', 'd1280'), MAX = +arg('max', 1), VERB = +arg('v', 0), ONLY = arg('cases', '');
const phone = DEV.startsWith('p');
const ctxOpts = phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } };
const D = '2026-12-08', LAY = l => `#scheduleLayout [data-layout=${l}]`, ORI = o => `#programOrient [data-orient=${o}]`;
const CASES = [
  { name: 'day-top', hash: `day=${D}`, at: 0, seq: [LAY('calendar'), LAY('list')] },
  { name: 'day-mid', hash: `day=${D}`, at: 900, seq: [LAY('calendar'), LAY('list')] },
  { name: 'week-top', hash: '', at: 0, seq: [LAY('calendar'), LAY('list')] },
  { name: 'week-mid', hash: '', at: 1500, seq: [LAY('calendar'), LAY('list')] },
  { name: 'day-v', hash: `layout=list&day=${D}&orient=v`, at: 600, seq: [LAY('calendar'), LAY('list')] },
  { name: 'expanded', hash: `day=${D}`, at: 600, expand: true, seq: [LAY('calendar'), LAY('list')] },
  { name: 'saved', hash: `day=${D}`, at: 400, stars: true, seq: [LAY('calendar'), LAY('list')] },
  { name: 'orient', hash: `layout=calendar&day=${D}&orient=h`, at: 150, seq: [ORI('v'), ORI('h')] },
];
(async () => {
  const b = await chromium.launch();
  let worst = 0, bad = 0;
  for (const c of CASES.filter(c => !ONLY || ONLY.split(',').includes(c.name))){
    const ctx = await b.newContext(ctxOpts);
    await ctx.addInitScript(st => { if (!sessionStorage.getItem('__e')){ sessionStorage.setItem('__e', 1); localStorage.setItem('aip2026-display', JSON.stringify({ vx: 'morph' })); if (st) localStorage.setItem('aip2026-stars', JSON.stringify(['s187737', 'c187740', 's187549', 's187506', 's187519'])); } }, !!c.stars);
    // (each view transition: its named items (mxNamed, by their view-transition-name) at
    // ready, at finished, before the page lets go of the names, and two frames on)
    await ctx.addInitScript(() => {
      window.__ej = [];
      const svt = document.startViewTransition && document.startViewTransition.bind(document);
      if (!svt) return;
      const R = r => [r.left, r.top, r.width, r.height];
      document.startViewTransition = function(...args){
        const vt = svt(...args), rec = { kind: document.documentElement.dataset.viewTx || '', els: null, at: {}, sy: {} };
        window.__ej.push(rec);
        const take = when => {
          if (!rec.els) return;
          rec.sy[when] = scrollY;
          const m = rec.at[when] = {};
          for (const [k, el] of rec.els) if (el.isConnected){ const r = el.getBoundingClientRect(); if (r.height > 0 || r.width > 0) m[k] = R(r); }
        };
        vt.ready.then(() => {
          rec.els = (typeof mxNamed !== 'undefined' ? mxNamed : []).map(el => [el.style.viewTransitionName, el]).filter(([k]) => k);
          take('ready');
        }, () => { rec.skipped = true; });
        vt.finished.then(() => { take('end'); requestAnimationFrame(() => requestAnimationFrame(() => take('two'))); }, () => {});
        return vt;
      };
    });
    const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00${c.hash ? '#' + c.hash : '#layout=list'}`);
    await p.waitForTimeout(1500);
    if (c.expand) await p.evaluate(() => document.getElementById('expandAll') && document.getElementById('expandAll').click());
    await p.evaluate(at => scrollTo({ top: programTop() + at, behavior: 'instant' }), c.at);
    await p.waitForTimeout(800);
    for (const sel of c.seq){
      await p.evaluate(() => { window.__ej = []; });
      if (phone) await p.locator(sel).first().tap(); else await p.locator(sel).first().click();
      await p.waitForTimeout(2600);
      const res = await p.evaluate(() => window.__ej);
      const lines = [];
      let cw = 0, n = 0, seen = 0;
      const jump = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
      for (const r of res){
        if (r.skipped || !r.at.ready || !r.at.end) continue;
        seen++;
        for (const [k, a] of Object.entries(r.at.ready)){
          const e = r.at.end[k], t = r.at.two && r.at.two[k];
          if (!e) continue;
          const j0 = jump(a, e), j2 = t ? jump(e, t) : 0;
          n++;
          cw = Math.max(cw, j0, j2);
          if (j0 > MAX || j2 > MAX || VERB) lines.push(`    ${r.kind} ${k}: end ${j0.toFixed(2)}px${j2 > .05 ? `, then ${j2.toFixed(2)}px two frames on` : ''}  [${a.map(v => v.toFixed(1))}] -> [${e.map(v => v.toFixed(1))}]`);
        }
        // (the scroll, for what it says: a change with the items still where they were is the
        // browser keeping them there (anchoring, as the list's blocks come in above), no jump)
        if (Math.abs(r.sy.end - r.sy.ready) > .5) lines.push(`    (scroll ${r.sy.ready} -> ${r.sy.end} during the morph)`);
        if (r.sy.two !== undefined && Math.abs(r.sy.two - r.sy.end) > .5) lines.push(`    (scroll ${r.sy.end} -> ${r.sy.two} two frames on)`);
      }
      worst = Math.max(worst, cw);
      const ok = cw <= MAX && seen;
      if (!ok) bad++;
      console.log(`${DEV} ${c.name} ${sel.replace(/.*=|\]/g, '')}: ${!seen ? 'NO VIEW TRANSITION SEEN' : ok ? 'ok' : 'JUMP'} ${n} items, worst ${cw.toFixed(2)}px`);
      for (const l of lines.slice(0, VERB ? 60 : 12)) console.log(l);
    }
    await ctx.close();
  }
  console.log(`endjump ${DEV}: worst ${worst.toFixed(2)}px, ${bad} switch(es) over ${MAX}px`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
