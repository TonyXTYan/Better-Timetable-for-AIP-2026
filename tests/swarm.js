// The footer's Easter egg ("Hey, what does this button do?", 87-swarm.js): in List, Calendar
// (day), All week (Calendar) and the Horizontal calendar, at desktop and phone width:
//   - a press in the footer first goes back to the program (the top of it, or the reader's last
//     place there), then the swarm plays over the program on screen (a cursor layer, aria-hidden
//     and inert) in 3-5s
//   - when it ends on its own, or a key or a click skips it, the layer is gone, the page stays at
//     the place it was taken to, the DOM is as it was there when the swarm started, focus is on #main and the live note says
//     where the reader is
//   - a press with the program already on screen does not scroll
//   - reduced motion: an instant move, a short fade, no cursors
//   - no page or console errors
// With "shots", also contact sheets at 10/30/60/90% of a swarm (1280 and 390 wide, PNG at
// deviceScaleFactor 1) in tests/out/swarm/.
// usage: node tests/swarm.js [repoDir] [shots | shots-only]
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
// what the page does on hover (the calendars' tooltips, and the title a cut bar gets).
const SNAP = () => {
  window.__snap = () => {
    const b = document.body.cloneNode(true);
    const live = b.querySelector('#swarmLive'); if (live) live.textContent = '';
    b.querySelectorAll('#weekTip, #hzTip').forEach(n => n.remove());
    b.querySelectorAll('.hz-bar[title]').forEach(n => n.removeAttribute('title'));
    return { html: b.innerHTML, dialogs: document.querySelectorAll('dialog[open]').length };
  };
};
const snap = p => p.evaluate(() => window.__snap());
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

// Watches for the layer: how many cursors it held at most, when it came and went, the scroll
// it played at and how much of the screen the program (#main) filled then.
const watch = p => p.evaluate(() => {
  const w = window.__sw = { max: 0, t0: 0, t1: 0, layer: false, inert: null, hidden: null, fade: false, y: null, fill: 0 };
  const at = () => {
    w.y = scrollY;
    const r = document.getElementById('main').getBoundingClientRect();
    w.fill = (Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) / innerHeight;
  };
  // the page at the moment the swarm starts (after any move back to the program)
  document.addEventListener('swarm-egg-start', () => (w.before = window.__snap()), { once: true });
  new MutationObserver(() => {
    if (window.__sw !== w) return;
    const L = document.querySelector('.swarm-egg');
    if (document.querySelector('.swarm-egg-fade') && !w.fade) { w.fade = true; at(); }
    if (L) {
      if (!w.layer) { w.layer = true; w.t0 = performance.now(); w.inert = L.inert; w.hidden = L.getAttribute('aria-hidden'); at(); }
      w.max = Math.max(w.max, L.querySelectorAll(':scope > div > svg').length);
    } else if (w.layer && !w.t1) w.t1 = performance.now();
  }).observe(document.body, { childList: true, subtree: true });
});
const started = async p => { for (let i = 0; i < 60; i++) { if (await p.evaluate(() => window.__sw.layer || window.__sw.fade)) return true; await p.waitForTimeout(50); } return false; };
const gone = async p => { for (let i = 0; i < 160; i++) { if (!(await p.$('.swarm-egg, .swarm-egg-fade'))) return true; await p.waitForTimeout(50); } return false; };
const state = p => p.evaluate(() => ({ y: scrollY, focus: document.activeElement?.id, live: document.getElementById('swarmLive').textContent }));

