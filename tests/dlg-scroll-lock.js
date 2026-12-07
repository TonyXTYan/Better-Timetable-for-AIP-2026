// The page holds still while a card's details are open (62-details.js, html.scroll-lock), at
// 1280 wide, folded toolbar and not, in Chromium (and WebKit with AIP_WEBKIT):
//   - a wheel beside the dialog (over the backdrop) leaves window.scrollY as it was
//   - a wheel inside a long abstract scrolls the dialog, and on past its end it does not
//     chain to the page (scrollY as it was)
//   - the toolbar neither folds nor unfolds meanwhile
//   - nothing moves sideways as the lock comes and goes (the scrollbar's gutter is kept)
//   - closed (Escape), the scroll is where it was, the lock gone
// usage: node tests/dlg-scroll-lock.js [repoDir]
const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40#day=2026-12-08';

// The details of the talk with the longest abstract on the day: the dialog then scrolls.
const LONGEST = () => {
  let best = null, n = -1;
  for (const b of document.querySelectorAll('#agenda .talk > .t-open[data-session-detail]')) {
    const len = (b.closest('.talk').querySelector('.abstract')?.textContent || '').length;
    if (len > n && b.getClientRects().length) { n = len; best = b; }
  }
  best.scrollIntoView({ block: 'center', behavior: 'instant' });
  best.setAttribute('data-test-open', '');
  return true;
};
const at = p => p.evaluate(() => ({ y: scrollY, on: TB.on, lock: document.documentElement.classList.contains('scroll-lock'),
  left: Math.round(document.querySelector('.toolbar').getBoundingClientRect().left * 10) / 10,
  w: document.documentElement.clientWidth }));

async function run(b, name, fold) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(url); await p.waitForFunction(() => document.body.classList.contains('ready'));
  await p.waitForTimeout(400);
  await p.evaluate(LONGEST);
  await p.waitForTimeout(200);
  if (fold) {
    await p.mouse.move(640, 400); for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(60); } await p.waitForTimeout(600);
    // (the talk back in sight, by the page: a jump the toolbar leaves as it is)
    await p.evaluate(() => document.querySelector('[data-test-open]').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await p.waitForTimeout(300);
  }
  const s0 = await at(p);
  assert.equal(s0.on, fold, `${name}: toolbar ${fold ? 'folded' : 'unfolded'} to start`);
  // (a press where it is, with nothing scrolled first)
  await p.evaluate(() => document.querySelector('[data-test-open]').click());
  await p.waitForFunction(() => eventDialog.open);
  await p.waitForTimeout(500);
  const s1 = await at(p);
  assert.ok(s1.lock && s1.y === s0.y, `${name}: locked, the page where it was (${JSON.stringify([s0, s1])})`);
  assert.ok(s1.left === s0.left && s1.w === s0.w, `${name}: nothing moves sideways (${JSON.stringify([s0, s1])})`);
  // beside the dialog
  const box = await p.evaluate(() => { const r = eventDialog.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  await p.mouse.move(Math.max(5, box.l / 2), 400);
  for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, i % 2 ? -300 : 400); await p.waitForTimeout(60); }
  await p.waitForTimeout(300);
  const s2 = await at(p);
  assert.ok(s2.y === s0.y && s2.on === s0.on, `${name}: a wheel beside it moves nothing (${JSON.stringify([s0, s2])})`);
  // inside: the dialog scrolls, the page does not, past its end either
  const can = await p.evaluate(() => eventDialog.scrollHeight - eventDialog.clientHeight);
  assert.ok(can > 50, `${name}: a dialog that scrolls (${can}px)`);
  await p.mouse.move(box.l + box.w / 2, box.t + box.h / 2);
  for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 150); await p.waitForTimeout(60); }
  await p.waitForTimeout(300);
  const st = await p.evaluate(() => eventDialog.scrollTop);
  assert.ok(st > 100, `${name}: a wheel inside scrolls the dialog (${st}px)`);
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(40); }
  await p.waitForTimeout(400);
  const s3 = await at(p), end = await p.evaluate(() => eventDialog.scrollHeight - eventDialog.clientHeight - eventDialog.scrollTop);
  assert.ok(end < 2 && s3.y === s0.y && s3.on === s0.on, `${name}: past its end, nothing chains to the page (${JSON.stringify([s0, s3, end])})`);
  // closed
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !eventDialog.open);
  await p.waitForTimeout(500);
  const s4 = await at(p);
  assert.ok(!s4.lock && s4.y === s0.y && s4.on === s0.on && s4.left === s0.left, `${name}: closed, the page where it was, unlocked (${JSON.stringify([s0, s4])})`);
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('PASS', name);
}

(async () => {
  const c = await chromium.launch(process.env.AIP_CHROME ? { executablePath: process.env.AIP_CHROME } : {});
  try {
    await run(c, 'chromium, toolbar unfolded', false);
    await run(c, 'chromium, toolbar folded', true);
  } finally { await c.close(); }
  if (process.env.AIP_WEBKIT) {
    const w = await webkit.launch({ executablePath: process.env.AIP_WEBKIT });
    try { await run(w, 'webkit, toolbar folded', true); } finally { await w.close(); }
  }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exitCode = 1; });
