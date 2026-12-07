// The Add to Home Screen tip for iPhone and iPad browsers, in Chromium on file:// with an
// iPhone user agent (isMobile, hasTouch): iosBrowser() against a table of real user agents;
// the one-time toast after the first star or on the second visit, never after the congress
// or in the Home Screen app (navigator.standalone stands in for display-mode); the Tips
// list's Home Screen line on iOS browsers only.
// usage: node tests/a2hs.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const REPO = repo(process.argv[2] || process.env.REPO);
const BASE = pageUrl(REPO);
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const ready = async p => { await p.waitForFunction(() => document.body.classList.contains('ready')); await p.waitForTimeout(150); };

const IPHONE_18 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// [ua, platform, maxTouchPoints, standalone, expected, what]
const UAS = [
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', 'iPhone', 5, false, true, 'iPhone Safari iOS 17'],
  [IPHONE_18, 'iPhone', 5, false, true, 'iPhone Safari iOS 18'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 'iPhone', 5, false, true, 'iPhone Safari iOS 26 (frozen OS 18_6)'],
  ['Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1', 'iPod', 5, false, true, 'iPod Safari'],
  ['Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', 'iPad', 5, false, true, 'iPad Safari mobile UA'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', 'MacIntel', 5, false, true, 'iPad Safari desktop-class UA, 5 touch points'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', 'MacIntel', 0, false, false, 'Mac Safari, no touch'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/137.0.7151.79 Mobile/15E148 Safari/604.1', 'iPhone', 5, false, false, 'Chrome iOS 18'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1', 'iPhone', 5, false, true, 'Chrome iOS 26'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/143.0 Mobile/15E148 Safari/605.1.15', 'iPhone', 5, false, true, 'Firefox iOS 26'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/124.0.2478.50 Mobile/15E148 Safari/605.1.15', 'iPhone', 5, false, false, 'Edge iOS 17'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 385.0.0.25.80 (iPhone15,2; iOS 18_5; en_AU; en; scale=3.00; 1179x2556; 744288542)', 'iPhone', 5, false, false, 'Instagram in-app'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 [FBAN/FBIOS;FBAV/512.0.0.42.106;FBBV/730000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBCR/;FBID/phone;FBLC/en_AU;FBOP/80]', 'iPhone', 5, false, false, 'Facebook in-app'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/376.0.773131034 Mobile/15E148 Safari/604.1', 'iPhone', 5, false, false, 'Google app'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x1800322c) NetType/WIFI Language/en', 'iPhone', 5, false, false, 'WeChat in-app'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', 'iPhone', 5, false, false, 'bare WKWebView'],
  [IPHONE_18, 'iPhone', 5, true, false, 'Home Screen app (standalone)'],
  ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36', 'Linux armv8l', 5, false, false, 'Android Chrome'],
  [DESKTOP, 'Linux x86_64', 0, false, false, 'desktop Chrome'],
];

(async () => {
  const b = await chromium.launch();
  const ctx = async (init, ua = IPHONE_18) => {
    const opts = ua === DESKTOP ? { viewport: { width: 1280, height: 800 }, userAgent: ua }
      : { viewport: { width: 390, height: 844 }, userAgent: ua, isMobile: true, hasTouch: true };
    const c = await b.newContext({ reducedMotion: 'reduce', ...opts });
    if (init) await c.addInitScript(init);
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.errs = errs;
    return [c, p];
  };
  const tipShown = p => p.evaluate(() => { const t = document.getElementById('toast'); return t.classList.contains('show') && /Home Screen/.test(t.textContent); });
  const waitTip = (p, ms) => p.waitForFunction(() => { const t = document.getElementById('toast'); return t.classList.contains('show') && /Home Screen/.test(t.textContent); }, null, { timeout: ms }).then(() => true, () => false);
  const DURING = BASE + '?now=2026-12-08T11:40#day=2026-12-08';
  try {
    // 1. iosBrowser() itself, against real user agents
    {
      const [c, p] = await ctx(null, DESKTOP);
      await p.goto(DURING); await ready(p);
      const got = await p.evaluate(rows => rows.map(r => iosBrowser(r[0], r[1], r[2], r[3])), UAS);
      UAS.forEach((r, i) => ok(got[i] === r[4], `iosBrowser ${r[5]}: ${got[i]}`));
      await c.close();
    }
    // 2. The first star brings the tip (with Move, as there are stars now), once; its Move
    // opens the Move dialog. Not again after a reload, which is the second visit.
    {
      const [c, p] = await ctx();
      await p.goto(DURING); await ready(p);
      ok(await p.evaluate(() => iosBrowser() && !document.getElementById('a2hsLine').hidden), 'iPhone UA: iosBrowser() and the Tips line shown');
      ok(!(await waitTip(p, 2600)), 'no tip on the first visit before a star');
      await p.locator('#agenda button.star[data-sstar]').first().tap();
      ok(!(await tipShown(p)), 'tip waits for the star feedback');
      ok(await waitTip(p, 3000), 'tip shown after the first star');
      const t = await p.evaluate(() => ({ text: document.getElementById('toast').textContent, go: !!document.querySelector('#toast .toast-go'), x: !!document.querySelector('#toast .toast-x'), flag: localStorage.getItem('aip2026-a2hs-tip') }));
      ok(/tap Share, then Add to Home Screen/.test(t.text) && /use Move/.test(t.text) && t.go && t.x && t.flag === '1', 'tip text with Move, dismiss, flag set: ' + JSON.stringify(t));
      await p.locator('#toast .toast-go').tap();
      ok(await p.evaluate(() => moveDialog.open && moveDialog.scrollTop === 0), 'its Move opens the Move dialog at Send from this device');
      await p.evaluate(() => moveDialog.close());
      await p.locator('#agenda button.star[data-sstar]').nth(1).tap();
      ok(!(await waitTip(p, 2500)), 'no tip after a second star');
      await p.reload(); await ready(p);
      ok(!(await waitTip(p, 3000)), 'not shown again after a reload');
      ok(!p.errs.length, 'no page errors: ' + p.errs.join('; '));
      await c.close();
    }
    // 3. The second visit brings it without a star: the dismiss button alone
    {
      const [c, p] = await ctx();
      await p.goto(DURING); await ready(p);
      ok(!(await waitTip(p, 2600)), 'first visit: no tip');
      await p.reload(); await ready(p);
      ok(await waitTip(p, 4000), 'second visit: tip shown');
      const t = await p.evaluate(() => ({ text: document.getElementById('toast').textContent, go: !!document.querySelector('#toast .toast-go'), x: !!document.querySelector('#toast .toast-x') }));
      ok(!/Move/.test(t.text) && !t.go && t.x, 'no stars: no Move, dismiss only: ' + JSON.stringify(t));
      await p.locator('#toast .toast-x').tap();
      ok(!(await tipShown(p)), 'dismissed');
      await p.reload(); await ready(p);
      ok(!(await waitTip(p, 3000)), 'third visit: not again');
      await c.close();
    }
    // 4. A star saved in an open dialog: the tip waits for the dialog to close
    {
      const [c, p] = await ctx();
      await p.goto(DURING); await ready(p);
      await p.evaluate(() => { openMoveDialog(null); state.starred.add(DATA.days[1].slots[0].id); persistStars(); });
      ok(!(await waitTip(p, 2500)), 'not over an open dialog');
      await p.evaluate(() => moveDialog.close());
      ok(await waitTip(p, 3000), 'shown once the dialog closes');
      await c.close();
    }
    // 5. After the congress: never (second visit and first star)
    {
      const [c, p] = await ctx();
      const after = BASE + '?now=2026-12-12T10:00#day=2026-12-08';
      await p.goto(after); await ready(p);
      await p.reload(); await ready(p);
      await p.locator('#agenda button.star[data-sstar]').first().tap();
      ok(!(await waitTip(p, 3500)), 'no tip after the congress');
      ok(await p.evaluate(() => localStorage.getItem('aip2026-a2hs-tip') === null), 'flag untouched after the congress');
      await c.close();
    }
    // 6. In the Home Screen app: no tip and no Tips line
    {
      const [c, p] = await ctx(() => { Object.defineProperty(navigator, 'standalone', { value: true }); localStorage.setItem('aip2026-app-stars-tip', '1'); });
      await p.goto(DURING); await ready(p);
      await p.reload(); await ready(p);
      await p.locator('#agenda button.star[data-sstar]').first().tap();
      ok(!(await waitTip(p, 3500)), 'no tip in the Home Screen app');
      ok(await p.evaluate(() => getComputedStyle(document.getElementById('a2hsLine')).display === 'none'), 'no Tips line in the Home Screen app');
      await c.close();
    }
    // 7. A desktop browser: no tip, no Tips line, no visit counting
    {
      const [c, p] = await ctx(null, DESKTOP);
      await p.goto(DURING); await ready(p);
      await p.reload(); await ready(p);
      await p.locator('#agenda button.star[data-sstar]').first().click();
      ok(!(await waitTip(p, 3500)), 'no tip on a desktop browser');
      ok(await p.evaluate(() => getComputedStyle(document.getElementById('a2hsLine')).display === 'none' && localStorage.getItem('aip2026-visits') === null), 'no Tips line or visit count on a desktop browser');
      await c.close();
    }
    // 8. On an iPhone, the Tips line is visible in the footer
    {
      const [c, p] = await ctx();
      await p.goto(DURING); await ready(p);
      const line = p.locator('#a2hsLine');
      await line.scrollIntoViewIfNeeded();
      ok(await line.isVisible() && /Add to Home Screen/.test(await line.textContent()), 'Tips line visible on iPhone');
      await c.close();
    }
  } finally { await b.close(); }
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
