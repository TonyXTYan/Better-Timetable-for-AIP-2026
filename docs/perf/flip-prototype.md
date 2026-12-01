# r47: our own morph engine (FLIP), a prototype, and why the owner saw jitter and Fade

**Status: shelved (2026-12-01).** The browser's own morph (view transitions) stays the default.
On the owner's Mac it feels better than this engine. The engine stays on this branch behind
`?engine=flip`, with the press-time prediction (`?d22=1`) and a timing readout (`?hud=1`). The
findings that also help the view-transition path are being ported to dev separately. See
section 19 for why it was shelved and what a revival would need.

Branch `proto/flip-engine-r47` (from dev at `cd2d948`). The owner, on an Apple M5 Max, was
stepped down from Morph to Fade by the page and sees the black highlight jitter on the day
tabs. Approved: a prototype of our own morph engine (no snapshots), benchmarked before
deciding on the full build, the same code for Chromium, Safari and Firefox.

All measurements: this container's headless Chromium (157), software compositing, 4 cores
shared. Headless draws every frame on the CPU, so absolute frame times are worse than on a
device with a GPU, most of all for view transitions (each named element is a texture) and
for many composited layers. Compare engines with each other here, not with a device.

## 1. Diagnosis

### (a) The day tabs' highlight jitter

Tool: `tools/perf/jitter.js` (+ `jitter.py`): per day-tab press a CDP screencast (every
frame, 1 CSS px per pixel) and each rAF's main-thread reading of `#daytabs::before`; the
pill's two edges are read along one row of each frame. Morph forced (`display.vx='morph'`),
calendar and list, desktop 1280 (mouse held 100ms) and phone 390 (tap), CPU 1x and 4x,
presses Tue>Wed>Tue>Thu>Tue.

Two causes, both seen in the frames:

