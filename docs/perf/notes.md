# r39 round notes (running log)

## Step 0: harness extensions (--hold, pill continuity, hold-100 baseline)

What changed (all scratch, in r39/measure/; nothing in the repo):
- measure.js
  - `--hold N`: desktop presses become mouse.move to the option's centre, mouse.down, wait N ms
    (Node timer, not throttled), mouse.up. `--hold 0` keeps Playwright's `click()` exactly as
    the baseline did. Phone taps unchanged (plan). Output file gets `-h<N>` when N > 0; JSON
    carries `hold` and `cast`.
  - `--cast 1`: a CDP screencast per press (jpeg q90, one CSS px per pixel, maxWidth/Height =
    viewport), started 150ms before the press and stopped 300ms after the record ends.
    Geometry read before the press: the row 3px inside the top of the pressed option, across
    its group (`.agenda-views` / `.daytabs`) clipped to the viewport, plus the chosen option's
    centre (the accent sample). Frames are analysed by pillcont.py after each switch's context
    closes (so analysis never runs beside a measured press) and then deleted (KEEPCAST=1 keeps
    them). Fold presses are not cast.
  - New per-sample fields (ms from pointerdown, same t0 as the rest): pMove, pArr, pGap, pFi,
    pFrz, pFrzAt, pFrames; medians, p90s and minima per row; table columns added when --cast.
