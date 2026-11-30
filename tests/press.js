// Pointerdown highlight semantics (Step 6):
//   - aria-pressed does not change before click
//   - mouse press: pill starts on pointerdown, exactly 1 txprof record on click, not skipped
//   - drag-off reverts the pill and does not switch
//   - right, middle, and ctrl clicks do not move the pill
//   - touch tap switches normally; touch pointerdown does not speculate; swipe does not switch
//   - Enter, Space and arrow keys behave as before
//   - programmatic .click() with no pointer works
//   - double-click does not skip the animation
//   - a tap on a switch while a view transition takes its snapshots, where the screen still
//     shows the switch but the new view has it elsewhere (the toolbar no longer stuck), goes
//     to that switch (it once went to whatever the new view had there, and was lost)
// usage: node tests/press.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl } = require('./lib/paths');
const repo = require('./lib/paths').repo(process.argv[2]);
const NOW = '2026-11-26T15:00', DAY = '2026-12-08';

let fail = 0;
function check(ok, name, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
}

async function waitTxDone(p, n0) {
  const t = Date.now();
  while (Date.now() - t < 8000) {
    const recs = await p.evaluate(n0 => window.__txprof.slice(n0).filter(r => r.sw !== 'fold'), n0);
    if (recs.length && recs.every(r => r.end !== undefined)) return recs;
    await p.waitForTimeout(40);
  }
  return await p.evaluate(n0 => window.__txprof.slice(n0).filter(r => r.sw !== 'fold'), n0);
}

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const errs = [];

  // --- Desktop tests ---
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${pageUrl(repo)}?now=${NOW}&txprof=1#day=${DAY}`);
  await p.waitForTimeout(800);

  const calSel = '#scheduleLayout [data-layout=calendar]';
  const listSel = '#scheduleLayout [data-layout=list]';
  const calBox = await p.locator(calSel).boundingBox();
  const cx = calBox.x + calBox.width / 2, cy = calBox.y + calBox.height / 2;

  // 1. aria-pressed unchanged on pointerdown + speculative pill starts + 1 txprof record on click, not skipped
  let n0 = await p.evaluate(() => window.__txprof.length);
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.waitForTimeout(80);
  const duringHold = await p.evaluate(sel => {
    const btn = document.querySelector(sel), g = btn.parentElement;
    return {
      pressed: btn.getAttribute('aria-pressed'),
      layout: state.layout,
      spec: !!(g._segSpec && g._segSpec.on === btn),
      segOn: g._segOn === btn,
      recs: window.__txprof.length,
    };
  }, calSel);
  check(duringHold.pressed === 'false', 'aria-pressed unchanged before click', JSON.stringify(duringHold));
  check(duringHold.layout === 'list', 'state unchanged before click', JSON.stringify(duringHold));
  check(duringHold.spec && duringHold.segOn, 'speculative pill starts on pointerdown', JSON.stringify(duringHold));
  check(duringHold.recs === n0, 'no txprof record before click', JSON.stringify(duringHold));

  await p.mouse.up();
  const recs1 = await waitTxDone(p, n0);
  const after1 = await p.evaluate(() => ({ layout: state.layout, calPressed: document.querySelector('#scheduleLayout [data-layout=calendar]').getAttribute('aria-pressed') }));
  check(recs1.length === 1 && !recs1[0].skipped, 'single mouse gesture: 1 record, not skipped', `n=${recs1.length} skipped=${recs1[0]?.skipped}`);
  check(after1.layout === 'calendar' && after1.calPressed === 'true', 'click commits view and aria-pressed', JSON.stringify(after1));
  await p.waitForTimeout(400);

  // 2. Drag-off reverts pill and does not switch
  const listBox = await p.locator(listSel).boundingBox();
  const lx = listBox.x + listBox.width / 2, ly = listBox.y + listBox.height / 2;
  n0 = await p.evaluate(() => window.__txprof.length);
  await p.mouse.move(lx, ly);
  await p.mouse.down();
  await p.waitForTimeout(60);
  const specStarted = await p.evaluate(sel => { const btn = document.querySelector(sel); return btn.parentElement._segOn === btn; }, listSel);
  await p.mouse.move(lx, ly + 120);
  await p.mouse.up();
  await p.waitForTimeout(500);
  const afterDrag = await p.evaluate(sel => {
    const cal = document.querySelector(sel), g = cal.parentElement;
    return { layout: state.layout, segOnCal: g._segOn === cal, spec: g._segSpec, recs: window.__txprof.length };
  }, calSel);
  check(specStarted && afterDrag.layout === 'calendar' && afterDrag.segOnCal && !afterDrag.spec && afterDrag.recs === n0,
    'drag-off reverts pill and does not switch', JSON.stringify(afterDrag));

  // 3. Right, middle, and ctrl clicks do not move the pill
  for (const [label, opts] of [
    ['right click', { button: 'right' }],
    ['middle click', { button: 'middle' }],
    ['ctrl click', { button: 'left', ctrl: true }],
  ]) {
    if (opts.ctrl) await p.keyboard.down('Control');
    await p.mouse.move(lx, ly);
    await p.mouse.down({ button: opts.button });
    await p.waitForTimeout(50);
    const moved = await p.evaluate(sel => {
      const btn = document.querySelector(sel), g = btn.parentElement;
      return { spec: !!g._segSpec, segOnList: g._segOn === btn };
    }, listSel);
    await p.mouse.up({ button: opts.button });
    if (opts.ctrl) await p.keyboard.up('Control');
    await p.waitForTimeout(100);
    check(!moved.spec && !moved.segOnList, `${label} does not move pill`, JSON.stringify(moved));
  }

  // 4. Programmatic .click() with no pointer works
  await p.waitForTimeout(400);
  const preClickLay = await p.evaluate(() => state.layout);
  const targetSel = preClickLay === 'list' ? calSel : listSel;
  const targetLay = preClickLay === 'list' ? 'calendar' : 'list';
  n0 = await p.evaluate(() => window.__txprof.length);
  await p.evaluate(sel => document.querySelector(sel).click(), targetSel);
  const recsClick = await waitTxDone(p, n0);
  const layAfterClick = await p.evaluate(() => state.layout);
  check(recsClick.length === 1 && !recsClick[0].skipped && layAfterClick === targetLay,
    'programmatic .click() works', `n=${recsClick.length} ${preClickLay}->${layAfterClick}`);
  await p.waitForTimeout(400);
  // ensure we are on list before Enter -> calendar
  if (layAfterClick !== 'list') {
    await p.evaluate(sel => document.querySelector(sel).click(), listSel);
    await p.waitForTimeout(600);
  }

  // 5. Keyboard: Enter, Space, and Arrow keys behave as before
  n0 = await p.evaluate(() => window.__txprof.length);
  await p.locator(calSel).focus();
  await p.keyboard.press('Enter');
  const recsEnter = await waitTxDone(p, n0);
  check(recsEnter.length === 1 && await p.evaluate(() => state.layout === 'calendar'),
    'Enter switches view', `n=${recsEnter.length}`);
  await p.waitForTimeout(400);

  n0 = await p.evaluate(() => window.__txprof.length);
  await p.locator(listSel).focus();
  await p.keyboard.press('Space');
  const recsSpace = await waitTxDone(p, n0);
  check(recsSpace.length === 1 && await p.evaluate(() => state.layout === 'list'),
    'Space switches view', `n=${recsSpace.length}`);
  await p.waitForTimeout(400);

  n0 = await p.evaluate(() => window.__txprof.length);
  const dayBefore = await p.evaluate(() => state.day);
  await p.locator('#daytabs .daytab.on').focus();
  await p.keyboard.press('ArrowRight');
  const recsArrow = await waitTxDone(p, n0);
  const dayAfter = await p.evaluate(() => state.day);
  check(recsArrow.length === 1 && dayAfter !== dayBefore,
    'ArrowRight switches day tab', `n=${recsArrow.length} ${dayBefore}->${dayAfter}`);
  await p.waitForTimeout(400);

  // 6. Double-click does not skip the animation
  n0 = await p.evaluate(() => window.__txprof.length);
  await p.locator(calSel).dblclick({ delay: 30 });
  const recsDbl = await waitTxDone(p, n0);
  const layDbl = await p.evaluate(() => state.layout);
  check(recsDbl.length === 1 && !recsDbl[0].skipped && layDbl === 'calendar',
    'double-click does not skip animation', `n=${recsDbl.length} skipped=${recsDbl[0]?.skipped} layout=${layDbl}`);
  await p.waitForTimeout(400);

  // 7. Long press past 800ms keeps speculative pill steady without wobbling back
  n0 = await p.evaluate(() => window.__txprof.length);
  await p.mouse.move(lx, ly);
  await p.mouse.down();
  await p.waitForTimeout(950);
  const stillHeld = await p.evaluate(sel => {
    const btn = document.querySelector(sel), g = btn.parentElement;
    return { spec: !!(g._segSpec && g._segSpec.on === btn), segOn: g._segOn === btn, layout: state.layout };
  }, listSel);
  await p.mouse.up();
  const recsLong = await waitTxDone(p, n0);
  const layLong = await p.evaluate(() => state.layout);
  check(stillHeld.spec && stillHeld.segOn && stillHeld.layout === 'calendar' && recsLong.length === 1 && layLong === 'list',
    'long press (>900ms) stays steady until release and commits cleanly', JSON.stringify({ stillHeld, n: recsLong.length, layLong }));

  await ctx.close();

  // --- Touch tests (phone) ---
  const mctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const mp = await mctx.newPage();
  mp.on('pageerror', e => errs.push(e.message));
  await mp.goto(`${pageUrl(repo)}?now=${NOW}&txprof=1#day=${DAY}`);
  await mp.waitForTimeout(800);

  // Touch pointerdown must NOT start speculation
  const touchSpec = await mp.evaluate(sel => {
    const btn = document.querySelector(sel), g = btn.parentElement;
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch' }));
    return { spec: !!g._segSpec, segOnCal: g._segOn === btn };
  }, calSel);
  check(!touchSpec.spec && !touchSpec.segOnCal, 'touch pointerdown does not speculate', JSON.stringify(touchSpec));

  // Touch tap switches normally
  n0 = await mp.evaluate(() => window.__txprof.length);
  await mp.locator(calSel).tap();
  const recsTap = await waitTxDone(mp, n0);
  check(recsTap.length === 1 && !recsTap[0].skipped && await mp.evaluate(() => state.layout === 'calendar'),
    'touch tap switches cleanly', `n=${recsTap.length} skipped=${recsTap[0]?.skipped}`);
  await mp.waitForTimeout(400);

  // Touch swipe on daytabs scrolls without switching day
  const dayPreSwipe = await mp.evaluate(() => state.day);
  const tabBox = await mp.locator('#daytabs').boundingBox();
  const cdp = await mctx.newCDPSession(mp);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(tabBox.x + tabBox.width * 0.8), y: Math.round(tabBox.y + tabBox.height / 2) }] });
  for (let i = 1; i <= 5; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(tabBox.x + tabBox.width * (0.8 - i * 0.12)), y: Math.round(tabBox.y + tabBox.height / 2) }] });
    await mp.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mp.waitForTimeout(300);
  const dayPostSwipe = await mp.evaluate(() => state.day);
  check(dayPreSwipe === dayPostSwipe, 'touch swipe on daytabs does not switch day', `${dayPreSwipe} -> ${dayPostSwipe}`);

  // A second tap while the first one's transition takes its snapshots (the screen still shows
  // the old picture): on the option it shows there, though the new view, settled at once,
  // lays the toolbar out elsewhere (the page scrolled so the bar is stuck; My agenda, empty,
  // opens at its top). The tap is sent once the transition's update callback has run and
  // before its first moving frame.
  await mctx.close();
  // (AIP_ENGINE=flip: the r47 engine takes no snapshots, so there is no window in which the
  // screen shows the old toolbar while the page has the new one: not run)
  if (process.env.AIP_ENGINE === 'flip') console.log('SKIP a tap during the snapshots (the engine takes none)');
  else {
  const lctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  await lctx.addInitScript(() => {
    // (Morph chosen: the held callbacks would otherwise step the page down to Fade, View
    // changes' auto step down, and later taps would take no snapshot to press into)
    try { localStorage.setItem('aip2026-display', JSON.stringify({ vx: 'morph' })); } catch (e) {}
    const svt = Document.prototype.startViewTransition;
    if (!svt) return;
    window.__vtPhase = 'none';
    Document.prototype.startViewTransition = function (cb){
      window.__vtPhase = 'started';
      // (its update callback held 400ms more, the screen still meanwhile: the window in which
      // the CI run's press landed, made wide enough to press in at will)
      const vt = svt.call(this, () => { window.__vtPhase = 'cb'; const r = cb(); return new Promise(ok => setTimeout(() => ok(r), 400)); });
      vt.ready.then(() => { window.__vtPhase = 'ready'; window.__readyAt = performance.now(); }, () => { window.__vtPhase = 'skipped'; window.__readyAt = performance.now(); });
      return vt;
    };
    // (each press: made before the transition's first moving frame (the browser holds it till then))
    document.addEventListener('pointerdown', e => { window.__pdAt = e.timeStamp; }, true);
  });
  const lp = await lctx.newPage();
  lp.on('pageerror', e => errs.push(e.message));
  await lp.goto(`${pageUrl(repo)}?now=${NOW}#day=${DAY}`);
  await lp.waitForTimeout(800);
  const SC = s => `#scheduleScope [data-scope="${s}"]`;
  const mid = async sel => { const bb = await lp.locator(sel).boundingBox(); return [bb.x + bb.width / 2, bb.y + bb.height / 2]; };
  let lostOk = 0, lostRuns = 0, moved = 0, phases = [];
  for (let k = 0; k < 3; k++){
    // (a fresh page each time: on one, the guards would tone a third quick change down to none)
    if (k){ await lp.goto(`${pageUrl(repo)}?now=${NOW}#day=${DAY}`); await lp.reload(); await lp.waitForTimeout(800); }
    await lp.evaluate(() => { window.scrollTo(0, programTop() + 60); });
    await lp.waitForTimeout(500);
    const F = await mid(SC('program')), A = await mid(SC('agenda'));
    await lp.evaluate(() => { window.__vtPhase = 'none'; window.__readyAt = Infinity; });
    await lp.touchscreen.tap(A[0], A[1]);
    const ph = await lp.waitForFunction(() => window.__vtPhase === 'cb' ? window.__vtPhase : false, null, { polling: 5, timeout: 5000 }).then(h => h.jsonValue()).catch(() => 'never');
    await lp.touchscreen.tap(F[0], F[1]);
    phases.push(ph + '/' + await lp.evaluate(() => window.__pdAt < window.__readyAt ? 'before-ready' : 'after-ready'));

    await lp.waitForTimeout(2500);
    const after = await lp.evaluate(() => state.scope);
    const Fb = await lp.locator(SC('program')).boundingBox();

    lostRuns++;
    if (F[1] < Fb.y || F[1] > Fb.y + Fb.height) moved++;
    if (after === 'program' && ph === 'cb') lostOk++;
  }
  check(moved === lostRuns, 'lost-press setup: the new view lays the switch out elsewhere', `${moved}/${lostRuns}`);
  check(lostOk === lostRuns, 'a tap on a switch during the snapshots goes to the switch the screen showed', `${lostOk}/${lostRuns} reached Full program; phases at the tap ${phases.join(' ')}`);
  await lctx.close();
  }
  await b.close();

  check(errs.length === 0, 'zero page errors', errs.join(' | '));
  console.log('FAILS', fail);
  process.exit(fail ? 1 : 0);
})();
