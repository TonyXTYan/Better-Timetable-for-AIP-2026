// A seeded random walk over the page's controls ("chaos tester"), with the motion measured throughout.
// node tools/perf/chaos.js [--engine flip|vt] [--vx morph|fade|instant] [--dev d1280|p390] [--cpu 1|4]
//   [--steps 150] [--seed 1] [--browser chromium|firefox|webkit] [--out dir] [--strict 1] [--frames 1]
//   [--stars 30] [--thr fps=45,p95=34,...] [--repo dir] [--headed 1] [--channel chromium|chrome]
//   [--d22 1]    the page with the Decision 22 predictor on (?d22=1): its probes run at idle between presses
//   [--mingap N] every step at least N ms after the last one ended (with --d22 1: idle time for the predictor)
//   [--holds 1]  Decision 22: about a third of the presses on a control are, instead of the plain press, one of
//     hold-then-drag-off-the-button-and-release (desktop), a CDP touch start then touchcancel (Chromium),
//     Escape pressed in the middle of a hold (desktop), Space held on a focused control, a short hold of
//     40-150ms, or a second press on another switch while the first one's motion runs. Off (the default), the
//     walk is exactly as before (the generator is not consulted for them), so runs stay comparable.
// Each step presses one random visible, enabled control (view switches and day tabs weighted up;
// stars, chips, Display, Build my agenda, search, "open a card", Now, and whatever is in an open dialog
// too), as a mouse press with a 60-120ms hold (desktop), a tap (phone) or the keyboard (focus, sometimes
// arrows, Enter/Space). The gap to the next step is sometimes long (the switch settles, then the
// invariants are checked), sometimes short (50-300ms: the next press lands mid-animation), sometimes
// middling; now and then a scroll or a search. Same --seed, same walk (the page's timing is not seeded).
// Measured in the page, every animation frame (the probe forces style and layout a little each frame; compare
// runs of the same probe): rAF deltas, long tasks / long-animation-frames, the pressed group's highlight
// pill (its ::before transform and size, as jitter.js reads it) against the pressed option, the first 12
// cards' rects during a switch (as cardjit.js), scroll jumps the tester did not make; and after each
// long gap, invariants (see CHAOS.md). Output: <out>/chaos-<dev>-<engine>-<vx>-<cpu>x-s<seed>.json,
// a .txt summary (also printed), screenshots of broken invariants, and with --frames 1 (Chromium) the
// screencast frames of the steps with jitter. Exit 1 on page errors or broken invariants; jitter
// thresholds only warn, unless --strict 1. Exit 2: the harness itself failed.
const path = require('path'), fs = require('fs'), http = require('http');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = path.resolve(arg('repo', path.resolve(__dirname, '..', '..')));
const pw = require(W + '/tests/lib/pw');
const ENGINE = arg('engine', 'flip'), VX = arg('vx', 'morph'), DEV = arg('dev', 'd1280'), CPU = +arg('cpu', 1);
const STEPS = +arg('steps', 150), SEED = +arg('seed', 1), BROWSER = arg('browser', 'chromium'), STRICT = +arg('strict', 0) ? 1 : 0;
const D22 = +arg('d22', 0) ? 1 : 0, MINGAP = +arg('mingap', 0);   // --mingap N: every step at least N ms after the last (the predictor's idle time)   // --d22 1: the page with the predictor on (?d22=1)
const FRAMES = +arg('frames', 0), STARS = +arg('stars', 30), HOLDS = +arg('holds', 0) ? 1 : 0;
const OUT = path.resolve(arg('out', path.join(__dirname, 'out', 'chaos')));
const phone = DEV.startsWith('p');
const innerW = phone ? 390 : 1280, innerH = phone ? 844 : 800;   // (the viewport, as the context below sets it)
// thresholds: a metric over its threshold is reported (WARN), fatal only with --strict 1
const THR = { fps: 45, p95: 34, long50: 5, pillRev: 0, pillFreeze: 0, pillJump: 0, cardRev: 0, scrollJump: 0, longtask: 150 };
for (const kv of arg('thr', '').split(',').filter(Boolean)){ const [k, v] = kv.split('='); if (k in THR) THR[k] = +v; }
const KNOWN = /Failed to load resource|Access-Control-Allow-Origin/;
const NOW = '2026-11-26T15:00', DAY = '2026-12-08';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = x => Math.round(x * 10) / 10;
function rng(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(SEED), rint = (a, b) => a + Math.floor(R() * (b - a + 1));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
function serve(){
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(W, path.normalize(u).replace(/^([/\\])+/, ''));
    if (!f.startsWith(W) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

// ---------------------------------------------------------------- in the page
function inst(cfg){
  const SEL = '.card[data-sid], .talk[data-tid], .ag-row, .ag-row li[data-tid], .hz-bar, .hz-talk, .vt-card, .vt-tk, .week-blk:not(.week-off), .week-tk:not([hidden])';
  const GROUPS = '.agenda-views, .seg, .hz-zoom, .hn-src, .daytabs';
  const K = Math.max(1, cfg.cpu);
  const c = window.__c = { n: 0, steps: [], fr: [], lt: [], loaf: [], pill: [], card: [], sc: [], watch: null, step: -1, pillUntil: 0, cardUntil: 0, actUntil: 0, tscroll: 0, types: [] };
  const pathSel = el => {
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.classList.contains('daytab') && el.dataset.day) return `#daytabs .daytab[data-day="${el.dataset.day}"]`;
    const parts = []; let e = el;
    while (e && e !== document.documentElement){
      if (e.id){ parts.unshift('#' + CSS.escape(e.id)); break; }
      const p = e.parentElement; if (!p) break;
      parts.unshift(`${e.tagName.toLowerCase()}:nth-child(${[...p.children].indexOf(e) + 1})`); e = p;
    }
    return parts.join(' > ');
  };
  const optsOf = g => [...g.children].filter(ch => !ch.classList.contains('seg-ink') && !ch.classList.contains('ph') && ch.getClientRects().length);
  const pressedOf = g => g.classList.contains('seg') ? optsOf(g).filter(l => l.querySelector('input:checked')) : optsOf(g).filter(b => b.getAttribute('aria-pressed') === 'true');
  const isPressed = el => el.matches('input') ? el.checked : el.matches('label') ? !!el.querySelector('input:checked') : el.getAttribute('aria-pressed') === 'true';
  // (the indicator as drawn: while a slide runs, a toolbar group's visible indicator is its ink copy
  // (.seg-ink-mv, its left edge, with .seg-ink-r inside it, its right), the ::before being parked at the
  // end; otherwise the ::before's transform, width and clip)
  const pillRect = g => {
    const mv = g.classList.contains('seg-fill') && g.querySelector(':scope > .seg-ink > .seg-ink-mv'), er = mv && mv.querySelector('.seg-ink-r');
    if (mv && er){ const a = mv.getBoundingClientRect(), e = er.getBoundingClientRect(); return { l: a.left, r: e.right, t: a.top, b: a.top, ink: 1 }; }
    const cs = getComputedStyle(g, '::before'), m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform), gr = g.getBoundingClientRect();
    const left = gr.left + g.clientLeft - g.scrollLeft + m.m41, top = gr.top + g.clientTop - g.scrollTop + m.m42;
    const k = /inset\(([-\d.]+)px ([-\d.]+)px/.exec(cs.clipPath || '');
    return { l: left, r: left + parseFloat(cs.width) - (k ? +k[2] : 0), t: top, b: top + parseFloat(cs.height) };
  };
  // ---- frames, the pressed group's pill, the cards, the scroll
  let last = 0, lastY = scrollY;
  const tick = t => {
    if (last) c.fr.push([t, t - last, c.step, t < c.actUntil ? 1 : 0]);
    last = t;
    const y = scrollY; if (y !== lastY){ c.sc.push([t, y - lastY, c.step, t < c.tscroll ? 1 : 0]); lastY = y; }
    if (c.watch && t < c.pillUntil && c.watch.isConnected){
      try {
        const g = c.watch, p = pressedOf(g)[0];
        if (g.classList.contains('seg-ind') && g.getClientRects().length && p){
          const a = pillRect(g), o = p.getBoundingClientRect();
          c.pill.push([t, c.step, a.l, a.r, a.t, o.left, o.right, o.top, g._segFrz || g._segHold ? 1 : 0, a.ink ? 1 : 0]);
        }
      } catch (e) {}
    }
    if (t < c.cardUntil && t >= c.tscroll){
      const main = document.getElementById('main'), it = {}; let n = 0;
      for (const el of main.querySelectorAll(SEL)){
        if (el.closest('.flip-layer')) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || r.width < 2) continue;
        it[el.dataset.tid ? 't' + el.dataset.tid : 's' + (el.dataset.sid || el.dataset.weekSid)] = [r.left, r.top];
        if (++n >= 12) break;
      }
      c.card.push([t, c.step, it]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  for (const type of ['longtask', 'long-animation-frame']){
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) (type === 'longtask' ? c.lt : c.loaf).push([e.startTime, e.duration, e.blockingDuration || 0]); }).observe({ type, buffered: true }); c.types.push(type); } catch (e) {}
  }
  const ev = () => { const s = c.steps[c.steps.length - 1]; if (s && s.tClick == null) s.tClick = performance.now(); };
  addEventListener('click', ev, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') ev(); }, true);
  // ---- the controls the walk may press, by category
  const EXCL_ID = /^(dsMotion|dsReset|importFileBtn|importTextBtn|printAgenda|copyAgenda|icsAgenda|shareAgenda|moveAgenda|clearAgenda|exportBtn|shareBoxCopy)$/;
  const EXCL_TXT = /print|\.ics|copy|share|export|import|clear all|reset|download|move to/i;
  const txt = el => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 26);
  c.cands = () => {
    const out = {};
    const add = (cat, el, ctx) => {
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[hidden],[inert]')) return;
      const inp = el.matches('label') && el.querySelector('input');
      if (inp && (/Vx|Speed|Motion/i.test(inp.name) || inp.disabled)) return;
      if (EXCL_ID.test(el.id) || el.closest('#moveDialog') || (cat === 'dialog' && EXCL_TXT.test(txt(el)))) return;
      const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6) return;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) return;
      const h = document.elementFromPoint(x, y); if (!h || !(el.contains(h) || h.contains(el))) return;
      const g = el.closest(GROUPS);
      (out[cat] ||= []).push({ cat, sel: pathSel(el), gsel: g ? pathSel(g) : null, gid: g ? (g.id || g.className.toString().split(' ')[0]) : null, label: (g && g.id ? '#' + g.id + ' ' : '') + txt(el), x, y, ex: !!(g && !g.classList.contains('seg')), pressed: g ? isPressed(el) : null });
    };
    const dlg = [...document.querySelectorAll('dialog[open]')].pop();
    if (dlg){ for (const el of dlg.querySelectorAll('button, label, summary, [role="button"]')) add('dialog', el); out.escape = [{ cat: 'escape' }]; return out; }
    for (const el of document.querySelectorAll('#scheduleScope > button, #scheduleLayout > button, #programLevel > button, #programOrient > button')) add('view', el);
    for (const el of document.querySelectorAll('#daytabs .daytab:not(.ph)')) add('day', el);
    for (const el of document.querySelectorAll('#peopleSort > button')) add('sort', el);
    for (const el of document.querySelectorAll('.star, .talk-star')) add('star', el);
    const fp = document.getElementById('filterPanel');
    add('chip', document.getElementById('filterBtn'));
    if (fp && !fp.hidden){ for (const el of document.querySelectorAll('#chips .chip, #filterAll, #filterNone')) add('chip', el); out.escape = [{ cat: 'escape' }]; }
    add('display', document.getElementById('displayBtn'));
    add('build', document.getElementById('buildAgenda'));
    add('now', document.getElementById('nowBtn'));
    for (const el of document.querySelectorAll('.t-open, .vt-open, .hz-bar, .vt-card')) add('open', el);
    for (const k of Object.keys(out)) if (!out[k]) delete out[k];
    return out;
  };
  c.info = sel => { const el = document.querySelector(sel); if (!el) return null; const g = el.closest(GROUPS); return { sel, gsel: g ? pathSel(g) : null, label: (g && g.id ? '#' + g.id + ' ' : '') + txt(el) }; };
  c.active = () => { const a = document.activeElement; return a && a !== document.body ? c.info(pathSel(a)) : null; };
  c.begin = info => {
    const t = performance.now(), i = c.n++;
    c.steps.push({ i, t0: t, tClick: null, label: info.label, cat: info.cat, gsel: info.gsel, mode: info.mode, scrollY: scrollY, vt: info.cat });
    c.step = i;
    c.watch = info.gsel ? document.querySelector(info.gsel) : null;
    c.steps[c.steps.length - 1].gcls = c.watch ? c.watch.className.toString() + (c.watch.getClientRects().length ? '' : ' (hidden)') : null;
    c.pillUntil = t + 2000 * K;
    c.cardUntil = ['view', 'day', 'sort'].includes(info.cat) ? t + 1300 * K : 0;
    c.actUntil = t + 1500 * K;
    return i;
  };
  c.testerScroll = ms => { c.tscroll = Math.max(c.tscroll, performance.now() + ms); };
  c.drain = () => {
    const o = { steps: c.steps, fr: c.fr, lt: c.lt, loaf: c.loaf, pill: c.pill, card: c.card, sc: c.sc };
    c.fr = []; c.lt = []; c.loaf = []; c.pill = []; c.card = []; c.sc = []; c.steps = c.steps.slice(-1);
    return o;
  };
  // ---- settle: nothing of the page's own motion running for 200ms
  const busy = () => {
    const root = document.documentElement;
    for (const a of root.getAttributeNames()) if (/^data-(view-tx|flip)/.test(a)) return 'html[' + a + ']';
    // (not inside ?d22=1's idle layer, .flip-idle: copies of the view, all but transparent, kept for the next press)
    const x = document.querySelector(':is(.flip-layer, .seg-moving, .seg-hold, .vt-sliding, .vt-ghost):not(.flip-idle *)'); if (x) return 'class ' + x.className.toString().split(' ').slice(0, 2).join('.');
    for (const a of document.getAnimations()){
      const t = a.effect && a.effect.target, tm = a.effect && a.effect.getComputedTiming();
      if (a.playState !== 'running' || !tm || !(a.timeline instanceof DocumentTimeline) || tm.iterations === Infinity || tm.endTime === Infinity) continue;
      if (t && t.closest && t.closest('.toast, .undo-bar')) continue;
      if (/flash/.test(a.animationName || '')) continue;   // (a card's highlight after Jump: the page's own, long)
      return 'anim ' + (a.animationName || a.transitionProperty || 'js') + '@' + (t && t.id || t && t.className && t.className.toString().split(' ')[0] || t && t.tagName);
    }
    return '';
  };
  c.settle = max => new Promise(res => {
    const t0 = performance.now(); let q = 0, why = '';
    const f = () => {
      const b = busy(), n = performance.now();
      if (!b){ if (!q) q = n; if (n - q >= 200) return res({ ok: true, ms: Math.round(q - t0) }); } else { q = 0; why = b; }
      if (n - t0 > max) return res({ ok: false, why });
      setTimeout(f, 40);
    };
    f();
  });
  // ---- invariants (at rest)
  c.check = intended => {
    const f = [], root = document.documentElement, main = document.getElementById('main');
    for (const a of root.getAttributeNames()) if (/^data-(view-tx|flip)/.test(a)) f.push(`html[${a}="${root.getAttribute(a)}"] left`);
    for (const el of document.querySelectorAll(':is(.flip-layer, [class*="ghost"], [class*="clone"], .vt-sliding):not(.flip-idle *)')) f.push('leftover ' + el.tagName.toLowerCase() + '.' + el.className.toString().split(' ').slice(0, 2).join('.'));
    for (const el of document.querySelectorAll('[style*="view-transition"]')){ const n = el.style.viewTransitionName; if (n && n !== 'none') f.push('view-transition-name ' + n + ' left on ' + (el.id || el.className.toString().split(' ')[0] || el.tagName)); }
    for (const el of [document.body, main, document.querySelector('.sticky-wrap'), document.querySelector('header.hero'), ...document.querySelectorAll('dialog:not([open])')]){
      if (!el) continue; const n = getComputedStyle(el).viewTransitionName; if (n && n !== 'none') f.push('computed view-transition-name ' + n + ' on ' + (el.id || el.className.toString().split(' ')[0] || el.tagName));
    }
    if (document.getAnimations().some(a => /view-transition/.test((a.effect && a.effect.pseudoElement) || ''))) f.push('view-transition pseudo animation still present');
    const ms = getComputedStyle(main);
    if ((ms.translate !== 'none' && !/^0px( 0px)?$/.test(ms.translate)) || ms.transform !== 'none' || ms.scale !== 'none') f.push(`#main transformed: translate ${ms.translate} transform ${ms.transform} scale ${ms.scale}`);
    for (const el of [root, document.body, main, document.querySelector('.sticky-wrap'), document.getElementById('daytabs')]){
      if (el && !el.closest('[hidden]') && +getComputedStyle(el).opacity < .999) f.push(`opacity ${getComputedStyle(el).opacity} on ${el.id || el.className.toString().split(' ')[0] || el.tagName}`);
    }
    let no = 0;
    for (const a of document.getAnimations()){
      const t = a.effect && a.effect.target; if (!t || !main.contains(t) || a.playState !== 'finished') continue;
      const tm = a.effect.getComputedTiming(); if (tm.fill !== 'forwards' && tm.fill !== 'both') continue;
      if (a.effect.getKeyframes().some(k => 'opacity' in k) && +getComputedStyle(t).opacity < .999 && no++ < 3) f.push(`finished fill:${tm.fill} animation holds opacity ${getComputedStyle(t).opacity} on ${t.className.toString().split(' ')[0] || t.tagName}`);
    }
    for (const el of main.querySelectorAll('[style*="opacity"]')){
      if (el.style.opacity !== '' && +el.style.opacity < .999 && el.getClientRects().length && no++ < 6) f.push(`inline opacity ${el.style.opacity} on ${el.className.toString().split(' ')[0] || el.tagName}`);
    }
    for (const g of document.querySelectorAll(GROUPS)){
      if (!g.getClientRects().length || g.closest('[hidden]')) continue;
      const id = g.id || g.className.toString().split(' ')[0], os = optsOf(g), pr = pressedOf(g);
      if (os.length > 1 && pr.length !== 1) f.push(`${id}: ${pr.length} options pressed (of ${os.length})`);
      if (g.querySelectorAll(':scope > .seg-ink').length > 1) f.push(`${id}: more than one ink copy`);
      if (g.matches('.seg-moving, .seg-hold') || g.querySelector(':scope > .seg-was')) f.push(`${id}: slide state left (${g.className.toString().split(' ').filter(x => /^seg-/.test(x)).join(' ')})`);
      if (g.classList.contains('seg-ind') && pr.length === 1){
        const a = pillRect(g), o = pr[0].getBoundingClientRect();
        if (Math.abs(a.l - o.left) > 3 || Math.abs(a.r - o.right) > 3 || (!a.ink && Math.abs(a.t - o.top) > 3)) f.push(`${id}: pill [${a.l.toFixed(1)},${a.r.toFixed(1)}] top ${a.t.toFixed(1)} not under pressed option [${o.left.toFixed(1)},${o.right.toFixed(1)}] top ${o.top.toFixed(1)}`);
      }
    }
    // ---- Decision 22's: no duplicate ids, nothing of the prediction probe or flip layer left, #main usable,
    // the switches agreeing with the state and the address
    {
      const seen = new Map();
      for (const el of document.querySelectorAll('[id]')) seen.set(el.id, (seen.get(el.id) || 0) + 1);
      let nd = 0;
      for (const [id, n] of seen) if (n > 1 && nd++ < 4) f.push(`duplicate id "${id}" x${n}`);
      let nl = 0;
      const LEAK = /flip-layer|d22|probe/i;
      for (const el of document.querySelectorAll('*')){
        const bad = [...el.classList].find(k => LEAK.test(k)) || el.getAttributeNames().find(k => LEAK.test(k));
        if (bad && nl++ < 4) f.push(`leftover ${LEAK.test(el.localName) ? '' : el.localName}${el.id ? '#' + el.id : ''} with class or attribute "${bad}"`);
      }
      if (+ms.opacity < .999) f.push(`#main opacity ${ms.opacity} (should be 1)`);
      if (ms.pointerEvents === 'none') f.push('#main pointer-events none');
      if (getComputedStyle(document.body).pointerEvents === 'none') f.push('body pointer-events none');
      if (typeof state !== 'undefined'){
        const hp = new URLSearchParams(location.hash.slice(1)), part = state.scope === 'participants';
        const dayKey = state.day === 'all' ? 'all' : String(state.day);
        const groups = [
          ['#scheduleScope', 'scope', b => b.dataset.scope === state.scope, state.scope, 'view', (hp.get('view') || 'program') === state.scope],
          ['#scheduleLayout', 'layout', b => b.dataset.layout === state.layout, state.layout, 'layout', (hp.get('layout') || 'list') === state.layout, part],
          ['#programLevel', 'level', b => (b.dataset.level === 'talks') === (!!state.programTalks && state.day !== 'all'), state.programTalks ? 'talks' : 'sessions', 'talks', (hp.get('talks') === '1') === !!state.programTalks, part],
          ['#programOrient', 'orient', b => b.dataset.orient === state.orient, state.orient, 'orient', state.layout !== 'calendar' || (hp.get('orient') === 'v') === (state.orient === 'v'), part],
          ['#daytabs', 'day', b => b.dataset.day === dayKey, dayKey, 'day', (hp.get('day') || 'all') === (state.day === 'all' ? 'all' : DATA.days[state.day].date), part],
        ];
        for (const [gs, name, isTarget, want, hkey, hashOk, noHash] of groups){
          const g = document.querySelector(gs); if (!g || !g.getClientRects().length || g.closest('[hidden]')) continue;
          const bs = [...g.querySelectorAll(':scope > button:not(.ph), :scope > .daytab:not(.ph)')].filter(b => b.getClientRects().length && b.hasAttribute('aria-pressed'));
          if (!bs.length) continue;
          const pr = bs.filter(b => b.getAttribute('aria-pressed') === 'true'), bad = pr.filter(b => !isTarget(b)), miss = !pr.some(isTarget);
          if (bad.length || miss) f.push(`${gs}: aria-pressed ${pr.map(b => b.dataset[name] || b.textContent.trim().slice(0, 12)).join('+') || 'none'} but state ${name} is ${want}`);
          if (!noHash && !hashOk) f.push(`${gs}: address #${location.hash.slice(1)} disagrees with state ${name} ${want} (${hkey}=${hp.get(hkey)})`);
        }
      }
    }
    for (const [gsel, osel, what] of intended){
      const el = document.querySelector(osel); if (!el || !el.getClientRects().length || el.closest('[hidden]')) continue;
      if (!isPressed(el)) f.push(`pressed option not aria-pressed: ${what} (${osel})`);
    }
    return f;
  };
}

