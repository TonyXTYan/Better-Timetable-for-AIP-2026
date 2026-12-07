// The footer's Easter egg ("Hey, what does this button do?", 87-swarm.js), swarm mode: in List,
// Calendar (day), All week (Calendar) and the Horizontal calendar, at desktop and phone width:
//   - a press in the footer, or anywhere down the page, first goes to the very top (y 0), then
//     the swarm rebuilds the page on screen from the header down (a cursor layer, aria-hidden
//     and inert, with a hint to stop it) in 3-6.5s, card by card (never more cards at once
//     than it allows, 3 at most), and stays: the cursors idle, the polite live
//     note says the mode is on and how to stop it; a block with text is typed by a cursor that
//     is an I-beam while it types (never while nothing is typed), an arrow otherwise
//   - scrolling (a wheel) goes on as usual and does not stop it; blocks that come into view are
//     built, the blocks inside them too, typed (none left hidden in view within 6s of the
//     scroll's end: typing at a person's pace, a card and its talks by cursors); in Horizontal a
//     day scrolled sideways too
//   - a key stops it and is swallowed (the page never sees it); a click (a tap on a phone) on a
//     card stops it and is swallowed (no details open); the layer goes within 400ms, focus is on
//     #main, the live note says it is off; the DOM is as it was when the swarm started (after
//     the reader's own scroll is undone), nothing left held, observed or listened to
//   - a press from inside the program goes to the top too
//   - reduced motion: an instant move, a short fade, no cursors, no swarm mode
//   - five quick on-and-off toggles, and a window resized while it is on: nothing left behind
//   - no page or console errors
// With "shots", also contact sheets of swarm mode (the first build, idle, building while the
// list scrolls, and stopping; 1280 and 390 wide, PNG at deviceScaleFactor 1) in tests/out/swarm/.
// usage: node tests/swarm.js [repoDir] [shots | shots-only]
// (SWARM_ONLY="list 1280,horizontal 390" runs just those views, and none of the rest)
const { chromium } = require('./lib/pw');
const P = require('./lib/paths');
const args = process.argv.slice(2), SHOTS = args.some(a => a.startsWith('shots')), ONLY = args.includes('shots-only');
const repo = P.repo(args.find(a => !a.startsWith('shots'))), OUT = P.outDir('swarm');
const URL = `${P.pageUrl(repo)}?now=2026-12-08T11:40`;

let fail = 0;
const check = (ok, name, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) fail++; };

const CAL = '#scheduleLayout [data-layout=calendar]';
const VIEWS = {
  list: async p => {},
  'calendar (day)': async p => { await p.click(CAL); },
  'all week (calendar)': async p => { await p.click(CAL); await p.waitForTimeout(500); await p.click('#daytabs .daytab[data-day="all"]'); },
  horizontal: async p => { await p.click(CAL); await p.waitForTimeout(500); await p.click('#programOrient [data-orient=h]'); },
};

