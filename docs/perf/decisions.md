# Decisions made while the owner was away (from 30 Nov 2026)

## Where things stand (summary for the owner, updated 1 Dec 2026)

- **Live site and `main`:** unchanged since the 29 November release (709f670): the browser's own
  view transitions (VT) for every morph.
- **Custom morph engine: shelved (1 Dec).** After real-hardware tests on the owner's Mac, the
  owner judged VT to feel better. The engine stays on `proto/flip-engine-r47` (37a8ce5), off by
  default; `docs/perf/flip-prototype.md` section 19 there has the verdict, the Safari numbers,
  what it did better, how to turn it on (`?engine=flip&d22=1&hud=1`) and what a revival would
  need to solve first.
- **Dev branch** (`claude/quirky-dijkstra-3dmio3`, VT only) carries everything worth keeping:
  - agenda week slider and minimap: frame aligned at the ends, unsaved sessions faded evenly by
    colour (OKLab), stream chips animate the minimap and cards;
  - the "Hey, what does this button do?" Easter egg (a port of habom2310/swarm-build, MIT);
  - from the engine work, for VT (port/vt-wins, e54b5ff):
    - cheaper switches (remPx memo, the toolbar height predicted, calendar stash without a
      forced read, now marks not searched in the list, no double redraw tail);
    - Safari whole-page restyles cut: the view-transition origin rule written only on the
      transition path and only when it changes; the highlight pill's end and placement no
      longer force style during a transition;
    - Safari's missed "straight back" on Calendar -> List (place re-read after the transition);
    - Fade's scroll jump on filter redraws (anchoring off on body too);
    - tools/perf/endjump.js (end-of-morph jump check);
  - test fixes for runner timing (slider glide and arrow hold, saved-setting reload).
  - Not on `main` until the owner says so.

The owner asked for calls in the interest of UI snappiness and wow factor, each written down
here to review later. Each entry has what was decided, why (with numbers), and how to undo it.
Engine-specific decisions are also kept in `docs/perf/flip-prototype.md` ("Decisions") on the
`proto/flip-engine-r47` branch.

Nothing here has gone to `main` or the live site.

## On the dev branch (`claude/quirky-dijkstra-3dmio3`), published as version 35 of the main page

1. **Day tabs have no press shrink.** The shared `:active` scale and filter made the pressed tab
   a stacking context painted over the sliding highlight: 4-5 wobble frames per press before,
   0 after, in Morph, Fade and Instant. The slide that starts at the press is the feedback, so
   no replacement press effect was added. The other switches were measured and are unaffected,
   so they keep theirs.
   - Undo: remove `.daytabs.seg-ind>.daytab:active{scale:none;filter:none}` from `src/styles.css`.
2. **The auto step-down counts only the browser's snapshot time** (old picture plus new
   picture), not our redraw, and ignores the visit's first morph. On a normal-speed desktop the
   measure is now 13-90ms, against 51-184ms before. Thresholds are kept at 180ms (2 of 3) and
   300ms (once): a 4x-slower machine still steps down on All week, while 100/200 would step it
   down on plain day switches.
   - Undo: `vxPause` in `src/js/38-tx.js`.
3. **Step-downs saved under the old measure are forgotten once** (they lack `v: 2`), so devices
   stepped down wrongly, like the owner's M5 Max, get Morph back and are judged again by the
   fair measure.

## On the prototype branch (`proto/flip-engine-r47`, preview https://claude.ai/artifact/Jp5bv5Bh8oUt5ZCDGoPGMM)

4. **The CI cross-browser check runs on every push to a `proto/**` branch** (owner approved).
   Chromium, Firefox and WebKit run on GitHub's runners, keeping this machine's CPU free.
5. **No fade of the old view at the press.** Tried in d5073fc to make the press feel instant. It
   put the whole page on a new layer under the toolbar's blur, which made the day highlight
   stall and catch up, and made the cards wait for the fade. Removed in 4c2c02e.
6. **Morphs run 1.5x longer at the default speed** (owner: "too quick to be useful"): moves
   300ms and List <-> Calendar 450ms, on an ease-in-out curve. The highlight and toolbar keep
   200ms, so the control answers first and then the view travels. Fast, Normal and Slow still
   scale from these.
7. **Place keeping will be explicit and the same in every browser,** rather than left to each
   browser's scroll anchoring. Chromium's anchoring kept the place, but Firefox's chose
   different anchors and fought the engine (6 place and settle failures in fd51212). The engine
   records the item being read before the swap and puts it back to the pixel before the first
   animated frame. In progress.
9. **A redirected press clicks the control, not the icon under the pointer** (dev branch,
   dc274d9). The chaos tester found it in both engines: pressing Close 169ms after opening a
   card's details threw `el.click is not a function`, because the click landed on the button's
   SVG icon. Undo: the redirect handler near the end of `src/js/32-transitions.js`.

10. **The intermittent "possible clashes off survives reload" failure was a test race, not a
    page bug** (dev, 511fc59). Under heavy load, Chromium can start the reloaded page before a
    localStorage write made just before the reload has reached the browser's store. The page
    writes once and never writes the old value back. The test now waits for the write to be
    committed (a `storage` event in a second tab) before reloading: 20/20 under load. Real
    users would need to reload within milliseconds of tapping the toggle on a starved machine,
    and even then the toggle only falls back to its default.

11. **Cross-browser check: Chromium referees one narrow case** (proto branch, 6433652). The
    last two Safari failures (List <-> Calendar on a single day, the 4th press, desktop and
    phone) turned out to be today's page (engine off) landing in the wrong place in Safari. The
    new engine lands where Chromium does, with the engine on and off. A step is noted rather
    than failed only if all of these hold: the browser isn't Chromium, its new-engine result
    matches Chromium's, Chromium's on and off agree, and only the browser's engine-off result
    differs. Undo: drop the REF branch in `tools/perf/xbrowser.js`.
    - **Side finding for the live site:** in Safari, today's engine can return from Calendar to
      List a few hundred pixels away from where you were. The new engine fixes this. If it
      matters before the new engine ships, it can be fixed on its own in `layLand`.

8. **A chaos tester** (`tools/perf/chaos.js`) is run after engine changes and before a preview
   is updated. It presses every control at random with realistic input and reports frame rate,
   long frames, highlight and card reversals, stuck states and errors. Being built.
