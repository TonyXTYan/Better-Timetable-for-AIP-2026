// The toolbar's fold and unfold, for Safari (91-toolbar.js, styles.css): Safari left the
// bar's parts blank, yet taking clicks, after a scroll down folded it and one up unfolded
// it, until the bar's own backdrop-filter was taken off. Playwright's WebKit does not
// composite as Safari does and never showed it; this holds the fix in place (no
// backdrop-filter on the bar or on anything holding its parts: the blur is its ::before's)
// and the bar clean, in WebKit, at 1280 (a wheel), on an iPhone (scrollTo steps, no wheel
// there) and in an iframe (the preview's): a plain page load, a scroll down (folded), a quick
// one up mid-page (unfolded, animated), then to the top:
//   - the bar's backdrop-filter is none, its ::before's a blur, and no ancestor of a part
//     inside the bar has one; mid-fold too (the face then hidden by opacity, its blur kept)
//   - each part of the bar at rest: computed opacity 1, no translate, no clip-path, no
//     animation, no inline opacity or translate left (a few frames on); the bar no clip-path
//   - the bar at the top looks as it did before the fold (the same pixels)
//   - a fold, then a slow scroll up to the top (also in Chromium; with the blur check above) (no quick burst: it stays folded until the top
//     unfolds it at once, the path the live site did not have): every part at rest as above,
//     no animation left on any (in Chromium too, where the day tabs' own CSS fade is let be)
//   - the swarm egg run over it (a fold mid-swarm) leaves no part with opacity or a clip
// usage: node tests/tb-safari.js [repoDir]   (AIP_WEBKIT=<.../webkit-NNNN/pw_run.sh>: a WebKit
// apart from Playwright's own browsers; AIP_CHROME as elsewhere. No WebKit to launch: the
// Chromium part only, and SKIP for the rest)
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { webkit, chromium, devices } = require('./lib/pw');
const { pageUrl, repo, outDir } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40';

const PARTS = ['#daytabs', '.toolbar>.schedule-nav', '.agenda-views', '.searchbox', '#filterMenu', '#nowBtn', '#displayBtn', '.toolbar>.result-row', '.controls'];
const AT_REST = parts => {
  const w = document.querySelector('.sticky-wrap'), out = [];
  if (getComputedStyle(w).clipPath !== 'none') out.push('bar clip ' + getComputedStyle(w).clipPath);
  if (w.style.clipPath || w.style.translate) out.push('bar inline ' + w.getAttribute('style'));
  for (const s of parts) {
    const el = document.querySelector(s);
    if (!el || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el), anims = el.getAnimations().map(a => a.animationName || 'waapi').filter(n => n !== 'dt-fade');
    if (cs.opacity !== '1') out.push(`${s} opacity ${cs.opacity}`);
    if (cs.translate !== 'none' && cs.translate !== '0px') out.push(`${s} translate ${cs.translate}`);
    if (cs.clipPath !== 'none') out.push(`${s} clip ${cs.clipPath}`);
    if (anims.length) out.push(`${s} animations ${anims}`);
    if (el.style.opacity || el.style.translate) out.push(`${s} inline ${el.getAttribute('style')}`);
  }
  return out;
};
// The blur: on the bar's ::before only, never on the bar or what holds its parts.
const BLUR = () => {
  const w = document.querySelector('.sticky-wrap'), bf = cs => cs.backdropFilter || cs.webkitBackdropFilter || 'none';
  const inside = [...w.querySelectorAll('*')].filter(e => bf(getComputedStyle(e)) !== 'none').map(e => e.className || e.tagName);
  return { bar: bf(getComputedStyle(w)), face: bf(getComputedStyle(w, '::before')), faceOpacity: getComputedStyle(w, '::before').opacity, anim: w.classList.contains('tb-anim'), inside };
};
const frames = (f, n = 4) => f.evaluate(n => new Promise(r => { const s = k => k ? requestAnimationFrame(() => s(k - 1)) : r(); s(n); }), n);

async function scrollSteps(f, page, wheel, to, step) {
  if (wheel) {
    const y = await f.evaluate(() => scrollY), n = Math.max(1, Math.ceil(Math.abs(to - y) / Math.abs(step)));
    for (let i = 0; i < n; i++) { await page.mouse.wheel(0, Math.sign(to - y) * Math.abs(step)); await page.waitForTimeout(18); }
  } else {
    // (a phone: the reader's own scroll, as a touch would mark it, in steps)
    for (;;) {
      const done = await f.evaluate(([to, step]) => {
        const y = scrollY, next = to > y ? Math.min(to, y + step) : Math.max(to, y - step);
        tbInput('touch'); tbFingers = 1; scrollTo(0, next); return next === to;
      }, [to, Math.abs(step)]);
      await page.waitForTimeout(16);
      if (done) break;
    }
    await f.evaluate(() => { tbFingers = 0; tbCoast(); });
  }
}

