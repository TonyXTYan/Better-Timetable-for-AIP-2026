// Resizes as a foldable phone (narrow outer screen, wide near-square inner one) and an
// iPad (Split View, Slide Over, Stage Manager) make them, in Chromium on file://:
//  1. --toolbar-h on the root matches the toolbar after a resize, folded or not, at rest
//     or mid-fold (the unfold that crossing the phone width sets off kept the slim 49px).
//  2. With side insets (set on the root as the safe-area variables, as WebKit would
//     report them), the details (each pop-up width), Display options, Move and Build stay
//     inside the usable width.
//  3. The reader's place: what was at the top of what you read (a card, a calendar's bar,
//     a person) is there again after the width changes, there and back, folded or not, in
//     the list, both day calendars, My agenda and Participants, and when the page moves
//     above the reader as it settles after the resize. Chromium's own scroll anchoring is
//     turned off (overflow-anchor:none), as Safari has none. RESIZE_CPU=4 slows Chromium's
//     CPU four times; RESIZE_ONLY=3 runs only that section (sections 1-4).
//  4. The full-bleed safe-area model: with no insets the gutters, the toolbar and the hero
//     are as they were (20px; the bar's top padding 0); with a phone's insets on its side
//     the content keeps off the notch while the backgrounds run edge to edge, and upright
//     with a top and bottom inset the stuck bar's row and the page's end keep off them.
//     RESIZE_BASE=<dir or git revision> also compares the key elements' boxes, with no
//     insets, against that build (for this change: RESIZE_BASE=7db9aa4).
// usage: node tests/resize.js [repoDir]   (AIP_PHONE_WEBKIT=1: in WebKit)
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo, outDir, ROOT } = require('./lib/paths');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const REPO = repo(process.argv[2]);
const BASE = pageUrl(REPO) + '?now=2026-12-08T11:40';
const CPU = +process.env.RESIZE_CPU || 1;
// RESIZE_ONLY=3 (or 1,3): only those sections
const ONLY = process.env.RESIZE_ONLY ? process.env.RESIZE_ONLY.split(',').map(Number) : null;
const part = n => !ONLY || ONLY.includes(n);
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
// the safe-area variables the page reads (set inline on the root: they win over env())
const INSET_VARS = ['--sa-t', '--sa-r', '--sa-b', '--sa-l'];
const ready = async p => { await p.waitForFunction(() => document.body.classList.contains('ready')); await p.waitForTimeout(200); };