- pillcont.py (new; from r36 cast2.js + r39 design-input/pillana.py):
  - pill = longest accent run (> 10px) on the row; accent = colour under the chosen option in the
    first frame (theme-proof; light accent #16181c is near the ink, so runs < 10px are ignored).
  - pMove: first frame after the press with the centre moved > 1.5px. pArr: first frame at
    >= 95% of the travel (the ease tail moves < 1px a frame, so it is left out).
  - pGap: longest interval between frames showing the pill at a new place, pMove..pArr.
  - pFi: median interval between all screencast frames in that window.
  - pFrz: progress at the first frame followed by a gap > max(42ms, 2.5 x pFi) ("more than 2
    frames"), 1 if none; pFrzAt its time.
- report.py: hold in the config label, pill columns. compare.py (new): base vs new medians with
  the noise rule |delta| > max(base p90-med, new p90-med, 10ms) flagged, and guard-kind mixes.
- matrix2.sh (new): the matrix with --hold/--cast, optional device list.

Code vs plan:
- The row through the labels (pillana's 20% height) splits the run on the day tabs (the selected
  tab's white text cuts the accent run, and the other tabs' near-black text joins it); moved to
  3px inside the top edge.
- A fixed 2-frame (33-42ms) freeze threshold is wrong for this machine: headless Chromium
  composites in software and after a switch to the 21,814-node list the screencast frames come
  every 40-54ms at 1x with nothing frozen. The threshold is therefore relative to pFi.
- Validation on design-input/cast-now-layout-4x (the "start the VT at the press" experiment,
  which the plan says freezes mid-slide): pFrz 0.79 / 0.89 at 284 / 294ms, pGap 390 / 568ms,
  matching pillana's frame dump. Normal day-h at 1x: pGap 22-31ms, pFrz 1.
- Finding in the smoke run: txprof `pill` (segSlide called) is not when the pill is seen to
  move. Desktop 1x layout-week cal->list: pill 255-277ms, but the first frame with it moved is
  448-485ms (it starts under the view transition, whose first frames come ~100ms after ready on
  the big list). pMove is the user-visible number; later steps should judge the pill by it.

### Step 0: runs and verify (resumed; the first attempt was cut off during the no-cast check)
Runs (5 reps + 1 warm-up each; all in r39/measure/):
- h0/: hold 0 with cast, full 8-config matrix (d1280, p390 x 1x, 4x x 0, 50 saved).
- h100/: hold 100 with cast, d1280 only (phone taps are unchanged by --hold, so p390 h100 = h0).
  This is the reference for steps 6 and 7.
- h0nc/: hold 0, no cast, d1280-1x-0, d1280-4x-0, p390-4x-0 (the earlier chain's browser was
  killed mid d1280-4x-0; rerun with chain2.sh). Checks that the harness change itself does not
  move the numbers.
- `node --check measure.js`, py_compile of pillcont/compare/report: OK. No repo change, so no
  build and no tests/run.js beyond that (the harness is scratch). Worktree clean; nothing committed.

Verify (hold 0 reproduces the baseline within noise; rule |delta| > max(p90-med of either, 10ms)):
- h0nc vs base: d1280-1x-0 MOT 3/22 rows outside noise (+16, -18, +17ms, mixed sign). At 4x
  17/50 outside, almost all FASTER (-50..-160ms, e.g. level 1192->1142, participants 672->625,
  week-list week->day 733->596): run-to-run drift of the machine, not the harness (the hold-0
  press path is the same Playwright click()). Bimodal rows flip between runs as before
  (orient h->v 4x and p390 4x scope-list prog->agenda: go 451->25 / 458->38, txSlideFirst on vs off).
  Guard kinds: p390-4x layout-week lay/lite x5 -> lay/full x5 (txGuess at the lite/full edge).
- h0 (cast) vs h0nc: MOT 18/72 outside noise, mixed sign; evtPaint +8..16ms at 1x (screencast
  cost on the compositor). => judge timing against h0nc-style runs, pill continuity against h0.
- Recommendation for later steps: compare each step against a same-session hold-0 rerun of the
  affected rows (or h0nc/h0), not base/, because 4x drifts by ~5-10% between sessions.

Pill-continuity baseline (h0, cast; pMove = first pill motion seen in frames, ms from pointerdown):
- 1x desktop: pMove 68-75 (participants, day-v) up to 240-510 (layout-week cal->list 510,
  level 273, week-cal week->day 242): at 1x the pill moves only when the VT's first frames come.
- 4x desktop/phone: pMove 60-130 on slide-first rows (pill starts at the press), but 540-860 on
  week-cal (pill waits for the view, ~same as MOT).
- pGap medians 20-30ms on most rows (pFi 16-22); 44-70ms on layout cal<->list at 1x (frames come
  every 38-51ms there with nothing frozen, hence the relative threshold).
- Mid-slide freezes (pFrz < 1) in h0: 10 of ~880 samples. The only repeatable one is
  week-cal week->day at 4x (dayin): pFrz 0.41-0.85 with an 88-100ms gap, in d1280-4x-0/50 and
  p390-4x-50. Others are single samples at 1x-50 (scope-cal, week-list, orient h->v 0.29).
- h100 adds hold + ~5ms to everything that waits for the click (go 14 -> 109-123 at 1x,
  ~450 -> 542-596 at 4x; pMove +100..170). pFrz near 0 (0.02-0.13) in a few h100 samples
  (participants 1x-50, day-v, day-h 4x-50) is a start stall (first slide frame late), not a
  mid-slide freeze; read pFrz < 0.15 that way.

Key rows (MOT median ms; base (p90) | h0nc | h0 cast | h100 cast; pill pMove h0/h100; pGap h0/h100; min pFrz% h0/h100):
| config | row | base | h0nc | h0 | h100 | pMove | pGap | minFrz |
|---|---|---|---|---|---|---|---|---|
| d1280-1x-0 | layout-week cal->list | 329 (355) | 329 | 329 | 435 | 510/582 | 65/81 | 100/60 |
| d1280-1x-0 | level sess->talks | 196 (226) | 195 | 213 | 354 | 273/410 | 26/30 | 100/100 |
| d1280-1x-0 | participants prog->people | 79 (81) | 61 | 63 | 167 | 74/188 | 21/21 | 100/100 |
| d1280-1x-0 | day-h next | 129 (130) | 146 | 130 | 253 | 174/295 | 21/28 | 100/100 |
| d1280-1x-0 | week-cal week->day | 230 (282) | 213 | 180 | 329 | 242/401 | 53/48 | 100/100 |
| d1280-4x-0 | layout-week cal->list | 1808 (1982) | 1757 | 1741 | 1932 | 82/257 | 23/27 | 100/100 |
| d1280-4x-0 | level sess->talks | 1192 (1265) | 1142 | 1091 | 1223 | 77/186 | 20/23 | 100/100 |
| d1280-4x-0 | participants prog->people | 672 (743) | 625 | 654 | 744 | 69/175 | 22/20 | 100/100 |
| d1280-4x-0 | day-h next | 222 (273) | 192 | 176 | 339 | 88/227 | 31/39 | 100/100 |
| d1280-4x-0 | week-cal week->day | 807 (901) | 743 | 708 | 765 | 780/854 | 55/38 | 52/100 |
| p390-4x-0 | level sess->talks | 1024 (1076) | 889 | 924 | - | 80 | 18 | 100 |
| p390-4x-0 | participants prog->people | 686 (717) | 626 | 626 | - | 61 | 18 | 100 |
| p390-4x-0 | week-cal week->day | 541 (677) | 493 | 552 | - | 590 | 38 | 100 |
Verdict: Verify met (hold 0 reproduces within noise at 1x; 4x within noise or faster from drift).

## Step 1: no slide wait without a snapshot, plus press-path trims

What changed (src/js):
- 38-tx.js withTransition, press branch: `freeze = txFreezes(kind, o)` first, then
  `slide = freeze ? txSlideFirst(o, press) : 0`. A change with no snapshot (guard `none`:
  Participants either way, List <-> Calendar at pair level 0, a heavy page) no longer waits the
  ~420ms slide; segPlace already slides its pill at the press when viewTx.freeze === false.
- Allowed adjustment (plan's stop rule): a 2-frame lead. When such a change would have been
  slide-first (txSlideFirst > 0, i.e. slow to show: in practice 4x), txPending runs `go` two
  frames after the pressed frame (rAF, rAF, then setTimeout 0) instead of right after it.
  New txPending arg `lead`. At 1x (txSlideFirst 0) nothing changes: go stays at 14/30ms.
- opts.pre + txPre (38-tx.js): the List <-> Calendar and scope handlers (58-switches.js) no longer
  read layAnchor / scopeListAnchor in the click task; `pre` reads them in go (or in `now`, or the
  dialog branch) and sets o.at for mxBegin. layUndo keeps a record whose `a` is filled in by pre
  (an undo's earlier change has always run its pre by then: settleTransition runs it first).
  txprof d.anchor is now written by pre itself; txpIn.anchor removed (32-transitions.js).
- 94-segments.js: segCpu measured at boot in requestIdleCallback (timeout 3s; setTimeout 400
  fallback), the first-pointerdown listener removed.

Code vs plan:
- The anchor reads are 0-2.4ms even at 4x (baseline d.anchor), so the "10-20ms" in the plan is
  mostly segCpu, which only ever hit the first press. Measured gain on the pressed frame is real
  on layout (below) but ~0 on scope.
- Harness: the baseline harness throttles the CPU only after load, so a boot-time segCpu read 1
  at "4x" (and a second, JIT-warm run read 1.7 vs 5.1 cold). Added `--cpupre 1` to measure.js
  (throttle set before goto, so the page's load-time reading sees it, as on a real slow device;
  the pre-press throttle step is kept). All step-1 numbers are same-session runs of the new page
  (r39/measure/s1, s1f) against the 2354a83 page extracted with git archive to r39/basepage
  (s1b, s1fb), both with --cpupre 1 --cast 1, 5 reps + 1 warm-up. compare.py s1b s1.
- Without the lead (first attempt, s1 + s1nl): participants 4x desktop MOT 192-308 (go 26-56),
  but pill continuity got worse: in 40 desktop-4x samples 5 mid-slide hitches (pFrz 0.26-0.92,
  gaps 45-48ms) and one real freeze-and-jump (pFrz 0.73, 271ms gap, d1280-4x-50 prog->people).
  That trips the stop rule (gap > 50ms). With the lead applied everywhere a no-snapshot toolbar
  change happened (incl. 1x), 1x participants lost 33-50ms (MOT 63->96-115), so the lead is
  limited to changes txSlideFirst calls slow. Final code = s1f.

Results, participants (MOT = press -> first motion of the view; pMove = first frame the pill is
seen moving; both ms from pointerdown, medians of 5):
| config | dir | base MOT (p90) | new MOT (p90) | go base->new | pMove base->new | pill gaps new (max) | mid-slide freezes |
|---|---|---|---|---|---|---|---|
| d1280-4x-0 | prog->people | 639 (669) | 321 (348) | 443->78 | 79->90 | 24-51 | 0/5 |
| d1280-4x-0 | people->prog | 690 (757) | 290 (316) | 443->52 | 62->63 | 34-50 | 0/5 |
| d1280-4x-50 | prog->people | 642 (667) | 305 (349) | 452->78 | 73->94 | 22-34 | 0/5 |
| d1280-4x-50 | people->prog | 690 (733) | 256 (298) | 447->53 | 65->64 | 26-42 | 0/5 (1 start stall 0.10) |
| p390-4x-0 | prog->people | 626 (647) | 240 (295) | 457->61 | 60->59 | 21-34 | 0/5 |
| p390-4x-0 | people->prog | 713 (749) | 308 (337) | 462->64 | 65->54 | 19-30 | 0/5 |
| p390-4x-50 | prog->people | 626 (697) | 275 (312) | 459->64 | 64->64 | 19-33 | 0/5 |
| p390-4x-50 | people->prog | 756 (800) | 325 (368) | 461->65 | 63->65 | 20-33 | 0/5 |
| 1x (all 8 rows) | | 62-79 | 62-93 | unchanged (14 / 30) | unchanged | 17-57 | 0 (two 0.02 start stalls) |
Savings 4x: desktop -318..-435, phone -386..-431 (all outside noise). 1x: 7/8 rows within one
frame; d1280-1x-0 people->prog 63->93 flagged, but that path runs the same code as base (no
lead, slide 0) and the row steps between 63/79/96 frame values: noise.
Pressed-state paint (Event Timing) unchanged: 40-72ms (4x), 32-40 (1x).
Owner trade (no lead vs lead), desktop 4x: press->view motion ~30-100ms sooner without the lead
(go 28 vs 78), the pressed button / pill reacting at the same time either way (pill 14-24ms,
pMove 60-95); without it the pill can freeze mid-slide (1 in 40 at 271ms). Lead kept.
Labels: their colour transitions run on the main thread, which renders Participants (80-150ms
at 4x) during the slide, so the label colours can lag the pill there. Not measured (pillcont
reads the pill only); step 2 removes the colour transitions.

Results, layout and scope (unchanged code path but for the trims; s1 vs s1b, 4x):
- Pill start (txprof pill) on layout: 22->14, 25->18, 35->26, 34->26 (layout-day list->cal),
  layout-week list->cal 40->20, 44->22, 50->29, 56->30; Event Timing paint there 88->56, 88->64,
  64->48, 72->48; pressRaf 47->26, 52->30, 56->35, 61->36. cal->list rows -1..-9ms.
  So >= 10ms earlier on layout-week list->cal in all 4 configs, 4-9ms on the others.
- Scope: -3..+5ms (no measurable gain; its anchor read was 0-2ms).
- MOT on these rows: 23/80 rows outside noise over all configs, mixed sign (e.g. layout-day
  cal->list d1280-4x-0 1108->1214, scope-list agenda->prog p390-4x-0 860->764), with guard-kind
  flips (p390-4x-50 layout-week lay/full x5 vs full x4 + lite) and the known bimodal
  slide-first rows (scope-list agenda->prog, layout-week list->cal 1x-50: go 433 or 16 in both
  pages). Phase parts (old scan, snapshots, render) move a few ms each way: drift, not the change.
- Pill continuity on these rows: no new mid-slide freezes at 4x; at 1x-50 scope-cal prog->agenda
  pFrz 0.4 with a 52-55ms gap in 3 new samples vs 1 base (that row's pill starts at ready, the
  slide path is unchanged; software compositing gives 40-55ms frames there).

Place keeping and reduced motion (r39/measure/placecheck.js, new vs base page, d1280 1x/4x and
p390 4x, motion and reduce, 5 sequences incl. a fast List->Calendar->List undo and
Participants round trips): 102/102 steps land on the same view, first item, its screen top and
scrollY; under reduce no view transition in either page; no page errors.

Tests: node tests/run.js --only func,chips,crash-scope,errors,anim-leftovers: all passed
(func 76/0, chips 63/0, errors 0, crash-scope 5 views x 8 switches no errors, anim-leftovers
named=0). Build cmp equal. mxUnshow untouched.
Verdict: Verify met for participants (MOT -318..-435 at 4x; phone <= 420; desktop 256-321,
"about 300"); go 52-78 (over the plan's 60 by the 2-frame lead, the plan's allowed adjustment).
Press trims: >= 10ms only on layout-week list->cal; scope ~0. Committed.
Commit: 1f3be08 on perf/precompute-r39 (not pushed).

## Step 1 follow-up (after the verifier failed it): fix commit a11b186

Verifier's blocker (checking left unfinished): its matrix verify1/run.sh had been restarted and
finished at 03:34 against 1f3be08 (new: wt-pre; base: verify1/base = git archive 2354a83),
--cpupre 1 --cast 1, 5 reps + 1 warm-up, 8 configs, participants/layout-week/scope-list.
Output: verify1/new, verify1/b; tables r39/fix1/cmp-1f3be08.txt and r39/fix1/gaps-1f3be08.txt.
- Participants 4x MOT base -> new (median): d1280-0 695/698 -> 312/315, d1280-50 672/739 -> 305/321,
  p390-0 694/696 -> 287/313, p390-50 717/714 -> 265/331. Saving -368..-452, all outside noise.
  go 56-68 (two-frame lead). Phone <= 420 yes; desktop ~300 yes.
- 1x participants: 82-100 both pages, within a frame (one row -5 SAVE, two +1 WORSE flags = noise).
- Layout/scope pill start at 4x: layout-week list->cal 46->29, 38->18, 70->33, 52->29 (>= 10ms
  earlier in all 4 configs); Event Timing paint there 88->72, 72->56, 88->56, 72->48. Scope rows:
  -4..+9ms, no gain (as the implementer said; the plan's >=10ms holds on layout-week list->cal only).
- MOT on layout/scope rows had WORSE flags (d1280-4x layout-week cal->list +150/+202, d1280-4x-50
  scope-list +64/+86, p390-4x-0 scope-list prog->agenda +430 = base got slide-first 0 that run).
  Re-tested with an interleaved A/B (fix1/ab.sh: base, new, new, base; 10 presses a direction):
  layout-week cal->list 1965 -> 1817 and 1870 -> 1877, list->cal 1221 -> 1207, 1221 -> 1222. No
  regression: run-order drift.
- Reduced motion (verify1/scripts/rm.js, now run: fix1/rm.txt on 1f3be08, fix1/rm2.txt on final):
  no view transition and no WAAPI motion under reduce in either page; the RM-MOTION flags are one
  running zero-motion animation present in both pages. No page errors.

Verifier's important finding (pill gaps ~3 frames on Participants at 4x): reproduced.
- Final code, participants desktop 4x, 60 samples (verify1/new 20 + fix1 n1/n2 40): median gap
  29-38ms (base with its slide wait 19-25), max 64 (one sample, pFrz 0.41 at 110ms), one at 50,
  others <= 45. Phone 4x 40 samples: max 35.
- The gaps sit inside the Participants redraw task (pFrzAt 89-124ms, between cb and fn1), not at
  the commit. The base page shows the same 45ms gaps at 0.26 progress whenever its own slide wait
  came out 0 (fix1 b1/b2 d1280-4x-50: go 31-35), so this is the "redraw under a moving pill" cost
  in this headless software-compositing setup, not something new to the change.
- Not fixed: a longer lead only moves the gap later and costs MOT 1:1; splitting the redraw or the
  label-ink change (step 2) is the real fix. Kept per owner order (press->view motion -370..-450ms
  vs an occasional 2-3 frame hitch; no freeze-and-jump: largest 64ms vs the 271ms seen without the
  lead). Strictly, the plan's "no gap over 2 frames" is not met and 1 of 60 desktop samples exceeds
  the stop rule's 50ms; base rows on unchanged paths also show 56-92ms gaps (layout cal->list),
  so that threshold is inside the harness noise tail. Flag for the owner/orchestrator.

Verifier's minor 1 (freeze decided at the press, guards re-asked at go): reproduced and fixed.
- fix1/pin.js presses a scope button with kind mx just inside the 450ms quick-succession window.
  1f3be08: 2 of 6 presses had freeze=false at the press (pill sliding) and still started a view
  transition at go (fix1/pin-old.txt). Fix: txFreezes keeps a "none" guard result on o.still and
  txStart uses it. After: 0 of 6 (pin-new.txt); transitions only where the press said freeze.

Verifier's minor 2 (anchor read moved after settleTransition): a real but narrow difference.
- rm.js on 1f3be08: d1280 1x fast undo step #2 landed at y 592 (c187554) vs base 798 (c187486).
- Fix: withTransition runs opts.pre before settleTransition when there is something to settle
  (viewTx, vtSlideEnd, dxRunning), i.e. the old read-at-press; idle presses keep the deferred read.
- fix1/undo.js (4 reps x d1280/p390 1x): undo steps #0/#1 identical in all runs; the presses made
  150ms after an undo (#2/#3) vary run to run in both pages (base itself 613/2184/2080 on p390), so
  no systematic difference remains measurable.

Tests on a11b186 (fix1/tests.log): PASS build, func 76/0, chips 63/0, errors 0, crash-scope 5 views
x 8 switches no errors; anim-leftovers named=0. mxUnshow untouched. Not pushed.

## Step 1 re-verify after fix round (HEAD a11b186), independent
- Rebuilt; index.html = aip-2026-program.html; tree clean.
- Re-measured 4x rows on a11b186 (verify2/new, d1280/p390 x 0/50 saved, 5 reps + 1 warm, --cast 1 --cpupre 1) against verify1/b (2354a83, same harness). cmp: verify2/cmp.txt.
  - Participants press->view motion: d1280 695/698 -> 344/361 (0 saved), 672/739 -> 302/306 (50); p390 694/696 -> 283/329, 717/714 -> 311/330. Saving 337-434. go 57-69.
  - Pill/paint on layout-week list->cal: pill 46->18, 38->19, 70->32, 52->32; paint 88->64, 72->56, 88->48, 72->48. Scope rows: no gain (as expected; still the 420ms slide wait).
  - Pill gaps, participants 4x: base max 30 over 40 samples; new desktop 20-58, two samples over 50ms (58.3 at 68% of travel, 53.6 at 52%), i.e. Stop rule's 50ms tripped in 2/20 desktop samples; phone max 34.5.
- Quick undo (List->Calendar->List, in-page clicks 30/150ms apart, 4x and 1x, week/day): lands back on all three pages (a11b186, 1f3be08, base). verify2/undo-js.txt.
- Reduced motion at 4x (rm.js, reduce only): 46/46 same as base, vt 0, wa 0. verify2/rm-reduce.txt.
- Tests: func 76/0, chips 63/0, errors 0, crash-scope 5x8 ok. verify2/tests.log.
- Verdict: not passed on the strict gap rule/Stop rule; owner decision or hold-then-slide pill for no-snapshot heavy redraws.

## Finish: full matrix + --full tests on HEAD a11b186 (started 05:24)
- Rebuilt; index.html = aip-2026-program.html; tree clean.
- matrix.sh -> measure/after07/ (same flags as base/: no cast, no cpupre; 5 reps + 1 warm, 8 configs x 12 switches).
- Pill continuity: after07/castrun.sh (HEAD, --cast 1 --cpupre 1, participants/layout-week/scope-list, 8 configs) -> after07/cast/, against verify1/b (2354a83, same harness and flags).
- Scripts: after07/ba.py (before/after table), after07/gaps.py (continuity table).
- Matrix done 05:24-06:15, all 8 configs exit 0. report.py -> after07/table.{txt,md}. ba.py -> after07/ba.md (192 rows),
  compact.py -> after07/compact.md (pill b→a / MOT b→a per switch x config). Cast run 06:16-06:33 -> after07/gaps.md.
- Headline, Participants at 4x, press->first view motion (base/ -> after07/): desk 0s 672/724 -> 206/273, desk 50s
  657/726 -> 226/244, phone 0s 686/787 -> 225/306, phone 50s 638/694 -> 227/292 (-402..-482). go 453-468 -> 24-41.
  Pill 14-31 (unchanged, at the press). Event Timing paint 40-56 -> 32-48. 1x Participants within a frame (-17..+1).
- Pressed-frame trims at 4x: layout-week list→cal pill 46/47/98/79 -> 16/16/29/48, paint 80/72/112/96 -> 48/40/40/56;
  layout-day pill -5..-14. Other rows within a frame.
- MOT flags over the whole matrix (|Δ| > max(base p90-med, 10)): SAVE 67, WORSE 5, ~120. The 5 WORSE are +16..+32
  (1-2 frames) on unchanged paths (fold x2, week-list 1x, layout-day phone 1x, scope-cal phone 4x 50s): frame
  quantisation/harness drift; at 1x many unchanged rows also read -16/-32 the other way.
- Bimodal slide-first rows (decision near TX_SLIDE_FIRST=250 from the remembered cost, both pages): desk 1x layout-week
  list→cal 3/5 -> 2/5 slide-first (pill 10 -> 164, MOT 646 -> 213 as medians flip), phone 1x 50s same (3 -> 0),
  phone 4x 0s scope-list prog→agenda (4 -> 1: pill 36 -> 304, MOT 792 -> 337), orient h→v (3 -> 1: 46 -> 280,
  723 -> 325), scope-cal prog→agenda desk/phone 4x 0s (2 -> 0: pill 180 -> 295, 242 -> 298; MOT +6, +49).
  The mix varies run to run on the base page too (verify1/b: phone 4x 0s scope-list 0/5, base/ 4/5), so not
  caused by the change; when not slide-first the pill waits for the view (segWait) ~270-410ms after the press
  (only the :active press style shows meanwhile). Owner decision.
- phone 4x 50s layout-week cal→list 891 -> 1285: base/ had guard none×3 (plain fade), after lite×5; the base page
  on the newer harness (verify1/b) was lite×5 at 1253, so +32, not a regression.
- Pill continuity (cast, base = verify1/b 2354a83, after = after07/cast HEAD): mid-slide freezes base 0 in 240 samples,
  after 3: desk 4x 0s participants prog→people 0.52@52ms, phone 4x 0s participants 0.78@53ms, phone 1x 50s
  layout-week list→cal 0.78@56ms. Max gap Participants 4x 20-30 -> 33-53. desk 1x layout-week list→cal gap med
  22 -> 63 = the together-path samples (frame interval pFi 43-60 on the 21,814-node list; no freeze flagged),
  same as the base page's own together samples (57-75).
- node tests/run.js --full on a11b186 (after07/tests-full.log, 06:33-06:59): all passed. build, audit 36 pages 0 fail,
  t1-build 31/0, softclash 11/0, anim-leftovers named=0 errors=0, func 76/0, chips 63/0, func29 132/0, sw 54/0,
  errors 0, footer ok, daytab-slide 19/19, crash-listcal ok, crash-scope 5 views x 8 ok, pill 372 presses 0 failing,
  24 scenarios pass, 12 KNOWN (pre-1637dba symptoms: keyboard Enter F>A VANISH 1 frame x11, fold P>A>F TWICE x1).
  No new tests in this round. Tree clean after; nothing committed or pushed in this step.

## Step 2: compositor-only label ink (toolbar switches only)

What changed:
- 94-segments.js: new segInkOn / segOpts / segInkM / segInkMake / segInkCopy / segInkSync / segInkOff;
  segSlide uses the copy for `.agenda-views` groups (no segInk retiming there); segStop cancels the
  copy's animations; segAdopt / segRedrawn make the copy and watch only the real options (segOpts);
  the MutationObserver ignores the copy. segPlace's hold capture and live segAt measure the copy's
  layout (segInkM) while the page is still.
- styles.css: `.agenda-views` buttons lose the colour transition for the chosen option and while
  moving/sliding (hover fade kept for the others); during seg-slide the buttons sit under the
  indicator (z-index -1) in plain colours; the copy (.seg-ink > .seg-ink-mv > .seg-ink-in) is shown
  only with seg-slide; #starCount rule also matches the copy's data-ink-id.
- 00-data.js paintStarCount: segInkSync on the Schedule switch (the copy shows the same count).
- tests/pill.js: one still screenshot at rest appended to the screencast frames (see below).

How the copy works (and where it differs from the plan):
- One aria-hidden, inert copy per toolbar group, made at adopt time and kept in the group
  (display:none except while seg-slide). Inserting/removing an element in the toolbar made Chromium
  restyle ~1,570 elements (40ms at 4x, trace p390-4x scope-list), so it is never inserted at a press.
  Its markup is rebuilt only when the options' own markup changes (key ignores on/seg-was and class
  whitespace; a first version rebuilt on every day switch because classList rewrote className).
- Exact layout: the copy's inner box is the group's padding box by inset:0 and the group's computed
  padding/flex settings; options are clones with ids -> data-ink-id and states stripped, so every
  rule that lays out an option lays out its copy. (Explicit widths from getComputedStyle were a 64th
  of a pixel off: 6-figure serialisation, and toolbar zoom .9 at xl on phones.)
- Plan said "reuse sl.c's clip keyframes on the copy": measured, a clip-path animation is drawn one
  frame behind a transform animation, so a clip-only copy lagged the pill by one frame (5-16px at the
  leading edge; red-copy screencast lat/sync.js: 8-20 mismatched frames per press). Final: the copy
  moves with a transform equal to the pill's (.seg-ink-mv), the labels move back by the same
  (.seg-ink-in), and the clip only sizes it, like the pill's own. 0 mismatched frames in 10 cases
  (1x/4x, single presses, reversals at 200/280ms). The outer box has overflow:clip so the moved box
  never widens the page.
- Press scale/filter transitions running on the pressed option are mirrored on its clone (same
  keyframes, timing, start): computed scale equal every frame (dbg3).
- Day tabs: NOT converted (plan said convert). The copy there is ~60 elements under the strip's
  container queries; showing it cost the pressed frame 15-20ms at desktop 4x (interleaved A/B, 12
  presses a row: pressRaf 36/37 -> 56/50, pMove 98/89 -> 140/119, Event Timing paint 72 -> 96/84)
  whichever way it was hidden (display:none or kept laid out at opacity 0, which instead doubled the
  restyle of every class change on the strip). Under the owner's order (press response first) the day
  tabs keep their CSS colour transitions. hz-zoom, hn-src and the dialogs' .seg too.

Verify:
- Trace, desktop 4x layout-week cal->list, slide wait pressRaf->go (426ms), same session a11b186 vs new:
  main-thread lifecycles 25 -> 8, Paint 63.5 -> 25.9ms, PaintArtifactCompositor::Update 64.9 -> 27.7ms
  (Paint+PAC 128 -> 54; plan target < 20 not met: the 8 frames left are the slide's start and the
  frames Chromium runs as the press's scale/filter and the slide's animations end, 299-415ms; the
  middle ~265ms has no main-thread frame at all). compositeFailed: base 2 (color), new none.
- Alignment (s2/inkcheck.js, final code): d1280 + p390, 8 display settings (light, dark, dark+high
  contrast, text sm/lg/xl, Archivo, Vivid), 4 views (list, calendar, people, folded bar): 132 groups,
  every element and text-run rect of the copy = original (max delta 0); 128 frozen slides compared
  with the rest state at both ends: 0 differing pixels inside the options. Reference frames are taken
  after one slide: the chosen label's own text is drawn a pixel lower before the indicator has first
  slid than after (base page too, 445 px at text lg; layerisation). No change of the page's scroll
  width mid-slide. Forced colours: no copy (pill test FC scenarios pass). Reduced motion: no slide, no
  copy; placecheck.js 102/102 same as base (place kept, vt 0).
- Measurements: s2/base3 (a11b186 page) vs s2/new3, same session, --cast 1 --cpupre 1, 5 reps + 1
  warm-up, 8 configs x participants, layout-week, level, scope-list, day-h, week-cal (s2/cmp3.txt).
  Flags over 96 rows: MOT 8 save / 7 worse, pMove 7 / 12, paint 2 / 5; day-h and week-cal run unchanged
  code and show the same spread (pMove +-8..12 median). Toolbar rows, median of per-row deltas:
  pressRaf +2.6ms at 4x, 0 at 1x; Event Timing paint +0.1 (4x), 0 (1x); pMove +3.7 (4x), +2.8 (1x).
  Single rows up to one frame later (level talks->sess d1280-4x pMove +28/+14, paint +8/+16).
  Pill continuity, toolbar 4x: gap median 23 -> 26, p90 35 -> 36, max 61 -> 57; mid-slide freezes
  2 -> 4 of 160 (all 43-57ms gaps on participants/level/scope); unchanged day tabs 0 -> 2 (noise).
- Tests: func 76/0, chips 63/0, errors 0, daytab-slide 19/19, crash-scope 5x8 ok (3 full runs on the
  last three code versions). pill: tests3 and tests4 0 failing of 372; final code tests5 1 failing
  (scope-pixslow-calH-day-20 F>P>A 280ms: BACK x2 / VANISH, toolbar moving), rerun below.
  That scenario alone x3: base 3/3 pass, new 2/3 (frames show the pill and labels correct; the
  decoder reads '-' / a wrong place while the bar moves). Base also failed it in pillB1.
- pill.js change: a still frame at rest. Without it A>P in scope-pix-calV-day-20 failed on the new page
  every run (MISALIGN, rest null): the screencast sends frames only on change, the base page's label
  transitions kept frames coming after the bar stopped moving, the new page has none, so the last
  readable frame was mid-slide. Final frames identical (checked). Base passes with the change too.
- Pill test rerun on the final code (tests6.log): PASS, 372 presses, 0 failing.
Commit: cdc3182 on perf/precompute-r39 (not pushed).

## Step 2 independent verify (HEAD cdc3182), verifier
- Rebuilt; index.html = aip-2026-program.html; tree clean; HEAD cdc3182. Base = `git archive a11b186` in r39/s2v/base (same index.html as r39/s2base).
- Trace, desktop 4x, slide wait pressRaf->go (slidepaint.js), 2 interleaved runs each:
  - layout-week cal->list: Paint+PAC base 176 / 129 -> new 73 / 60 ms; PAC::Update count 24-25 -> 7-8.
  - level talks->sess: base 254 / 219 -> new 62 / 73 ms.
  - compositeFailed: base 2 (color) -> new 0. No main-thread paint from ~51 to ~339ms after pressRaf; the rest is at the start and the last ~90ms.
  - Plan Verify "Paint + PAC under 20ms": NOT met (60-73ms).
- Measure rows (toolbar: participants, layout-week, level, scope-list; --cast 1 --cpupre 1, 5 reps + 1 warm; d1280 4x 0/50, p390 4x 0, d1280 1x 0, p390 1x 0; plus a repeat of d1280 4x 0). cmp: r39/s2v/cmp.py m-base m-new, m2-base m2-new.
  - Over 40 rows: pressRaf median delta +0.4ms, Event Timing paint +0.0, pMove +2.4, MOT +0.1 (noise flags worse: 1/0/4/2, saved 0/0/0/1).
  - Desktop 4x only: pMove +11 (run 1) and +2.7 (run 2) median; pressRaf +2.8 and +4.1. Phone and 1x: no change.
  - Pill freezes over 2 frames: participants at desktop 4x: new 6/30, base 0/30 (gaps 44-58ms at 41-52% of travel). The implementer's run had 2/20 for both. Other switches: no change.
- Reduced motion: placecheck 102/102 same as base; checks.js: no seg-slide, no copy shown, no errors.
- Forced colours: no .seg-ink elements, copy never shown, no errors.
- a11y: aria snapshot unchanged at rest and mid-slide; the copy is aria-hidden and inert with no ids/aria-pressed/data-*; tab order skips it.
- Star toggle at 4x: Event Timing click duration same within noise; the copy's count follows.
- Mid-slide screenshots (animations paused at 25/50/75%, light, dark, phone): ink inside the pill, plain outside, cleanly split.
- Tests (r39/s2v/tests.log): build, func 76/0, chips 63/0, errors 0, daytab-slide 19/19, crash-scope 5x8 pass; pill FAIL 1/372 (scope-pixslow-calH-day-20 F>P>A 280ms, VANISH/BACK while the bar moves). The frames show the pill present. That scenario alone, 3 interleaved runs: new 3/3 pass, base 2/3 (base failed the same press with VANISH). So the flake is pre-existing.
- Minor visual change: during a slide, a hovered target option keeps its grey hover fill under the pill (the new seg-slide :hover rule outranks seg-moving's transparent rule). Base hid it at slide start.
- Verdict: not passed on the plan's literal Verify (<20ms) and the suite run's exit code. Substance is good: about -60 to -75% of slide paint, alignment holds, no a11y or forced-colours regressions. The participants freeze count is worth a second look.

## Step 2 fix round (after the verifier's fail on cdc3182)
Scratch: r39/s2f/ (scripts tr.sh, frames.js, inv.js, anim.js, pressprobe*.js, pcsum.py, absum.py,
modeprobe.js, pp.js; runs pc-*, pc2-*, pc3-*, pv-*, ab-*, m-*, m2-*, m3-*, tr*-*, ink*, chain*.out).

Reproduced each important finding:
1. Paint+PAC over 20ms in the slide wait: reproduced (same session, d1280 4x, pressRaf->go):
   base 108/131 (layout-week cal->list), 141/176 (level); cdc3182 41/42, 71/76.
   Cause, from invalidation-tracking traces (measure-inv.js) and variants injected with CSS/JS:
   - a running clip-path animation (the indicator's own, and the copy's) makes every main-thread
     frame drawn during it paint and update the compositor again (removing both clip animations:
     only the press frame painted; removing one: still every frame);
   - main frames mid-slide came from the press's own scale/filter transitions ending (~320ms after
     the press: "BUTTON Style changed" layout, then a fake mousemove and frames every vsync until
     the slide ended), plus the animations' start frame.
2. Pill test failure (scope-pixslow-calH-day-20 F>P>A 280ms, VANISH/BACK while the bar moves):
   reproduced once in a full run on an intermediate build. Frames show the pill present and
   sliding (r39/s2f/pillfail.png). That scenario alone, 3 runs each: new 3/3 pass, base 3/3 pass.
   Pre-existing decoder flake; final full runs pass (below).
3. Participants freezes at desktop 4x: reproduced and found real once the copy is the moving
   thing. Interleaved runs, 40 presses each: base 1-3, cdc3182 5, intermediate build with the
   copy drawing the indicator 9 (gap median 41-46 vs 28-35); same build with the copy switched
   off (segInkOn=false injected) 2. The copy's moving layers under the Participants redraw (a big
   commit with no snapshot) leave the indicator behind; MOT was unchanged with or without it.
4. Hover fill under the sliding pill (minor): fixed (transparent, as on the base page).

Fixes (one follow-up commit):
- Along one row (every toolbar switch on desktop and phone), the copy also draws the indicator,
  by moves alone: its own box gives the left edge (moved to the indicator's left), a box inside
  it moved to the indicator's right gives the right edge and is filled, each cut still to its
  rounded corners; the indicator (::before) is hidden meanwhile (seg-fill). No clip animation runs.
  Groups whose indicator changes row/height/corners keep the clip path (fallback).
- The press's grow-back transitions are stretched to last past the slide and finished with it
  (segInkDone), so they no longer end mid-slide (each end cost a frame, and with a clip, every
  frame after it).
- The copy stays laid out but unseen (visibility) between slides: press handler 27-30 -> 23-24ms,
  Event Timing click 48 -> 40ms at desktop 4x (pressprobe, base 22/40).
- The copy is used only when the page is still during the slide (viewTx.freeze !== false):
  slide-first switches, holds, presses with no view change. A switch that redraws at once with
  no snapshot (Participants, layout at level 0) keeps the colour changes (base behaviour); the
  base colour transitions are restored, the copy mode switches them off (seg-inked) and finishes
  them at the slide's end so the chosen label does not fade in after the pill stops.

Measured (final code unless said):
- Trace, desktop 4x, slide wait pressRaf->go, Paint+PAC (target < 20ms):
  layout-week cal->list 12.0 / 6.6 / 10.7 ms (base same sessions 95 / 108 / 110);
  level talks->sess 19.0 / 19.5 / 17.0 (base 148 / 211 / 181). Includes the press frame
  (4-9ms); the only other main-thread frame is the slide's end. compositeFailed 0 (base 2, colour).
- Toolbar rows, m3 (fix3 then base per config, 5 reps, --cast 1 --cpupre 1; cmp-fix3.txt):
  pressRaf median delta +3.0, Event Timing paint +0.1, pMove +4.9, MOT +15.8 (one-sided order);
  1x rows all within noise. ABBA interleaved at desktop 4x (ab-*, 24 presses a row, pooled):
    participants (colour mode): pressRaf 19->20 / 19->20, paint 48->48 / 40->40, pMove 67->67 /
      57->58, MOT 209->217 / 236->256, freezes 2->0 / 0->0;
    layout-week list->cal: pressRaf 21->25, paint 48->56, pMove 80->85, MOT 1118->1172;
    layout-week cal->list: 16->22, 48->56, 76->81, MOT 1510->1491;
    level sess->talks: 17->22, 48->48, 67->82, MOT 975->1005;
    level talks->sess: 19->26, 56->64, 86->98, MOT 824->841.
  So: press response +4..+7ms at 4x on the copy path (well inside a frame or two), first pill
  motion +5..+15ms, press->view motion unchanged within noise (go is a fixed timer there).
- Pill continuity: participants desktop 4x, 40 presses: fix3 2 freezes, base 1 (pc3); toolbar rows
  m3: freezes 0 except base 1. Gap medians equal within 3ms.
- Alignment (inkcheck, d1280+p390, 8 settings, 4 views): 132 groups geo max delta 0; labels
  pixel-identical. 11 of 128 frozen-end comparisons differ, all on the List/Calendar switch, all at
  the filled indicator's edges (one device pixel of antialiasing, max 52-67/255; text untouched):
  the copy's fill edge vs the at-rest indicator. Accepted (stop rule is about the text).
- placecheck 100/102, 101/102, 102/102 over three runs: the one differing case (d1280 1x
  participants #0, y 172 vs 166) samples a smooth scroll one frame apart; both pages settle at
  y 164 (pp.js). Reduced motion: no slide, no copy (modeprobe, checks.js); forced colours: no copy.
- Tests on the final code (r39/s2f/tests4.log): PASS build, func 76/0, chips 63/0, errors 0,
  daytab-slide 19/19, crash-scope 5x8 no errors, pill 372 presses 0 failing (24 scenarios, 9 KNOWN).
  Same set on the build before the last comment-only edit (tests3.log): all PASS.
- Committed 81f4c8e on perf/precompute-r39 (not pushed); step 2 kept (Verify now met: Paint+PAC
  7-20ms incl. the press frame, compositeFailed 0; Stop rule not tripped: text pixel-exact, pill
  test passes). For step 5: the copy is off for slides under a no-snapshot redraw because its
  layers stalled the pill there; re-measure continuity when the lead puts old-side work under a
  copy slide.

## Step 2 re-verify after fix round (HEAD 81f4c8e), independent verifier
Scratch: r39/s2fv/ (chain.sh, chain.out, tests.log, tr-*, ab-*, m-base, m-new, checks.out, place.out). Base = r39/s2v/base (a11b186).
- Rebuilt: index.html = aip-2026-program.html; tree clean.
- Trace, desktop 4x, slide wait pressRaf->go, 2 interleaved runs each. Paint+PAC::Update:
  - layout-week cal->list: new 15.9 / 9.6ms; base 105.7 / 98.3.
  - level talks->sess: new 12.5 / 18.2ms; base 186.7 / 212.1.
  - PAC::Update count 1-2 against 25; compositeFailed new 0, base 2 (color).
  - Verify met (<20ms).
- Tests (`--only func,chips,crash-scope,errors,daytab-slide,pill`): all PASS, pill 372/0 failing, 24 scenarios, 9 KNOWN, EXIT 0.
- ABBA desktop 4x, 0 saved, 12 samples a row (base vs new):
  - pressRaf: participants 28->24 / 24->24; slide-first rows +2 to +15 (cal->list 17->32, scope 22->31 / 19->27).
  - pMove: -2 to +13.
  - MOT within noise (-94 to +55).
  - Freezes: participants prog->people 0->2/12 (gap max 52); all others 0.
- One-sided rows (p390 4x, d1280 1x, d1280 4x 50), over 24 rows: median delta pressRaf +0.6, paint 0, pMove +5.9, MOT +10.2.
  - Flagged worse: d1280 1x level sess->talks pMove 250->297, MOT 194->230; scope agenda->prog MOT 113->129; 4x50 participants prog->people MOT 244->289; talks->sess pressRaf 21->39.
  - Flagged better: p390 participants and cal->list MOT; 4x50 cal->list pMove.
  - The 1x ABBA re-check (ab1.sh) was NOT run: wrap-up.
- checks: reduced motion has no slide and no copy shown, 0 errors; forced colours has 0 .seg-ink, 0 errors; a11y and tab order unchanged; star copy follows.
- placecheck 102/102 same.
- inkcheck and midslide were stopped by the wrap-up. inkcheck prints only at the end, so it gave no result.
- Verdict: pass.

## Step 2: independent re-verify (cut short by the wrap-up)

Pass, on 81f4c8e. Trace, desktop 4x: during the slide wait, Paint plus PaintArtifactCompositor::Update came to 9.6-18.2ms, against 98-212ms on the base, with compositeFailed 0. That meets the Verify criteria. Tests passed: func, chips, errors, daytab-slide, crash-scope and pill (372 presses, 0 failing). placecheck was 102/102. Reduced motion, forced colours and the accessibility snapshot were unchanged.

Minor findings:
- On slide-first switches at desktop 4x, the pressed frame comes 0-15ms later. That is within one frame, and the time to view motion is unchanged.
- One one-sided run showed desktop 1x Sessions -> Talks slower: pMove 250 -> 297ms, MOT 194 -> 230ms. Re-check it with the ABBA script (`r39/s2fv/ab1.sh`, scratch) before step 5.
- Participants pill freezes at desktop 4x went from 0/12 to 2/12, with a 52ms gap. That path uses the CSS colour change, as the base does, so it is probably noise.

Skipped because of the wrap-up:
- inkcheck. The implementer's result stands: 132 groups exact, label text pixel-identical.
- Mid-slide screenshots.
- The ABBA re-check of the 1x rows above.

## Paused here

Run stopped by the owner after step 2. Steps 3-7 continued on branch `perf/press-to-motion-step3-plus`.

## Step 3: capture-frame style recalc diagnosis (scratch, no commit)

Traced `layout-week cal->list` and `level sess->talks` at desktop 4x (50 saved) with
`disabled-by-default-devtools.timeline.invalidationTracking` and isolated triggers via
controlled Playwright probes on Chromium.

Ranked findings:
1. **Bare `::selection{background:var(--mark-bg);color:var(--ink)}` (`src/styles.css:1361`) — #1 cause.**
   Because bare `::selection` matches `<html>`, Chromium's CSS Highlight Inheritance propagates a
   full-DOM style recalc (~1,329-1,622 elements, ~200-420ms at 4x) whenever
   `document.startViewTransition()` toggles `:active-view-transition` on `<html>`. Moving the
   rule to `body::selection` drops a bare `startViewTransition` recalc from 1,329 elements
   (422ms) to 6 elements (8.7ms) while keeping identical selection colours.
2. **Descendant `html:has(dialog[open])` and `html:has(#buildDialog[open])` (`src/styles.css` lines 671, 1519, 2293) — #2 cause.**
   On the 21,821-node All-week list, removing these rules cut the three initial `els=115`
   capture recalcs from 44/62/47ms (153.5ms) to 17/15/19ms (51.4ms, -102ms), and stopped DOM
   insertions inside `#agenda` (e.g. `hzFitText`) from marking `<html>` as `Affected by :has()`.
   All four `<dialog>` elements are direct children of `<body>`, so direct-child `> body > ...`
   selectors avoid scanning descendants.
3. **Not the cause during captures:** `--toolbar-h` had 0 invalidations in `svt->cb` and
   `after1->ready`; `root.dataset.viewTx` was 2.2ms (54 els); `mxRules` adopted sheet
   `replaceSync` was 3.8-5.5ms (0 els); 14x `mxName` was 7.4ms (14 els). The remaining recalc
   in `svt->cb` and `after1->ready` is Chromium's own `::view-transition-*` pseudo-element tree.

## Step 4: fix capture-frame style invalidations (commit 73e19f4)

- Scoped `::selection` to `body::selection` (`src/styles.css:1361`).
- Tightened the three `html:has(...)` dialog rules to direct-child selectors (`> body > ...`).
- Measured at desktop 4x, 50 saved (same session, base `07bd439` vs new):
  - `layout-week list->cal`: `oSnap` 347 -> 206ms (-41%), `nSnap` 133 -> 117ms, `motion` 2688 -> 2541ms.
  - `layout-week cal->list`: `oSnap` 854 -> 565ms (-34%), `nSnap` 530 -> 484ms, `motion` 4258 -> 3853ms (`svt->cb` style self-time 623 -> 397ms).
  - `level sess->talks`: `oSnap` 368 -> 208ms (-43%), `nSnap` 179 -> 167ms, `motion` 2444 -> 2139ms.
  - `level talks->sess`: `oSnap` 613 -> 284ms (-54%), `nSnap` 93 -> 93ms, `motion` 1802 -> 1717ms.
  - `fold`/`unfold`: 212 / 197ms (unchanged).
- Tests: `build`, `func` (76/0), `chips` (63/0), `errors` (0), `crash-scope` (5x8, 0 errors) all PASS.

## Step 5: scheduled lead instead of fixed slide-first wait (commit 42b826f)

- Replaced the fixed `200 * motionK() + 20` ms wait in `txPending` with
  `max(0, pillT0 + tP - now - lead)`, where `tP = segEaseAt(0.95) * dur` and `lead` is `0.85x`
  the per-direction EMA of `go->cb` stored on `txPairRec.lead` (reset when `txPairNote` changes
  a pair's level). Extended `txSlideFirst` to day tabs crossing All week (`o.pair === 'day'`).
- Measured at desktop 4x, 0 saved (`d1280 4x 0`):
  - Toolbar switches: `go` dropped from ~450-500ms to 49-227ms (-230 to -400ms), `cb` landed at
    293-454ms, and 50/50 toolbar samples reached >= 0.902 pill progress at `cb` (`minP` 0.902-0.976).
  - Day tabs crossing All week: `pill` dropped from ~540-676ms to 33-55ms (`week-cal` 55/49ms,
    `week-list` 33/45ms).
- Measured at desktop 1x, 0 saved (`d1280 1x 0`):
  - All rows under `TX_SLIDE_FIRST` unchanged (`go` 13-15ms); `layout-week list->cal` (the one 1x
    row over threshold) dropped `go` from ~420ms to 230ms with `cb` at 277ms (~96% pill progress).
- Tests: `build`, `func` (76/0), `chips` (63/0), `errors` (0), `crash-scope` (5x8, 0 errors),
  `daytab-slide` (19/19 clean, 0 backwards) all PASS.

## Step 6: highlight on pointerdown (commit 999673f)

- Added capture `pointerdown` listener in `src/js/94-segments.js` (mouse and pen, primary left
  button, no modifiers, reduced motion off, no open dialog) on `.agenda-views > button` and
  `#daytabs > .daytab` to slide the pill immediately without changing `aria-pressed`, `state`,
  or the view. Reverts on drag-off `pointerup`, `pointercancel`, `lostpointercapture`, Escape,
  or 800ms timeout.
- In `txPending`, consumes `g._segSpec`, measures the scheduled lead from `spec.t0` (so hold
  time counts toward the lead), and guards against a double-click dropping/skipping the pending
  switch in `settleTransition`.
- Added `tests/press.js` (19/19 pass) and registered it in `tests/run.js`.
- Measured with `--hold 100` at desktop 1x and 4x (0 saved):
  - **1x (`--hold 100`):** `pill = 2-6ms` after `pointerdown` (target <= 35ms), `cb = 266-288ms`
    (>=95% pill progress before freeze). View `motion` is ~110-160ms later than Step 5 at the
    same hold because 1x freezing switches now wait for the pill to reach 95% instead of holding
    the pill until `ready`. (**Owner decision point**, since Step 7 was dropped.)
  - **4x (`--hold 100`):** `pill = 11-29ms` after `pointerdown` (target <= 60ms), `go = 164-211ms`
    (hold absorbed into slide), cutting 4x `motion` by ~125-226ms vs Step 5 at the same hold.
- Tests: `build`, `func` (76/0), `press` (19/0), `chips` (63/0), `errors` (0), `crash-scope`
  (5x8, 0 errors) all PASS.

## Step 7: spike, element-scoped view transition on `#main` (dropped — stop rule tripped)

- Tested `#main.startViewTransition` behind `?txscope=1` (moving `data-view-tx*` to `#main`,
  `:is(html,#main)` CSS equivalents, no lead / no `segWait`) with frame-by-frame screencast
  pill continuity (`--hold 100`, desktop 1x and 4x).
- **Stop rule tripped on capture time, MOT, and 1x pill continuity:**
  - At 1x (`--hold 100`): `motion` was 7-274ms **slower** than Step 6 on every row (`layout-week`
    848/857 vs 574/809, `layout-day` 605/670 vs 471/421, `orient` 539/479 vs 414/472, `week-cal`
    572/588 vs 439/498); `nSnap` was 2-3x worse; and pill gaps were 117-217ms (`minFrz%` 68-90%,
    failing <= 2 frames).
  - At 4x (`--hold 100`): `oSnap` and `nSnap` were 2-5x worse (`layout-week cal->list` `oSnap`
    583 vs 273, `nSnap` 469 vs 250, `motion` 3540 vs 2466; `layout-day list->cal` `nSnap` 403
    vs 71, `motion` 2756 vs 1030).
- Reverted all Step 7 spike changes cleanly; keeping Steps 1-6 document-transition path.

## Step 8: detached calendar view cache + hit/cold txGuess split (commit 7242566)

- Added a 4-entry detached LRU calendar cache (`calCache`) in `src/js/54-vertical.js`, stashing
  outgoing fitted calendars in `renderCalendar` and `renderAgenda` (with a `view-transition-name`
  guard before stashing and a width-match check on put-back), keyed by scope, day, orient,
  talks/agendaParents, `HZ.zoom`/`HZ.collapsed`, `viewGen`, viewport width/rem, font/text,
  congress now-minute bucket, and active search/filters.
- Added `viewGen` in `src/js/00-data.js`, bumped on `persistStars`, `filterGo`, `setDisplay`,
  `platesRefit`, `dxFold`, and Expand all; added `txCostHit` beside `txCost` in `txNote`/`txGuess`.
- Added `tests/viewcache.js` (200-step deterministic random walk + DOM fingerprint comparison
  against fresh render on every cache hit).
- Measured at desktop 4x (`--hold 100`, 0 saved, vs Step 6):
  - `level sess->talks`: `rend+lay` 576 -> 308ms (-47%), `motion` 1467 -> 1200ms (-267ms, 1.00x).
  - `level talks->sess`: `rend+lay` 248 -> 189ms (-24%), `motion` 1122 -> 996ms (-126ms).
  - `week-cal day->week`: `rend+lay` 399 -> 210ms (-47%), `motion` 924 -> 683ms (-241ms, 1.27x).
  - `week-cal week->day`: `rend+lay` 248 -> 187ms (-25%), `motion` 1016 -> 912ms (-104ms).
  - Guard kinds unchanged.
- Tests: `build`, `func` (76/0), `press` (19/0), `viewcache` (6/0), `chips` (63/0), `errors` (0),
  `crash-scope` (5x8, 0 errors) all PASS.

## Step 9: old-side scan from idle block index (commit 7924fa6)

- Added idle-time list block index (`mxBlockIdx`, invalidated by `listIdxGen`) in
  `src/js/34-morph.js`, built in `requestIdleCallback` after `listLazyDone`, `renderAgenda`, and
  `renderBuilder`. Maps each `.block`/`.ag-row` to its `MX_ITEM` elements (keys pre-escaped via
  `mxSafe`) and records list `LAY_MARKS` in document order.
- In `mxScan`'s full-list path, checks block rects (~51 blocks) and only visits items/marks near
  the viewport instead of running `querySelectorAll` across 21,821 nodes.
- Under `?txdebug=1`, runs both scans and asserts identical key order: 0 mismatches across walk.
- Measured at 4x (0 saved):
  - Desktop 4x: `layout-week list->cal` `old` 147-178 -> 71ms (-76 to -107ms); `week-list` `old`
    40/97 -> 0/1ms (-40 / -96ms).
  - Phone 4x: `layout-week list->cal` `old` 176 (baseline trace c) -> 91ms (-85ms).

## Step 10: multi-list cache + skip re-filter on unchanged put-back (commit 6ddd073)

- Replaced single `main._stash` with an LRU of 2 day lists (`listDayCache`) plus the All-week
  list (`listAllCache`) in `src/js/14-list.js`, each carrying lazy-fill state, `expanded`,
  `viewGen`/filter/width/now stamp, `resultLine` snapshot, and `L.idx` (`mxBlockIdx`).
- On an unchanged put-back (`listUnchanged(L)`), skips `syncListStars`, `applyFilters`, and
  `searchQuick`'s stale pass, and restores `L.idx` directly.
- Extended `tests/viewcache.js` (8/8 pass) to verify list fast put-back fingerprint parity.
- Measured at 4x (0 saved, vs Step 9):
  - Desktop 4x: `week-list week->day` `rend` 330 -> 158ms (-52%), `motion` 986 -> 848ms (-138ms);
    `layout-week cal->list` `nScan` 354 -> 211ms (-40%).
  - Phone 4x: `week-list week->day` `rend` 341 -> 142ms (-58%), `motion` 1074 -> 910ms (-164ms);
    `layout-week cal->list` `rend` 355 -> 253ms (-102ms), `nScan` 388 -> 206ms (-182ms).
- Tests: `build`, `func` (76/0), `press` (19/0), `viewcache` (8/0), `chips` (63/0), `errors` (0),
  `crash-scope` (5x8, 0 errors) all PASS.

## Step 11: detached cache of the people list (commit 2eba66c)

- Added a live-in-DOM fast path (`ppLive`) plus a 2-entry detached LRU cache (`ppCache`) for
  `#people` in `src/js/79-participants.js`, keyed by `pq`, `pcat`, `psort`, `innerWidth`,
  `remPx()`, `font`/`text`, and `viewGen`.
- When returning to Participants with an unchanged key, `#people` stays in the DOM untouched
  (fast path), or restores a stashed detached fragment when switching between cached filter/sort
  views; `resultLine` and `rl-quiet` are restored from the cached snapshot.
- Measured at desktop 4x (0 saved):
  - `prog->people` cold: `rend` 293.7ms, `motion` 803.0ms.
  - `prog->people` cached revisits: `rend` 45.8-53.8ms (-82%, -240ms), `motion` 313.7-334.2ms
    (-59%, -470ms), clearing the 30ms Stop rule by a wide margin.

## Step 12: offscreen first-visit calendar pre-build inside lead slack (dropped — stop rule tripped)

- Tested building a cold target calendar into a hidden `contain: strict` offscreen host
  (`#calPreHost`, at `#agenda`'s width, with `state` and `HZ.left` restored in `finally` and
  `hzInit` scroll listeners guarded) during `txPending`'s lead slack when `delay >= 50ms`, then
  stashing the fitted DOM into `calCache` so `renderCalendar()` hits the cache inside `cb`.
- Verified zero state leaks (`viewcache` 8/0 PASS, `errors` 0).
- Measured cold first-visit A/B at desktop 4x (3 fresh-page reps per mode, `hold=0ms` where lead
  slack is largest at ~110-150ms):
  - `level sess->talks`: `S11-OFF` `go=187.8ms`, `mot=1619.7ms` vs `S12-ON` `go=784.7ms`,
    `mot=1812.5ms` (+193ms slower).
  - `week-cal day->week`: `S11-OFF` `go=138.4ms`, `mot=1156.1ms` vs `S12-ON` `go=596.9ms`,
    `mot=1355.5ms` (+199ms slower).
- Why: re-attaching, restyling, and laying out a detached 900-1,770 node calendar in `#agenda`
  (`put-back`) costs ~210-308ms at 4x, which exceeds the ~110-150ms lead slack (and with Step 6
  `--hold 100` pointerdown speculation, lead slack is even smaller). Net change is
  `put-back - slack > 0`, making cold first visits slower rather than faster.
- Reverted cleanly per the Step 12 Stop rule (`saving < 40ms`).

## r45: the view starts at the release; the highlight pauses, never jumps (branch vt/instant-r45)

Owner request: "there's a delay in animation between tab highlight moving and the rest of the
page morph? can we make both immediately responsive?" Priorities as recorded: (1) earliest
visible response, (2) earliest view motion, (3) no mid-slide freeze-and-jump.

What changed (`src/js/38-tx.js`, `94-segments.js`, `32-transitions.js`, `styles.css`):
- The scheduled lead is gone (`txLead`, `TX_PILL_P`, `txFastSnap`, the pair records' `lead`
  EMA, `txPending`'s `slideLead`, the `slideWait` txprof field). A press whose change takes
  snapshots starts its view transition in the task after the pressed frame, at every speed.
  Its slide always starts at the press (`tx.slide` is always set; `segWait`'s hold is left for
  changes the switch did not start: Back/Forward, page-made changes). `txSlideFirst` remains
  only for the no-snapshot two-frame lead.
- The slide is part of the morph by time, not by a named element: `segFreeze`, called in the
  transition's update callback (the old picture taken), pauses every running animation of
  each sliding group (`segSliding`: the indicator or the labels' copy, the copy's labels, the
  labels' colour transitions, the press's own transitions), held `16 + txCapMs` (svt->cb EMA,
  capped 80ms) ahead of the clock; `segThaw` (ready, or the skip) resumes them in the next
  frame by that frame's own timeline time. Measured reasons for each detail: a bare `pause()`
  resolves at the next frame (the new-picture frame: held as far on as the snapshots took);
  the timeline time at ready is still that of the last frame before the snapshots (~190ms
  stale at 4x), so a start time set then jumps; the compositor keeps drawing the slide for
  14-64ms after the callback starts, so holding at "now" stepped back by up to 11px (flagged
  BACK); a compositor animation the page has not yet heard start has a null start time (held
  at 0, it went back to the start). With the margin the pill pauses, then goes on slightly
  further on, never back.
- The named-pill design (a `view-transition-name` on the indicator) was not used: the old
  capture records the indicator where the page's own animation time has it, which lags what
  the compositor last drew in the same way, so it steps back too, and the screen stands still
  during the snapshots either way. Holding the existing animations needs no new element, no
  ink-copy change, and keeps forced colours, reduced motion (`segFreeze` is off) and the
  `mxUnshow` hand-back untouched.
- A no-snapshot switch (Participants) draws its slide along one row by the labels' copy's two
  moving edges with its labels hidden (`segInkBox`, `seg-fill` without `seg-inked`), the
  options' own labels changing colour above it, instead of the indicator's running clip.

Lost press, the CI flake (`pill.js scope-pixslow-calH-day-20`, "F>A>F 200ms ... LATE ...
program not chosen after 5s", about 1 in 3 on CI, 1 in 5-15 under local all-core stress). A
probe logging each pointerdown/click with `viewTx` and `txHitPress` caught it (run p-14):
the third tap's pointerdown at (57,29) landed on the transition root while the screen still
showed the old picture (screen frames stop at +321ms, the tap is at +480ms, the next frame at
+541ms shows the toolbar at y=212), `txHitPress` was false (the press is not taken for a
double-click: `tx.press` "My agenda" was at [93,215,174,255] in the new layout), the change
settled, and the tap's click was hit-tested by the browser on the new view's layout, where
y=29 is the page title (`click tgt H1`). The program view had been scrolled with the bar
stuck; My agenda opened at its top. Fix: `txStart` records the switches' rects before
`startViewTransition` (`tx.seen`, `txSeenRects`); a press on the root whose own `timeStamp`
is before the first frame after ready (`tx.shown`; the browser holds such a press until then,
so arrival time cannot tell) goes to the option the screen showed there (`txSeenAt`): the
redirect click handler now also takes a click the browser gave to another element, and
`txHitPress` uses the same rects. Regression check in `tests/press.js` (a 400ms-held update
callback, the tap sent inside it): base page 0/3, fixed 3/3. The 250ms speculative-pill
revert timer was not involved (the scenario is touch: no pointerdown slide).

"F>P>A 280ms BACK screen: 2 moves against the way" under stress: a different cause. Under
all-core stress the 280ms second tap arrived ~500-600ms later, after the first slide ended,
so it was a fresh P>A slide on the no-snapshot path (Agenda redrawn in place from
Participants, main thread busy ~540ms). Screen runs show the indicator's right edge 7-17px
short of where its left edge puts it (e.g. +701ms [143,199], expected right edge 210), then
catching up (+768ms 177 -> 190): the clip-path animation fell behind the transform. In a
clean page a composited clip keeps pace with a 500ms main-thread block (checked), so this is
the clip's per-frame raster starving under stress. Fixed by the transform-only drawing above.

Tests: `scope-pixslow-calH-day-20` under all-core stress 10/10 PASS (before: 1 lost press in
5, plus one BACK in ~16); `node tests/run.js --full` all passed (18 tests; press 22/0,
func 76/0, pill 372 presses 0 failing, 18 with KNOWN symptoms, all "stopped mid-way and went
on").

Measured (interleaved base 709f670 / new per config, same session, `measure.js --reps 5
--warm 1 --cast 1 --saved 0`, desktop `--hold 100` (mouse down 100ms, the pill starts at
pointerdown), phone taps; `go`, `motion` (anim0) and `pill` are ms from pointerdown;
`release->go` is withTransition to the change's start; pill gap is the longest stand-still of
the pill on screen between its first move and 95% of its travel, frz% its progress there):

| config | switch | dir | pill b/n | go b/n | release->go b/n | motion b/n | pill gap b/n | pill frz% b/n |
|---|---|---|---|---|---|---|---|---|
| d1280-1x-0-h100 | layout-day | list→cal | 3/3 | 123/118 | 14/8 | 255/260 | 67/72 | 100/100 |
| d1280-1x-0-h100 | layout-day | cal→list | 3/3 | 120/120 | 10/10 | 232/240 | 48/45 | 100/100 |
| d1280-1x-0-h100 | scope-cal | prog→agenda | 2/2 | 115/117 | 7/6 | 203/226 | 39/44 | 100/100 |
| d1280-1x-0-h100 | scope-cal | agenda→prog | 2/2 | 112/117 | 5/11 | 207/213 | 54/49 | 70/70 |
| d1280-1x-0-h100 | participants | prog→people | 2/2 | 116/118 | 8/10 | 154/165 | 44/46 | 60/100 |
| d1280-1x-0-h100 | participants | people→prog | 2/2 | 120/119 | 12/11 | 177/178 | 40/41 | 100/100 |
| d1280-1x-0-h100 | orient | h→v | 3/3 | 116/127 | 7/16 | 243/240 | 46/46 | 100/100 |
| d1280-1x-0-h100 | orient | v→h | 2/2 | 111/116 | 3/9 | 226/235 | 50/56 | 100/100 |
| d1280-1x-0-h100 | level | sess→talks | 3/2 | 118/116 | 9/8 | 273/273 | 76/90 | 80/70 |
| d1280-1x-0-h100 | level | talks→sess | 4/4 | 124/126 | 14/15 | 268/254 | 61/57 | 80/100 |
| d1280-1x-0-h100 | week-cal | day→week | 4/4 | 235/118 | 124/8 | 348/256 | 56/62 | 80/70 |
| d1280-1x-0-h100 | week-cal | week→day | 4/4 | 120/120 | 9/9 | 320/303 | 104/107 | 70/70 |
| d1280-1x-0-h100 | week-list | day→week | 4/3 | 128/117 | 16/9 | 276/241 | 55/57 | 70/70 |
| d1280-1x-0-h100 | week-list | week→day | 4/4 | 125/125 | 13/14 | 262/239 | 56/55 | 100/70 |
| d1280-4x-0-h100 | layout-day | list→cal | 18/15 | 202/161 | 54/15 | 798/620 | 68/210 | 90/90 |
| d1280-4x-0-h100 | layout-day | cal→list | 21/14 | 218/158 | 74/20 | 771/580 | 55/299 | 100/90 |
| d1280-4x-0-h100 | scope-cal | prog→agenda | 14/12 | 206/161 | 69/21 | 488/396 | 145/133 | 90/80 |
| d1280-4x-0-h100 | scope-cal | agenda→prog | 13/10 | 247/144 | 113/12 | 720/404 | 310/206 | 90/80 |
| d1280-4x-0-h100 | participants | prog→people | 13/19 | 160/170 | 22/23 | 347/398 | 45/45 | 100/100 |
| d1280-4x-0-h100 | participants | people→prog | 10/12 | 147/156 | 17/17 | 360/427 | 31/41 | 100/100 |
| d1280-4x-0-h100 | orient | h→v | 16/21 | 220/170 | 77/18 | 500/425 | 47/147 | 100/90 |
| d1280-4x-0-h100 | orient | v→h | 17/12 | 217/160 | 71/21 | 576/532 | 52/236 | 100/90 |
| d1280-4x-0-h100 | level | sess→talks | 14/20 | 223/179 | 85/24 | 809/796 | 34/359 | 100/90 |
| d1280-4x-0-h100 | level | talks→sess | 28/20 | 179/185 | 20/32 | 572/670 | 63/34 | 100/100 |
| d1280-4x-0-h100 | week-cal | day→week | 20/25 | 223/189 | 75/28 | 590/633 | 200/211 | 80/80 |
| d1280-4x-0-h100 | week-cal | week→day | 22/31 | 191/181 | 43/17 | 614/736 | 280/405 | 80/80 |
| d1280-4x-0-h100 | week-list | day→week | 32/22 | 204/175 | 47/22 | 743/666 | 406/361 | 80/80 |
| d1280-4x-0-h100 | week-list | week→day | 26/31 | 195/200 | 43/34 | 623/683 | 270/251 | 80/80 |
| p390-1x-0 | layout-day | list→cal | 106/18 | 30/30 | 14/14 | 112/144 | 21/19 | 100/100 |
| p390-1x-0 | layout-day | cal→list | 112/19 | 31/31 | 14/13 | 112/129 | 20/43 | 100/90 |
| p390-1x-0 | scope-cal | prog→agenda | 84/20 | 31/30 | 13/12 | 95/95 | 20/32 | 100/100 |
| p390-1x-0 | scope-cal | agenda→prog | 105/18 | 31/31 | 14/14 | 113/113 | 22/21 | 100/100 |
| p390-1x-0 | participants | prog→people | 19/19 | 31/30 | 13/13 | 62/62 | 20/18 | 100/100 |
| p390-1x-0 | participants | people→prog | 18/18 | 31/31 | 15/15 | 79/79 | 18/18 | 100/100 |
| p390-1x-0 | orient | h→v | 82/19 | 30/31 | 13/14 | 94/95 | 20/20 | 100/100 |
| p390-1x-0 | orient | v→h | 82/18 | 31/30 | 14/14 | 96/112 | 19/33 | 100/100 |
| p390-1x-0 | level | sess→talks | 110/19 | 30/30 | 12/12 | 128/126 | 21/59 | 100/10 |
| p390-1x-0 | level | talks→sess | 93/20 | 31/31 | 12/13 | 111/112 | 21/24 | 100/100 |
| p390-1x-0 | week-cal | day→week | 100/22 | 32/31 | 14/13 | 124/112 | 19/62 | 100/0 |
| p390-1x-0 | week-cal | week→day | 100/21 | 31/31 | 12/13 | 126/129 | 34/48 | 100/10 |
| p390-1x-0 | week-list | day→week | 102/18 | 30/29 | 13/13 | 129/112 | 20/51 | 100/0 |
| p390-1x-0 | week-list | week→day | 67/20 | 30/30 | 12/13 | 96/111 | 20/57 | 100/0 |
| p390-4x-0 | layout-day | list→cal | 32/27 | 242/40 | 218/18 | 617/424 | 265/321 | 90/40 |
| p390-4x-0 | layout-day | cal→list | 49/30 | 220/44 | 189/20 | 667/421 | 309/326 | 90/40 |
| p390-4x-0 | scope-cal | prog→agenda | 72/39 | 240/61 | 210/29 | 486/275 | 32/166 | 100/40 |
| p390-4x-0 | scope-cal | agenda→prog | 31/28 | 272/41 | 248/19 | 676/359 | 357/285 | 90/10 |
| p390-4x-0 | participants | prog→people | 36/34 | 55/46 | 29/23 | 257/205 | 32/34 | 100/100 |
| p390-4x-0 | participants | people→prog | 32/31 | 55/50 | 31/27 | 287/292 | 31/32 | 100/100 |
| p390-4x-0 | orient | h→v | 209/36 | 69/52 | 27/23 | 338/240 | 25/127 | 100/40 |
| p390-4x-0 | orient | v→h | 232/32 | 54/46 | 24/21 | 455/291 | 23/176 | 100/30 |
| p390-4x-0 | level | sess→talks | 46/43 | 233/64 | 195/30 | 619/438 | 32/292 | 100/40 |
| p390-4x-0 | level | talks→sess | 39/37 | 202/62 | 168/31 | 649/338 | 146/205 | 90/50 |
| p390-4x-0 | week-cal | day→week | 54/58 | 262/83 | 230/48 | 591/367 | 276/248 | 80/30 |
| p390-4x-0 | week-cal | week→day | 294/55 | 67/83 | 28/50 | 422/459 | 35/289 | 100/50 |
| p390-4x-0 | week-list | day→week | 329/38 | 69/57 | 38/31 | 541/441 | 53/308 | 70/30 |
| p390-4x-0 | week-list | week→day | 78/53 | 260/86 | 224/59 | 572/386 | 263/243 | 80/40 |

Reading it:
- Press -> view start (`release->go`): desktop 4x 43-113 -> 12-34ms, phone 4x 168-248 ->
  18-59ms; desktop 1x All-week day tab 124 -> 8ms (the others already started at release by
  `txFastSnap`).
- Press -> view motion: phone 4x layout 617/667 -> 424/421, scope 486/676 -> 275/359, level
  619/649 -> 438/338, week-cal day->week 591 -> 367; desktop 4x layout 798/771 -> 620/580,
  scope 488/720 -> 396/404, orient 500/576 -> 425/532. 1x rows within noise. Rows within 4x
  noise or worse: desktop 4x week-cal week->day 614 -> 736 (its pair ran at level full in 4/5
  samples, lite in all base ones: more names), level talks->sess 572 -> 670 and week-list
  week->day 623 -> 683 (sample ranges overlap; cb lands at about the same time: at desktop 4x
  the old snapshot, not the start, sets when the view moves), participants (no snapshot)
  347 -> 398 (ranges overlap, 330-430 both).
- Press -> pill on a phone (`pill`): 1x 82-112 -> 18-22ms (the hold until ready, segWait, is
  gone for presses), 4x orient/week 209-329 -> 32-58ms.
- Continuity: the trade-off. The pill now stands still for the browser's snapshot time
  mid-slide (pill gap up to 120-400ms at 4x, frz% 0-90%), then goes on from where it
  stopped, slightly ahead, never back; base had the pill arrive before the freeze (frz% ~
  80-100) at the cost of the view's start. No JUMP or BACK in any pill test.

## r46: view changes in three tiers, Morph, Fade, Instant, with an automatic step down (branch disp/view-changes-r46)

Owner decision: view changes get three tiers in Display options. Morph (default) keeps the
view transitions and their morphs, whose cost is the screen standing still while the browser
takes its two pictures; Fade takes no picture (the new view drawn in place, fading in on the
compositor); Instant animates nothing of the view. While no tier is chosen, a device too slow
for the pictures steps down by itself.

What changed:
- `src/js/38-tx.js`: the tier is the policy over the guards. `vxTier()` (reduced motion:
  instant; else `display.vx`, else the page's own step down `vxAuto`, else morph). `txGuards`
  returns `none` for Fade and Instant (`enter` for Fade, but not for an in-place `mx` change
  without a pair (removal, Undo, keep one) nor the details dialog, `dlg`, which opens and
  closes by its own CSS transition); the pair levels, `txSlowNow`, `pageHeavy` and
  `TX_PAIR_NOSNAP` now sit under Morph only. `txStart`'s no-snapshot path: Fade calls
  `viewEnter()` with no zoom (#main's opacity .4 -> 1, MO_S x speed) and keeps `tbShift`;
  Instant skips `tbShiftBegin`. `txFreezes` therefore answers false for Fade and Instant, so
  the pressed switch slides on the compositor from the press (the existing no-snapshot path:
  `segPlace`, the labels' copy), and `txSlideFirst` takes the redraw alone as the wait.
  `vxPause(ms)` at each view transition's `ready` (ms = ready - startViewTransition: the whole
  time the screen stood still, redraw included, as that is what Fade removes); `vxRedraw(ms)`
  after each Fade redraw. txprof records `tier`.
- `src/js/54-vertical.js`: a Vertical day's slide (no snapshot) stays under Fade, goes under
  Instant. `src/js/70-build.js`: Build my agenda's expand follows: Fade its cross-fade (the
  reduced-motion one, `bdfade`), Instant at once; reduced motion unchanged.
- `src/page.html`, `src/js/88-display-move.js`: "View changes" segmented radios (Morph
  Default, Fade "No pause", Instant) after Animation speed, with `dsVxNote`; `DISPLAY_VALUES.vx`
  ('morph' stored means chosen, so it never steps down); a change or a click on the radio the
  page chose for itself stores it and forgets the step down (`vxForget`); Reset forgets it too;
  the issue report's display summary names the tier (`issueDisplay`). The inline `<head>`
  `applyDisplay` needs nothing (the tier changes no styles).

Step down, with the evidence (pause = startViewTransition -> ready, per switch, base page,
5 samples each of 14 switch directions, this container's headless Chromium):

| config | pauses (min-max of samples) | redraws |
|---|---|---|
| desktop 1280, 1x | 47-150ms (medians 60-118) | 8-74ms |
| phone 390, 1x | 38-122ms (medians 46-86) | 10-37ms |
| desktop 1280, 4x | 116-530ms (medians 169-358) | 8-222ms |
| phone 390, 4x | 106-526ms (medians 152-310) | 14-368ms |

- To Fade: over 180ms in two of the last three morphs, or over 300ms once (not the visit's
  first morph, drawn from cold). The owner's ~100ms would fire on a desktop at full speed here
  (19 of its 70 base samples are over 100ms); over 210 desktop 1x samples (base and two auto
  runs) the two worst were 157 and 167ms, so two over 180 in three does not happen. "Two in
  a row" was tried first: on the phone at 4x, All week <-> a day in the list took turns (227,
  124, 238, 149, 220, 145, 201, 241ms) and never stepped down, hence two in three.
- To Instant (from Fade only): two redraws in a row over 500ms. No measured config gets
  there (the slowest redraw is 368ms on the phone at 4x), so a fade, which costs one
  compositor animation, is kept wherever it was measured; it is for a device slower still.
- Kept on the device for a week (`aip2026-vx-auto`: tier, ms, why, time), so a slow phone
  starts in Fade on its next visit instead of paying two or three more frozen switches each
  time it is opened (as at a congress, many short visits). A week bounds a wrong verdict
  (a busy moment, a hot phone); choosing any tier or Reset forgets it at once. The note says
  so: "This device paused for about 230ms during a morph, so view changes fade on it, for a
  week. Choose Morph to keep morphs."

Auto step down measured (`measure.js --vx auto`, a fresh visit per switch, warm-up round of 2
presses then 10; m: a morph with its pause, f: a fade):
- desktop 1280 1x: 140 of 140 presses morph, in each of two runs (pauses 45-167ms); never
  steps down.
- phone 390 4x: steps down in the warm-up round for 5 of 7 switches; day tabs after 3
  morphs (176, 227ms), All week <-> a day in the list after 1 (317ms); every later press fades.
- desktop 1280 4x (first run, two-in-a-row rule): steps down in the warm-up round for 6 of 7,
  day tabs after its first morph over 300ms (339ms).

Measured, base 3e44314 (Morph) against this branch's Fade and Instant (`measure.js --vx`),
`--reps 5 --warm 1 --cast 1 --saved 0`, desktop `--hold 100`, phone taps, the same session.
Medians, ms from the press. view shown: the first frame after the change (raf1); motion: the
first animation of the view starting (anim0; Instant has none); screen pause: the longest
stand-still of the sliding selection on screen between its first move and 95% of its travel
(pGap, from the screencast: during a snapshot nothing on screen moves, so this is the
snapshot's freeze as seen); snapshot pause: startViewTransition -> ready (Morph only); redraw:
the new view's render. The pill gap's floor is the screencast's frame interval here (pFi,
medians 16-24ms; headless software compositing), so 20-50ms in Fade and Instant is frames,
not a pause.

| config | switch | dir | view shown m/f/i | motion m/f/i | screen pause (pill gap) m/f/i | snapshot pause m | pill m/f/i | redraw m/f/i | kind f |
|---|---|---|---|---|---|---|---|---|---|
| d1280-1x | day-h | next | 232/154/149 | 256/159/- | 51/35/38 | 88 | 4/4/4 | 30/17/17 | none/fade only×5 |
| d1280-1x | day-h | prev | 224/155/154 | 232/165/- | 49/31/26 | 71 | 4/4/4 | 26/22/21 | none/fade only×5 |
| d1280-1x | layout-day | list→cal | 243/170/173 | 283/181/- | 82/42/35 | 101 | 3/2/2 | 36/26/24 | none/fade only×5 |
| d1280-1x | layout-day | cal→list | 249/149/149 | 288/188/- | 72/40/35 | 118 | 3/2/2 | 16/10/9 | none/fade only×5 |
| d1280-1x | level | sess→talks | 249/160/161 | 299/167/- | 91/39/33 | 106 | 4/2/3 | 48/37/28 | none/fade only×5 |
| d1280-1x | level | talks→sess | 230/148/144 | 259/153/- | 73/33/33 | 74 | 4/4/4 | 26/16/15 | none/fade only×5 |
| d1280-1x | orient | h→v | 229/147/148 | 253/150/- | 52/28/34 | 65 | 3/2/3 | 21/11/13 | none/fade only×5 |
| d1280-1x | orient | v→h | 212/138/148 | 238/148/- | 58/31/29 | 71 | 2/2/2 | 23/17/16 | none/fade only×5 |
| d1280-1x | scope-cal | prog→agenda | 207/154/148 | 227/182/- | 40/47/37 | 68 | 4/3/3 | 14/9/7 | none/fade only×5 |
| d1280-1x | scope-cal | agenda→prog | 179/156/155 | 198/171/- | 47/36/30 | 60 | 2/2/2 | 18/17/25 | none/fade only×5 |
| d1280-1x | week-cal | day→week | 221/154/142 | 248/166/- | 64/40/28 | 81 | 5/5/4 | 37/26/20 | none/fade only×5 |
| d1280-1x | week-cal | week→day | 263/149/144 | 306/162/- | 92/43/26 | 106 | 4/3/4 | 28/23/16 | none/fade only×5 |
| d1280-1x | week-list | day→week | 252/154/158 | 279/176/- | 76/55/35 | 112 | 4/3/3 | 32/29/29 | none/fade only×5 |
| d1280-1x | week-list | week→day | 245/149/147 | 258/163/- | 59/51/27 | 81 | 5/3/4 | 23/21/16 | none/fade only×5 |
| d1280-4x | day-h | next | 342/316/316 | 386/363/- | 118/36/37 | 176 | 16/27/26 | 78/107/112 | none/fade only×5 |
| d1280-4x | day-h | prev | 346/265/263 | 390/291/- | 146/38/42 | 192 | 19/20/24 | 72/113/100 | none/fade only×5 |
| d1280-4x | layout-day | list→cal | 562/335/430 | 628/390/- | 336/49/40 | 354 | 14/17/12 | 110/102/115 | none/fade only×5 |
| d1280-4x | layout-day | cal→list | 599/294/263 | 656/408/- | 322/25/48 | 358 | 20/17/19 | 44/42/35 | none/fade only×5 |
| d1280-4x | level | sess→talks | 577/342/364 | 696/394/- | 434/37/31 | 358 | 16/17/16 | 202/148/156 | none/fade only×5 |
| d1280-4x | level | talks→sess | 478/247/290 | 530/273/- | 60/43/46 | 254 | 16/17/19 | 84/67/86 | none/fade only×5 |
| d1280-4x | orient | h→v | 366/229/242 | 410/240/- | 138/40/33 | 169 | 15/15/17 | 64/54/59 | none/fade only×5 |
| d1280-4x | orient | v→h | 380/299/278 | 444/334/- | 200/32/40 | 191 | 11/13/10 | 81/114/99 | none/fade only×5 |
| d1280-4x | scope-cal | prog→agenda | 368/244/220 | 392/276/- | 116/39/34 | 173 | 12/17/19 | 28/29/28 | none/fade only×5 |
| d1280-4x | scope-cal | agenda→prog | 445/386/278 | 501/463/- | 292/34/27 | 280 | 9/13/12 | 107/97/111 | none/fade only×5 |
| d1280-4x | week-cal | day→week | 454/275/385 | 497/301/- | 231/33/33 | 263 | 21/21/29 | 141/85/118 | none/fade only×5 |
| d1280-4x | week-cal | week→day | 657/281/289 | 726/301/- | 373/30/34 | 350 | 17/23/23 | 121/90/88 | none/fade only×5 |
| d1280-4x | week-list | day→week | 544/300/380 | 596/426/- | 318/35/34 | 357 | 15/18/22 | 114/118/154 | none/fade only×5 |
| d1280-4x | week-list | week→day | 491/276/256 | 525/404/- | 178/35/31 | 255 | 18/22/25 | 65/91/69 | none/fade only×5 |
| p390-1x | day-h | next | 100/49/49 | 112/45/- | 32/18/19 | 60 | 21/21/20 | 24/15/15 | none/fade only×5 |
| p390-1x | day-h | prev | 97/47/48 | 96/45/- | 21/19/20 | 52 | 24/20/24 | 20/15/15 | none/fade only×5 |
| p390-1x | layout-day | list→cal | 113/70/80 | 128/79/- | 22/21/20 | 72 | 17/18/18 | 24/21/28 | none/fade only×5 |
| p390-1x | layout-day | cal→list | 131/51/52 | 146/77/- | 22/20/19 | 86 | 18/18/18 | 11/8/9 | none/fade only×5 |
| p390-1x | level | sess→talks | 114/49/62 | 129/45/- | 55/19/20 | 74 | 20/19/20 | 34/17/28 | none/fade only×5 |
| p390-1x | level | talks→sess | 98/52/50 | 112/62/- | 40/18/20 | 51 | 20/20/20 | 20/19/17 | none/fade only×5 |
| p390-1x | orient | h→v | 85/46/45 | 95/46/- | 20/22/20 | 46 | 20/19/20 | 14/12/10 | none/fade only×5 |
| p390-1x | orient | v→h | 96/46/46 | 105/45/- | 21/21/20 | 55 | 19/18/19 | 21/12/13 | none/fade only×5 |
| p390-1x | scope-cal | prog→agenda | 91/57/46 | 96/61/- | 20/18/20 | 53 | 19/20/19 | 11/11/9 | none/fade only×5 |
| p390-1x | scope-cal | agenda→prog | 113/79/69 | 113/79/- | 20/22/21 | 68 | 18/18/18 | 23/24/28 | none/fade only×5 |
| p390-1x | week-cal | day→week | 112/51/51 | 128/58/62 | 68/31/31 | 63 | 23/21/21 | 32/19/19 | none/fade only×5 |
| p390-1x | week-cal | week→day | 114/48/54 | 130/46/- | 56/21/22 | 66 | 22/21/23 | 27/14/17 | none/fade only×5 |
| p390-1x | week-list | day→week | 114/62/57 | 129/79/- | 60/31/30 | 70 | 20/21/20 | 28/28/24 | none/fade only×5 |
| p390-1x | week-list | week→day | 83/48/52 | 112/63/- | 57/20/21 | 47 | 22/21/21 | 19/16/17 | none/fade only×5 |
| p390-4x | day-h | next | 267/174/226 | 307/201/- | 177/23/27 | 182 | 40/43/80 | 78/93/104 | none/fade only×5 |
| p390-4x | day-h | prev | 216/148/221 | 239/173/- | 32/20/23 | 162 | 43/45/62 | 80/69/114 | none/fade only×5 |
| p390-4x | layout-day | list→cal | 356/240/354 | 390/258/- | 270/22/31 | 273 | 28/30/34 | 80/94/165 | none/fade only×5 |
| p390-4x | layout-day | cal→list | 412/154/160 | 458/284/- | 322/19/21 | 310 | 34/38/32 | 42/38/42 | none/fade only×5 |
| p390-4x | level | sess→talks | 366/197/174 | 421/222/- | 283/20/21 | 266 | 35/43/35 | 128/120/118 | none/fade only×5 |
| p390-4x | level | talks→sess | 304/118/157 | 339/150/- | 214/21/21 | 209 | 43/30/37 | 88/62/90 | none/fade only×5 |
| p390-4x | orient | h→v | 244/121/148 | 274/139/- | 129/20/21 | 158 | 38/39/44 | 41/52/56 | none/fade only×5 |
| p390-4x | orient | v→h | 256/111/144 | 286/123/- | 178/22/20 | 184 | 31/26/33 | 94/62/76 | none/fade only×5 |
| p390-4x | scope-cal | prog→agenda | 260/152/174 | 274/171/- | 141/27/32 | 183 | 34/33/49 | 43/39/61 | none/fade only×5 |
| p390-4x | scope-cal | agenda→prog | 330/247/321 | 374/290/- | 308/21/32 | 280 | 27/29/33 | 113/111/182 | none/fade only×5 |
| p390-4x | week-cal | day→week | 328/184/226 | 373/221/304 | 236/30/33 | 221 | 51/39/54 | 142/100/130 | none/fade only×5 |
| p390-4x | week-cal | week→day | 353/184/213 | 404/232/- | 217/32/31 | 208 | 51/47/70 | 92/101/87 | none/fade only×5 |
| p390-4x | week-list | day→week | 468/180/203 | 618/263/- | 394/33/30 | 272 | 58/39/48 | 142/117/133 | none/fade only×5 |
| p390-4x | week-list | week→day | 255/149/193 | 389/262/- | 255/33/31 | 152 | 49/47/57 | 89/68/99 | none/fade only×5 |

Reading it:
- Fade has no snapshot pause: screen pause desktop 4x 60-434 -> 25-49ms, phone 4x 32-394 ->
  19-33ms, desktop 1x 40-92 -> 28-55ms, phone 1x 20-68 -> 18-31ms; no Fade or Instant
  sample has a view transition (kind none/fade only, none/instant x5 in every row).
- The view shows sooner: view shown desktop 4x 342-657 -> 229-386ms, phone 4x 216-468 ->
  111-247ms, desktop 1x 179-263 -> 138-170ms, phone 1x 83-131 -> 46-79ms. Motion starts
  sooner too (desktop 4x 386-726 -> 240-463, phone 4x 239-618 -> 123-290).
- The press -> highlight time (pill) is unchanged in every tier.
- Instant shows the view at about the same time as Fade (it is the same redraw); at 4x a few
  rows read later (phone layout list->cal 240 vs 354ms) within the 4x noise, as nothing in it
  differs from Fade but the fade itself. The one Instant motion reading (week-cal day->week)
  is the week scroller's edge shades fading in (`sx-fade`, a CSS opacity transition of 300ms),
  not a view animation.
- Open: Fade still has `sx-fade` and the toolbar's own changes; Build my agenda's expand under
  Fade is its reduced-motion cross-fade, which does take a snapshot (a dialog, not a view
  change; the owner's suggestion); the details dialog opens by its own CSS transition in Fade
  and Instant.

Tests: `tests/viewtiers.js` (new; core shard): 33 pass, 0 fail; under three copies at once
3/3 pass (its default-Morph series sets the step down out of reach, which a busy machine's
pauses otherwise set off: the auto step down working, not a fault; the step down has its own
checks with a held update callback). The held callback in `press.js` (400ms) stepped an
unchosen page down to Fade on its second tap, so the lost-press check found no snapshot to
press into: `press.js`, `pill.js`, `crash-listcal.js` and `crash-scope.js` now store Morph
before load. A reload in viewtiers once found its stored settings cleared by the test's own
"first load" marker (lost on a file page now and then, as the sessionStorage one was): the
marker is gone. `node tests/run.js --full`: every test passed (audit 36 pages 0 failures,
t1-build 31, softclash 11, anim-leftovers 4 views 0 named, func 76, press 22, viewcache 11,
buildfull 28, chips 63, func29 132, sw 54, errors 0, footer, daytab-slide 19/19, crash-listcal
3 views, crash-scope 5 views, pill 372 presses 0 failing, 18 KNOWN) but viewtiers, which failed
once on that reload and passed after the fix (`--only viewtiers,press`: both pass).

## r48: the day tabs' press no longer layers over the highlight; the step down counts the pictures only (branch fix/daytab-stepdown-r48)

From the r47 diagnosis (`docs/perf/flip-prototype.md` on `proto/flip-engine-r47`, section 1).
This container's headless Chromium, software compositing; `tools/perf/jitter.js`/`jitter.py`
copied from r47, with `--group` (the other segmented switches) and `--css`, and frames now
read in time order (the screencast delivers some out of order, which read as edges stepping
back).

**Day-tab highlight.** The shared press `:active{scale:.95;filter:var(--press)}` made the
pressed day tab a stacking context, its own fill (`.daytab::before`) painted over the sliding
highlight. Now `.daytabs.seg-ind>.daytab:active{scale:none;filter:none}` (styles.css, the day
tabs' indicator rules); the highlight's slide, begun at the press, is the feedback. No other
press feedback added: the labels already cross over in colour during the slide, and an
`:active` colour would fight that transition. Width wobble frames / width reversals per press
(Tue>Wed>Tue>Thu>Tue, 4 presses):

| config | before wob | before wrev | after wob | after wrev |
|---|---|---|---|---|
| d1280 1x cal, Fade | 5, 4, 0, 1 | 2, 1, 0, 1 | 0, 0, 0, 0 | 0, 0, 0, 0 |
| d1280 1x cal, Morph | 4, 2, 0, 0 | 1, 1, 0, 0 | 0, 0, 0, 0 | 0, 0, 0, 0 |
| d1280 1x cal, Instant | 4, 2, 0, 0 | 1, 1, 0, 0 | 0, 0, 0, 0 | 0, 0, 0, 0 |
| d1280 1x list, Fade | 1, 4, 1, 2 | 3, 1, 1, 1 | 1, 0, 0, 0 | 1, 0, 0, 0 |
| d1280 1x list, Morph | 0, 2, 0, 1 | 2, 1, 0, 1 | 1, 0, 0, 0 | 1, 0, 0, 0 |
| p390 1x cal, Fade | 0, 0, 9, 11 | 0, 0, 0, 0 | 0, 0, 9, 10 | 0, 0, 0, 0 |
| p390 1x cal, Morph | 0, 0, 8, 9 | 0, 0, 0, 0 | 0, 0, 9, 7 | 0, 0, 1, 0 |

(The first list press is also the toolbar folding under the scrolled list; the phone's wob is
the strip scrolling the target tab in, the pill meeting the strip's masked edge: both the same
with the press scale removed, so not this defect. Instant "before": the old rule put back with
`--css`.) **The other switches do not have it**: their options keep `z-index:1` (or -1 under
the ink copy) at all times, so a press scale does not change their layering. Measured, press
scale on vs off (`--nopress 1`), 4 presses each: scope d1280 list Fade/Morph, layout d1280 list
Fade/Morph, level d1280 cal Fade/Morph, orient d1280 cal Fade: wob, wrev and edge steps back 0
in every press, on and off; scope p390 Fade the same on and off. They keep their press scale.

**Step down.** `vxPause` now gets only the browser's pictures: startViewTransition to the
update callback (the old picture) plus the end of our update (`finish`: after `mx.after`,
txprof's `after1`) to `ready` (the new one), timed in `txStart` without `?txprof`. Our redraw,
place keeping and scans are out. The visit's first morph is no longer counted at all (it was
skipped only by the over-300 rule). The Display options' note says "paused for about Nms
taking a morph's snapshots (besides redrawing the view)". A step down is now stored with
`v: 2`; one without it (taken by the old measure) is removed at load once, so a device
stepped down by the old measure (the owner's) gets Morph back and steps down again only by
the new measure. (A field, not a new key name, so no stale key is left behind.)

Desktop 1280 1x, 50 saved, Morph chosen, 5 presses each (`measure.js`; ms, old measure
svt->ready / new measure, pictures):

| switch | svt->ready | pictures |
|---|---|---|
| All week list->cal | 119, 112, 123, 92, 102 | 55, 48, 56, 37, 49 |
| All week cal->list | 171, 155, 170, 184, 160 | 80, 69, 85, 90, 86 |
| day list->cal | 82, 86, 86, 106, 78 | 34, 38, 33, 44, 32 |
| day cal->list | 71, 108, 90, 99, 97 | 30, 45, 36, 37, 41 |
| program->agenda (list) | 68, 78, 79, 54, 51 | 27, 30, 25, 19, 13 |
| agenda->program (list) | 126, 79, 80, 80, 93 | 64, 30, 30, 31, 32 |
| day tabs next / prev (cal) | 54-95 | 28-50 |
| day->week / week->day (cal) | 70-108 | 30-61 |

Pictures are 40-55% of the old pause; max 90ms at 1x (old: 184, one of 50 over 180). At 4x
CPU (desktop, 4 presses each): All week cal->list pictures 300, 315, 397, 309 (old 666-772),
list->cal 89-111, day list<->cal 60-118. **Thresholds kept at 180 / 300ms**: at 1x the pictures
peak at half of 180 (room for a Retina screen's 4x pixels and a busy moment), while a 4x
machine still steps down on All week (300+ once, or 180 twice); 100/200, as r47 floated, would
step a 4x machine down on day switches (60-118ms of pictures), which are not a long stand-still.

Tests: `tests/viewtiers.js` stores its step downs with `v: 2` and has three new checks: a slow
redraw (400ms in `showView`, over both thresholds) with quick pictures does not step down
(svt 1,1,1; counted 23-40ms against ~450ms of our own work); the visit's first slow morph is
not counted in two in three; an older stored step down (no `v`) is forgotten, Morph back.
Quick local runs (`node tests/run.js --no-build --only ...`): viewtiers 36 pass, 0 fail;
press 22 pass; daytab-slide 19/19, backwards 0; pill 372 presses, 0 failing (24 KNOWN);
errors 0. The full suite is left to GitHub's runners.