// The page's markup and open dialogs; the scroll is checked apart. Left out: the live note, and
// what the page does on hover (the calendars' tooltips, the Horizontal calendar's pop over the
// bar under the pointer, made as the test's wheel scrolls bars under it, and the title a cut
// bar gets).
// Also: counters of the keys and clicks the page itself sees (a listener on the document).
const SNAP = () => {
  window.__snap = () => {
    const b = document.body.cloneNode(true);
    const live = b.querySelector('#swarmLive'); if (live) live.textContent = '';
    b.querySelectorAll('#weekTip, #hzTip, .hz-pop').forEach(n => n.remove());
    b.querySelectorAll('.hz-bar[title]').forEach(n => n.removeAttribute('title'));
    return { html: b.innerHTML, dialogs: document.querySelectorAll('dialog[open]').length };
  };
  window.__seen = { keys: 0, clicks: 0 };
  document.addEventListener('keydown', () => window.__seen.keys++, true);
  document.addEventListener('click', () => window.__seen.clicks++, true);
};
const snap = p => p.evaluate(() => window.__snap());
// The same once the page holds still (two snapshots 400ms apart alike): a toolbar fold after a
// scroll restyles the bar and what sticks under it for a moment.
async function steady(p) {
  let a = await snap(p);
  for (let i = 0; i < 12; i++) { await p.waitForTimeout(400); const b = await snap(p); if (same(a, b)) return b; a = b; }
  return a;
}
// What the toolbar does when the page is scrolled down and back, the page's own (it does the
// same with no swarm): its fold leaves an emptied style attribute, and the bar's edge (or a
// top) on what sticks under it until the next press; its slim bar's search button gets its
// label the first time it folds.
const bare = s => ({ ...s, html: s.html.replace(/ style="(?:(?:--toolbar-h|top): [\d.]+px;\s*)*"/g, '').replace(/(id="searchMini" title="[^"]*") aria-label="[^"]*"/g, '$1') });
// A press by keyboard, so the test's mouse hovers nothing on the way.
const press = async p => { await p.focus('#swarmEggBtn'); await p.keyboard.press('Enter'); };
const same = (a, b) => a.html === b.html && a.dialogs === b.dialogs;
const diff = (a, b) => {
  if (a.dialogs !== b.dialogs) return `dialogs ${a.dialogs} -> ${b.dialogs}`;
  let i = 0; while (i < a.html.length && a.html[i] === b.html[i]) i++;
  return `html differs at ${i}: …${a.html.slice(Math.max(0, i - 80), i + 60)}… vs …${b.html.slice(Math.max(0, i - 80), i + 60)}…`;
};

// Put the button near the bottom of the screen, as a reader reaching the footer would.
// (The page lays out more of the list as it comes into view, so it goes again until it holds.)
async function toButton(p) {
  let last = '', same = 0;
  for (let i = 0; i < 40 && same < 4; i++) {
    const at = await p.evaluate(() => {
      const r = document.getElementById('swarmEggBtn').getBoundingClientRect();
      if (Math.abs(r.bottom + 40 - innerHeight) > 2) scrollTo({ left: 0, top: scrollY + r.bottom - innerHeight + 40, behavior: 'instant' });
      return scrollY + '/' + document.documentElement.scrollHeight + '/' + document.body.getElementsByTagName('*').length;
    });
    same = at === last ? same + 1 : 0;
    last = at;
    await p.waitForTimeout(400);
  }
}

// Watches for the layer: how many cursors it held at most, when it came, when the first build
// ended (the phase goes from first to on) and when the layer went; the scroll it played at.
const watch = p => p.evaluate(() => {
  const w = window.__sw = { max: 0, t0: 0, tOn: 0, t1: 0, layer: false, inert: null, hidden: null, hint: '', fade: false, y: null, ib: 0, ibIdle: 0 };
  const at = () => { w.y = scrollY; };
  // the page at the moment the swarm starts (after its move to the top)
  document.addEventListener('swarm-egg-start', () => (w.before = window.__snap()), { once: true });
  const poll = () => {
    if (window.__sw !== w) return;
    if (!w.tOn && swarmEgg.debug().phase === 'on') w.tOn = performance.now();
    // I-beams at once, at most; and frames with one while nothing is being typed
    const ib = document.querySelectorAll('.swarm-egg .swarm-ibeam').length;
    w.ib = Math.max(w.ib, ib);
    if (ib && !window.CSS.highlights?.has('swarm-untyped')) w.ibIdle++;
    if (!w.t1) requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
  new MutationObserver((_, mo) => {
    if (window.__sw !== w) return mo.disconnect();
    const L = document.querySelector('.swarm-egg');
    if (document.querySelector('.swarm-egg-fade') && !w.fade) { w.fade = true; at(); }
    if (L) {
      if (!w.layer) {
        w.layer = true; w.t0 = performance.now(); w.inert = L.inert; w.hidden = L.getAttribute('aria-hidden'); at();
        w.hint = L.querySelector('.swarm-egg-hint')?.textContent || '';
      }
      w.max = Math.max(w.max, L.querySelectorAll(':scope > div > svg').length);
    } else if (w.layer && !w.t1) { w.t1 = performance.now(); mo.disconnect(); }
  }).observe(document.body, { childList: true, subtree: true });
});
const started = async p => { for (let i = 0; i < 60; i++) { if (await p.evaluate(() => window.__sw.layer || window.__sw.fade)) return true; await p.waitForTimeout(50); } return false; };
const gone = async p => { for (let i = 0; i < 160; i++) { if (!(await p.$('.swarm-egg, .swarm-egg-fade'))) return true; await p.waitForTimeout(50); } return false; };
const settled = async p => { for (let i = 0; i < 160; i++) { if (await p.evaluate(() => swarmEgg.debug().phase === 'on')) return true; await p.waitForTimeout(50); } return false; };
const state = p => p.evaluate(() => ({ y: scrollY, focus: document.activeElement?.id, live: document.getElementById('swarmLive').textContent }));
// Blocks the swarm still hides (opacity 0 and inert) that are in view, not counting those
// inside one such: the same as the reader sees as missing.
// (in view as the reader sees it: clipped by the screen and by each scroller around it, the
// way the swarm's own visibleRect is; All week on a phone has blocks past its sideways
// scroller's edge, on screen by their box but not shown, rightly left hidden until it scrolls)
const hiddenInView = p => p.evaluate(() => [...document.querySelectorAll('[style*="opacity: 0"]')].filter(n => {
  if (!n.inert || n.parentElement.closest('[style*="opacity: 0"]')) return false;
  const r = n.getBoundingClientRect();
  let l = Math.max(0, r.left), t = Math.max(0, r.top), rt = Math.min(innerWidth, r.right), b = Math.min(innerHeight, r.bottom);
  for (let e = n.parentElement; e && e !== document.body && l < rt && t < b; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.position === 'fixed') break;
    const q = e.getBoundingClientRect();
    if (cs.overflowX !== 'visible') { l = Math.max(l, q.left); rt = Math.min(rt, q.right); }
    if (cs.overflowY !== 'visible') { t = Math.max(t, q.top); b = Math.min(b, q.bottom); }
  }
  return rt - l > 8 && b - t > 8;
}).length);
// Everything the swarm holds or listens to, its layers and its typing highlight: all gone once it has.
const leftover = p => p.evaluate(() => { const d = swarmEgg.debug(); return { observers: d.observers, listeners: d.listeners, held: d.held, layers: d.layers, fades: document.querySelectorAll('.swarm-egg-fade').length, styled: document.querySelectorAll('[style*="clip-path"]').length, hl: !!window.CSS.highlights?.has('swarm-untyped') }; });
const clean = o => !o.observers && !o.listeners && !o.held && !o.layers && !o.fades && !o.hl;

async function runView(b, name, w, h, touch) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(900);
  await VIEWS[name](p); await p.waitForTimeout(900);
  await toButton(p);
  const tag = `${name} ${w}`;
  const styled0 = (await leftover(p)).styled;

  // 1. from the footer: up to the top, the first build, then it stays
  let before = await snap(p); await watch(p);
  await press(p);
  const st = await started(p);
  await p.waitForTimeout(300);
  const mid = await p.evaluate(() => ({ held: swarmEgg.debug().held, live: document.getElementById('swarmLive').textContent }));
  const on = await settled(p);
  await p.waitForTimeout(1500);
  let sw = await p.evaluate(() => window.__sw);
  const secs = (sw.tOn - sw.t0) / 1000;
  const stays = await p.evaluate(() => ({ layer: !!document.querySelector('.swarm-egg'), cursors: document.querySelectorAll('.swarm-egg > div > svg').length, running: swarmEgg.running }));
  check(st && sw.layer && sw.max >= 3, `${tag}: a swarm plays`, `${sw.max} cursors, ${mid.held} blocks hidden at 0.3s`);
  check(sw.y === 0, `${tag}: it plays from the top of the page`, `at y ${sw.y}`);
  check(sw.inert === true && sw.hidden === 'true' && /key/.test(sw.hint), `${tag}: the layer is inert and aria-hidden, with a hint`, sw.hint);
  check(/swarm mode is on/.test(mid.live) && /to stop/.test(mid.live), `${tag}: a polite live note says the mode is on, and how to stop`, mid.live.slice(0, 60));
  check(on && secs >= 2.5 && secs <= 6.5, `${tag}: the first build takes 3-6.5s`, `${secs.toFixed(2)}s`);
  const types = await p.evaluate(() => typeof Highlight === 'function' && !!CSS.highlights);
  check(!types || (sw.ib >= 1 && !sw.ibIdle), `${tag}: text is typed by I-beam cursors, and only while it types`, `${sw.ib} I-beams at once at most, ${sw.ibIdle} frames with one and nothing typed`);
  check(stays.layer && stays.running && stays.cursors >= 3 && !(await hiddenInView(p)), `${tag}: then it stays, nothing hidden in view`, `${stays.cursors} cursors 1.5s after`);
  const place = sw.y;
  before = sw.before || before;

  // 2. a click (a tap) on a card stops it and does nothing else (no details open): the layer
  // goes, the DOM is as it was when the swarm started, nothing is left held or listened to
  await p.evaluate(() => (window.__seen.clicks = 0));
  const tgt = await p.evaluate(() => {
    const n = [...document.querySelectorAll('.talks > li, .card, .hz-bar, .vt-card, .week-blk')].find(n => { const r = n.getBoundingClientRect(); return r.top > 80 && r.bottom < innerHeight - 40 && r.width > 40 && r.height > 20; });
    if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 };
  }) || { x: w / 2, y: h / 2 };
  if (touch) await p.touchscreen.tap(tgt.x, tgt.y); else await p.mouse.click(tgt.x, tgt.y);
  const g2 = await gone(p); await p.waitForTimeout(1100); // (the last click eater goes after 1s)
  let after = await steady(p), s = await state(p), lo = await leftover(p);
  const clicks = await p.evaluate(() => window.__seen.clicks);
  check(g2 && clicks === 0 && same(before, after), `${tag}: a ${touch ? 'tap' : 'click'} stops it, swallowed, DOM as before`, same(before, after) ? `the page saw ${clicks} clicks` : diff(before, after));
  check(s.y === place && s.focus === 'main' && /mode is off/.test(s.live) && /at the top/.test(s.live) && /footer/.test(s.live), `${tag}: stays where it was (the top), focus on #main, a note says it is off`, `y ${s.y}, ${s.focus}: ${s.live}`);
  check(clean(lo) && lo.styled === styled0, `${tag}: nothing left held, observed or listened to (${touch ? 'tap' : 'click'})`, JSON.stringify(lo));

  // 3. a press from inside the program goes to the top too; then scrolling goes on as usual,
  // and what comes into view is built
  before = after; await watch(p);
  const toolbarWasFolded = await p.evaluate(() => TB.on);
  // (the program's top under the toolbar, where a press used to go)
  const from = await p.evaluate(() => { scrollTo({ left: 0, top: document.getElementById('agenda').getBoundingClientRect().top + scrollY - (document.querySelector('.sticky-wrap')?.getBoundingClientRect().height || 0), behavior: 'instant' }); return scrollY; });
  await p.waitForTimeout(300);
  await p.evaluate(() => swarmEgg.play()); await started(p); await settled(p);
  sw = await p.evaluate(() => window.__sw);
  check(from > 100 && sw.y === 0, `${tag}: a press in the program goes to the top too`, `played at ${sw.y}, from ${from}`);
  // (back to the program, as before the press, and that screen built: the timed scroll is from
  // there, the stretch its bound was set on; from the top, the header and the program's first
  // screen would come in within it too)
  await p.evaluate(y => scrollTo({ left: 0, top: y, behavior: 'instant' }), from);
  await p.waitForTimeout(500); // (its observer hides what came in a frame or two later)
  for (let t = Date.now(); Date.now() - t < 8000 && await hiddenInView(p);) await p.waitForTimeout(250);
  const d0 = (await p.evaluate(() => swarmEgg.debug())).drawn;
  await p.mouse.move(w / 2, h / 2);
  for (let i = 0; i < 8; i++) { await p.mouse.wheel(0, Math.round(h * 0.35)); await p.waitForTimeout(110); }
  if (name === 'horizontal') {
    // (a day in view scrolled sideways; where it was is kept, to undo it)
    await p.evaluate(() => { const sc = [...document.querySelectorAll('.hz-day *')].find(n => n.scrollWidth > n.clientWidth + 50 && getComputedStyle(n).overflowX !== 'visible' && n.getBoundingClientRect().bottom > 0 && n.getBoundingClientRect().top < innerHeight); if (sc) { window.__side = { sc, left: sc.scrollLeft }; sc.scrollBy({ left: Math.min(600, innerWidth * 0.8), behavior: 'instant' }); } });
  }
  const yScrolled = await p.evaluate(() => scrollY);
  const tEnd = Date.now();
  let hid = 0;
  do { await p.waitForTimeout(250); hid = await hiddenInView(p); } while (hid && Date.now() - tEnd < 6000);
  const took = Date.now() - tEnd;
  const sc = await p.evaluate(() => ({ d: swarmEgg.debug(), running: swarmEgg.running }));
  check(sc.running && yScrolled > from, `${tag}: a scroll does not stop it`, `scrolled ${from} -> ${yScrolled}`);
  check(sc.d.drawn + sc.d.swept > d0 && !hid, `${tag}: blocks that come into view are built`, `${sc.d.drawn - d0} more drawn, ${sc.d.swept} swept in, ${hid} hidden in view, after ${(took / 1000).toFixed(1)}s`);
  // (card by card through it all: the first build and the scroll, a long queue included)
  check(sc.d.cardsMax >= 1 && sc.d.cardsMax <= 3, `${tag}: card by card, at most 3 cards at once`, `${sc.d.cardsMax} at most`);

  // 4. a key stops it, and the page never sees the key; it stays where the reader scrolled
  // (timed in the page, from just before the key to the layer's removal)
  const yKey = await p.evaluate(() => scrollY);
  await p.evaluate(() => { window.__seen.keys = 0; window.__sw.k = performance.now(); });
  await p.keyboard.press('x');
  const g = await gone(p);
  sw = await p.evaluate(() => window.__sw);
  const ms = Math.round(sw.t1 - sw.k);
  const keys = await p.evaluate(() => window.__seen.keys);
  await p.waitForTimeout(300);
  s = await state(p); lo = await leftover(p);
  check(g && ms < 400 && keys === 0, `${tag}: a key stops it within 400ms, swallowed`, `${ms}ms, the page saw ${keys} keys`);
  check(s.focus === 'main' && /mode is off/.test(s.live), `${tag}: focus on #main, a note says it is off (key)`, `${s.focus}: ${s.live}`);
  check(s.y === yKey, `${tag}: stopped, it stays where the reader scrolled`, `y ${yKey} -> ${s.y}`);
  check(clean(lo) && lo.styled === styled0, `${tag}: nothing left held, observed or listened to (key)`, JSON.stringify(lo));
  // the reader's own scroll undone, the page is as it was (but for what the toolbar does when
  // scrolled: see bare)
  await p.evaluate(([y, wasFolded]) => {
    scrollTo({left:0,top:y,behavior:'instant'});
    // The phone branch deliberately preserves a folded toolbar on a plain
    // scrollTo. Restore what this test changed before comparing the swarm DOM.
    tbCompact(wasFolded,false);
  }, [place, toolbarWasFolded]);
  await p.evaluate(() => { if (window.__side) window.__side.sc.scrollLeft = window.__side.left; });
  after = await steady(p);
  check(same(bare(before), bare(after)), `${tag}: DOM as before (key, the scroll undone)`, same(bare(before), bare(after)) ? '' : diff(bare(before), bare(after)));

  check(!errs.length, `${tag}: no errors`, errs.join(' | '));
  await ctx.close();
}

