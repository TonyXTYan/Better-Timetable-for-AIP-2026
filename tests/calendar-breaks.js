// Actual Monday calendar at phone and desktop sizes, and interval edge cases.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
(async () => {
  const wk = process.env.AIP_PHONE_WEBKIT === '1';
  const browser = await (wk ? webkit : chromium).launch(!wk && process.env.AIP_CHROME ? { executablePath:process.env.AIP_CHROME } : {});
  try {
    const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-07T09:00';
    for (const width of [390, 1024, 1600]) {
      const page = await browser.newPage({ viewport:{ width, height:844 }, reducedMotion:'reduce' });
      await page.goto(url + '#day=2026-12-07&layout=calendar&orient=v');
      await page.waitForFunction(() => document.body.classList.contains('ready'));
      const data = await page.evaluate(() => {
        const f = (start, end, title) => ({ start, end, cat:title ? 'social' : 'aip', title });
        const g = '.vt-grid', list = document.querySelector('.vt-list');
        const probe = width => +width.replace('px','');
        return {
          unit:[...vtBreakBefore([f('09:00','10:00'), f('09:20','09:30'), f('09:40','09:45'),
            f('10:00','10:30'), f('10:35','10:45'), f('10:45','11:00','Morning Tea'), f('11:00','12:00')])],
          overlap:[...vtBreakBefore([f('09:00','11:00'),f('09:15','10:00','Lunch break'),f('10:00','12:00')])],
          gaps:list ? [...list.querySelectorAll('.vt-after-break')].map(x=>x.firstChild.textContent) :
            getComputedStyle(document.querySelector(g)).gridTemplateRows.split(' ').map(probe).filter(x=>x===8).length,
          blank:list ? Number.parseFloat(getComputedStyle(list.querySelector('.vt-after-break')).marginTop) : null
        };
      });
      assert.deepEqual(data.unit, [635,645,660]);
      assert.deepEqual(data.overlap, []);
      if (width===390){ assert.ok(data.gaps.includes('15:45')); assert.equal(data.blank,8); }
      else assert.ok(data.gaps>=1, JSON.stringify(data));
      for (const layout of ['list','calendar&orient=h']){
        await page.goto(url+'#day=2026-12-07&layout='+layout);
        await page.waitForFunction(() => document.body.classList.contains('ready'));
        assert.equal(await page.locator('.vt-after-break, .vt-grid').count(),0);
      }
      console.log('PASS',width,'calendar break spacing');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
