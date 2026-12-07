// A saved star's chip on a touch screen (styles.css, pointer: coarse: a 28px ink square drawn
// by the star's ::before at inset 8px) stays the star's own in a wide card, where the card's
// star sits in its head's grid (@container card, min-width 1000px), on an iPad at 1366 and
// 1180 wide (and a desktop 1366 with a mouse, for the rule's own case): the ::before at
// most 40px either way, within the star's box, not a bar across the card's title.
// usage: node tests/star-chip.js [repoDir]
const assert = require('node:assert/strict');
const { chromium } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40#day=2026-12-08';

(async () => {
  const b = await chromium.launch(process.env.AIP_CHROME ? { executablePath: process.env.AIP_CHROME } : {});
  try {
    for (const [w, h, touch] of [[1366, 1024, true], [1180, 820, true], [1366, 1024, false]]) {
      const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch });
      const p = await c.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(url); await p.waitForFunction(() => document.body.classList.contains('ready'));
      await p.waitForTimeout(300);
      const coarse = await p.evaluate(() => matchMedia('(pointer: coarse)').matches);
      assert.equal(coarse, touch, `${w}: pointer coarse ${touch}`);
      const sel = '#agenda .card>.card-head>.star';
      await p.locator(sel).first().scrollIntoViewIfNeeded();
      if (touch) await p.locator(sel).first().tap(); else await p.locator(sel).first().click();
      await p.waitForTimeout(400);
      const m = await p.evaluate(sel => {
        const s = document.querySelector(sel), r = s.getBoundingClientRect(), cs = getComputedStyle(s, '::before');
        const card = s.closest('.card'), wide = card.getBoundingClientRect().width >= 1000;
        return { on: s.classList.contains('on'), wide, pos: getComputedStyle(s).position, star: [Math.round(r.width), Math.round(r.height)],
          before: cs.content === 'none' ? null : [parseFloat(cs.width), parseFloat(cs.height)] };
      }, sel);
      assert.ok(m.on, `${w}: starred`);
      if (touch) {
        assert.ok(m.before && m.before[0] <= 40 && m.before[1] <= 40 && m.before[0] <= m.star[0] && m.before[1] <= m.star[1],
          `${w}${touch ? ' touch' : ''}: the chip in the star, at most 40px: ${JSON.stringify(m)}`);
      }
      assert.deepEqual(errors, []);
      await c.close();
      console.log('PASS', w, touch ? 'touch' : 'mouse', JSON.stringify(m));
    }
  } finally { await b.close(); }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exitCode = 1; });
