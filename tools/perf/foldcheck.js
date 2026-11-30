// Sessions <-> Talks: where the folding talks go (r47 stage 2). Talks -> Sessions in a day's
// calendar (Horizontal and Vertical), every animation paused at its end: each folding talk's
// ghost must end inside its session's new box. Exits 1 when fewer than 95% do.
// node tools/perf/foldcheck.js [--repo <dir>]
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const { chromium } = require(W + '/tests/lib/pw');
const { pageUrl } = require(W + '/tests/lib/paths');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  for (const o of ['h', 'v']){
    await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00&engine=flip#layout=calendar&day=2026-12-08&orient=${o}&talks=1`); await p.waitForTimeout(1000);
    await p.evaluate(() => scrollTo(0, programTop() + 200)); await p.waitForTimeout(300);
    // (fold: the talks' ghosts end inside their session's new box; pause every animation at its end)
    await p.evaluate(() => { const fa = Element.prototype.animate; window.__fold = []; Element.prototype.animate = function(kf, op){ const a = fa.call(this, kf, op); if (this.closest && this.closest('.flip-layer') && this.dataset.tid) window.__fold.push([this, a]); return a; }; });
    await p.click('#programLevel [data-level=sessions]'); await p.waitForTimeout(30);
    const r = await p.evaluate(() => {
      let ok = 0, bad = [];
      for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = a.effect.getComputedTiming().endTime - 1; } catch (e) {} }
      for (const [g] of window.__fold){
        const gr = g.getBoundingClientRect(), cx = gr.left + 4, cy = gr.top + 2;
        const sid = talkById(g.dataset.tid).s.id, bar = document.querySelector(`#agenda [data-sid="${sid}"]:not(.flip-layer *)`), br = bar.getBoundingClientRect();
        const inside = cx >= br.left - 2 && cx <= br.right + 2 && cy >= br.top - 2 && cy <= br.bottom + 2;
        if (inside) ok++; else bad.push(`${g.dataset.tid} at ${Math.round(cx)},${Math.round(cy)} bar ${Math.round(br.left)}-${Math.round(br.right)},${Math.round(br.top)}-${Math.round(br.bottom)}`);
      }
      return { n: window.__fold.length, ok, bad: bad.slice(0, 3) };
    });
    console.log(o, JSON.stringify(r));
    if (r.ok < r.n * .95) process.exitCode = 1;
  }
  await b.close();
})();