// A fold, then up to the top slowly: small steps, far apart (no burst), so it stays folded
// until the top, which unfolds it at once.
async function slowUp(b, name, ctxOpts) {
  const ctx = await b.newContext(ctxOpts), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => document.body.classList.contains('ready'));
  await page.waitForTimeout(500);
  const f = page.mainFrame(), wheel = !ctxOpts.isMobile;
  if (wheel) await page.mouse.move(400, 500);
  await scrollSteps(f, page, wheel, 1400, 120);
  await page.waitForTimeout(700);
  assert.ok(await f.evaluate(() => TB.on), `${name}: folded`);
  for (let i = 0; i < 80; i++) {
    const y = await f.evaluate(() => scrollY);
    if (y <= 0) break;
    if (wheel) await page.mouse.wheel(0, -60);
    else await f.evaluate(() => { tbInput('touch'); scrollBy(0, -60); });
    await page.waitForTimeout(150);
    const st = await f.evaluate(() => ({ y: scrollY, on: TB.on, top: programTop() }));
    if (st.y > st.top + 60) assert.ok(st.on, `${name}: a slow scroll up leaves it folded (${JSON.stringify(st)})`);
  }
  await page.waitForTimeout(400);
  await frames(f);
  const top = await f.evaluate(() => ({ y: scrollY, on: TB.on }));
  assert.ok(top.y === 0 && !top.on, `${name}: unfolded at the top (${JSON.stringify(top)})`);
  assert.deepEqual(await f.evaluate(AT_REST, PARTS), [], `${name}: every part at rest after the slow way up`);
  const bl = await f.evaluate(BLUR);
  assert.ok(bl.bar === 'none' && /blur/.test(bl.face) && bl.faceOpacity === '1' && !bl.inside.length, `${name}: the blur on the bar's ::before only (${JSON.stringify(bl)})`);
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('PASS', name, 'fold, a slow scroll up to the top: every part at rest');
}

