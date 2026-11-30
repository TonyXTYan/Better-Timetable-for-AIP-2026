// The view's cards, frame by frame, during a switch (r47 stage 1: "the event cards jitter").
// node tools/perf/cardjit.js [--dev d1280|p390] [--cpu 1|4] [--view h|v|list] [--engine flip|vt]
//   [--vx morph|fade] [--sw day|lay|orient|level|scope|people] [--reps 4] [--n 12] [--v 1] [--stars N] [--day YYYY-MM-DD]
// Each rAF from the press: the rects of the first --n items on the screen (by key), #main's
// translate and opacity, the running animations (target, properties), the scroll. Per press
// and item: its path's reversals (a step against the way it is going, >0.25px), its largest
// step, and frames where it stood still mid-path; and which animations ran. A screencast is
// not needed for this: getBoundingClientRect includes running translate animations.
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const { chromium } = require(W + '/tests/lib/pw');
const { pageUrl } = require(W + '/tests/lib/paths');
const DEV = arg('dev', 'd1280'), CPU = +arg('cpu', 1), VIEW = arg('view', 'h'), ENGINE = arg('engine', 'flip'), VX = arg('vx', 'morph');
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
  await ctx.addInitScript(([vx, ids]) => { if (!sessionStorage.getItem('__c')){ sessionStorage.setItem('__c', '1'); localStorage.setItem('aip2026-display', JSON.stringify({ vx })); localStorage.setItem('aip2026-stars', JSON.stringify(ids)); } }, [VX, ids]);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const hash = (VIEW === 'list' ? `day=${DAY}` : `layout=calendar&day=${DAY}&orient=${VIEW}`) + (+arg('talks', 0) ? '&talks=1' : '');
  await p.goto(`${pageUrl(W)}?now=2026-11-26T15:00&engine=${ENGINE}#${hash}`);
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
    await p.evaluate(([N, cpu]) => {
      const SEL = '.card[data-sid], .talk[data-tid], .ag-row, .hz-bar, .hz-talk, .vt-card, .vt-tk, .week-blk, .week-tk';
      const main = document.getElementById('main'), key = el => el.dataset.tid ? 't' + el.dataset.tid : 's' + (el.dataset.sid || el.dataset.weekSid);
      window.__cj = []; let t0 = performance.now(), on = false;
      const tick = () => {
        const fr = { t: performance.now(), y: scrollY, it: {}, an: [] };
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
        window.__cj.push(fr);
        if (performance.now() - t0 < 1000 * cpu) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, [N, CPU]);
    const loc = p.locator(sel).first();
    if (phone) await loc.tap(); else await loc.click();
    await sleep(1200 * CPU);
    const fr = await p.evaluate(() => window.__cj);
    // per item: its path over the frames it is on the screen in
    const keys = new Set(fr.flatMap(f => Object.keys(f.it)));
    const res = { press: sel, frames: fr.length, items: 0, rev: 0, worst: null, anims: [...new Set(fr.flatMap(f => f.an))].join(' '), mains: [...new Set(fr.map(f => f.main))].length, scroll: [...new Set(fr.map(f => Math.round(f.y)))].join(',') };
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
    if (VERB) res.trace = fr.map(f => `${Math.round(f.t - fr[0].t)} y${Math.round(f.y)} m[${f.main}] ` + Object.entries(f.it).slice(0, 3).map(([k, r]) => `${k}@${r[0].toFixed(1)},${r[1].toFixed(1)}`).join(' '));
    out.push(res);
    await sleep(500 * CPU);
  }
  console.log(JSON.stringify({ dev: DEV, cpu: CPU, view: VIEW, engine: ENGINE, sw: SW, errors: errs }));
  if (ENGINE === 'flip') console.log('flipStat ' + await p.evaluate(() => JSON.stringify(window.__flipStat)));
  for (const r of out) console.log(JSON.stringify(r, null, VERB ? 1 : 0));
  await b.close();
})();
