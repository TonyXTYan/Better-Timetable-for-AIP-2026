// The swarm types text in (87-swarm.js), at 1280 and 320 wide, and Reduce Motion skips it:
//   - a block with text of its own is typed in place by a cursor that is an I-beam while it
//     types and an arrow otherwise (no I-beam while nothing is being typed); the I-beam sits at
//     the typing point; a text block never gets a drag box with its "W × H" tag
//   - text among controls types too: a card's meta line (its star button in the card) is typed,
//     and no text inside a button is ever hidden for typing (but a block that is a button, or sits in
//     one, types its own text)
//   - a long line (longer than a block types in full) keeps its markup, links and wrapping
//   - a key (a tap on a phone) stops it: the DOM as it was, no highlight left, nothing held,
//     observed or listened to, nothing left inert
// usage: node tests/swarm-typing.js [repoDir]   (AIP_PHONE_WEBKIT=1: in WebKit)
const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40';
const wk = process.env.AIP_PHONE_WEBKIT === '1';

// Watches the first build, once a frame, until it ends: I-beams and arrows, where each I-beam
// is against the typing points (the starts of the hidden ranges), every drag box at its
// largest, and the picked blocks that were typed (a range inside them, theirs and not a
// block's inside them). Also the card with a star button whose meta line should type.
const SAMPLE = () => {
  const picked = swarmEgg.pick(), set = new Set(picked);
  const own = n => { for (let e = n.parentElement; e; e = e.parentElement) if (set.has(e)) return e; return null; };
  const card = picked.find(c => c.matches('.card') && c.querySelector('.star') && c.querySelector('.meta')?.textContent.trim());
  const s = window.__ty = { frames: 0, ib: 0, ibMax: 0, ibIdle: 0, near: 0, far: 0, inButton: 0, typed: new Set(), boxes: new Map(), card, cardTyped: false, done: false };
  const xy = n => { const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(n.style.transform); return m ? { x: +m[1], y: +m[2] } : null; };
  const step = () => {
    const L = document.querySelector('.swarm-egg');
    if (s.done) return;
    if (!L) return void (s.frames ? 0 : requestAnimationFrame(step)); // (until the layer comes)
    s.frames++;
    const hl = CSS.highlights.get('swarm-untyped');
    const ranges = hl ? [...hl] : [];
    const starts = [];
    for (const r of ranges) {
      // A button inside the block typing (a block that is a button itself, a toolbar's, or
      // sits in one, a talk's title, types its own text)
      const b = own(r.startContainer); if (b) s.typed.add(b);
      const btn = r.startContainer.parentElement.closest('button');
      if (btn && b && b !== btn && b.contains(btn)) { s.inButton++; s.btn = btn.outerHTML.slice(0, 200); }
      if (card?.querySelector('.meta').contains(r.startContainer)) s.cardTyped = true;
      const c = r.cloneRange(); c.collapse(true);
      const q = c.getBoundingClientRect(); if (q.height) starts.push({ x: q.left, y: q.top + q.height / 2 });
    }
    let ib = 0;
    for (const d of L.querySelectorAll(':scope > div')) {
      const icon = d.querySelector(':scope > svg');
      if (!icon) {
        // a drag box: its rectangle at its largest
        if (d.querySelector('span')?.textContent.includes('×')) {
          const p = xy(d), w = parseFloat(d.style.width), h = parseFloat(d.style.height);
          const k = d; const prev = s.boxes.get(k);
          if (p && (!prev || w * h > prev.w * prev.h)) s.boxes.set(k, { x: p.x, y: p.y, w, h });
        }
        continue;
      }
      if (!icon.classList.contains('swarm-ibeam')) continue;
      ib++;
      const p = xy(d); if (!p) continue;
      const pt = { x: p.x, y: p.y + 10 };
      if (starts.some(q => Math.hypot(q.x - pt.x, q.y - pt.y) < 30)) s.near++; else s.far++;
    }
    s.ib += ib; s.ibMax = Math.max(s.ibMax, ib);
    if (ib && !ranges.length) s.ibIdle++;
    if (swarmEgg.debug().phase === 'on' && !ranges.length) {
      // the build is over: every box against every block typed
      s.done = true;
      const rect = n => n.getBoundingClientRect();
      s.boxedText = [...s.typed].filter(n => [...s.boxes.values()].some(b => {
        const r = rect(n), l = Math.max(0, r.left), t = Math.max(0, r.top);
        return Math.abs(b.x - l) < 1 && Math.abs(b.y - t) < 1 && Math.abs(b.w - (Math.min(innerWidth, r.right) - l)) < 1 && Math.abs(b.h - (Math.min(innerHeight, r.bottom) - t)) < 1;
      })).map(n => n.className || n.tagName);
      s.arrowsAfter = L.querySelectorAll(':scope > div > svg:not(.swarm-ibeam)').length;
      s.ibAfter = L.querySelectorAll('.swarm-ibeam').length;
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
const result = p => p.evaluate(() => { const s = window.__ty; return { ...s, typed: s.typed.size, boxes: s.boxes.size, card: !!s.card }; });

const stopAndCheck = async (p, width, height, html, sel, inert0) => {
  // (on a phone it may first go back to the program; it plays from there)
  await p.waitForFunction(() => document.querySelector('.swarm-egg'), null, { timeout: 5000 });
  await p.waitForTimeout(400);
  if (width < 600) await p.touchscreen.tap(4, Math.round(height / 2)); else await p.keyboard.press('Escape');
  await p.waitForFunction(() => !swarmEgg.running && !document.querySelector('.swarm-egg') && !window.CSS.highlights?.has('swarm-untyped'));
  await p.waitForTimeout(1100); // (the last click eater goes after 1s)
  const after = await p.evaluate(s => ({ html: document.querySelector(s).innerHTML, inert: document.querySelectorAll('[inert]').length, d: swarmEgg.debug() }), sel);
  assert.equal(after.html, html, 'DOM restored exactly');
  assert.equal(after.inert, inert0, 'inert as it was');
  assert.deepEqual([after.d.observers, after.d.listeners, after.d.held, after.d.layers], [0, 0, 0, 0], 'nothing held, observed or listened to');
  assert.equal(await p.evaluate(() => document.querySelector('dialog[open]')?.id || null), null);
};

(async () => {
  const b = await (wk ? webkit : chromium).launch(!wk && process.env.AIP_CHROME ? { executablePath: process.env.AIP_CHROME } : {});
  try {
    for (const [width, height, motion] of [[1280, 960, 'no-preference'], [320, 600, 'no-preference'], [390, 844, 'reduce']]) {
      const c = await b.newContext({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600, reducedMotion: motion });
      const p = await c.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(url); await p.waitForFunction(() => document.body.classList.contains('ready'));
      const plain = await p.evaluate(() => {
        const el = document.querySelector('.sub-full');
        if (innerWidth > 600) el.append(' A deliberately long example should keep its links, spacing, and the same wrapping while the cursor types it. It can be longer than the old limit.');
        return el.innerHTML;
      });
      const inert0 = await p.evaluate(() => document.querySelectorAll('[inert]').length);
      // Same footer control, but no forced scroll to its location during the test.
      await p.evaluate(() => { document.getElementById('swarmEggBtn').click(); });
      if (motion === 'reduce') {
        await p.waitForFunction(() => !swarmEgg.running && !document.querySelector('.swarm-egg-fade'));
        assert.equal(await p.locator('.swarm-egg, .swarm-ibeam').count(), 0);
        assert.deepEqual(errors, []);
        await c.close();
        console.log('PASS Reduce Motion skips cursors and typing');
        continue;
      }
      const hl = await p.evaluate(() => typeof Highlight === 'function' && !!CSS.highlights);
      if (width > 600 && hl) {
        await p.waitForFunction(() => {
          const sub = document.querySelector('.sub-full'), r = CSS.highlights.get('swarm-untyped');
          return r && [...r].some(a => sub.contains(a.startContainer) && sub.contains(a.endContainer));
        }, null, { timeout: 8000 });
        assert.equal(await p.locator('.sub-full').innerHTML(), plain);
      }
      await stopAndCheck(p, width, height, plain, '.sub-full', inert0);
      assert.equal(await p.locator('.sub-full').innerHTML(), plain);
      console.log('PASS', width, 'long text keeps its markup, clean stop');

      // At the program: the first build watched frame by frame.
      await p.evaluate(() => scrollTo({ left: 0, top: document.getElementById('agenda').getBoundingClientRect().top + scrollY - 60, behavior: 'instant' }));
      await p.waitForTimeout(900);
      const before = await p.evaluate(() => document.getElementById('main').innerHTML);
      await p.evaluate(SAMPLE);
      await p.evaluate(() => swarmEgg.play());
      await p.waitForFunction(() => window.__ty.done, null, { timeout: 12000 });
      const s = await result(p);
      if (hl) {
        assert.ok(s.ibMax >= 2, `I-beams while typing (at most ${s.ibMax} at once)`);
        assert.equal(s.ibIdle, 0, 'no I-beam while nothing is typed');
        assert.ok(s.near / (s.near + s.far) >= 0.9, `the I-beam is at the typing point (${s.near} near, ${s.far} away)`);
        assert.ok(s.ibAfter === 0 && s.arrowsAfter >= 3, `arrows once the build is over (${s.arrowsAfter} arrows, ${s.ibAfter} I-beams)`);
        assert.ok(s.typed >= 5, `blocks typed (${s.typed})`);
        assert.deepEqual(s.boxedText, [], 'no drag box with a size tag for a block that types');
        assert.equal(s.inButton, 0, `no text in a control hidden for typing: ${s.btn}`);
        assert.ok(s.card && s.cardTyped, 'a card with a star button types its meta line');
      } else assert.equal(s.ib, 0, 'no highlights: no typing, no I-beam');
      console.log('PASS', width, `typing with I-beams: ${s.typed} blocks typed, ${s.boxes} boxed, ${s.ibMax} I-beams at most`);
      await stopAndCheck(p, width, height, before, '#main', inert0);
      assert.deepEqual(errors, []);
      await c.close();
      console.log('PASS', width, 'clean stop after typing');
    }
  } finally { await b.close(); }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exitCode = 1; });
