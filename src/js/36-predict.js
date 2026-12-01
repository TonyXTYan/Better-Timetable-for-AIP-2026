// Decision 22, stage 1: the other view, predicted while the page is idle (?d22=1 only;
// nothing uses it yet). For each switch you might press next (List <-> Calendar, and in a
// calendar day Horizontal <-> Vertical and Sessions <-> Talks), the view it would show is
// drawn once, out of sight, and every item's box in it read: its cached fragment, cloned
// (calCache, the list caches), else the calendar's own markup from its string builders
// (viewHtmlFor). The copy goes into a probe that is fixed, hidden, inert and aria-hidden,
// with no ids, names, labels' targets or tab stops, and leaves the page in the same task
// it came in, before anything paints, so nothing else (find in page, a screen reader, the
// page's own queries) ever sees it. A prediction holds the boxes in the view's own terms
// (#agenda's content box; an item in a sideways or upright scroller in that scroller's
// content), so one serves whichever item the press keeps your place by (layPlace).
// It is good for as long as its key holds: everything the view is drawn from, and the
// page around it (sizes, toolbar height, fonts, the now minute, open details, the data).
const D22_ON = /[?&]d22=1(&|$)/.test(location.search);
const D22 = { preds: new Map(), skipped: new Set(), queue: [], job: 0, gen: 0, inputAt: 0, down: false, barH: 0, frames: {},
  stat: { probes: 0, ms: [], hits: 0, miss: 0, stale: 0, skip: {}, inval: {} } };
