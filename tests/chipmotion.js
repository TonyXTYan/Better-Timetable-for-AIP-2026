// Build my agenda: the stream chips' motion, frame by frame (the cards and the slider's week strip)
// usage: node tests/chipmotion.js [repoDir] [--shots] [--cost]
//   Toggles chips (one at a time, then rapid presses mid-motion), samples every frame where each
//   slot's cell, tick and time label, the frame (thumb), the bubble and each card show, and checks:
//   no frame moves anything more than a third of its way (frames over 34 ms, dropped by a busy
//   machine, are counted apart), nothing turns back except on a new press, nothing jumps at a
//   press, and once still the dialog matches a fresh layout (no copies or animations left).
//   Reduced motion: no animation at all. The chip pressed keeps the focus.
//   --shots: contact sheets (0/33/66/100% of a toggle) at 1280 and 390 wide, deviceScaleFactor 1,
//   in tests/out/chipmotion/. --cost: the strip motion's cost per frame (CDP metrics, with and
//   without bdScaleTo).
const { chromium } = require('./lib/pw');
const { pageUrl, outDir } = require('./lib/paths');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const W = require('./lib/paths').repo(args.find(a => !a.startsWith('--')));
const SHOTS = args.includes('--shots'), COST = args.includes('--cost');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const URL = pageUrl(W) + '?now=2026-12-08T11:40';
const PROFILES = {
  desk: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};

// in the page: helpers
function setup(){
  window.cm = {};
  cm.chip = k => document.querySelector(`#bdChips [data-bd-cat="${k}"]`);
  cm.mine = () => document.getAnimations().filter(a => buildDialog.contains(a.effect?.target) && !(a instanceof CSSTransition) && a.playState !== 'finished');
  cm.idle = () => new Promise(res => { const t0 = performance.now(); const f = () => (cm.mine().length || performance.now() - t0 < 60) && performance.now() - t0 < 4000 ? requestAnimationFrame(f) : res(); requestAnimationFrame(f); });
  // one sample: every tracked thing's place, by a key that lasts across redraws
  cm.sample = all => {
    const v = {};
    const r = el => el.getBoundingClientRect();
    for (const c of bdEl('bdMm').children){ const q = r(c); if (q.width || c.classList.contains('bd-mg')){ v['cell.l ' + c.dataset.k] = q.left; v['cell.r ' + c.dataset.k] = q.right; } }
    for (const t of bdEl('bdTicks').children){ const q = r(t); v['tick ' + t.dataset.k] = q.left + q.width / 2; }
    for (const t of bdEl('bdTimes').children) if (!t.hidden && t.offsetWidth) v['time ' + t.dataset.k + ' ' + t.textContent + (t.classList.contains('bd-mg') ? ' x' : '')] = r(t).left;
    for (const d of bdEl('bdDays').children) v['day ' + d.dataset.k.slice(0, 10) + (d.classList.contains('bd-mg') ? ' x' : '')] = r(d).left;
    const th = r(document.querySelector('#bdScale .bd-thumb'));
    v['thumb.c'] = th.left + th.width / 2; v['thumb.w'] = th.width;
    const bb = r(bdEl('bdBubble')); if (bb.width) v['bubble.c ' + bdEl('bdBubble').textContent] = bb.left + bb.width / 2;   // (its text changes at once, and its width with it)
    const B = r(bdEl('bdBody'));   // (cards in sight only, as bdRestream counts it: out of it they need not move)
    for (const c of bdEl('bdBody').querySelectorAll('.bd-cards > [data-bd-card], .bd-cards > [data-bd-leave]')){ const q = r(c); if (!all && (q.bottom < B.top + 8 || q.top > B.bottom - 8)) continue; const id = c.dataset.bdCard || c.dataset.bdLeave + ' L'; v['card.y ' + id] = q.top; v['card.x ' + id] = q.left; }
    return v;
  };
  cm.rec = () => { const out = []; let on = true; const f = t => { if (!on) return; out.push({ t, v: cm.sample() }); requestAnimationFrame(f); }; requestAnimationFrame(f); return { mark: (n, to) => out.push({ t: performance.now(), press: n, to }), stop: () => { on = false; return out; } }; };
  // where everything is going, right after a press: every animation set to its end and sampled,
  // then put back, all in one task (nothing is drawn meanwhile)
  cm.target = () => {
    const an = document.getAnimations().filter(a => buildDialog.contains(a.effect?.target) && a.playState !== 'finished');
    const was = an.map(a => [a, a.currentTime, a.playState]);
    for (const a of an){ a.pause(); a.currentTime = a.effect.getComputedTiming().endTime; }
    const v = cm.sample(true);
    for (const [a, t, st] of was){ if (t != null) a.currentTime = t; if (st === 'running') a.play(); }
    return v;
  };
  // the state once still, to set against a fresh layout
  cm.state = () => {
    const rd = x => Math.round(x * 2) / 2, r = el => { const q = el.getBoundingClientRect(); return [rd(q.left), rd(q.top), rd(q.width), rd(q.height)].join(','); };
    return {
      cells: [...bdEl('bdMm').children].map(c => c.dataset.k + ':' + r(c) + ':' + [...c.children].map(r).join(';') + ':' + c.className).join('|'),
      ticks: [...bdEl('bdTicks').children].map(t => t.dataset.k + ':' + r(t) + ':' + t.className).join('|'),
      times: [...bdEl('bdTimes').children].map(t => t.hidden ? '-' : t.textContent + ':' + r(t)).join('|'),
      days: [...bdEl('bdDays').children].map(t => t.textContent + ':' + r(t) + ':' + t.className).join('|'),
      thumb: r(document.querySelector('#bdScale .bd-thumb')), bubble: bdEl('bdBubble').textContent + ':' + r(bdEl('bdBubble')),
      f: (+getComputedStyle(bdEl('bdScale')).getPropertyValue('--bd-f')).toFixed(4),
      cards: [...bdEl('bdBody').querySelectorAll('.bd-cards > *')].map(c => (c.dataset.bdCard || 'X') + ':' + r(c)).join('|'),
      head: bdEl('bdBody').querySelector('.bd-slot-head')?.textContent.replace(/\s+/g, ' '),
      left: document.querySelectorAll('#buildDialog .bd-mg, #buildDialog .bd-ghost, #buildDialog .bd-fx, #buildDialog .bd-leave').length,
      anims: cm.mine().length,
    };
  };
}

