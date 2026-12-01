# chaos.js: a seeded random walk over the page's controls

`tools/perf/chaos.js` presses controls at random, the way a restless person would, and measures the
motion and the page's state throughout. It is for finding what the targeted tools (`jitter.js`,
`cardjit.js`, `measure.js`) do not think to press: a view switch landing mid-animation of another, a
key press while a dialog opens, a day tab right after a layout change.

```
node tools/perf/chaos.js [--engine flip|vt] [--vx morph|fade|instant] [--dev d1280|p390] [--cpu 1|4]
  [--steps 150] [--seed 1] [--browser chromium|firefox|webkit] [--out dir]
  [--strict 1] [--frames 1] [--stars 30] [--thr fps=45,p95=34,...] [--selftest 1] [--repo dir]
  [--headed 1] [--channel chromium|chrome]   (a visible window, the installed Chrome: real hardware)
  [--holds 1]   (Decision 22: hold and cancel actions, see "Hold actions")
```

Defaults: engine `flip`, vx `morph`, `d1280`, cpu 1, 150 steps, seed 1, chromium, output
`tools/perf/out/chaos/` (git-ignored). The page is served over `http://127.0.0.1` by a built-in static
server (as `xbrowser.js` does), with `?now=2026-11-26T15:00&engine=<engine>`, `display.vx` and 30 saved
stars in localStorage. A run of 150 steps takes about two minutes. Needs `index.html` built
(`python3 build_program.py`); nothing is installed or written outside `--out`.

Exit code: 1 when there is a page error (pageerror, console error other than "Failed to load resource" /
CORS, crash) or a broken invariant; with `--strict 1` also when a jitter metric is over its threshold;
2 when the tool itself failed. `--selftest 1` plants defects in the page and checks that the
invariant checker sees every one (run it after editing the checker).

## What a step is

Each step picks a category by weight (view switches 38, day tabs 26, stars 8, sort 6, chips and the Streams
panel 4, "open a card" 4, Display 3, Build my agenda 3, Now 2; in an open dialog its controls 100 and Escape
100), then a random visible, enabled control in it (its centre must be in the viewport and hit-test to
itself, so a modal's backdrop hides what is behind it). Then, by the same seeded generator:

- how: desktop mouse (move, down, 60-120ms hold, up) or, 14% of the time, the keyboard (focus the control,
  40% an ArrowLeft/Right first, then Enter or Space); phone a tap (6% keyboard);
- a scroll instead (7%: wheel in 1-4 notches, or a touch swipe by CDP on the phone), or a search (3%: type
  1-5 letters with 40-120ms between keys, or clear it);
- the gap after: long (30%: wait for the switch to settle, then check the invariants, then 100-400ms),
  short (45%: 50-300ms, so the next press lands mid-animation), middling (25%: 400-1000ms).

Left out on purpose: the Display dialog's view-change tier, animation speed and reduce-motion choices (they
would change what is being measured), Reset display, export, print, copy, share, import and Clear all.
Display's text size, font, theme, colour, pop-up width and contrast do get pressed.

The same `--seed` gives the same choices, but the page's timing is not seeded, so a different state
(a scroll that landed differently, a dialog that was still opening) can send the walk elsewhere from
some step on. The steps before the first divergence are the same; `--steps N` stops at step N, so a
problem at step 27 reproduces with `--steps 28` (the report prints this line for each offender).

## What is measured

All in the page, by one `requestAnimationFrame` loop and observers installed before the page's own
scripts. The probe reads layout each frame while the pressed group's pill or the cards are watched, so
absolute numbers are a little worse than an unobserved page; compare runs of the same tool.

