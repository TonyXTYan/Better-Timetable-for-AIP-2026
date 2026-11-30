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
const FLIP_Q = (() => { const m = /[?&]engine=(flip|vt)(&|$)/.exec(location.search); return m ? m[1] === 'flip' : null; })();
const flipOn = () => FLIP_Q !== null ? FLIP_Q : typeof display !== 'undefined' && display.engine === 'flip';
// (html.flip-on, once the script has run (display is read further on): the day tabs keep
// their highlight over a pressed tab, styles.css; see docs/perf/flip-prototype.md)
queueMicrotask(() => { if (flipOn()) document.documentElement.classList.add('flip-on'); });
// (the changes it takes, under Morph only; reduced motion is Instant)
function flipFor(kind, o){
  if (!flipOn() || vxTier() !== 'morph' || !document.documentElement.animate) return false;
  if (kind === 'lay' || o.pair === 'scope') return true;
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
  while (lo < hi){ const mid = (lo + hi) >> 1, r = rect(mid); if (r && r.bottom < -M) lo = mid + 1; else hi = mid; }
  const blocks = [], marks = [], dayOf = i => DATA.days[+i] && DATA.days[+i].date, sk = mxSafe;
  for (let i = lo; i < n; i++){
    const b = bs[i], r = b.getBoundingClientRect();
    if (r.height && r.top > vh + M) break;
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
  const all = new Map(), top = new Map();
  for (const [k, it] of m) if (it.kind === 'item' || it.kind === 'mark') all.set(k, it);
  for (const [k, it] of all){
    const p = it.p && all.get(it.p);
    if (p && p !== it && p.el.contains(it.el)) continue;
    top.set(k, it);
  }
  return { all, top };
}
// A ghost: the old item's clone, fixed at its old rect, in a copy of its ancestors (each
// display: contents, so the page's rules for it match as they did, and none lays it out)
function flipGhost(it, chain){
  const g = it.el.cloneNode(true);
  for (const x of [g, ...g.querySelectorAll('[id]')]) x.removeAttribute('id');
  g.removeAttribute('style');
  const r = it.r, s = g.style;
  s.cssText = it.el.style.cssText;
  Object.assign(s, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', boxSizing: 'border-box', zIndex: '49', pointerEvents: 'none', transform: 'none', translate: 'none', scale: 'none', contentVisibility: 'visible', viewTransitionName: 'none' });
  let host = null;
  const anc = [];
  for (let a = it.el.parentElement; a && a !== document.body; a = a.parentElement) anc.push(a);
  for (let i = anc.length - 1; i >= 0; i--){
    const a = anc[i];
    let c = chain.get(a);
    if (!c){
      c = a.cloneNode(false);
      c.style.setProperty('display', 'contents', 'important');
      chain.set(a, c);
      (host || chain.root).append(c);
    }
    host = c;
  }
  (host || chain.root).append(g);
  return g;
}
function flipStart(kind, fn, opts, R, tb){
  const k = motionK(), main = document.getElementById('main'), root = document.documentElement;
  const t0 = performance.now(), slide = kind === 'fwd' || kind === 'back';
  const marks = kind === 'lay' ? true : opts.marks ? 'dated' : false;
  // ---- reads: the old view (where its items show now, mid-move included)
  const old = slide ? null : flipScan(null, marks);
  // ---- an earlier one still moving ends here, its ghosts gone
  if (flipCur) flipCur.end();
  const ta = performance.now();
  // (the ghosts' looks, cloned now: the change may reuse or change the old elements)
  const chain = new Map();
  chain.root = document.createElement('div');
  chain.root.className = 'flip-layer ' + document.body.className;
  chain.root.setAttribute('aria-hidden', 'true');
  chain.root.inert = true;
  chain.root.style.setProperty('display', 'contents', 'important');
  const ghosts = new Map();
  if (old){
    const vis = [...old.top.values()].filter(it => it.d === 0).sort((a, b) => a.r.top - b.r.top).slice(0, FLIP_GHOSTS());
    for (const it of vis) ghosts.set(it.key, { it, g: flipGhost(it, chain) });
  }
  if (R){ R.d.old = performance.now() - t0; R.d.ghost = performance.now() - ta; }
  // ---- the change, drawn in place (the reader's place kept by fn)
  root.style.overflowAnchor = 'none';
  const tr = performance.now();
  if (R){ txpCur = R; txpAt('cb', R); }
  // (inVT: a scroll the redraw makes (back to the program's top, a day tab) is instant, as
  // in a view transition's redraw: a smooth one would carry the page, and every item in it,
  // on under the motion for half a second: the cards' jitter on a day tab, r47 stage 1)
  let out;
  inVT = true;
  try { out = fn(); } finally { inVT = false; }
  if (R) txpAt('fn1', R);
  void document.body.offsetHeight;
  if (R) txpAt('reflow', R);
  const redraw = performance.now() - tr;
  txNote(redraw, opts.to);
  if (tb) tbShiftStart(tbShiftGo(tb));
  const finish = () => {
    const tn = performance.now();
    // ---- reads: the new view
    const now = slide ? null : flipScan(new Set(old.all.keys()), marks);
    const vh = innerHeight, o0 = 1;
    // ---- writes: blocks drawn whole while their items move (a list's time blocks clip
    // what they hold, content-visibility), the ghosts on the page, the animations
    const live = [], shown = [], moved = [];
    const show = el => { const b = el.closest('.block, .ag-row'); if (b && !b.style.contentVisibility){ b.style.contentVisibility = 'visible'; shown.push(b); } };
    const MS = (kind === 'lay' ? FLIP_LAY_MS : FLIP_MS) * k, FADE = MS * .4;
    const px = x => x.toFixed(1) + 'px', ins = (r, b) => `inset(0px ${px(Math.max(0, r))} ${px(Math.max(0, b))} 0px)`, NO = 'inset(0px 0px 0px 0px)';
    const plan = [];
    let pairs = 0, rises = 0, fades = 0;
    if (!slide){
      let ri = 0;
      for (const [key, n] of now.top){
        const o = old.all.get(key);
        if (o){
          const dx = o.r.left - n.r.left, dy = o.r.top - n.r.top, cw = n.r.width - o.r.width, ch = n.r.height - o.r.height;
          // (off the screen at both ends: nothing to see)
          if ((o.d > 0 && n.d > 0) || (Math.abs(dx) < .5 && Math.abs(dy) < .5 && Math.abs(cw) < .5 && Math.abs(ch) < .5)) continue;
          plan.push(() => { show(n.el); moved.push(n.el); live.push(n.el.animate([{ translate: `${px(dx)} ${px(dy)}`, clipPath: ins(cw, ch) }, { translate: '0px 0px', clipPath: NO }], { duration: MS, easing: FLIP_EASE })); });
          pairs++;
        } else if (n.d === 0 && n.kind === 'item'){
          const i = ri++, h = Math.min(32, n.r.height * .25 + 12);
          plan.push(() => { show(n.el); moved.push(n.el); live.push(n.el.animate([{ translate: `0px ${px(h)}` }, { translate: '0px 0px' }], { duration: MS * .7, delay: Math.min(i, 10) * 16 * k, easing: EASE, fill: 'backwards' })); });
          rises++;
        }
      }
      for (const [key, { it, g }] of ghosts){
        const n = now.all.get(key);
        if (n && !(n.d > 0 && it.d > 0)){
          const dx = n.r.left - it.r.left, dy = n.r.top - it.r.top;
          live.push(g.animate([{ translate: '0px 0px', clipPath: NO }, { translate: `${px(dx)} ${px(dy)}`, clipPath: ins(it.r.width - n.r.width, it.r.height - n.r.height) }], { duration: MS, easing: FLIP_EASE, fill: 'forwards' }));
          live.push(g.animate([{ opacity: o0 }, { opacity: 0 }], { duration: FADE, easing: 'linear', fill: 'forwards' }));
        } else {
          live.push(g.animate([{ opacity: o0 }, { opacity: 0 }], { duration: FADE, easing: EASE, fill: 'forwards' }));
          fades++;
        }
      }
    }
    if (R){ R.d.new = performance.now() - tn; }
    const tw = performance.now();
    if (ghosts.size) document.body.append(chain.root);
    for (const f of plan) f();
    // (the page under it all: the old one's ghosts over the new one coming in)
    live.push(slide ? main.animate([{ opacity: Math.min(.25, o0), translate: `${kind === 'fwd' ? 24 : -24}px 0px` }, { opacity: 1, translate: '0px 0px' }], { duration: FLIP_SLIDE_MS * k, easing: EASE })
      : main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS * .5, easing: EASE }));
    root.dataset.flip = kind;
    const stat = { kind, pairs, rises, fades, ghosts: ghosts.size, items: pairs + rises + ghosts.size, redraw: Math.round(redraw), old: R ? Math.round(R.d.old) : undefined };
    window.__flipStat = stat;
    if (R){ R.d.plan = performance.now() - tw; Object.assign(R, { pairs, adds: rises, fades, anims: live.length, flipN: stat.items, ghosts: ghosts.size }); txpAt('after1', R); }
    let done = false;
    const cur = flipCur = {
      end(){
        if (done) return;
        done = true;
        for (const a of live) a.cancel();
        chain.root.remove();
        for (const b of shown) b.style.contentVisibility = '';
        root.style.overflowAnchor = '';
        delete root.dataset.flip;
        if (flipCur === cur) flipCur = null;
      },
    };
    Promise.all(live.map(a => a.finished)).then(() => cur.end(), () => {});
    if (TX_DEBUG) console.log(`[flip] ${kind} redraw ${Math.round(redraw)}ms, ${pairs} move, ${rises} rise, ${ghosts.size} ghosts (${fades} fade)`);
  };
  if (out && typeof out.then === 'function') out.then(finish, finish); else finish();
}
// (anything else that changes the view ends one still moving)
function flipCut(){ if (flipCur) flipCur.end(); }

