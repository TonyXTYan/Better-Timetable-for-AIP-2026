// Switch through the real controls: Auto on phones, explicit Morph/Fade,
// reduced motion, and a rapid reversal. Measure frame timing separately.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
(async () => {
  const wk = process.env.AIP_PHONE_WEBKIT === '1';
  const browser = await (wk ? webkit : chromium).launch(!wk && process.env.AIP_CHROME ? { executablePath:process.env.AIP_CHROME } : {});
  try {
    const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40&txprof=1';
    for (const [name, width, day, vx, motion] of [
      ['phone Sessions',390,'2026-12-08','','no-preference'],
      ['phone Talks',390,'2026-12-08','','no-preference'],
      ['phone All week',390,'all','','no-preference'],
      ['explicit Morph',390,'all','morph','no-preference'],
      ['explicit Fade',390,'2026-12-08','fade','no-preference'],
      ['desktop',1280,'2026-12-08','','no-preference'],
      ['desktop All week',1280,'all','','no-preference'],
      ['Reduce',390,'2026-12-08','','reduce']
    ]) {
      const context = await browser.newContext({viewport:{width,height:844}, isMobile:width===390, hasTouch:width===390, reducedMotion:motion});
      if (vx) await context.addInitScript(vx=>localStorage.setItem('aip2026-display', JSON.stringify({vx})), vx);
      const page = await context.newPage(), errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      await page.goto(url + '#day=' + day + '&layout=calendar&orient=h');
      await page.waitForFunction(() => document.body.classList.contains('ready'));
      const settle = () => page.waitForFunction(() => !viewTx && !document.documentElement.hasAttribute('data-view-tx'));
      if (name==='phone Talks') {
        await page.locator('#programLevel [data-level=talks]').click();
        await page.waitForFunction(() => state.programTalks);
        await settle();
      }
      const click = async (to) => {
        await page.locator('#programOrient [data-orient='+to+']').click();
        await page.waitForFunction(to => state.orient === to, to);
        await settle();
        const view = await page.evaluate(() => ({
          day: state.day === "all" ? "all" : DATA.days[state.day].date,
          log: window.__txprof.filter(x=>x.pair?.startsWith('orient:')).at(-1),
          named: [...document.querySelectorAll('#agenda [style*="view-transition-name"]')].filter(e=>e.style.viewTransitionName && e.style.viewTransitionName!=='none').length
        }));
        assert.equal(view.day, day);
        assert.equal(view.named, 0);
        return view.log;
      };
      for(const to of ['v','h']){
        const rec = await click(to);
        if(motion==='reduce') assert.equal(rec.kind,'reduced');
        else if(vx==='fade' || name==='phone Talks' || (day==='all' && !vx)) {
          assert.equal(rec.level,'fade only');assert.ok(!rec.vt);
        } else if(rec.vt && rec.oldNamed != null) {
          assert.ok(rec.oldNamed <= (width===390?14:32));
        }
      }
      await page.evaluate(async ()=>{
        const b = to => document.querySelector('#programOrient [data-orient='+to+']');
        b('v').click();
        // During the outgoing switch, another tap must leave the requested new mode.
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        b('h').click();
      });
      await page.waitForFunction(() => state.orient === 'h');
      await settle();
      assert.deepEqual(errors, []);
      console.log('PASS',name);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
