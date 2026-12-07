// The Home Screen web app's own needs, in Chromium on file:// (no service worker; iOS's
// navigator.standalone stands in for display-mode, which Playwright cannot emulate): a
// launch with no hash opens on the last view (iOS always launches at start_url, "./");
// persistent storage asked for with stars; .ics through the share sheet on a phone; toast
// offers and Reload timetable; the one-time note that Safari's stars are not in the app.
// usage: node tests/webapp.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const REPO = repo(process.argv[2] || process.env.REPO);
const BASE = pageUrl(REPO);
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const ready = async p => { await p.waitForFunction(() => document.body.classList.contains('ready')); await p.waitForTimeout(150); };
const view = p => p.evaluate(() => ({ scope: state.scope, layout: state.layout, orient: state.orient,
  day: state.day === 'all' ? 'all' : DATA.days[state.day].date, q: state.q, aq: state.aq, hash: location.hash,
  saved: localStorage.getItem('aip2026-last-view'), dlg: eventDialog.open }));

(async () => {
  const b = await chromium.launch();
  const ctx = async (init, opts = {}) => {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', ...opts });
    if (init) await c.addInitScript(init);
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.errs = errs;
    return [c, p];
  };
  try {
    // 1. Outside the congress: the view written last comes back whole, day included, but
    // not its search or the talk that was open.
    {
      const [c, p] = await ctx();
      const out = BASE + '?now=2026-11-30T10:00';
      await p.goto(out + '#layout=calendar&day=2026-12-09&q=laser&streams=aip,anzcop');
      await ready(p);
      let v = await view(p);
      ok(v.saved && !/(^|&)q=/.test(v.saved) && /layout=calendar/.test(v.saved), 'saved view drops q: ' + v.saved);
      await p.goto(out);   // a cold launch at start_url
      await ready(p);
      v = await view(p);
      ok(v.layout === 'calendar' && v.day === '2026-12-09' && v.scope === 'program', 'hashless launch outside the congress restores layout and day: ' + v.hash);
      ok(v.q === '' && !/(^|&)q=/.test(v.hash), 'search not restored');
      ok(/streams=aip%2Canzcop|streams=aip,anzcop/.test(v.hash), 'streams restored');
      // a followed talk link: its day is kept, the talk (and its open details) are not
      const tid = await p.evaluate(() => DATA.days[3].slots.find(s => s.cat !== 'poster' && s.talks.length).talks[0].id);
      await p.goto(out + '#t=' + tid); await ready(p);
      v = await view(p);
      ok(v.saved && !/(^|&)(t|s)=/.test(v.saved), 'saved view drops t: ' + v.saved);
      await p.goto(out); await ready(p);
      v = await view(p);
      ok(!/(^|&)(t|s)=/.test(v.hash) && !v.dlg && v.day === '2026-12-09', 'talk link not restored, its day is: ' + v.hash);
      // My agenda, vertical calendar
      await p.evaluate(() => localStorage.setItem('aip2026-last-view', 'view=agenda&layout=calendar&orient=v&day=all&q=x&s=s1&agenda=s1,s2'));
      await p.goto(out); await ready(p);
      v = await view(p);
      ok(v.scope === 'agenda' && v.layout === 'calendar' && v.orient === 'v' && v.day === 'all' && v.aq === '' && !/agenda=/.test(v.hash), 'saved My agenda week restored without its transient parts: ' + v.hash);
      ok(!p.errs.length, 'no page errors: ' + p.errs.join('; '));
      await c.close();
    }
    // 2. During the congress: the saved layout, but today, not the saved day.
    {
      const [c, p] = await ctx(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('aip2026-last-view', 'layout=calendar&day=2026-12-10'); } });
      await p.goto(BASE + '?now=2026-12-08T11:40'); await ready(p);
      const v = await view(p);
      ok(v.layout === 'calendar' && v.day === '2026-12-08', 'hashless launch during the congress keeps today: ' + v.day + ' ' + v.layout);
      await c.close();
    }
    // 3. An explicit hash wins whole.
    {
      const [c, p] = await ctx(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('aip2026-last-view', 'view=agenda&layout=calendar&orient=v&day=2026-12-10'); } });
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-09'); await ready(p);
      const v = await view(p);
      ok(v.scope === 'program' && v.layout === 'list' && v.day === '2026-12-09', 'explicit hash wins over the saved view: ' + JSON.stringify([v.scope, v.layout, v.day]));
      await c.close();
    }
    // 4. Storage kept from eviction: persist() asked once, after the first star (not at a
    // browser tab's launch), and at a Home Screen launch that holds stars.
    const stubPersist = () => {
      window.__persist = 0;
      if (navigator.storage) { navigator.storage.persisted = () => Promise.resolve(false); navigator.storage.persist = () => { window.__persist++; return Promise.resolve(true); }; }
    };
    {
      const [c, p] = await ctx(stubPersist);
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      ok(await p.evaluate(() => window.__persist) === 0, 'no persist() at launch in a tab without stars');
      await p.locator('#agenda button.star[data-sstar]').first().click();
      await p.waitForTimeout(100);
      await p.locator('#agenda button.star[data-sstar]').nth(1).click();
      await p.waitForTimeout(100);
      ok(await p.evaluate(() => window.__persist) === 1, 'persist() once after stars are saved: ' + await p.evaluate(() => window.__persist));
      await c.close();
    }
    {
      // (display-mode cannot be emulated: iOS's own navigator.standalone stands in for it)
      const [c, p] = await ctx(() => { Object.defineProperty(navigator, 'standalone', { value: true }); window.__persist = 0;
        navigator.storage.persisted = () => Promise.resolve(false); navigator.storage.persist = () => { window.__persist++; return Promise.resolve(true); }; });
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      ok(await p.evaluate(() => window.__persist) === 0, 'no persist() at a Home Screen launch without stars');
      await p.evaluate(() => localStorage.setItem('aip2026-stars', JSON.stringify([DATA.days[2].slots[0].id])));
      await p.reload(); await ready(p);
      ok(await p.evaluate(() => window.__persist) === 1, 'persist() at a Home Screen launch with stars');
      await c.close();
    }
    // 5. .ics on a phone goes to the share sheet when files can be shared; a refusal falls
    // back to the download (and the text, open), said as what to do if nothing came, not
    // "Saved"; a cancel says nothing and clears what was said before; a desktop downloads.
    const stubShare = () => {
      window.__shares = [];
      navigator.canShare = d => !!(d && d.files && d.files.length);
      navigator.share = d => { window.__shares.push(d.files[0].name + '|' + d.files[0].type); return window.__shareFail ? Promise.reject(new DOMException('no', window.__shareFail)) : Promise.resolve(); };
    };
    const ics = async p => p.evaluate(async () => { await downloadIcs(); return { shares: window.__shares, say: document.getElementById('exportStatus').textContent,
      note: !document.getElementById('icsNote').hidden, open: document.getElementById('icsNote').open }; });
    {
      const [c, p] = await ctx(stubShare, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      ok(await p.evaluate(() => matchMedia('(pointer: coarse)').matches), 'phone context has a coarse pointer');
      let r = await ics(p);
      ok(r.shares.join() === 'aip-congress-2026-my-agenda.ics|text/calendar' && /^Shared /.test(r.say) && !r.note, 'phone: .ics shared as a file: ' + JSON.stringify(r));
      await p.evaluate(() => { window.__shares = []; window.__shareFail = 'AbortError'; document.getElementById('exportStatus').textContent = 'before'; });
      const dl = []; p.on('download', d => dl.push(d.suggestedFilename()));
      r = await ics(p); await p.waitForTimeout(300);
      ok(r.shares.length === 1 && r.say === '' && !dl.length, 'phone: a cancelled share is silent, nothing left said: ' + JSON.stringify(r));
      await p.evaluate(() => { window.__shares = []; window.__shareFail = 'NotAllowedError'; });
      r = await ics(p); await p.waitForTimeout(500);
      ok(r.shares.length === 1 && /^The share sheet didn’t open/.test(r.say) && !/Saved/.test(r.say) && r.note && r.open && dl.join() === 'aip-congress-2026-my-agenda.ics', 'phone: a refused share falls back to the download and the open text: ' + JSON.stringify(r) + ' ' + dl);
      await c.close();
    }
    {
      const [c, p] = await ctx(stubShare);
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      const dl = []; p.on('download', d => dl.push(d.suggestedFilename()));
      const r = await ics(p); await p.waitForTimeout(500);
      ok(!r.shares.length && /^Saved /.test(r.say) && dl.length === 1, 'desktop: plain download, no share: ' + JSON.stringify(r));
      await c.close();
    }
    // 6. A toast with an offer is pressable and runs it; Reload timetable shows in a Home
    // Screen app only (the update toast itself needs a served worker: not on file://).
    {
      const [c, p] = await ctx(() => { Object.defineProperty(navigator, 'standalone', { value: true }); localStorage.setItem('aip2026-app-stars-tip', '1'); }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      await p.evaluate(() => toast('Timetable updated', { label: 'Reload', run: () => { window.__ran = 1; } }));
      await p.locator('#toast .toast-go').tap();
      ok(await p.evaluate(() => window.__ran === 1 && !document.getElementById('toast').classList.contains('show')), 'toast offer runs and the toast goes');
      await p.evaluate(() => toast('Plain'));
      ok(await p.evaluate(() => !document.querySelector('#toast button') && getComputedStyle(document.getElementById('toast')).pointerEvents === 'none'), 'a plain toast has no buttons and lets presses through');
      await p.locator('#displayBtn').tap();
      ok(await p.locator('#dsReload').isVisible(), 'Reload timetable shown in the Home Screen app');
      await c.close();
    }
    {
      const [c, p] = await ctx();
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      await p.locator('#displayBtn').click();
      await p.waitForTimeout(300);
      ok(await p.evaluate(() => getComputedStyle(document.getElementById('dsReload')).display === 'none'), 'Reload timetable hidden in a browser tab');
      await c.close();
    }
    // 7. The Home Screen app without stars says once that Safari's stars are not here, and
    // its Move opens the Move dialog; never again after, and never in a browser tab.
    {
      const [c, p] = await ctx(() => Object.defineProperty(navigator, 'standalone', { value: true }), { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p);
      await p.waitForSelector('#toast.show .toast-go', { timeout: 4000 }).catch(() => {});
      ok(/Safari/.test(await p.locator('#toast').textContent()) && await p.locator('#toast .toast-go').isVisible(), 'stars tip shown in the Home Screen app');
      await p.locator('#toast .toast-go').tap();
      ok(await p.evaluate(() => moveDialog.open), 'its Move opens the Move dialog');
      await p.reload(); await ready(p); await p.waitForTimeout(2200);
      ok(!/Safari/.test(await p.locator('#toast').textContent() || '') || !(await p.evaluate(() => document.getElementById('toast').classList.contains('show'))), 'stars tip not shown twice');
      await c.close();
    }
    {
      const [c, p] = await ctx();
      await p.goto(BASE + '?now=2026-11-30T10:00#day=2026-12-08'); await ready(p); await p.waitForTimeout(2200);
      ok(!/Safari/.test(await p.locator('#toast').textContent() || ''), 'no stars tip in a browser tab');
      await c.close();
    }
  } finally { await b.close(); }
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