(async () => {
  const b = await (process.env.AIP_PHONE_WEBKIT === '1' ? webkit : chromium).launch();
  const open = async (w, h, hash = '', o = {}, stars = null) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, ...o });
    if (stars) await c.addInitScript(s => localStorage.setItem('aip2026-stars', s), stars);
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.errs = errs;
    // (RESIZE_CPU=4: Chromium's CPU slowed four times, as on a busy CI runner)
    if (CPU > 1 && b.browserType() === chromium) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await p.goto(BASE + hash); await ready(p);
    return [c, p];
  };
  // the root's --toolbar-h against the bar as it shows (TB.h too), once all is still
  const bar = p => p.evaluate(() => ({ on: TB.on, anim: !!TB.anim, h: TB.h,
    root: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toolbar-h')),
    wrap: Math.round(stickyWrap.getBoundingClientRect().height) }));
  const still = p => p.waitForFunction(() => !TB.anim && !TB.shift && !stickyWrap.classList.contains('tb-anim'), null, { timeout: 3000 }).then(() => p.waitForTimeout(250));
  const fold = async p => {
    await p.evaluate(() => scrollTo({ top: programTop() + 2400, behavior: 'instant' }));
    await p.waitForTimeout(200);
    await p.evaluate(() => tbCompact(true));
    await still(p);
  };
  try {
    if (part(1)) {
      // 1. --toolbar-h after a resize
      for (const [what, w0, h0, w1, h1, mid, motion] of [
        ['folded phone, opened to a wide screen', 390, 844, 800, 900, false, 'no-preference'],
        ['folded phone, opened to a wide screen (reduced motion)', 390, 844, 800, 900, false, 'reduce'],
        ['folded phone, to the 690px inner screen (still a phone)', 390, 844, 690, 840, false, 'no-preference'],
        ['folded wide window, narrowed to a phone', 1024, 900, 390, 844, false, 'no-preference'],
        ['mid-fold, opened to a wide screen', 390, 844, 840, 690, true, 'no-preference'],
      ]){
        const [c, p] = await open(w0, h0, '', { reducedMotion: motion });
        try {
          if (mid){
            await p.evaluate(() => scrollTo({ top: programTop() + 2400, behavior: 'instant' }));
            await p.waitForTimeout(200);
            await p.evaluate(() => tbCompact(true));
          } else await fold(p);
          const f = await bar(p);
          await p.setViewportSize({ width: w1, height: h1 });
          await p.waitForTimeout(100);
          await still(p);
          const a = await bar(p);
          ok((mid || f.on) && a.root === a.wrap && a.h === a.wrap && !p.errs.length,
            `1. ${what}: --toolbar-h ${a.root}px, bar ${a.wrap}px, TB.h ${a.h} (folded ${f.wrap}px, root ${f.root}px; after: folded ${a.on})${p.errs.length ? ' errors ' + p.errs : ''}`);
        } finally { await c.close(); }
      }
      // unfolded, a change of width that changes the bar's height (it wraps to more rows)
      {
        const [c, p] = await open(1280, 900);
        try {
          await p.evaluate(() => scrollTo({ top: programTop() + 600, behavior: 'instant' }));
          await p.waitForTimeout(200);
          const f = await bar(p);
          await p.setViewportSize({ width: 760, height: 800 });
          await p.waitForTimeout(100); await still(p);
          const a = await bar(p);
          ok(!a.on && a.root === a.wrap && f.wrap !== a.wrap, `1. unfolded bar, 1280 -> 760 wide: --toolbar-h ${a.root}px, bar ${a.wrap}px (was ${f.wrap}px)`);
        } finally { await c.close(); }
      }
    }
    if (part(2)) {
      // 2. Dialogs inside the usable width with side insets
      for (const [w, h, ins] of [[951, 585, [20, 59, 16, 59]], [1024, 768, [0, 59, 0, 59]], [760, 800, [24, 59, 24, 59]], [844, 390, [0, 59, 21, 59]], [690, 840, [24, 30, 24, 30]]]){
        const [c, p] = await open(w, h, '', { reducedMotion: 'reduce' });
        try {
          await p.evaluate(([v, ins]) => v.forEach((n, i) => document.documentElement.style.setProperty(n, ins[i] + 'px')), [INSET_VARS, ins]);
          const inside = sel => p.evaluate(([sel, [t, r, b, l]]) => {
            const q = document.querySelector(sel).getBoundingClientRect();
            return { ok: q.left >= l - 1 && q.right <= innerWidth - r + 1 && q.top >= t - 1 && q.bottom <= innerHeight - b + 1, at: [q.left, q.top, q.right, q.bottom].map(Math.round) };
          }, [sel, ins]);
          const sid = await p.evaluate(() => document.querySelector('#agenda .card[data-sid]').dataset.sid);
          for (const popw of ['', 'narrow', 'full']){
            await p.evaluate(([popw, sid]) => { if (popw) document.documentElement.dataset.popw = popw; else delete document.documentElement.dataset.popw; openEventDialog(null, sid, ''); }, [popw, sid]);
            await p.waitForTimeout(300);
            const r = await inside('#eventDialog');
            // (a phone's, upright or on its side, is a sheet across the usable width)
            const sheet = w <= 720 || h <= 500;
            ok(r.ok && (!sheet || (Math.abs(r.at[0] - ins[3]) <= 1 && Math.abs(r.at[2] - (w - ins[1])) <= 1)), `2. ${w}x${h} insets ${ins}: details (${popw || 'wide'})${sheet ? ', a sheet across the usable width,' : ''} at ${r.at}`);
            await p.evaluate(() => closeEventDialog()); await p.waitForTimeout(250);
          }
          for (const [name, go, sel, close] of [
            ['Display options', () => displayBtn.click(), '#displayDialog', () => displayDialog.close()],
            ['Move', () => openMoveDialog(null), '#moveDialog', () => moveDialog.close()],
            ['Build', () => openBuild(null), '#buildDialog', () => buildDialog.close()],
          ]){
            await p.evaluate(go); await p.waitForTimeout(300);
            const r = await inside(sel);
            ok(r.ok, `2. ${w}x${h} insets ${ins}: ${name} at ${r.at}`);
            await p.evaluate(close); await p.waitForTimeout(250);
          }
          ok(!p.errs.length, `2. ${w}x${h}: no page errors ${p.errs}`);
        } finally { await c.close(); }
      }
    }
    if (part(3)) {
      // 3. The reader's place across resizes
      // what is at the reading line (24px under the bar, mid-screen): a selector for it
      const atLine = p => p.evaluate(() => {
        const line = stickyWrap.getBoundingClientRect().bottom + 24;
        const all = document.elementsFromPoint(innerWidth / 2, line);
        for (const e of all){
          if (e.matches('#agenda :is(.card, .hz-bar, .vt-card)[data-sid], #agenda :is(.hz-bar, .vt-card)[data-tid], #builderList .ag-row, #peopleList .pp-person[id]'))
            return e.id ? '#' + e.id : `#${e.closest('[id]').id} .${e.classList[0]}[data-${e.dataset.sid ? 'sid' : 'tid'}="${e.dataset.sid || e.dataset.tid}"]`;
        }
        // (a horizontal day's ruler, stuck under the bar, over a gap between bars: the day)
        const day = all.find(e => e.matches('#agenda .hz-day[data-date]'));
        return day ? `#agenda .hz-day[data-date="${day.dataset.date}"]` : null;
      });
      // where that is now: does it still cover the reading line, and how far off it is
      const where = (p, sel) => p.evaluate(sel => {
        const e = document.querySelector(sel);
        if (!e) return { found: false };
        const line = (TB.anim ? stickyWrap.getBoundingClientRect().top + TB.anim.px : stickyWrap.getBoundingClientRect().bottom) + 24, q = e.getBoundingClientRect();
        return { found: true, covers: q.top <= line + 2 && q.bottom >= line - 2, top: Math.round(q.top - line), h: Math.round(q.height), y: Math.round(scrollY), on: TB.on };
      }, sel);
      const STARS = '["s187737","c187740","s187586","s187496","s187536"]';
      // (late: that long after the first resize, a block above the reader grows 21px, as the
      // page's own settling does on a slow machine: a block away from the screen drawn or
      // measured again at the new width. Put back once and kept again from the page, the
      // round trip came back 35px off on CI.)
      for (const [what, hash, y, foldIt, steps, late] of [
        ['List', '#day=2026-12-08', 2400, false, [[690, 840], [840, 690], [1024, 1366], [320, 1024], [390, 844]]],
        ['List, a block above grows 300ms after', '#day=2026-12-08', 2400, false, [[690, 840], [840, 690], [390, 844]], 300],
        ['List, a block above grows 600ms after', '#day=2026-12-08', 2400, false, [[690, 840], [840, 690], [390, 844]], 600],
        ['List, folded bar', '#day=2026-12-08', 3200, true, [[690, 840], [390, 844], [760, 800], [390, 844]]],
        ['Horizontal day', '#day=2026-12-08&layout=calendar&orient=h', 500, false, [[690, 840], [840, 690], [390, 844]]],
        ['Vertical day', '#day=2026-12-08&layout=calendar&orient=v', 1400, false, [[690, 840], [840, 690], [390, 844]]],
        ['My agenda', '#view=agenda', 300, false, [[690, 840], [1024, 768], [390, 844]]],
        ['Participants', '#view=participants', 2500, false, [[690, 840], [840, 690], [390, 844]]],
      ]){
        const [c, p] = await open(390, 844, hash, { reducedMotion: 'reduce' }, STARS);
        try {
          await p.addStyleTag({ content: '*{overflow-anchor:none!important}' });
          if (foldIt) await fold(p);
          await p.evaluate(y => scrollTo({ top: programTop() + y, behavior: 'instant' }), y);
          await p.waitForTimeout(600);
          const sel = await atLine(p);
          if (!sel){ ok(false, `3. ${what}: nothing at the reading line to keep`); continue; }
          const w0 = await where(p, sel), out = [];
          let good = true;
          for (const [i, [w, h]] of steps.entries()){
            await p.setViewportSize({ width: w, height: h });
            if (late && !i){
              await p.waitForTimeout(late);
              await p.evaluate(() => { const b = [...document.querySelectorAll('#agenda .block')].find(b => b.getBoundingClientRect().bottom < 0); b.style.marginTop = '21px'; });
            }
            await p.waitForTimeout(700);
            const r = await where(p, sel);
            out.push(`${w}x${h} ${r.found ? (r.covers ? 'ok' : 'off') + ' ' + r.top + '/' + r.h + (r.on ? ' folded' : '') : 'gone'}`);
            if (!r.found || !r.covers) good = false;
          }
          const back = await where(p, sel);
          ok(good && Math.abs(back.top - w0.top) <= 12 && !p.errs.length, `3. ${what}: ${sel} (at ${w0.top}/${w0.h}) kept at the top through ${out.join(', ')}; back at 390 ${back.top}px from the line${p.errs.length ? ' errors ' + p.errs : ''}`);
        } finally { await c.close(); }
      }
    }
    if (part(4)) {
      // 4. The safe-area model
      const gut = p => p.evaluate(() => {
        const cs = sel => getComputedStyle(document.querySelector(sel)), px = v => Math.round(parseFloat(v) * 10) / 10;
        return { hero: [px(cs('.hero-inner').paddingLeft), px(cs('.hero-inner').paddingRight)], bar: [px(cs('.toolbar').paddingLeft), px(cs('.toolbar').paddingRight)],
          main: [px(cs('#agenda').paddingLeft), px(cs('#agenda').paddingRight)], foot: [px(cs('body > footer').marginLeft), px(cs('body > footer').marginRight)],
          wrapTop: [px(cs('.sticky-wrap').paddingTop), px(cs('.sticky-wrap').marginTop), cs('.sticky-wrap').top] };
      });
      for (const [w, h, side] of [[390, 844, 20], [1280, 900, 20], [667, 375, 10]]){
        const [c, p] = await open(w, h);
        try {
          const g = await gut(p);
          ok(g.hero.concat(g.main, g.foot).every(v => v === 20) && g.bar.every(v => v === side) && g.wrapTop[0] === 0 && [12, 16].includes(g.wrapTop[1]) && g.wrapTop[2] === '0px',
            `4. no insets, ${w}x${h}: gutters 20px (toolbar ${side}px), the bar's top as it was: ${JSON.stringify(g)}`);
        } finally { await c.close(); }
      }
      // a phone on its side (the notch at the left, the home indicator under it)
      for (const [w, h, ins, hash] of [[844, 390, [0, 59, 21, 59], ''], [932, 430, [0, 59, 21, 59], '#layout=calendar&orient=h&day=2026-12-08'], [951, 585, [20, 42, 16, 10], '']]){
        const [c, p] = await open(w, h, hash);
        try {
          await p.evaluate(([v, ins]) => v.forEach((n, i) => document.documentElement.style.setProperty(n, ins[i] + 'px')), [INSET_VARS, ins]);
          await p.evaluate(() => scrollTo({ top: programTop() + 300, behavior: 'instant' }));
          await p.waitForTimeout(300);
          const m = await p.evaluate(() => {
            const R = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.right].map(Math.round); };
            // what shows of the content: the bar's parts, the cards or calendar in sight, the footer's
            // text (not the day tabs' strip, which runs 4px into the gutter for its focus rings)
            const parts = [...document.querySelectorAll('.toolbar > :not(#daytabs), #agenda .card[data-sid], #agenda .hz-day, body > footer .cols')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight || e.matches('footer .cols'); });
            return { wrap: R('.sticky-wrap'), hero: R('header.hero'), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
              left: Math.round(Math.min(...parts.map(e => e.getBoundingClientRect().left))), right: Math.round(Math.max(...parts.map(e => e.getBoundingClientRect().right))) };
          });
          ok(m.wrap[0] === 0 && m.wrap[1] === w && m.hero[0] === 0 && m.hero[1] === w && m.left >= ins[3] && m.right <= w - ins[1] && m.sw <= m.cw,
            `4. insets ${ins} at ${w}x${h}${hash ? ' ' + hash.slice(1, 16) : ''}: bar and header edge to edge (${m.wrap}, ${m.hero}), content within ${m.left}..${m.right}, no sideways scroll`);
          ok(!p.errs.length, `4. ${w}x${h}: no page errors ${p.errs}`);
        } finally { await c.close(); }
      }
      // upright with a top and a bottom inset (a Home Screen app under the status bar)
      {
        const ins = [47, 0, 34, 0];
        const [c, p] = await open(390, 844, '#day=2026-12-08&layout=calendar&orient=h');
        try {
          const tuck0 = await p.evaluate(() => Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toolbar-h')) - parseFloat(getComputedStyle(document.querySelector('#agenda .hz-top')).top)));
          // (insets change with the viewport, which a resize event says: the bar is measured again)
          await p.evaluate(([v, ins]) => { v.forEach((n, i) => document.documentElement.style.setProperty(n, ins[i] + 'px')); dispatchEvent(new Event('resize')); }, [INSET_VARS, ins]);
          await p.waitForTimeout(150);
          const top = await p.evaluate(() => Math.round(document.querySelector('.hero h1').getBoundingClientRect().top));
          await p.evaluate(() => scrollTo({ top: programTop() + 600, behavior: 'instant' }));
          await p.waitForTimeout(400);
          const st = await p.evaluate(() => {
            const w = stickyWrap.getBoundingClientRect(), t = document.querySelector('.toolbar').getBoundingClientRect();
            // (the day's ruler, stuck under the bar: its top is the root's --toolbar-h less what it
            // tucks under the bar's foot, the same with insets as without)
            const e = document.querySelector('#agenda .hz-top'), root = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toolbar-h'));
            return { wrapTop: Math.round(w.top), row: Math.round(t.top), edge: Math.round(w.bottom), root, head: Math.round(e.getBoundingClientRect().top), tuck: Math.round(root - parseFloat(getComputedStyle(e).top)) };
          });
          await p.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }));
          await p.waitForTimeout(300);
          const end = await p.evaluate(() => Math.round(innerHeight - document.querySelector('body > footer').lastElementChild.getBoundingClientRect().bottom));
          ok(top >= ins[0] && st.wrapTop === 0 && st.row >= ins[0] && st.root === st.edge && st.head === st.edge - st.tuck && st.tuck === tuck0 && end >= ins[2],
            `4. insets ${ins} upright: title at ${top}px, stuck bar from 0 with its row at ${st.row}px, edge ${st.edge}px = --toolbar-h ${st.root}px, the day's ruler stuck at ${st.head}px (${st.tuck}px under the bar's foot, ${tuck0}px with no insets), the footer's text ${end}px above the bottom`);
        } finally { await c.close(); }
      }
      // with no insets, the key elements' boxes against a build from before the change
      const baseArg = process.env.RESIZE_BASE;
      if (baseArg){
        let dir = path.resolve(baseArg);
        if (!fs.existsSync(path.join(dir, 'index.html'))){
          dir = path.join(outDir('resize'), 'base-' + baseArg.replace(/[^\w.-]/g, '_'));
          if (!fs.existsSync(path.join(dir, 'index.html'))){ fs.mkdirSync(dir, { recursive: true }); execSync(`git -C "${ROOT}" archive ${baseArg} | tar -x -C "${dir}"`); }
        }
        const KEY = ['header.hero', '.hero-inner', '.hero h1', '#heroNow', '.sticky-wrap', '.toolbar', '#daytabs', '#displayBtn', '#nowBtn', '#agenda', '#agenda .card[data-sid]', '#agenda .hz-day', '#agenda .vt-day', 'body > footer', 'body > footer .foot-ack'];
        const boxes = async (url, w, h, scroll) => {
          const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 1000, hasTouch: w < 1000, reducedMotion: 'reduce' });
          const p = await c.newPage();
          await p.goto(url); await ready(p);
          if (scroll){ await p.evaluate(() => { scrollTo({ top: programTop() + 1500, behavior: 'instant' }); tbCompact(true, false); }); await p.waitForTimeout(400); }
          const r = await p.evaluate(K => K.map(sel => { const e = document.querySelector(sel); if (!e) return null; const q = e.getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(v => Math.round(v * 2) / 2); }).concat([[scrollY, document.documentElement.scrollHeight]]), KEY);
          await c.close();
          return r;
        };
        for (const [w, h] of [[390, 844], [690, 840], [760, 800], [840, 690], [844, 390], [1024, 1366], [1280, 900]])
          for (const [hash, scroll] of [['', false], ['', true], ['#layout=calendar&orient=h&day=2026-12-08', false], ['#layout=calendar&orient=v&day=2026-12-08', true]]){
            const a = await boxes(pageUrl(dir) + '?now=2026-12-08T11:40' + hash, w, h, scroll), z = await boxes(BASE + hash, w, h, scroll);
            const diff = KEY.concat(['scroll']).filter((k, i) => JSON.stringify(a[i]) !== JSON.stringify(z[i])).map(k => `${k} ${JSON.stringify(a[KEY.concat(['scroll']).indexOf(k)])} -> ${JSON.stringify(z[KEY.concat(['scroll']).indexOf(k)])}`);
            ok(!diff.length, `4. no insets, ${w}x${h}${hash ? ' ' + hash.slice(1, 25) : ''}${scroll ? ' scrolled, bar folded' : ''}: key boxes as in ${baseArg}${diff.length ? ': ' + diff.join('; ') : ''}`);
          }
      } else console.log('(RESIZE_BASE not set: no comparison with an earlier build)');
    }
  } finally { await b.close(); }
  console.log('FAILS', fails);
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