// Idle time: requestIdleCallback, or (Safari) a 50ms timer standing in for one with 8ms.
function idleSoon(f, timeout = 2000){
  if (window.requestIdleCallback) return requestIdleCallback(f, { timeout });
  return setTimeout(() => f({ didTimeout: false, timeRemaining: () => 8 }), 50);
}
const idleCancel = id => window.cancelIdleCallback ? cancelIdleCallback(id) : clearTimeout(id);
const D22_MAX = () => PHONE_MQ.matches ? 1 : 4;
// Everything the view `to` (a partial state) is drawn from, and the page it is drawn in.
function d22Key(to = {}){
  const v = { ...state, ...to }, de = document.documentElement.dataset;
  if (v.scope === 'participants') return null;
  const cal = v.layout === 'calendar', ag = v.scope === 'agenda';
  const hzK = cal && v.orient === 'h' && v.day !== 'all' && DATA.days[v.day] ? (ag ? 'a:' : '') + DATA.days[v.day].date : '';
  const hzPart = hzK ? (HZ.zoom[hzZoomKey(hzK)] ?? '') + ';' + [...HZ.collapsed].sort().join(',') : '';
  const n = aedtNow(), nowPart = DATA.days.some(d => d.date === n.date) ? n.date + ':' + n.min : '0';
  const incP = document.getElementById('includeParents')?.checked ? 1 : 0;
  return [v.layout, v.scope, v.day, cal ? v.orient : '', cal && !ag && v.day !== 'all' && v.programTalks ? 1 : 0,
    ag ? `${v.aq}|${[...v.acats].sort()}|${incP}${v.hideClashes ? 1 : 0}${v.softClashes ? 1 : 0}` : `${v.q}|${[...v.cats].sort()}|${v.group || ''}`,
    hzPart, viewGen, innerWidth, innerHeight, remPx(), devicePixelRatio, de.font || '', de.text || '', nowPart,
    D22.barH, D22.gen, document.getElementById('expandAll').textContent].join('|');
}
// The views a press could go to from here, the likeliest first.
function d22Targets(){
  if (state.scope === 'participants') return [];
  const t = [{ layout: state.layout === 'calendar' ? 'list' : 'calendar' }];
  if (state.layout === 'calendar' && state.day !== 'all'){
    t.push({ orient: state.orient === 'v' ? 'h' : 'v' });
    if (state.scope === 'program') t.push({ programTalks: !state.programTalks });
  }
  return t;
}
// The markup of a calendar view, from the string builders, with the state it is for in
// place for the call alone (null: not one this draws: a list, or nothing to show).
function viewHtmlFor(to){
  const keep = { ...state };
  Object.assign(state, to);
  try {
    if (state.layout !== 'calendar' || state.scope === 'participants') return null;
    const its = state.scope === 'agenda' ? agendaCalendarItems() : programCalendarItems();
    const sel = state.day === 'all' ? its : its.filter(it => it.di === state.day);
    if (!sel.length) return null;
    return state.day === 'all' ? weekOverview() : programDayGrid(DATA.days[state.day]);
  } finally { Object.assign(state, keep); }
}
// Where a view's items are: root is the view's box (#agenda, or the probe's copy of it).
// Each item keyed as layLand finds it (t-<talk>, s-<session>), its box in its scroller's
// content if it is in one (sc: that scroller's index), else in the root's.
function d22Read(root, within = [root]){
  const r0 = root.getBoundingClientRect(), scs = [], scIx = new Map(), rects = new Map();
  const scOf = el => {
    const s = el.closest('.hz-vp, .vt-wrap.scroll, .week-sc');
    if (!s || !root.contains(s)) return -1;
    if (!scIx.has(s)){
      const q = s.getBoundingClientRect();
      scIx.set(s, scs.length);
      scs.push({ x: q.left - r0.left, y: q.top - r0.top, w: q.width, h: q.height, sl: s.scrollLeft, st: s.scrollTop, cls: s.classList[0] });
    }
    return scIx.get(s);
  };
  for (const el of within.flatMap(w => [...w.querySelectorAll(MX_ITEM)])){
    const tid = el.dataset.tid, sid = el.dataset.sid || el.dataset.inSid;
    const key = tid ? 't-' + tid : sid ? 's-' + sid : null;
    if (!key || rects.has(key)) continue;
    const q = el.getBoundingClientRect();
    if (!q.width && !q.height) continue;
    const sc = scOf(el), s = sc >= 0 ? scs[sc] : null;
    rects.set(key, s ? { x: q.left - r0.left - s.x + s.sl, y: q.top - r0.top - s.y + s.st, w: q.width, h: q.height, sc }
      : { x: q.left - r0.left, y: q.top - r0.top, w: q.width, h: q.height, sc: -1 });
  }
  return { rects, scs, h: r0.height, w: r0.width };
}
const D22_STRIP = ['id', 'name', 'for', 'form', 'list', 'headers', 'autofocus', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'popovertarget', 'anchor', 'tabindex'];
const D22_SEL = D22_STRIP.map(a => `[${a}]`).join(',') + ',img,iframe';
// The probe: the view `to` drawn out of sight, read, and gone, in one go.
function d22Probe(to){
  const v = { ...state, ...to }, t0 = performance.now(), agenda = document.getElementById('agenda');
  let src = null, from = '';
  if (v.layout === 'calendar'){
    const hit = calCache.get(calCacheKey(to));
    if (hit){ src = hit.frag.cloneNode(true); from = 'cache'; src._sc = hit; }
  } else if (v.scope === 'program' && v.day !== 'all'){
    const L = listDayCache.get(v.day);
    if (L && L.frag && listUnchanged(L) && !L.phs.size){ src = L.frag.cloneNode(true); from = 'list'; }
    else return d22Skip('list-' + (!L ? 'none' : L.phs && L.phs.size ? 'lazy' : 'stale'));
  } else return d22Skip(v.scope === 'agenda' ? 'agenda-list' : 'list-all');
  // (the calendar from its markup: its builders read #agenda's width, the program list's
  // or the calendar's own, the same box; My agenda's list has it hidden)
  if (!src){
    if (!agenda.clientWidth) return d22Skip('no-width');
    const html = viewHtmlFor(to);
    if (html == null) return d22Skip('empty');
    src = document.createRange().createContextualFragment(html);
    from = 'html';
  }
  const fresh = from === 'html', a = v.layout === 'list' ? layAnchor() : null;
  const wrap = document.createElement('div');
  wrap.className = 'd22-probe' + (v.scope === 'agenda' && v.layout === 'calendar' ? ' favourites-calendar' : '') + (v.layout === 'calendar' ? ' wide-view' : '');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.inert = true;
  wrap.style.cssText = `position:fixed;left:0;top:0;width:${innerWidth}px;height:${innerHeight}px;overflow:hidden;visibility:hidden;contain:strict;pointer-events:none;overflow-anchor:none;z-index:-1`;
  const root = document.createElement('div');
  root.className = 'agenda' + (v.layout === 'calendar' ? ' wide' : '');
  root.style.cssText = `width:${calW.w || agenda.offsetWidth}px;box-sizing:border-box;margin:0`;
  const t1 = performance.now();
  for (const el of src.querySelectorAll(D22_SEL)){
    for (const a of D22_STRIP) el.removeAttribute(a);
    if (el.tagName === 'IMG' || el.tagName === 'IFRAME') el.removeAttribute('src');
  }
  const t2 = performance.now();
  root.append(src);
  wrap.append(root);
  // (what the fit writes outside the copy, put back after: the canvas's kept minute and
  // zoom, the now marks, the zoom buttons' watchers)
  const left = { ...HZ.left }, zoom = { ...HZ.zoom }, pn = paintNow, sa = segAdopt;
  let out = null, anchor = null;
  document.body.append(wrap);
  try {
    if (fresh){
      paintNow = () => {}; segAdopt = () => {};
      if (root.querySelector('.hz-day')) hzDraw(root);
      weekFit(root);
    } else if (from === 'cache'){
      // (a box in a scroller is read in its content, so only the scrolls the page's own
      // scroll keeps to matter: the week's, the upright day's)
      const c = src._sc, w = root.querySelector('.week-sc'), vt = root.querySelector('.vt-wrap.scroll');
      if (w && c.weekScroll) w.scrollLeft = c.weekScroll;
      if (vt && c.vtScroll){ vt.scrollLeft = c.vtScroll[0]; vt.scrollTop = c.vtScroll[1]; }
    }
    // A list: only the blocks about the item you are at are drawn whole (the press keeps
    // your place by it, layAnchor; the rest stay at their estimates, as on the page), and
    // only their items read. Good while the page keeps that item (pred.anchor).
    let within = [root];
    if (v.layout === 'list'){
      const id = a && CSS.escape(a.key.slice(2));
      const it = a && root.querySelector(a.key[0] === 't' ? `[data-tid="${id}"]` : `.card[data-sid="${id}"]`);
      const blocks = [...root.querySelectorAll(':scope > .block, :scope > * > .block')], at = it ? blocks.indexOf(it.closest('.block')) : -1;
      if (at < 0){ out = null; d22Skip('list-anchor'); return null; }
      let lo = at, hi = at, up = 0, dn = 0;
      const est = b => parseFloat(b.style.getPropertyValue('--cih')) || 300;
      while (lo > 0 && up < innerHeight * 1.5) up += est(blocks[--lo]);
      while (hi < blocks.length - 1 && dn < innerHeight * 1.5) dn += est(blocks[++hi]);
      within = blocks.slice(lo, hi + 1);
      for (const b of within) b.style.contentVisibility = 'visible';
      anchor = a.key;
    }
    out = d22Read(root, within);
    // (what sticks over a calendar's items under the toolbar: the same for all of a view's)
    const x = v.layout === 'calendar' && root.querySelector(LAY_CAL);
    out.stick = x ? layStick(x) : 0;
    if (D22.check) D22.check(wrap);   // (tests/d22.js: what the probe holds while it is in)
  } finally {
    paintNow = pn; segAdopt = sa;
    wrap.remove();
    for (const k in HZ.left) if (!(k in left)) delete HZ.left[k];
    Object.assign(HZ.left, left);
    for (const k in HZ.zoom) if (!(k in zoom)) delete HZ.zoom[k];
    Object.assign(HZ.zoom, zoom);
  }
  const ms = performance.now() - t0;
  (D22.stat.ph = D22.stat.ph || []).push([from, +(t1 - t0).toFixed(1), +(t2 - t1).toFixed(1), +(performance.now() - t2).toFixed(1)]);
  if (D22.stat.ph.length > 50) D22.stat.ph.shift();
  D22.stat.probes++;
  D22.stat.ms.push(+ms.toFixed(2));
  if (D22.stat.ms.length > 50) D22.stat.ms.shift();
  return { ...out, from, ms, at: performance.now(), anchor, y: window.scrollY };
}
function d22Skip(why){ D22.stat.skip[why] = (D22.stat.skip[why] || 0) + 1; return null; }
// A prediction for the view `to`, made now if there is none for the page as it is.
function d22Predict(to){
  const key = d22Key(to);
  if (!key) return null;
  const old = D22.preds.get(key);
  if (old) return old;
  const p = d22Probe(to);
  if (!p) return null;
  p.key = key; p.to = to;
  D22.preds.set(key, p);
  while (D22.preds.size > D22_MAX()) D22.preds.delete(D22.preds.keys().next().value);
  return p;
}
// The prediction a press would use: one whose key is the page's now, or none.
function d22Fresh(p){
  if (!p || !p.anchor) return !!p;
  if (Math.abs(window.scrollY - p.y) < 8) return true;
  const a = layAnchor();
  return !!a && a.key === p.anchor;
}
function d22Get(to){
  const key = d22Key(to);
  let p = key && D22.preds.get(key);
  if (p && !d22Fresh(p)){ D22.stat.stale++; D22.preds.delete(key); p = null; }
  if (p) D22.stat.hits++; else D22.stat.miss++;
  return p || null;
}
// What the page frames a view with, as last seen (where #agenda starts in the page, the
// toolbar's bottom once stuck, what the page has below #agenda): for the scroll a press
// lands at (d22Land) in a view not drawn yet.
function d22Frame(){
  const agenda = document.getElementById('agenda');
  if (state.scope === 'participants' || agenda.hidden) return;
  const r = agenda.getBoundingClientRect(), y = window.scrollY;
  if (y <= programTop()) return;
  const doc = document.scrollingElement.scrollHeight;
  D22.frames[state.layout + '/' + state.scope] = { top: r.top + y, bar: stickyWrap.getBoundingClientRect().bottom, tail: doc - (r.bottom + y) };
}
// Where the page would scroll to keep your place (a: layAnchor's) in a predicted view, by
// layPlace's own rule, and the item's box on the screen there.
function d22Land(a, p, layout = p.to.layout || state.layout){
  const f = D22.frames[layout + '/' + state.scope], q = a && p.rects.get(a.key);
  if (!f || !q || q.sc >= 0 && p.scs[q.sc].cls !== 'week-sc') return null;
  const y = q.sc >= 0 ? q.y - p.scs[q.sc].st + p.scs[q.sc].y : q.y;
  const docTop = f.top + y, max = Math.max(0, f.top + p.h + f.tail - innerHeight);
  const s = layPlace(docTop, a, { go: t => Math.min(max, Math.max(0, t)), bar: () => f.bar, stick: p.stick || 0, vh: innerHeight, exact: !!a.again });
  return { scroll: s, top: docTop - s };
}
// What a prediction no longer holds for: dropped at once (its key would not match anyway),
// the next idle time makes new ones.
function d22Invalidate(why){
  D22.gen++;
  D22.stat.inval[why] = (D22.stat.inval[why] || 0) + 1;
  D22.preds.clear();
  d22Soon();
}
// Run at idle: after a second with no input, never with a pointer down or a change moving,
// one probe per idle slice (on a phone one prediction, a probe at most every 2s).
function d22Soon(){
  if (!D22_ON || D22.job) return;
  D22.job = idleSoon(d22Run, 3000);
}
function d22Run(dl){
  D22.job = 0;
  const now = performance.now(), wait = 1000 - (now - D22.inputAt);
  if (document.hidden) return;
  if (D22.down || wait > 0 || flipBusy() || document.documentElement.dataset.viewTx || motionReduced()){
    D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, Math.max(wait, 200));
    return;
  }
  if (PHONE_MQ.matches && now - (D22.lastProbe || 0) < 2000){
    D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, 2000);
    return;
  }
  d22Frame();
  for (const to of d22Targets()){
    const key = d22Key(to);
    if (!key || D22.skipped.has(key)) continue;
    const old = D22.preds.get(key);
    if (old && d22Fresh(old)) continue;
    if (old) D22.preds.delete(key);
    if (dl && !dl.didTimeout && dl.timeRemaining() < 4){ d22Soon(); return; }
    D22.lastProbe = performance.now();
    if (!d22Predict(to)){ D22.skipped.add(key); if (D22.skipped.size > 64) D22.skipped.clear(); }
    if (PHONE_MQ.matches) return;
    d22Soon();
    return;
  }
}
// (once the whole script has run: the toolbar and the calendar's parts are defined below)
if (D22_ON) queueMicrotask(() => {
  const seen = () => { D22.inputAt = performance.now(); };
  for (const t of ['keydown', 'wheel', 'touchstart']) addEventListener(t, seen, { capture: true, passive: true });
  addEventListener('pointerdown', () => { seen(); D22.down = true; }, { capture: true, passive: true });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { seen(); D22.down = false; d22Soon(); }, { capture: true, passive: true });
  addEventListener('scroll', () => { D22.inputAt = performance.now(); d22Soon(); }, { passive: true });
  // (a switch under the pointer or the focus: its view first)
  addEventListener('pointerover', e => {
    const b = e.target.closest && e.target.closest('#scheduleLayout [data-layout], #programOrient [data-orient], #programLevel [data-level]');
    if (b) d22Soon();
  }, { passive: true });
  // invalidation: what changes a view's boxes without changing its key's parts
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => d22Invalidate('fonts'));
  document.addEventListener('toggle', e => { if (e.target.closest && e.target.closest('#agenda, #builderList')) d22Invalidate('details'); }, true);
  // (the toolbar's height: a star's toast, the compact toolbar, a wrapped row; it moves
  // every view's place under it)
  if (window.ResizeObserver) new ResizeObserver(es => {
    const h = Math.round(es[0].borderBoxSize ? es[0].borderBoxSize[0].blockSize : es[0].contentRect.height);
    if (h !== D22.barH){ D22.barH = h; D22.stat.inval.toolbar = (D22.stat.inval.toolbar || 0) + 1; d22Soon(); }
  }).observe(stickyWrap, { box: 'border-box' });
  addEventListener('resize', () => d22Soon());
  // (a view drawn again, a star: the keys may have moved on)
  for (const f of ['rerender', 'persistStars']){
    const g = window[f];
    window[f] = function(){ const r = g.apply(this, arguments); d22Soon(); return r; };
  }
  addEventListener('load', () => d22Soon());
  d22Soon();
  window.__d22 = { D22, key: d22Key, predict: d22Predict, get: d22Get, read: d22Read, land: d22Land, frame: d22Frame, targets: d22Targets, invalidate: d22Invalidate, html: viewHtmlFor };
});
