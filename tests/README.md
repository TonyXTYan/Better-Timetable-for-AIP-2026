# Regression tests

Browser checks of the built page (`index.html`), run with Playwright and headless Chromium.
Most of them pin the clock with `?now=2026-12-08T11:40` (during the congress) and seed saved
items through `localStorage`, so their results do not depend on today's date.

## Running

```
npm test                          # rebuild, check the two outputs match, run every test but pill
npm run test:full                 # the same plus pill (adds 15 to 25 minutes)
node tests/run.js --only sw,func  # just these tests
node tests/run.js --no-build      # skip the rebuild and the cmp
node tests/run.js --repo <dir>    # test another checkout
```

`run.js` first runs `python3 build_program.py` and checks that `index.html` and
`aip-2026-program.html` are byte-identical, then runs the tests one after another and prints
one PASS or FAIL line per test with its key numbers. It exits non-zero if anything fails.
Each test's full output goes to `tests/out/run/<name>.log`; screenshots and other output go
to `tests/out/<name>/`. `tests/out/` is git-ignored. When a test script dies (non-zero exit,
signal or timeout) its line says so with the first error line; the details are in its log.

Every test also runs on its own: `node tests/<name>.js [repoDir]` (the repo defaults to the
folder above `tests/`). `crash-listcal.js` and `crash-scope.js` are the exceptions: they need
their other arguments too (see their rows below).

Playwright comes from `node_modules` when `npm ci` has been run, otherwise from the global
install (`tests/lib/pw.js`); `run.js` prints which one and its version first. The global
install may be older than the `^1.65.1` in `package.json` (the suite passes on 1.63). The default suite takes about 12 minutes; run it with the
machine otherwise quiet, as several tests time animations.

## The tests

