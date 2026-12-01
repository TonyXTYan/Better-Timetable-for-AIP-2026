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
const D22 = { preds: new Map(), skipped: new Set(), est: {}, pend: null, queue: [], job: 0, gen: 0, inputAt: 0, down: false, barH: 0, frames: {},
  stat: { probes: 0, ms: [], hits: 0, miss: 0, stale: 0, skip: {}, inval: {} } };
// Idle time: requestIdleCallback, or (Safari, which has none) a timer after the next
// frame: a task that starts just after a frame has most of the frame's time before the
// next, and none of the page's frames is waiting on it (d22Run itself waits for 400ms
// with no input). It stands in with a deadline of 40ms from its start: a fixed 8ms, as
// before, never let a probe's second slice run in Safari (it needs the time its last one
// took), so Safari made almost no predictions.
function idleSoon(f, timeout = 2000){
  if (window.requestIdleCallback) return requestIdleCallback(f, { timeout });
  return setTimeout(() => requestAnimationFrame(() => setTimeout(() => { const t = performance.now(); f({ didTimeout: false, timeRemaining: () => Math.max(0, 40 - (performance.now() - t)) }); })), 50);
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
    D22.gen, document.getElementById('expandAll').textContent].join('|');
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
      const h = s.matches('.hz-vp') && s.closest('.hz-day');
      scs.push({ x: q.left - r0.left, y: q.top - r0.top, w: q.width, h: q.height, sl: s.scrollLeft, st: s.scrollTop, cls: s.classList[0],
        // (a Horizontal day's canvas: minute -> scroll, for the scroll the press will give it)
        ...(h ? { d0: +h.dataset.d0, ppm: +h.dataset.tw / +h.dataset.span || 0, max: s.scrollWidth - s.clientWidth } : {}) });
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
// In two slices, each in an idle callback of its own (d22Run): the copy built, detached
// (d22ProbeBuild: the cached fragment cloned or the markup parsed, stripped), then put in,
// fitted, read and taken out (d22ProbeLay), only in an idle period long enough for what
// that last took, and dropped if input is waiting meanwhile. The second is one view's
// style and layout, which cannot be split further.
function d22Probe(to){
  const B = d22ProbeBuild(to);
  return B && d22ProbeLay(B);
}
function d22ProbeBuild(to){
  const v = { ...state, ...to }, t0 = performance.now(), agenda = document.getElementById('agenda');
  let src = null, from = '';
  if (v.layout === 'calendar'){
    const hit = calCache.get(calCacheKey(to));
    if (hit){ src = hit.frag.cloneNode(true); from = 'cache'; src._sc = hit; }
  } else if (v.scope === 'program'){
    const L = v.day === 'all' ? listAllCache : listDayCache.get(v.day);
    if (L && L.frag && listUnchanged(L) && !L.phs.size){ src = L.frag.cloneNode(true); from = 'list'; }
    else return d22Skip('list-' + (!L ? 'none' : L.phs && L.phs.size ? 'lazy' : 'stale'));
  } else return d22Skip('agenda-list');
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
  return { to, v, src, from, fresh, a, wrap, root, build: performance.now() - t0, strip: t2 - t1, key: d22Key(to), at: performance.now() };
}
function d22ProbeLay(B){
  const { v, src, from, fresh, a, wrap, root } = B, t2 = performance.now();
  // (what the fit writes outside the copy, put back after: the canvas's kept minute and
  // zoom, the now marks, the zoom buttons' watchers)
  // (and a Horizontal day's text fit, left out: it fits the words inside bars and talks,
  // whose boxes it leaves as they are (hzDraw), and was most of a probe's cost)
  const left = { ...HZ.left }, zoom = { ...HZ.zoom }, pn = paintNow, sa = segAdopt, ff = hzFitFirst;
  let out = null, anchor = null;
  flipHost().append(wrap);
  try {
    if (fresh){
      paintNow = () => {}; segAdopt = () => {}; hzFitFirst = (h, sl, tw, mid) => { if (mid) mid(); };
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
    paintNow = pn; segAdopt = sa; hzFitFirst = ff;
    wrap.remove();
    for (const k in HZ.left) if (!(k in left)) delete HZ.left[k];
    Object.assign(HZ.left, left);
    for (const k in HZ.zoom) if (!(k in zoom)) delete HZ.zoom[k];
    Object.assign(HZ.zoom, zoom);
  }
  const ms = performance.now() - t2;
  (D22.stat.ph = D22.stat.ph || []).push([from, +B.build.toFixed(1), +B.strip.toFixed(1), +ms.toFixed(1)]);
  D22.est[from] = Math.max(ms, (D22.est[from] || 0) * .7);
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
function d22Get(to, count = false){
  const key = d22Key(to);
  let p = key && D22.preds.get(key);
  if (p && !d22Fresh(p)){ D22.stat.stale++; D22.preds.delete(key); p = null; }
  // (counted once per press, by the press-time start)
  if (count){ if (p) D22.stat.hits++; else D22.stat.miss++; }
  return p || null;
}
// What the page frames a view with, as last seen (where #agenda starts in the page, the
// toolbar's bottom once stuck, what the page has below #agenda): for the scroll a press
// lands at (d22Land) in a view not drawn yet.
function d22Frame(){
  const agenda = document.getElementById('agenda');
  if (state.scope === 'participants' || agenda.hidden) return;
  const r = agenda.getBoundingClientRect(), y = window.scrollY;
  // (the toolbar's bottom once stuck (its sticky top is 0): its height, read at any scroll)
  const doc = document.scrollingElement.scrollHeight;
  D22.frames[state.layout + '/' + state.scope] = { top: r.top + y, bar: stickyWrap.offsetHeight, tail: doc - (r.bottom + y) };
}
// Where the page would scroll to keep your place (a: layAnchor's) in a predicted view, by
// layPlace's own rule, and the item's box on the screen there.
function d22FrameFor(layout){
  const f = D22.frames[layout + '/' + state.scope];
  if (f) return f;
  d22Frame();
  return D22.frames[state.layout + '/' + state.scope] || null;
}
function d22Land(a, p, layout = p.to.layout || state.layout, f = D22.frames[layout + '/' + state.scope]){
  const q = a && p.rects.get(a.key);
  if (!f || !q) return null;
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
  const now = performance.now(), wait = 250 - (now - D22.inputAt);
  if (document.hidden) return;
  // (nor while a Vertical day slides (vtSlideTo): its old day is a ghost in the view, which
  // a scan or a probe would copy)
  if ((D22.down && now - D22.downAt < 4000) || wait > 0 || flipBusy() || D22.spec || D22.rev || viewTx || vtSlideEnd || document.querySelector('.vt-sliding') || document.documentElement.dataset.viewTx || motionReduced()){
    D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, Math.max(wait, 200));
    return;
  }
  if (PHONE_MQ.matches && now - (D22.lastProbe || 0) < 2000){
    D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, 2000);
    return;
  }
  d22Frame();
  const left = () => !dl || dl.didTimeout ? 50 : dl.timeRemaining();
  const pend = D22.pend;
  if (pend){
    D22.pend = null;
    // (the second slice: only if the page is as it was built for, no input is waiting,
    // and this idle period is as long as the last such slice took)
    const key = d22Key(pend.to);
    if (key === pend.key && !D22.preds.has(key)){
      const need = Math.min(45, D22.est[pend.from] || 16), est = D22.est[pend.from] || 0;
      // (a slow device, where this slice took over 60ms: only after 3s with no input, and
      // never one over 150ms: a press arriving then would wait for it. The press still
      // starts the old view's leaving at once without a prediction)
      if (est > 150 || (est > 60 && performance.now() - D22.inputAt < 3000)){ D22.stat.slow = (D22.stat.slow || 0) + 1; if (est <= 150) D22.pend = pend; else D22.skipped.add(key); D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, 1000); return; }
      if (navigator.scheduling && navigator.scheduling.isInputPending && navigator.scheduling.isInputPending()){ D22.stat.aborts = (D22.stat.aborts || 0) + 1; d22Soon(); return; }
      // (idle periods that never get that long: something draws every frame (a page with
      // an animation running; the chaos harness's own frame watch): after a second of
      // waiting with no input, in this idle period after a frame anyway)
      if (left() < need && !(dl && dl.didTimeout) && performance.now() - pend.at < 1000){ D22.pend = pend; D22.stat.waits = (D22.stat.waits || 0) + 1; D22.job = setTimeout(() => { D22.job = 0; d22Soon(); }, 100); return; }
      D22.lastProbe = performance.now();
      const p = d22ProbeLay(pend);
      if (p){
        p.key = key; p.to = pend.to;
        D22.preds.set(key, p);
        while (D22.preds.size > D22_MAX()) D22.preds.delete(D22.preds.keys().next().value);
      } else { D22.skipped.add(key); if (D22.skipped.size > 64) D22.skipped.clear(); }
    }
    if (!PHONE_MQ.matches) d22Soon();
    return;
  }
  for (const to of d22Targets()){
    const key = d22Key(to);
    if (!key || D22.skipped.has(key)) continue;
    const old = D22.preds.get(key);
    if (old && d22Fresh(old)) continue;
    if (old) D22.preds.delete(key);
    if (left() < 4){ d22Soon(); return; }
    const B = d22ProbeBuild(to);
    if (!B){ D22.skipped.add(key); if (D22.skipped.size > 64) D22.skipped.clear(); }
    else D22.pend = B;
    d22Soon();
    return;
  }
  // (all predicted: the old view's scan and ghosts made ready too, for the likeliest
  // press (List <-> Calendar's), so its own frame only sets them off (flipTakePrep keeps
  // them while nothing changes))
  if (flipOn() && (!flipPrepd || flipDirty || flipPrepd.y !== scrollY) && (!dl || dl.didTimeout || dl.timeRemaining() > 6)){
    if (D22.idleL){ D22.idleL.remove(); D22.idleL = null; }
    flipPrepare(true);
    if (flipPrepd){
      // (its layer put in now, all but transparent, so the browser has made its layers and
      // painted the ghosts before the press: their first frame at the press cost 28-37ms in
      // Safari. Taken out at any other press or key: page-wide queries (Expand all's) must
      // not find the copies)
      const r = flipPrepd.L.root;
      r.style.opacity = '.001';
      r.classList.replace('flip-layer', 'flip-idle');
      flipHost().append(r);
      D22.idleL = r;
      flipPrepd.idle = true;
      D22.stat.idlePrep = (D22.stat.idlePrep || 0) + 1;
      if (state.scope !== 'participants') D22.idleAnchor = { a: layAnchor(), y: scrollY, x: scrollX, gen: viewGen };
    }
  }
}
// (once the whole script has run: the toolbar and the calendar's parts are defined below)
if (D22_ON) queueMicrotask(() => {
  const seen = () => { D22.inputAt = performance.now(); };
  for (const t of ['keydown', 'wheel', 'touchstart']) addEventListener(t, seen, { capture: true, passive: true });
  addEventListener('pointerdown', () => { seen(); D22.down = true; D22.downAt = performance.now(); }, { capture: true, passive: true });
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
    // (not in the key: the views' boxes do not depend on it; only where a press lands does,
    // and that reads the toolbar's height from the views' frames, refreshed here. In the
    // key, every fold of the compact toolbar on a scroll dropped all predictions: 12
    // invalidations in a short session on the owner's Mac)
    if (h !== D22.barH){ D22.barH = h; D22.stat.tb = (D22.stat.tb || 0) + 1; d22Soon(); }
  }).observe(stickyWrap, { box: 'border-box' });
  addEventListener('resize', () => d22Soon());
  // (a view drawn again, a star: the keys may have moved on)
  for (const f of ['rerender', 'persistStars']){
    const g = window[f];
    window[f] = function(){ const r = g.apply(this, arguments); d22Soon(); return r; };
  }
  addEventListener('load', () => d22Soon());
  d22Soon();
  window.__d22 = { D22, bez: d22Bez, view: d22View, key: d22Key, predict: d22Predict, get: d22Get, read: d22Read, land: d22Land, frame: d22Frame, targets: d22Targets, invalidate: d22Invalidate, html: viewHtmlFor };
});