async function runView(b, name, w, h, touch) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(900);
  await VIEWS[name](p); await p.waitForTimeout(900);
  await toButton(p);
  const tag = `${name} ${w}`;

  // 1. from the footer: back to the program, the swarm plays to the end on its own
  let before = await snap(p); await watch(p);
  await press(p);
  const st = await started(p);
  await p.waitForTimeout(300);
  const mid = await p.evaluate(() => ({ hidden: document.querySelectorAll('[inert]').length, blocks: swarmEgg.pick().length, live: document.getElementById('swarmLive').textContent }));
  const ended = await gone(p);
  let sw = await p.evaluate(() => window.__sw);
  const secs = (sw.t1 - sw.t0) / 1000;
  check(st && sw.layer && sw.max >= 3, `${tag}: a swarm plays`, `${sw.max} cursors, ${mid.hidden} blocks hidden at 0.3s`);
  check(sw.fill >= 0.5, `${tag}: it plays on the program`, `program fills ${Math.round(sw.fill * 100)}% of the screen at y ${sw.y}`);
  check(sw.inert === true && sw.hidden === 'true', `${tag}: the layer is inert and aria-hidden`);
  check(/redrawing the program/.test(mid.live), `${tag}: a polite live note as it plays`, mid.live.slice(0, 50));
  check(ended && secs >= 2.5 && secs <= 5.5, `${tag}: ends on its own in 3-5s`, `${secs.toFixed(2)}s`);
  before = sw.before || before;
  let after = await snap(p), s = await state(p);
  const place = sw.y;
  check(s.y === place, `${tag}: stays at the program (end)`, `y ${s.y}, played at ${place}`);
  check(same(before, after), `${tag}: DOM as before (end)`, same(before, after) ? '' : diff(before, after));
  check(s.focus === 'main' && /You're at the program/.test(s.live) && /footer/.test(s.live), `${tag}: focus on #main, a note says where`, `${s.focus}: ${s.live}`);

  // 2. from the footer again: back to the same place; a key skips
  await toButton(p);
  before = await snap(p); await watch(p);
  await press(p); await started(p); await p.waitForTimeout(700);
  const live = !!(await p.$('.swarm-egg'));
  await p.evaluate(() => addEventListener('keydown', () => (window.__sw.k = performance.now()), { capture: true, once: true }));
  await p.keyboard.press('x');
  const g = await gone(p);
  sw = await p.evaluate(() => window.__sw);
  const ms = Math.round(sw.t1 - sw.k);
  before = sw.before || before;
  after = await snap(p); s = await state(p);
  // (timed in the page, from the key to the layer's removal; it goes within the key's own event)
  check(live && g && ms < 200, `${tag}: a key skips`, `${ms}ms`);
  check(sw.y === place && s.y === place, `${tag}: back to the last place, and stays (key)`, `played at ${sw.y}, now ${s.y}, first ${place}`);
  check(same(before, after) && s.focus === 'main', `${tag}: DOM as before, focus on #main (key)`, same(before, after) ? s.focus : diff(before, after));

  // 3. with the program on screen: no scroll; a click (a tap) skips, and does nothing else
  before = await snap(p); await watch(p);
  await p.evaluate(() => swarmEgg.play()); await started(p); await p.waitForTimeout(1000);
  if (touch) await p.touchscreen.tap(w / 2, h / 2); else await p.mouse.click(w / 2, h / 2);
  const g2 = await gone(p); await p.waitForTimeout(300);
  sw = await p.evaluate(() => window.__sw);
  after = await snap(p); s = await state(p);
  check(sw.y === place && s.y === place, `${tag}: no scroll when the program is on screen`, `played at ${sw.y}, now ${s.y}`);
  check(g2 && same(before, after), `${tag}: a ${touch ? 'tap' : 'click'} skips, DOM as before`, same(before, after) ? '' : diff(before, after));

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
  const after = await snap(p), s = await state(p), before = sw.before || before0;
  check(st && !sw.layer && sw.fade && g, 'reduced motion: a fade, no swarm');
  check(sw.fill >= 0.5 && s.y === sw.y, 'reduced motion: at the program, and stays', `fill ${Math.round(sw.fill * 100)}%, y ${sw.y} -> ${s.y}`);
  check(same(before, after) && s.focus === 'main', 'reduced motion: DOM as before, focus on #main', same(before, after) ? s.focus : diff(before, after));
  check(!errs.length, 'reduced motion: no errors', errs.join(' | '));
  await ctx.close();
}

// Contact sheet: four frames of one swarm (timed from when the layer comes, after the move back
// to the program), side by side, with their times.
async function sheet(b, name, w, h, touch) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(SNAP); const p = await ctx.newPage();
  await p.goto(URL); await p.waitForTimeout(900); await VIEWS[name](p); await p.waitForTimeout(900); await toButton(p);
  // a first run for its length
  await watch(p); await press(p); await started(p); await gone(p);
  const D = await p.evaluate(() => window.__sw.t1 - window.__sw.t0);
  await toButton(p);
  const frames = [];
  await watch(p); await press(p); await started(p); const t0 = Date.now();
  for (const f of [0.1, 0.3, 0.6, 0.9]) {
    const wait = f * D - (Date.now() - t0); if (wait > 0) await p.waitForTimeout(wait);
    const at = (Date.now() - t0) / D;
    frames.push({ f: at, png: (await p.screenshot({ type: 'png' })).toString('base64') });
  }
  await gone(p);
  const file = `${OUT}/sheet-${name.replace(/\W+/g, '-').replace(/-$/, '')}-${w}.png`;
  const sp = await ctx.newPage();
  const cw = w > 600 ? 640 : 300;
  await sp.setViewportSize({ width: cw * 4 + 50, height: 200 });
  await sp.setContent(`<body style="margin:0;padding:10px;background:#222;font:13px system-ui;color:#eee;display:flex;gap:10px">${frames.map(x =>
    `<figure style="margin:0;width:${cw}px"><img style="width:100%;display:block" src="data:image/png;base64,${x.png}"><figcaption>${name} ${w}px — ${Math.round(x.f * 100)}% of ${(D / 1000).toFixed(1)}s</figcaption></figure>`).join('')}</body>`);
  await sp.screenshot({ path: file, fullPage: true });
  console.log('sheet', file);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  if (!ONLY) for (const [w, h, t] of [[1280, 900, false], [390, 844, true]]) for (const name of Object.keys(VIEWS)) await runView(b, name, w, h, t);
  if (!ONLY) await reduced(b);
  if (SHOTS) for (const [w, h, t] of [[1280, 900, false], [390, 844, true]]) for (const name of Object.keys(VIEWS)) await sheet(b, name, w, h, t);
  await b.close();
  console.log(`FAILS ${fail}`);
  process.exit(fail ? 1 : 0);
})();
