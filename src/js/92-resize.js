// ---- The reader's place across a resize ----
// A change of width (a foldable phone opened or closed, turning a phone or tablet, Split
// View, Slide Over, a Stage Manager window) reflows the whole program: cards wrap
// differently, a calendar is drawn again, the toolbar folds or unfolds. The scroll stays
// in pixels, so the page landed somewhere else, a session or a day away. Chromium keeps
// it still by itself (CSS scroll anchoring); Safari does not. So what was at the top of
// what you read (a card, a row of My agenda, a calendar's bar, a day, a person in
// Participants) is kept, with how far it was below the toolbar's edge, and put back there
// once the page has its new width: in the frame after each burst of resize events, and
// once more when the calendars' own redraws (120ms after the last one) have been done.
// Kept as the page settles (a scroll's end, a press's change of view), not at the resize:
// by the time the resize event comes, any read of the page lays it out at the new width.
// (Only the width: a height alone moves nothing above the reader, and Safari changes the
// height as its own bars come and go during a scroll, or as the keyboard opens, where the
// page must not be moved.)
// (the width is the layout's, clientWidth: Safari's innerWidth also changes with a pinch
// zoom, which reflows nothing)
const rzW = () => document.documentElement.clientWidth;
const RZ = { a: null, w: -1, y: 0, ly: 0, own: NaN, tm: 0, raf: 0, busy: 0, end: 0, cap: 0 };
// what can hold the place: items first, then what holds them (a list's time block, a day)
const RZ_ITEM = '#agenda .card[data-sid], #builderList .ag-row, #peopleList .pp-person[id], #agenda :is(.hz-bar, .vt-card, .week-blk):is([data-sid], [data-tid], [data-week-sid])';
const RZ_BOX = '#agenda .block[data-start], #agenda :is(.hz-day, .vt-day)[data-date], #peopleList .pp-aff[id]';
// a selector that finds the same item in a page drawn again
function rzSel(el){
  if (el.id) return '#' + CSS.escape(el.id);
  const root = el.closest('#agenda, #builderList, #peopleList');
  const at = ['data-sid', 'data-tid', 'data-week-sid', 'data-date', 'data-start'].filter(a => el.hasAttribute(a))
    .map(a => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join('');
  return root && at ? `#${root.id} .${CSS.escape(el.classList[0])}${at}` : null;
}
// The toolbar's edge as it will be: mid-fold, where the fold goes (its box holds the old
// height meanwhile)
const rzEdge = () => { const r = stickyWrap.getBoundingClientRect(); return TB.anim ? r.top + TB.anim.px : r.bottom; };
function rzCapture(){
  const was = RZ.a && RZ.a.el.isConnected ? RZ.a.el : null;
  RZ.w = rzW(); RZ.y = RZ.ly = window.scrollY; RZ.a = null;
  if (RZ.busy || document.hidden || window.scrollY <= programTop() + 8) return;
  const bar = rzEdge(), line = bar + 24;
  if (line >= innerHeight) return;
  let el = null;
  // (the one kept, while it is still at the top of what you read: a wide list sets a time's
  // sessions side by side, so what is under the middle of the screen there is another of
  // them, and a narrow-wide-narrow round trip came back a session or two away. Across
  // only: a calendar's stream may have scrolled out of sight sideways, its time still the
  // place)
  const r = was && was.getBoundingClientRect();
  if (r && r.height && r.top <= line && r.bottom > line) el = was;
  else {
    for (const x of [.5, .25, .75]){
      const all = document.elementsFromPoint(innerWidth * x, line);
      el = all.find(e => e.matches(RZ_ITEM)) || all.find(e => e.matches(RZ_BOX)) || null;
      if (el) break;
    }
  }
  const sel = el && rzSel(el);
  if (!sel) return;
  // where it is: one that starts above the line (a long session, a day) by how much of it
  // is above, as its height changes with the width (its top's offset alone put a long
  // card's line elsewhere, or the whole card under the bar); one below, by its offset
  const q = el.getBoundingClientRect(), d = q.top - bar;
  RZ.a = { el, sel, d, f: q.top < line && q.height ? (line - q.top) / q.height : -1 };
}
function rzRestore(){
  const a = RZ.a;
  if (!a) return;
  let el = a.el.isConnected ? a.el : document.querySelector(a.sel);
  if (!el){ const m = /data-sid="([^"]+)"/.exec(a.sel); if (m && a.sel.startsWith('#agenda .card')){ listFill(m[1]); el = document.querySelector(a.sel); } }
  if (!el || !el.getClientRects().length) return;
  a.el = el;
  const q = el.getBoundingClientRect(), bar = rzEdge();
  const d = q.top - (a.f >= 0 ? bar + 24 - a.f * q.height : bar + a.d);
  if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
}
// Kept as the page comes to rest: a scroll's end, and a little after a press or a new
// address (the view it changes to is drawn by then). Not from a scroll the page made in
// putting the place back (RZ.own: where that left it), and not while it is held below.
const rzSoon = ms => { if (RZ.busy) return; clearTimeout(RZ.tm); RZ.tm = setTimeout(rzCapture, ms); };
window.addEventListener('scroll', () => {
  if (RZ.busy || window.scrollY === RZ.own) return;
  RZ.own = NaN; RZ.ly = window.scrollY; rzSoon(120);
}, { passive: true });
for (const t of ['click', 'keyup', 'hashchange', 'popstate']) window.addEventListener(t, () => rzSoon(400), { passive: true });
const rzPut = () => { rzRestore(); RZ.own = window.scrollY; };
// After the resize the page goes on settling by itself for a while: a list's blocks away
// from the screen keep the height they had at the old width until drawn, the idle pass
// measures them again (blockHeightsSoon), a calendar is drawn again 120ms on; each moves
// what is above the reader. So once the resizes stop (RZ.busy 1) the place is held (2),
// not put back once: whenever the program's box changes size it is put back in the next
// frame, until the reader scrolls, touches, clicks or presses a key, or nothing has moved
// for a second (four at most). And the place is not kept again from the page as it
// settles: it stays the one the reader had. (Put back once and kept again from the
// scroll that made, 120ms on, a block that had grown meanwhile went into the place: on a
// slow CI runner a narrow-wide-narrow round trip came back 35px off, and stayed off.)
let rzRO = null;
function rzHold(){
  RZ.busy = 2;
  rzPut();
  if (!rzRO && window.ResizeObserver){
    rzRO = new ResizeObserver(() => {
      if (!RZ.raf) RZ.raf = requestAnimationFrame(() => { RZ.raf = 0; rzPut(); });
      clearTimeout(RZ.end); RZ.end = setTimeout(rzRelease, 1000);
    });
    rzRO.observe(document.getElementById('main'));
  }
  clearTimeout(RZ.end); RZ.end = setTimeout(rzRelease, 1000);
  clearTimeout(RZ.cap); RZ.cap = setTimeout(rzRelease, 4000);
}
// (keep: a resize again while it is held, which holds it afresh after)
function rzRelease(keep){
  clearTimeout(RZ.end); clearTimeout(RZ.cap);
  if (rzRO){ rzRO.disconnect(); rzRO = null; }
  if (keep || !RZ.busy) return;
  cancelAnimationFrame(RZ.raf); RZ.raf = 0;
  RZ.busy = 0; RZ.w = rzW(); RZ.y = RZ.ly = window.scrollY;
}
for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(t, () => { if (RZ.busy === 2) rzRelease(); }, { capture: true, passive: true });
function rzResized(){
  // (nothing kept: the page at its top, or not scrolled yet)
  if (!RZ.busy && (!RZ.a || rzW() === RZ.w)) return;
  if (!RZ.busy){
    // (a scroll since the place was kept, and not kept yet: the place moved up by as much)
    clearTimeout(RZ.tm);
    if (RZ.a && RZ.ly !== RZ.y){ RZ.a.d -= RZ.ly - RZ.y; RZ.a.f = -1; }
  }
  if (RZ.busy === 2) rzRelease(true);
  RZ.busy = 1;
  if (!RZ.raf) RZ.raf = requestAnimationFrame(() => { RZ.raf = 0; rzPut(); });
  clearTimeout(RZ.end);
  RZ.end = setTimeout(() => requestAnimationFrame(rzHold), 200);
}
window.addEventListener('resize', rzResized);
window.visualViewport?.addEventListener('resize', rzResized);