async function reduced(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL); await p.waitForTimeout(900); await toButton(p);
  const before0 = await snap(p); await watch(p);
  await press(p);
  const st = await started(p);
  const g = await gone(p); const sw = await p.evaluate(() => window.__sw);
  await p.waitForTimeout(300);
  const after = await snap(p), s = await state(p), before = sw.before || before0, lo = await leftover(p);
  const mode = await p.evaluate(() => ({ running: swarmEgg.running, phase: swarmEgg.debug().phase }));
  check(st && !sw.layer && sw.fade && g, 'reduced motion: a fade, no swarm');
  check(!mode.running && mode.phase === 'off' && clean(lo), 'reduced motion: no swarm mode, nothing left behind', JSON.stringify({ ...mode, ...lo }));
  check(sw.y === 0 && s.y === 0, 'reduced motion: at the top (an instant move), and stays', `y ${sw.y} -> ${s.y}`);
  check(same(before, after) && s.focus === 'main', 'reduced motion: DOM as before, focus on #main', same(before, after) ? s.focus : diff(before, after));
  check(!errs.length, 'reduced motion: no errors', errs.join(' | '));
  await ctx.close();
}

// Five quick toggles (stopped by a key at 0.3-1.5s, some in the first build, some after), then a
// resize while it is on: nothing hidden in view after it, still on; then nothing left behind.
async function toggles(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(1500);
  // (at the top, where each press goes)
  await p.waitForTimeout(1500);
  const before = await snap(p), y0 = await p.evaluate(() => scrollY);
  for (const wait of [300, 1500, 700, 5000, 400]) {
    await p.evaluate(() => swarmEgg.play()); await p.waitForTimeout(wait);
    await p.keyboard.press('Escape'); await p.waitForTimeout(60);
  }
  await p.waitForTimeout(1300);
  let lo = await leftover(p), after = await snap(p);
  const y1 = await p.evaluate(() => scrollY);
  check(clean(lo) && !lo.styled, 'toggled 5 times: nothing left held, observed or listened to', JSON.stringify(lo));
  check(same(before, after) && y1 === y0, 'toggled 5 times: DOM and scroll as before', same(before, after) ? `y ${y0} -> ${y1}` : diff(before, after));
  // a resize while it is on: what waits shows, it goes on
  await p.evaluate(() => swarmEgg.play()); await p.waitForTimeout(800);
  await p.setViewportSize({ width: 1100, height: 900 }); await p.waitForTimeout(400);
  const hid = await hiddenInView(p), run = await p.evaluate(() => swarmEgg.running);
  check(run && !hid, 'a resize while it is on: everything waiting shows, it goes on', `${hid} hidden in view, running ${run}`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(1300);
  lo = await leftover(p);
  check(clean(lo) && !lo.styled, 'after the resize: nothing left behind', JSON.stringify(lo));
  check(!errs.length, 'toggles: no errors', errs.join(' | '));
  await ctx.close();
}

// Contact sheet of swarm mode in one view: the first build at about 30% and 90% (timed from a
// first run), idle after it, building just after a scroll, and 120ms into stopping.
async function sheet(b, name, w, h, touch) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage();
  await p.goto(URL); await p.waitForTimeout(900); await VIEWS[name](p); await p.waitForTimeout(900); await toButton(p);
  // a first run for its length
  await watch(p); await press(p); await started(p); await settled(p);
  const D = await p.evaluate(() => window.__sw.tOn - window.__sw.t0);
  await p.keyboard.press('Escape'); await gone(p); await p.waitForTimeout(1100);
  await toButton(p);
  const frames = [];
  const shot = async label => frames.push({ label, png: (await p.screenshot({ type: 'png' })).toString('base64') });
  await watch(p); await press(p); await started(p); const t0 = Date.now();
  for (const f of [0.3, 0.9]) {
    const wait = f * D - (Date.now() - t0); if (wait > 0) await p.waitForTimeout(wait);
    await shot(`first build, ${Math.round((Date.now() - t0) / D * 100)}% of ${(D / 1000).toFixed(1)}s`);
  }
  await settled(p); await p.waitForTimeout(2000); await shot('idle, 2s after');
  await p.mouse.move(w / 2, h / 2);
  for (let i = 0; i < 3; i++) { await p.mouse.wheel(0, Math.round(h * 0.4)); await p.waitForTimeout(100); }
  await p.waitForTimeout(250); await shot('0.25s after a scroll');
  await p.waitForTimeout(600); await shot('0.85s after it');
  await p.keyboard.press('x'); await p.waitForTimeout(120); await shot('120ms after a key');
  await gone(p);
  const file = `${OUT}/sheet-${name.replace(/\W+/g, '-').replace(/-$/, '')}-${w}.png`;
  const sp = await ctx.newPage();
  const cw = w > 600 ? 520 : 240;
  await sp.setViewportSize({ width: cw * frames.length + 10 * (frames.length + 1), height: 200 });
  await sp.setContent(`<body style="margin:0;padding:10px;background:#222;font:13px system-ui;color:#eee;display:flex;gap:10px">${frames.map(x =>
    `<figure style="margin:0;width:${cw}px"><img style="width:100%;display:block" src="data:image/png;base64,${x.png}"><figcaption>${name} ${w}px — ${x.label}</figcaption></figure>`).join('')}</body>`);
  await sp.screenshot({ path: file, fullPage: true });
  console.log('sheet', file);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  const pick = process.env.SWARM_ONLY ? process.env.SWARM_ONLY.split(',').map(x => x.trim()) : null;
  if (!ONLY) for (const [w, h, t] of [[1280, 900, false], [390, 844, true]]) for (const name of Object.keys(VIEWS)) if (!pick || pick.includes(`${name} ${w}`)) await runView(b, name, w, h, t);
  if (!ONLY && !pick) { await reduced(b); await toggles(b); }
  if (SHOTS) for (const [name, w, h, t] of [['list', 1280, 900, false], ['list', 390, 844, true], ['horizontal', 1280, 900, false]]) await sheet(b, name, w, h, t);
  await b.close();
  console.log(`FAILS ${fail}`);
  process.exit(fail ? 1 : 0);
})();
