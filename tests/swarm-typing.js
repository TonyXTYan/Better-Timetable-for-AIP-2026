// The swarm types text in (87-swarm.js), at 1280 and 320 wide, and Reduce Motion skips it:
//   - a block with text of its own is typed in place by a cursor that is an I-beam while it
//     types and an arrow otherwise (no I-beam while nothing is being typed); the I-beam sits at
//     the typing point; a text block never gets a drag box with its "W × H" tag
//   - text among controls types too: a card's meta line (its star button in the card) is typed,
//     and no text inside a button is ever hidden for typing (but a block that is a button, or sits in
//     one, types its own text, and a talk's row button, .t-open, types as its row's own text)
//   - the rhythm is a person's: each key's time varies, the longest waits come at punctuation
//     and between words, quick runs of keys, different each time, never a wrong key (offsets only
//     go forward, to the text's end)
//   - after a scroll, the blocks that come into view are typed by I-beam cursors too (not swept
//     in), the screen done within a bound
//   - card by card: at any moment the text being typed is in at most N cards (N: 1 to 3, by the
//     number of cursors; a frame or two more while one card hands over to the next), never
//     more cards at once than that by the swarm's own count, and the cards start in reading
//     order; the first screen within about 6s at 1280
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
  const s = window.__ty = { frames: 0, ib: 0, ibMax: 0, ibIdle: 0, near: 0, far: 0, inButton: 0, typed: new Set(), boxes: new Map(), card, cardTyped: false, done: false,
    t0: performance.now(), tFirst: 0, cardFrames: 0, over: 0, cardsMax: 0, order: [] };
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
      // (credited only on screen: what the swarm picked is what was in view, and a line below
      // the fold is a block that comes in later by itself, not the boxed card around it)
      const c = r.cloneRange(); c.collapse(true);
      const q = c.getBoundingClientRect();
      const b = own(r.startContainer); if (b && q.top < innerHeight) s.typed.add(b);
      // A button inside the block typing (a block that is a button itself, a toolbar's, or
      // sits in one, a talk's title, types its own text)
      const btn = r.startContainer.parentElement.closest('button');
      if (btn?.matches('.t-open')) s.rowTyped = true;
      else if (btn && b && b !== btn && b.contains(btn)) { s.inButton++; s.btn = btn.outerHTML.slice(0, 200); }
      if (card?.querySelector('.meta').contains(r.startContainer)) s.cardTyped = true;
      // (kept on screen, as the swarm keeps its I-beam: a line typed below the fold, in a card
      // the screen's edge cuts, has it riding that edge; from the top of a short phone it does)
      if (q.height) starts.push({ x: q.left, y: Math.max(0, Math.min(innerHeight, q.top + q.height / 2)) });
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
    // the cards with text being typed this frame (a block in no card: one more)
    const cards = new Set(ranges.map(r => swarmEgg.card(r.startContainer.parentElement) || 'other'));
    for (const c of cards) if (c !== 'other' && !s.order.includes(c)) s.order.push(c);
    if (cards.size) { s.cardFrames++; s.cardsMax = Math.max(s.cardsMax, cards.size); s.over += cards.size > s.units ? 1 : 0; }
    if (ib && !ranges.length) s.ibIdle++;
    if (swarmEgg.debug().phase === 'on' && !ranges.length) {
      // the build is over: every box against every block typed
      s.done = true;
      s.tFirst = performance.now() - s.t0;
      // (reading order: of each two cards in a row, how often the first comes first in the page)
      let inOrder = 0;
      for (let i = 1; i < s.order.length; i++) if (s.order[i - 1].compareDocumentPosition(s.order[i]) & Node.DOCUMENT_POSITION_FOLLOWING) inOrder++;
      s.orderFrac = s.order.length > 1 ? inOrder / (s.order.length - 1) : 1;
      s.order = s.order.length;
      s.dbgCardsMax = swarmEgg.debug().cardsMax;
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
  // (cards at once, as the swarm sets them: 1 to 3, by how many cursors it has)
  const first = () => { const L = document.querySelector('.swarm-egg'); if (!L) return requestAnimationFrame(first);
    const n = L.querySelectorAll(':scope > div > svg').length; s.units = Math.min(3, Math.max(1, Math.ceil(n / 4))); requestAnimationFrame(step); };
  requestAnimationFrame(first);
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

      // The first build watched frame by frame, from the top: a press goes there before the
      // swarm starts, so the sample (which picks what is on screen) is taken there too.
      await p.evaluate(() => scrollTo({ left: 0, top: 0, behavior: 'instant' }));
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
        // card by card
        assert.ok(s.dbgCardsMax <= s.units, `at most ${s.units} cards at once by the swarm's count (${s.dbgCardsMax})`);
        assert.ok(s.cardsMax <= s.units + 1 && s.over <= Math.max(2, s.cardFrames * 0.05),
          `text typed in at most ${s.units} cards at a time (${s.cardsMax} at most; ${s.over} of ${s.cardFrames} frames over)`);
        assert.ok(s.orderFrac >= 0.8, `cards start in reading order (${(s.orderFrac * 100).toFixed(0)}% of ${s.order})`);
        if (width > 600) assert.ok(s.tFirst < 7000, `the first screen within a bound (${Math.round(s.tFirst)}ms)`);
        console.log('PASS', width, `card by card: ${s.order} cards, at most ${s.cardsMax} typing at once (${s.units} allowed), ${(s.orderFrac * 100).toFixed(0)}% in reading order, first screen ${Math.round(s.tFirst)}ms`);
        assert.deepEqual(s.boxedText, [], 'no drag box with a size tag for a block that types');
        assert.equal(s.inButton, 0, `no text in a control hidden for typing: ${s.btn}`);
        assert.ok(s.card && s.cardTyped, 'a card with a star button types its meta line');
        if (width > 600) assert.ok(s.rowTyped, "a talk's row types its time and speakers");
      } else assert.equal(s.ib, 0, 'no highlights: no typing, no I-beam');
      console.log('PASS', width, `typing with I-beams: ${s.typed} blocks typed, ${s.boxes} boxed, ${s.ibMax} I-beams at most`);

      if (hl && width > 600) {
        // The rhythm, from the steps themselves (a seeded random source, two seeds).
        const r = await p.evaluate(() => {
          const text = 'Hubble images, read star by star, show a history. Billions of years of it: quiet, then not!';
          const seeded = k => () => ((k = (k * 16807) % 2147483647) - 1) / 2147483646;
          const run = seed => {
            const at = swarmEgg.typingSteps(text, seeded(seed)), when = new Array(text.length + 1).fill(-1);
            let last = 0, back = false;
            for (let i = 0; i <= 4000; i++) { const n = at(i / 4000); if (n < last) back = true; for (let j = last; j <= n; j++) if (when[j] < 0) when[j] = i; last = n; }
            const gaps = []; for (let j = 1; j <= text.length; j++) gaps.push({ c: text[j - 1], g: when[j] - when[j - 1] });
            return { back, end: last, gaps };
          };
          const a = run(7), b = run(99);
          const letters = a.gaps.filter(x => /\w/.test(x.c)).map(x => x.g), mean = letters.reduce((x, y) => x + y, 0) / letters.length;
          const sd = Math.sqrt(letters.reduce((x, y) => x + (y - mean) ** 2, 0) / letters.length);
          const punct = a.gaps.filter(x => /[.,:!]/.test(x.c)).map(x => x.g);
          return { back: a.back || b.back, ends: [a.end, b.end], len: text.length, cv: sd / mean, mean,
            punct: Math.min(...punct), quick: letters.filter(g => g < mean * 0.6).length,
            differ: a.gaps.some((x, i) => x.g !== b.gaps[i].g) };
        });
        assert.ok(!r.back && r.ends.every(e => e === r.len), `offsets only go forward, to the end: ${JSON.stringify(r.ends)}`);
        assert.ok(r.cv > 0.25, `each key's time varies (cv ${r.cv.toFixed(2)})`);
        assert.ok(r.punct > r.mean * 1.4, `a pause at each punctuation mark (${r.punct} vs ${r.mean.toFixed(1)})`);
        assert.ok(r.quick >= 3, `quick keys among them (${r.quick})`);
        assert.ok(r.differ, 'different each time');
        console.log('PASS', width, `typing rhythm: cv ${r.cv.toFixed(2)}, ${r.quick} quick keys, pauses at punctuation`);
      }

      if (hl) {
        // After a scroll: what comes into view is typed by I-beams, within a bound.
        await p.evaluate(units => { const s = window.__sc = { ib: 0, stop: false, frames: 0, over: 0, max: 0 }; const step = () => { if (s.stop) return; s.ib += document.querySelectorAll('.swarm-egg .swarm-ibeam').length;
          const hl = CSS.highlights.get('swarm-untyped'), cards = new Set([...(hl || [])].map(r => swarmEgg.card(r.startContainer.parentElement) || 'other'));
          if (cards.size) { s.frames++; s.max = Math.max(s.max, cards.size); if (cards.size > units) s.over++; }
          requestAnimationFrame(step); }; requestAnimationFrame(step); }, s.units);
        const d0 = await p.evaluate(() => swarmEgg.debug());
        for (let i = 0; i < 3; i++) { await p.evaluate(h => scrollBy(0, Math.round(h * 0.4)), height); await p.waitForTimeout(120); }
        const t0 = Date.now();
        // (done: nothing in view still hidden by the swarm or left to type)
        await p.waitForFunction(() => !CSS.highlights.get('swarm-untyped')?.size && ![...document.querySelectorAll('#main [style*="opacity: 0"]')]
          .some(n => { const r = n.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; }), null, { timeout: 15000, polling: 100 });
        const took = Date.now() - t0;
        const d1 = await p.evaluate(() => { window.__sc.stop = true; return { ...swarmEgg.debug(), ...window.__sc }; });
        const typed = d1.typed - d0.typed, drawn = d1.drawn - d0.drawn, swept = d1.swept - d0.swept;
        assert.ok(d1.ib > 0 && typed >= 3, `I-beams type after a scroll (${typed} typed, ${d1.ib} I-beam frames)`);
        assert.ok(typed >= 0.6 * (drawn + swept), `most blocks after a scroll typed by a cursor (${typed} of ${drawn} drawn, ${swept} without a cursor)`);
        assert.ok(took < 12000, `the screen done within a bound (${took}ms)`);
        // (cards past their wait come in typed fast without a cursor: a few more at once, briefly)
        assert.ok(d1.over <= Math.max(3, d1.frames * 0.15), `after a scroll, card by card too (${d1.max} at most, ${d1.over} of ${d1.frames} frames over ${s.units})`);
        console.log('PASS', width, `after a scroll: ${typed} typed by I-beams, ${drawn - typed} dragged, ${swept} without a cursor, done in ${took}ms`);
      }
      await stopAndCheck(p, width, height, before, '#main', inert0);
      assert.deepEqual(errors, []);
      await c.close();
      console.log('PASS', width, 'clean stop after typing');
    }
  } finally { await b.close(); }
  console.log('ALL PASS');
})().catch(e => { console.error(e); process.exitCode = 1; });