// frames -> problems: per key, between presses, no step over a third of its way, no turning
// back; across a press, no jump. Its way: from where it shows as the press comes to where it is
// going (where its motion ends: every animation run to its end just after the press; with no
// press, where it ends up).
// (a press belongs to the samples after it in the record; a thing that was not there (or not in
// sight) in the frame before starts its run anew; a frame longer than 1/60 s, as a busy machine
// drops some, may move as far as the frames it stands for. A card's copy on its way out is a fade: it
// shrinks a little on the short duration while it rides the plate's glide, so it is sampled but
// not judged for its steps; nor is the bubble, which rides the frame (judged) until it meets the
// scale's end and stops there, so its own way can be short)
function judge(frames){
  let n = 0;
  const to = [null], S = frames.map(f => f.press != null ? (n++, to.push(f.to), null) : { ...f, s: n }).filter(Boolean);
  const keys = new Set(S.flatMap(f => Object.keys(f.v)));
  const bad = [];
  let worst = 0;
  for (const k of keys){
    const pts = S.map((f, i) => ({ i, t: f.t, x: f.v[k], s: f.s })).filter(p => p.x != null);
    const segs = new Map();
    for (const p of pts){ if (!segs.has(p.s)) segs.set(p.s, []); segs.get(p.s).push(p); }
    const end = pts[pts.length - 1].x;
    for (const [s, ps] of segs){
      const prev = pts.filter(p => p.s < s).pop();
      const run = prev && prev.i === ps[0].i - 1 ? [prev, ...ps] : ps;
      const goal = to[s]?.[k] ?? end, D = Math.max(Math.abs(run[run.length - 1].x - run[0].x), Math.abs(goal - run[0].x)), lim = Math.max(1.5, D / 3);
      let dir = 0;
      for (let i = 1; i < run.length; i++){
        if (run[i].i !== run[i - 1].i + 1){ dir = 0; continue; }   // (out of sight in between: a new run)
        const d = run[i].x - run[i - 1].x, dt = run[i].t - run[i - 1].t, fr = Math.max(1, Math.round(dt / 16.7));
        if (Math.abs(d) > lim * fr && !k.endsWith(' L') && !k.startsWith('bubble')) bad.push(`${k}: jump ${d.toFixed(1)}px of ${D.toFixed(1)} (seg ${s}, frame ${i}, dt ${dt.toFixed(0)}, at ${run[i - 1].x.toFixed(1)})`);
        if (D > 1.5) worst = Math.max(worst, Math.abs(d) / D / fr);
        if (Math.abs(d) < .3) continue;
        const sg = Math.sign(d);
        if (dir && sg !== dir && i > 1 && !k.endsWith(' L')) bad.push(`${k}: turns back ${d.toFixed(1)}px (seg ${s})`);
        dir = sg;
      }
    }
  }
  return { bad, slow: S.filter((f, i) => i && f.t - S[i - 1].t > 25).length, worst: +worst.toFixed(3), keys: keys.size, frames: S.length };
}

