// The toolbar under a view change's transition (Morph), for Safari: with the bar folded (and
// at the top), a day tab, List <-> Calendar and Full program <-> My agenda. Safari drew the
// bar as a flat band for the whole of a day switch: WebKit draws a view-transition group's
// (or pair's) background over the live new picture in it, and the bar's group had an opaque
// one (Playwright's WebKit shows it too; Fade, with no pictures, never did). Now the bar's
// face is opaque in its own pictures, its group has no background, and its old picture
// stays under the new one (styles.css). Each change, in Chromium and in WebKit:
//   - a view transition runs (its kind, data-view-tx; the guards, which skip the pictures on
//     a page they judge slow to draw, as a headless WebKit's is, are held off)
//   - the toolbar's group and pair have no background, its old picture is shown (no
//     display:none), and the bar's face is opaque meanwhile
//   - every view-transition animation held at two points (40ms in, then 200ms): the bar's
//     strip on the screen is never one flat colour
// usage: node tests/tb-vt.js [repoDir]   (AIP_WEBKIT=<.../pw_run.sh>: a WebKit apart from
// Playwright's own browsers; AIP_CHROME as elsewhere. No WebKit to launch: Chromium only,
// and SKIP for WebKit)
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { webkit, chromium } = require('./lib/pw');
const { pageUrl, repo, outDir } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40';

// (how many colours a PNG shows, counted in a page of its own: no PNG decoder here)
async function colours(cp, png) {
  return cp.evaluate(async b64 => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4) { seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); if (seen.size > 40) break; }
    return seen.size;
  }, png.toString('base64'));
}

async function one(b, name, { fold, calendar, press }) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage(), errors = [];
  const cp = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('aip2026-display', JSON.stringify({ vx: 'morph' })); } catch (e) {} });
  await page.goto(url);
  await page.waitForFunction(() => document.body.classList.contains('ready'));
  await page.waitForTimeout(400);
  if (calendar) { await page.click('#scheduleLayout [data-layout="calendar"]'); await page.waitForTimeout(900); }
  if (fold) {
    await page.mouse.move(400, 500);
    for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(18); }
    await page.waitForTimeout(800);
    assert.ok(await page.evaluate(() => TB.on), `${name}: folded`);
  }
  // (the guards off: this checks the pictures, which a slow headless page would skip)
  await page.evaluate(() => { txGuess = () => 0; pageHeavy = () => false; txHeavy = () => false; txSlow = 0; txFreeze = 0; txJank = 0; txLast = 0; });
  // (at ready: the toolbar's pseudos as styled, and every animation of the transition held)
  await page.evaluate(() => {
    const sv = document.startViewTransition.bind(document);
    document.startViewTransition = cb => {
      const v = sv(cb);
      v.ready.then(() => {
        const cs = n => getComputedStyle(document.documentElement, n), bg = c => c.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor);
        const g = cs('::view-transition-group(toolbar)'), p = cs('::view-transition-image-pair(toolbar)'), o = cs('::view-transition-old(toolbar)'), f = getComputedStyle(document.querySelector('.sticky-wrap'), '::before');
        window.__vt = { kind: document.documentElement.dataset.viewTx, groupBg: bg(g), pairBg: bg(p), oldShown: o.display !== 'none', face: f.backgroundImage };
        window.__held = document.getAnimations().filter(a => isFinite(a.effect.getComputedTiming().endTime));
        for (const a of __held) a.pause();
      }, () => { window.__vt = { skipped: true }; });
      return v;
    };
    window.__vt = null;
  });
  await page.evaluate(s => document.querySelector(s).click(), press);
  await page.waitForFunction(() => window.__vt, null, { timeout: 8000 });
  const vt = await page.evaluate(() => window.__vt);
  assert.ok(vt.kind && !vt.skipped, `${name}: a view transition ran (${JSON.stringify(vt)})`);
  assert.ok(!vt.groupBg && !vt.pairBg, `${name}: no background on the toolbar's group or pair (${JSON.stringify(vt)})`);
  assert.ok(vt.oldShown, `${name}: the toolbar's old picture is kept under the new one`);
  assert.ok(/gradient/.test(vt.face), `${name}: the bar's face is opaque meanwhile (${vt.face})`);
  const counts = [];
  for (const t of [40, 200]) {
    await page.evaluate(t => { for (const a of __held) a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime - 1); }, t);
    await page.waitForTimeout(120);
    // (the bar's strip: its top 44px, where every form of it has its parts)
    const shot = await page.screenshot({ clip: { x: 0, y: 4, width: 1280, height: 44 } });
    const n = await colours(cp, shot);
    counts.push(n);
    if (n <= 1) fs.writeFileSync(path.join(outDir('tb-vt'), `${name.replace(/\W+/g, '-')}-${t}.png`), shot);
    assert.ok(n > 1, `${name}: the toolbar is not a flat band ${t}ms into the transition (shot in tests/out/tb-vt/)`);
  }
  await page.evaluate(() => { for (const a of __held) a.play(); });
  await page.waitForTimeout(900);
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('PASS', name, `(${vt.kind}; colours in the bar's strip ${counts.join(', ')})`);
}

const CASES = [
  ['folded, a day tab (calendar)', { fold: true, calendar: true, press: '#daytabs .daytab[data-day="4"]' }],
  ['folded, a day tab (list)', { fold: true, calendar: false, press: '#daytabs .daytab[data-day="4"]' }],
  ['folded, List -> Calendar', { fold: true, calendar: false, press: '#scheduleLayout [data-layout="calendar"]' }],
  ['folded, Full program -> My agenda', { fold: true, calendar: true, press: '[data-scope="agenda"]' }],
  ['at the top, a day tab (calendar)', { fold: false, calendar: true, press: '#daytabs .daytab[data-day="4"]' }],
];

(async () => {
  const c = await chromium.launch(process.env.AIP_CHROME ? { executablePath: process.env.AIP_CHROME } : {});
  try { for (const [n, o] of CASES) await one(c, 'chromium ' + n, o); } finally { await c.close(); }
  let w;
  try { w = await webkit.launch(process.env.AIP_WEBKIT ? { executablePath: process.env.AIP_WEBKIT } : {}); } catch (e) { console.log('SKIP no WebKit to launch:', e.message.split('\n')[0]); console.log('ALL PASS'); return; }
  try { for (const [n, o] of CASES) await one(w, 'webkit ' + n, o); } finally { await w.close(); }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exit(1); });