| metric | how | notes |
| --- | --- | --- |
| fps, p50/p95/p99, max, frames >33/>50/>100ms | rAF deltas, only frames inside a press's motion window (1.5s from the press, times the cpu rate) | idle frames would only dilute them. `fpsAll` in the JSON has every frame |
| long tasks, long-animation-frames | `PerformanceObserver` (`longtask`, `long-animation-frame` where supported), each mapped to the step it started in | LoAF blocking time summed |
| pill reversals | the pressed group's indicator per frame; direction changes of its left/right edge (an out-and-back is 1) | while a toolbar group slides, its visible indicator is the ink copy (`.seg-ink-mv` / `.seg-ink-r`), otherwise the `::before` (transform, width, clip). "uninterrupted" counts only presses made 400ms or more after the last |
| pill freezes | 3 or more frames in a row at the same place while not at the target, after it has started moving | a hold the page asked for (`_segHold` / `_segFrz`) is not a freeze; it is counted as `held` frames in the step |
| pill jumps | a one-frame step of 40px or more that is 2.5x either neighbour's, in a frame under 40ms long | a snap to the target counts |
| card reversals | the first 12 visible `MX_ITEM` items' (x, y) per frame, from the press to 1.3s, by key (as `cardjit.js`): a step against the way it ends up going (over 0.25px), or any move of an item that ends where it began | viewport coordinates, so a scroll the page makes moves them too. Skipped while a tester scroll runs |
| scroll jumps | a frame's scroll step of 60px or more that stands out from its burst (or is alone), or the page scrolling both ways in one step; not within 1.3s (phone 2.6s) of a tester scroll | counted as a problem only when the control does not switch the view (a day tab or layout press legitimately repositions); a bounce always |
| errors | pageerror (with the first stack frames), console errors, crash | |
| invariants | after each long gap, once nothing of the page's own motion has run for 200ms (3s limit, times the cpu rate; else "never settled") | below |

Invariants, at rest:

1. the option the step pressed is `aria-pressed` (or its radio checked), when still on screen;
2. every visible switch group has exactly one pressed option, at most one ink copy, no leftover slide state
   (`seg-moving`, `seg-hold`, `seg-was`);
3. the pill is under the pressed option (edges within 3px, top within 3px);
4. no leftover `view-transition-name` (inline, or computed on `.sticky-wrap`, `header.hero`, `body`, `#main`,
   closed dialogs), no running `::view-transition` animation;
5. no ghost or clone element (`.flip-layer`, any class containing `ghost` or `clone`, `.vt-sliding`);
6. nothing in `#main` stuck at opacity < 1: `#main`, `body`, the toolbar and the day tabs at full opacity,
   no inline opacity under 1, no finished `fill: forwards` animation holding one;
7. `html` has no `data-view-tx*` or `data-flip` attribute; `#main` is not transformed.

8. no duplicate element id in the document;
9. nothing left of the prediction probe or the flip layer: no element with a class or attribute name containing
   `flip-layer`, `d22` or `probe`;
