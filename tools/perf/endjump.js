// The end of a morph against the page it leaves (r47: "the items in list are a few pixels off
// and jump from animation-end to the actual list"). For each switch: just before the change
// ends (flipEnd, every animation at its last frame), each surface's parts (the new text: its
// ghost, data-flip-new; the fill box, .flip-fill; the stream edge, .flip-edge) and each real
// item moving by itself (at its last frame) are measured; then right after the end, and two
// frames on, the real items. Per item and part, the jump in px (the larger of |dx|, |dy|, and
// for the fill box |dw|, |dh|). Fails (exit 1) on any jump over --max (1px).
// node tools/perf/endjump.js [--dev d1280|p390] [--cases a,b] [--max 1] [--v 1]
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
    const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00&engine=flip${c.hash ? '#' + c.hash : '#layout=list'}`);
    await p.waitForTimeout(1500);
    if (c.expand) await p.evaluate(() => document.getElementById('expandAll') && document.getElementById('expandAll').click());
    await p.evaluate(at => scrollTo({ top: programTop() + at, behavior: 'instant' }), c.at);
    await p.waitForTimeout(800);
    await p.evaluate(() => {
      const key = el => el.dataset.tid ? 't-' + el.dataset.tid : 's-' + (el.dataset.sid || el.dataset.weekSid);
      const R = r => [r.left, r.top, r.width, r.height];
      const f = window.flipEnd;
      window.__ej = [];
      window.flipEnd = function (S){
        // (only at a change's own end, every animation at its last frame)
        const last = S && S.ranOut && !S.done;
        let before = null;
        if (last){
          before = { text: {}, fill: {}, edge: {}, real: {} };
          for (const g of document.querySelectorAll('.flip-layer [data-flip-new]')) before.text[g.dataset.flipNew] = R(g.getBoundingClientRect());
          for (const w of document.querySelectorAll('.flip-layer .flip-surface')){
            const k = w.dataset.flipKey, fb = w.querySelector('.flip-fill'), ed = w.querySelector('.flip-edge');
            before.fill[k] = R(fb.getBoundingClientRect()); before.edge[k] = R(ed.getBoundingClientRect());
          }
          // (the real items moving by themselves, at their last frame: their rects with it)
          for (const el of document.querySelectorAll('#main [data-sid], #main [data-tid]')){
            if (!el.getAnimations().some(a => a.playState !== 'idle')) continue;
            const r = el.getBoundingClientRect();
            if (r.height > 2 && r.bottom > 0 && r.top < innerHeight) before.real[mxSafe(key(el))] = R(r);
          }
        }
        const out = f.apply(this, arguments);
        if (before){
          const now = () => { const m = {}; for (const el of document.querySelectorAll('#main [data-sid], #main [data-tid]')){ const r = el.getBoundingClientRect(); if (r.height > 2) { const k = mxSafe(key(el)); if (!m[k]) m[k] = R(r); } } return m; };
          const a0 = now(), sy0 = scrollY;
          requestAnimationFrame(() => requestAnimationFrame(() => { window.__ej.push({ before, a0, a2: now(), sy0, sy2: scrollY }); }));
        }
        return out;
      };
    });
    for (const sel of c.seq){
      await p.evaluate(() => { window.__ej = []; });
      if (phone) await p.locator(sel).first().tap(); else await p.locator(sel).first().click();
      await p.waitForTimeout(2600);
      const res = await p.evaluate(() => window.__ej);
      const lines = [];
      let cw = 0, n = 0;
      for (const r of res){
        const jump = (a, b, size) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), size ? Math.max(Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3])) : 0);
        for (const [part, m] of Object.entries(r.before)) for (const [k, br] of Object.entries(m)){
          const ar = r.a0[k], a2 = r.a2[k];
          if (!ar) continue;
          // (the edge: its left, top and height against the item's)
          const j0 = part === 'edge' ? Math.max(Math.abs(br[0] - ar[0]), Math.abs(br[1] - ar[1]), Math.abs(br[3] - ar[3])) : jump(br, ar, part === 'fill');
          const j2 = a2 ? jump(ar, a2, false) : 0;
          n++;
          cw = Math.max(cw, j0, j2);
          if (j0 > MAX || j2 > MAX || VERB) lines.push(`    ${part} ${k}: end ${j0.toFixed(2)}px${j2 > .05 ? `, then ${j2.toFixed(2)}px two frames on` : ''}  [${br.map(v => v.toFixed(1))}] -> [${ar.map(v => v.toFixed(1))}]`);
        }
        if (Math.abs(r.sy2 - r.sy0) > .5) lines.push(`    scroll ${r.sy0} -> ${r.sy2} two frames on`);
      }
      worst = Math.max(worst, cw);
      const ok = cw <= MAX && res.length;
      if (!ok) bad++;
      console.log(`${DEV} ${c.name} ${sel.replace(/.*=|\]/g, '')}: ${!res.length ? 'NO END SEEN' : ok ? 'ok' : 'JUMP'} ${n} parts, worst ${cw.toFixed(2)}px`);
      for (const l of lines.slice(0, VERB ? 60 : 12)) console.log(l);
    }
    await ctx.close();
  }
  console.log(`endjump ${DEV}: worst ${worst.toFixed(2)}px, ${bad} switch(es) over ${MAX}px`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