async function run(b, name, ctxOpts, frame) {
  const ctx = await b.newContext(ctxOpts), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const wheel = !ctxOpts.isMobile;
  if (frame) {
    const host = path.join(outDir('tb-safari'), 'host.html');
    fs.writeFileSync(host, `<!doctype html><body style="margin:0"><iframe src="${url}" style="border:0;width:100vw;height:100vh"></iframe>`);
    await page.goto('file://' + host);
  } else await page.goto(url);
  const f = frame ? await (await page.waitForSelector('iframe')).contentFrame() : page.mainFrame();
  await f.waitForFunction(() => document.body.classList.contains('ready'));
  await page.waitForTimeout(600);
  const b0 = await f.evaluate(BLUR);
  assert.ok(b0.bar === 'none' && /blur/.test(b0.face) && !b0.inside.length, `${name}: the blur on the bar's ::before only (${JSON.stringify(b0)})`);
  const bar = async () => {
    const r = await f.evaluate(() => { const r = document.querySelector('.sticky-wrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    return page.screenshot({ clip: { x: r.x, y: r.y, width: r.w, height: Math.min(r.h, 400) } });
  };
  const shot0 = await bar(), left0 = await f.evaluate(() => document.getElementById('daytabs').scrollLeft);
  if (wheel) await page.mouse.move(400, 500);
  const vh = await f.evaluate(() => innerHeight);
  // down: folds
  await scrollSteps(f, page, wheel, vh * 2.2, 120);
  await page.waitForTimeout(700);
  assert.ok(await f.evaluate(() => TB.on), `${name}: folded`);
  // a quick one up mid-page: unfolds, animated (looked at mid-way: the blur stays off the bar)
  const y = await f.evaluate(() => scrollY);
  let blur = null;
  if (wheel) {
    await f.evaluate(`window.__blur = ${BLUR}`);
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -160); await page.waitForTimeout(16); }
    blur = await f.evaluate(() => new Promise(r => { const t0 = performance.now(), s = () => { const b = window.__blur(); if (b.anim) return r(b); if (performance.now() - t0 > 600) return r(null); requestAnimationFrame(s); }; s(); }));
  } else await scrollSteps(f, page, false, Math.max(0, y - 420), 70);
  await page.waitForTimeout(800);
  if (blur) assert.ok(blur.bar === 'none' && /blur/.test(blur.face) && blur.faceOpacity === '0' && !blur.inside.length, `${name}: mid-fold, no backdrop-filter on the bar, the face hidden by opacity (${JSON.stringify(blur)})`);
  await frames(f);
  assert.deepEqual(await f.evaluate(AT_REST, PARTS), [], `${name}: at rest mid-page`);
  // to the top
  await scrollSteps(f, page, wheel, 0, 240);
  await page.waitForTimeout(900);
  await frames(f);
  const top = await f.evaluate(() => ({ y: scrollY, on: TB.on }));
  assert.ok(top.y === 0 && !top.on, `${name}: unfolded at the top (${JSON.stringify(top)})`);
  assert.deepEqual(await f.evaluate(AT_REST, PARTS), [], `${name}: at rest at the top`);
  // (the fold scrolls the chosen day into the strip's view: put back, its fades follow)
  await f.evaluate(l => { document.getElementById('daytabs').scrollLeft = l; }, left0);
  await page.waitForTimeout(150);
  const shot1 = await bar();
  if (!shot0.equals(shot1)) {
    const d = outDir('tb-safari'), k = name.replace(/\W+/g, '-');
    fs.writeFileSync(path.join(d, k + '-before.png'), shot0); fs.writeFileSync(path.join(d, k + '-after.png'), shot1);
  }
  assert.ok(shot0.equals(shot1), `${name}: the bar at the top looks as it did before (shots in tests/out/tb-safari/)`);
  const b1 = await f.evaluate(BLUR);
  assert.ok(b1.bar === 'none' && /blur/.test(b1.face) && b1.faceOpacity === '1', `${name}: at rest, the face back (${JSON.stringify(b1)})`);
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('PASS', name, blur ? '(checked mid-fold)' : '');
}

(async () => {
  // (Chromium first: the slow way up, which needs no WebKit)
  const c0 = await chromium.launch(process.env.AIP_CHROME ? { executablePath: process.env.AIP_CHROME } : {});
  try { await slowUp(c0, 'chromium 1280', { viewport: { width: 1280, height: 800 } }); } finally { await c0.close(); }
  let b;
  try { b = await webkit.launch(process.env.AIP_WEBKIT ? { executablePath: process.env.AIP_WEBKIT } : {}); } catch (e) { console.log('SKIP no WebKit to launch:', e.message.split('\n')[0]); console.log('ALL PASS'); return; }
  try {
    await slowUp(b, 'webkit 1280', { viewport: { width: 1280, height: 800 } });
    await slowUp(b, 'webkit iPhone', { ...devices['iPhone 13'] });
    await run(b, 'webkit 1280', { viewport: { width: 1280, height: 800 } });
    await run(b, 'webkit 1280 dark, in an iframe', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, true);
    await run(b, 'webkit iPhone', { ...devices['iPhone 13'] });

    // The swarm over the bar: a fold and an unfold mid-swarm leave no part blank.
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), q = await c.newPage(), errors = [];
    q.on('pageerror', e => errors.push(e.message));
    await q.goto(url); await q.waitForFunction(() => document.body.classList.contains('ready'));
    await q.evaluate(() => scrollTo(0, document.getElementById('agenda').getBoundingClientRect().top + scrollY - 60));
    await q.waitForTimeout(500);
    await q.evaluate(() => swarmEgg.play());
    await q.waitForTimeout(700);
    await q.mouse.move(640, 500);
    for (let i = 0; i < 8; i++) { await q.mouse.wheel(0, 150); await q.waitForTimeout(30); }
    await q.waitForTimeout(500);
    const folded = await q.evaluate(() => TB.on);
    for (let i = 0; i < 6; i++) { await q.mouse.wheel(0, -170); await q.waitForTimeout(16); }
    await q.waitForTimeout(1500);
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !swarmEgg.running && !document.querySelector('.swarm-egg'));
    await q.evaluate(() => scrollTo(0, 0));
    await q.waitForTimeout(800);
    await frames(q.mainFrame());
    assert.deepEqual(await q.evaluate(AT_REST, PARTS), [], 'swarm, folded mid-swarm: the bar at rest at the top');
    assert.deepEqual(errors, []);
    await c.close();
    console.log('PASS swarm with a fold mid-swarm leaves the bar clean', folded ? '' : '(it did not fold)');
  } finally { await b.close(); }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exitCode = 1; });