// ---------------------------------------------------------------- analysis (node)
function pct(a, p){ if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
function reversals(v, eps){
  const end = v[v.length - 1], st = v[0], dirn = Math.sign(end - st); let rv = 0, big = 0;
  for (let j = 1; j < v.length; j++){
    const d = v[j] - v[j - 1];
    if (dirn && Math.sign(d) === -dirn && Math.abs(d) > eps) rv++;
    if (!dirn && Math.abs(d) > eps) rv++;
    big = Math.max(big, Math.abs(d));
  }
  return { rv, big };
}
// direction changes along a path (steps over eps): an out-and-back is one
function flips(v, eps){ let last = 0, n = 0; for (let j = 1; j < v.length; j++){ const d = v[j] - v[j - 1]; if (Math.abs(d) > eps){ const sg = Math.sign(d); if (last && sg !== last) n++; last = sg; } } return n; }
function pillStats(rows){
  // rows: [t, step, l, r, top, optLeft, optRight, optTop, held, ink]
  if (rows.length < 4) return null;
  const L = rows.map(x => x[2]), Rr = rows.map(x => x[3]), T = rows.map(x => x[4]), ink = rows.some(x => x[9]);
  const tl = rows[rows.length - 1][5], tr = rows[rows.length - 1][6];
  const travel = Math.max(Math.abs(tl - L[0]), Math.abs(tr - Rr[0]));
  const exc = Math.max(...L.map(x => Math.abs(x - L[0])), ...Rr.map(x => Math.abs(x - Rr[0])));
  if (exc < 2) return { travel: r1(travel), rev: 0, freeze: 0, jump: 0, frames: rows.length };
  // rev: direction changes of an edge (the slide going back on itself; an out-and-back is 1)
  const rev = Math.max(flips(L, .5), flips(Rr, .5), ink ? 0 : flips(T, .5));
  let freeze = 0, run = 0, maxRun = 0, started = false;
  for (let j = 1; j < rows.length; j++){
    const mv = Math.max(Math.abs(L[j] - L[j - 1]), Math.abs(Rr[j] - Rr[j - 1]), ink ? 0 : Math.abs(T[j] - T[j - 1]));
    const away = Math.abs(rows[j][5] - L[j]) > 2 || Math.abs(rows[j][6] - Rr[j]) > 2;
    if (mv > .3) started = true;
    // (a stand-still the page itself asked for, a slide held while the screen stands still for a view change, is not a freeze)
    if (started && away && mv < .05 && !rows[j][8]){ run++; if (run === 2) freeze++; maxRun = Math.max(maxRun, run); } else run = 0;
  }
  // jump: a one-frame step of 40px or more, 2.5x either neighbour's, in a frame that was not a long one
  let jump = 0, jmax = 0;
  const dd = j => j < 1 || j >= rows.length ? 0 : Math.max(Math.abs(L[j] - L[j - 1]), Math.abs(Rr[j] - Rr[j - 1]));
  for (let j = 1; j < rows.length; j++){
    const d = dd(j); jmax = Math.max(jmax, d);
    if (d >= 40 && d >= 2.5 * Math.max(dd(j - 1), dd(j + 1)) && rows[j][0] - rows[j - 1][0] < 40) jump++;
  }
  return { travel: r1(travel), rev, freeze, freezeRun: maxRun, held: rows.filter(x => x[8]).length, ink: ink ? 1 : 0, jump, maxStep: r1(jmax), frames: rows.length, trace: L.map(x => r1(x - L[0])).join(' ') };
}
function cardStats(frs){
  if (frs.length < 4) return null;
  const keys = new Set(frs.flatMap(f => Object.keys(f[2]))); let items = 0, rev = 0, worst = null;
  for (const k of keys){
    const s = frs.map(f => f[2][k]).filter(Boolean); if (s.length < 4) continue; items++;
    for (const ax of [0, 1]){
      const v = s.map(r => r[ax]), q = reversals(v, .25);
      if (q.rv){ rev += q.rv; if (!worst || q.rv > worst.rv) worst = { k, ax: ax ? 'y' : 'x', rv: q.rv, path: v.map((x, j) => j ? r1(x - v[j - 1]) : 0).filter(x => x !== 0).join(' ') }; }
    }
  }
  return { items, rev, worst };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tag = `${DEV}-${ENGINE}-${VX}-${CPU}x-s${SEED}${BROWSER === 'chromium' ? '' : '-' + BROWSER}${HOLDS ? '-holds' : ''}`;
  const srv = await serve(), BASE = `http://127.0.0.1:${srv.address().port}`;
  const b = await pw[BROWSER].launch({ headless: !+arg('headed', 0), ...(BROWSER === 'chromium' ? { channel: arg('channel', 'chromium') } : {}) });
  // stars: saved items, as tests/crash-scope.js seeds them
  const sctx = await b.newContext(); const sp = await sctx.newPage();
  await sp.goto(`${BASE}/index.html?now=${NOW}`);
  const ids = await sp.evaluate(n => { const o = [], days = DATA.days.filter(d => d.slots.length > 2); for (let i = 0; i < n; i++){ const d = days[i % days.length], k = Math.floor(i / days.length); const slots = d.slots.filter(s => s.talks.length); const s = slots[(k * 7 + 3) % slots.length]; o.push(i % 2 ? s.talks[k % s.talks.length].id : s.id); } return [...new Set(o)]; }, STARS);
  await sctx.close();
  const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: BROWSER !== 'firefox', deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(([vx, ids, cfg]) => {
    if (!sessionStorage.getItem('__ch')){ sessionStorage.setItem('__ch', '1'); localStorage.setItem('aip2026-display', JSON.stringify({ vx })); localStorage.setItem('aip2026-stars', JSON.stringify(ids)); }
    window.__chaosCfg = cfg;
  }, [VX, ids, { cpu: CPU }]);
  await ctx.addInitScript(`(${inst.toString()})(window.__chaosCfg)`);
  const p = await ctx.newPage();
  const errors = []; let curStep = -1;
  const err = (kind, msg) => errors.push({ step: curStep, kind, msg: String(msg).slice(0, 400) });
  p.on('pageerror', e => err('pageerror', e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 3).map(x => x.trim()).join(' <- ')));
  p.on('console', m => { if (m.type() === 'error' && !KNOWN.test(m.text())) err('console', m.text()); });
  p.on('crash', () => err('crash', 'page crashed'));
  await p.goto(`${BASE}/index.html?now=${NOW}&engine=${ENGINE}${D22 ? '&d22=1' : ''}#day=${DAY}`);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.scrollTo({ top: programTop() + 300, behavior: 'instant' }));
  await p.waitForTimeout(500);
  let cdp = null;
  if (BROWSER === 'chromium'){
    cdp = await ctx.newCDPSession(p);
    if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  } else if (CPU > 1) console.log('(--cpu needs Chromium: not throttled)');
  await p.waitForTimeout(400 * CPU);
  // screencast ring (--frames 1): the last 120 frames, tagged with the step they came in
  const ring = [];
  if (FRAMES && cdp){
    cdp.on('Page.screencastFrame', f => { cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); ring.push({ step: curStep, ts: f.metadata.timestamp, data: f.data }); if (ring.length > 120) ring.shift(); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: phone ? 390 : 1280, maxHeight: phone ? 844 : 800, everyNthFrame: 1 });
  }
  if (+arg('selftest', 0)){   // the invariants must see defects planted in the page
    await p.evaluate(() => {
      document.documentElement.dataset.viewTx = 'lay';
      const g = document.createElement('div'); g.className = 'flip-layer'; document.body.append(g);
      const card = document.querySelector('#main .card, #main .talk'); card.style.viewTransitionName = 'mx-x'; card.style.opacity = '.4';
      document.getElementById('main').style.opacity = '.7';
      document.getElementById('scheduleLayout').style.setProperty('--seg-x', '120px');
      document.querySelector('#scheduleScope > [aria-pressed="true"]').setAttribute('aria-pressed', 'false');
      // (Decision 22's: a duplicate id, a probe and a d22 attribute, #main not clickable, an address that disagrees)
      const dup = document.createElement('i'); dup.id = 'scheduleLayout'; dup.setAttribute('data-d22-x', '1'); document.body.append(dup);
      const pr = document.createElement('i'); pr.className = 'x d22-probe'; document.body.append(pr);
      document.getElementById('main').style.pointerEvents = 'none';
      const h = new URLSearchParams(location.hash.slice(1)); h.set('layout', state.layout === 'list' ? 'calendar' : 'list'); history.replaceState(history.state, '', '#' + h);
    });
    const f = await p.evaluate(() => window.__c.check([]));
    console.log(f.join('\n'));
    const want = [/data-view-tx/, /flip-layer/, /view-transition-name mx-x/, /opacity 0.7 on main|opacity 0.7/, /inline opacity 0.4/, /not under pressed option/, /0 options pressed/,
      /duplicate id "scheduleLayout"/, /leftover .*"d22-probe"/, /leftover .*"data-d22-x"/, /#main opacity 0.7/, /#main pointer-events none/, /#scheduleScope: aria-pressed none but state scope/, /#scheduleLayout: address .* disagrees/];
    const miss = want.filter(w => !f.some(x => w.test(x)));
    console.log(miss.length ? 'SELFTEST FAILED, not seen: ' + miss.join(' ') : 'selftest ok: every planted defect was seen');
    process.exit(miss.length ? 1 : 0);
  }
  const t0wall = Date.now();
  const raw = new Map(), stepsAll = new Map(), allFr = [], allLt = [], allLoaf = [], allSc = [];
  const rawOf = i => { let o = raw.get(i); if (!o) raw.set(i, o = { pill: [], card: [], sc: [], fr: [] }); return o; };
  const recs = [], invFail = [], shots = [];
  let analysed = 0, saved = 0;
  const analyseUpTo = n => {   // steps < n are over
    for (; analysed < n; analysed++){
      const i = analysed, o = rawOf(i), rec = recs[i]; if (!rec) continue;
      const fr = o.fr.filter(f => f[3]);
      rec.frames = fr.length; rec.maxDt = r1(Math.max(0, ...fr.map(f => f[1]))); rec.long33 = fr.filter(f => f[1] > 33.4).length; rec.long50 = fr.filter(f => f[1] > 50).length;
      const ps = pillStats(o.pill.filter(x => x[1] === i)); if (ps) rec.pill = ps;
      const cs = cardStats(o.card.filter(x => x[1] === i)); if (cs) rec.cards = cs;
      rec.gcls = (stepsAll.get(i) || {}).gcls;
      // scroll the tester did not make: a frame's step of 60px or more that stands out from the burst it is in
      // (a smooth scroll the page runs is a burst of similar steps; a jump is a lone one or a spike), or the
      // page scrolling both ways in one step (a bounce). A jump is "unexpected" unless the control switches the view.
      const ev = o.sc.filter(x => !x[3]), big = ev.filter(x => Math.abs(x[1]) >= 60);
      const jumps = big.filter(x => { const nb = ev.filter(y => y !== x && Math.abs(y[0] - x[0]) < 120).map(y => Math.abs(y[1])); return !nb.length || Math.abs(x[1]) >= 3 * Math.max(...nb); });
      const bounce = ev.some(x => x[1] >= 30) && ev.some(x => x[1] <= -30);
      if (jumps.length || bounce){
        rec.scroll = { jumps: jumps.map(x => Math.round(x[1])), all: ev.map(x => Math.round(x[1])).slice(0, 20), bounce };
        rec.scroll.unexpected = bounce || (jumps.length > 0 && !['view', 'day', 'sort', 'now', 'chip', 'search', 'open'].includes(rec.cat));
      }
      rec.interrupted = rec.gapBefore < 400;
      rec.flags = [];
      if (rec.pill && rec.pill.rev) rec.flags.push('pillRev');
      if (rec.pill && rec.pill.freeze) rec.flags.push('pillFreeze');
      if (rec.pill && rec.pill.jump) rec.flags.push('pillJump');
      if (rec.cards && rec.cards.rev) rec.flags.push('cardRev');
      if (rec.scroll && rec.scroll.unexpected) rec.flags.push('scrollJump');
      if (rec.maxDt > 100) rec.flags.push('slowFrame');
      if (FRAMES && rec.flags.length && saved < 14){
        const fs0 = ring.filter(x => x.step === i).slice(0, 60);
        if (fs0.length){ const d = path.join(OUT, `frames-${tag}`, `step-${String(i).padStart(3, '0')}`); fs.mkdirSync(d, { recursive: true }); fs0.forEach((x, j) => fs.writeFileSync(path.join(d, String(j).padStart(2, '0') + '.jpg'), Buffer.from(x.data, 'base64'))); rec.frameDir = path.relative(OUT, d); saved++; }
      }
    }
  };
  const drain = async () => {
    const d = await p.evaluate(() => window.__c.drain());
    for (const s of d.steps) stepsAll.set(s.i, Object.assign(stepsAll.get(s.i) || {}, s));
    allFr.push(...d.fr); allLt.push(...d.lt); allLoaf.push(...d.loaf); allSc.push(...d.sc);
    for (const f of d.fr) rawOf(f[2]).fr.push(f);
    for (const x of d.pill) rawOf(x[1]).pill.push(x);
    for (const x of d.card) rawOf(x[1]).card.push(x);
    for (const x of d.sc) rawOf(x[2]).sc.push(x);
    return d;
  };
  const settleAndCheck = async (i, why) => {
    nChecks++;
    const st = await p.evaluate(m => window.__c.settle(m), 3000 * Math.max(1, CPU));
    const arr = recs[i] && recs[i].intended ? [recs[i].intended] : [];   // (only the option this step pressed: later changes of the page can undo an older press)
    const f = await p.evaluate(a => window.__c.check(a), arr);
    if (!st.ok) f.unshift('never settled: ' + st.why);
    if (f.length){
      const shot = `inv-${tag}-step${String(i).padStart(3, '0')}.png`;
      try { await p.screenshot({ path: path.join(OUT, shot) }); } catch (e) {}
      invFail.push({ step: i, after: recs[i] && recs[i].label, failures: f, screenshot: shot });
      if (recs[i]) recs[i].invariants = f;
      shots.push(shot);
    }
    if (recs[i]) recs[i].settledMs = st.ok ? st.ms : null;
    return f;
  };
  // (--holds 1) a touch by CDP: start, wait, then end (a tap) or cancel
  const touch = async (x, y, ms, end) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await sleep(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: end ? 'touchEnd' : 'touchCancel', touchPoints: [] });
  };
  const SWITCHY = ['view', 'day', 'sort'];
  // (the control's centre now: the toolbar can move (its fold on the phone) between choosing a control and
  // pressing it; the press then goes where the control is, and the step records that it had moved, so a
  // press that landed on a neighbour is not taken for the page losing it)
  const fresh = async (cand, rec) => {
    const r = await p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, cand.sel);
    if (r && (Math.abs(r.x - cand.x) > 3 || Math.abs(r.y - cand.y) > 3)){ if (rec) rec.moved = Math.round(Math.hypot(r.x - cand.x, r.y - cand.y)); return { ...cand, ...r }; }
    return cand;
  };
  const press = async (cand, mode, cat) => {
    const x = cand.x, y = cand.y;
    if (mode === 'tap'){ await p.touchscreen.tap(x, y); return; }
    if (mode === 'shortHold'){   // 40-150ms
      const ms = rint(40, 150);
      if (phone){ await touch(x, y, ms, true); return; }
      await p.mouse.move(x + rint(-2, 2), y + rint(-2, 2), { steps: rint(1, 3) });
      await p.mouse.down(); await sleep(ms); await p.mouse.up(); return;
    }
    if (mode === 'dragoff'){   // down on it, hold, slide off the button, release elsewhere: no click on it
      await p.mouse.move(x, y, { steps: rint(1, 3) });
      await p.mouse.down(); await sleep(rint(60, 220));
      const ox = Math.max(4, Math.min(innerW - 4, x + (x < innerW / 2 ? 1 : -1) * rint(140, 260))), oy = Math.max(4, Math.min(innerH - 4, y + rint(30, 140)));
      await p.mouse.move(ox, oy, { steps: rint(2, 6) }); await sleep(rint(20, 80));
      await p.mouse.up(); return;
    }
    if (mode === 'tcancel'){ await touch(x, y, rint(40, 260), false); return; }
    if (mode === 'escHold'){   // Escape in the middle of a hold
      await p.mouse.move(x + rint(-2, 2), y + rint(-2, 2), { steps: rint(1, 3) });
      await p.mouse.down(); await sleep(rint(40, 120));
      await p.keyboard.press('Escape'); await sleep(rint(30, 120));
      await p.mouse.up(); return;
    }
    if (mode === 'spaceHold'){   // Space held down on the focused control, then let go
      await p.evaluate(s => { const e = document.querySelector(s); e && e.focus({ preventScroll: true }); }, cand.sel);
      await sleep(rint(30, 80));
      await p.keyboard.down('Space'); await sleep(rint(100, 450)); await p.keyboard.up('Space'); return;
    }
    if (mode === 'mouse'){
      await p.mouse.move(x + rint(-2, 2), y + rint(-2, 2), { steps: rint(1, 4) });
      await p.mouse.down(); await sleep(rint(60, 120)); await p.mouse.up(); return;
    }
    // keyboard: focus the control, sometimes an arrow first (a neighbour in a group), then Enter / Space
    await p.evaluate(s => { const e = document.querySelector(s); e && e.focus({ preventScroll: true }); }, cand.sel);
    if (cand.gsel && R() < .4) await p.keyboard.press(R() < .5 ? 'ArrowRight' : 'ArrowLeft');
    await sleep(rint(30, 80));
    await p.keyboard.press(R() < .8 ? 'Enter' : 'Space');
  };
  const WEIGHT = { view: 38, day: 26, sort: 6, star: 8, chip: 4, display: 3, build: 3, now: 2, open: 4, dialog: 100 };
  let lastCand = null, pressEnd = Date.now(), nChecks = 0;
  for (let i = 0; i < STEPS; i++){
    const gapBefore = i ? Date.now() - pressEnd : 0;   // (real time since the last press or scroll ended: a long gap includes the settling)
    let action = 'press';
    const u = R();
    if (u < .07) action = 'scroll'; else if (u < .10) action = 'search';
    const cands = await p.evaluate(() => window.__c.cands());
    let rec = { i, action, gapBefore, cat: action, label: action };
    if (action === 'press'){
      const cats = Object.keys(cands).filter(k => cands[k].length && (WEIGHT[k] || k === 'escape'));
      if (!cats.length) action = rec.action = 'scroll';
      else {
        const w = cats.map(k => k === 'escape' ? (cands.dialog ? 100 : 8) : WEIGHT[k]), tot = w.reduce((a, c) => a + c, 0);
        let v = R() * tot, k = 0; while (k < cats.length - 1 && v >= w[k]){ v -= w[k]; k++; }
        const cat = cats[k], list = cands[cat], cand = list[rint(0, list.length - 1)];
        if (cat === 'escape'){ rec.cat = 'escape'; rec.label = 'Escape'; rec.mode = 'key'; await p.evaluate(inf => window.__c.begin(inf), { cat: 'escape', label: 'Escape', gsel: null, mode: 'key' }); curStep = i; await p.keyboard.press('Escape'); }
        else {
          let mode = phone ? (R() < .06 ? 'key' : 'tap') : (R() < .14 ? 'key' : 'mouse');
          // (--holds 1: a third of the presses outside a dialog become one of the hold actions; the generator is
          // consulted for this only then, so the walk without the flag is unchanged)
          if (HOLDS && cat !== 'dialog' && cat !== 'open' && R() < .35){
            const opts = phone ? ['spaceHold', 'shortHold'] : ['dragoff', 'escHold', 'spaceHold', 'shortHold'];
            if (cdp) opts.push('tcancel');
            if (SWITCHY.includes(cat)) opts.push('second', 'second');
            mode = opts[rint(0, opts.length - 1)];
          }
          rec.cat = cat; rec.label = cand.label; rec.mode = mode; rec.sel = cand.sel;
          await p.evaluate(inf => window.__c.begin(inf), { cat, label: cand.label, gsel: cand.gsel, mode });
          curStep = i;
          let was = cand;
          if (mode === 'second'){
            // a press, then a second one on another switch while the first one's motion runs
            await press(cand, phone ? 'tap' : 'shortHold', cat);
            await sleep(rint(80, 260));
            const c2 = await p.evaluate(() => window.__c.cands());
            const l2 = SWITCHY.flatMap(k => c2[k] || []).filter(x => x.sel !== cand.sel);
            if (l2.length){
              const b2 = l2[rint(0, l2.length - 1)];
              rec.label = cand.label + ' >> ' + b2.label; rec.second = b2.label;
              await press(b2, phone ? 'tap' : 'shortHold', b2.cat);
              was = b2;
            }
          } else await press(HOLDS && mode !== 'key' && mode !== 'spaceHold' ? await fresh(cand, rec) : cand, mode, cat);
          if (mode === 'key' && cand.gsel){ const a = await p.evaluate(() => window.__c.active()); if (a){ rec.sel = a.sel; rec.label = a.label + ' (key)'; was = { ...cand, sel: a.sel, gsel: a.gsel }; } }
          if (mode === 'spaceHold' && cand.gsel){ const a = await p.evaluate(() => window.__c.active()); if (a){ rec.sel = a.sel; rec.label = a.label + ' (space)'; was = { ...cand, sel: a.sel, gsel: a.gsel }; } }
          // (no press is expected to have taken effect after a drag off the button or a touch cancel; after Escape
          // mid-hold it is not defined, the release may or may not click: none of them are asked for)
          const noEffect = mode === 'dragoff' || mode === 'tcancel' || mode === 'escHold';
          if (!noEffect && (was.gsel && SWITCHY.includes(was.cat || cat) || (cat === 'dialog' && was.gsel))) rec.intended = [was.gsel, was.sel, was.label];
          lastCand = cand;
        }
      }
    }
    if (action === 'scroll'){
      const dy = (R() < .75 ? 1 : -1) * rint(150, 1100);
      rec.cat = 'scroll'; rec.label = `scroll ${dy > 0 ? '+' : ''}${dy}`; rec.mode = phone ? 'swipe' : 'wheel';
      await p.evaluate(([inf, ms]) => { window.__c.begin(inf); window.__c.testerScroll(ms); }, [{ cat: 'scroll', label: rec.label, gsel: null, mode: rec.mode }, phone ? 2600 : 1300]);
      curStep = i;
      if (phone && cdp) await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 500, yDistance: -dy, speed: rint(900, 2600), gestureSourceType: 'touch' }).catch(() => {});
      else if (phone) await p.evaluate(d => window.scrollBy({ top: d, behavior: 'smooth' }), dy);
      else { await p.mouse.move(640, 500); const n = rint(1, 4); for (let j = 0; j < n; j++){ await p.mouse.wheel(0, dy / n); await sleep(rint(16, 60)); } }
    }
    if (action === 'search'){
      const q = await p.evaluate(() => { const e = document.getElementById('q'); return e && e.getClientRects().length ? e.value : null; });
      rec.cat = 'search';
      if (q === null){ rec.label = 'search (hidden)'; await p.evaluate(inf => window.__c.begin(inf), { cat: 'search', label: rec.label, gsel: null, mode: 'none' }); curStep = i; }
      else {
        const word = q && R() < .6 ? '' : ['tim', 'ai', 'ne', 'model', 'a', 'robot', 'x'][rint(0, 6)];
        rec.label = word ? `search "${word}"` : 'search clear'; rec.mode = 'key';
        await p.evaluate(inf => window.__c.begin(inf), { cat: 'search', label: rec.label, gsel: null, mode: 'key' }); curStep = i;
        await p.focus('#q'); await p.fill('#q', '');
        for (const ch of word){ await p.keyboard.type(ch); await sleep(rint(40, 120)); }
      }
    }
    pressEnd = Date.now();
    // gap
    const g = R();
    rec.gapKind = g < .3 ? 'long' : g < .75 ? 'short' : 'mid';
    rec.gapAfter = rec.gapKind === 'short' ? rint(50, 300) : rec.gapKind === 'mid' ? rint(400, 1000) : 0;
    recs[i] = rec;
    if (rec.gapKind === 'long' || i === STEPS - 1){
      await settleAndCheck(i);
      await sleep(rint(100, 400));
      await drain(); analyseUpTo(i);
    } else await sleep(rec.gapAfter);
    if (MINGAP) await sleep(Math.max(0, MINGAP - (rec.gapKind === 'long' ? 500 : rec.gapAfter)));
    if (i % 25 === 24) process.stdout.write(`  ${i + 1}/${STEPS} (${Math.round((Date.now() - t0wall) / 1000)}s)\n`);
  }
  await sleep(1400 * Math.max(1, CPU));
  await drain(); analyseUpTo(STEPS);
  // (--d22 1: how the presses on view switches started: toward a prediction (hit), or
  // without one, and why)
  const d22s = D22 ? await p.evaluate(() => { const s = window.__d22 && __d22.D22.stat; return s ? { press: s.press || {}, probes: s.probes, slow: s.slow || 0, aborts: s.aborts || 0, stale: s.stale || 0, early: s.early || 0, commits: s.commits || 0, reverses: s.reverses || 0, gate: { down: __d22.D22.down, downAge: Math.round(performance.now() - (__d22.D22.downAt || 0)), inputAge: Math.round(performance.now() - __d22.D22.inputAt), spec: !!__d22.D22.spec, rev: !!__d22.D22.rev, job: !!__d22.D22.job, pend: !!__d22.D22.pend, flip: flipBusy(), viewTx: !!viewTx, vt: document.documentElement.dataset.viewTx || '', hidden: document.hidden, reduced: motionReduced(), preds: __d22.D22.preds.size, skipped: __d22.D22.skipped.size, skip: s.skip } } : null; }) : null;
  const meta = await p.evaluate(() => { let va = null; try { va = typeof vxAuto !== 'undefined' ? vxAuto : null; } catch (e) {} return { display: localStorage.getItem('aip2026-display'), vxAuto: va, types: window.__c.types, url: location.href, ua: navigator.userAgent }; });
  if (cdp && FRAMES) await cdp.send('Page.stopScreencast').catch(() => {});
  // ---- totals
  const act = allFr.filter(f => f[3]), dts = act.map(f => f[1]), all = allFr.map(f => f[1]);
  const total = {
    wallSec: Math.round((Date.now() - t0wall) / 1000), activeFrames: act.length, allFrames: all.length,
    fps: dts.length ? r1(dts.length / (dts.reduce((a, c) => a + c, 0) / 1000)) : 0, p50: r1(pct(dts, .5)), p95: r1(pct(dts, .95)), p99: r1(pct(dts, .99)), maxFrame: r1(Math.max(0, ...dts)),
    long33: dts.filter(x => x > 33.4).length, long50: dts.filter(x => x > 50).length, long100: dts.filter(x => x > 100).length,
    fpsAll: all.length ? r1(all.length / (all.reduce((a, c) => a + c, 0) / 1000)) : 0,
    longtasks: allLt.length, longtaskMax: r1(Math.max(0, ...allLt.map(x => x[1]))), longtaskSum: Math.round(allLt.reduce((a, c) => a + c[1], 0)),
    loafs: allLoaf.length, loafMax: r1(Math.max(0, ...allLoaf.map(x => x[1]))), loafBlocking: Math.round(allLoaf.reduce((a, c) => a + c[2], 0)),
    pillSteps: recs.filter(r => r.pill).length, pillRev: 0, pillRevClean: 0, pillRevSteps: 0, pillFreeze: 0, pillFreezeSteps: 0, pillJump: 0, pillJumpSteps: 0,
    cardSteps: recs.filter(r => r.cards).length, cardRev: 0, cardRevClean: 0, cardRevSteps: 0, scrollJumps: 0, scrollJumpSteps: 0, scrollBounce: 0,
    holdActions: recs.filter(r => r.mode && !['mouse', 'tap', 'key', 'wheel', 'swipe', 'none'].includes(r.mode)).length,
    checks: nChecks, invariantFailures: invFail.reduce((a, c) => a + c.failures.length, 0), invariantSteps: invFail.length, errors: errors.length,
  };
  for (const r of recs){
    if (r.pill){ total.pillRev += r.pill.rev; if (!r.interrupted) total.pillRevClean += r.pill.rev; total.pillFreeze += r.pill.freeze; total.pillJump += r.pill.jump; total.pillRevSteps += r.pill.rev ? 1 : 0; total.pillFreezeSteps += r.pill.freeze ? 1 : 0; total.pillJumpSteps += r.pill.jump ? 1 : 0; }
    if (r.cards){ total.cardRev += r.cards.rev; if (!r.interrupted) total.cardRevClean += r.cards.rev; total.cardRevSteps += r.cards.rev ? 1 : 0; }
    if (r.scroll && r.scroll.unexpected){ total.scrollJumps += r.scroll.jumps.length || 1; total.scrollJumpSteps++; total.scrollBounce += r.scroll.bounce ? 1 : 0; }
  }
  for (const r of recs){   // long tasks to steps by time
    const s = stepsAll.get(r.i); r.t0 = s && r.i !== undefined ? r1(s.t0) : null; r.tClick = s && s.tClick != null ? r1(s.tClick) : null;
  }
  const starts = recs.map(r => r.t0 === null ? Infinity : r.t0);
  const stepAt = t => { let k = -1; for (let j = 0; j < starts.length; j++) if (starts[j] <= t) k = j; return k; };
  for (const [e, kind] of [...allLt.map(e => [e, 'lt']), ...allLoaf.map(e => [e, 'loaf'])]){ const k = stepAt(e[0]); if (k >= 0){ const r = recs[k]; r[kind + 'Max'] = Math.max(r[kind + 'Max'] || 0, r1(e[1])); } }
  const warn = [];
  const chk = (name, val, thr, lo) => { if (lo ? val < thr : val > thr) warn.push(`${name} ${val} ${lo ? '<' : '>'} ${thr}`); };
  chk('fps', total.fps, THR.fps, true); chk('p95', total.p95, THR.p95); chk('frames>50ms', total.long50, THR.long50);
  chk('pill reversals (uninterrupted presses)', total.pillRevClean, THR.pillRev); chk('pill freezes', total.pillFreeze, THR.pillFreeze); chk('pill jumps', total.pillJump, THR.pillJump);
  chk('card reversals (uninterrupted presses)', total.cardRevClean, THR.cardRev); chk('scroll jumps', total.scrollJumps, THR.scrollJump); chk('longtask max ms', total.longtaskMax, THR.longtask);
  const fatal = errors.length > 0 || invFail.length > 0 || (STRICT && warn.length > 0);
  // ---- offenders
  const repro = i => `node tools/perf/chaos.js --engine ${ENGINE} --vx ${VX} --dev ${DEV} --cpu ${CPU} --seed ${SEED} --steps ${i + 1}${BROWSER === 'chromium' ? '' : ' --browser ' + BROWSER}${HOLDS ? ' --holds 1' : ''}`;
  const offenders = [];
  const top = (name, key, n = 5) => recs.filter(r => key(r) > 0).sort((a, b) => key(b) - key(a)).slice(0, n).forEach(r => offenders.push({ kind: name, step: r.i, control: r.label, mode: r.mode, gapBefore: r.gapBefore, value: key(r), detail: r, repro: repro(r.i) }));
  top('pill reversal', r => r.pill ? r.pill.rev : 0); top('pill freeze', r => r.pill ? r.pill.freeze : 0); top('pill jump', r => r.pill ? r.pill.jump : 0);
  top('card reversal', r => r.cards ? r.cards.rev : 0); top('slow frame (ms)', r => r.maxDt > 60 ? r.maxDt : 0);
  top('scroll jump', r => r.scroll && r.scroll.unexpected ? Math.max(...r.scroll.jumps.map(Math.abs)) : 0);
  const lines = [];
  const L = s => lines.push(s);
  L(`chaos ${tag}: ${STEPS} steps, ${total.wallSec}s, ${BROWSER} ${b.version()}`);
  L(`  probes: ${meta.types.join(', ') || 'rAF only'}; display ${meta.display}${meta.vxAuto ? '; vxAuto ' + JSON.stringify(meta.vxAuto) : ''}`);
  L(`  frames (during motion): ${total.activeFrames}  fps ${total.fps}  p50 ${total.p50}  p95 ${total.p95}  p99 ${total.p99}  max ${total.maxFrame}ms  >33ms ${total.long33}  >50ms ${total.long50}  >100ms ${total.long100}`);
  L(`  long tasks ${total.longtasks} (max ${total.longtaskMax}ms, sum ${total.longtaskSum}ms)  long-animation-frames ${total.loafs} (max ${total.loafMax}ms, blocking ${total.loafBlocking}ms)`);
  L(`  pill: ${total.pillSteps} slides  reversals ${total.pillRev} in ${total.pillRevSteps} steps (${total.pillRevClean} in uninterrupted ones)  freezes ${total.pillFreeze} (${total.pillFreezeSteps})  jumps ${total.pillJump} (${total.pillJumpSteps})`);
  L(`  cards: ${total.cardSteps} switches  reversals ${total.cardRev} in ${total.cardRevSteps} steps (${total.cardRevClean} in uninterrupted ones)`);
  L(`  scroll jumps not the tester's: ${total.scrollJumps} in ${total.scrollJumpSteps} steps (bounces ${total.scrollBounce})`);
  if (HOLDS) L(`  hold actions (--holds 1): ${total.holdActions} of ${recs.length} steps: ${Object.entries(recs.reduce((m, r) => { if (r.mode && !['mouse', 'tap', 'key', 'wheel', 'swipe', 'none'].includes(r.mode)) m[r.mode] = (m[r.mode] || 0) + 1; return m; }, {})).map(([k, n]) => k + ' ' + n).join(', ')}`);
  // (hit rate: of the presses on the switches it predicts (layout, orient, level); every
  // switch's presses by how they started: hit, or the reason, d22SpecStart's rec)
  if (d22s){
    const P = d22s.press, pred = ['layout', 'orient', 'level'], n = pred.reduce((a, k) => a + (P[k] ? P[k].n : 0), 0), h = pred.reduce((a, k) => a + (P[k] ? P[k].hit : 0), 0);
    L(`  d22 gate at the end: ${JSON.stringify(d22s.gate)}`);
    L(`  d22: hit rate ${n ? Math.round(h / n * 100) : '-'}% (${h} of ${n} presses on layout/orient/level), probes ${d22s.probes}, slow ${d22s.slow}, aborts ${d22s.aborts}, stale starts ${d22s.stale}, early ${d22s.early} (commits ${d22s.commits}, reverses ${d22s.reverses})`);
    for (const [k, r] of Object.entries(P)) L(`    ${k}: ${r.n} presses, ${r.hit} hits; ${Object.entries(r.why).map(([w, c]) => w + ' ' + c).join(', ')}`);
  }
  L(`  invariants: ${total.invariantFailures} failures in ${total.invariantSteps} of ${nChecks} checks   errors: ${total.errors}`);
  L(`  thresholds ${warn.length ? 'WARN: ' + warn.join('; ') : 'ok'}  (${JSON.stringify(THR)})`);
  for (const e of errors.slice(0, 8)) L(`  ERROR step ${e.step} ${e.kind}: ${e.msg}`);
  for (const v of invFail.slice(0, 8)) L(`  INVARIANT after step ${v.step} (${v.after}): ${v.failures.slice(0, 3).join(' | ')}  [${v.screenshot}]`);
  if (offenders.length){
    L('  worst offenders:');
    for (const o of offenders.slice(0, 16)) L(`    ${o.kind} x${o.value}  step ${o.step}  ${o.control} [${o.mode}, gap before ${o.gapBefore}ms]${o.detail.frameDir ? '  frames ' + o.detail.frameDir : ''}\n      ${o.repro}`);
  }
  const report = { tag, args: { engine: ENGINE, vx: VX, dev: DEV, cpu: CPU, steps: STEPS, seed: SEED, browser: BROWSER, strict: STRICT, holds: HOLDS }, browserVersion: b.version(), thresholds: THR, warn, fatal, total, meta, errors, invariantFailures: invFail, offenders, steps: recs };
  fs.writeFileSync(path.join(OUT, `chaos-${tag}.json`), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, `chaos-${tag}.txt`), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  await Promise.race([b.close(), sleep(8000)]);
  srv.close();
  process.exit(fatal ? 1 : 0);
})().catch(e => { console.error('chaos harness failed:', e); process.exit(2); });