1. **The pressed tab is painted over the sliding highlight.** `:active{scale:.95;filter:var(--press)}`
   (styles.css, the shared press feedback) makes the pressed tab a stacking context. Its own
   background layer (`.daytab::before`: the card colour, or the hover colour under the mouse,
   `z-index:-2/-1`, meant to sit *under* the strip's `::before` highlight at `z-index:0`) is
   then painted inside the tab, above the highlight. So the highlight's leading edge slides
   *under* the target tab and vanishes; at the release (and over the 160ms scale-back) the tab
   stops being a stacking context and the highlight pops out over it. Desktop 1x calendar,
   a typical press (ms from the press: left, right edge of the black run):
   `168: 557-732, 185: 571-732, 202: 598-732, 235: 645-820` — the right edge held at 732
   (the Wed tab's left border) for three frames while the left edge moves, then the full
   width at once. jitter.py counts it as width wobble (`wob`, frames with the width outside
   its start/end range: 8-12 per press in the first run, 1-3 in the second) and width
   reversals (`wrev`: 1 in nearly every desktop press). **Experiment** (`--nopress 1`: the
   pressed tab without scale and filter): desktop 1x calendar `wob` 3/1/0/1 -> 0/0/0/0,
   `wrev` 1/1/0/1 -> 0/0/0/0. This does not depend on the tier, the GPU or the browser:
   it happens in Fade too, which is where the owner is (Fade, desktop 1x calendar: `wob`
   3/3/1/2, `wrev` 1/1/1/1; without the press scale and filter 0/0/0/0 and 0/0/0/0). It is
   the likely "jitter" the owner sees. (On the phone the remaining `wob` is the strip scrolling the target tab into view,
   the pill running into the strip's masked edge: not a defect.)
2. **Morph's stand-still mid-slide.** Under Morph the slide begins at the press, is held
   while the browser takes its pictures (`segFreeze`) and goes on from the first moving
   frame: one stand-still per press of 67-117ms at desktop/phone 1x (`gap`), 350-667ms on
   the first press at 4x (later presses at 4x take no snapshot: the guards' "heavy"). Seen as
   stop-and-go, then the remaining travel in larger steps (`jump`, `maxStep` 55-108px).

| config | Morph stand-still (gap, ms, 4 presses) | width wobble frames | width reversals |
|---|---|---|---|
| d1280 1x cal | 83, 83, 83, 67 | 3, 1, 0, 1 | 1, 1, 0, 1 |
| d1280 1x cal, no press scale/filter | 100, 83, 83, 83 | 0, 0, 0, 0 | 0, 0, 0, 0 |
| d1280 1x list | 117, 83, 67, 100 | 0, 2, 1, 1 | 2, 1, 1, 1 |
| d1280 4x cal | 350 (first; then no snapshot: 33, 33, 67) | 4, 3, 1, 2 | 1, 1, 1, 1 |
| d1280 4x list | 483 (first; then 33, 33, 50) | 0, 4, 1, 1 | 2, 1, 1, 1 |
| p390 1x cal | 83, 83, 67, 67 | strip edge | 0, 0, 1, 0 |
| p390 4x cal | 667 (first; then 17, 17, 17) | strip edge | 0, 0, 1, 1 |

(The first list press at desktop is also the toolbar folding under the scrolled list: its
`back`/`dbl` counts are the toolbar moving, not the pill.)

Fix (not applied by default; the prototype applies it with the flag on, `html.flip-on`):
no press scale or filter on a day tab while the highlight is on
(`.daytabs.seg-ind>.daytab:active{scale:none;filter:none}`), the highlight's slide from
pointerdown being the press feedback. One rule; it can ship on its own now, in every tier.

### (b) Why a fast machine can exceed the step-down threshold

`vxPause(ms)` (38-tx.js) is `startViewTransition -> ready`. Broken down with `?txprof=1`,
desktop 1280 1x, 50 saved, Morph chosen, 5 presses each from a fresh page (ms, per sample):

| switch | pause | old picture (svt->cb) | our redraw (render+layout) | our place (layLand) | our scans+plan | new picture (after1->ready) | ready->first anim |
|---|---|---|---|---|---|---|---|
| All week list->cal (21,797 nodes) | 212*, 106, 134, 194, 125 | 16-28 | 117*, 35, 46, 67, 41 | 20-40 | 5-10 | 24-45 | 66-87 |
| All week cal->list | 230*, 182, 197, 196, 167 | 46-58 | 46*, 44, 37, 36, 35 | 19-28 | 27-46 | 33-42 | 87-124 |
| day list->cal | 106, 111, 97, 104, 115 | 15-29 | 31-57 | 15-23 | 3-5 | 12-19 | 36-54 |
| day cal->list | 124, 96, 86, 96, 81 | 22-27 | 13-19 | 11-20 | 20-39 | 11-21 | 22-59 |
| Full program<->My agenda, list | 60-125 | 7-24 | 13-27 | 6-14 | 8-42 | 6-20 | 34-66 |
| day tabs (calendar) | 66-134 | 26-39 | 24-62 | 0-1 | 1-10 | 8-18 | 25-64 |

(* the visit's first, drawn from cold.) A CDP trace of All week cal->list (pause 212ms):
svt->cb 52ms (style recalc 25, paint/prepaint/layerize 15), cb->after1 121ms (our
function: style 47, layout 21), after1->ready 39ms (style 26, prepaint 6).

Findings:
- **The threshold counts our own work.** Of the pause, our redraw, place keeping and scans
  are 45-60% (All week cal->list: about 100 of 180-230ms), the same work Fade does too.
  Only the two pictures (svt->cb, after1->ready: 40-100ms here) are what Fade saves.
- **It counts the cold first switch** in the two-in-three rule (only the over-300ms rule
  skips the visit's first): the first All week switch pays a cold redraw (117 vs 35-67ms).
- **It misses part of the stand-still.** After ready the screen still shows the old picture
  until the transition's first animation frame: 22-124ms more here (`start`), uncounted.
  (Those `start` figures were taken with txprof's own frame watch on, which inflated them;
  see the next point. The screencast benchmark below, with it off, still shows Morph's
  stand-still well over its `pause` at 4x.)
  (`?txprof=1`'s own watch for that frame, `txpMotion`, called `document.getAnimations()`
  every frame and cost 30-50ms a frame on the All week list in a view transition, slowing
  what it measured: off with `&txmo=0`, used by the r47 benchmarks.)
- Why a fast Mac can still go over 180ms twice in three: the pictures are taken at the
  device's pixel ratio (a Retina screen has 4x the pixels of DPR 1, and every named item
  is a texture of its own); our redraw of the All week list is 35-120ms even at 1x here; a
  busy moment (another tab, GC) adds to the same number. Two All week switches in a row at
  ~190ms is enough. (Safari's view transitions, if the owner uses Safari, have their own
  snapshot costs we have not measured: no WebKit here.)

Recommended now, independent of the engine decision (small, in 38-tx.js):
1. Count only the pictures: `vxPause` takes `pause - redraw - after` (svt->cb plus
   after1->ready, both already timed in txStart), which is what Fade would save; keep 180
   and 300ms against that, or lower them (100/200) since the redraw is out.
2. Skip the visit's first morph in the two-in-three rule too, as the over-300 rule does.
3. Optionally add the wait from ready to the first moving frame (one rAF after ready) to the
   picture time, as it is screen stand-still too.
With (1) the measured All week pauses here (100-130ms of pictures at 1x) stay under 180.

## 2. The prototype engine

`src/js/35-flip.js` (~200 lines), hooks in `38-tx.js` (`txStart`, `txFreezes`,
`txSlideFirst`), `display.engine` in `88-display-move.js`, one CSS rule. Opt-in:
`?engine=flip` (or a stored `display.engine:'flip'`; `?engine=vt` forces it off). With the
flag off nothing in it runs (`flipFor()` is false, `flipCut()` a no-op).

Covers, under the Morph tier: List <-> Calendar (day Horizontal and Vertical, All week),
Full program <-> My agenda (list and calendar), and day tabs within the days. Other changes
keep their view transitions; reduced motion is Instant as before.

How a change runs (reads, then writes):
1. **Read the old view.** `mxScan` (the morph's own keys, `MX_ITEM`, `mxSafe`, block index,
   margins: the screen plus half a screen, the old keys a screen and a half) gives each
   item's rect; nested items (a talk in its card) go with their outermost item.
2. **Ghosts.** The old items on screen (at most 160, phone 60) are cloned (`cloneNode`), ids
   removed, `position:fixed` at their old rects, each inside shallow copies of its ancestors
   set to `display:contents` (so the page's descendant rules still style it, nothing lays it
   out), under a root carrying the old `body` classes; added to the page only once the new
   view is measured.
3. **Draw** the new view in place: the switch's own `fn` (layPrep/showView/layLand,
   scopeGo, rerender), so place keeping and the saved-view caches are exactly as before.
   `overflow-anchor:none` meanwhile.
4. **Read the new view** (`mxScan` again, the old keys kept).
5. **Animate** (Web Animations only): an item in both views moves from its old rect by
   `translate` (from the old top left to its own) with an `inset()` clip from the old size
   to its own (never `scale`: text keeps its size); its ghost goes the same way at its old
   size, clipped to the new size, fading out (120ms x speed). Old-only items: the ghost
   fades where it was. New-only items in sight rise into place (a short `translate`,
   staggered). `#main` fades in under it all (opacity), so the grid, headings and rulers
   come in with the page. List time blocks holding a moving item are drawn whole meanwhile
   (`content-visibility:visible`, as `mxShow` does), restored at the end. Day tabs: no pairs,
   `#main` slides 24px and fades in.
6. **Interruption.** A new change measures items where they show (a running `translate` is in
   their rects) before ending the last one (its ghosts removed), so it goes on from there.
7. The switch's highlight is never frozen: `txFreezes` is false, so it slides on the
   compositor from the press (the Fade path), and with the flag on the pressed day tab keeps
   no scale or filter (1a).

Not done in the prototype: covers (stuck heads, lane names) and time marks are not
cross-faded on their own (marks pair as items in List <-> Calendar; heads come in with
`#main`); ghosts are drawn above the calendar's own stuck heads (z-index 49, under the
toolbar); a page scrolled by the reader during a change leaves the ghosts where they were
(fixed); per-ghost costs (below).

## 3. Benchmarks

Tools: `measure.js --engine flip|vt --bench 1` (real page; a screencast of each press,
read by `frames.py`); `stress.js` + `stress.html` (N items, all on screen, both layouts).
Columns (ms from the press, medians of 4 presses after 1 warm-up, 50 saved):
- **first**: the page's first visible change below the toolbar (press -> first motion).
- **screen pause**: the longest time nothing on the screen moved, from the press until the
  switch is at rest (the highlight's slide counts as movement), median (p90).
- **frame p50/p95/max**: intervals between changed frames while the view moves.
- **items**: flip: items moved + rising + ghosts; morph: named elements.
- f / m / fd: the prototype (flip, under Morph) / Morph (view transitions) / Fade.

#### Desktop 1280, CPU 1x

| switch | dir | first f/m/fd | screen pause f/m/fd (p90) | frame p50 f/m/fd | frame p95 f/m/fd | max f/m/fd | items f/m | redraw f/m/fd |
|---|---|---|---|---|---|---|---|---|
| layout-day | list→cal | 152/213/127 | 53 (58)/85 (90)/86 (92) | 21/24/26 | 35/50/61 | 38/69/86 | 16/7 | 26/30/32 |
| layout-day | cal→list | 126/196/146 | 51 (63)/144 (154)/50 (52) | 24/24/28 | 35/34/42 | 51/144/44 | 14/6 | 10/15/14 |
| layout-week | list→cal | 170/294/149 | 51 (62)/170 (182)/56 (71) | 25/47/30 | 38/84/52 | 43/127/56 | 84/66 | 33/48/38 |
| layout-week | cal→list | 192/370/149 | 78 (96)/160 (180)/56 (97) | 29/54/27 | 52/108/47 | 78/122/53 | 106/28 | 23/35/24 |
| scope-list | prog→agenda | 119/185/125 | 58 (67)/114 (125)/44 (53) | 20/33/19 | 34/71/24 | 37/114/26 | 13/4 | 6/15/8 |
| scope-list | agenda→prog | 147/215/133 | 58 (72)/97 (131)/45 (50) | 21/27/22 | 31/62/26 | 58/97/28 | 14/5 | 10/13/10 |
| scope-cal | prog→agenda | 100/170/100 | 49 (52)/98 (105)/45 (48) | 23/25/28 | 31/56/35 | 32/98/36 | 10/10 | 14/25/14 |
| scope-cal | agenda→prog | 100/178/116 | 51 (70)/57 (58)/48 (52) | 23/22/29 | 31/28/40 | 36/30/43 | 11/5 | 18/25/18 |
| day-h | next | 96/181/123 | 53 (76)/54 (57)/65 (73) | 21/24/25 | 49/32/47 | 53/34/65 | 0/10 | 16/30/18 |
| day-h | prev | 107/188/95 | 69 (73)/50 (60)/68 (71) | 26/24/26 | 42/35/44 | 69/41/65 | 0/9 | 22/30/17 |

#### Desktop 1280, CPU 4x

| switch | dir | first f/m/fd | screen pause f/m/fd (p90) | frame p50 f/m/fd | frame p95 f/m/fd | max f/m/fd | items f/m | redraw f/m/fd |
|---|---|---|---|---|---|---|---|---|
| layout-day | list→cal | 487/494/322 | 87 (100)/263 (296)/88 (96) | 23/23/22 | 43/56/70 | 57/102/78 | 16/7 | 99/93/118 |
| layout-day | cal→list | 402/562/345 | 74 (86)/338 (350)/71 (80) | 29/26/28 | 63/39/54 | 63/147/60 | 14/6 | 63/41/59 |
| layout-week | list→cal | 568/739/531 | 90 (108)/513 (564)/74 (120) | 28/41/26 | 45/62/62 | 51/70/66 | 84/10 | 153/165/183 |
| layout-week | cal→list | 621/1257/392 | 155 (236)/878 (931)/62 (67) | 34/55/27 | 56/99/34 | 66/105/35 | 106/28 | 111/126/104 |
| scope-list | prog→agenda | 320/512/287 | 70 (76)/336 (437)/68 (79) | 22/31/18 | 35/69/27 | 38/97/41 | 13/4 | 32/38/32 |
| scope-list | agenda→prog | 420/605/361 | 67 (70)/365 (376)/61 (67) | 22/28/20 | 37/69/27 | 65/125/30 | 14/5 | 38/36/33 |
| scope-cal | prog→agenda | 224/452/216 | 63 (90)/203 (236)/80 (100) | 22/31/24 | 31/68/35 | 36/117/36 | 10/10 | 70/100/68 |
| scope-cal | agenda→prog | 270/529/239 | 63 (84)/332 (430)/70 (78) | 21/28/23 | 35/36/39 | 40/40/46 | 11/5 | 128/160/89 |
| day-h | next | 268/273/238 | 87 (95)/90 (193)/85 (98) | 24/22/25 | 39/54/52 | 53/74/72 | 0/10 | 93/94/88 |
| day-h | prev | 259/341/255 | 76 (89)/128 (357)/93 (110) | 22/25/27 | 36/37/42 | 57/44/52 | 0/9 | 77/130/86 |

#### Phone 390, CPU 1x

| switch | dir | first f/m/fd | screen pause f/m/fd (p90) | frame p50 f/m/fd | frame p95 f/m/fd | max f/m/fd | items f/m | redraw f/m/fd |
|---|---|---|---|---|---|---|---|---|
| layout-day | list→cal | 110/145/114 | 51 (62)/57 (69)/83 (84) | 16/16/17 | 21/21/32 | 51/32/83 | 7/4 | 23/22/29 |
| layout-day | cal→list | 109/147/101 | 51 (71)/97 (97)/68 (91) | 17/16/17 | 21/21/48 | 51/97/68 | 7/6 | 11/11/10 |
| layout-week | list→cal | 143/214/136 | 39 (39)/109 (132)/98 (100) | 17/17/17 | 32/26/36 | 34/70/98 | 23/9 | 43/49/36 |
| layout-week | cal→list | 150/198/118 | 40 (41)/105 (122)/86 (94) | 17/17/17 | 21/24/34 | 28/48/86 | 28/9 | 22/26/22 |
| scope-list | prog→agenda | 105/129/83 | 85 (86)/94 (125)/76 (85) | 17/17/17 | 39/33/46 | 85/94/76 | 5/1 | 8/7/7 |
| scope-list | agenda→prog | 116/186/102 | 69 (69)/165 (166)/69 (96) | 17/17/17 | 21/20/19 | 69/165/69 | 5/0 | 10/22/10 |
| scope-cal | prog→agenda | 100/138/96 | 150 (166)/81 (97)/125 (154) | 17/16/16 | 19/30/23 | 150/81/125 | 4/11 | 22/25/22 |
| scope-cal | agenda→prog | 109/147/87 | 39 (46)/62 (67)/39 (40) | 17/17/16 | 19/19/18 | 20/20/19 | 4/8 | 26/33/23 |
| day-h | next | 75/140/76 | 36 (42)/49 (50)/132 (136) | 16/17/17 | 20/20/33 | 23/28/132 | 0/10 | 18/25/20 |
| day-h | prev | 70/129/80 | 39 (40)/45 (52)/92 (102) | 17/17/16 | 19/33/27 | 26/36/92 | 0/9 | 15/22/15 |

#### Phone 390, CPU 4x

| switch | dir | first f/m/fd | screen pause f/m/fd (p90) | frame p50 f/m/fd | frame p95 f/m/fd | max f/m/fd | items f/m | redraw f/m/fd |
|---|---|---|---|---|---|---|---|---|
| layout-day | list→cal | 415/452/390 | 68 (68)/330 (354)/255 (283) | 17/16/16 | 23/27/196 | 67/34/255 | 7/4 | 117/105/131 |
| layout-day | cal→list | 394/426/399 | 78 (85)/296 (311)/262 (281) | 16/17/17 | 22/24/199 | 77/110/262 | 7/6 | 48/36/54 |
| layout-week | list→cal | 660/637/549 | 199 (284)/490 (569)/277 (282) | 16/16/17 | 31/32/213 | 34/75/277 | 23/9 | 220/172/244 |
| layout-week | cal→list | 585/733/398 | 168 (334)/534 (577)/282 (293) | 17/16/17 | 22/26/210 | 58/47/282 | 28/9 | 149/120/116 |
| scope-list | prog→agenda | 334/417/274 | 60 (65)/251 (267)/66 (75) | 17/16/17 | 20/24/19 | 23/136/50 | 5/1 | 29/37/42 |
| scope-list | agenda→prog | 489/528/348 | 101 (203)/341 (444)/54 (61) | 17/16/17 | 36/30/18 | 85/192/19 | 5/0 | 75/43/60 |
| scope-cal | prog→agenda | 276/472/267 | 71 (77)/292 (428)/166 (206) | 17/16/16 | 23/39/79 | 64/113/166 | 4/11 | 108/110/116 |
| scope-cal | agenda→prog | 378/562/280 | 92 (102)/417 (519)/55 (67) | 17/16/17 | 33/22/18 | 92/27/19 | 4/8 | 138/194/129 |
| day-h | next | 226/274/244 | 84 (87)/143 (227)/140 (148) | 17/17/17 | 19/75/69 | 26/127/140 | 0/10 | 86/115/85 |
| day-h | prev | 252/238/248 | 98 (136)/108 (191)/106 (115) | 17/17/16 | 20/50/61 | 21/98/106 | 0/9 | 86/89/110 |

### Stress: N items all moving (stress.html)

The same technique in a page of its own (flip: N moved + up to N ghosts; vt: every item
named, the browser's own group animations; fade: swap and fade). `busy` is the main thread
held by the change; `vt pause` is startViewTransition -> ready. VT at N=400 took 1.3-5.9s to
show anything, past the recording window (its `first` reads the highlight, not the view).

| config | N | engine | items | press->first | screen pause (gap) med/p90 | frame p50 | frame p95 | frame max | main thread held | vt pause |
|---|---|---|---|---|---|---|---|---|---|---|
| d1280 1x | 50 | vt | 50 | 186 | 125/133 | 83 | 111 | 117 | 0 | 62 |
| d1280 1x | 50 | flip | 100 | 77 | 33/45 | 17 | 33 | 33 | 6 | - |
| d1280 1x | 50 | fade | 0 | 45 | 29/29 | 17 | 17 | 17 | 0 | - |
| d1280 1x | 100 | vt | 100 | 320 | 192/247 | 75 | 105 | 108 | 0 | 165 |
| d1280 1x | 100 | flip | 200 | 102 | 33/45 | 21 | 33 | 33 | 9 | - |
| d1280 1x | 100 | fade | 0 | 61 | 29/32 | 17 | 17 | 17 | 0 | - |
| d1280 1x | 200 | vt | 200 | 712 | 500/605 | 133 | 156 | 158 | 0 | 414 |
| d1280 1x | 200 | flip | 400 | 232 | 67/78 | 33 | 56 | 67 | 19 | - |
| d1280 1x | 200 | fade | 0 | 62 | 29/29 | 17 | 17 | 17 | 0 | - |
| d1280 1x | 400 | vt | 400 | 12 | 76/145 | 17 | 83 | 150 | 1 | 1660 |
| d1280 1x | 400 | flip | 800 | 368 | 158/225 | 33 | 100 | 133 | 38 | - |
| d1280 1x | 400 | fade | 0 | 87 | 31/33 | 17 | 17 | 17 | 1 | - |
| d1280 4x | 50 | vt | 50 | 520 | 350/585 | 75 | 120 | 125 | 1 | 311 |
| d1280 4x | 50 | flip | 100 | 185 | 67/67 | 33 | 48 | 58 | 41 | - |
| d1280 4x | 50 | fade | 0 | 67 | 26/55 | 17 | 17 | 17 | 2 | - |
| d1280 4x | 100 | vt | 100 | 785 | 583/705 | 117 | 218 | 233 | 0 | 462 |
| d1280 4x | 100 | flip | 200 | 228 | 83/112 | 33 | 60 | 83 | 41 | - |
| d1280 4x | 100 | fade | 0 | 92 | 24/26 | 17 | 17 | 17 | 2 | - |
| d1280 4x | 200 | vt | 200 | 2048 | 1825/1937 | 204 | 306 | 325 | 2 | 1378 |
| d1280 4x | 200 | flip | 400 | 400 | 175/265 | 33 | 93 | 142 | 75 | - |
| d1280 4x | 200 | fade | 0 | 142 | 44/53 | 17 | 17 | 17 | 2 | - |
| d1280 4x | 400 | vt | 400 | 6 | 77/107 | 17 | 50 | 67 | 2 | 5898 |
| d1280 4x | 400 | flip | 800 | 876 | 633/755 | 33 | 130 | 142 | 143 | - |
| d1280 4x | 400 | fade | 0 | 198 | 57/72 | 17 | 17 | 17 | 3 | - |
| p390 1x | 50 | vt | 50 | 179 | 67/78 | 33 | 47 | 50 | 0 | 49 |
| p390 1x | 50 | flip | 100 | 95 | 45/45 | 17 | 17 | 17 | 4 | - |
| p390 1x | 50 | fade | 0 | 62 | 45/46 | 17 | 17 | 17 | 0 | - |
| p390 1x | 100 | vt | 100 | 303 | 150/167 | 46 | 68 | 75 | 0 | 116 |
| p390 1x | 100 | flip | 200 | 120 | 45/46 | 17 | 18 | 33 | 8 | - |
| p390 1x | 100 | fade | 0 | 62 | 46/46 | 17 | 17 | 17 | 0 | - |
| p390 1x | 200 | vt | 200 | 562 | 342/373 | 67 | 189 | 217 | 0 | 326 |
| p390 1x | 200 | flip | 400 | 178 | 45/49 | 17 | 25 | 33 | 17 | - |
| p390 1x | 200 | fade | 0 | 79 | 46/46 | 17 | 17 | 17 | 0 | - |
| p390 1x | 400 | vt | 400 | 4 | 45/73 | 17 | 47 | 83 | 1 | 1265 |
| p390 1x | 400 | flip | 800 | 335 | 117/117 | 17 | 62 | 108 | 34 | - |
| p390 1x | 400 | fade | 0 | 95 | 45/47 | 17 | 17 | 17 | 0 | - |
| p390 4x | 50 | vt | 50 | 356 | 183/207 | 33 | 88 | 100 | 1 | 164 |
| p390 4x | 50 | flip | 100 | 149 | 41/48 | 17 | 20 | 33 | 19 | - |
| p390 4x | 50 | fade | 0 | 83 | 41/43 | 17 | 17 | 17 | 1 | - |
| p390 4x | 100 | vt | 100 | 719 | 508/562 | 50 | 140 | 142 | 1 | 392 |
| p390 4x | 100 | flip | 200 | 239 | 62/118 | 17 | 36 | 58 | 41 | - |
| p390 4x | 100 | fade | 0 | 107 | 42/42 | 17 | 17 | 17 | 1 | - |
| p390 4x | 200 | vt | 200 | 2016 | 1775/1942 | 54 | 188 | 208 | 2 | 1390 |
| p390 4x | 200 | flip | 400 | 428 | 192/252 | 17 | 39 | 133 | 76 | - |
| p390 4x | 200 | fade | 0 | 140 | 48/57 | 17 | 17 | 17 | 2 | - |
| p390 4x | 400 | vt | 400 | - | 85/118 | - | - | - | 2 | - |
| p390 4x | 400 | flip | 800 | 867 | 617/645 | 17 | 140 | 175 | 137 | - |
| p390 4x | 400 | fade | 0 | 228 | 55/77 | 17 | 17 | 17 | 2 | - |

What costs in flip at large N (desktop 4x, N=200/400): gap 175/633ms with everything,
175->67ms / 633->133ms without ghosts, ~same without clips (`--extra clip=0`:
167/450ms). Ghosts (clone, style, one layer each) are the cost; clips are not. The real
engine caps ghosts at 160 (phone 60); the page shows 10-110 items a screen.

### Reading it

- **Screen pause** (the longest time nothing moved): the prototype has no snapshot, so its
  stand-still is its own main-thread work and the first frame's raster. Desktop 1x 49-78ms
  (Morph 50-170, Fade 44-86); desktop 4x 63-155 (Morph 90-878, Fade 61-93); phone 1x 36-150
  (Morph 45-165, Fade 39-132); phone 4x 60-199 (Morph 108-534, Fade 54-282). Morph's worst
  cases (All week, Full program <-> My agenda at 4x) are 3-6x the prototype's.
- **Press -> first motion**: the prototype comes with Fade, not Morph. Desktop 1x 96-192ms
  (Morph 170-370, Fade 95-149); phone 1x 70-150 (Morph 129-214, Fade 76-136). At 4x it pays
  its scans and ghosts: desktop 4x 224-621 (Morph 273-1257, Fade 216-531), up to 230ms after
  Fade on All week; phone 4x 226-660 (Morph 238-733, Fade 244-549).
- **Frames while moving**: p50 at the frame rate in every config (16-34ms; headless); p95
  desktop 1x 31-52ms (Morph 28-108), desktop 4x 31-63 (Morph 36-99), phone 19-39 (Morph
  20-75; Fade's lay at phone 4x 196-213: its fade overlaps the redraw).
- **Items**: the prototype moves 7-28 items a screen on the phone and 10-106 on the desktop
  (All week), counting ghosts (none for day tabs); Morph names 0-66 (it caps names: `mxCap`, the pair levels).
- **Scaling** (stress): the prototype's frame p95 stays within 60ms to N=100 at desktop 4x
  and within 25ms to N=200 on the phone at 1x (Fade: 17ms throughout); N=400 with 400 ghosts stalls 600ms at 4x, where a view transition
  of 400 names takes 1.3-5.9s to show anything. Its cost is the ghosts.
- **The highlight**: never frozen (the Fade path): the day tabs' slide under the prototype
  (jitter.js, desktop 1x calendar) moves every frame at a constant width (175px), its longest
  stand-still 33-50ms (the frame interval here), against Morph's 67-117ms freeze.
- Caveat: headless Chromium composites in software; a GPU makes VT's textures and the
  prototype's layers cheaper. VT's two pictures and its first-frame wait stay.

## 4. Cross-browser

- The engine uses `getBoundingClientRect`, `cloneNode`, `Element.animate` with `translate`,
  `clip-path: inset()` and `opacity`, `display:contents`, `inert`, `queueMicrotask`: all in
  current Chrome/Edge, Safari and Firefox. It uses no `startViewTransition`, no
  `view-transition-name/class`, no `pseudoElement` option and no CSS features only some
  browsers have. In Safari and Firefox `clip-path` animations run on the main thread (only
  `translate` and `opacity` are composited there); the clip's timing then depends on the
  main thread being free after the change, which it mostly is (the redraw is done before
  the animations start).
- The current code's browser-specific features (for the record): `startViewTransition`,
  `viewTransitionClass` and `::view-transition-*` `pseudoElement` animations (all of Morph;
  absent in older Safari and Firefox, where the page falls back to a fade), `long-animation-frame`
  (Chromium only; a rAF fallback exists), `interpolate-size` (Chromium), `animation-timeline:
  scroll()` (the day strip's edge fades, behind `@supports`), `requestIdleCallback`
  (Safari lacks it; a timeout fallback exists), `transition-behavior: allow-discrete` /
  `overlay` (DLG_JS falls back to scripted dialog closes).
- `tools/perf/xbrowser.js`: for each installed browser, device (d1280, p390) and case
  (List <-> Calendar day H and V and week, Full program <-> My agenda list and calendar,
  day tabs calendar and list) the switches run with the flag on and off, checking no page
  or console errors, the engine ran (a txprof record of kind flip) and left nothing behind
  (no ghost layer, no script animation 1.6s on), the place kept as with the flag off (first
  item under the toolbar and its top, scroll, within 2px), the longest rAF gap and a rough
  fps. Locally (Chromium only, 14 cases): pass; the longest rAF gap flip 17-200ms against
  67-183ms off, fps while moving 38-60 against 29-60. (One run found a list's scroll 193px
  apart with the same item at the same screen top: blocks above it at their estimated
  heights. The check compares the item and its top, the scroll only when no item shows.)
- `.github/workflows/xbrowser.yml`: `workflow_dispatch` (inputs browsers, devs), ubuntu-latest,
  `npx playwright install --with-deps chromium firefox webkit`, build, run, upload
  `xbrowser-report` (JSON). GitHub dispatches only workflows on the default branch, so on
  this branch it needs either a merge of the file to main or a `push` trigger for
  `proto/**` (proposed; awaiting the owner's approval). Run locally:
  `node tools/perf/xbrowser.js [--browsers chromium,firefox,webkit] [--devs d1280,p390]`.
  Firefox and WebKit results: not yet run (no browsers here).

## 5. Recommendation

**Go, for a staged full build**, with two small fixes shipped first, independent of it.

Why: with no snapshots, the prototype removes Morph's stand-still (screen pause at desktop
4x 63-155ms against Morph's 90-878ms; at 1x 49-78 against 50-170), its first motion comes
with Fade's (within 45ms at 1x; 4-230ms later at desktop 4x, the scans and ghosts), and
the highlight never freezes. Its frame times stay smooth (p95 within 60ms) up to about 100
moving items at 4x (200 on the phone at 1x), which covers a screen of this page (10-110
items, ghosts included). The same
code needs nothing Safari or Firefox lack. What it does not yet do (heads, marks, folding
talks into bars, the other morphs) is listed below; none of it needs view transitions.

Ship now, whatever is decided:
1. The day tabs' press fix (1a): no press scale or filter on a day tab while the highlight
   is on. One CSS rule; it removes the jitter the owner sees in Fade too.
2. The step-down's measurement (1b): count only the two pictures (pause minus our redraw and
   scans), and skip the visit's first morph in the two-in-three rule.

Scope of the full build, as steps (each with its own Verify/Stop, as plan.md):
1. Engine core: ghosts under the calendar's stuck heads (clipped to the area below them),
   heads and time marks cross-faded as covers, a reader's scroll during a change (end it,
   or move the ghosts with the page), ghost budget by measured cost per device (as the pair
   levels do now), `wild` shape changes (a day's cards into a week's thin blocks: fade).
2. Talks folding into their session's bar or card and growing out of it (port `into` and
   `layLanes` from mxBegin's plan: fold/grow/emerge/sink as ghost or clip moves).
3. Port the other morphs: Sessions <-> Talks, Horizontal <-> Vertical, All week <-> a day
   (the band grow/shrink as a clip on #main), the streams filter (glide/collapse), My agenda
   removals, Undo, Show full sessions, the details dialog's grow.
4. Tiers: Morph becomes the engine; Fade and Instant stay; the step-down judges the
   engine's own main-thread time (redraw + scans) and frame times, not snapshots; the
   highlight's freeze (`segFreeze`/`segThaw`), `txSeenAt` and the snapshot guards go.
5. Remove the view-transition path (mx names, rules, `::view-transition` CSS), keeping the
   dialog's own CSS transitions.
6. Tests: port pill, press, viewtiers, anim-leftovers, crash-* to the engine; xbrowser.js in
   CI for all three browsers (the workflow on main, or the push trigger for proto/**).
7. Measure on real hardware: the owner's Mac (Chrome and Safari), an iPhone, a mid Android,
   headed (measure.js needs a `--headed` option), against Morph and Fade.

## 6. Open risks

- Ghost fidelity: a clone styled by descendant rules in a copied ancestor chain is right for
  this page's cards, bars and rows (checked by screenshots), but rules with `>`, `:nth-*`,
  `:has()` or sibling combinators that reach the item, or styles from a body class the new
  view changes, could style a ghost differently; it shows for 120ms x speed.
- Ghosts sit above the calendar's own stuck heads (Morph draws heads above moving items).
- Items moving inside a scroller (a Horizontal day's canvas) are clipped by it, as the
  page's own overflow would; Morph's groups could leave it.
- Layers: each moving item and ghost is a composited layer for 300-600ms; on a weak GPU
  with 160 ghosts that is the cost to watch (stress at N>=200).
- Firefox/Safari: clip animations on the main thread; not yet measured there.
- Scaled ancestors (none on this page now) would break rect-to-translate maths (the
  Vue #6108 issue); if one comes, measure with offsets.
- Headless numbers: the GPU case needs a run on real hardware (the owner's Mac; measure.js
  would need a `--headed` option and a browser other than the bundled Chromium for Safari).

## 7. Stage 1 (and 2)

Commits on `proto/flip-engine-r47`, in order:
- 692d2d4: the card jitter (first fix)
- d5073fc: press fade, later reverted; xbrowser over http
- 4c2c02e: no press fade; timing; list binary search
- fd51212: hardened core; Horizontal <-> Vertical and Sessions <-> Talks
- 414e3ac: clips only on size change; covers held
- 4e3bb78: place kept the same in every browser
- ebc09d0: merge of chaos.js
- d56a47b: no slide of #main after the toolbar edge
- 5ada91d: nested items; idle list layout waits
- ee92772: cardjit options

Everything below is with the flag on (`?engine=flip`). With it off, the page behaves as before; the
only shared-code changes are two idle-work guards that read `flipBusy()`, which is always false
when the flag is off.

### What changed

**Owner reports from real hardware (M5 Max), fixed first**
- *Event cards jitter on a day tab.*
  - Root cause: the prototype set `overflow-anchor: none` on the root around the redraw. That
    turned off the browser's scroll anchoring, which the page relies on to keep its place.
    - A day tab's redraw left the page at 1925px instead of 164.
    - `dayScroll` then smooth-scrolled it back over ~600ms, and every card travelled with the page
      under the motion.
    - The same thing put Sessions -> Talks (Horizontal) at 2825px.
  - Fix: anchoring stays on. The engine's redraw also sets `inVT`, as a view transition's does, so
    a scroll-to-top inside it is instant.
  - Tool: `tools/perf/cardjit.js` records each card's rect per frame and counts reversals. Day tabs
    in Horizontal and the list: card scroll motion went from 1925 -> 164 over ~35 frames to none.
    Reversals are 0.
- *Delay before the cards morph, then jitter in the day highlight (preview v2).*
  - Cause: d5073fc's `flipPress`, which faded #main from the press's own frame. It put the whole
    view on a new layer under the toolbar's backdrop blur while the highlight slid.
  - jitter.js, desktop 1x calendar, 4 presses: 1-3 stall-and-catch-up jumps per press, against
    0-1 before.
  - Removed. Day tabs behave as at 9d03821 again, plus the scroll fix.
- *Morph too quick to be useful.*
  - Moves are now 300ms, List <-> Calendar and Horizontal <-> Vertical 450ms (1.5x MX_MS and
    TX_DAY_MS), on `cubic-bezier(.42,0,.2,1)`.
  - Old looks fade over the first 40%; the new page fades in over the first half. A day tab's
    slide is 280ms.
  - All of these scale with motionK (Fast, Normal, Slow). Reduced motion stays Instant.
- *Delay between List and Calendar.* The main-thread phases were profiled. Per-phase medians,
  ms from the press, desktop 4x, layout-week cal -> list:

  | | old scan | ghosts | new scan | plan | first frame |
  |---|---|---|---|---|---|
  | before | 21 | 9 | 81 | 2 | 545 |
  | after | 24 | 12 | 108* | 2 | — |

  \* The new list's scan is mostly the list's first layout, which the frame would pay anyway. The
  list scan now uses a binary search of the blocks' rects instead of a search of the whole list
  (21,000 nodes): 2.5x to 4x faster on a settled page (2-7ms against 5-16ms at 1x).

  At 1x, the engine's own work is 3-9ms old scan, about 2ms ghosts and 0-3ms plan. What remains
  behind Fade is the first frame's extra layers: ghosts plus moving items (see the numbers below).

**Engine core (stage 1)**
- **Ghost layer.**
  - Fixed over the viewport, under the toolbar (z-index 49 < 50), in two parts.
  - The items' ghosts are clipped out (an evenodd `path()` of disjoint rects) wherever the old and
    new views' heads and covers are: stuck heads, lane names, the time axis, the minimap. They
    pass under them, as the page's own items do.
  - Above that sits the old covers' and time labels' ghosts.
- **Covers.** The old ones stay whole while the new page fades in under them (85% of its fade),
  then go. A head that doesn't change shows no dip, and the minimap holds still through
  Sessions <-> Talks.
- **The reader's scroll during a change.**
  - A page scroll is followed: the items' ghosts and their holes move with it.
  - A scroll inside a scroller within the view, after the reader's own wheel, touch, key or press,
    ends the change.
  - A resize ends it too.
- **Budget per device, from measured cost.**
  - Layers (ghosts + moved + rising + nested) are capped at 200 (phone 90), nearest the middle of
    the screen first. Ghosts get at most 60% of that, and about 8ms of cloning at the measured cost
    per ghost.
  - Each change's frames are watched by rAF. Long frames (p90 over 2.2 refresh intervals, or one
    over 6) with at least 32 layers, twice in a row, cut the cap to 3/4 of what was used (floor 48,
    phone 32).
  - A smooth change that was held back by the cap raises it by 16.
  - Kept in localStorage (`aip2026-flipcap`). This is also the bound on layers for weak GPUs.
- **Wild shape changes.** When most items' width or height changes by 2.5x or more in a change not
  meant to reshape, there are no moves: old items fade and new ones rise, as in Morph. An item over
  1.5 screens away, or one changing 4x on its own, is handled the same way. List <-> Calendar,
  scope and orient are reshaping changes, as in Morph.
- **Ghost styling.**
  - The item's own box carries its computed looks: display and flex/grid, colours, borders, radii,
    padding, font, shadow, outline.
  - So sibling, child, `:has()`, `:nth-*` and body-class rules that reached the item no longer
    matter. Its insides keep their own rules, since all of them are inside the clone.
  - Ancestor copies carry no ids. This also fixes chaos's `hzPaintNow` error, where
    `#agenda .hz-day` matched a copy.
- **Scrollers.**
  - An item moving into a scroller (a Horizontal canvas) from outside its visible part shows at the
    end. Until then its ghost carries its look, not clipped by the scroller.
  - Clip animations are used only when the size changes. Translate alone stays on the compositor
    in Firefox and Safari, where clip-path animations run on the main thread.
- **Exact starts.** List time blocks drawn whole during a move (to drop paint containment) keep
  their current height, so nothing moves under the reader. Before this, a 19.6px start jump showed
  on Calendar -> List: cardjit reversals went from 11-23 per press to 0.
- **Place, the same in every browser.**
  - The engine itself changes no layout. Scroll anchoring stays on for the page's own changes, as
    with the engine off.
  - As a guard, `flipAnchorKeep` holds the first item under the toolbar at its top after the
    engine's own layout steps.
- **Never left running.** A change ends when its animations finish, when one is cancelled
  elsewhere, or at the latest 2x its length + 1s.
- **Nested items.** A talk inside a moving card or bar that both views have gets its own correcting
  move, so its path runs straight. H -> V in Talks: from a 118px jump then back, to 0 reversals.
- **Toolbar change** (Full program <-> My agenda). The bar glides as before, but #main isn't slid
  after its edge as well: two motions on every card, down ~25px then back. cardjit scope:
  125-135 reversals per press -> 0.
- **Idle list layout** (`blockHeightsSoon`, `mxBlockIdxSoon`) waits while the engine moves, as it
  does for a view transition.

**Changes the engine now takes**
- Horizontal <-> Vertical (`pair: 'orient'`, 450ms).
- Sessions <-> Talks in a day's calendar (`pair: 'level'`), which is stage 2. Bars grow or shrink
  by their clip, revealing or folding their talks. Talks both views have move straight (nested
  moves). The minimap stays put under its held cover.
- Not yet: talks folding into a bar as separate ghosts (Morph's `fold`). In Sessions view the bars
  hold no talk elements, so the split is the bar's reveal, not a talk-by-talk move.

### Numbers

Headless Chromium 157, software compositing, desktop 1280 CPU 1x, saved 50, medians of 4.
Measured back to back on ee92772. "first" is ms from the press to the first visible change below
the toolbar; "gap" is the longest stand-still.

| switch | dir | first flip / Fade / Morph | gap flip / Fade / Morph | frame p95 flip / Fade / Morph |
|---|---|---|---|---|
| layout-day | list→cal | 143 / 119 / 220 | 52 / 67 / 73 | 38 / 47 / 53 |
| layout-day | cal→list | 140 / 124 / 190 | 61 / 45 / 156 | 41 / 35 / 34 |
| layout-week | list→cal | 169 / 147 / 268 | 49 / 68 / 136 | 44 / 53 / 71 |
| layout-week | cal→list | 189 / 131 / 351 | 70 / 44 / 171 | 51 / 28 / 98 |
| scope-list | prog→agenda | 135 / 116 / 180 | 53 / 51 / 96 | 33 / 22 / 60 |
| scope-list | agenda→prog | 125 / 117 / 198 | 51 / 43 / 119 | 27 / 21 / 45 |
| scope-cal | prog→agenda | 114 / 111 / 159 | 39 / 53 / 85 | 35 / 30 / 52 |
| scope-cal | agenda→prog | 108 / 108 / 167 | 42 / 45 / 58 | 39 / 32 / 32 |
| day-h | next | 95 / 94 / 166 | 54 / 74 / 56 | 37 / 49 / 26 |
| day-h | prev | 90 / 94 / 183 | 42 / 63 / 56 | 33 / 40 / 32 |
| orient | h→v | 119 / 85 / 165 | 49 / 40 / 108 | 36 / 30 / 31 |
| orient | v→h | 107 / 92 / 166 | 43 / 47 / 80 | 36 / 36 / 43 |
| level | sess→talks | 133 / 129 / 241 | 46 / 46 / 121 | 36 / 34 / 62 |
| level | talks→sess | 120 / 102 / 212 | 58 / 48 / 118 | 39 / 34 / 73 |

Reading it:
- **First motion.** Flip is level with Fade on day tabs, scope-cal and Sessions -> Talks. It is
  8-58ms behind elsewhere; the worst is All week Calendar -> List at +58. That's the first frame's
  extra layers and the new list's first layout, not the engine's script, which is under 15ms in
  total.
- **Against Morph** (view transitions), flip is 43-162ms earlier on every switch.
- **Stand-still.** Flip's longest stand-still is at or below Fade's on 8 of 14 and within 26ms on
  the rest. Morph's is 1.3-3.5x flip's on the List <-> Calendar and scope switches.
- **The 1x goal, "no later than Fade", is met on 5 of 14 and missed by up to 58ms on the rest.**
  Morph is now 1.5x longer, so the cost of the motion lies in the frames, not the start.

Desktop 4x, same build (flip / Fade, ms):

| switch | dir | first flip / Fade | gap flip / Fade | frame p95 flip / Fade | prototype first / gap (section 3) |
|---|---|---|---|---|---|
| layout-day | list→cal | 420 / 374 | 84 / 83 | 35 / 60 | 487 / 87 |
| layout-day | cal→list | 433 / 355 | 72 / 85 | 44 / 38 | 402 / 74 |
| layout-week | list→cal | 548 / 537 | 95 / 93 | 47 / 28 | 568 / 90 |
| layout-week | cal→list | 506 / 467 | 104 / 75 | 53 / 36 | 621 / 155 |
| scope-list | prog→agenda | 338 / 258 | 88 / 76 | 30 / 24 | 320 / 70 |
| scope-list | agenda→prog | 439 / 354 | 81 / 65 | 29 / 23 | 420 / 67 |
| orient | h→v | 237 / 209 | 80 / 74 | 39 / 40 | (VT then) |
| orient | v→h | 336 / 268 | 77 / 78 | 35 / 37 | (VT then) |

At 4x, flip is 11-85ms behind Fade on first motion, and its stand-still is within 30ms of Fade's.
Against the prototype, All week Calendar -> List is 115ms sooner with a 51ms shorter stand-still
(the binary-search scans and the idle layout waiting). The longer motion (450ms) adds no
stand-still.

Real-device behaviour (GPU compositing, Safari) is not measured here. The owner's M5 Max reports
are the only real-hardware data so far.

**Chaos** (`tools/perf/chaos.js`, seed 11, 150 steps, Chromium, cpu 1):

| | d1280 before (d5073fc) | d1280 now | p390 before | p390 now |
|---|---|---|---|---|
| card reversals (clean presses) | 509 (222) | 430 (92) | 165 (111) | 64 (3) |
| worst frame | 267ms | 250ms | 683ms | 667ms |
| frames > 50ms | 52 | 33 | — | 65 |
| pill jumps | 1 | 0 | 0 | 0 |
| page errors | hzPaintNow + el.click | el.click (dev's dc274d9) | — | 0 |

- Remaining clean reversals on the desktop:
  - Step 57, Participants -> My agenda: not an engine change. It's the page's Fade path, with
    tbShift sliding #main; vt shows the same 36.
  - Step 93, H -> V after a long walk: 36, not reproduced in isolation.
- Phone long tasks on the empty day and Full program steps: 318-555ms with flip against 139-467ms
  with vt in that walk. Rerun on 43b0ef8 they are 351-399 with flip and 450-515 with vt, the same
  work (see Remaining risks).

**Cross-browser** (xbrowser.yml, the lead's runs):
- d5073fc: Chromium 14/14, Firefox 14/14. WebKit 0/14, all from file:// CORS noise; fixed by
  serving over http.
- fd51212 and tests.yml (flag off): 6/6 jobs green. Chromium 20/20, flip gapMax below off in every
  case. Firefox: place and "did not settle" failures, from the layout the engine changed under
  anchoring and a change left running when an animation was cancelled; both fixed in 4e3bb78.
  WebKit: place failures.
- ee92772 (run 46444505508): 52 pass, 8 fail.
  - Chromium: everything passes.
  - Firefox: "did not settle" on d1280 layout-day-v #1, and on layout-week #1 on d1280 and p390.
    Place is 28px off on d1280 scope-list #0 and #2, 52px off on p390 scope-list #0, and on
    d1280 #1 it lands on a different item (tc187610 at y2561 against ss187737 at y693).
  - WebKit: List <-> Calendar lands on a different item on d1280 layout-day (hundreds to
    thousands of px). Also failing: p390 layout-day #2 and #3, and p390 scope-list on every press.
    These are unchanged by the rework.
  - tests.yml (flag off): 5/6. softclash failed in motion-crash ("off survives reload"). That
    failure has been seen on dev before, unrelated to the engine, and is being looked at there.
  - 9e818ac adds `--trace-place` to the CI run (each failing case's scroll and anchor trail).
- 9e818ac (trails): one cause each.
  - Firefox's "did not settle" was CSS star-pop animations stuck at t0 on elements not drawn,
    with the flag on and off alike. The harness now waits on script animations only.
  - Firefox's 28px on scope-list came from my end-of-change place correction. With the engine
    off the page takes the same shift uncorrected, so the correction made the two differ. It is
    gone (1bc42f7).
  - WebKit scrolled the page as the engine's items and ghosts moved (798 -> 1493px): its scroll
    anchoring follows a translated anchor. Anchoring is now off from just after the redraw to the
    end of the change, and the ghost layer is excluded from anchor selection (f4ca0bd, 14c12d5).
- 43b0ef8: 57 pass, 3 fail, all WebKit. Chromium and Firefox pass everything. tests.yml 6/6.
- 14c12d5: 58 pass, 2 fail. tests.yml 6/6.
  - The two failures are WebKit layout-day #3 (d1280 and p390). Calendar -> List, back where
    the reader came from: the engine takes the page's "straight back" path and lands where it
    was (y1064, d1280).
  - With the engine off, WebKit's view-transition path lands elsewhere (y646). Chromium lands
    at y1064 with the flag on and off.
  - So the outlier is WebKit's view-transition path, not the engine. xbrowser.js now notes such
    a step instead of failing it, but only when the engine's place in WebKit equals Chromium's
    place with the flag on and off (Decision 10).

### Remaining risks
- First motion is up to ~60ms behind Fade at 1x headless on All week List <-> Calendar: the cost of
  the first frame's layers in software compositing. It needs a GPU measurement before deciding
  more work (measure.js `--headed`, the owner's Mac).
- WebKit place results after 4e3bb78 are pending (see above). WebKit in CI renders in software at
  0.6-2s gaps, so only its correctness checks mean much there.
- Ghost styling copies the item's own box. A rule that styles the item's insides through a
  sibling or `:has()` on an ancestor could still differ, for 40% of a move.
- The layer budget only learns from frames on this device. A first change on a weak GPU still
  uses the default cap (200, phone 90).
- Sessions <-> Talks folds by the bar's clip, not talk by talk.
- Phone long frames in chaos walks: closed, not engine-specific. On 43b0ef8 (p390, seed 11):
  - Long-animation-frame totals on steps 3 and 21 are 399 and 351ms with flip, against 515 and
    450ms with vt.
  - In both engines the bulk is one forced layout after a redraw that jumped the scroll
    (243-302ms). It lands in whichever per-frame reader reads layout first; with vt it also
    shows inside the transition's own update.
  - The earlier flip-heavier runs (555 against 265ms) were run-to-run variance in the same
    work, which is the page's list layout.

## 8. Stage 2 (rest) and stage 3

**Stage 2, Sessions <-> Talks talk by talk** (9113440):
- **Split.** A talk only the new view has, inside a session both views have, comes out of the
  session's old box. It starts at the place in the old box that matches its place in the new
  one (scaled), fades in over the first 60%, and rides the session's own move and clip.
- **Fold.** A talk only the old view had goes, inside the session's ghost, to the matching place
  in the session's new box and fades out. That session's ghost stays to 60% of the move, so the
  fold reads.
- **Counts.** Day calendar, d1280: Horizontal 20 talks split and 8 fold; Vertical 50 and 48.
  cardjit level h/v: 0 reversals.
- **The minimap strip** (owner comment): its ticks are sessions in both Sessions and Talks (it
  draws the day's sessions either way). So the morph holds it still under its held cover (85% of
  the fade-in), with no blink and no change to show. A minimap of talks in Talks would be a
  feature change to the minimap, not a morph; left for the owner to decide.

**Stage 3** (e8f8731). The engine now also takes:
- All week <-> a day: calendar `dayin`/`dayout`, list `zoom`/`zoomout`.
- Streams filter and search (`filt`).
- Single-item morphs (`mx`): Show full sessions, My agenda removals, Undo.

The details dialog keeps its own CSS grow. It is not a view change, and moving it to the engine
would buy nothing.

The generic pairing does the work: a day's bars grow out of their week blocks by their clip
(7-21 pairs a switch), and the rest fade out and rise in. There is no band grow/shrink clip on
#main as Morph has (txBandAnim); the pairs carry the motion.

Desktop 1x, saved 50, ms from the press (flip / Fade / Morph):

| switch | first | gap | frame p95 |
|---|---|---|---|
| week-cal day→week | 146 / 109 / 182 | 54 / 83 / 61 | 40 / 47 / 46 |
| week-cal week→day | 123 / 102 / 252 | 51 / 53 / 100 | 35 / 34 / 63 |
| week-list day→week | 173 / 111 / 188 | 62 / 76 / 101 | 33 / 40 / 30 |
| week-list week→day | 109 / 106 / 175 | 49 / 42 / 61 | 31 / 33 / 39 |
| level sess→talks | 143 / 129 / 231 | 53 / 60 / 105 | 38 / 42 / 55 |
| level talks→sess | 127 / 128 / 222 | 47 / 55 / 89 | 38 / 37 / 68 |

- **Where flip is later than Fade, and why:**
  - Day → All week: 37ms behind in the calendar, 62ms in the list. That is the first frame of the
    week: up to 59 rising items and ghosts as layers. In the list it is also the measuring of the
    week list's blocks newly in sight (the scan forces that layout before the first frame; Fade
    pays it inside the frame).
  - Week → day is level with Fade (+3 to +21ms).
- **Against Morph:** flip is earlier on every switch, by 15-129ms.
- **Stand-still:** at or below Fade's on 5 of 6.

**Chaos on e8f8731** (150 steps, Chromium, no errors, no invariant failures):

| run | frames > 50ms | > 100ms | worst frame | card reversals (clean) | pill jumps |
|---|---|---|---|---|---|
| d1280 seed 11 | 55 | 13 | 350ms | 74 (5) | 3 |
| p390 seed 11 | 62 | 37 | 567ms | 132 (6) | 0 |
| d1280 seed 12 | 40 | 5 | 150ms | 65 (4) | — |

For comparison, vt on d1280 seed 11 (9113440's walk) had 84 frames over 50ms, 32 over 100ms and
2 pill jumps.

**Cross-browser.** 6433652: 60/60 in all three browsers, with 3 WebKit notes (Decision 10).
Stage 2 and stage 3 commits are not yet run in CI.

## 9. Review of 9846311: what was fixed, what was not

Fixed (951d188, 06e7851):
1. **Folding talks went the wrong way.** The ghost's own -dx was counted twice.
   `tools/perf/foldcheck.js` pauses Talks -> Sessions at its end and checks each folding talk
   ends inside its session's new box. Before: 2/11 (Horizontal) and 12/98 (Vertical). Now:
   11/11 and 96/98.
2. **The Undo toast and the Participants bubble were inside `<main>`.** Moved out (page.html).
   Animating #main no longer becomes their containing block or stacking context.
3. **One owner for the change's state.** flipCur is set before the redraw. A single flipEnd
   undoes listeners, anchoring, held blocks, the layer and data-flip, including on an exception
   (try/catch, then end, then rethrow).
4. **Filtered lists.** Hidden blocks are skipped, and the binary search steps past them.
5. **Mid-move handoff.** When a change starts while the last one is still moving, the earlier
   ghosts are kept as they show (commitStyles) and fade out over 120ms instead of vanishing.
   Still not done: the rescan does not carry an item's running clip; its ghost shows the item's
   whole box.
6. **Resize.** A change ends only on a width change or a height change of more than 25%.
7. **Frame judge.** It uses each change's own refresh estimate (lower quartile of its frame
   intervals).
8. **Ghosts reached by page code.** flipCut runs before Expand all abstracts and before a change
   under an open dialog.
9. **Dead code.** The dead `show()` calls are removed.

Not done, recorded:
- **The ghost layer follows a page scroll one frame late.** It moves by rAF after the scroll
  event and rewrites its clip path. A page-coordinate layer would scroll natively, but it would
  need the cover holes as a separate fixed mask, which is a restructuring. A scroll during a
  change is rare and the ghosts fade within 40% of the move.
- **flipClip's outer rect is fixed at ±4000/9000px.** That's enough for any viewport. It is not
  derived from the viewport and scroll.
- **Main-thread clip work in Firefox and Safari** (clip only the ghost, or clip the nearest ~20
  pairs). Size-changing pairs still clip on the main thread there. Measure on real Safari first.
## 10. How to measure on your Mac

Everything here so far was measured in headless Chromium, which composites in software. These
steps measure the engine on a real machine: Chrome with its GPU, and Safari's engine through
Playwright's WebKit. Each run opens a window. Leave the window alone, plug the Mac into power, and
close other heavy apps.

**Once, in a clone of the repository:**
```
git fetch origin && git checkout proto/flip-engine-r47
npm ci                                # Playwright, as package.json pins it
npx playwright install webkit         # Safari's engine (WebKit), for the Safari runs
python3 build_program.py              # builds index.html
```
Chrome runs use your installed Google Chrome (`--channel chrome`); nothing to install for them.

**Chrome: the engine against Fade and Morph** (about 10 minutes):
```
for e in "flip morph" "vt fade" "vt morph"; do set -- $e
  node tools/perf/measure.js --headed 1 --channel chrome --dpr 2 --dev d1280 --saved 50 --reps 4 \
    --engine $1 --vx $2 --bench 1 --serve 1 \
    --only layout-day,layout-week,scope-list,scope-cal,day-h,orient,level,week-cal,week-list \
    --out out-mac/chrome-$1-$2
done
```
- The table has, per switch, `first` (press to the first visible change, from a screencast),
  `gap` (the longest time nothing moved), and frame p50/p95.
- The target: flip's `first` within about a frame of Fade's, and its p95 at your display's
  refresh interval (8.3ms at 120Hz).

**Safari's engine (WebKit):**
```
for e in "flip morph" "vt fade" "vt morph"; do set -- $e
  node tools/perf/measure.js --headed 1 --browser webkit --dpr 2 --dev d1280 --saved 50 --reps 4 \
    --engine $1 --vx $2 --bench 1 \
    --only layout-day,layout-week,scope-list,scope-cal,day-h,orient,level,week-cal,week-list \
    --out out-mac/webkit-$1-$2
done
```
- WebKit has no screencast, so the numbers come from the page's own frames. `first` is the first
  frame after the redraw; `gap` and `p95` are frame intervals from the press to 1.5s; `frames` is
  how many there were.
- Compare flip with Fade and Morph against each other here, not with the Chrome numbers.

**The random walk, headed** (2 minutes each):
```
node tools/perf/chaos.js --headed 1 --channel chrome --engine flip --seed 11
node tools/perf/chaos.js --headed 1 --browser webkit --engine flip --seed 11
```

**The phone layout:** add `--dev p390` to any of the commands above; it uses a 390px-wide
viewport, touch, and DPR 3.

**Send back** the `out-mac/` folder (JSON files plus the printed tables) and the chaos summaries
printed at the end (`tools/perf/out/chaos/*.txt`).

## 11. Stage 4 readiness work (behind the flag; vt is still the default)

1. **Measuring on real hardware.** `measure.js` takes `--headed`, `--channel chrome`,
   `--browser webkit|firefox` (no CDP there, so `--bench` reads the page's own frames) and
   `--serve`. `chaos.js` takes `--headed` and `--channel`. Section 10 gives the commands for the
   owner's Mac.
2. **Tests under the engine.**
   - `tests/run.js --engine flip` runs every test against a copy of the page with the engine
     forced on (`index.engine-flip.html`, git-ignored; it sets `window.__AIP_ENGINE` first).
   - viewtiers counts the engine's changes where it counts view transitions, holds the engine's
     own work for the step-down checks, and waits for a change to end. press skips its
     snapshot-only check.
   - press, viewtiers, anim-leftovers, crash-listcal and crash-scope pass with the flag on and
     off. Running them caught one real bug: the `?txdebug=1` log line referred to variables out
     of scope, so every change threw a page error with txdebug on.
   - CI (tests.yml) gains three jobs:
     - shard `flip`: those five tests with `--engine flip`;
     - job `pill, engine flip`, in parallel with the pill job;
     - job `Engine chaos + foldcheck`: foldcheck, then chaos with seeds 11 and 12 on d1280 and
       p390, 150 steps each. It is non-strict: page errors and broken invariants fail it.
3. **The engine's own step-down** (`flipJudgeTier`).
   - It measures what the engine adds to the screen's stand-still over Fade: its scans, ghosts
     and plan, plus the wait for its first frame beyond two refresh intervals.
   - That goes to the existing `vxPause` with Morph's thresholds: over 180ms twice in three
     changes, or over 300ms once (never the visit's first), steps down to Fade.
   - A change whose frames ran long with 32 or more layers counts as over 180ms.
   - Only a change that ran to its end is judged.
   - Measured: List <-> Calendar adds 8-14ms at 1x. With the engine's scans held 200ms each it
     steps down to Fade on the next change.
   - The flip path never used the snapshot guards, `segFreeze`/`segThaw` or `txSeenAt`: txFreezes
     answers false, and txStart returns before them.
4. **Day tabs under a search or a streams filter** are now a full morph instead of the 24px slide.
   An empty day shows other days' matches, and the next day shows them elsewhere, so the slide
   carried those items sideways and back. Chaos p390 seed 12: 134 reversals (86 in uninterrupted
   presses) went down to 22 (2).
5. **`flipClip`'s outer rectangle** now comes from the viewport plus the scroll, not a fixed
   ±4000/9000px.

**Chaos on this build** (150 steps, Chromium, no page errors):

| run | frames > 50ms | card reversals (clean presses) | invariant failures |
|---|---|---|---|
| d1280 seed 11 | 57 | 86 (28) | 0 |
| d1280 seed 12 | 39 | 46 (4) | 0 |
| p390 seed 11 | 74 | 95 (2) | 0 |
| p390 seed 12 | — | 22 (2) | 1 |

- The p390 seed 12 invariant failure (day tab at step 126 not shown as pressed) also happens with
  vt.
- On d1280 seed 11, 28 of the clean reversals are new since day tabs under a search became morphs
  (that walk searches early). The worst is step 82, a day tab under a search in the list: the cards
  move up ~20px, then jump 21.7px when the held blocks are released at the end. That is a
  release shift the page's anchoring does not absorb there. Open.

**Not done:** the one-frame scroll-follow lag (Decision 16). A ghost layer in page coordinates
would add to the page's scrollable height during a change, which risks the place keeping.

## 12. One object changing form (owner: "morph shape and colour, not just position then fade"; then "all cards visible on screen")

For List <-> Calendar, Horizontal <-> Vertical and All week <-> a day, **every paired item visible
on screen** is carried by a surface (`flipSurface`). The default has no cap; the layer budget and
the engine's step-down are what cut it on a slow device. Everything runs on the compositor, in all
three browsers, and **no clip is animated**:
- **The fill.** A box of the old size moves and scales (`transform`, origin top left) to the new
  rect. Inside it, the old fill lies under the new, which fades in between 25% and 65% of the move.
  A solid fill shows no sign of being scaled. Its corner radius, a few pixels, scales with it.
- **The stream edge.** A strip of the edge's width moves and scales in height only, so the 3px line
  keeps its width as it travels from the card's left edge to the bar's. Old colour, new fading in
  over it.
- **The text.** Each look's text stays at its own size and is never scaled; each moves by
  translate. The old text (its ghost, bare: no fill or border) fades out over 0-55% and the new (a
  bare clone of the new item) fades in over 30-80%. The two overlap, so their combined opacity
  never drops below 0.45 and every card has readable text in every frame.
  - A card that shrinks a lot (a list card into a calendar block) uses 0-40% and 20-65% instead:
    its old text, which the shrinking fill no longer holds, leaves sooner.
  - The first version left a gap from 35% to 50% (~70ms) with no text on any card.
- **A paired item with no ghost** (it came from off the screen) moves in at its new look, fading
  in over the first half. Before, a clip showed a sliver of it in its old shape: a stray word or
  name, with its edge.
- **The item itself** is hidden until the end.
- **Cheap to build:**
  - Looks are read once per class and inline style (cached for each scan).
  - Every surface is built in the layer before it is on the page, so its reads force no style work
    there; it is animated after.
  - The first version clipped each surface (`clip-path inset(... round r)`). That is main-thread
    work in Firefox and Safari, and it was capped at 12. Scaling a fill instead costs nothing there.

List -> Calendar (Vertical) at 25, 40, 50, 60 and 75%, every animation paused there:

![List to Calendar](img/surface-layv.jpg)

Horizontal -> Vertical:

![Horizontal to Vertical](img/surface-orient.jpg)

**Numbers.** ms from the press, saved 50, the same run for all rows. "No surfaces" is section 7's
run, before any surface; "now" is every visible pair on a surface.

| config | switch | first: no surfaces / now | gap: no surfaces / now | frame p95: no surfaces / now |
|---|---|---|---|---|
| d1280 1x | layout-day list→cal / cal→list | 143/140 → 163/138 | 52/61 → 78/64 | 38/41 → 37/35 |
| d1280 1x | layout-week | 169/189 → 169/202 | 49/70 → 49/45 | 44/51 → 39/36 |
| d1280 1x | orient | 119/107 → 112/114 | 49/43 → 44/51 | 36/36 → 33/37 |
| d1280 4x | layout-day | 420/433 → 401/371 | 84/72 → 66/74 | — |
| d1280 4x | layout-week | 548/506 → 606/540 | 95/104 → 138/94 | — |
| d1280 4x | orient | 237/336 → 277/286 | 80/77 → 62/62 | — |

Phone 390, no surfaces → now:

| config | switch | first | gap |
|---|---|---|---|
| p390 1x | layout-day | 138/153 | 47/67 |
| p390 1x | layout-week | 174/163 | 39/55 |
| p390 4x | layout-day | 348/507 → 408/491 | 52/83 → 88/126 |
| p390 4x | layout-week | 492/555 → 640/645 | 73/122 → 187/191 |

- On the desktop, surfaces on every visible card cost about what the moves cost before. Frame p95
  is the same or better than before surfaces.
- The phone at 4x is the expensive case: All week List <-> Calendar's longest stand-still grows to
  ~190ms.
- The safety net covers that: the layer budget cuts the surfaces with the other layers after two
  janky changes, and the step-down goes to Fade if the engine's added stand-still is over 180ms
  twice in three.

**Checks:**
- cardjit, List <-> Calendar (Horizontal and list) and Horizontal <-> Vertical (Horizontal and
  Vertical): 0 reversals.
- chaos, 150 steps each, no page errors:

  | run | card reversals (clean presses) | invariant failures |
  |---|---|---|
  | d1280 seed 11 | 82 (27) | 0 |
  | d1280 seed 12 | 47 (3) | 0 |
  | p390 seed 11 | 70 (1) | 0 |
  | p390 seed 12 | 71 (1) | 1 (the same with vt) |

- xbrowser, Chromium locally: 24/24.

## 13. Pre-compute (stage 5): where the lag is, what is done, what stopped

**Where the time goes**, desktop 1x, List -> Calendar (day), from section 7's per-phase medians, ms
from the press:

| phase | ms |
|---|---|
| pressed frame (txPending: rAF + setTimeout) | ~14 |
| the engine's old scan and ghosts | 7 + 2 |
| the page's redraw (render) | 35 |
| the page's place keeping (layLand) | 27 |
| the engine's new scan and plan | 2 + 1 |
| first frame after it (raf1) | ~112 |
| first visible change | ~143 |

- **The engine's own work is already under one frame** (9-15ms at 1x; 20-40ms at 4x).
- **What remains is the page's.** Its redraw and place keeping take 60-90ms at 1x. Then the first
  frame's layout and raster, which Fade pays as well.
- **With a mouse, the hold is the largest part.** The change commits on click, at the release:
  measure.js `--hold 100` adds 100ms to every row below.

**Done (36: in 35-flip.js, `flipPrepare`).** The old side is measured when the switch is pressed
down (pointerdown, or Enter/Space), once its pressed frame is painted, while the button is held:
the scan, the ghosts' clones and their looks.
- The click reuses it only if nothing has changed since: no mutation in #main, no scroll, no
  resize, the same kind of scan, within 3s. Otherwise it scans as before.
- Desktop, mouse held 100ms (flip before / after), first motion in ms:

  | switch | 1x | 4x |
  |---|---|---|
  | layout-day | 267/236 → 279/287 | 500/503 → 558/461 |
  | layout-week | 302/331 → 287/326 | 735/640 → 589/633 |
  | scope-list | 271/254 → 198/219 | 477/433 → 371/489 |
  | orient | 235/258 → 220/218 | 364/400 → 341/407 |
  | level | 258/242 → 231/211 | 489/383 → 543/370 |

- The saving is the old scan and ghosts: 3-9ms at 1x, 10-27ms at 4x. That is within this
  machine's run-to-run noise, so most rows move by noise either way. It is kept because the
  press then reads nothing it already measured.
- Checks: cardjit 0 reversals; chaos d1280 s11 83 reversals (27 clean) and p390 s11 65 (1 clean),
  no errors and no invariant failures; xbrowser Chromium 24/24.

**Stopped, by the brief's own rule (subtle breakage).** Pre-building the next view off-screen so
that a press only swaps and animates:
- **Duplicate ids.** Every view gives each session and talk its id as the element's `id` (for
  links, `#s123`, and aria). The same item in a pre-built list and calendar would carry the same id
  twice in the document. Links, hash navigation and getElementById would reach whichever copy came
  first.
- **No measurement without attaching.** A detached fragment (the page's own calendar cache,
  calCache, holds up to 4) costs no layout, but cannot be measured either. A copy attached to measure
  (visibility:hidden, so find-in-page and screen readers skip it) must have its ids stripped, so it
  is not the DOM that gets swapped in. The real one still lays out once at the press.
- **A design that would work, for review:**
  - At idle, measure an id-less clone of the cached next view (hidden, at the page's width) and keep
    its item rects relative to its own anchor.
  - At pointerdown, start the old view's ghosts moving toward the predicted rects (the anchor kept
    where layLand puts it), on the compositor.
  - At click, swap in the cached real DOM. Its layout and raster happen under the moving ghosts.
  - Retarget any item whose real rect differs from the prediction.
  - Cancel on pointercancel, by reversing the ghosts.
  - This is several days of work and it touches the page's place keeping. Needs a go.
- **Starting the change itself on pointerdown** (not at release) would save the hold. It needs a
  reversible change, because a cancelled press must undo a redraw. Same review.

## 14. Filters (owner: "animations in the event cards and minimap and various views when toggling these filters")

Applies to streams toggled, only, select or deselect all, reset, a group badge and search (the
page's `filt` change), in List, Calendar (Horizontal and Vertical), a day and All week, and Full
program and My agenda.
- **Cards that stay** are carried as one object, as in List <-> Calendar: a surface per pair, with
  the fill and stream edge moving and scaling and the text cross-fading (section 12).
- **Cards that leave** shrink to 90% and fade where they stand, over 60% of the move.
- **Cards that arrive** grow in from 90% and fade in where they land, a few ms apart.
- **The Horizontal minimap.** Each tick now carries its session's id (`data-mk` in
  46-horizontal.js, an attribute only). In the head's ghost:
  - ticks that stay move and scale to their new place in the new day's span;
  - ticks that leave fade out, and new ones fade in;
  - the visible window and its shades move with them.
  - The head is held until they arrive, then gives way to the real one, which shows the same.
- **Rapid toggles retarget.** A new change starts from where everything shows; the earlier one's
  ghosts are kept in place and faded out (section 9).
- **The place** is filterPlace's, as before.
- **Found and fixed on the way.** In a filter's redraw the page turns scroll anchoring off
  (filterNoAnchor). With that, Chromium moved the page by itself (164 -> 972px) as a Horizontal
  day was drawn again: no script asked for it, and inside a view transition's redraw it doesn't
  happen.
  - The engine now notes where the redraw meant the page to be (where it was, or where the
    page's own scroll calls put it), and puts it back if anchoring was off and the page moved
    without a call.
  - The Fade tier runs the same redraw outside a view transition and may have the same jump.
    Not checked; worth a test.

Horizontal, a day, Streams "only AIP", at 25, 50 and 75%:

![filter Horizontal](img/filter-fh.jpg)

List, a day:

![filter list](img/filter-fl.jpg)

All week, Vertical:

![filter week](img/filter-fw.jpg)

- **Known imperfection:** the Horizontal ruler's hour labels in the head's ghost stay on the old
  scale until the head gives way at the end, while the bars below already move to the new scale.
- **Checks:**
  - cardjit (List <-> Calendar; Full program <-> My agenda with 30 saved): 0 reversals.
  - chaos: d1280 seed 11 had 76 reversals (25 clean); p390 seed 11 110 (2 clean); d1280 seed 12
    46 (3 clean). No page errors and no invariant failures in any.
  - xbrowser, Chromium: 24/24.
- **xbrowser:** the wait before the next press is now timed in the page, from when its click
  handler saw the last press, not by the runner's clock. On Windows Firefox the runner's clock
  started earlier than the browser's dispatch, which shortened the wait there.

## 15. The morph's last frame against the page (owner: "a few pixels off and jumps from animation-end to the actual list")

`tools/perf/endjump.js` checks the morph's last frame against the settled page:
- **When it measures:** just before a change ends (every animation at its last frame), and again
  right after the end and two frames on.
- **What it measures:** each surface's parts (the new text, the fill box, the stream edge) and each
  real item moving by itself, against the real item's rect. A part that ends anywhere other than
  where the item settles counts as a jump.
- **Coverage:** desktop and phone; a day and All week; at the program's top and scrolled into the
  middle; Vertical; talks expanded; saved items; plus Horizontal <-> Vertical.
- **Failure:** any jump over 1px. It now runs in CI, in the engine chaos job.

**Found.** Calendar -> List at the program's top:
- The last frame matched the real items to 0.03px. Two frames after the end, the items moved 10-20px
  on a day and 2-39px on All week.
- The list had just been drawn and had had no frame yet, so the browser still skipped its time
  blocks, even those on the screen, and gave them estimated heights.
- The engine held those blocks drawn whole, but at the estimated heights. They took their real
  heights only once it let go of them.

**Fixed.**
- Blocks are drawn whole first, take their real heights, and are held at those. The browser's
  scroll anchoring keeps the place through that change, as it does in the frames after a redraw
  with the engine off.
- Anchoring then goes off again for the motion. The new view is measured after that.
- At the end the browser keeps those heights (`contain-intrinsic-size: auto`), so nothing moves.
- Keeping the first item under the toolbar by hand differed from the engine-off page by 8px on a
  phone's week list, so the browser keeps the place instead.
- Result: every switch in endjump ends within 0.5px (worst 0.31px desktop, 0.43px phone), both
  ways. cardjit: 0 reversals. chaos: no errors or invariant failures. xbrowser Chromium: all pass.

## 16. Predicted views (the plan approved as "Decision 22"), stage 1: the predictor

Behind `?d22=1` only; nothing reads its predictions yet (stages 2 and 3 will). `src/js/36-predict.js`.

- **What it predicts.** At idle, for the switches you could press next (List <-> Calendar; in a
  calendar day also Horizontal <-> Vertical and Sessions <-> Talks), every item's box in the view the
  press would show, in the view's own terms: #agenda's box, or for an item in a sideways or upright
  scroller, that scroller's content. One prediction then serves whichever item the press keeps your
  place by. `d22Land` turns one into the scroll the press lands at, by the same rule as the page
  (`layPlace`, pulled out of `layLand`, which now calls it; flag-off behaviour unchanged).
- **Where the view comes from.** The calendar's cached fragment (`calCache`), cloned; else the
  calendar's markup from its own string builders (`viewHtmlFor`: the state for the call only, then
  put back). A day list only from its cache (`listDayCache`, unchanged and fully filled). Not
  predicted yet: All week's list, My agenda's list (its own container), day tabs, Full program <->
  My agenda.
- **The probe.** The copy goes into a `div.d22-probe` appended to `<body>`: fixed, `visibility:
  hidden`, `contain: strict`, `inert`, `aria-hidden`, no pointer events, its ids, names, `for`,
  aria id references, autofocus and tab stops stripped. It is read and removed in the same task, so
  it is never painted: find in page and assistive technology never see it, and no page query runs
  while it is in except the fit the view's own drawing does on it (`hzDraw`, `weekFit`, on the copy).
  What that fit writes elsewhere is put back (`HZ.left`, `HZ.zoom`; `paintNow` and `segAdopt` are
  stubbed for the call). A list is drawn whole only about the item you are at (1.5 screens each
  way); the prediction holds while that item stays the one you are at.
- **Invalidation.** A prediction is used only when its key matches the page: the view's state
  (scope, day, orientation, level, search, streams, grouping, My agenda's options), `viewGen` (stars,
  data), the window (width, height, rem, device pixel ratio), font and text size, the now minute on a
  congress day, Horizontal's zoom and folded lanes, Expand all, and the toolbar's height (a
  border-box ResizeObserver: the toolbar's 50px move after a star's toast drops the predictions at
  once). Fonts loading and a details element toggling drop them all.
- **When it runs.** In idle callbacks (a 50ms timer where there are none), after a second with no
  input, never with a pointer down, a change running, reduced motion, or the page hidden; one probe
  per slice; on a phone one prediction, at most one probe every 2s. A view that cannot be predicted
  is not tried again until its key changes.
- **tests/d22.js** (Chromium, 1280x800): predicted against real boxes after normal clicks (List ->
  Calendar from markup, Calendar -> List from the cache, Horizontal <-> Vertical, Sessions <-> Talks):
  100% within 2px, worst 0.9px; the landing scroll exact (Calendar -> List). The invalidation matrix
  (star, search, toolbar height, text size, width, height, now minute, viewGen). Leaks: no ids,
  names, label targets or tab stops in a probe; hidden, inert, aria-hidden; gone before the task
  ends (checked in a microtask and a timer); no duplicate ids; state and HZ memory unchanged.
- **Cost.** One probe is one view's style and layout, and the fit: median 35-45ms, p95 100-140ms at
  1x (Horizontal with Talks the most, from its text fit). That is about the redraw itself, moved to
  idle time, but as one task: well over the plan's 16ms. Stage 2 will gate on it (the plan's p95 rule)
  and the probe may need splitting (build in one slice, fit and read in the next).

## 17. Predicted views, stage 2: the motion starts at the press, then is retargeted

Behind `?d22=1` with the engine on, for List <-> Calendar, Horizontal <-> Vertical and Sessions <->
Talks (`d22SpecStart`, `d22Retarget` in 36-predict.js; hooks in txPending, txStart and flipStart).

- **At the press.** In the press's own frame (txPending's rAF, every input: a click, a tap, Enter),
  if the page holds a prediction for the view the press goes to, the press reads the reader's place
  then (`txPre`: the redraw finds it read). It takes the old view's scan and ghosts (flipPrepare's
  from pointerdown if still good, else made now) and starts the ghosts toward their predicted places
  (translate only, the engine's easing, its duration). #main fades out under them (a quarter of
  the duration). The redraw runs in the next task, after that frame is painted, while the ghosts
  and the fade go on in the compositor. A press whose view lands where layPlace says (List <->
  Calendar) is predicted to the pixel; Horizontal <-> Vertical keeps the place by its own rule
  (orientKeep), which is not predicted yet, so there only the fade starts at the press and the
  ghosts wait. Sessions <-> Talks: the bars do not move.
- **Retarget.** flipStart takes the press's scan and ghosts as its own. For each ghost that set
  off, from where it is now (its easing evaluated in script: place and speed), a new move to the
  item's real place over the time left (at least 120ms). Its curve starts at the speed the ghost
  has along the new way (a cubic-bezier whose first slope matches, kept monotone). The real item
  rides with it from the same place. If on either axis the real place is behind the ghost's
  current direction (over 1px), it does not turn back: its look fades where it is going (150ms) and
  the item fades in at its place (200ms).
- **Surfaces.** A ghost that set off at the press becomes its surface at the retarget (stage 3
  commit): `flipSurface` takes the place it has got to, the time left and the velocity-matched
  curve (`st`). The ghost's own fill and edge go bare as the surface's fill and edge take over at
  that same place and look, so there is no visible switch. From there the card-shape and colour
  morph runs as in every other change. Where the change has no surfaces (Sessions <-> Talks), it
  goes on as a ghost with a clip (`d22Move`).
- **What it costs.** The press frame sets off what idle time made ready. Once all predictions are
  in, `d22Run` also prepares the old view's scan and ghosts (`flipPrepare`, marked idle: held while
  nothing changes, whatever their age) and the reader's place (`layAnchor`). Unprepared, the press
  frame does the scan and the ghosts itself: about 3-9ms at 1x, 39ms at 4x.
- **Measured** (measure.js `--bench 1`, a screencast, d1280, layout-day, 3 reps, median of the
  first visible change from the press): 1x list->cal 149 -> 68ms, cal->list 135 -> 64ms; 4x 324 ->
  137ms and 349 -> 133ms. The screen's longest stand-still (gap) grew (1x 53-70 -> 64-71ms, 4x 72-86
  -> 133-137ms): the motion now starts before the redraw, and the redraw's long task is a quiet
  stretch inside it. A rAF-based p2m (cardjit) cannot see this: no rAF runs during the redraw.
- **Tests.** tests/d22.js: the motion started at the press and was retargeted; no ghost turns
  back (frame by frame, over 0.5px), also with the prediction 300px off either way (cross-fades);
  nothing left after settle; the place is the engine's own. cardjit `--spec 1`: 0 reversals
  (List <-> Calendar list/h/v, phone, `--hold 100`; ghosts followed too).

## 18. Predicted views, stage 3: the motion starts at pointerdown

Behind `?d22=1` with the engine on. `d22Early` and `d22Reverse`, in 36-predict.js.

- **When.** A mouse or pen press (primary button, no modifier, not a double-click's second) on a
  layout, orientation or level switch, or Space held on one. The motion starts in the
  pointerdown's own task: the same press-time motion as stage 2, from what idle time made ready.
  The click on the same switch takes it on (`d22Commit`); the place the press read is reused
  (`d22AnchorTake`), not read again over the ghosts. aria-pressed, the address, the state and
  announcements still change only at the click.
- **Reverse** (every animation of it played back, then gone). Triggers:
  - the pointer released off the switch, or cancelled;
  - no click 250ms after the release;
  - another pointer going down;
  - any key (Escape included; Space's own repeats excepted);
  - a wheel or a scroll;
  - a resize, or the window's blur (not an element's: the press itself moves the focus);
  - the page hidden, or #main's children changing;
  - a hold of 3s.

  A new press while one reverses ends that one at once.
- **Touch** only pre-warms: the prediction if there is none, and flipPrepare's scan. A finger going
  down is as often a scroll.
- **Not done:** #main's `pointer-events: none` while it moves. It is an inherited property, and
  setting it on #main restyled the whole view at the press: 100ms at 4x, before the frame. Another
  press anywhere reverses instead.
- **Measured** (measure.js, d1280 layout-day, `fm`: first motion from the press, 3 reps):
  - a mouse press (pointerdown): 4-6ms at 1x, 21-36ms at 4x (`--hold 100`: 4-6ms and 27-28ms).
  - a phone tap (stage 2's click-time start): 29ms at 1x, 44-46ms at 4x.

  Targets: mouse ≤20ms at 1x and ≤40ms at 4x; a tap or Enter within 2 frames. At 4x a tap is
  3 frames.
- **Tests.** tests/d22.js stage 3:
  - a mouse press starts the motion at pointerdown, and aria-pressed, the state and the address
    wait for the click, which takes the motion on;
  - dragged off, it goes back and nothing changes;
  - Space held starts it, and Escape reverses it;
  - a 3s hold goes back by itself, and its release still switches;
  - a touch does not start it.

  cardjit `--spec 1 --hold 100`: 0 reversals for List <-> Calendar (list, h; phone), orient, level.

## 19. Status: shelved (2026-12-01), and why

**Verdict.** The owner compared both on their Mac (Safari and Chrome): the browser's built-in
morph (view transitions, `vt`) feels better than this engine. `vt` stays the default. This
branch keeps the engine as it is.

**Safari costs we could not beat** (v47, 11b8eda, Web Inspector timeline, 12 presses):
- Presses with a prediction ("hit early"): 28-42ms from the press to the first motion.
  Presses without one (dim fallback): 21-25ms.
- Calendar -> List: still about 450ms from the click to motion. Three full style recalcs of
  100-130ms each:
  - layLand reading programTop;
  - the rendering update after the change's redraw (`go`);
  - segInkDone's `Animation.finish()`. This is a synchronous style flush; deferring it to
    rAF did not help.
- A 95ms recalc when #main's press-time fade finishes during a hold of over 200ms.
- Probes: p95 120ms. Idle prep: 11-19ms. Safari's own Reader scan: 3-7ms (after the address
  write; 200-244ms before the fixes).
- Still unpredicted:
  - the All week list (in that session: "no prediction");
  - orientation presses within about 1s of a morph, which get no early start while the last
    change still runs (flipCur).

**What the engine does better than `vt`:**
- Every visible paired card morphs as one object (surfaces): shape, colour and stream edge,
  with the text cross-fading at its own size.
- No snapshot: the screen never freezes for the old and new pictures. On slow devices, `vt`
  holds the screen still while it takes them.
- Safari Calendar -> List keeps the reader's place (WebKit's `vt` path misses List <->
  Calendar's straight back; xbrowser notes).
- The motion can start at the press, before the redraw (D22 stages 2-3), and is retargeted
  without turning back.

**How to turn it on** (any build from this branch):
- `?engine=flip`: the engine.
- `&d22=1`: prediction and press-time motion; needs the engine.
- `&hud=1`: the timing readout in a corner, with or without d22.
- `&d22late=1`: an experiment that writes the address after the change.

Display options' Morph tier must be in use (reduced motion is Instant).

**What a revival would have to solve first:**
1. WebKit's full-page style recalcs on the switch path. A reader of layout or animation state
   right after the new view is inserted costs 100-130ms each. Candidates:
   - programTop in layLand;
   - the pill's finish (segInkDone/segStop: `Animation.finish()`, `getAnimations`);
   - the rendering update after the redraw.

   The aim is no forced style read between the redraw and the first frame, so that WebKit does
   exactly one recalc there.
2. A view's layout in a probe is one task (35-120ms) that cannot be split. A revival would
   need either the stage 4 plan (real DOM built at idle into the caches, with fits reused) or
   predictions computed without layout.
3. Coverage: All week list (the list cache is not kept unchanged long enough), My agenda list
   (hidden #agenda has no width), scope, day tabs, and orientation's place rule (orientKeep).
   In chaos walks with 1s gaps, the hit rate on predicted switches was 62-64% on desktop and
   13% on the phone (probes over the 60ms limit).
4. Phone card reversals in chaos (285 and 123 in two seeds): not yet compared against
   `--d22 0` on the same seeds.
5. The owner's own impression on real hardware, judged against `vt` before any of the above
   is worth the effort.

Unfinished at shelving:
- the phone's cheaper prediction;
- the hit rate to 90%;
- the p390 reversal comparison;
- the My agenda list prediction;
- stage 5 (DOM commit on pointerdown), not started.

## Decisions

Each entry gives what was decided, why, the numbers, and how to reverse it.

1. **No fade of the view at the press** (flipPress removed, 4c2c02e).
   - Why: it made the switch's highlight stall under the toolbar's backdrop blur: 1-3 jumps per
     press against 0-1. The owner saw jitter and a delay before the cards moved.
   - Cost: the view's first change waits for the redraw, as in Fade.
   - Reverse: restore flipPress from d5073fc (one call in withTransition). Only consider that with
     #main kept on a layer of its own permanently.
2. **Morph timing 1.5x, ease-in-out** (FLIP_MS 300, FLIP_LAY_MS 450, FLIP_SLIDE_MS 280,
   FLIP_EASE `cubic-bezier(.42,0,.2,1)`).
   - Why: the owner found it too quick to read.
   - The highlight (200ms) and the toolbar glide (MX_MS) are deliberately decoupled: the control
     answers first, then the view.
   - Reverse: the constants at the top of 35-flip.js.
3. **Scroll anchoring on, and the engine changes no layout** (4e3bb78).
   - Why: the lead recommended `overflow-anchor: none` plus an explicit scroll each time. Tried
     (with the anchor on the first item under the toolbar), it failed Chromium itself: the page's
     idle block measurement moved the list mid-change, off by 20-213px against off. Locking the
     heights of the blocks the engine draws whole removes the engine's own shifts in every browser.
   - `flipAnchorKeep` remains as a guard.
   - Reverse: set `overflow-anchor: none` again in finish and rely on flipAnchorKeep alone.
4. **#main is not slid after the toolbar's edge under the engine** (d56a47b).
   - Why: the items' moves already include the edge change; two motions caused 125-135 reversals
     per press.
   - Cost: non-item content (headings) under the bar changes place at once, while fading in.
5. **Covers held whole for 85% of the new page's fade-in, then gone.**
   - Why: no dip on an unchanged head, and a still minimap through Sessions <-> Talks.
   - Cost: a head that does change switches late (in the last ~20ms at Normal speed).
6. **Wild-shape rule as in Morph.** Only for changes not meant to reshape, measured on the ratio of
   width or height. List <-> Calendar, scope and orient always move. An aspect-ratio rule tried
   first made a day's list -> Horizontal "wild" and lost its pairs.
7. **Layer budget by AIMD on measured frames**, cutting only after two bad changes in a row with at
   least 32 layers.
   - Why: one slow moment, or a slow redraw with few layers, isn't the GPU. A single cut took the
     cap from 200 to 32 in headless.
   - Reverse: `flipCapSet` and `flipWatch`; or clear `aip2026-flipcap`.
8. **Clip-path animated only when an item's size changes** (Firefox and Safari: translate stays on
   the compositor).
9. **Sessions <-> Talks folded by the bar's clip** (stage 2, partial). A talk-by-talk fold
   (Morph's `fold`) is left for stage 3, because in Sessions view the bars hold no talk elements to
   pair.
10. **xbrowser's place check uses Chromium as the referee when a browser's flag-off page is the
    outlier.**
    - If flip in a browser differs from that browser's flag-off page, but equals Chromium's flip
      and Chromium's off (which agree with each other), the step is noted, not failed.
    - Why: WebKit's view-transition path misses List <-> Calendar's "straight back" (y646
      against y1064) that Chromium takes, flag on or off. The engine in WebKit does what the page
      means to do.
    - Reverse: drop the REF branch in xbrowser.js; the check then compares with the same
      browser's flag-off page only.
11. **Stage 3 without a band clip.** All week <-> a day morphs by pairs (each bar from its week
    block), not by Morph's grow and shrink of the day's band.
    - Why: it is the engine's generic path, with no snapshot and no clip on #main (main-thread
      clip in Firefox and Safari).
    - Cost: what has no pair fades and rises rather than being swept by the band edge.
    - Reverse: add a clip-path animation on #main from the band rect (txBandRect) in flipStart
      for dayin/dayout.
12. **The details dialog stays off the engine.** Its grow is a CSS transition of one element, with
    no stand-still to remove.
13. **The minimap is held still through Sessions <-> Talks** (its content is the same both ways).
    Drawing talks in it under Talks is a product question, so it is the owner's decision.
14. **Fixed overlays live outside `<main>`** (#undoBar, #ppBubble). Any motion of the view may
    then use transform or opacity on #main.
15. **One owner, ended by one function** (flipEnd). Every write the engine makes to the page is
    undone there, whatever ends the change.
16. **The ghost layer stays fixed and follows the scroll by rAF** (not a page-coordinate layer).
    The cost is a one-frame lag during a reader's scroll mid-change; rewriting it is left until it
    is seen on a device.
17. **The engine's step-down reuses Morph's thresholds and storage** (`vxPause`, 180/300ms),
    with the engine's own added stand-still in place of Morph's picture pause.
    - Why: one rule and one stored state for the page, so Display options read the same.
    - Reverse: drop `flipJudgeTier`'s call; the engine then never steps down.
18. **A day tab under a search or a streams filter is a full morph**, not the slide (see
    section 11, item 4).
19. **Engine tests run against a generated copy of the page** (`AIP_ENGINE`), not through test
    hooks in the page beyond one global read (`window.__AIP_ENGINE`).
20. **Surfaces for every visible paired card, by transform and opacity only** (a scaled fill, an
    edge scaled in height, text translated). The cap and the per-surface clip of the first version
    are gone. Slow devices are left to the layer budget and the step-down.
    - The texts cross-fade with overlap (old 0-55%, new 30-80%; 0-40% and 20-65% for a card that
      shrinks a lot), so text shows on every card in every frame (checked at 25/40/50/60/75%).
    - The edge strip moves and scales with its fill on the same timing.
    - Reverse: `FLIP_SURF` returns the cap (0 turns surfaces off).
21. **Text is never scaled.** Each look's text cross-fades at its own size on the morphing box,
    with a short gap mid-way (35% to 50%) where only the shape shows.
22. **Old-side pre-measure at pointerdown (flipPrepare)**, reused only when nothing changed since.
    The next view is **not** pre-built, because of duplicate ids and unmeasurable detached DOM; see
    section 13 for the design that would do it.
23. **Filters use the same surfaces as List <-> Calendar.** Leaving cards shrink and fade;
    arriving cards grow in. The minimap morphs inside its head's ghost.
24. **After the redraw, the engine puts back a scroll the page did not ask for** while its anchoring
    was off (`meant`). Only window.scrollTo and window.scrollBy count as the page asking.
25. **xbrowser times the undo-window wait in the page** (`__xbPress`), not by the runner's clock.
26. **Blocks are held at their real heights, not the estimated ones.** They are drawn whole before
    being held. The browser's anchoring keeps the place through that, and endjump guards the result
    in CI.
27. **Predictions are boxes in the view's own terms, never a DOM to show** (stage 1 of the
    approved plan). The probe is in the page for one task and is never painted.
    - Why: no duplicate ids, nothing for find in page, assistive technology or the page's queries;
      a prediction can only steer motion, and a wrong one costs a retarget, not a wrong page.
    - Reverse: `?d22=1` off (the default) loads nothing of it.
28. **layPlace is the one landing rule** for the page and the predictor (`layLand` calls it with
    the live page; `d22Land` with a predicted one).
29. **xbrowser scrolls to a case's place only after the list's lazy fill and a second of quiet.**
    The p390 layout-week failure on macOS WebKit (the same item 27px apart, its sign alternating
    between runs, flag on and off alike) was the harness: the place at the first press depended on
    whether the fill's heights came in above it before or after the harness scrolled, and WebKit
    kept the scroll, not what was under it. The page lands the same either way once it is at rest.
30. **Retargets never turn back.** A ghost whose real place lies behind its motion on either axis
    cross-fades instead. Otherwise its new curve starts at the speed it has.
    - Why: the owner's jitter rule (0 reversals) holds whatever the prediction got wrong.
31. **Horizontal <-> Vertical starts only its fade at the press** until its place rule is predicted.
    Its ghosts moving to a predicted place 114px off would have to bend at the retarget.
32. **Press-started ghosts become surfaces at the retarget** (not at pointerdown). The new look is
    known only once the view is drawn. Handed over at the place, speed and look the ghost has, the
    card-shape and colour morph holds for every visible paired card under ?d22=1 too.
33. **The press frame only sets off what idle time made ready** (the old view's scan, ghosts and the
    reader's place, held while nothing changes).
    - About the longer still stretch at 4x in stage 2: it was this work (39ms of scan and ghosts,
      and laying out the place again over the ghosts, 64ms) in the press frame, not the redraw.
      The compositor keeps the motion going through the redraw's long task (screencast frames
      change throughout it).
    - Splitting the redraw is left for later.
34. **Stage 3 starts at pointerdown for mouse, pen and Space; touch only pre-warms.** Every other
    input reverses the motion; nothing a screen reader or the address sees changes before the click.
