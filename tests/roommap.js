// The campus map links (roomMaps): each checked room's MazeMap address, none for a room
// not on the list or a place that is not a room, two for "Room B2010 and Room 1050
// (overflow)"; the list card's Map on its Open in Indico / Share row; the details' Map
// beside the room; the ICS DESCRIPTION's Map line (LOCATION unchanged); forced colours.
// Screenshots of a list card and the details, 1280 and 390 wide, in tests/out/roommap/.
// usage: node tests/roommap.js [repoDir]
const path = require('path');
const { chromium, devices } = require('./lib/pw');
const { pageUrl, outDir } = require('./lib/paths');
const W = require('./lib/paths').repo(process.argv[2]);
const OUT = outDir('roommap');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const IDS = { B2010: 'H70.B2.B2010', 1050: 'H70.01.1050', 1060: 'H70.01.1060', 1070: 'H70.01.1070', 1080: 'H70.01.1080', 1170: 'H70.01.1170',
  2080: 'H70.02.2080', 2090: 'H70.02.2090', 2100: 'H70.02.2100', 2140: 'H70.02.2140', 2150: 'H70.02.2150',
  3110: 'H70.03.3110', 3180: 'H70.03.3180', 3200: 'H70.03.3200', 3310: 'H70.03.3310' };
