// The view's cards, frame by frame, during a switch (r47 stage 1: "the event cards jitter").
// node tools/perf/cardjit.js [--dev d1280|p390] [--cpu 1|4] [--view h|v|list] [--engine flip|vt]
//   [--vx morph|fade] [--sw day|lay|orient|level|scope|people] [--reps 4] [--n 12] [--v 1] [--stars N] [--day YYYY-MM-DD]
//   [--hold N] [--spec 1] [--gate 1]
//   --hold N   hold the press N ms before releasing it (0: a click, as before). Desktop: mouse down, wait,
//              up; phone: a CDP touch start, wait, end. The press is then the pointerdown, not the click.
//   --spec 1   Decision 22: sets window.__d22spec = 1 before the page loads, a hint the page may read to
//              speculate at the press. A no-op on pages that do not read it.
//   --gate 1   exit 1 when any press has a card reversal (the "0 reversals" gate; without it, printed only)
// Each rAF from the press: the rects of the first --n items on the screen (by key), #main's
// translate and opacity, the running animations (target, properties), the scroll. Per press
// and item: its path's reversals (a step against the way it is going, >0.25px), its largest
// step, and frames where it stood still mid-path; and which animations ran. A screencast is
// not needed for this: getBoundingClientRect includes running translate animations.
// Decision 22 metrics, per press: p2m (ms from the pointerdown to the first frame in which anything
// shows a change: an item moved by more than 0.5px, or #main's translate or opacity differs from its
// first frame; null if nothing did), and the retargets: a frame in which a card's direction changes (its
// step goes against the one before, both over 0.5px) or its speed (px per ms) jumps by more than 3x
// (from a speed over 0.05px/ms to a step of 2px or more, between frames both within 34ms: the start of a
// move is not a retarget, nor is a catch-up after a dropped frame). Times are the frames' own (rAF's timestamp,
// which animations are sampled at), so p2m reads up to a frame earlier than when the callback ran.
// retargets = how many such (card, frame)s; retargetMax = the largest single-frame step, in px, at one
// (the jump a retarget makes visible); retargetAt = its frame's ms from the pointerdown.
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const { chromium } = require(W + '/tests/lib/pw');
const { pageUrl } = require(W + '/tests/lib/paths');
const DEV = arg('dev', 'd1280'), CPU = +arg('cpu', 1), VIEW = arg('view', 'h'), ENGINE = arg('engine', 'flip'), VX = arg('vx', 'morph');
const HOLD = +arg('hold', 0), SPEC = +arg('spec', 0), GATE = +arg('gate', 0);
const SW = arg('sw', 'day'), REPS = +arg('reps', 4), N = +arg('n', 12), VERB = +arg('v', 0), STARS = +arg('stars', 0), DAYARG = arg('day', '');
const phone = DEV.startsWith('p');
const ctxOpts = phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const DAY = arg('day', '2026-12-08');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext(ctxOpts);
  // (--stars N: N saved items, as chaos.js and tests/crash-scope.js seed them)
  let ids = [];
  if (STARS){ const sp = await ctx.newPage(); await sp.goto(`${pageUrl(W)}?now=2026-11-26T15:00`); ids = await sp.evaluate(n => { const o = [], days = DATA.days.filter(d => d.slots.length > 2); for (let i = 0; i < n; i++){ const d = days[i % days.length], k = Math.floor(i / days.length); const slots = d.slots.filter(s => s.talks.length); const s = slots[(k * 7 + 3) % slots.length]; o.push(i % 2 ? s.talks[k % s.talks.length].id : s.id); } return [...new Set(o)]; }, STARS); await sp.close(); }
  if (SPEC) await ctx.addInitScript(() => { window.__d22spec = 1; });
  await ctx.addInitScript(([vx, ids]) => { if (!sessionStorage.getItem('__c')){ sessionStorage.setItem('__c', '1'); localStorage.setItem('aip2026-display', JSON.stringify({ vx })); localStorage.setItem('aip2026-stars', JSON.stringify(ids)); } }, [VX, ids]);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const hash = (VIEW === 'list' ? `day=${DAY}` : `layout=calendar&day=${DAY}&orient=${VIEW}`) + (+arg('talks', 0) ? '&talks=1' : '');
  await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00&engine=${ENGINE}${SPEC ? '&d22=1' : ''}#${hash}`);
  await p.waitForTimeout(1500);
  await p.evaluate(v => window.scrollTo({ top: programTop() + (v === 'list' ? 400 : 0), behavior: 'instant' }), VIEW);
  await p.waitForTimeout(500);
  const cdp = await ctx.newCDPSession(p);
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.waitForTimeout(400 * CPU);
  const seq = SW === 'day' ? [3, 2, 4, 2].map(d => `#daytabs .daytab[data-day="${d}"]`)
    : SW === 'orient' ? (VIEW === 'v' ? ['h', 'v'] : ['v', 'h']).map(o => `#programOrient [data-orient=${o}]`)
    : SW === 'level' ? ['talks', 'sessions'].map(l => `#programLevel [data-level=${l}]`)
    : SW === 'scope' ? [2, 1].map(n => `#scheduleScope > button:nth-of-type(${n})`)
    : SW === 'people' ? [3, 2, 3, 1].map(n => `#scheduleScope > button:nth-of-type(${n})`)
    : VIEW === 'list' ? ['#scheduleLayout [data-layout=calendar]', '#scheduleLayout [data-layout=list]'] : ['#scheduleLayout [data-layout=list]', '#scheduleLayout [data-layout=calendar]'];
  const out = [];
  for (let i = 0; i < REPS; i++){
    const sel = seq[i % seq.length];
    // (--spec 1: the press waits for the page's prediction of the view it goes to, a fresh
    // prediction as the targets ask; then the ghosts are followed too, as g<key>: those
    // that set off at the press are what moves before the redraw)
    if (SPEC) await p.waitForFunction(sel => { const b = document.querySelector(sel); if (!window.__d22 || !b) return true; const to = b.dataset.layout ? { layout: b.dataset.layout } : b.dataset.orient ? { orient: b.dataset.orient } : b.dataset.level ? { programTalks: b.dataset.level === 'talks' } : null; return !to || !!__d22.D22.preds.get(__d22.key(to)); }, sel, { timeout: 8000, polling: 100 }).catch(() => console.log('(no prediction for ' + sel + ')'));
    await p.evaluate(([N, cpu, hold, spec]) => {
      const SEL = '.card[data-sid], .talk[data-tid], .ag-row, .hz-bar, .hz-talk, .vt-card, .vt-tk, .week-blk, .week-tk';
      const main = document.getElementById('main'), key = el => el.dataset.tid ? 't' + el.dataset.tid : 's' + (el.dataset.sid || el.dataset.weekSid);
      window.__cj = []; window.__cjPd = null; let t0 = performance.now(), on = false;
      if (!window.__cjL){ window.__cjL = 1; addEventListener('pointerdown', e => { window.__cjPd = e.timeStamp; }, true); }
      const tick = ts => {   // (ts: the frame's own time, which the animations are sampled at; the callback can run later)
        const fr = { t: ts, y: scrollY, it: {}, an: [] };
        const cs = getComputedStyle(main); fr.main = cs.translate + ' ' + (+cs.opacity).toFixed(2);
        let n = 0;
        for (const el of main.querySelectorAll(SEL)){
          if (el.closest('.flip-layer')) continue;
          const r = el.getBoundingClientRect();
          if (r.bottom < 0 || r.top > innerHeight || r.width < 2) continue;
          fr.it[key(el)] = [r.left, r.top, r.width, r.height];
          if (++n >= N) break;
        }
        for (const a of document.getAnimations()){
          const t = a.effect && a.effect.target; if (!t) continue;
          const ks = a.effect.getKeyframes(), props = [...new Set(ks.flatMap(k => Object.keys(k).filter(x => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))))];
          fr.an.push(Math.round(a.currentTime) + '@' + (t.id || t.className.toString().split(' ')[0] || t.tagName) + ':' + props.join('+') + (a.effect.pseudoElement || ''));
        }
        if (spec) for (const g of document.querySelectorAll('.flip-layer .flip-items :is(' + SEL + ')')){
          if (g.parentElement.closest(SEL)) continue;
          const r = g.getBoundingClientRect();
          // (a surface's new look, data-flip-new, is a ghost of its own: n<key>)
          if (r.width >= 2) fr.it[(g.dataset.flipNew ? 'n' : 'g') + key(g)] = [r.left, r.top, r.width, r.height];
        }
        window.__cj.push(fr);
        if (performance.now() - t0 < 1000 * cpu + hold) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, [N, CPU, HOLD, SPEC]);
    const loc = p.locator(sel).first();
    if (HOLD > 0){
      const bb = await loc.boundingBox(), x = bb.x + bb.width / 2, y = bb.y + bb.height / 2;
      if (phone){
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await sleep(HOLD);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else { await p.mouse.move(x, y); await p.mouse.down(); await sleep(HOLD); await p.mouse.up(); }
    } else if (phone) await loc.tap(); else await loc.click();
    await sleep(1200 * CPU);
    const fr = await p.evaluate(() => window.__cj);
    // per item: its path over the frames it is on the screen in
    const keys = new Set(fr.flatMap(f => Object.keys(f.it)));
    const pd = await p.evaluate(() => window.__cjPd);
    const res = { press: sel, hold: HOLD, frames: fr.length, items: 0, rev: 0, worst: null, anims: [...new Set(fr.flatMap(f => f.an))].join(' '), mains: [...new Set(fr.map(f => f.main))].length, scroll: [...new Set(fr.map(f => Math.round(f.y)))].join(',') };
    for (const k of keys){
      const s = fr.map(f => f.it[k]).filter(Boolean);
      if (s.length < 4) continue;
      res.items++;
      for (const ax of [0, 1]){
        const v = s.map(r => r[ax]), end = v[v.length - 1], st = v[0];
        let dirn = Math.sign(end - st), rv = 0, big = 0, seq = [];
        for (let j = 1; j < v.length; j++){
          const d = v[j] - v[j - 1];
          seq.push(d.toFixed(1));
          if (dirn && Math.sign(d) === -dirn && Math.abs(d) > .25) rv++;
          if (!dirn && Math.abs(d) > .25) rv++;   // (should stay still, moved)
          big = Math.max(big, Math.abs(d));
        }
        if (rv){ res.rev += rv; if (!res.worst || rv > res.worst.rv) res.worst = { k, ax: ax ? 'y' : 'x', rv, steps: seq.filter(x => x !== '0.0').join(' ') }; }
      }
    }
    // press-to-motion and the retarget frames
    {
      const t0 = pd !== null && pd !== undefined ? pd : fr[0].t, f0 = fr[0];
      let first = null;
      for (const f of fr){
        if (f.t < t0 - 1) continue;
        const moved = Object.entries(f.it).some(([k, r]) => f0.it[k] && (Math.abs(r[0] - f0.it[k][0]) > .5 || Math.abs(r[1] - f0.it[k][1]) > .5));
        if (moved || f.main !== f0.main || f.y !== f0.y){ first = f.t; break; }
      }
      res.p2m = first === null ? null : +(first - t0).toFixed(1);
      let n = 0, mx = 0, at = null;
      for (const k of keys){
        let prev = null;   // [dx, dy, dt] of the frame before
        for (let j = 1; j < fr.length; j++){
          const a = fr[j - 1].it[k], b = fr[j].it[k], dt = fr[j].t - fr[j - 1].t;
          if (!a || !b){ prev = null; continue; }
          if (dt < 8) continue;   // (under 8ms after its neighbour: the same frame twice)
          const dx = b[0] - a[0], dy = b[1] - a[1], st = Math.hypot(dx, dy), v = st / dt;
          let hit = false;
          if (prev){
            const pst = Math.hypot(prev[0], prev[1]), pv = pst / prev[2];
            if (pst > .5 && st > .5 && dx * prev[0] + dy * prev[1] < 0) hit = true;
            if (pv > .05 && v > 3 * pv && st >= 2 && dt <= 34 && prev[2] <= 34) hit = true;   // (not across a dropped frame: a stall's catch-up is not a retarget)
          }
          if (hit){ n++; if (st > mx){ mx = st; at = fr[j].t - t0; } if (VERB) (res.retargetList ||= []).push(`${k}@${Math.round(fr[j].t - t0)}ms step ${st.toFixed(1)} (${dx.toFixed(1)},${dy.toFixed(1)}) after ${prev ? Math.hypot(prev[0], prev[1]).toFixed(1) : '-'} dt ${dt.toFixed(0)} prevdt ${prev ? prev[2].toFixed(0) : '-'}`); }
          prev = [dx, dy, dt];
        }
      }
      res.retargets = n; res.retargetMax = +mx.toFixed(1); res.retargetAt = at === null ? null : +at.toFixed(1);
    }
    if (VERB) res.trace = fr.map(f => `${Math.round(f.t - fr[0].t)} y${Math.round(f.y)} m[${f.main}] ` + Object.entries(f.it).slice(0, 3).map(([k, r]) => `${k}@${r[0].toFixed(1)},${r[1].toFixed(1)}`).join(' '));
    out.push(res);
    await sleep(500 * CPU);
  }
  console.log(JSON.stringify({ dev: DEV, cpu: CPU, view: VIEW, engine: ENGINE, sw: SW, hold: HOLD, spec: SPEC, errors: errs }));
  if (ENGINE === 'flip') console.log('flipStat ' + await p.evaluate(() => JSON.stringify(window.__flipStat)));
  for (const r of out) console.log(JSON.stringify(r, null, VERB ? 1 : 0));
  // the summary: the gate (reversals), press-to-motion, the retarget frames
  const med = xs => { const v = xs.filter(x => typeof x === 'number').sort((a, c) => a - c); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
  const rev = out.reduce((a, r) => a + r.rev, 0);
  console.log(`summary hold ${HOLD} spec ${SPEC}: p2m median ${med(out.map(r => r.p2m))} ms (max ${Math.max(...out.map(r => r.p2m ?? -1))}), retargets ${out.reduce((a, r) => a + r.retargets, 0)}, retargetMax ${Math.max(0, ...out.map(r => r.retargetMax))}px`);
  console.log(`GATE reversals ${rev}: ${rev ? 'FAIL' : 'PASS'}`);
  if (GATE && rev) process.exitCode = 1;
  await b.close();
})();
