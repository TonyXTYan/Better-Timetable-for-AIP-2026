// ---------- our own morph engine (prototype, r47): FLIP, no snapshots ----------
// Opt-in: ?engine=flip in the address (?engine=vt forces it off), or display.engine 'flip'
// (stored, with no control in Display options). Off, nothing here runs. On, under the Morph
// tier, it takes List <-> Calendar ('lay'), Full program <-> My agenda (pair 'scope', list
// and calendar) and a day tab within the days ('fwd', 'back' with opts.to.day) instead of a
// view transition: the screen never stands still for pictures. The pressed switch slides on
// the compositor from the press, as under Fade (txFreezes answers false).
// How: the old view's items near the screen are measured (mxScan, the morph's own keys and
// margins), and those on it cloned (ghosts: their looks as they were); the change is drawn
// in place (fn, which keeps the reader's place: layAnchor/layLand, scopeGo); the new view's
// items are measured, and every item both views have moves from its old rect to its new
// one: the real new element by `translate` (from the old top left to its own) and a clip
// (inset, from the old size to its own, never a scale: text keeps its size), the ghost of
// its old look over it, at its old size, going the same way and fading out. An item only
// the old view had fades where it was (its ghost); one only the new view has, in sight,
// rises into place. #main fades in under it all (opacity), so what is not an item (a
// calendar's grid, a list's headings) comes in with the page. Every animation is a Web
// Animation of translate, clip-path or opacity. Reads are all done before anything is
// written (scan old, clone; draw; scan new; then the animations). A change made while one
// moves measures the items where they show (their running translate is in their rects)
// and goes on from there. Sticky heads (the morph's covers) are left to the page.
// Only Web Animations and properties every current browser has: no view-transition-* and no
// pseudoElement option, so Chromium, Safari and Firefox run the same code.
const FLIP_Q = (() => {
  // (window.__AIP_ENGINE: the test suite's copy of the page with the engine forced, tests/run.js --engine)
  if (window.__AIP_ENGINE === 'flip' || window.__AIP_ENGINE === 'vt') return window.__AIP_ENGINE === 'flip';
  const m = /[?&]engine=(flip|vt)(&|$)/.exec(location.search); return m ? m[1] === 'flip' : null;
})();
const flipOn = () => FLIP_Q !== null ? FLIP_Q : typeof display !== 'undefined' && display.engine === 'flip';
// (html.flip-on, once the script has run (display is read further on): the day tabs keep
// their highlight over a pressed tab, styles.css; see docs/perf/flip-prototype.md)
queueMicrotask(() => { if (flipOn()) document.documentElement.classList.add('flip-on'); });
// (the changes it takes, under Morph only; reduced motion is Instant)
function flipFor(kind, o){
  if (!flipOn() || vxTier() !== 'morph' || !document.documentElement.animate) return false;
  // (r47 stage 1: Horizontal <-> Vertical too; stage 2: Sessions <-> Talks in a day's
  // calendar, the bars splitting into their talks and joining back)
  if (kind === 'lay' || o.pair === 'scope' || o.pair === 'orient') return true;
  if (o.pair === 'level') return state.layout === 'calendar' && state.day !== 'all';
  // (stage 3: All week <-> a day (calendar: dayin/dayout; list: zoom/zoomout), a change of the
  // streams shown or the search (filt), and the morphs of one item or a few ('mx': Show full
  // sessions, My agenda's removals and Undo). The details dialog keeps its own grow)
  if (kind === 'dayin' || kind === 'dayout' || kind === 'zoom' || kind === 'zoomout' || kind === 'filt' || kind === 'mx') return true;
  return (kind === 'fwd' || kind === 'back') && !!o.to && o.to.day !== undefined && o.to.day !== 'all' && state.day !== 'all';
}
// (most ghosts at once: the old items on the screen, nearest first)
const FLIP_GHOSTS = () => PHONE_MQ.matches ? 60 : 160;
let flipCur = null;
// Its timing at Normal speed (x motionK: Fast, Slow; reduced motion is Instant): an item's
// move 300ms (List <-> Calendar 450ms), 1.5x the view transitions' (MX_MS, TX_DAY_MS),
// on a gentle ease-in-out that shows the travel (the owner: too quick to be useful); the
// old looks fade over the first 40%, the new page under them over the first half; a day
// tab's slide 280ms. The switch's highlight (200ms) and the toolbar's glide (MX_MS) answer
// the press and keep their own, shorter timing: the control first, then the view.
const FLIP_MS = 300, FLIP_LAY_MS = 450, FLIP_SLIDE_MS = 280, FLIP_EASE = 'cubic-bezier(.42,0,.2,1)';
// the items of a view near the screen: all (by key) and the outermost (a talk inside its
// session's card or bar goes with it)
// (a list: only its time blocks near the screen are looked at, found by a binary search of
// the blocks by their rects (in page order), not a search of the whole list (21,000 nodes
// for the full week; the new list's scan cost 35-240ms at 4x), and given to mxScan as its
// block index for the call (mxBlockIdx, the same keys))
function flipListIdx(){
  if (state.layout !== 'list' || state.scope === 'participants') return null;
  const ag = state.scope === 'agenda', root = document.getElementById(ag ? 'builderList' : 'agenda');
  if (!root || root.hidden || !root.isConnected) return null;
  const bs = root.getElementsByClassName(ag ? 'ag-row' : 'block'), n = bs.length, vh = innerHeight, M = vh * 1.5 + 300;
  // (a hidden block has no box: the next one that has, for the search)
  const rect = i => { for (let j = i; j < n && j < i + 40; j++){ const r = bs[j].getBoundingClientRect(); if (r.height) return r; } return null; };
  let lo = 0, hi = n;
  // (a block with no box is judged by the next one that has; none within 40: by the block
  // count, as all above, so the search moves on rather than back to the top)
  while (lo < hi){ const mid = (lo + hi) >> 1, r = rect(mid); if (!r || r.bottom < -M) lo = mid + 1; else hi = mid; }
  const blocks = [], marks = [], dayOf = i => DATA.days[+i] && DATA.days[+i].date, sk = mxSafe;
  for (let i = lo; i < n; i++){
    const b = bs[i], r = b.getBoundingClientRect();
    if (r.height && r.top > vh + M) break;
    // (a block with no box (hidden by a filter) or still above the margin: nothing to look at)
    if (!r.height || r.bottom < -M) continue;
    const items = [];
    if (ag){
      const k = b.dataset.tid ? sk('t-' + b.dataset.tid) : b.dataset.sid ? sk('s-' + b.dataset.sid) : null;
      if (k) items.push([b, k]);
      for (const li of b.querySelectorAll('li[data-tid]')) items.push([li, sk('t-' + li.dataset.tid)]);
    } else for (const el of b.querySelectorAll('.card[data-sid], .talk[data-tid]')) items.push([el, el.dataset.tid ? sk('t-' + el.dataset.tid) : sk('s-' + el.dataset.sid)]);
    blocks.push({ b, items });
    const t = b.querySelector(ag ? '.ag-t0' : '.block-time');
    if (t && b.dataset.start && t.textContent.trim()){ const m = toMin(b.dataset.start); marks.push({ b, el: t, u: 'm-' + m, d: 'm-' + b.dataset.date + '-' + m }); }
  }
  for (const el of root.getElementsByClassName('day-head')){
    const btn = el.querySelector('[data-goprogram], [data-focusday]'), dt = btn && dayOf(btn.dataset.goprogram ?? btn.dataset.focusday);
    if (dt) marks.push({ b: null, el, u: 'd-' + dt, d: 'd-' + dt });
  }
  return { gen: listIdxGen, root, blocks, marks };
}
function flipScan(keep, marks){
  const idx = flipListIdx(), was = mxBlockIdx;
  let m;
  if (idx){ mxBlockIdx = idx; try { m = mxScan(false, keep, null, false, null, false, marks); } finally { mxBlockIdx = was; } }
  else m = mxScan(false, keep, null, false, null, false, marks);
  const all = new Map(), top = new Map(), cov = [];
  for (const [k, it] of m){
    if (it.kind === 'item' || it.kind === 'mark') all.set(k, it);
    else if (it.kind === 'cover' && it.d === 0) cov.push(it);
  }
  for (const [k, it] of all){
    const p = it.p && all.get(it.p);
    if (p && p !== it && p.el.contains(it.el)) continue;
    top.set(k, it);
  }
  return { all, top, cov };
}
// ---- the budget: how many moving layers (ghosts, items moved or rising) one change may
// have, per device, from what the last ones cost here: each change's frames are watched
// (rAF, while it moves); one with long frames (p90 over 2.2 refresh intervals, or one over
// 6) with at least 32 layers, twice in a row, cuts it to 3/4 of what it used (not below 48,
// phone 32); one that ran smoothly while held back by it raises it by 16.
// Starts at 200 (phone 90), at most 320 (phone 160); kept in localStorage. Ghosts get
// at most 60% of it, and no more than about 8ms of cloning, by the cost per ghost seen.
const FLIP_CAP_KEY = 'aip2026-flipcap';
let flipCapV = null, flipGhostMs = .05;
function flipCap(){
  if (flipCapV === null){
    let v = 0;
    try { v = +JSON.parse(localStorage.getItem(FLIP_CAP_KEY) || '{}')[PHONE_MQ.matches ? 'p' : 'd'] || 0; } catch (e) {}
    flipCapV = v > 0 ? v : PHONE_MQ.matches ? 90 : 200;
  }
  return flipCapV;
}
function flipCapSet(v){
  const max = PHONE_MQ.matches ? 160 : 320;
  v = Math.round(Math.max(24, Math.min(max, v)));
  if (v === flipCapV) return;
  flipCapV = v;
  try { const o = JSON.parse(localStorage.getItem(FLIP_CAP_KEY) || '{}'); o[PHONE_MQ.matches ? 'p' : 'd'] = v; localStorage.setItem(FLIP_CAP_KEY, JSON.stringify(o)); } catch (e) {}
}
// (the frames while it moves: their intervals, judged at its end against the shortest seen,
// the refresh interval)
let flipBad = 0;
function flipWatch(){
  const iv = [];
  let last = 0, on = true;
  const tick = t => { if (!on) return; if (last) iv.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  return (held, used) => {
    on = false;
    if (iv.length < 4) return null;
    // (the refresh interval: the lowest quarter of this change's intervals, within 6.9-34ms
    // (144 to 30 Hz))
    // (this change's own: a screen of another rate (a window moved to a 60Hz monitor) is
    // judged by its own frames, never by a faster one's seen earlier)
    const s = [...iv].sort((a, b) => a - b), ref = Math.max(6.9, Math.min(34, s[Math.floor(s.length / 4)]));
    const p90 = s[Math.floor(s.length * .9)], max = s[s.length - 1];
    const bad = p90 > ref * 2.2 || max > ref * 6;
    // (long frames with few layers are not the layers' doing: no cut below 32 in use)
    // (twice in a row, as the step-down judges: one slow moment is not the device)
    flipBad = bad && used >= 32 ? flipBad + 1 : 0;
    if (flipBad >= 2){ flipBad = 0; flipCapSet(Math.max(PHONE_MQ.matches ? 32 : 48, Math.min(flipCap(), used) * .75)); }
    else if (!bad && held) flipCapSet(flipCap() + 16);
    return { p90: Math.round(p90), max: Math.round(max), ref: Math.round(ref), bad };
  };
}
// ---- a ghost's looks: the page's rules for the item's own box, as they matched it, written
// on its clone (what a rule with a sibling, child, :has() or :nth-* selector, or a class of
// <body>, gave it may not match the clone in its copied ancestors); its contents keep their
// own rules (all inside the clone). Read before the change, with the page's style clean.
const FLIP_LOOK = ['display', 'flex-direction', 'flex-wrap', 'align-items', 'justify-content', 'gap', 'grid-template-columns', 'grid-template-rows',
  'background-color', 'background-image', 'color', 'font-size', 'font-weight', 'font-stretch', 'line-height', 'text-align', 'white-space', 'overflow',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'box-shadow', 'outline-style', 'outline-width', 'outline-color', 'outline-offset',
  ...['top', 'right', 'bottom', 'left'].flatMap(s => ['border-' + s + '-width', 'border-' + s + '-style', 'border-' + s + '-color']),
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'];
function flipLook(el){
  // (cached per class and inline style within a change's scan: cards alike look alike)
  const ck = flipLookCache && el.className + '|' + (el.getAttribute('style') || '');
  if (ck && flipLookCache.has('L' + ck)) return flipLookCache.get('L' + ck);
  const cs = getComputedStyle(el), o = [];
  for (const p of FLIP_LOOK) o.push(p, cs.getPropertyValue(p));
  if (ck) flipLookCache.set('L' + ck, o);
  return o;
}
// A ghost: the old item's clone at its old rect (absolute in its layer, which covers the
// viewport), in a copy of its ancestors (each display: contents, so the page's descendant
// rules still match its insides, and none lays it out); its own box's looks written on it.
function flipGhost(it, chain){
  const g = it.el.cloneNode(true), look = flipLook(it.el);
  for (const x of [g, ...g.querySelectorAll('[id]')]) x.removeAttribute('id');
  g.removeAttribute('style');
  const r = it.r, s = g.style;
  s.cssText = it.el.style.cssText;
  for (let i = 0; i < look.length; i += 2) if (look[i + 1]) s.setProperty(look[i], look[i + 1]);
  Object.assign(s, { position: 'absolute', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', boxSizing: 'border-box', zIndex: 'auto', pointerEvents: 'none', transform: 'none', translate: 'none', scale: 'none', rotate: 'none', opacity: '1', contentVisibility: 'visible', viewTransitionName: 'none', clipPath: 'none', willChange: 'auto' });
  let host = null;
  const anc = [];
  for (let a = it.el.parentElement; a && a !== document.body; a = a.parentElement) anc.push(a);
  for (let i = anc.length - 1; i >= 0; i--){
    const a = anc[i];
    let c = chain.get(a);
    if (!c){
      c = a.cloneNode(false);
      c.removeAttribute('id');
      c.style.cssText = 'display:contents!important';
      chain.set(a, c);
      (host || chain.root).append(c);
    }
    host = c;
  }
  (host || chain.root).append(g);
  return g;
}
// The ghosts' layer: fixed over the viewport, under the toolbar (z-index 49 < 50), body's
// classes on it. Two parts: the items' ghosts, clipped out where the calendar's heads and
// covers are (stuck heads, lanes' names, the time axis: the old view's and the new one's),
// so they pass under them as the page's own items do, and followed by the page's scroll;
// and above them the old covers' and time labels' ghosts, cross-fading with the new ones.
function flipLayer(){
  const mk = (cls, css) => { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; return d; };
  const root = mk('flip-layer ' + document.body.className, 'position:fixed!important;inset:0;z-index:49;pointer-events:none;overflow:hidden;contain:strict;translate:0 0;overflow-anchor:none');
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  const its = mk('flip-items', 'position:absolute;inset:0;pointer-events:none'), cvs = mk('flip-covers', 'position:absolute;inset:0;pointer-events:none');
  root.append(its, cvs);
  const a = new Map(), b = new Map();
  a.root = its; b.root = cvs;
  return { root, its, cvs, items: a, covers: b };
}
// (rects as disjoint ones covering the same area, in the viewport: bands between their
// edges, each band's runs merged; for a clip path with holes, evenodd)
function flipUnion(rs, vw, vh){
  rs = rs.map(r => ({ l: Math.max(0, r.left), r: Math.min(vw, r.right), t: Math.max(0, r.top), b: Math.min(vh, r.bottom) })).filter(r => r.r - r.l > 1 && r.b - r.t > 1);
  const ys = [...new Set(rs.flatMap(r => [r.t, r.b]))].sort((p, q) => p - q), out = [];
  for (let i = 0; i < ys.length - 1; i++){
    const y0 = ys[i], y1 = ys[i + 1], xs = rs.filter(r => r.t <= y0 && r.b >= y1).map(r => [r.l, r.r]).sort((p, q) => p[0] - q[0]);
    let c = null;
    for (const [p, q] of xs){ if (c && p <= c[1]) c[1] = Math.max(c[1], q); else { if (c) out.push([c[0], y0, c[1], y1]); c = [p, q]; } }
    if (c) out.push([c[0], y0, c[1], y1]);
  }
  return out;
}
// (the outer rect: the viewport, a screen beyond it each way, and the page's scroll since)
const flipClip = (holes, dy) => { if (!holes.length) return ''; const m = Math.max(innerWidth, innerHeight), x0 = -m, y0 = -m - Math.abs(dy), x1 = innerWidth + m, y1 = innerHeight + m + Math.abs(dy);
  return `path(evenodd, "M${x0} ${y0}H${x1}V${y1}H${x0}Z${holes.map(([l, t, r, b]) => `M${l.toFixed(1)} ${(t + dy).toFixed(1)}H${r.toFixed(1)}V${(b + dy).toFixed(1)}H${l.toFixed(1)}Z`).join('')}")`; };
// ---- a Horizontal day's minimap through a change (a filter above all): its ticks (one per
// session, data-mk) and its visible window, old and new, by rect
function flipMini(){
  const m = document.querySelector('#main .hz-day .hz-map');
  if (!m) return null;
  const ticks = new Map();
  for (const t of m.querySelectorAll('.hz-mtk[data-mk]')) ticks.set(t.dataset.mk, t.getBoundingClientRect());
  const b = m.querySelector('.hz-brush');
  return { map: m.getBoundingClientRect(), ticks, brush: b && b.getBoundingClientRect(),
    sl: getComputedStyle(m.querySelector('.hz-sl')).scale, sr: getComputedStyle(m.querySelector('.hz-sr')).scale };
}
// (in the head's ghost: each old tick to its new rect (translate and scale, origin top left),
// or fading; each new one, cloned in, fading in; the window and its shades to their new places)
function flipMiniMorph(o, L, live, ms){
  const n = flipMini(), gh = L.cvs.querySelector('[data-flip-cover] .hz-map');
  if (!n || !gh || Math.abs(n.map.width - o.map.width) > 1) return false;
  const px = v => v.toFixed(2) + 'px', opt = { duration: ms, easing: FLIP_EASE, fill: 'forwards' };
  for (const t of gh.querySelectorAll('.hz-mtk[data-mk]')){
    const a = o.ticks.get(t.dataset.mk), b = n.ticks.get(t.dataset.mk);
    t.style.transformOrigin = '0 0';
    if (a && b) live.push(t.animate([{ transform: 'none' }, { transform: `translate(${px(b.left - a.left)}, ${px(b.top - a.top)}) scale(${(b.width / (a.width || 1)).toFixed(4)}, ${(b.height / (a.height || 1)).toFixed(4)})` }], opt));
    else live.push(t.animate([{ opacity: .8 }, { opacity: 0 }], opt));
  }
  const mt = gh.querySelector('.hz-mt'), real = document.querySelector('#main .hz-day .hz-map .hz-mt');
  if (mt && real) for (const t of real.querySelectorAll('.hz-mtk[data-mk]')){
    if (o.ticks.has(t.dataset.mk)) continue;
    const c = t.cloneNode(false);
    mt.append(c);
    live.push(c.animate([{ opacity: 0 }, { opacity: .8 }], opt));
  }
  const gb = gh.querySelector('.hz-brush');
  if (gb && o.brush && n.brush){
    gb.style.transformOrigin = '0 0';
    live.push(gb.animate([{ transform: 'none' }, { transform: `translate(${px(n.brush.left - o.brush.left)}, 0px) scale(${(n.brush.width / (o.brush.width || 1)).toFixed(4)}, 1)` }], opt));
  }
  for (const [c, a, b] of [['.hz-sl', o.sl, n.sl], ['.hz-sr', o.sr, n.sr]]){ const e = gh.querySelector(c); if (e && a !== b) live.push(e.animate([{ scale: a }, { scale: b }], opt)); }
  return true;
}
// ---- surfaces: one object changing form (List <-> Calendar, Horizontal <-> Vertical, All
// week <-> a day), for every pair on the screen (the owner: "all cards visible on screen").
// All of it on the compositor, in every browser: no clip animates. For a pair (its old rect
// o, new rect n), in the ghost layer, a wrapper at the old top left holding:
// - the fill: a box of the old size, moved and scaled (transform, origin top left) to the
//   new rect; in it the old fill, and the new over it fading in from 25% to 65% (a fill
//   scales without showing it; its corner radius, a few pixels, with it);
// - the stream edge: a strip of the old edge's width, moved, and scaled in height only, so
//   the 3px line keeps its width as it travels; old colour, new fading in over it;
// - the text: the old look's (its ghost, bare: no fill or border) and the new look's (a
//   bare clone of the new item) at their own sizes, never scaled, each moved (translate)
//   from the old top left to the new; the old fading out over 0-55%, the new in over 30-80%
//   (overlapping: there is always text on the card).
// The item itself is hidden till the end, when it shows as all this has become. Looks are
// read for every pair first (cached per class and inline style), then everything is built
// in the layer before it is on the page, then animated with the rest (plan).
const FLIP_SURF = () => Infinity;
let flipLookCache = null;
// (st, ?d22=1: a ghost that set off at the press takes its surface on where it has got to,
// st.P, over the time left, st.dur, on a curve starting at its speed, st.ease: d22Retime)
function flipSurface(c, g, L, live, MS, st = null){
  const o = c.o.r, n = c.n.r, dx = n.left - o.left, dy = n.top - o.top, px = v => v.toFixed(2) + 'px';
  const gs = g.style, ck = c.n.el.className + '|' + (c.n.el.getAttribute('style') || '');
  let nl = flipLookCache && flipLookCache.get(ck);
  if (!nl){ const cs = getComputedStyle(c.n.el); nl = { bg: cs.backgroundColor, bw: cs.borderLeftWidth, bc: cs.borderLeftColor, r: cs.borderTopLeftRadius }; if (flipLookCache) flipLookCache.set(ck, nl); }
  const ol = { bg: gs.getPropertyValue('background-color'), bw: gs.getPropertyValue('border-left-width'), bc: gs.getPropertyValue('border-left-color'), r: gs.getPropertyValue('border-top-left-radius') };
  const ng = flipGhost({ el: c.n.el, r: n }, L.items);
  ng.dataset.flipNew = c.key;
  const div = css => { const d = document.createElement('div'); d.style.cssText = css; return d; };
  const AB = 'position:absolute;left:0;top:0;';
  const w = div(`${AB}left:${px(o.left)};top:${px(o.top)};width:0;height:0;pointer-events:none`);
  w.className = 'flip-surface';
  w.dataset.flipKey = c.key;
  const ow = parseFloat(ol.bw) || 0, nw = parseFloat(nl.bw) || 0;
  const box = div(`${AB}width:${px(o.width)};height:${px(o.height)};transform-origin:0 0;border-radius:${ol.r || '0px'};overflow:hidden`);
  const f0 = div(`${AB}right:0;bottom:0;background:${ol.bg || 'transparent'}`), f1 = div(`${AB}right:0;bottom:0;background:${nl.bg || 'transparent'};opacity:0`);
  box.className = 'flip-fill';
  box.append(f0, f1);
  const ew = Math.max(ow, nw), edge = div(`${AB}width:${px(ew)};height:${px(o.height)};transform-origin:0 0;border-radius:${ol.r || '0px'} 0 0 ${ol.r || '0px'};overflow:hidden`);
  const e0 = div(`${AB}right:0;bottom:0;background:${ow ? ol.bc : 'transparent'}`), e1 = div(`${AB}right:0;bottom:0;background:${nw ? nl.bc : 'transparent'};opacity:0`);
  edge.className = 'flip-edge';
  edge.append(e0, e1);
  const bare = x => { x.style.setProperty('background', 'transparent', 'important'); x.style.setProperty('border-color', 'transparent', 'important'); x.style.setProperty('box-shadow', 'none', 'important'); x.style.setProperty('outline', 'none', 'important'); };
  bare(g); bare(ng);
  w.append(box, edge);
  L.its.prepend(w);
  return () => {
    const D = st ? st.dur : MS, opt = { duration: D, easing: st ? st.ease : FLIP_EASE, fill: 'forwards' }, lin = { duration: D, easing: 'linear', fill: 'forwards' };
    const sx = n.width / (o.width || 1), sy = n.height / (o.height || 1), [p0, p1] = st ? st.P : [0, 0];
    live.push(box.animate([{ transform: `translate(${px(p0)}, ${px(p1)}) scale(1, 1)` }, { transform: `translate(${px(dx)}, ${px(dy)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` }], opt));
    live.push(edge.animate([{ transform: `translate(${px(p0)}, ${px(p1)}) scale(1, 1)` }, { transform: `translate(${px(dx)}, ${px(dy)}) scale(1, ${sy.toFixed(4)})` }], opt));
    // (the text, each look where its ghost is (in its copied ancestors, for its rules), moved)
    live.push(g.animate([{ translate: `${px(p0)} ${px(p1)}` }, { translate: `${px(dx)} ${px(dy)}` }], opt));
    live.push(ng.animate([{ translate: `${px(p0 - dx)} ${px(p1 - dy)}` }, { translate: '0px 0px' }], opt));
    const fadeIn = (x, a, b) => live.push(x.animate([{ opacity: 0 }, { opacity: 0, offset: a }, { opacity: 1, offset: b }, { opacity: 1 }], lin));
    // (the two texts overlap: the old 1 -> 0 over 0-55%, the new 0 -> 1 over 30-80%; their
    // sum never under 0.45 (at 30%), so every card reads all the way)
    // (a card shrinking a lot (a list's card into a calendar's block): its old text, which
    // the shrinking fill no longer holds, goes sooner, 0-40%, and the new comes over 20-65%;
    // the sum still never under 0.5)
    const shrink = n.height < o.height * .6 || n.width < o.width * .6;
    fadeIn(f1, .25, .65); fadeIn(e1, .25, .65); fadeIn(ng, shrink ? .2 : .3, shrink ? .65 : .8);
    live.push(g.animate([{ opacity: 1 }, { opacity: 0, offset: shrink ? .4 : .55 }, { opacity: 0 }], lin));
    live.push(c.n.el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: D, fill: 'none' }));
  };
}
// (how much an item's shape changes: the larger ratio of its widths or of its heights, as
// Morph's wild test)
const flipRatio = (a, b) => Math.max(a.width / (b.width || 1), b.width / (a.width || 1), a.height / (b.height || 1), b.height / (a.height || 1));
// The old view's ghosts (its items on the screen, nearest the middle first, as many as the
// budget has), and its covers', in a new layer not yet on the page
function flipGhosts(old, cap){
  const L = flipLayer(), ghosts = new Map();
  let held = false;
  if (old){
    const mid = innerHeight / 2, vis = [...old.top.values()].filter(it => it.d === 0).sort((a, b) => Math.abs(a.r.top + a.r.height / 2 - mid) - Math.abs(b.r.top + b.r.height / 2 - mid));
    const gmax = Math.min(FLIP_GHOSTS(), Math.floor(cap * .6), Math.max(24, Math.floor(8 / flipGhostMs)));
    if (vis.length > gmax) held = true;
    for (const it of vis.slice(0, gmax)) ghosts.set(it.key, { it, g: flipGhost(it, it.kind === 'mark' ? L.covers : L.items) });
    for (const c of old.cov) flipGhost(c, L.covers).dataset.flipCover = c.key;
  }
  return { L, ghosts, held };
}
// ---- pre-measure (stage 5): what the press would read of the old view (the scan, the ghosts'
// clones and looks), done as the switch is pressed down (pointerdown, or Enter/Space), once
// its pressed frame is painted, while the button is held: the click then reads nothing it
// already knows. Used only if nothing has changed since: the page's #main (a mutation), any
// scroll, the viewport, the kind of scan, and within 3s; else the click scans as before.
let flipPrepd = null, flipDirty = true, flipMO = null;
function flipPrepare(marks){
  if (flipCur || !flipOn() || vxTier() !== 'morph' || (D22_ON && D22.spec)) return;
  if (!flipMO){
    flipMO = new MutationObserver(() => { flipDirty = true; });
    flipMO.observe(document.getElementById('main'), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    addEventListener('scroll', () => { flipDirty = true; }, { capture: true, passive: true });
    addEventListener('resize', () => { flipDirty = true; });
  }
  flipDirty = false;
  const t = performance.now(), old = flipScan(null, marks);
  flipLookCache = new Map();
  const G = flipGhosts(old, flipCap());
  flipPrepd = { marks, old, ...G, y: scrollY, x: scrollX, w: innerWidth, h: innerHeight, at: performance.now(), ms: performance.now() - t };
}
function flipTakePrep(marks){
  const p = flipPrepd;
  flipPrepd = null;
  // (one made at idle (?d22=1, d22Run) holds while nothing has changed, however old)
  if (!p || flipDirty || p.marks !== marks || p.y !== scrollY || p.x !== scrollX || p.w !== innerWidth || p.h !== innerHeight || (!p.idle && performance.now() - p.at > 3000)) return null;
  return p;
}
// (which presses: the switches the engine takes, and the scan each would make)
{
  const SW = '#scheduleLayout [data-layout], #scheduleScope > button, #programOrient [data-orient], #programLevel [data-level], #daytabs .daytab';
  const marksFor = b => b.closest('#scheduleLayout') ? true : b.closest('#scheduleScope') ? (state.layout === 'list' ? 'dated' : false) : false;
  const soon = b => {
    if (!flipOn() || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-disabled') === 'true') return;
    // (a day tab slides, with no scan, unless the view is narrowed)
    if (b.matches('.daytab') && !(viewQ() || state.cats.size < Object.keys(DATA.cats).length)) return;
    const m = marksFor(b);
    requestAnimationFrame(() => setTimeout(() => flipPrepare(m)));
  };
  document.addEventListener('pointerdown', e => { const b = e.button === 0 && e.target.closest && e.target.closest(SW); if (b) soon(b); }, { capture: true, passive: true });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat){ const b = e.target.closest && e.target.closest(SW); if (b) soon(b); } }, true);
}
function flipStart(kind, fn, opts, R, tb){
  const k = motionK(), main = document.getElementById('main'), root = document.documentElement;
  // (a day tab slides the new day in; but under a search or a streams filter, where an empty
  // day shows other days' matches and the next day may show the same ones elsewhere, it is
  // a morph like the others: the items both show move between their places)
  const narrowed = viewQ() || state.cats.size < Object.keys(DATA.cats).length;
  const t0 = performance.now(), slide = (kind === 'fwd' || kind === 'back') && !narrowed;
  const marks = kind === 'lay' ? true : opts.marks === true || opts.marks === 'dated' ? 'dated' : false;
  // (?txdebug=1: the change in window.__txlog, as txDbg records a view transition's)
  if (TX_DEBUG) (window.__txlog = window.__txlog || []).push({ n: ++txDbgN, at: Math.round(t0), asked: kind, kind: 'flip', pair: opts.pair ? opts.pair + ':' + opts.dir : '', level: 'flip', why: '', v: {} });
  // ---- reads: the old view (where its items show now, mid-move included), or what the
  // press's pointerdown measured of it, unchanged since (flipPrepare)
  // (?d22=1: the motion this press started in its own frame, toward the predicted view,
  // d22SpecStart: its scan and ghosts are this change's, its moves retargeted in finish)
  // (a day's slide begun at the press: only #main's leaving, taken over by the slide in)
  const S_pre = [];
  const spm = D22_ON ? D22.spec : null;
  const sp = spm && !spm.slide && !spm.dim && spm.kind === kind && spm.marks === marks && !slide ? spm : null;
  const spS = spm && ((spm.slide && slide) || spm.dim) ? spm : null;
  if (spm && !sp && !spS) d22SpecEnd();
  if (D22_ON) D22.spec = null;
  if (spS) S_pre.push(spS.mainA);
  const prep = slide || sp ? null : flipTakePrep(marks);
  const old = slide ? null : sp ? sp.old : prep ? prep.old : flipScan(null, marks);
  // (a day tab's slide: the items on the screen, where they are. An item both days show in
  // about the same place (a search's or a filter's matches from other days, under an empty
  // day) would be carried 24px and back by the slide (chaos p390 seed 12): then the new day
  // only fades in)
  const stay = slide ? flipSeen() : null;
  // (a Horizontal day's minimap, where its ticks and window are: flipMiniMorph)
  const mmOld = slide ? null : flipMini();
  // ---- an earlier one still moving ends here, its ghosts gone
  // (an earlier one's ghosts, still fading, are kept where and as they show (their animations
  // written down, commitStyles) and fade out over 120ms in this one's layer time, rather than
  // vanish at once)
  const prevL = flipCur && flipCur.handoff ? flipCur.handoff() : null;
  if (flipCur) flipCur.end();
  // (one owner of everything the change sets on the page, from here: ended (flipEnd) by
  // the change's own end, by another change, or by an exception anywhere in it, it undoes
  // all of it; and flipCur is set through the redraw too, so the page's idle work waits)
  const S = { live: [...S_pre], shown: [], off: [], L: null, done: false, judge: null, held: false, stat: null };
  flipLookCache = new Map();
  const cur = flipCur = { end(){ flipEnd(S, cur); }, handoff(){
    const r = S.L && S.L.root;
    if (!r || !r.isConnected) return null;
    for (const a of S.live){ const t = a.effect && a.effect.target; if (t && r.contains(t)){ try { a.commitStyles(); } catch (e) {} } }
    S.L = null;
    return r;
  } };
  if (prevL){
    const a = prevL.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 * k, easing: 'linear', fill: 'forwards' });
    S.live.push(a);
    S.off.push(() => prevL.remove());
  }
  try {
  const ta = performance.now();
  // (the ghosts' looks, cloned now: the change may reuse or change the old elements;
  // nearest the middle of the screen first, as many as the budget has)
  const cap = flipCap();
  const G = sp ? sp.G : prep || flipGhosts(old, cap);
  // (an idle-made layer put in transparent, as flip-idle, ?d22=1)
  if (G.L.root.style.opacity){ G.L.root.style.opacity = ''; G.L.root.classList.replace('flip-idle', 'flip-layer'); }
  if (D22_ON && D22.idleL === G.L.root) D22.idleL = null;
  if (sp){ for (const s of sp.anims.values()) S.live.push(s.a); S.live.push(sp.mainA); if (R) R.d.spec = sp.ms; }
  const L = S.L = G.L, ghosts = G.ghosts;
  let held = G.held;
  const tg = performance.now() - ta;
  if (!prep && ghosts.size >= 8) flipGhostMs = flipGhostMs * .7 + tg / ghosts.size * .3;
  if (R && prep) R.d.prep = 1;
  S.script = performance.now() - t0;   // (the engine's own work: the old scan and the ghosts)
  if (R){ R.d.old = performance.now() - t0; R.d.ghost = tg; }
  // ---- the change, drawn in place (the reader's place kept by fn). (Not with
  // overflow-anchor: none, as the prototype had it: the browser's scroll anchoring is part of
  // how the page keeps its place in a redraw; without it Sessions -> Talks in Horizontal
  // left the page at 2825px instead of 164, and a day tab's redraw at 1925, which
  // dayScroll then smooth-scrolled back under the motion: the cards' jitter)
  const tr = performance.now();
  if (R){ txpCur = R; txpAt('cb', R); }
  // (inVT: a scroll the redraw makes (back to the program's top, a day tab) is instant, as
  // in a view transition's redraw: a smooth one would carry the page, and every item in it,
  // on under the motion for half a second: the cards' jitter on a day tab, r47 stage 1)
  let out;
  inVT = true;
  // (where the redraw meant the page to be: where it was, or where its own scroll calls put
  // it. With the page's scroll anchoring off (a streams filter turns it off for its redraw,
  // filterNoAnchor), Chromium moved the page by itself as a Horizontal day was drawn again,
  // 164 -> 972px, where a view transition's redraw did not: put back)
  let meant = scrollY;
  const wsT = window.scrollTo, wsB = window.scrollBy;
  window.scrollTo = function(){ const r = wsT.apply(this, arguments); meant = scrollY; return r; };
  window.scrollBy = function(){ const r = wsB.apply(this, arguments); meant = scrollY; return r; };
  try { out = fn(); } finally { inVT = false; window.scrollTo = wsT; window.scrollBy = wsB; }
  if (root.style.overflowAnchor === 'none' && Math.abs(scrollY - meant) > 1) wsT.call(window, { top: meant, behavior: 'instant' });
  flipLookCache = new Map();   // (the new view's looks are its own)
  if (R) txpAt('fn1', R);
  void document.body.offsetHeight;
  if (R) txpAt('reflow', R);
  const redraw = performance.now() - tr;
  txNote(redraw, opts.to);
  // (the toolbar's change (Full program <-> My agenda): its bar and parts glide as ever, but
  // the page under it is not slid after its edge (tbShiftGo's `below`): the items' own moves
  // take the edge's change in (their new places are measured at rest), and a slide of #main
  // as well put two motions on every item, down then back up (chaos.js: 125 reversals a
  // press, My agenda -> Full program in the list))
  // (scroll anchoring off from here to the end (see finish): before the toolbar's change too,
  // whose translate of the page under it WebKit's anchoring follows (+32px, My agenda on
  // the phone))
  if (!(out && typeof out.then === 'function')) root.style.overflowAnchor = 'none';
  if (tb){
    const sh = tbShiftGo(tb);
    if (sh){ for (const el of sh.below) el.style.translate = ''; sh.below = []; }
    tbShiftStart(sh);
  }
  const finish = () => {
    if (S.done) return;   // (ended meanwhile: by another change, while the redraw finished)
    try {
    const tn = performance.now();
    // (no scroll anchoring from here to the end: the place is set (fn), and the page's own
    // layout work waits (flipBusy). WebKit picked its anchor among the ghosts (absolute in a
    // fixed layer) or moving items, their translate included, and scrolled the page as they
    // moved: 798 -> 1493px on List -> Calendar, with the engine off 798. Back on before the
    // blocks are let go at the end, so that is anchored as with the engine off. The layer is
    // out of anchor selection itself too)
    root.style.overflowAnchor = 'none';
    // ---- reads: the new view
    const now = slide ? null : flipScan(new Set(old.all.keys()), marks);
    const vw = innerWidth, vh = innerHeight;
    let y0 = scrollY;
    const holes = slide ? [] : flipUnion([...old.cov, ...now.cov].filter(c => !c.el.matches(LAY_MARK_HEAD) || c.el.closest(MX_HEADS)).map(c => c.r), vw, vh);
    // ---- writes: blocks drawn whole while their items move (a list's time blocks clip
    // what they hold, content-visibility), the ghosts on the page, the animations
    const live = S.live, shown = S.shown;
    let anchor = null;
    // (a list's time block drawn whole (content-visibility: visible: no paint containment to
    // clip what moves in it), at its real height, then held at it till the end. A list just
    // drawn has had no frame yet, so the browser still skips its blocks, even those on the
    // screen, at their estimated heights: held at those, they took their real heights once the
    // change let go of them, and the cards jumped 10-39px after the morph's last frame (the
    // owner: "a few pixels off and jumps from animation-end to the actual list"). Drawn whole
    // first, they take their real heights now, before the new view is measured; the place is
    // kept by hand (flipAnchorKeep), and at the end the browser keeps those heights
    // (contain-intrinsic-size: auto), so nothing moves)
    const show = el => { const b = el.closest('.block, .ag-row'); if (b && !b.style.contentVisibility && !b._flipH){ b._flipH = 1; shown.push(b); } };
    const showGo = () => {
      const bs = shown.filter(b => b._flipH === 1);
      for (const b of bs) b.style.contentVisibility = 'visible';
      const hs = bs.map(b => b.getBoundingClientRect().height);
      bs.forEach((b, i) => { b._flipH = 2; b.style.boxSizing = 'border-box'; b.style.height = hs[i] + 'px'; });
    };
    const MS = (kind === 'lay' || opts.pair === 'orient' ? FLIP_LAY_MS : FLIP_MS) * k, FADE = MS * .4, IN = MS * .5;
    const px = x => x.toFixed(1) + 'px', ins = (r, b) => `inset(0px ${px(Math.max(0, r))} ${px(Math.max(0, b))} 0px)`, NO = 'inset(0px 0px 0px 0px)';
    const plan = [], late = new Set();
    let pairs = 0, nest = 0, split = 0, fold = 0, rises = 0, fades = 0, wild = false, far = 0;
    if (!slide){
      // (a list's time blocks holding an item that may move are drawn whole first, and the
      // new view's items measured again: drawn whole, a block can take another height than
      // the browser gave it unseen, and every item below it moves (19.6px seen, List <-
      // Calendar): measured before, the items started their moves that far off)
      // (the place: fn has set it, with the browser's scroll anchoring on, as in a view
      // transition's redraw; the page's own later changes (a list's blocks measured in idle
      // time) are kept by it too, as with the engine off. The engine itself moves nothing:
      // the blocks it draws whole keep their heights (showGo), so no browser has anything
      // to anchor for it (with their heights let go, Firefox and WebKit anchored elsewhere
      // than Chromium). As a guard, the first item under the toolbar is held at its top by
      // an instant scroll after each of the engine's own layout changes, flipAnchorKeep)
      anchor = flipAnchorAt(now.all);
      const sh0 = shown.length;
      for (const n of now.top.values()) if (n.d === 0 || old.all.has(n.key)) show(n.el);
      // (the blocks taking their real heights: the browser keeps the place, with its scroll
      // anchoring, as it would in the frames after a redraw with the engine off (kept by hand,
      // the first item under the toolbar, it differed from that by 8px on a phone's week list);
      // anchoring off again after)
      const oa = root.style.overflowAnchor;
      root.style.overflowAnchor = '';
      showGo();
      void document.body.offsetHeight;
      root.style.overflowAnchor = oa;
      if (shown.length > sh0){
        for (const n of now.all.values()){ const r = n.el.getBoundingClientRect(); n.r = r; n.d = Math.max(0, -r.bottom, r.top - vh); }
      }
      // (pairs: an item in both views, seen at either end; most of them changing shape
      // wildly (a day's cards into a week's thin blocks): none moves, the old fade where
      // they were and the new rise, as Morph does; one far off (over a screen and a half
      // away) or of a wild shape on its own: the same)
      const cand = [];
      for (const [key, n] of now.top){
        const o = old.all.get(key);
        if (!o) continue;
        if (o.d > 0 && n.d > 0) continue;
        cand.push({ key, o, n, w: flipRatio(o.r, n.r) });
      }
      // (opts.reshape: a change meant to reshape its items (List <-> Calendar, Full program <->
      // My agenda, Horizontal <-> Vertical) is never wild, as in Morph)
      const its = cand.filter(c => c.o.kind === 'item');
      wild = !opts.reshape && its.length > 2 && its.filter(c => c.w > 2.5).length > its.length / 2;
      const pair = new Map(), drop = new Set();
      for (const c of cand){
        const dx = c.o.r.left - c.n.r.left, dy = c.o.r.top - c.n.r.top;
        if ((wild && c.o.kind === 'item') || (!opts.reshape && c.w > 4) || Math.abs(dy) > vh * 1.5 || Math.abs(dx) > vw * 1.5){ far++; drop.add(c.key); continue; }
        pair.set(c.key, { ...c, dx, dy });
      }
      // (the budget: the ghosts are made; what is left for the moves and the rises, nearest
      // the middle of the screen first)
      let left = Math.max(0, cap - ghosts.size);
      const mid = vh / 2, dist = r => Math.abs(r.top + r.height / 2 - mid);
      const moves = [...pair.values()].sort((a, b) => (!ghosts.has(a.key)) - (!ghosts.has(b.key)) || dist(a.n.r) - dist(b.n.r));
      // (one object changing form, the owner's ask (List <-> Calendar first): for the pairs
      // nearest the middle of the screen, a surface per pair carries the item's box (its
      // size and corners by a clip, its fill and stream edge cross-fading) along the move,
      // and each look's text rides on it at its own size, the old fading early and the new
      // late; the rest as before. Capped: Firefox and Safari run the clip on the main thread)
      const surfOk = kind === 'lay' || opts.pair === 'orient' || kind === 'dayin' || kind === 'dayout' || kind === 'filt';
      const surf = new Set(!surfOk ? [] : moves.filter(c => ghosts.has(c.key) && c.o.kind === 'item' && !(sp && sp.anims.has(c.key))).sort((a, b) => dist(a.n.r) - dist(b.n.r)).slice(0, FLIP_SURF()).map(c => c.key));
      for (const c of moves){
        if (left <= 0){ held = true; pair.delete(c.key); continue; }
        left--;
        // (?d22=1: one set off at the press goes on from where it is, as a surface where this
        // change has them, or cross-fades: d22Retime)
        if (sp && sp.anims.has(c.key)){
          const s = sp.anims.get(c.key), st = d22Retime(c, s, k);
          if (st.fade) plan.push(() => d22Fade(c, s, live, k));
          else if (surfOk && c.o.kind === 'item'){ plan.push(flipSurface(c, s.g, L, live, MS, st)); D22.stat.rt.surf = (D22.stat.rt.surf || 0) + 1; }
          else plan.push(() => d22Move(c, s, st, live, FADE));
          pairs++; continue;
        }
        const { n, dx, dy } = c, cw = n.r.width - c.o.r.width, ch = n.r.height - c.o.r.height;
        if (Math.abs(dx) < .5 && Math.abs(dy) < .5 && Math.abs(cw) < .5 && Math.abs(ch) < .5){ pair.delete(c.key); continue; }
        // (an item in a scroller (a Horizontal day's canvas) coming from outside the part of
        // it that shows: the scroller would clip it on its way; it shows at the end, its
        // ghost (in the layer, not clipped by the scroller) carrying its old look there)
        const box = n.c, out = box && ghosts.has(c.key) && (c.o.r.left < box.left - 1 || c.o.r.right > box.right + 1 || c.o.r.top < box.top - 1 || c.o.r.bottom > box.bottom + 1);
        // (a surface is in the layer, not in the scroller: nothing clips it on its way)
        // (built now, while the layer is not yet on the page: its reads of the new item's
        // looks force no style work on the page; animated with the rest, plan)
        if (surf.has(c.key)){ const go = flipSurface(c, ghosts.get(c.key).g, L, live, MS); plan.push(go); pairs++; continue; }
        if (out) late.add(c.key);
        surf.delete(c.key);
        plan.push(() => {
          // (a clip only when the size changes: Firefox and Safari run clip-path animations on
          // the main thread, translate on the compositor)
          // (and in a change of surfaces, one with no ghost (it came from off the screen): no
          // clip, which showed a sliver of its new look in its old shape (a word, a name), but
          // its new look moving in, fading in over the first half)
          const sz = (Math.abs(cw) >= 1 || Math.abs(ch) >= 1) && !(surfOk && !ghosts.has(c.key));
          live.push(n.el.animate(sz ? [{ translate: `${px(dx)} ${px(dy)}`, clipPath: ins(cw, ch) }, { translate: '0px 0px', clipPath: NO }] : [{ translate: `${px(dx)} ${px(dy)}` }, { translate: '0px 0px' }], { duration: MS, easing: FLIP_EASE }));
          if (surfOk && !ghosts.has(c.key)) live.push(n.el.animate([{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 1 }], { duration: MS, easing: 'linear' }));
          if (out) live.push(n.el.animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, { opacity: 1 }], { duration: MS, easing: 'linear' }));
        });
        pairs++;
      }
      // (an item inside one that moves (a talk in its session's card or bar) that both views
      // have: carried by its parent's move, it would start at its new place in the parent,
      // not its old one (a jump, then back: H -> V, 118px); its own move makes up the
      // difference, on the same timing, so its path runs straight from where it was)
      for (const [key, n] of now.all){
        if (now.top.has(key) || !n.p || !pair.has(n.p) || left <= 0) continue;
        const o = old.all.get(key), P = pair.get(n.p);
        if (!o || o.kind !== 'item') continue;
        const rx = (o.r.left - P.o.r.left) - (n.r.left - P.n.r.left), ry = (o.r.top - P.o.r.top) - (n.r.top - P.n.r.top);
        if (Math.abs(rx) < .5 && Math.abs(ry) < .5) continue;
        left--; nest++;
        plan.push(() => live.push(n.el.animate([{ translate: `${px(rx)} ${px(ry)}` }, { translate: '0px 0px' }], { duration: MS, easing: FLIP_EASE })));
      }
      // (stage 2: talks splitting out of their session's bar or card, and folding back into
      // it, one by one (Sessions <-> Talks). One the new view alone has, inside a session
      // both views have: it comes out of the session's old box, from the place in it that
      // matches its place in the new one, fading in, while the session's own move carries
      // it. One the old view alone had: its look, in the session's ghost, goes into the
      // matching place in the session's new box, fading out, and that ghost stays longer)
      const both = new Map(cand.filter(c => !drop.has(c.key)).map(c => [c.key, c]));
      const pTr = k => { const c = pair.get(k); return c ? [c.dx, c.dy] : [0, 0]; };
      const into = (r, from, to) => [to.left + (r.left - from.left) / (from.width || 1) * to.width, to.top + (r.top - from.top) / (from.height || 1) * to.height];
      const folding = new Map();
      for (const [key, n] of now.all){
        if (now.top.has(key) || old.all.has(key) || !n.p || !both.has(n.p) || n.kind !== 'item' || left <= 0) continue;
        const P = both.get(n.p), [sx, sy] = into(n.r, P.n.r, P.o.r), [px0, py0] = pTr(n.p);
        const tx = sx - n.r.left - px0, ty = sy - n.r.top - py0;
        left--; split++;
        plan.push(() => live.push(n.el.animate([{ translate: `${px(tx)} ${px(ty)}`, opacity: 0 }, { opacity: 1, offset: .6 }, { translate: '0px 0px', opacity: 1 }], { duration: MS, easing: FLIP_EASE })));
      }
      for (const [key, o] of old.all){
        if (old.top.has(key) || now.all.has(key) || !o.p || !both.has(o.p) || !ghosts.has(o.p) || o.kind !== 'item' || left <= 0) continue;
        const P = both.get(o.p), g = ghosts.get(o.p).g, id = key.startsWith('t-') ? key.slice(2) : null;
        const ge = id && [...g.querySelectorAll('[data-tid]')].find(e => mxSafe('t-' + e.dataset.tid) === key);
        if (!ge) continue;
        // (inside the session's ghost, which moves by -dx: its own move adds back what the
        // ghost's takes away)
        const [ex, ey] = into(o.r, P.o.r, P.n.r), [px0, py0] = pTr(o.p);
        const tx = ex - o.r.left + px0, ty = ey - o.r.top + py0;
        left--; fold++;
        folding.set(o.p, true);
        plan.push(() => live.push(ge.animate([{ translate: '0px 0px', opacity: 1 }, { translate: `${px(tx)} ${px(ty)}`, opacity: 0 }], { duration: MS * .8, easing: FLIP_EASE, fill: 'forwards' })));
      }
      let ri = 0;
      for (const [key, n] of now.top){
        if (pair.has(key) || n.d > 0 || n.kind !== 'item') continue;
        if (old.all.has(key) && !drop.has(key)) continue;   // (still, or held back: in place)
        if (left <= 0){ held = true; continue; }
        left--;
        const i = ri++, h = Math.min(32, n.r.height * .25 + 12);
        // (a filter's arriving card grows in where it lands; elsewhere one rises into place)
        if (kind === 'filt') plan.push(() => { n.el.style.transformOrigin = '50% 50%'; S.off.push(() => { n.el.style.transformOrigin = ''; }); live.push(n.el.animate([{ scale: '.9', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: MS * .7, delay: Math.min(i, 10) * 12 * k, easing: FLIP_EASE, fill: 'backwards' })); });
        else plan.push(() => { live.push(n.el.animate([{ translate: `0px ${px(h)}` }, { translate: '0px 0px' }], { duration: MS * .7, delay: Math.min(i, 10) * 16 * k, easing: FLIP_EASE, fill: 'backwards' })); });
        rises++;
      }
      for (const [key, { it, g }] of ghosts){
        if (surf.has(key)) continue;   // (its ghost rides its surface, flipSurface)
        const c = pair.get(key);
        // (one set off at the press: retargeted (d22Retarget); or, with no place now, it
        // leaves from where it got to)
        const sa = sp && sp.anims.get(key);
        if (sa && c) continue;
        if (sa){ try { sa.a.commitStyles(); } catch (e) {} sa.a.cancel(); }
        if (c){
          const n = c.n;
          const gw = it.r.width - n.r.width, gh = it.r.height - n.r.height, sz = Math.abs(gw) >= 1 || Math.abs(gh) >= 1;
          live.push(g.animate(sz ? [{ translate: '0px 0px', clipPath: NO }, { translate: `${px(-c.dx)} ${px(-c.dy)}`, clipPath: ins(gw, gh) }] : [{ translate: '0px 0px' }, { translate: `${px(-c.dx)} ${px(-c.dy)}` }], { duration: MS, easing: FLIP_EASE, fill: 'forwards' }));
          // (a session folding its talks in: its old look stays while they go into it)
          const hold = late.has(key) || folding.has(key);
          live.push(g.animate(hold ? [{ opacity: 1 }, { opacity: 1, offset: .6 }, { opacity: 0 }] : [{ opacity: 1 }, { opacity: 0 }], hold ? { duration: MS, easing: 'linear', fill: 'forwards' } : { duration: FADE, easing: 'linear', fill: 'forwards' }));
        } else {
          // (a card that leaves shrinks a little as it fades, where it stands)
          g.style.transformOrigin = '50% 50%';
          live.push(g.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.9' }], { duration: kind === 'filt' ? MS * .6 : FADE, easing: EASE, fill: 'forwards' }));
          fades++;
        }
      }
      // (the old covers (a calendar's heads, its minimap, lane names, time axis): held whole
      // while the new page comes in under them, then gone over the last 15% of that, the new
      // page nearly whole by then: a head that does not change shows no dip, and the
      // minimap stays still through Sessions <-> Talks)
      // (and a Horizontal day's minimap, in its head's ghost: its sessions' ticks moving to
      // their new places in the new day's span, those leaving fading, those arriving fading in,
      // the visible window with them; the head then held till they have arrived)
      const mm = mmOld && flipMiniMorph(mmOld, L, live, MS * .8);
      for (const g of L.cvs.querySelectorAll('[data-flip-cover]')) live.push(g.animate([{ opacity: 1 }, { opacity: 1, offset: .85 }, { opacity: 0 }], { duration: mm ? MS : IN, easing: 'linear', fill: 'forwards' }));
    }
    if (R){ R.d.new = performance.now() - tn; }
    const tw = performance.now();
    const clip = flipClip(holes, 0);
    if (clip) L.its.style.clipPath = clip;
    if ((ghosts.size || L.cvs.firstChild) && !L.root.isConnected) flipHost().append(L.root);
    if (R && sp) txpAt('retarget', R);
    for (const f of plan) f();
    // (the page under it all: the old one's ghosts over the new one coming in)
    const still = stay && flipStill(stay);
    live.push(slide ? main.animate(still ? [{ opacity: .25 }, { opacity: 1 }] : [{ opacity: .25, translate: `${kind === 'fwd' ? 24 : -24}px 0px` }, { opacity: 1, translate: '0px 0px' }], { duration: FLIP_SLIDE_MS * k, easing: EASE })
      : main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN, easing: EASE }));
    if (sp) sp.mainA.cancel();   // (the old view's fade, held at 0 till now)
    if (spS) spS.mainA.cancel();   // (and a day's leaving, by the slide in)
    // (the change's kind on the engine's own state, not on <html>: an attribute there
    // restyled the whole page in WebKit at the first animated frame (86ms, the owner's Mac);
    // no style reads it)
    flipKindNow = kind;
    const stat = S.stat = { kind, pairs, nest, split, fold, rises, fades, far, wild, held, cap, ghosts: ghosts.size, items: pairs + nest + split + fold + rises + ghosts.size, redraw: Math.round(redraw), old: R ? Math.round(R.d.old) : undefined };
    window.__flipStat = stat;
    // (the engine's own work, with the new scan and the plan; and the wait for its first
    // frame, past two refresh intervals: what the engine adds to the screen's stand-still
    // over Fade, judged by the step down at the end, flipJudgeTier)
    S.script += performance.now() - tn;
    { const te = performance.now(); requestAnimationFrame(() => { S.first = performance.now() - te; }); }
    if (R){ R.d.plan = performance.now() - tw; Object.assign(R, { pairs, adds: rises, fades, anims: live.length, flipN: stat.items, ghosts: ghosts.size }); txpAt('after1', R); }
    // ---- the reader's scroll meanwhile: the page's, followed (the items' ghosts move with
    // it, their holes, the stuck heads, staying); a scroller's inside the view, by the
    // reader (a wheel, touch, key or press seen since the change began): it ends here
    y0 = scrollY;   // (after the engine's own scroll, flipAnchorKeep)
    let user = false, raf = 0;
    const onUser = () => { user = true; };
    const follow = () => { raf = 0; const dy = scrollY - y0; L.its.style.translate = `0px ${px(-dy)}`; if (clip) L.its.style.clipPath = flipClip(holes, dy); };
    // (a resize ends it only when the width changes, or the height by over 25%: a phone's
    // address bar coming and going as the page scrolls is not one)
    const w0 = innerWidth, h0 = innerHeight;
    const onResize = () => { if (innerWidth !== w0 || Math.abs(innerHeight - h0) > h0 * .25) cur.end(); };
    const onScroll = e => {
      if (e.target === document || e.target === document.documentElement || e.target === document.scrollingElement){ if (!raf) raf = requestAnimationFrame(follow); }
      else if (user && main.contains(e.target)) cur.end();
    };
    const UEV = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    for (const t of UEV) addEventListener(t, onUser, { capture: true, passive: true });
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', onResize);
    S.off.push(() => { for (const t of UEV) removeEventListener(t, onUser, { capture: true }); removeEventListener('scroll', onScroll, { capture: true }); removeEventListener('resize', onResize); if (raf) cancelAnimationFrame(raf); });
    S.judge = flipWatch();
    S.held = held;
    // (ended when all have finished, or one was cancelled by something else (a redraw that
    // cancels #main's animations): never left on, which kept Firefox from settling; and
    // at the latest a while after they should have finished)
    // (not those cancelled meanwhile, d22Retarget's and the press-time fade: a cancelled
    // animation's next finish never comes)
    Promise.all(live.filter(a => a.playState !== 'idle').map(a => a.finished)).then(() => { S.ranOut = true; cur.end(); }, () => cur.end());
    setTimeout(() => cur.end(), MS * 2 + 1000);
    if (TX_DEBUG) console.log(`[flip] ${kind} redraw ${Math.round(redraw)}ms, ${pairs} move, ${rises} rise, ${ghosts.size} ghosts (${fades} fade), far ${far}${wild ? ' WILD' : ''}, cap ${cap}${held ? ' held' : ''}`);
    } catch (e){ cur.end(); throw e; }
  };
  if (out && typeof out.then === 'function') out.then(finish, finish); else finish();
  } catch (e){ cur.end(); throw e; }
}
// The end of a change, whatever ends it: its listeners off, its frames judged, its
// animations cancelled, its layer gone, scroll anchoring back on, then the blocks it held
// let go (as the page would: no hand-kept place here (Firefox: the page with the engine off
// takes the same shift, and a correction made the two differ)), data-flip cleared.
function flipEnd(S, cur){
  if (S.done) return;
  S.done = true;
  for (const f of S.off){ try { f(); } catch (e) {} }
  if (S.judge && S.stat){ S.stat.frames = S.judge(S.held, S.stat.items); flipJudgeTier(S); }
  for (const a of S.live) a.cancel();
  if (S.L) S.L.root.remove();
  const root = document.documentElement;
  root.style.overflowAnchor = '';
  for (const b of S.shown){ b._flipH = 0; b.style.contentVisibility = ''; b.style.height = ''; b.style.boxSizing = ''; }
  flipKindNow = '';
  if (flipCur === cur) flipCur = null;
}
// (the items on the screen now, by key and rect (flipScan's), for a slide: flipStill tells
// whether any of them shows near the same place after the change)
function flipSeen(){
  const m = new Map();
  for (const it of flipScan(null, false).top.values()) if (it.d === 0 && it.kind === 'item') m.set(it.key, it.r);
  return m;
}
const flipStill = m => { for (const [k, r] of flipSeen()){ const o = m.get(k); if (o && Math.abs(o.left - r.left) < 30 && Math.abs(o.top - r.top) < 30) return true; } return false; };
// The place, kept by hand: the first item under the toolbar (of a scan's items) and its
// top; flipAnchorKeep scrolls (at once) so it is there again.
function flipAnchorAt(items){
  const bar = stickyWrap.getBoundingClientRect().bottom, vh = innerHeight;
  let best = null, bt = 1e9;
  for (const it of items.values()){ const r = it.r; if (it.kind === 'item' && r.height > 2 && r.top >= bar - 1 && r.top < vh && r.top < bt){ best = it.el; bt = r.top; } }
  return best && { el: best, top: bt };
}
function flipAnchorKeep(a){
  if (!a || !a.el.isConnected) return;
  const d = a.el.getBoundingClientRect().top - a.top;
  if (Math.abs(d) > .5) window.scrollTo({ top: scrollY + d, behavior: 'instant' });
}
// The step down, for the engine (behind the flag; Morph's own judges its pictures' pause,
// vxPause): what the engine added to the screen's stand-still over Fade (its scans, ghosts
// and plan, and its first frame's wait past two refresh intervals), as Morph's pause is
// judged: over 180ms twice in three changes, or once over 300ms (not the visit's first),
// steps down to Fade. A change whose frames ran long while it moved (the frame judge, with
// 32 layers or more) counts as one over 180ms. Only a change that ran to its end is judged.
function flipJudgeTier(S){
  if (!S.ranOut || typeof vxPause !== 'function') return;
  const f = S.stat.frames, ref = f ? f.ref : 17, wait = Math.max(0, (S.first || 0) - 2 * ref);
  const ms = (S.script || 0) + wait;
  S.stat.cost = Math.round(ms);
  vxPause(f && f.bad && S.stat.items >= 32 ? Math.max(ms, Math.min(VX_PAUSE[0] + 1, VX_PAUSE[1])) : ms);
}
// (one moving now: the page's idle work that lays out a list's blocks (blockHeightsSoon,
// mxBlockIdxSoon) waits, as it does for a view transition: it made long frames and moved
// the page under the motion)
function flipBusy(){ return !!flipCur; }
let flipKindNow = '';
// Where the ghosts' layers (and ?d22=1's probe) go in: a box of no size made once, in
// <body> from the start, so putting a layer in changes nothing <body> itself holds (a
// rule like html:has(> body > dialog[open]) then has nothing to look at again: WebKit
// restyled the whole page for each layer put in <body>)
function flipHost(){
  let h = flipHost.el;
  if (!h || !h.isConnected){ h = flipHost.el = document.createElement('div'); h.className = 'flip-host'; h.style.cssText = 'display:contents'; h.setAttribute('aria-hidden', 'true'); document.body.append(h); }
  return h;
}
queueMicrotask(() => { if (flipOn()) flipHost(); });
// (anything else that changes the view ends one still moving)
function flipCut(){ if (flipCur) flipCur.end(); }