const MAP = 'https://maps.sydney.edu.au/?room=';
const COMBINED = 'Room B2010 and Room 1050 (overflow)';
(async () => {
  const b = await chromium.launch();
  for (const prof of ['desk', 'phone']) {
    const tag = `[${prof}]`;
    const ctx = await b.newContext(prof === 'phone' ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const w = prof === 'phone' ? 390 : 1280;
    if (prof === 'phone') await p.setViewportSize({ width: 390, height: 844 });
    // the combined room's session (the opening plenary), its day
    await p.goto(pageUrl(W) + '?now=2026-12-01T09:00');
    await p.waitForTimeout(600);
    const sess = await p.evaluate(c => { for (const d of DATA.days) for (const s of d.slots) if (s.room === c) return { id: s.id, date: d.date }; }, COMBINED);
    await p.goto(pageUrl(W) + `?now=2026-12-01T09:00#day=${sess.date}`);
    await p.waitForTimeout(800);

    if (prof === 'desk') {
      // the mapping
      const m = await p.evaluate(ids => Object.keys(ids).map(n => [n, roomMaps('Room ' + n)]), IDS);
      ok(m.every(([n, r]) => r.length === 1 && r[0].url === MAP + IDS[n] && r[0].label === 'Map'), 'each checked room maps to its ID ' + m.filter(([n, r]) => !(r.length === 1 && r[0].url === MAP + IDS[n])).map(x => x[0]).join(','));
      const none = await p.evaluate(() => ['Room 1051', 'Room 4010', 'Room B2011', 'Belinda Hutchinson Building', 'Sydney Harbour (dinner cruise)', '', null, undefined].map(r => roomMaps(r).length));
      ok(none.every(n => n === 0), 'unknown rooms and places get no link ' + none);
      const two = await p.evaluate(c => roomMaps(c), COMBINED);
      ok(two.length === 2 && two[0].url === MAP + IDS.B2010 && two[0].label === 'Map' && !two[0].over
        && two[1].url === MAP + IDS[1050] && two[1].label === 'Overflow map' && two[1].over, 'the combined room: Map and Overflow map ' + JSON.stringify(two));
      // every room in the data: a link exactly when it names a checked room
      const data = await p.evaluate(() => [...new Set(DATA.days.flatMap(d => d.slots.map(s => s.room)))].map(r => [r, roomMaps(r).length]));
      ok(data.every(([r, n]) => n === (r.match(/Room (B?\d{4})/g) || []).length), 'rooms in the data ' + JSON.stringify(data));
    }

    // the list card: Map on the row with Open in Indico and Share
    const card = await p.evaluate(sid => {
      const c = document.querySelector(`#agenda .card[data-sid="${sid}"]`);
      if (!c) return null;
      const meta = c.querySelector(':scope > .meta'), links = [...meta.querySelectorAll('a.map-link')];
      const ind = [...meta.querySelectorAll('a')].find(a => /Open in Indico/.test(a.textContent)), share = meta.querySelector('.t-share');
      const top = el => Math.round(el.getBoundingClientRect().top);
      const cs = getComputedStyle(links[0]), ci = getComputedStyle(ind);
      return { n: links.length, text: links.map(a => a.textContent), labels: links.map(a => a.getAttribute('aria-label')),
        href: links.map(a => a.href), target: links.every(a => a.target === '_blank' && a.rel === 'noopener'),
        sameRow: links.every(a => top(a) === top(ind) || top(a) === top(share)), sameStyle: cs.fontSize === ci.fontSize && cs.color === ci.color && cs.padding === ci.padding,
        wrapped: links.every(a => a.parentElement.tagName === 'SPAN' && a.parentElement.parentElement === meta) };
    }, sess.id);
    ok(card && card.n === 2 && card.text.join() === 'Map,Overflow map' && card.target && card.wrapped && card.sameStyle
      && card.labels[0] === 'Campus map for Room B2010 (opens in new tab)' && card.labels[1] === 'Campus map for overflow Room 1050 (opens in new tab)',
      tag + ' list card: Map and Overflow map, as Open in Indico ' + JSON.stringify(card));
    if (prof === 'desk') ok(card && card.sameRow, tag + ' list card: on the Indico / Share row');
    // a click on it opens a tab and changes nothing in the page
    const before = await p.evaluate(sid => document.querySelector(`#agenda .card[data-sid="${sid}"]`).outerHTML.length + '|' + location.hash + '|' + !!document.querySelector('dialog[open]'), sess.id);
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null),
      p.evaluate(sid => { const a = document.querySelector(`#agenda .card[data-sid="${sid}"] a.map-link`); a.addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); }, sess.id)]);
    const after = await p.evaluate(sid => document.querySelector(`#agenda .card[data-sid="${sid}"]`).outerHTML.length + '|' + location.hash + '|' + !!document.querySelector('dialog[open]'), sess.id);
    ok(before === after, tag + ' a click leaves the card and page as they were ' + before + ' / ' + after);
    if (pop) await pop.close();
    await p.evaluate(sid => document.querySelector(`#agenda .card[data-sid="${sid}"]`).scrollIntoView({ block: 'center' }), sess.id);
    await p.waitForTimeout(300);
    await p.locator(`#agenda .card[data-sid="${sess.id}"]`).screenshot({ path: path.join(OUT, `card-${w}.png`) });

    // the details: Map beside the room label
    await p.evaluate(sid => openEventDialog(null, sid, ''), sess.id);
    await p.waitForTimeout(700);
    const det = await p.evaluate(() => {
      const room = document.querySelector('#eventContent .ed-room'), links = [...document.querySelectorAll('#eventContent .ed-meta a.map-link')];
      return { room: room.textContent, n: links.length, text: links.map(a => a.textContent), next: room.nextElementSibling === links[0].parentElement && links[0].parentElement.matches('.room-maps'),
        line: links.every(a => Math.abs(a.getBoundingClientRect().top - room.getBoundingClientRect().top) < 12) };
    });
    ok(det.n === 2 && det.next && det.text.join() === 'Map,Overflow map', tag + ' details: links right after the room ' + JSON.stringify(det));
    if (prof === 'desk') ok(det.line, tag + ' details: on the room\'s line');
    await p.locator('#eventDialog').screenshot({ path: path.join(OUT, `details-${w}.png`) });
    // a talk's details: its session's room, with its map
    const tk = await p.evaluate(() => { for (const d of DATA.days) for (const s of d.slots) if (s.room === 'Room 2080' && s.talks.length) return [s.id, s.talks[0].id]; });
    await p.evaluate(([s, t]) => { closeEventDialog(); fillEventDialog(s, t); }, tk);
    const tdet = await p.evaluate(() => [...document.querySelectorAll('#eventContent .ed-meta a.map-link')].map(a => a.href));
    ok(tdet.length === 1 && tdet[0] === MAP + IDS[2080], tag + ' talk details: its session\'s map ' + tdet);
    // no link where the room is the building, a cruise, or empty
    const bare = await p.evaluate(() => DATA.days.flatMap(d => d.slots).filter(s => !/Room /.test(s.room)).map(s => { fillEventDialog(s.id, ''); return document.querySelectorAll('#eventContent a.map-link').length; }));
    ok(bare.length >= 3 && bare.every(n => n === 0), tag + ' details: no map for a place that is not a room ' + bare.join(''));

    if (prof === 'desk') {
      // the ICS
      const ics = await p.evaluate(([sid, tid]) => { state.starred.clear(); state.starred.add(sid); state.starred.add(tid); return buildIcs(); }, [sess.id, tk[1]]);
      const un = ics.replace(/\r\n /g, '');
      const ev = un.split('BEGIN:VEVENT').slice(1);
      const e1 = ev.find(e => e.includes('UID:' + sess.id + '@')), e2 = ev.find(e => e.includes('-' + tk[1] + '@'));
      ok(e1 && e1.includes('Map: ' + MAP + IDS.B2010) && e1.includes('Overflow map: ' + MAP + IDS[1050]) && /LOCATION:Belinda Hutchinson Building\\, The University of Sydney — Room B2010 and Room 1050 \(overflow\)/.test(e1),
        'ICS: the session\'s Map lines, LOCATION as before');
      ok(e2 && /DESCRIPTION:.*\\n\\nMap: https:\/\/maps\.sydney\.edu\.au\/\?room=H70\.02\.2080/.test(e2), 'ICS: a talk\'s Map line');
      // forced colours: the link keeps a link colour
      await p.emulateMedia({ forcedColors: 'active' });
      await p.evaluate(sid => { closeEventDialog(); }, sess.id);
      await p.waitForTimeout(400);
      const fc = await p.evaluate(sid => { const a = document.querySelector(`#agenda .card[data-sid="${sid}"] a.map-link`), r = a.getBoundingClientRect(); return { col: getComputedStyle(a).color, w: r.width, vis: getComputedStyle(a).visibility }; }, sess.id);
      ok(fc.w > 10 && fc.vis === 'visible', 'forced colours: the link shows ' + JSON.stringify(fc));
      await p.emulateMedia({ forcedColors: 'none' });
    }
    ok(!errs.length, tag + ' no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
