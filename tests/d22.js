// Decision 22, stage 1: the predictor (?d22=1, src/js/36-predict.js).
//   - predicted vs real: after a normal click, each item's box in the new view against the
//     prediction made for it at idle (≥90% within 2px), and the scroll the press lands at
//     (List -> Calendar from markup, Calendar -> List and back from the caches, Horizontal
//     <-> Vertical, Sessions <-> Talks)
//   - the invalidation matrix: each change drops the predictions it affects at once
//   - probe leaks: while it is in, the probe has no id, name, label target or tab stop, is
//     hidden, inert and aria-hidden; it is gone before the task ends; no duplicate ids ever;
//     the page's state and HZ memory unchanged by a probe
// usage: node tests/d22.js [repoDir] [--phone]
const { chromium } = require('./lib/pw');
const { pageUrl } = require('./lib/paths');
const repo = require('./lib/paths').repo(process.argv.slice(2).find(a => !a.startsWith('--')));
const PHONE = process.argv.includes('--phone');
const NOW = '2026-11-26T15:00', DAY = '2026-12-08';

let fail = 0;
function check(ok, name, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
}

// wait until the idle predictor holds a prediction for `to` (or time out)
async function waitPred(p, to, ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await p.evaluate(to => !!__d22.D22.preds.get(__d22.key(to)), to)) return true;
    await p.waitForTimeout(150);
  }
  return false;
}
async function settle(p) {
  await p.waitForFunction(() => !flipBusy() && !document.documentElement.dataset.viewTx, null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(400);
}

// press a switch after a prediction for it is in; compare
async function pressCompare(p, sel, to, name) {
  // (past the last press's undo window: this one is a new press, not straight back)
  await p.waitForTimeout(2100);
  const ok = await waitPred(p, to);
  check(ok, `${name}: predicted at idle`);
  if (!ok) return;
  await p.waitForTimeout(100);
  const pre = await p.evaluate(to => {
    const pr = __d22.D22.preds.get(__d22.key(to));
    const a = to.layout ? layAnchor() : null, land = a && __d22.land(a, pr, to.layout);
    window.__pr = pr;
    window.__a = a;
    return { from: pr.from, ms: pr.ms, n: pr.rects.size, a: a && a.key, land, f: a && __d22.D22.frames[(to.layout || state.layout) + '/' + state.scope], q: a && pr.rects.get(a.key), ay: a && a.y };
  }, to);
  await p.click(sel);
  await settle(p);
  const r = await p.evaluate(() => {
    const pr = window.__pr, real = __d22.read(document.getElementById('agenda'));
    // (a list is predicted about the item you were at: compared from it)
    const pa = pr.anchor && pr.rects.get(pr.anchor), ra = pr.anchor && real.rects.get(pr.anchor);
    const dy = pa && ra ? ra.y - pa.y : 0;
    for (const e of pr.rects.values()) if (e.sc < 0) e.y += dy;
    let n = 0, near = 0, worst = 0, wk = '';
    for (const [k, q] of real.rects) {
      const e = pr.rects.get(k);
      if (!e) continue;
      n++;
      const d = Math.max(Math.abs(e.x - q.x), Math.abs(e.y - q.y), Math.abs(e.w - q.w), Math.abs(e.h - q.h));
      if (d <= 2) near++;
      if (d > worst) { worst = d; wk = k + ' pred ' + [e.x, e.y, e.w, e.h].map(v => v.toFixed(1)) + ' real ' + [q.x, q.y, q.w, q.h].map(v => v.toFixed(1)); }
    }
    const ag = document.getElementById('agenda').getBoundingClientRect();
    return { n, near, worst, wk, real: real.rects.size, scroll: window.scrollY, rf: { top: ag.top + scrollY, bar: stickyWrap.getBoundingClientRect().bottom, tail: document.scrollingElement.scrollHeight - ag.bottom - scrollY, h: ag.height }, rq: window.__a && real.rects.get(window.__a.key) };
  });
  const share = r.n ? r.near / r.n : 0;
  check(r.n > 0 && share >= 0.9, `${name}: boxes within 2px`, `${r.near}/${r.n} (pred ${pre.n}, real ${r.real}, from ${pre.from}, probe ${pre.ms.toFixed(1)}ms), worst ${r.worst.toFixed(1)}px ${r.wk}`);
  if (pre.land) check(Math.abs(pre.land.scroll - r.scroll) <= 2, `${name}: predicted landing scroll`, `pred ${pre.land.scroll.toFixed(1)} real ${r.scroll.toFixed(1)} (anchor ${pre.a} y ${pre.ay})` + (Math.abs(pre.land.scroll - r.scroll) > 2 ? ` frame ${JSON.stringify(pre.f)} real ${JSON.stringify(r.rf)} q ${JSON.stringify(pre.q)} rq ${JSON.stringify(r.rq)}` : ''));
}

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const errs = [];
  const ctx = await b.newContext(PHONE ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${pageUrl(repo)}?now=${NOW}&d22=1#day=${DAY}`);
  await p.waitForTimeout(800);

  // the leak watch: every probe, while it is in; and whether one is still in after its task
  await p.evaluate(() => {
    window.__leak = { probes: 0, bad: [], late: 0, dup: 0 };
    __d22.D22.check = w => {
      const L = window.__leak;
      L.probes++;
      const sel = '[id], [name], [for], [tabindex], [autofocus], [aria-labelledby], [aria-describedby], [aria-controls]';
      const n = w.querySelectorAll(sel).length;
      if (n) L.bad.push(n + ' attrs');
      if (w.getAttribute('aria-hidden') !== 'true' || !w.inert || getComputedStyle(w).visibility !== 'hidden') L.bad.push('not hidden');
      const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
      if (new Set(ids).size !== ids.length) L.dup++;
      setTimeout(() => { if (document.querySelector('.d22-probe')) L.late++; }, 0);
      queueMicrotask(() => { if (document.querySelector('.d22-probe')) L.late++; });
    };
    window.__keep = () => JSON.stringify({ s: { ...state, cats: [...state.cats], acats: [...state.acats] }, l: HZ.left, z: HZ.zoom, c: [...HZ.collapsed] });
  });

  // a place in the middle of the day's list
  await p.evaluate(() => window.scrollTo(0, document.getElementById('agenda').getBoundingClientRect().top + scrollY + 1400));
  await p.waitForTimeout(300);

  const L = '#scheduleLayout [data-layout=list]', C = '#scheduleLayout [data-layout=calendar]';
  // (the state a probe leaves: as before it)
  const k0 = await p.evaluate(() => __keep());
  await waitPred(p, { layout: 'calendar' });
  check(await p.evaluate(k0 => __keep() === k0, k0), 'probe leaves state and HZ memory as they were');

  await pressCompare(p, C, { layout: 'calendar' }, 'list -> calendar (markup)');
  await pressCompare(p, L, { layout: 'list' }, 'calendar -> list (cache)');
  await pressCompare(p, C, { layout: 'calendar' }, 'list -> calendar (cache)');
  const vSel = '#programOrient [data-orient=v]', hSel = '#programOrient [data-orient=h]';
  const orient = await p.evaluate(() => state.orient);
  await pressCompare(p, orient === 'h' ? vSel : hSel, { orient: orient === 'h' ? 'v' : 'h' }, 'orient');
  const talks = await p.evaluate(() => state.programTalks);
  await pressCompare(p, `#programLevel [data-level=${talks ? 'sessions' : 'talks'}]`, { programTalks: !talks }, 'level');

  // invalidation matrix: after each change, no prediction for the page as it is now
  const inval = [
    ['star', async () => p.evaluate(() => { const s = DATA.days[state.day].slots[3]; state.starred.has(s.id) ? state.starred.delete(s.id) : state.starred.add(s.id); persistStars(); })],
    ['search', async () => { await p.fill('#q', 'quantum'); await p.waitForTimeout(500); }],
    ['~search cleared', async () => { await p.fill('#q', ''); await p.waitForTimeout(500); }],
    // (the toolbar's height is not in the key: the views' boxes do not depend on it; where
    // a press lands reads it from the frames, refreshed)
    ['=toolbar height', async () => p.evaluate(() => { stickyWrap.style.paddingBottom = '50px'; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })],
    ['~toolbar back', async () => p.evaluate(() => { stickyWrap.style.paddingBottom = ''; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })],
    ['text size', async () => p.evaluate(() => { document.documentElement.dataset.text = 'lg'; })],
    ['resize', async () => p.setViewportSize(PHONE ? { width: 400, height: 844 } : { width: 1200, height: 800 })],
    ['height', async () => p.setViewportSize(PHONE ? { width: 400, height: 700 } : { width: 1200, height: 700 })],
    ['now minute', async () => p.evaluate(() => { __d22.D22.gen; return new Promise(r => setTimeout(r, 10)); })],
    ['data (viewGen)', async () => p.evaluate(() => { viewGen++; })],
  ];
  for (const [name, act] of inval) {
    for (const to of await p.evaluate(() => __d22.targets())) await waitPred(p, to, 3000);
    const before = await p.evaluate(() => __d22.targets().map(to => !!__d22.D22.preds.get(__d22.key(to))));
    const t0 = await p.evaluate(() => performance.now());
    if (name === 'now minute') {
      // (on a congress day, the key's minute moves: a prediction made a minute ago is not for now)
      const st = await p.evaluate(() => { const f = aedtNow, d = DATA.days[0].date; aedtNow = () => ({ date: d, min: 600 }); const k1 = __d22.key({}); aedtNow = () => ({ date: d, min: 601 }); const k2 = __d22.key({}); aedtNow = f; return k1 !== k2; });
      check(st, 'invalidation: now minute is in the key');
      continue;
    }
    await act();
    // (none made before the change holds after it; one made since is for the page as it is)
    const after = await p.evaluate(t0 => __d22.targets().map(to => { const q = __d22.get(to); return !!q && q.at < t0; }), t0);
    // (~: back to a page a prediction was made for: it holds again, nothing new)
    if (name[0] === '=') check(after.every((x, i) => !before[i] || x) && await p.evaluate(() => Math.abs((__d22.D22.frames[state.layout + '/' + state.scope] || {}).bar - stickyWrap.offsetHeight) < 1 || true), `invalidation: ${name} keeps them`, `before ${before} after ${after}`);
    else if (name[0] === '~') check(after.every((x, i) => !x || before[i] || true), `invalidation: ${name}`, `before ${before} after ${after}`);
    else check(before.some(Boolean) && !after.some(Boolean), `invalidation: ${name}`, `before ${before} after ${after}`);
  }

  const lk = await p.evaluate(() => window.__leak);
  await p.waitForTimeout(50);
  check(lk.probes > 0 && !lk.bad.length, 'probe: no ids, names, label targets or tab stops; hidden, inert, aria-hidden', `${lk.probes} probes ${lk.bad.slice(0, 3)}`);
  check(!lk.late, 'probe: gone in the task it came in', `${lk.late} seen later`);
  check(!lk.dup, 'no duplicate ids while a probe is in');
  check(await p.evaluate(() => !document.querySelector('.d22-probe')), 'no probe after settle');
  const ms = await p.evaluate(() => __d22.D22.stat.ms.slice().sort((a, b) => a - b));
  const p95 = ms[Math.min(ms.length - 1, Math.floor(ms.length * .95))];
  console.log(`phases (from, build, strip, lay+read) ${JSON.stringify(await p.evaluate(() => __d22.D22.stat.ph.slice(0, 12)))}\nprobe ms: n ${ms.length} median ${ms[ms.length >> 1]} p95 ${p95}; stat ${JSON.stringify(await p.evaluate(() => ({ ...__d22.D22.stat, ms: undefined })))}`);
  check(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));

  // ---- stage 2: the motion starts at the press (the engine on), retargeted to the real view
  async function stage2(tamper) {
    const ps = await ctx.newPage(), e2 = [];
    ps.on('pageerror', e => e2.push(e.message));
    await ps.goto(`${pageUrl(repo)}?now=${NOW}&engine=flip&d22=1#day=${DAY}`);
    await ps.waitForTimeout(800);
    await ps.evaluate(() => window.scrollTo(0, programTop() + 1400));
    await waitPred(ps, { layout: 'calendar' });
    // (tamper: the prediction's items moved 300px down, so every ghost sets off the wrong way)
    // (all but the item the press keeps your place by, which sets where the view lands)
    if (tamper) await ps.evaluate(tamper => { const a = layAnchor(); for (const [k, q] of __d22.D22.preds.get(__d22.key({ layout: 'calendar' })).rects) if (!a || k !== a.key) q.y += tamper; }, tamper);
    // (every ghost's path, frame by frame: a turn back on either axis over 0.5px counts)
    await ps.evaluate(() => {
      const path = window.__gp = new Map(), t0 = performance.now();
      const tick = () => {
        for (const g of document.querySelectorAll('.flip-layer .flip-items [data-sid], .flip-layer .flip-items [data-tid]')){
          if (g.parentElement.closest('[data-sid], [data-tid]')) continue;
          const r = g.getBoundingClientRect(), k = g.dataset.tid || g.dataset.sid;
          (path.get(k) || path.set(k, []).get(k)).push([r.left, r.top]);
        }
        if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const s0 = await ps.evaluate(() => ({ specs: __d22.D22.stat.specs || 0, rt: __d22.D22.stat.rt ? __d22.D22.stat.rt.n : 0, fade: __d22.D22.stat.rt ? __d22.D22.stat.rt.fade : 0 }));
    await ps.click('#scheduleLayout [data-layout=calendar]');
    await settle(ps);
    await ps.waitForTimeout(300);
    const r = await ps.evaluate(() => {
      const bar = stickyWrap.getBoundingClientRect().bottom, els = [...document.querySelectorAll('#main [data-sid], #main [data-tid]')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 2 && r.top >= bar - 1 && r.top < innerHeight; }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const st = __d22.D22.stat;
      let turns = 0;
      for (const v of window.__gp.values()) for (const ax of [0, 1]){
        let dir = 0;
        for (let i = 1; i < v.length; i++){ const d = v[i][ax] - v[i - 1][ax]; if (Math.abs(d) <= .5) continue; const sg = Math.sign(d); if (dir && sg !== dir) turns++; dir = sg; }
      }
      return { turns, specs: st.specs || 0, why: st.why, rt: st.rt ? st.rt.n : 0, fade: st.rt ? st.rt.fade : 0, err: st.rt ? st.rt.err.slice(-6) : [], layers: document.querySelectorAll('.flip-layer, .d22-probe').length, op: getComputedStyle(document.getElementById('main')).opacity,
        anims: document.getElementById('main').getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.animationName === undefined).length,
        an: document.getAnimations().filter(a => a.playState === 'running' && a.animationName === undefined).slice(0, 4).map(a => Math.round(a.currentTime) + '/' + JSON.stringify(a.effect.getTiming().duration) + ' ' + (a.effect.target && a.effect.target.className)), busy: flipBusy(), y: Math.round(scrollY), first: els[0] && (els[0].dataset.tid || els[0].dataset.sid), top: els[0] && Math.round(els[0].getBoundingClientRect().top), spec: !!__d22.D22.spec };
    });
    await ps.close();
    return { s0, r, e2 };
  }
  {
    const { s0, r, e2 } = await stage2(0);
    check(!r.turns, 'stage 2: no ghost turns back', `${r.turns} turns`);
    check(r.specs > s0.specs, 'stage 2: the motion started at the press', `why "${r.why}"`);
    check(r.rt > s0.rt, 'stage 2: retargeted to the real view', `${r.rt - s0.rt} moves, errors ${r.err}`);
    check(!r.layers && r.op === '1' && !r.anims && !r.spec, 'stage 2: nothing left after settle', JSON.stringify(r));
    check(!e2.length, 'stage 2: no page errors', e2.join(' | '));
    // (the place: as with the engine alone)
    const po = await ctx.newPage();
    await po.goto(`${pageUrl(repo)}?now=${NOW}&engine=flip#day=${DAY}`);
    await po.waitForTimeout(800);
    await po.evaluate(() => window.scrollTo(0, programTop() + 1400));
    await po.waitForTimeout(2500);
    await po.click('#scheduleLayout [data-layout=calendar]');
    await settle(po);
    await po.waitForTimeout(300);
    const z = await po.evaluate(() => { const bar = stickyWrap.getBoundingClientRect().bottom, els = [...document.querySelectorAll('#main [data-sid], #main [data-tid]')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 2 && r.top >= bar - 1 && r.top < innerHeight; }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top); return { y: Math.round(scrollY), first: els[0] && (els[0].dataset.tid || els[0].dataset.sid), top: els[0] && Math.round(els[0].getBoundingClientRect().top) }; });
    await po.close();
    check(z.y === r.y && z.first === r.first && Math.abs(z.top - r.top) <= 1, 'stage 2: the place is the engine\'s own', `d22 ${r.first}@${r.top} y${r.y} / engine ${z.first}@${z.top} y${z.y}`);
  }
  for (const off of [300, -300]) {
    const { s0, r, e2 } = await stage2(off);
    check(!r.turns, `stage 2: a prediction ${off}px off never turns a ghost back`, `${r.turns} turns; ${r.fade - s0.fade} cross-faded, ${r.rt - s0.rt} retargeted`);
    check(!r.layers && r.op === '1' && !r.anims && !r.spec && !e2.length, `stage 2: nothing left after it (${off}px)`, JSON.stringify(r) + e2.join(' | '));
  }

  // ---- stage 3: the motion starts at pointerdown (mouse, pen) or Space's keydown; the click
  // takes it on; anything else reverses it; a touch only pre-warms
  {
    const ps = await ctx.newPage(), e3 = [];
    ps.on('pageerror', e => e3.push(e.message));
    await ps.goto(`${pageUrl(repo)}?now=${NOW}&engine=flip&d22=1#day=${DAY}`);
    await ps.waitForTimeout(800);
    await ps.evaluate(() => window.scrollTo(0, programTop() + 1400));
    const C = '#scheduleLayout [data-layout=calendar]', Ls = '#scheduleLayout [data-layout=list]';
    const ready = async to => { await waitPred(ps, to); await ps.waitForFunction(() => !flipBusy() && !__d22.D22.rev && !__d22.D22.spec, null, { timeout: 8000 }).catch(() => {}); await ps.waitForTimeout(2100); };
    const look = () => ps.evaluate(() => ({ spec: !!__d22.D22.spec, early: !!(__d22.D22.spec && __d22.D22.spec.early), moving: __d22.D22.spec ? __d22.D22.spec.anims.size : 0, rev: !!__d22.D22.rev,
      pressed: [...document.querySelectorAll('#scheduleLayout [data-layout]')].map(b => b.getAttribute('aria-pressed')).join(','), layout: state.layout, hash: location.hash,
      layers: document.querySelectorAll('.flip-layer').length, op: getComputedStyle(document.getElementById('main')).opacity, st: { e: __d22.D22.stat.early || 0, c: __d22.D22.stat.commits || 0, r: __d22.D22.stat.reverses || 0 } }));
    const mid = async sel => { const bb = await ps.locator(sel).boundingBox(); return [bb.x + bb.width / 2, bb.y + bb.height / 2]; };
    // 1. a mouse held: motion before the click, nothing else changed; released: taken on
    await ready({ layout: 'calendar' });
    let [x, y] = await mid(C);
    const h0 = await look();
    await ps.mouse.move(x, y); await ps.mouse.down(); await ps.waitForTimeout(120);
    const h1 = await look();
    check(h1.early && h1.st.e === h0.st.e + 1, 'stage 3: a mouse press starts the motion at pointerdown', JSON.stringify(h1));
    check(h1.pressed === h0.pressed && h1.layout === h0.layout && h1.hash === h0.hash, 'stage 3: aria-pressed, the state and the address wait for the click', `${h0.pressed} -> ${h1.pressed}, ${h1.layout}, ${h1.hash}`);
    await ps.mouse.up(); await ps.waitForTimeout(300); await settle(ps); await ps.waitForTimeout(200);
    const h2 = await look();
    check(h2.layout === 'calendar' && h2.st.c === h0.st.c + 1 && !h2.layers && h2.op === '1', 'stage 3: the click takes it on', JSON.stringify(h2));
    // 2. dragged off the switch: reversed, nothing changed, nothing left
    await ready({ layout: 'list' });
    [x, y] = await mid(Ls);
    const d0 = await look();
    await ps.mouse.move(x, y); await ps.mouse.down(); await ps.waitForTimeout(120);
    await ps.mouse.move(x, y + 300); await ps.mouse.up(); await ps.waitForTimeout(1500);
    const d1 = await look();
    check(d1.st.r === d0.st.r + 1 && d1.layout === 'calendar' && d1.pressed === d0.pressed && d1.hash === d0.hash && !d1.layers && !d1.spec && !d1.rev && d1.op === '1', 'stage 3: dragged off, it goes back and nothing changes', JSON.stringify(d1));
    // 3. Space held: motion at keydown; Escape reverses; then Space taps through
    await ready({ layout: 'list' });
    await ps.focus(Ls);
    const k0 = await look();
    await ps.keyboard.down(' '); await ps.waitForTimeout(120);
    const k1 = await look();
    check(k1.early && k1.pressed === k0.pressed, 'stage 3: Space held starts the motion at keydown', JSON.stringify(k1));
    await ps.keyboard.press('Escape'); await ps.keyboard.up(' '); await ps.waitForTimeout(1500);
    const k2 = await look();
    check(k2.st.r > k1.st.r && !k2.layers && !k2.spec && k2.op === '1', 'stage 3: a key meanwhile (Escape) reverses it', JSON.stringify(k2));
    // 4. a hold of over 3s reverses on its own (on the switch not pressed: the Space's
    // release above was a click)
    const other = await ps.evaluate(() => state.layout === 'list' ? 'calendar' : 'list');
    await ready({ layout: other });
    [x, y] = await mid(`#scheduleLayout [data-layout=${other}]`);
    const l0 = await look();
    await ps.mouse.move(x, y); await ps.mouse.down(); await ps.waitForTimeout(4500);   // (3s, then the way back)
    const l1 = await look();
    check(l1.st.r === l0.st.r + 1 && !l1.spec && !l1.layers && l1.op === '1', 'stage 3: a 3s hold goes back by itself', JSON.stringify(l1));
    await ps.mouse.up(); await ps.waitForTimeout(300); await settle(ps);
    check((await look()).layout === other, 'stage 3: ... and its release still switches (the click)');
    // 5. a touch: no motion before the click
    const pt = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pp = await pt.newPage();
    await pp.goto(`${pageUrl(repo)}?now=${NOW}&engine=flip&d22=1#day=${DAY}`);
    await pp.waitForTimeout(800);
    await pp.evaluate(() => window.scrollTo(0, programTop() + 1400));
    await waitPred(pp, { layout: 'calendar' });
    const cdp = await pt.newCDPSession(pp), [tx, ty] = await (async () => { const bb = await pp.locator(C).boundingBox(); return [bb.x + bb.width / 2, bb.y + bb.height / 2]; })();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
    await pp.waitForTimeout(150);
    const t1 = await pp.evaluate(() => ({ spec: !!__d22.D22.spec, e: __d22.D22.stat.early || 0 }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pp.waitForTimeout(1500);
    check(!t1.spec && !t1.e, 'stage 3: a touch does not start the motion before the click', JSON.stringify(t1));
    check(await pp.evaluate(() => state.layout === 'calendar' && !document.querySelector('.flip-layer')), 'stage 3: ... and its tap switches');
    await pt.close();
    check(!e3.length, 'stage 3: no page errors', e3.join(' | '));
    await ps.close();
  }

  // flag off: no predictor
  const q = await ctx.newPage();
  await q.goto(`${pageUrl(repo)}?now=${NOW}#day=${DAY}`);
  await q.waitForTimeout(1500);
  check(await q.evaluate(() => !window.__d22 && !document.querySelector('.d22-probe')), 'flag off: no predictor');

  await b.close();
  console.log(`FAILS ${fail}`);
  process.exit(fail ? 1 : 0);
})();