10. `#main` computed opacity 1 and pointer-events not `none` (nor `body`'s);
11. each visible switch group (`#scheduleScope`, `#scheduleLayout`, `#programLevel`, `#programOrient`,
    `#daytabs`) has `aria-pressed` on exactly the option `state` says, and (outside Participants, whose address
    has no layout or day) the address hash says the same (`view`, `layout`, `talks`, `orient` in a calendar, `day`).

A failure writes a screenshot (`inv-<tag>-step<NNN>.png`) of the page as it was.

## Hold actions (`--holds 1`)

Off by default, and then the generator is not consulted for them, so a walk is the same as before. On, about a
third of the presses outside a dialog become one of: `dragoff` (mouse down, hold 60-220ms, slide off the button,
release elsewhere; desktop), `tcancel` (CDP touch start, then touchcancel; Chromium), `escHold` (Escape in the
middle of a mouse hold; desktop), `spaceHold` (Space held 100-450ms on the focused control), `shortHold` (a hold of
40-150ms; a CDP touch on the phone), and `second` (a short press, then 80-260ms on, a second press on another
switch: view, day or sort, so it lands mid-motion; twice the weight). The control is pressed where it is when
pressed, not where it was when chosen (the phone's toolbar can move 50px in between; the step then has `moved`).
After a drag off, a touch cancel or an Escape mid-hold no option is expected pressed (the invariants 8-11 still are);
the summary lists the actions' counts, and the output files carry `-holds` in their name.

## Output

In `--out`, per run (`<tag>` = `<dev>-<engine>-<vx>-<cpu>x-s<seed>`, plus `-<browser>` unless chromium):

- `chaos-<tag>.json`: arguments, thresholds, totals, errors, invariant failures, the offenders with their
  reproduction line, and every step (control, how, gaps, per-step metrics; a slide's pill trace and a card's
  worst path where there was one);
- `chaos-<tag>.txt`: the summary that is also printed: totals, errors, invariant failures and the worst
  offenders by step with the control pressed, the way it was pressed, the gap before it and the seed to
  reproduce;
- `--frames 1` (Chromium): a screencast runs and, for the first 14 steps with a pill jump/reversal/freeze, card
  reversal, scroll jump or a frame over 100ms, up to 60 JPEG frames of that step are written to
  `frames-<tag>/step-NNN/`. The screencast costs frames, so use it to look, not to compare.

## Thresholds

Reported as `WARN` in the summary, fatal only with `--strict 1`. Override with `--thr key=value,...`.

| key | default | on |
| --- | --- | --- |
| `fps` | 45 (at least) | fps during motion |
| `p95` | 34 | p95 frame ms |
| `long50` | 5 | frames over 50ms in the run |
| `pillRev` | 0 | pill reversals in uninterrupted presses |
| `pillFreeze` | 0 | pill freezes |
| `pillJump` | 0 | pill jumps |
| `cardRev` | 0 | card reversals in uninterrupted presses |
| `scrollJump` | 0 | scroll jumps the tester did not make |
| `longtask` | 150 | longest long task, ms |

On this shared machine, with cpu 1, the long-frame counts are noisy: two runs of the same seed differ by 20-40%.
A single run is evidence for a bug (a pill that jumps, a card that goes the wrong way) but not for a small
speed difference between engines.

## Comparing engines

Run the same seed, device, cpu and vx once per engine, back to back, and read the two `.txt` files side by side:

```
for e in flip vt; do node tools/perf/chaos.js --engine $e --dev d1280 --seed 11 --steps 150 --out tools/perf/out/chaos; done
for e in flip vt; do node tools/perf/chaos.js --engine $e --dev p390  --seed 11 --steps 150 --out tools/perf/out/chaos; done
```

- Errors and invariants are exact: any difference between the engines is a finding (a failure in both is a
  page bug, in one the engine's).
- Pill and card metrics: a step flagged in both engines is the page's own (the redraw, the scroll
  restore); one flagged in only one is the engine's. The two JSON files list the same step numbers while the
  walks have not diverged, so compare `steps[i]` by index (`label` shows whether it was the same control).
- Speed: compare p95, frames over 50/100ms and the LoAF blocking sum, over several seeds (one run each), and with `--cpu 4` for the slow-phone case. Chromium only; Firefox and WebKit are meant to run (`--browser`) with
  the rAF and invariant checks, without CDP (no cpu throttle, phone scrolls by `scrollBy`); untested here, where only
  Chromium is installed.
- With `--vx fade` or `instant`, the same walk shows the tier's cost.

Known blind spots: the pill and cards are read on the main thread (what the compositor draws can differ by a frame
or two; `jitter.js` reads the screen); a toolbar group's indicator is read from its ink copy during a slide;
the walk does not use Back/Forward, drag, or resize.

## A first run (Chromium 157, cpu 1, vx morph, 150 steps, shared machine)

Seed 11 (the same walk for both engines until they diverge; "clean" = presses 400ms or more after the last).

| | d1280 flip | d1280 vt | p390 flip | p390 vt |
| --- | --- | --- | --- | --- |
| fps in motion / p95 ms | 55.3 / 33.3 | 54.7 / 33.3 | 54.0 / 16.8 | 52.5 / 16.8 |
| frames >33 / >50 / >100ms | 136 / 38 / 10 | 141 / 60 / 13 | 98 / 72 / 33 | 126 / 100 / 60 |
| worst frame, ms | 200 | 233 | 683 | 417 |
| long tasks (max ms) / LoAF (max ms, blocking ms) | 28 (183) / 59 (220, 1368) | 30 (218) / 70 (272, 1403) | 69 (515) / 94 (681, 5261) | 81 (418) / 105 (555, 5876) |
| pill slides / reversals (clean) / freezes / jumps | 107 / 4 (0) / 0 / 1 | 108 / 4 (0) / 0 / 2 | 106 / 4 (0) / 0 / 0 | 104 / 5 (0) / 0 / 0 |
| card switches / reversals (clean) / steps | 102 / 178 (115) / 8 | 102 / 50 (36) / 2 | 92 / 165 (111) / 6 | 82 / 0 / 0 |
| scroll jumps | 0 | 0 | 1 | 0 |
| invariant failures (checks) | 0 (52) | 0 (53) | 0 (48) | 0 (50) |
| page errors | 1 | 1 | 0 | 0 |

Seed 12, d1280 only: flip 78 frames >50ms, 23 >100ms, pill jumps 3, card reversals 5, errors 1; vt 107, 27, 3, 2, 1.
The long-frame counts differ between engines by about as much as two seeds of one engine do; the card
reversals (seed 11: 178 vs 50 on the desktop, 165 vs 0 on the phone, 5 vs 2 for seed 12) and the one
flip-only page error are the engine-specific findings. No invariant failed in any of the 8 runs
(`--selftest 1` shows the checker does see planted defects).