// ---- Stage 2: the motion starts at the press. In the press's first frame (txPending's
// rAF, before the redraw), with a prediction for the view the press goes to: the old view's
// ghosts (flipPrepare's, or made now) set off toward their predicted places, and the old
// view fades under them; the redraw follows in the next task while they move on the
// compositor. Once it is drawn (flipStart, finish), each moving ghost is retargeted from
// where it is to its real place (d22Retarget): from its speed there, never turning back; an
// item whose real place would turn it back cross-fades instead.
// (a cubic-bezier as a function of progress: [value, slope])
const d22Bez = (x1, y1, x2, y2) => {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = t => ((ax * t + bx) * t + cx) * t, Y = t => ((ay * t + by) * t + cy) * t;
  const dX = t => (3 * ax * t + 2 * bx) * t + cx, dY = t => (3 * ay * t + 2 * by) * t + cy;
  return u => {
    let lo = 0, hi = 1, t = u;
    for (let i = 0; i < 30; i++){ t = (lo + hi) / 2; if (X(t) < u) lo = t; else hi = t; }
    const d = dX(t);
    return [Y(t), d > 1e-6 ? dY(t) / d : 0];
  };
};
const D22_EASE = d22Bez(.42, 0, .2, 1);   // (FLIP_EASE)
// A predicted item's box on the screen: the view's box at top0/left0; in a scroller, at the
// scroll it will have (a Horizontal canvas at minute hz). Null if it would not show there.
function d22View(p, key, top0, left0, hz){
  const q = key && p.rects.get(key);
  if (!q) return null;
  if (q.sc < 0) return { left: left0 + q.x, top: top0 + q.y, width: q.w, height: q.h };
  const s = p.scs[q.sc];
  const sl = hz !== undefined && s.ppm ? Math.min(s.max, Math.max(0, (hz - s.d0) * s.ppm)) : s.sl;
  const x = s.x + q.x - sl, y = s.y + q.y - s.st;
  if (x + q.w < s.x || x > s.x + s.w || y + q.h < s.y || y > s.y + s.h) return null;
  return { left: left0 + x, top: top0 + y, width: q.w, height: q.h };
}
const d22SpecKind = (kind, o) => !!o.to && (kind === 'lay' || o.pair === 'orient' || o.pair === 'level');
// (a start no change takes on within 2s of its click (a press whose click took another
// way): ended, not left holding the old view dimmed and every prediction waiting on it,
// which stopped all probing for a whole chaos walk ("probes 0"))
function d22SpecTimeout(){
  const sp = D22.spec;
  if (!sp || sp.early) return;
  setTimeout(() => { if (D22.spec === sp){ D22.stat.stale = (D22.stat.stale || 0) + 1; d22SpecEnd(); } }, 2000);
}
function d22SpecEnd(){
  d22RevDone();
  const sp = D22.spec;
  if (!sp) return;
  D22.spec = null;
  if (sp.off) sp.off();
  for (const s of sp.anims.values()) s.a.cancel();
  sp.mainA.cancel();
  sp.G.L.root.remove();
}
// (early: started at the press's pointerdown, or Space's keydown, stage 3: the click, if it
// comes, takes it on (d22SpecStart from txPending); else it is reversed, d22Reverse)
function d22SpecStart(kind, o, early = false){
  const cur = D22.spec;
  if (!early && cur && cur.early){
    // (the click on the switch it was started for: it goes on, as the change the click
    // asks for; the place is read now, as the press reads it, and only differs from the
    // one predicted if the page changed)
    if ((cur.btn && cur.btn === o.pressEl) || (cur.kind === kind && JSON.stringify(cur.to) === JSON.stringify(o.to))){ txPre(o); cur.kind = kind; d22Commit(cur); d22SpecTimeout(); return; }
    d22Reverse(true);
  }
  d22SpecEnd();
  // (each press counted once, here, by switch: hit, or how it started without one, and why)
  const sw = o.pair === 'layout' || kind === 'lay' ? 'layout' : o.pair || (o.to && o.to.day !== undefined ? 'day' : kind);
  const rec = what => { const P = (D22.stat.press = D22.stat.press || {}), r = P[sw] = P[sw] || { n: 0, hit: 0, why: {} }; r.n++; if (what === 'hit') r.hit++; else r.why[what] = (r.why[what] || 0) + 1; };
  const no = why => { D22.stat.why = why; D22.stat['spec-' + why] = (D22.stat['spec-' + why] || 0) + 1; rec(why); };
  if (!D22_ON || motionReduced() || flipCur || !o.to) return no(flipCur ? 'busy' : 'off');
  const t0 = performance.now(), main = document.getElementById('main');
  // (a day tab's slide: the old day starts leaving at the press, the way the new one comes
  // in, flipStart's slide taking over from there; nothing to predict)
  const narrowed = viewQ() || state.cats.size < Object.keys(DATA.cats).length;
  if ((kind === 'fwd' || kind === 'back') && !narrowed && o.to.day !== undefined){
    const MS = FLIP_SLIDE_MS * motionK() * .5, dx = kind === 'fwd' ? -12 : 12;
    const mainA = main.animate([{ opacity: 1, translate: '0px 0px' }, { opacity: .25, translate: `${dx}px 0px` }], { duration: MS, easing: 'linear', fill: 'forwards' });
    D22.spec = { kind, to: o.to, slide: true, old: null, G: { L: { root: document.createElement('div') } }, anims: new Map(), mainA, MS, marks: false, t0, early, btn: o.pressEl || o.btn || null, ms: performance.now() - t0 };
    D22.stat.why = 'slide';
    D22.stat.specs = (D22.stat.specs || 0) + 1;
    rec('slide');
    d22SpecTimeout();
    return;
  }
  const p = d22SpecKind(kind, o) ? d22Get(o.to, true) : null;
  if (!early) txPre(o);   // (the reader's place, read now, once: the redraw's own read finds it done)
  const v = { ...state, ...o.to }, ag = document.getElementById('agenda').getBoundingClientRect();
  let top0 = ag.top, hz, why = p ? '' : d22SpecKind(kind, o) ? 'no prediction' : 'not predicted (' + (o.pair || kind) + ')';
  const hzKey0 = v.layout === 'calendar' && v.orient === 'h' && v.day !== 'all' && DATA.days[v.day] ? (v.scope === 'agenda' ? 'a:' : '') + DATA.days[v.day].date : null;
  if (p && kind === 'lay'){
    // (the view's frame as last seen; one not seen yet as this one's, the toolbar's height
    // for it as tbPredict will set it: the retarget takes up the difference)
    const f = d22FrameFor(o.to.layout), a = o.anchor, land = a && !a.top && f ? d22Land(a, p, o.to.layout, f) : null;
    // (at the program's top or above it, or no item to keep: the new view starts at its
    // top, the page where it is (or back at the program's top))
    if (f && (!a || a.top)) top0 = f.top - Math.min(scrollY, programTop());
    else if (!land || !f) why = !f ? 'no frame' : 'not landed';
    else top0 = f.top - land.scroll;
    if (hzKey0 && a) hz = !a.again && a.day === state.day ? a.min - (PHONE_MQ.matches ? 15 : 30) : HZ.left[hzKey0];
  } else if (hzKey0) hz = HZ.left[hzKey0];
  // (no prediction: the old view's ghosts are put up where they are and the view fades
  // under them, the moves starting with the redraw (flipStart takes them as its own);
  // the press still shows at once)
  const marks = kind === 'lay' ? true : o.marks === true || o.marks === 'dated' ? 'dated' : false;
  const prep = flipTakePrep(marks);
  // (no ghosts made ready, and either no prediction to move them to or a device where
  // making them at the press is slow (over 12ms last time: Safari on the owner's Mac): only
  // the old view dims at the press, and the change makes its ghosts as without one)
  if (!prep && (!p || why || (D22.scanMs || 0) > 12)){
    const mainA = main.animate([{ opacity: 1 }, { opacity: .7 }], { duration: 120 * motionK(), easing: 'linear', fill: 'forwards' });
    D22.spec = { kind, to: o.to, dim: true, old: null, G: { L: { root: document.createElement('div') } }, anims: new Map(), mainA, MS: 120, marks, t0, early, btn: o.pressEl || o.btn || null, ms: performance.now() - t0 };
    D22.stat.why = why || 'no ghosts ready';
    rec('dim: ' + D22.stat.why);
    d22SpecTimeout();
    D22.stat['spec-' + D22.stat.why] = (D22.stat['spec-' + D22.stat.why] || 0) + 1;
    D22.stat.specs = (D22.stat.specs || 0) + 1;
    return;
  }
  const ts = performance.now(), old = prep ? prep.old : flipScan(null, marks);
  flipLookCache = new Map();
  const G = prep || flipGhosts(old, flipCap());
  if (!prep) D22.scanMs = D22.scanMs === undefined ? performance.now() - ts : D22.scanMs * .6 + (performance.now() - ts) * .4;
  const MS = (kind === 'lay' || o.pair === 'orient' ? FLIP_LAY_MS : FLIP_MS) * motionK();
  const anims = new Map(), vw = innerWidth, vh = innerHeight;
  // (Horizontal <-> Vertical keeps the reader's place by its own rule (orientKeep), not
  // predicted yet: its ghosts wait for the redraw, the old view's fade starts at the press)
  if (p && !why && o.pair !== 'orient'){
    const pk = new Map([...p.rects.keys()].map(k => [mxSafe(k), k]));
    for (const [key, { it, g }] of G.ghosts){
      if (it.kind !== 'item') continue;
      const n = d22View(p, pk.get(key), top0, ag.left, hz);
      if (!n) continue;
      const dx = n.left - it.r.left, dy = n.top - it.r.top;
      if (Math.abs(dy) > vh * 1.5 || Math.abs(dx) > vw * 1.5 || (Math.abs(dx) < .5 && Math.abs(dy) < .5)) continue;
      anims.set(key, { g, dx, dy, a: g.animate([{ translate: '0px 0px' }, { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px` }], { duration: MS, easing: FLIP_EASE, fill: 'forwards' }) });
    }
  }
  const mainA = main.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS * .25, easing: 'linear', fill: 'forwards' });
  if (!G.L.root.isConnected) flipHost().append(G.L.root);
  G.L.root.style.opacity = '';
  G.L.root.classList.replace('flip-idle', 'flip-layer');
  if (D22.idleL === G.L.root) D22.idleL = null;
  D22.spec = { kind, to: o.to, old, G, anims, mainA, MS, marks, t0, early, btn: o.pressEl || o.btn || null, ms: performance.now() - t0 };
  D22.stat.why = why;
  rec(why ? 'ghosts: ' + why : 'hit');
  d22SpecTimeout();
  if (why) D22.stat['spec-' + why] = (D22.stat['spec-' + why] || 0) + 1;
  D22.stat.specLast = { ghosts: G.ghosts.size, moving: anims.size, prep: !!prep, ms: +(performance.now() - t0).toFixed(1) };
  D22.stat.specs = (D22.stat.specs || 0) + 1;
}
// The change drawn, a ghost that set off at the press goes on to its item's real place: c
// is flipStart's pair (o: old, n: new, dx/dy: old - new), s its start (d22SpecStart).
// d22Retime: from where it is (P) and its speed there, the rest of its way: over the time
// left (at least 120ms), on a curve whose first slope is that speed along the new way; or,
// with its real place behind its motion on either axis, {fade} (it never turns back). Its
// press-time move is written down and ended here.
function d22Retime(c, s, k){
  const T = [-c.dx, -c.dy], dur = s.a.effect.getTiming().duration, ct = Math.min(dur, +s.a.currentTime || 0);
  const [e, de] = D22_EASE(ct / dur);
  const P = [s.dx * e, s.dy * e], V = [s.dx * de / dur, s.dy * de / dur], D = [T[0] - P[0], T[1] - P[1]];
  const st = D22.stat.rt = D22.stat.rt || { n: 0, fade: 0, err: [] };
  st.n++;
  st.err.push(+Math.hypot(T[0] - s.dx, T[1] - s.dy).toFixed(1));
  if (st.err.length > 200) st.err.shift();
  if ((V[0] * D[0] < 0 && Math.abs(D[0]) > 1) || (V[1] * D[1] < 0 && Math.abs(D[1]) > 1)){ st.fade++; return { fade: true }; }
  try { s.a.commitStyles(); } catch (e) {}
  s.a.cancel();
  const dd = D[0] * D[0] + D[1] * D[1], Dur = Math.max(dur - ct, 120 * k);
  const sl = dd < .25 ? 0 : Math.max(0, (V[0] * D[0] + V[1] * D[1]) / dd * Dur);
  const x1 = sl * .42 > 1 ? 1 / sl : .42;
  return { P, T, dur: Dur, ease: `cubic-bezier(${x1.toFixed(4)},${(sl * x1).toFixed(4)},.2,1)` };
}
// (its look fades where it is going; the item fades in at its place)
function d22Fade(c, s, live, k){
  live.push(s.g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 * k, easing: 'linear', fill: 'forwards' }));
  live.push(c.n.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 * k, easing: 'linear' }));
}
// (no surface: the ghost goes on, clipped to the new size, fading; the item rides with it)
function d22Move(c, s, r, live, FADE){
  const n = c.n, { P, T } = r, px = x => x.toFixed(1) + 'px', ins = (a, b) => `inset(0px ${px(Math.max(0, a))} ${px(Math.max(0, b))} 0px)`, NO = 'inset(0px 0px 0px 0px)';
  const o = { duration: r.dur, easing: r.ease };
  // (no clip-path: WebKit runs a clip-path animation on the main thread, and the redraw's
  // long task would hold it; the ghost fades as it goes, the item comes at its own size)
  const sz = false, cw = 0, ch = 0;
  live.push(s.g.animate(sz ? [{ translate: `${px(P[0])} ${px(P[1])}`, clipPath: NO }, { translate: `${px(T[0])} ${px(T[1])}`, clipPath: ins(-cw, -ch) }]
    : [{ translate: `${px(P[0])} ${px(P[1])}` }, { translate: `${px(T[0])} ${px(T[1])}` }], { ...o, fill: 'forwards' }));
  live.push(s.g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'linear', fill: 'forwards' }));
  live.push(n.el.animate(sz ? [{ translate: `${px(P[0] - T[0])} ${px(P[1] - T[1])}`, clipPath: ins(cw, ch) }, { translate: '0px 0px', clipPath: NO }]
    : [{ translate: `${px(P[0] - T[0])} ${px(P[1] - T[1])}` }, { translate: '0px 0px' }], o));
}

// ---- Stage 3: the motion starts at the press's pointerdown (a mouse or a pen) or Space's
// keydown, before the click; the click takes it on (d22SpecStart), and anything else
// reverses it: the pointer released off the switch or cancelled, no click 250ms after the
// release, a key, a wheel or a scroll, a resize, the window left or hidden, #main changed,
// or a hold of 3s. Only the motion is early: aria-pressed, the address, the state and any
// announcement change at the click, as before. A touch only pre-warms (the prediction, the
// old view's scan): a finger going down is as often a scroll. While it moves, #main takes
// no pointer events (put back at the click or the reverse).
const D22_SW = '#scheduleLayout [data-layout], #programOrient [data-orient], #programLevel [data-level], #scheduleScope > button, #daytabs .daytab';
// (the change a switch's press would make, as its click handler asks withTransition for it)
function d22PressFor(b){
  if (!b || b.getAttribute('aria-pressed') === 'true' || b.hidden || b.disabled || b.closest('[hidden]')) return null;
  if (state.scope === 'participants') return null;
  if (b.dataset.layout){
    const to = b.dataset.layout, t = performance.now();
    const u = layUndo && layUndo.from === to && layUndo.to === state.layout && t - layUndo.t < 1000 * motionK() && TB.input < layUndo.t ? layUndo : null;
    // (the place as read at idle with the old view's scan, if nothing has changed since)
    const ia = D22.idleAnchor, a = u ? u.a && { ...u.a, again: true } : ia && flipPrepd && flipPrepd.idle && !flipDirty && ia.y === scrollY && ia.x === scrollX && ia.gen === viewGen ? ia.a : layAnchor();
    // (kept for the click's own read of the place, d22AnchorTake: read again with the
    // ghosts on the page, it lays the page out once more)
    D22.anchor = u ? null : { a, y: scrollY, x: scrollX, gen: viewGen, w: innerWidth };
    return { kind: 'lay', o: { to: { layout: to }, pair: 'layout', anchor: a } };
  }
  if (b.dataset.scope){
    const to = b.dataset.scope;
    if (to === 'participants') return null;   // (not the engine's: a view transition)
    return { kind: 'fade', o: { to: { scope: to }, pair: 'scope', btn: b } };
  }
  if (b.matches('.daytab')){
    const d = b.dataset.day === 'all' ? 'all' : +b.dataset.day;
    // (Vertical's days slide by themselves (vtSlideTo, txPending alone): not the engine's)
    if (state.layout === 'calendar' && state.orient === 'v' && state.day !== 'all' && d !== 'all') return null;
    return { kind: d !== 'all' && state.day !== 'all' ? (d > state.day ? 'fwd' : 'back') : 'day', o: { to: { day: d }, btn: b } };
  }
  if (state.layout !== 'calendar') return null;
  if (b.dataset.orient) return { kind: 'fade', o: { to: { orient: b.dataset.orient }, pair: 'orient' } };
  if (b.dataset.level && state.day !== 'all') return { kind: 'mx', o: { to: { programTalks: b.dataset.level === 'talks' }, pair: 'level' } };
  return null;
}
function d22Early(b, how, pid){
  d22RevDone();
  if (D22.spec || flipCur || viewTx || document.querySelector('dialog[open]')) return;
  const w = d22PressFor(b);
  if (!w || (w.kind !== 'day' && !flipFor(w.kind, w.o))) return;
  d22SpecStart(w.kind, w.o, true);
  const sp = D22.spec;
  if (!sp) return;
  D22.stat.early = (D22.stat.early || 0) + 1;
  // (no pointer-events on #main meanwhile: an inherited property, set on it, restyled the
  // whole view at the press (100ms at 4x); another press anywhere reverses it instead)
  const main = document.getElementById('main');
  const back = e => { if (D22.spec !== sp) return; D22.stat.revWhy = e ? e.type || 'mutation' : 'timer'; d22Reverse(); };
  let up = 0;
  const T = [setTimeout(() => back(), 3000)];
  const mo = new MutationObserver(ms => { if (D22.spec === sp) D22.stat.revWhyM = ms.slice(0, 3).map(m => m.target.className + ':' + [...m.addedNodes, ...m.removedNodes].map(n => n.className || n.nodeName).join('/')).join(' '); back({ type: 'mutation' }); });
  mo.observe(main, { childList: true, subtree: true });
  const L = [
    ['pointerup', e => { if (e.pointerId !== pid) return; if (!b.contains(e.target)) back(e); else { up = setTimeout(() => back({ type: 'no click' }), 250); T.push(up); } }],
    ['pointercancel', e => { if (e.pointerId === pid) back(e); }],
    ['pointerdown', e => { if (e.pointerId !== pid) back(e); }],
    ['click', e => { if (b.contains(e.target)) clearTimeout(up); }],
    ['keydown', e => { if (!(how === 'key' && e.key === ' ' && e.repeat)) back(e); }],
    ['keyup', e => { if (how !== 'key' || e.key !== ' ') return; if (e.target !== b) back(e); else { up = setTimeout(() => back({ type: 'no click' }), 250); T.push(up); } }],
    // (the window's blur, not an element's: the press itself moves the focus)
    ['wheel', back], ['scroll', back], ['resize', back], ['blur', e => { if (e.target === window) back(e); }],
  ];
  for (const [t, f] of L) addEventListener(t, f, { capture: true, passive: true });
  document.addEventListener('visibilitychange', back);
  sp.off = () => {
    sp.off = null;
    for (const [t, f] of L) removeEventListener(t, f, { capture: true });
    document.removeEventListener('visibilitychange', back);
    for (const t of T) clearTimeout(t);
    mo.disconnect();
  };
}
// (the place the early press read, for the click's: if the page has not moved or changed)
function d22AnchorTake(){
  const k = D22.anchor;
  D22.anchor = null;
  return k && D22.spec && D22.spec.early && k.y === scrollY && k.x === scrollX && k.gen === viewGen && k.w === innerWidth ? k.a : null;
}
// (the click took it on: from here it is the press-time motion of stage 2)
function d22Commit(sp){
  sp.early = false;
  if (sp.off) sp.off();
  D22.stat.commits = (D22.stat.commits || 0) + 1;
}
// Back the way it came: every animation of it played in reverse, then gone. now: gone at
// once (another press, a change starting).
function d22Reverse(now = false){
  const sp = D22.spec;
  if (!sp) return;
  D22.spec = null;
  if (sp.off) sp.off();
  D22.stat.reverses = (D22.stat.reverses || 0) + 1;
  const all = [...[...sp.anims.values()].map(s => s.a), sp.mainA];
  const done = () => { if (D22.rev !== sp) return; D22.rev = null; for (const a of all) a.cancel(); sp.G.L.root.remove(); };
  D22.rev = sp;
  sp.done = done;
  if (now) return done();
  for (const a of all) a.reverse();
  Promise.all(all.map(a => a.finished)).then(done, done);
  setTimeout(done, sp.MS + 500);
}
function d22RevDone(){ if (D22.rev) D22.rev.done(); }
if (D22_ON) queueMicrotask(() => {
  // (a press or key that is not a switch's: the idle layer out, before its click)
  const idleOut = () => { if (D22.idleL){ D22.idleL.remove(); D22.idleL = null; } };
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest(D22_SW);
    if (!b) return idleOut();
    // (a touch: only made ready, the prediction if there is none, the old view's scan by
    // flipPrepare's own listener)
    if (e.pointerType === 'touch'){ const w = d22PressFor(b); if (w && !d22Get(w.o.to)) requestAnimationFrame(() => setTimeout(() => d22Predict(w.o.to))); if (!w) idleOut(); return; }
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.detail > 1) return idleOut();
    d22Early(b, 'pointer', e.pointerId);
    if (!D22.spec) idleOut();   // (a press that started nothing here (Participants: a view transition) takes it out too)
  }, { capture: true, passive: true });
  document.addEventListener('keydown', e => {
    const b = e.target.closest && e.target.closest(D22_SW);
    if (!b) return idleOut();
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
    if (e.key === ' ') d22Early(b, 'key', null);
    if (!d22PressFor(b)) idleOut();
  }, true);
  // (?d22late=1, an experiment for Safari: the address written once the change has ended,
  // not at its click: Safari's own Reader check ran 200-244ms in the list, after a switch's
  // history.replaceState, freezing the motion)
  if (/[?&]d22late=1(&|$)/.test(location.search)){
    const wh = writeHash;
    let due = false;
    const later = () => { if (flipBusy() || D22.spec){ setTimeout(later, 100); return; } due = false; wh(); };
    window.writeHash = function(){ if (flipBusy() || D22.spec || viewTx){ if (!due){ due = true; setTimeout(later, 100); } return; } return wh.apply(this, arguments); };
  }
});

// ---- ?hud=1: a small readout in a corner, for timing presses on a real device with no
// developer tools. Per press of a view switch (layout, scope, orientation, level, day tab):
// whether a prediction was there (hit, or miss and why: early/click is where the motion
// started), the press (pointerdown or key) to the first frame anything of the view moved,
// and the click to the first frame painted after the new view was drawn. Works with the
// flag on or off (then "d22 off"); aria-hidden, no pointer events, nothing else changes.
const HUD_ON = /[?&]hud=1(&|$)/.test(location.search);
if (HUD_ON) queueMicrotask(() => {
  const SW = D22_SW + ', #scheduleScope > button, #daytabs .daytab';
  const box = document.createElement('div');
  box.className = 'd22-hud';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;right:6px;bottom:6px;z-index:2147483647;pointer-events:none;font:11px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.72);padding:4px 7px;border-radius:6px;max-width:min(96vw,430px);white-space:pre';
  const lines = [];
  const show = () => { box.textContent = lines.slice(-5).join('\n') || 'hud: press a view switch'; if (!box.isConnected) document.documentElement.append(box); };
  let cur = null;
  const sig = () => [state.layout, state.scope, state.orient, state.programTalks, state.day].join('|');
  const moving = () => !!(D22.spec || flipKindNow || document.documentElement.dataset.viewTx);
  const start = (b, t) => {
    if (b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on')) return;
    const st = D22.stat, c = cur = { name: (b.dataset.scope || b.dataset.layout || b.dataset.orient || b.dataset.level || (b.dataset.day && 'day ' + b.dataset.day) || b.textContent.trim().split(/\s+/).slice(0, 2).join(' ')).slice(0, 12), t, early: st.early || 0, why0: st.why, specs: st.specs || 0, motion: null, click: null, paint: null, sig: sig() };
    const tick = ts => {
      if (cur !== c) return done(c);
      const now = performance.now();
      if (c.motion === null && moving()) c.motion = ts - c.t;
      // (the frame after the one in which the new view was found drawn: painted)
      if (c.drawn && c.paint === null) c.paint = ts - c.click;
      else if (c.click !== null && sig() !== c.sig) c.drawn = true;
      if ((c.paint !== null && c.motion !== null) || now - c.t > 4000) return done(c);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const done = c => {
    if (c.done) return;
    c.done = true;
    if (cur === c) cur = null;
    const st = D22.stat, how = (st.early || 0) > c.early ? 'early' : (st.specs || 0) > c.specs ? 'click' : '';
    // (hit: the motion started at the press toward a prediction; a press with none still
    // starts the old view's leaving there: "<how> only: <why>")
    const res = !D22_ON ? 'd22 off' : how ? (st.why ? how + ' only: ' + st.why : 'hit ' + how) : 'miss ' + (st.why || (c.click === null ? 'no click' : 'not started'));
    const f = v => v === null ? '  -  ' : String(Math.round(v)).padStart(4) + 'ms';
    (window.__hud = window.__hud || []).push({ name: c.name, res, move: c.motion === null ? null : Math.round(c.motion), paint: c.paint === null ? null : Math.round(c.paint) });
    lines.push(`${c.name.padEnd(12)} ${res.padEnd(30)} press→move ${f(c.motion)}  click→paint ${f(c.paint)}`);
    show();
  };
  // (on the window: before the page's own listeners, the press-time motion's among them)
  addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest(SW); if (b) start(b, e.timeStamp); }, true);
  addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat){ const b = e.target.closest && e.target.closest(SW); if (b) start(b, e.timeStamp); } }, true);
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest(SW); if (b && cur && cur.click === null) cur.click = e.timeStamp; }, true);
  // (the probe's cost and the hit count, refreshed now and then)
  setInterval(() => {
    if (!D22_ON) return;
    const st = D22.stat, ms = st.ms.slice().sort((a, b) => a - b), p95 = ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * .95))] : 0;
    const head = `d22 hits ${st.hits} miss ${st.miss} probes ${st.probes} p95 ${p95}ms inval ${Object.values(st.inval).reduce((a, b) => a + b, 0)}`;
    if (lines[0] && lines[0].startsWith('d22 ')) lines[0] = head; else lines.unshift(head);
    box.textContent = [lines[0], ...lines.slice(1).slice(-5)].join('\n');
    if (!box.isConnected) document.documentElement.append(box);
  }, 1000);
  show();
});