| Test | What it checks | Time |
| --- | --- | --- |
| `audit.js` | 36 page states (desktop and phone, light and dark, high contrast; list, calendars, All week, Participants, My agenda): text contrast, sideways overflow, JS errors. Passes with no contrast failures, no overflow and no errors on any page. Writes `tests/out/audit/audit.json`. | ~70 s |
| `phone.js` | Six touch viewport/text combinations across the program, both calendar directions, whole week, participants and agenda. Checks no page overflow, tappable Export/Streams/Build controls, minimap pointer cancellation and opacity-only Fade with live Reduce Motion. Set `AIP_PHONE_WEBKIT=1` to run in WebKit. | ~20 s |
| `phone-scroll.js` | Real emulated touch gestures for the sticky bar: no fold during drag, one fold after release, stable page spacing, short reversal and return to top, across List, both calendar directions, whole week and Participants. | ~5 s |
| `home-screen.js` | The 10 documented iPhone Duo Safari viewport sizes with synthetic safe areas and zero insets: Export, Display and the Build footer stay inside the usable viewport. Set `AIP_PHONE_WEBKIT=1` for WebKit. Native installation chrome still needs a device or iOS Simulator. | ~15 s |
| `resize.js` | Resizes as a foldable phone and an iPad make them: `--toolbar-h` on the root matches the toolbar after a resize, folded, mid-fold or not (the unfold on crossing the phone width kept the slim 49px). With side insets (the safe-area variables set on the root), the details at each pop-up width, Display options, Move and Build stay inside the usable width; a phone's details, upright or on its side, are a sheet across it. The reader's place: what is at the top of what you read (a card, a calendar's bar or day, a My agenda row, a person) still is after each change of width, there and back (List, with the bar folded too, both day calendars, My agenda, Participants), and when a block above the reader grows 300 or 600ms after the resize, as the page settles on a slow machine; with Chromium's own scroll anchoring off as Safari has none. `RESIZE_CPU=4` slows Chromium's CPU four times; `RESIZE_ONLY=3` runs only that section (1-4). The full-bleed safe-area model (`--sa-*`, viewport-fit=cover): with no insets the gutters and the toolbar's top are as before; with a phone's insets on its side the content keeps off the notch while the header and toolbar run edge to edge, and upright with a top and bottom inset the stuck toolbar's row, the root's `--toolbar-h`, the rulers under it and the page's end keep off them. `RESIZE_BASE=<dir or git revision>` also compares the key elements' boxes with no insets against that build (`RESIZE_BASE=7db9aa4` for the change that brought the model in; adds about a minute and a half). `AIP_PHONE_WEBKIT=1` runs it in WebKit (slower: about 2-3 minutes). | ~1 min |
| `t1-build.js` | Build my agenda: arrow keys move between slots from each control (not with modifiers, not under the details dialog), first and last slot, done screen, the keyboard hint, Expand all and its memory across reloads, reduced motion. | ~10 s |
| `softclash.js` | Possible clashes: which pairs count, the toggle and its persistence, calendars with it off, Hide clash warnings, exports (text, ICS, print). `shots` as second argument also takes screenshots. | ~10 s |
| `anim-leftovers.js` | After list and calendar switches (desktop, vertical calendar, phone, My agenda): no page errors and no element left with a `view-transition-name`. Also prints the page's `[tx]` timing lines and the animations still present. | ~35 s |
| `func.js` | Build my agenda's slot-change motion: ghost and animations (full, reduced, OS reduced), ticks during motion, rapid clicks, focus, stream chips, closing mid-motion, done screen, dragging the slider, Expand all during motion. | ~50 s |
| `chips.js` | Build my agenda's stream chips and breaks motion on desktop, phone and phone landscape, full and reduced motion. | ~80 s |
| `chipmotion.js` | Build my agenda's stream chips, frame by frame on desktop and phone: each slot's cell on the week strip, its tick, time and day labels, the frame, the bubble and each card in sight, for presses one at a time and rapid presses mid-motion. Nothing steps more than a third of its way in a frame or turns back without a new press; once still, the dialog matches a fresh layout with nothing left over; the chip keeps the focus; a slot taken out slides to the nearest one; reduced motion is instant; forced colours work. `--shots` writes contact sheets (0/33/66/100% of a toggle, 1280 and 390 wide) to `tests/out/chipmotion/`; `--cost` prints the strip motion's cost per frame. | ~90 s |
| `func29.js` | Build my agenda's slider glide and key presses (desktop and Pixel 7, full, reduced and fast). | ~2 min |
| `sw.js` | The hero's Now and next switch (Everything / My agenda): default with and without saved items, stable desktop height and tight phone height on switching, focus, memory across reloads, keyboard, after the congress. | ~20 s |
| `roommap.js` | The campus map links: each of the 15 checked rooms gets its MazeMap address, unknown rooms and places that are not rooms get none, "Room B2010 and Room 1050 (overflow)" gets Map and Overflow map; the list card has them on its Open in Indico / Share row in the same style, the details right after the room (a talk's too), the ICS a Map line in DESCRIPTION with LOCATION unchanged; forced colours; no errors (desktop and Pixel 7). Screenshots of a list card and the details, 1280 and 390 wide, in `tests/out/roommap/`. | ~15 s |
| `errors.js` | Loads the page with the real clock: no page or console errors, body class `ready`. | ~2 s |
| `footer.js` | Footer columns at six widths (mouse and touch): sizes, link lines, wrapped links; passes with no page errors. Screenshots in `tests/out/footer/`. | ~10 s |
| `swarm.js` | The footer's Easter egg ("Hey, what does this button do?"), swarm mode, in List, Calendar (day), All week (Calendar) and Horizontal, desktop and phone: a press goes back to the program (its top, or the last place read), the first build plays there in 3-5s on an inert, aria-hidden layer with a hint, and the mode stays (the live note says so, and how to stop); a wheel scroll (and in Horizontal a day scrolled sideways) does not stop it, and what comes into view is built; a click or tap on a card stops it and is swallowed, a key stops it within 400ms and is swallowed; then focus is on `#main`, the DOM is as before (the reader's scroll undone) and nothing is left held, observed or listened to; a press with the program on screen does not scroll; reduced motion moves at once and fades, with no mode; five quick toggles and a resize leave nothing behind; no errors. `shots` adds contact sheets (List 1280 and 390, Horizontal 1280) in `tests/out/swarm/`; `SWARM_ONLY="list 1280,horizontal 390"` runs just those views. | ~4 min |
| `daytab-slide.js` | The day tabs' sliding indicator, frame by frame, for 19 presses (list, calendars, dark vivid XL, My agenda, phone, folded bar, reduced, normal speed): every press ends under its tab and never moves backwards, no errors. | ~95 s |
| `tb-vt.js` | The toolbar under a Morph view change, folded and at the top (a day tab in the calendar and the list, List -> Calendar, Full program -> My agenda), in Chromium and WebKit (`AIP_WEBKIT`, else SKIP): a view transition runs, the bar's group and pair have no background, its old picture is kept under the new one, its face is opaque, and with the transition held at 40 and 200 ms the bar's strip is never one flat colour (Safari showed a flat band). | ~30 s, ~90 s with WebKit |
| `crash-listcal.js` | My agenda with 50 saved items, eight list and calendar switches (desktop vertical, phone horizontal, phone vertical): the tab must not crash. Usage: `node tests/crash-listcal.js <repo or ''> <d1280\|phone> <v\|h> 50 '' 8`. | ~65 s |
| `crash-scope.js` | My agenda with 50 saved items, eight Full program <-> My agenda switches in five views (desktop list, phone list, desktop vertical calendar, phone horizontal and vertical calendars): the tab must not crash, and the page raises no errors. Usage: `node tests/crash-scope.js <repo or ''> <d1280\|phone> <list\|calendar> <h\|v> 50 8`. | ~75 s |
| `viewtiers.js` | Display options' View changes (Morph, Fade, Instant) over 17 presses (List/Calendar, scopes, day tabs, All week, Horizontal/Vertical, Sessions/Talks): Morph uses view transitions; Fade and Instant never call `startViewTransition` (wrapped to count); Fade animates the view's opacity only (plus the toolbar glide's translate), one fade per change; Instant animates nothing of the view (a Vertical day without its slide); the reader's place is the same as Morph's in every tier. Auto step down with the update callback held (pauses over 180 ms in two of three changes, or one over 300 ms but the visit's first): to Fade, the note with the pause in the dialog, kept on reload, forgotten after a week; two slow redraws under Fade (a 560 ms `showView`) step on to Instant; a tier chosen by hand (also the one shown) turns it off, Reset forgets it; reduced motion is instant in every tier with the control's line; arrow keys; phone taps under Fade. | ~2 min |
| `buildfull.js` | Build my agenda's expand button: at desktop sizes the pop-up opens at its usual size, the button fills the screen (more columns, nothing overlapping the title or the close button), reopening keeps it, the same button goes back, Enter works and Escape closes; on a phone or a short landscape window there is no button. The change is a morph of the named dialog (a `bdlg` group animation); with reduced motion the switch is instant. | ~30 s |
| `pill.js` | The segmented switches' sliding pill, frame by frame on screen (screencast) and in the page, over many presses: never vanishes, doubles, jumps, goes back or ends misaligned. Known older symptoms are reported as KNOWN, not FAIL. Only with `--full` or `--only pill`. | ~15-25 min |

`press.js`, `pill.js`, `crash-listcal.js` and `crash-scope.js` store View changes: Morph
before the page loads: what they test is the morph's snapshot, and a page left to choose
steps down to Fade on a slow pause (as their held callbacks and slowed CPU make).

`pill.js` needs the full Chromium build (it launches with `channel: 'chromium'`; the headless
shell shows fewer of these glitches, `SHELL_ONLY=1` uses it anyway). It is slow: the default is a
chosen set of 24 scenarios, 372 presses (15 to 25 minutes); `FULL=1` runs every scenario (about an hour) and
`ONLY=<regex>` picks scenarios. Frames of failing presses go to `tests/out/pill/<name>/frames/`.