async function open(p, slot){
  await p.goto(URL);
  await p.waitForTimeout(400);
  await p.evaluate(setup);
  await p.evaluate(i => { openBuild(null); bdGo(i); }, slot);
  await p.evaluate(() => cm.idle());
}

(async () => {
  const b = await chromium.launch();
  for (const [prof, o] of Object.entries(PROFILES).filter(([p]) => !process.env.PROF || p === process.env.PROF)) {
    const ctx = await b.newContext(o);
    await ctx.addInitScript(() => localStorage.setItem('aip2026-display', JSON.stringify({ motion: 'full' })));
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await open(p, 5);
    const tag = `[${prof}]`;
    // a busy slot (aip with others in parallel), for the cards
    const busy = await p.evaluate(() => bd.slots.findIndex(sl => { const ss = bdSessions(sl); return ss.length >= 4 && ss.some(s => s.cat === 'aip') && ss.some(s => s.cat !== 'aip'); }));
    // 1. one press at a time, at slot 5 (one Events session): Events, AIP, AIP, Events; then at the busy slot
    const plans = [
      ['slot 5, one at a time', 5, [['events', 0], ['aip', 900], ['aip', 900], ['events', 900]]],
      ['busy slot, one at a time', busy, [['aip', 0], ['anzcop', 900], ['aip', 900], ['', 900]]],
      ['busy slot, rapid', busy, [['aip', 0], ['anzcop', 70], ['aip', 60], ['focus', 90], ['', 50]]],
      ['slot 5, gone and back fast', 5, [['aip', 0], ['aip', 80], ['aip', 120], ['', 300]]],
    ];
    for (const [name, slot, seq] of plans.flatMap(x => Array(+(process.env.REPEAT || 1)).fill(x))) {
      await p.evaluate(() => { cm.chip('').click(); });
      await p.evaluate(i => bdGo(i), slot);
      await p.evaluate(() => cm.idle());
      const res = await p.evaluate(async seq => {
        const k0 = bd.slots[bd.i].key, rec = cm.rec(), focus = [];
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        let n = 0;
        for (const [k, wait] of seq) {
          await new Promise(r => setTimeout(r, wait));
          cm.chip(k).focus();
          cm.chip(k).click();
          rec.mark(n++, cm.target());
          focus.push(document.activeElement === cm.chip(k));
        }
        await cm.idle();
        await new Promise(r => setTimeout(r, 100));
        const frames = rec.stop();
        const a = cm.state();
        bdRelayout(); bdRenderSlot(); bdPaintChecks();
        const fresh = cm.state();
        const diff = Object.keys(a).filter(k => a[k] !== fresh[k]);
        return { frames, focus, diff, a: diff.map(k => [k, String(a[k]).slice(0, 300), String(fresh[k]).slice(0, 300)]), left: a.left, anims: a.anims, k0, k1: bd.slots[bd.i].key, n: bd.slots.length };
      }, seq);
      const j = judge(res.frames);
      // (DBG=<regexp of keys>: print those keys frame by frame)
      if (process.env.DBG) { let n = 0, t0 = 0; for (const f of res.frames) { if (f.press != null) { n++; console.log('  PRESS', n); continue; } t0 = t0 || f.t; const ks = Object.keys(f.v).filter(k => new RegExp(process.env.DBG).test(k)); if (ks.length) console.log('  ', n, (f.t - t0).toFixed(0), ks.map(k => k.slice(-24) + '=' + f.v[k].toFixed(1)).join(' ')); } }
      ok(!j.bad.length, `${tag} ${name}: smooth (${j.frames} frames, ${j.keys} tracked, worst step ${j.worst} of a way, ${j.slow} long frames) ${j.bad.slice(0, 6).join('; ')}`);
      ok(!res.diff.length && !res.left && !res.anims, `${tag} ${name}: ends as a fresh layout, nothing left over (${res.k0} -> ${res.k1}, ${res.n} slots) ${JSON.stringify(res.a)}`);
      ok(res.focus.every(Boolean), `${tag} ${name}: the chip pressed keeps the focus ${res.focus}`);
    }
    // 2. the slot taken out: a step's slide to the nearest slot, the way it lies in time
    const sl = await p.evaluate(async () => {
      cm.chip('').click(); bdGo(5); await cm.idle();
      const k0 = bd.slots[bd.i].key;
      cm.chip('aip').click();
      const g = document.querySelectorAll('.bd-ghost').length, kf = document.getAnimations().filter(a => a.effect?.target?.parentElement?.id === 'bdBody').map(a => a.effect.getKeyframes()[0].transform).filter(Boolean);
      const k1 = bd.slots[bd.i].key;
      const t = k => Date.parse(k.replace(' ', 'T')), near = Math.min(...bd.slots.map(s => Math.abs(t(s.key) - t(k0))));
      await cm.idle();
      return { k0, k1, g, kf, nearest: Math.abs(t(k1) - t(k0)) === near };
    });
    ok(sl.g === 1 && sl.kf.some(t => /translateX\((-)?32px\)/.test(t)) && sl.nearest, `${tag} slot taken out: slides (ghost and a 32px step) to the nearest slot ${JSON.stringify(sl)}`);
    const dirOk = sl.kf.some(t => (sl.k1 > sl.k0 ? /translateX\(32px\)/ : /translateX\(-32px\)/).test(t));
    ok(dirOk, `${tag} slot taken out: the slide goes the way the slot lies in time`);
    // 3. reduced motion: at once
    const rm = await p.evaluate(async () => {
      cm.chip('').click(); await cm.idle();
      display.motion = 'reduce';
      cm.chip('aip').click();
      const a = cm.mine().length + document.getAnimations().filter(a => a.effect?.target === bdEl('bdScale')).length, s = cm.state();
      cm.chip('').click();
      const a2 = cm.mine().length;
      display.motion = 'full';
      return { a, a2, left: s.left };
    });
    ok(!rm.a && !rm.a2 && !rm.left, `${tag} reduced motion: changes at once ${JSON.stringify(rm)}`);
    ok(!errs.length, `${tag} no page errors ${errs.join(' | ')}`);

    // contact sheets
    if (SHOTS) {
      const dir = outDir('chipmotion');
      for (const [name, slot, k] of [['gone', 5, 'aip'], ['stay', busy, 'aip']]) {
        const frames = [];
        for (const frac of [0, 1 / 3, 2 / 3, 1]) {
          await p.evaluate(async i => { cm.chip('').click(); await cm.idle(); bdGo(i); await cm.idle(); }, slot);
          await p.evaluate(([k, frac]) => {
            cm.chip(k).click();
            const an = document.getAnimations().filter(a => buildDialog.contains(a.effect?.target));
            const D = Math.max(...an.map(a => a.effect.getComputedTiming().endTime));
            for (const a of an){ a.pause(); a.currentTime = frac * D; }
          }, [k, frac]);
          const box = await p.evaluate(() => { const r = buildDialog.getBoundingClientRect(); return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight - Math.max(0, r.top), 560) }; });
          frames.push((await p.screenshot({ clip: box })).toString('base64'));
          await p.evaluate(() => { for (const a of document.getAnimations()) a.finish?.(); });
        }
        const sheet = await b.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
        const row = prof === 'phone';
        await sheet.setContent(`<body style="margin:0;background:#888;font:12px sans-serif"><div style="display:flex;flex-direction:${row ? 'row' : 'column'};gap:6px;padding:6px;width:max-content">${frames.map((f, i) => `<figure style="margin:0"><figcaption style="color:#fff;padding:2px 0">${['0%', '33%', '66%', '100%'][i]}</figcaption><img src="data:image/png;base64,${f}" style="display:block"></figure>`).join('')}</div></body>`);
        await sheet.waitForTimeout(100);
        const file = path.join(dir, `sheet-${prof}-${name}.png`);
        await sheet.screenshot({ path: file, fullPage: true });
        await sheet.close();
        console.log('sheet', file);
      }
    }
    // frame cost of the strip's motion: CDP metrics over the motion, with and without bdScaleTo
    if (COST && prof === 'desk') {
      const cdp = await ctx.newCDPSession(p);
      await cdp.send('Performance.enable');
      const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
      const run = async (off) => {
        const tot = { style: 0, layout: 0, script: 0, frames: 0, click: 0 };
        for (let r = 0; r < 4; r++) for (const k of ['aip', '']) {
          await p.evaluate(async off => { window.__keep = window.__keep || bdScaleTo; window.bdScaleTo = off ? () => {} : window.__keep; await cm.idle(); }, off);
          const a = await m();
          const res = await p.evaluate(async k => {
            let n = 0, on = true; const f = () => { if (on){ n++; requestAnimationFrame(f); } };
            const t0 = performance.now(); cm.chip(k).click(); const click = performance.now() - t0;
            requestAnimationFrame(f);
            await new Promise(r => setTimeout(r, MO_L * motionK() + 60));
            on = false; return { n, click };
          }, k);
          const z = await m();
          tot.style += (z.RecalcStyleDuration - a.RecalcStyleDuration) * 1000; tot.layout += (z.LayoutDuration - a.LayoutDuration) * 1000; tot.script += (z.ScriptDuration - a.ScriptDuration) * 1000;
          tot.frames += res.n; tot.click += res.click;
        }
        return tot;
      };
      await p.evaluate(async () => { bdGo(5); await cm.idle(); });
      const on = await run(false), off = await run(true);
      await p.evaluate(() => { window.bdScaleTo = window.__keep; });
      const per = t => `style ${(t.style / t.frames).toFixed(2)} + layout ${(t.layout / t.frames).toFixed(2)} + script ${(t.script / t.frames).toFixed(2)} ms/frame over ${t.frames} frames; click handler ${(t.click / 8).toFixed(1)} ms`;
      console.log('COST with the strip motion:    ' + per(on));
      console.log('COST without (bdScaleTo off):  ' + per(off));
      console.log('COST strip motion adds ' + (((on.style + on.layout + on.script) - (off.style + off.layout + off.script)) / on.frames).toFixed(2) + ' ms/frame');
    }
    await ctx.close();
  }
  // forced colours: the plain ruled track still works, no strip motion, no errors
  {
    const ctx = await b.newContext({ ...PROFILES.desk, forcedColors: 'active' });
    await ctx.addInitScript(() => localStorage.setItem('aip2026-display', JSON.stringify({ motion: 'full' })));
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await open(p, 5);
    const fc = await p.evaluate(async () => {
      const rec = cm.rec(); rec.mark(0); cm.chip('aip').click(); await cm.idle(); await new Promise(r => setTimeout(r, 100));
      const frames = rec.stop(), a = cm.state(); bdRelayout(); bdRenderSlot(); bdPaintChecks(); const fresh = cm.state();
      return { frames, diff: Object.keys(a).filter(k => a[k] !== fresh[k]), left: a.left, mm: getComputedStyle(bdEl('bdMm')).display };
    });
    const j = judge(fc.frames);
    ok(fc.mm === 'none' && !fc.diff.length && !fc.left && !j.bad.length && !errs.length, `[forced colours] ticks and labels move, ends as a fresh layout ${JSON.stringify({ diff: fc.diff, left: fc.left, bad: j.bad.slice(0, 4), errs })}`);
    await ctx.close();
  }
  await b.close();
  console.log('FAILS', fails);
  process.exit(fails ? 1 : 0);
})();
