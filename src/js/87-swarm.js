// ---------- swarm: the footer's "Hey, what does this button do?" ----------
/*
 * A port of swarm-build by Ha Nguyen: a swarm of named cursors builds a page, piece by piece.
 * Source: https://github.com/habom2310/swarm-build (src/swarm-build.js)
 * Taken at commit 48bf687944f032ad133187e06c43077e082cc6e5.
 *
 * MIT License
 *
 * Copyright (c) 2026 Ha Nguyen
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Our changes, each marked "AIP:" where it is made:
 *  - Not an ES module: the code sits in one function scope (this page's script is one shared
 *    scope); `export`s dropped. Image mode (swarmBuild, swarmBuildAll, parseRegions,
 *    autoRegions, imageSource, normalizeImages, inset) is left out: only page mode is used.
 *  - The agents are physicists, coloured with the page's own stream colours (CSS variables).
 *  - The cursor layer is inert as well as aria-hidden, and takes a class name, and can carry a
 *    one-line hint (how to stop it).
 *  - Name tags use the page's font; drag boxes are tinted with their cursor's colour.
 *  - A one-off build measures its blocks once, as their part inside the viewport (nothing
 *    scrolls while it runs): no layout reads per frame, and a block that runs past the screen
 *    is drawn to the screen's edge. A persistent one (below) measures them live, once a frame.
 *  - Every block given is in view, so all are "seen" at once (upstream waits on an
 *    IntersectionObserver whose -10% bottom margin would never see a block at the very bottom).
 *  - Scheduling is a dispatcher, not agents pulling tasks: a task that is ready goes to the
 *    free cursor nearest it, at most `cap` at once. The frame loop stops while nothing moves.
 *  - Persistent mode (options.persist): after the blocks given, the swarm stays. Free cursors
 *    drift slowly at the screen's sides (Web Animations, so the compositor runs it and the
 *    page's main thread stays idle), and every block that comes near the screen later (a scroll,
 *    a sideways scroller, a block the page renders) is hidden and built as it comes into view.
 *    A block left waiting too long, or far down the queue, sweeps in without a cursor. A hidden
 *    tab pauses it; flush() reveals all that waits; finish() ends it in about 300ms: everything
 *    shows at once, the cursors fly off and fade.
 *  - Reduced motion follows the page's own setting (motionReduced()); the CSS fallback check
 *    for data-swarm-pending is dropped (the page has no such CSS).
 *  - The swarm writes a block's clip-path and opacity through put(), which remembers what it
 *    wrote; release() puts back only those, each only while it still has the swarm's value
 *    (the page may have written its own meanwhile: the toolbar's fold does), and then, if
 *    nothing else changed, the style attribute as it was written, so the DOM comes back as it was.
 *  - A block with text of its own is typed in place, not dragged out: its cursor flies to the
 *    start of the text, turns into an I-beam and types it (the controls and icons in it fade in
 *    meanwhile). A block with no text is dragged out and swept in as upstream.
 *  - Card by card (options.unitOf): the cursors work on a few cards at a time, in reading
 *    order, a crew on each, and move on together once a card is built; cards that come into
 *    view queue, and one left waiting too long comes in without cursors.
 *  - The glue at the end (swarmEgg) keeps the reader's last place in the program, goes back
 *    there on a press (the button is in the footer), picks the blocks on screen, sets the pace
 *    and wires the footer button, stopping, focus and the reduced-motion cross-fade.
 */
const swarmEgg = (() => {
  "use strict";

  // AIP: physicists for agents (upstream: Ava, Kai, Noor, Theo, Mia, Ravi). The colours here are
  // only a fallback; swarmEgg passes the page's live stream colours (see SWARM_INKS).
  const DEFAULT_AGENTS = [
    { name: "Curie", color: "#006b6f", text: "#fff" },
    { name: "Feynman", color: "#c71f31", text: "#fff" },
    { name: "Noether", color: "#4a57db", text: "#fff" },
    { name: "Bose", color: "#006313", text: "#fff" },
    { name: "Meitner", color: "#8b41c7", text: "#fff" },
    { name: "Dirac", color: "#b92684", text: "#fff" },
  ];

  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const easeOut = (t) => 1 - (1 - t) ** 2;
  const easeIn = (t) => t * t;
  const lerp = (a, b, t) => a + (b - a) * t;
  // Hides an element. The sweep reaches 40px past its edges so most shadows show as it builds;
  // larger glows, and the element's own clip-path, return when the sweep ends.
  const HIDDEN = "inset(0 0 100% 0)";
  const sweep = (e) => `inset(-40px -40px calc(${(1 - e) * 100}% - ${e * 40}px) -40px)`;
  const ABORT = Symbol("swarm-build destroyed");
  // AIP: what is live, for tests/swarm.js (swarmEgg.debug()): observers, listeners and blocks
  // held, each back to 0 once a swarm has gone; how many blocks were drawn by a cursor or came
  // in without one (swept), so far, and of those how many typed their text (typed: by a
  // cursor's I-beam, selfTyped: with none); and the egg's phase (off, first: the first build,
  // on: it stays).
  // (cards: the cards being built now, and the most at once so far; options.unitOf)
  const live = { observers: 0, listeners: 0, held: 0, drawn: 0, swept: 0, typed: 0, selfTyped: 0, cards: 0, cardsMax: 0, phase: "off" };
  // AIP: a persistent swarm's blocks measure themselves at most once per stamp; the frame loop
  // and the dispatcher each start a new one.
  let stamp = 0;

  function el(tag, style, parent) {
    const node = document.createElement(tag);
    Object.assign(node.style, style);
    parent?.appendChild(node);
    return node;
  }

  // Built with DOM calls, not innerHTML, so it works under strict CSP and Trusted Types.
  function cursorIcon(color) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    for (const [k, v] of Object.entries({ width: 16, height: 20, viewBox: "0 0 16 20" })) svg.setAttribute(k, v);
    for (const [k, v] of Object.entries({
      d: "M1.5 1.5v15l4-4 3 6.2 2.6-1.2-3-6.1h5.6z",
      fill: color,
      stroke: "#fff",
      "stroke-width": 1.5,
      "stroke-linejoin": "round",
    }))
      path.setAttribute(k, v);
    Object.assign(svg.style, { display: "block", filter: "drop-shadow(0 1px 1px rgb(0 0 0 / 0.25))" });
    svg.appendChild(path);
    return svg;
  }

  // AIP: the cursor while it types: an I-beam in the agent's colour, outlined in white as the
  // arrow is (presentation attributes, which forced colours leave alone, so it stays visible
  // there as the arrow does). Its bar is centred on the cursor's x and its middle is 10px below
  // the cursor's y: caretAt puts that point on the gap being typed, at the line's middle.
  function ibeamIcon(color) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    for (const [k, v] of Object.entries({ width: 12, height: 20, viewBox: "0 0 12 20", class: "swarm-ibeam" })) svg.setAttribute(k, v);
    for (const [k, v] of Object.entries({
      d: "M2 1.5h8v2.5H7.3v12H10v2.5H2v-2.5h2.7v-12H2z",
      fill: color,
      stroke: "#fff",
      "stroke-width": 1.5,
      "stroke-linejoin": "round",
    }))
      path.setAttribute(k, v);
    Object.assign(svg.style, { display: "block", marginLeft: "-6px", filter: "drop-shadow(0 1px 1px rgb(0 0 0 / 0.25))" });
    svg.appendChild(path);
    return svg;
  }

  const typeHighlight = "swarm-untyped";
  const canHighlight = () => typeof Highlight === "function" && !!CSS.highlights;
  const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  // AIP: time weights per grapheme, as a person types: each key a little early or late, a
  // short hesitation before the first, now and then a quick run of a few keys (a word the
  // fingers know), a pause after a sentence or a clause and, at about one space in six, one
  // between words. A run of white space (the source's indentation, collapsed on screen) is
  // one space. Random each time, never a wrong key; the block's whole time is set by the caller
  // (reveal), so the rhythm moves time about inside it and adds none.
  function typingSteps(text, rnd = Math.random) {
    let end = 0, time = 1.5 + rnd(), white = false, run = 0;
    const steps = [{ end: 0, time: 0 }];
    for (const g of graphemes ? [...graphemes.segment(text)].map(s => s.segment) : Array.from(text)) {
      end += g.length;
      const ws = /\s/u.test(g);
      if (/[.!?]/u.test(g)) time += 3 + rnd() * 2.5;
      else if (/[,;:]/u.test(g)) time += 1.6 + rnd() * 1.4;
      else if (ws) {
        if (!white) time += 0.4 + rnd() * 0.4 + (rnd() < 0.17 ? 1.2 + rnd() * 1.8 : 0);
        run = 0;
      } else if (run > 0) {
        run--;
        time += 0.35 + rnd() * 0.3;
      } else {
        time += 0.6 + rnd() * 0.9;
        if (rnd() < 0.08) run = 3 + Math.floor(rnd() * 5);
      }
      white = ws;
      steps.push({ end, time });
    }
    const last = steps.at(-1);
    return (t) => {
      let lo = 0, hi = steps.length;
      while (lo + 1 < hi) {
        const i = (lo + hi) >> 1;
        if (steps[i].time <= t * last.time) lo = i; else hi = i;
      }
      return steps[lo].end;
    };
  }

  // AIP: what a block types: its own visible text, among whatever else it holds. Not text in a
  // control, an icon or a hidden part (those subtrees are skipped; the controls and media among
  // them fade in instead, see reveal), nor in a block inside it that builds itself (`isBlock`),
  // nor a node of white space alone. The real nodes are kept (a range per node is hidden, see
  // reveal), so formatting, wrapping and links stay as they are. A long text (an abstract) types
  // its first TYPE_MAX characters and shows the rest at once. Null when there is no such text, or
  // no CSS custom highlights to hide it with: then it is dragged out and swept in. A block that
  // is a button itself (a toolbar's) types its own label; one that is a field, or hidden, not.
  // A control matching `into` (options.typeInto) is no control here: its text types as the
  // block's own (a talk's row is one button holding its time, title and speakers: skipped,
  // the row had nothing to type and was dragged out, and after a scroll most blocks are rows).
  const TYPE_SKIP = "button, input, select, textarea, svg, [contenteditable], [role=button], [hidden], .visually-hidden";
  const TYPE_SHOWN = "button, input, select, textarea, svg, img, picture, video, canvas, [contenteditable], [role=button]";
  const TYPE_MAX = 520;
  function typeable(node, isBlock, into) {
    if (!canHighlight() || node.matches("input, select, textarea, svg, [contenteditable], [hidden], .visually-hidden")) return null;
    const controls = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
      if (n.nodeType === Node.TEXT_NODE) return /\S/u.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      if (isBlock(n)) return NodeFilter.FILTER_REJECT;
      if (into && n.matches(into)) return NodeFilter.FILTER_SKIP;
      const shown = n.matches(TYPE_SHOWN);
      // (a part not rendered is left out; display: contents has no box but its text shows)
      if (!shown && !n.matches(TYPE_SKIP))
        return n.checkVisibility?.() === false && getComputedStyle(n).display !== "contents" ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      if (shown && !n.matches("[hidden], .visually-hidden") && n.checkVisibility?.() !== false) controls.push(n);
      return NodeFilter.FILTER_REJECT;
    });
    const parts = [];
    let text = "", part;
    while ((part = walker.nextNode())) {
      parts.push({ node: part, start: text.length, end: text.length + part.length });
      text += part.data;
    }
    if (!parts.length) return null;
    return { text, parts, controls, head: Math.min(text.length, TYPE_MAX), first: Math.max(0, text.search(/\S/u)) };
  }

  /** Each block's own clip-path, kept while any swarm holds it, so overlapping swarms restore it once. */
  const owned = new WeakMap();
  // AIP: the inline properties the swarm writes on a block, as the style has them (clipPath,
  // opacity), each with the value it last wrote (`mine`), as the browser reads it back.
  const PROPS = ["clipPath", "opacity"];
  function hold(node) {
    // AIP: also remember the opacity (a persistent swarm hides with it) and the style
    // attribute as written (see release).
    const entry = owned.get(node) ?? { clip: node.style.clipPath, opacity: node.style.opacity, inert: node.inert, attr: node.getAttribute("style"), css: node.style.cssText, mine: {}, count: 0 };
    entry.count++;
    live.held++;
    owned.set(node, entry);
    return entry;
  }
  // AIP: the swarm's own write of `prop`. `force`: hiding, the first write, always; any later
  // one only while the value is still the swarm's: a page that set its own meanwhile (the
  // toolbar's fold, its parts' opacity and clip) keeps it.
  function put(node, prop, value, force) {
    const entry = owned.get(node);
    if (!entry) return;
    if (!force && prop in entry.mine && node.style[prop] !== entry.mine[prop]) return;
    node.style[prop] = value;
    entry.mine[prop] = node.style[prop];
  }
  function release(node) {
    const entry = owned.get(node);
    if (!entry) return;
    live.held--;
    if (--entry.count > 0) return;
    owned.delete(node);
    // AIP: each property the swarm wrote back as it was, but only while it still has the
    // swarm's value: never the whole style attribute over what the page wrote meanwhile
    // (Safari: a toolbar part held while it faded in, inline opacity 0, had that put back
    // after the fold had cleared it, and stayed blank). What the swarm never wrote is left.
    const was = { clipPath: entry.clip, opacity: entry.opacity };
    for (const p of PROPS) if (p in entry.mine && node.style[p] === entry.mine[p]) node.style[p] = was[p];
    node.inert = entry.inert;
    // AIP: unless something else changed its inline style meanwhile, the style attribute as it
    // was written (or none), not as the browser writes it out again.
    if (node.style.cssText === entry.css) {
      if (entry.attr === null) node.removeAttribute("style");
      else node.setAttribute("style", entry.attr);
    }
  }

  const stopped = { finished: Promise.resolve(), finish() {}, destroy() {}, setSpeed() {}, flush() {} };
  const T = (p, s = 1) => `translate3d(${p.x}px, ${p.y}px, 0) scale(${s})`;

  /**
   * The shared engine: a swarm of cursors works through `tasks`. Each task is a rectangle the
   * cursor drags out, then a `reveal` tween. A task starts once it has scrolled into view and
   * its `parent` task is built (AIP: or has started to show).
   */
  function runSwarm(tasks, { prepare, observe, settleAll, onBuilt = () => {}, onFrame = () => {}, options }) {
    const { start = "now", zIndex = 2147483000, onDone } = options;
    const agents = options.agents?.length ? options.agents : DEFAULT_AGENTS;
    let speed = options.speed > 0 ? options.speed : 1;
    // AIP: persistent mode, and how many blocks build at once.
    const persist = !!options.persist;
    const cap = options.cap > 0 ? options.cap : Infinity;
    const STALE = 600; // ms a ready block may wait for a cursor before it comes in by itself
    // AIP: a block with text of its own waits longer, and more of them may wait: typing is
    // what the reader sees a cursor do, so after a scroll the blocks that come in are typed
    // by cursors too, as far as they keep up. Still bounded: past TYPE_STALE, or past
    // TYPE_QUEUE per cursor waiting, one types itself without a cursor (task.quick).
    const TYPE_STALE = 2400;
    const TYPE_QUEUE = 3;
    // AIP: card by card (options.unitOf(node): the card a block belongs to, or null: a card of
    // its own). The cursors work on the blocks of a few cards only (`units`, else 1 to 3 by how
    // many cursors there are), taken in reading order, and move on, together, once a card's
    // blocks are all built: a crew building each card, its frame, title and lines at once, not
    // cursors scattered over the page. Cards that come into view queue in reading order. A
    // card that waits longer than UNIT_STALE, or past UNIT_QUEUE per card being built, comes
    // in without cursors (task.quick: typed fast, or swept), so a fast scroll never stalls it;
    // the first screen's cards always wait for theirs.
    const unitOf = options.unitOf || null;
    const unitKey = (t) => t.unit ?? (t.unit = unitOf(t.node) || t.node);
    const UNIT_STALE = 4000;
    const UNIT_QUEUE = 3;
    const activeUnits = new Map(); // card -> when it was taken up
    const before = (a, b) => (a.node === b.node ? 0 : a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

    let state = "idle"; // idle, running, leaving (AIP: a persistent swarm's last 300ms), ended
    let done = false; // finish() was called: every tween jumps to its end
    let rush = false; // AIP: the same for one task, on flush()
    let paused = false; // AIP: the tab is hidden
    let resolveFinished;
    const finished = new Promise((r) => (resolveFinished = r));
    const cleanups = [];

    // One loop drives every tween, the cursors and the drag boxes.
    const active = new Set();
    let frame = 0;
    let last = 0;
    let stoppedAt = 0; // AIP: when the loop last stopped
    const settle = (tw, t) => {
      tw.update(t);
      if (t >= 1) {
        active.delete(tw);
        tw.resolve();
      }
    };
    const tick = (now) => {
      frame = 0;
      stamp++;
      // Clamped so a tab coming back from the background doesn't jump to the end.
      const dt = last ? Math.min(now - last, 100) * speed : 0;
      last = now;
      for (const tw of [...active]) settle(tw, Math.min(1, (tw.t += dt / tw.duration)));
      render();
      // AIP: only while something moves (a free cursor drifts by itself); tween() starts it again.
      if (active.size || boxes.size) frame = requestAnimationFrame(tick);
      else stoppedAt = now;
    };
    const kick = () => {
      if (frame || paused || state !== "running") return;
      // (a tween that follows one just ended, in the same frame's promise callbacks, keeps time;
      // after a real pause the clock starts again)
      if (performance.now() - stoppedAt > 50) last = 0;
      frame = requestAnimationFrame(tick);
    };
    /** Animates t from 0 to 1 over `seconds`; rejects with ABORT once the swarm has ended. */
    const tween = (seconds, update = () => {}) =>
      new Promise((resolve, reject) => {
        if (state === "ended" || state === "leaving") return reject(ABORT);
        const tw = { t: 0, duration: Math.max(1, seconds * 1000), update, resolve, reject };
        if (done || rush) settle(tw, 1);
        else {
          active.add(tw);
          kick();
        }
      });

    // Cursors and drag boxes live in one fixed layer and follow the page through scroll and resize.
    const stage = el("div", {
      position: "fixed",
      inset: "0",
      overflow: "hidden",
      pointerEvents: "none",
      zIndex: String(zIndex),
    });
    stage.setAttribute("aria-hidden", "true");
    // AIP: inert too, and a class name to find it by.
    stage.inert = true;
    if (options.className) stage.className = options.className;
    // AIP: a small hint at the bottom (the live note says it to a screen reader).
    if (options.hint) {
      const hint = el(
        "div",
        {
          position: "absolute",
          left: "50%",
          bottom: "calc(14px + env(safe-area-inset-bottom, 0px))",
          transform: "translateX(-50%)",
          whiteSpace: "nowrap",
          borderRadius: "999px",
          padding: "4px 12px",
          font: "600 12px/16px var(--font, system-ui), sans-serif",
          background: "color-mix(in srgb, var(--ink, #16181c) 82%, transparent)",
          color: "var(--bg, #fff)",
          opacity: "0",
        },
        stage,
      );
      hint.className = "swarm-egg-hint";
      hint.textContent = options.hint;
      hint.animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: 300, delay: 500, fill: "forwards" });
    }
    document.body.appendChild(stage);
    cleanups.push(() => stage.remove());
    cleanups.push(prepare());

    // Scheduling: agents pull the first task that is in view and whose parent is built.
    // AIP: a dispatcher instead: each ready task, in order, goes to the nearest free cursor.
    const wakers = new Set();
    const wake = () => {
      wakers.forEach((r) => r());
      wakers.clear();
      dispatch();
    };

    /** An anchor is a point in fractions of a task's rectangle, or in viewport pixels. */
    const resolve = (a) => {
      if (a.at) return a.at(); // AIP: or a point worked out as it is needed (the start of a text)
      if (!a.task) return a;
      const r = a.task.rect();
      return { x: r.left + a.fx * r.width, y: r.top + a.fy * r.height };
    };

    // AIP: a persistent swarm keeps every cursor (upstream: no more than there are tasks).
    const count = Math.max(1, persist ? agents.length : Math.min(agents.length, tasks.length));
    // AIP: cards built at once: a crew of about 4 cursors on each, 3 at most (2 for a phone's 5 or 6)
    const UNITS = options.units > 0 ? options.units : Math.min(3, Math.max(1, Math.ceil(count / 4)));
    const cursors = Array.from({ length: count }, (_, a) => {
      const agent = { text: "#fff", ...agents[a % agents.length] };
      // AIP: an opacity transition (an idle cursor is dimmed, see goIdle).
      const node = el("div", { position: "absolute", left: "0", top: "0", transformOrigin: "0 0", transition: "opacity 0.3s" }, stage);
      const arrow = node.appendChild(cursorIcon(agent.color));
      const label = el(
        "span",
        {
          position: "absolute",
          left: "14px",
          top: "18px",
          whiteSpace: "nowrap",
          borderRadius: "999px",
          padding: "2px 8px",
          // AIP: the page's font (upstream: system-ui).
          font: "650 11px/16px var(--font, system-ui), sans-serif",
          background: agent.color,
          color: agent.text,
        },
        node,
      );
      label.textContent = agent.name;
      // Fan in from beyond the right half of the screen.
      const angle = ((a + 0.5) / count - 0.5) * Math.PI;
      const offstage = () => {
        const reach = Math.hypot(innerWidth, innerHeight) * 0.6;
        return { x: innerWidth / 2 + Math.cos(angle) * reach, y: innerHeight / 2 + Math.sin(angle) * reach };
      };
      const start = offstage();
      // Place it offstage now, so it never flashes at the top-left before the first frame.
      node.style.transform = `translate3d(${start.x}px, ${start.y}px, 0)`;
      // AIP: idle (drifting), its drift animation and timer, and which side of the screen it keeps to.
      // AIP: its two icons (the I-beam made when it first types, see shape).
      return { agent, node, label, arrow, beam: null, flip: false, offstage, from: start, to: start, p: 1, ease: easeInOut, scale: 1,
        idle: false, anim: null, timer: 0, side: a % 2 };
    });

    const flipFor = (c, x) => {
      c.labelWidth ||= c.label.offsetWidth;
      const flip = x > innerWidth - c.labelWidth - 24;
      if (flip !== c.flip) {
        c.flip = flip;
        c.label.style.transform = flip ? "translateX(calc(-100% - 16px))" : "";
      }
    };
    const boxes = new Set();
    const render = () => {
      onFrame();
      for (const c of cursors) {
        if (c.idle) continue; // AIP: a drifting cursor moves by its own animation
        const a = resolve(c.from);
        const b = resolve(c.to);
        const t = c.ease(c.p);
        const x = lerp(a.x, b.x, t);
        c.node.style.transform = `translate3d(${x}px, ${lerp(a.y, b.y, t)}px, 0) scale(${c.scale})`;
        // Near the right edge the name tag sits left of the arrow, so it is never cut off.
        flipFor(c, x);
      }
      for (const b of boxes) {
        const r = b.task.rect();
        Object.assign(b.node.style, {
          transform: `translate3d(${r.left}px, ${r.top}px, 0)`,
          width: `${b.e * r.width}px`,
          height: `${b.e * r.height}px`,
        });
      }
    };

    const move = (c, to, seconds, ease = easeInOut, update = () => {}) => {
      c.from = c.to;
      c.to = to;
      c.ease = ease;
      c.p = 0;
      return tween(seconds, (t) => {
        c.p = t;
        update(t);
      });
    };

    // AIP: where a cursor is now. `exact` reads a drifting one's animated transform (a style
    // read); otherwise its drift is estimated, which is close enough to pick the nearest.
    const here = (c, exact) => {
      if (c.idle) {
        const d = c.drift;
        if (!d || !c.anim) return c.to;
        if (exact) {
          const m = getComputedStyle(c.node).transform;
          if (m && m !== "none") {
            const q = new DOMMatrixReadOnly(m);
            return { x: q.m41, y: q.m42 };
          }
        }
        const t = easeInOut(Math.min(1, Math.max(0, (performance.now() - d.t0) / d.dur)));
        return { x: lerp(d.from.x, d.to.x, t), y: lerp(d.from.y, d.to.y, t) };
      }
      const a = resolve(c.from);
      const b = resolve(c.to);
      const t = c.ease(c.p);
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    };

    // AIP: a free cursor in a persistent swarm drifts lazily near the screen's sides (out of
    // the way of the reading column on a wide screen), a step at a time with pauses, on the
    // compositor: nothing of it runs on the page's main thread between steps.
    const spot = (c, from) => {
      const w = innerWidth;
      const h = innerHeight;
      // AIP: card by card, a free cursor waits by a card being built (its crew), not at the side
      const near = gatherRect();
      if (near) {
        const r = (a, b) => a + Math.random() * (b - a);
        return { x: Math.min(w - 28, Math.max(12, r(near.left - 24, near.right + 8))), y: Math.min(h * 0.92, Math.max(h * 0.08, r(near.top - 16, near.bottom + 8))) };
      }
      const band = c.side ? [w * 0.8, w - 28] : [12, Math.max(40, w * 0.2)];
      const inView = from.x > -20 && from.x < w + 20 && from.y > -20 && from.y < h + 20;
      const rnd = (a, b) => a + Math.random() * (b - a);
      const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
      if (!inView) return { x: rnd(...band), y: rnd(h * 0.2, h * 0.8) };
      return { x: clamp(from.x + rnd(-70, 70), ...band), y: clamp(from.y + rnd(-150, 150), h * 0.12, h * 0.86) };
    };
    const drift = (c, wait) => {
      clearTimeout(c.timer);
      c.timer = setTimeout(() => {
        c.timer = 0;
        if (!c.idle || paused || state !== "running") return;
        const from = c.to;
        const to = spot(c, from);
        // (to a card's crew, briskly)
        const dur = unitOf && activeUnits.size ? 700 + Math.random() * 600 : 2600 + Math.random() * 1600;
        flipFor(c, to.x);
        c.drift = { from, to, t0: performance.now(), dur };
        c.to = c.from = to;
        const anim = c.node.animate([{ transform: T(from) }, { transform: T(to) }], { duration: dur, easing: "ease-in-out", fill: "forwards" });
        c.anim = anim;
        anim.onfinish = () => {
          if (c.anim !== anim) return;
          c.node.style.transform = T(to);
          anim.cancel();
          c.anim = null;
          drift(c, 500 + Math.random() * 1500);
        };
      }, wait);
    };
    const goIdle = (c) => {
      if (!persist || state !== "running" || c.idle) return;
      const p = here(c);
      c.from = c.to = p;
      c.p = 1;
      c.scale = 1;
      c.node.style.transform = T(p);
      // (dimmed while it waits, as on a phone it drifts over the text)
      c.node.style.opacity = "0.7";
      c.idle = true;
      drift(c, 150 + Math.random() * 600);
    };
    const stopIdle = (c) => {
      if (!c.idle) return;
      clearTimeout(c.timer);
      const p = here(c, true);
      c.anim?.cancel();
      c.anim = null;
      c.idle = false;
      c.from = c.to = p;
      c.p = 1;
      c.node.style.transform = T(p, c.scale);
      c.node.style.opacity = "";
    };

    // AIP: the cursor's icon: the I-beam while it types, else the arrow.
    const shape = (c, typing) => {
      const icon = typing ? (c.beam ||= ibeamIcon(c.agent.color)) : c.arrow;
      if (c.node.firstChild !== icon) c.node.replaceChild(icon, c.node.firstChild);
    };

    async function draw(c, task) {
      // AIP: a block with text of its own: no drag box, no size tag. The cursor flies to where
      // its text starts (followed live: the page may scroll meanwhile), turns into an I-beam and
      // types it; the arrow comes back once it is done, or the swarm ends under it.
      const typing = task.typing?.();
      if (typing) {
        try {
          await move(c, { at: () => task.caretAt(typing.first) }, 0.7);
          shape(c, true);
          await showing(task, task.reveal(tween, c));
        } finally {
          shape(c, false);
        }
        live.drawn++;
        live.typed++;
        builtOne(task);
        return;
      }
      const box = {
        task,
        e: 0,
        node: el(
          "div",
          {
            position: "absolute",
            left: "0",
            top: "0",
            border: `1px solid ${c.agent.color}`,
            borderRadius: task.radius ?? "0",
            // AIP: tinted with the cursor's colour (upstream: rgb(128 128 128 / 0.10)).
            background: `color-mix(in srgb, ${c.agent.color} 12%, transparent)`,
            boxSizing: "border-box",
            // Hidden until its cursor arrives, so it never shows at the stage's corner.
            visibility: "hidden",
          },
          stage,
        ),
      };
      // Below the box, or inside its bottom edge when the box reaches the screen's bottom.
      const badge = el(
        "span",
        {
          position: "absolute",
          left: "50%",
          top: "100%",
          marginTop: "4px",
          transform: "translateX(-50%)",
          whiteSpace: "nowrap",
          borderRadius: "3px",
          padding: "1px 4px",
          font: "500 10px/14px system-ui, sans-serif",
          fontVariantNumeric: "tabular-nums",
          background: c.agent.color,
          color: c.agent.text,
        },
        box.node,
      );

      try {
        await move(c, { task, fx: 0, fy: 0 }, 0.7);
        c.scale = 0.85;
        boxes.add(box);
        render();
        box.node.style.visibility = "";
        const { width, height } = task.size();
        if (task.rect().bottom > innerHeight - 24) Object.assign(badge.style, { top: "auto", bottom: "4px" });
        const area = Math.min(1, (task.rect().width * task.rect().height) / (innerWidth * innerHeight));
        await move(c, { task, fx: 1, fy: 1 }, 0.4 + area * 0.6, easeInOut, (t) => {
          box.e = easeInOut(t);
          const w = Math.round(box.e * width);
          const h = Math.round(box.e * height);
          // No "0 × 0" tag while the drag is just starting.
          badge.style.visibility = w && h ? "" : "hidden";
          badge.textContent = `${w} × ${h}`;
        });
        c.scale = 1;
        await showing(task, task.reveal(tween, c));
      } catch (error) {
        // AIP: a swarm that ends mid-drag takes its box away at once.
        boxes.delete(box);
        box.node.remove();
        throw error;
      }
      // AIP: builtOne (upstream: task.built = true; wake()).
      live.drawn++;
      builtOne(task);
      tween(0.25, (t) => (box.node.style.opacity = String(1 - t)))
        .catch(() => {})
        .finally(() => {
          boxes.delete(box);
          box.node.remove();
        });
    }

    // AIP: the dispatcher. Each task that is ready (seen, its parent built), in order, goes to
    // the free cursor nearest its top-left corner, with at most `cap` drawing at once. In a
    // persistent swarm a ready task past the first `count` waiting, or one waiting longer than
    // STALE, comes in by itself (a short sweep); the blocks given at the start always get a cursor.
    const free = new Set();
    // AIP: the part on screen of a card being built (the first one in reading order), or null
    const gatherRect = () => {
      if (!unitOf) return null;
      for (const u of activeUnits.keys()) {
        const r = u.getBoundingClientRect();
        if (r.width && r.bottom > 0 && r.top < innerHeight) return { left: r.left, right: r.right, top: Math.max(0, r.top), bottom: Math.min(innerHeight, r.bottom) };
      }
      return null;
    };
    let building = 0;
    let quick = 0;
    let firstLeft = persist ? tasks.length : 0;
    let staleTimer = 0;
    let dispatching = false;
    let again = false;
    let leaving = 0;
    const exits = [];
    const fail = (error) => {
      if (error === ABORT) return;
      console.error("swarm-build:", error);
      end(true);
    };
    // AIP: a block starts to show (its reveal has begun, the blocks inside it hidden by then):
    // the blocks inside it may start too, not only once it is built. A card and its talks
    // type at once, so a scroll's blocks, nested four deep, come in within a bound.
    const showing = (task, done) => {
      task.shown = true;
      wake();
      return done;
    };
    const builtOne = (task) => {
      task.built = true;
      if (persist) {
        const i = tasks.indexOf(task);
        if (i >= 0) tasks.splice(i, 1);
      }
      onBuilt(task);
      if (task.first && --firstLeft === 0) options.onFirstBuilt?.();
      wake();
    };
    const nearest = (task) => {
      const r = task.rect();
      let best = null;
      let bd = Infinity;
      for (const c of free) {
        const p = here(c);
        const d = Math.hypot(p.x - r.left, p.y - r.top);
        if (d < bd) (bd = d), (best = c);
      }
      return best;
    };
    const launch = (task, c) => {
      task.taken = true;
      free.delete(c);
      building++;
      stopIdle(c);
      draw(c, task).then(() => {
        building--;
        if (state !== "running") return;
        free.add(c);
        wake();
        if (free.has(c)) goIdle(c);
      }, fail);
    };
    const quickReveal = (task, instant) => {
      task.taken = true;
      live.swept++;
      if (instant || rush || quick >= cap) {
        task.quick(null);
        builtOne(task);
        return;
      }
      quick++;
      if (task.typing?.()) live.selfTyped++;
      showing(task, task.quick(tween)).then(() => {
        quick--;
        builtOne(task);
      }, fail);
    };
    const dispatch = () => {
      if (state !== "running" || paused) return;
      if (dispatching) return void (again = true);
      dispatching = true;
      clearTimeout(staleTimer);
      staleTimer = 0;
      let soonest = Infinity;
      do {
        again = false;
        stamp++;
        const now = performance.now();
        let waiting = 0, waitingTyped = 0;
        const ready = tasks.filter((task) => !task.taken && (done || task.seen) && !(task.parent && !task.parent.built && !task.parent.shown));
        // AIP: card by card: a card is done once none of its blocks is being built or ready
        // (one still out of sight does not hold it: it queues again when it comes)
        const gated = unitOf && !done && !rush;
        let queued = null;
        if (gated) {
          ready.sort(before);
          for (const u of [...activeUnits.keys()])
            if (!tasks.some((t) => unitKey(t) === u && !t.built && (t.taken || ready.includes(t)))) activeUnits.delete(u);
          queued = [];
        }
        for (const task of ready) {
          if (task.taken) continue;
          task.readyAt ??= now;
          if (gated) {
            const u = unitKey(task);
            if (!activeUnits.has(u)) {
              if (activeUnits.size < UNITS) activeUnits.set(u, now);
              else {
                // waiting its turn: in the queue, or in by itself past its bound
                if (!queued.includes(u)) queued.push(u);
                if (!persist || task.first) continue;
                if (queued.indexOf(u) >= UNIT_QUEUE * UNITS || now - task.readyAt > UNIT_STALE) quickReveal(task);
                else soonest = Math.min(soonest, task.readyAt + UNIT_STALE);
                continue;
              }
            }
          }
          if (free.size && building < cap) {
            launch(task, nearest(task));
            continue;
          }
          if (!persist || task.first) continue;
          // (what it types is found once it is ready, near when a cursor would set off)
          const typed = !!task.typing?.();
          const wait = typed ? TYPE_STALE : STALE;
          if ((typed ? waitingTyped >= count * TYPE_QUEUE : waiting >= count) || now - task.readyAt > wait) quickReveal(task);
          else {
            if (typed) waitingTyped++;
            else waiting++;
            soonest = Math.min(soonest, task.readyAt + wait);
          }
        }
      } while (again && state === "running");
      dispatching = false;
      live.cards = activeUnits.size;
      live.cardsMax = Math.max(live.cardsMax, live.cards);
      if (state !== "running") return;
      // (the first blocks all done, some of them taken away by the page before they were)
      if (firstLeft > 0 && !tasks.some((t) => t.first)) {
        firstLeft = 0;
        options.onFirstBuilt?.();
      }
      if (soonest < Infinity) staleTimer = setTimeout(dispatch, Math.max(16, soonest - performance.now() + 5));
      // A one-off swarm: once every task is taken, each free cursor leaves.
      if (!persist && tasks.every((t) => t.taken))
        for (const c of [...free]) {
          free.delete(c);
          exits.push(tween(0.2).then(() => move(c, c.offstage(), 0.9, easeIn)));
          if (++leaving === count) Promise.all(exits).then(() => settleAll(tween)).then(() => end(true), fail);
        }
    };

    // AIP: a persistent swarm pauses while the tab is hidden (its timers would otherwise go on).
    const onVisible = () => {
      if (state !== "running") return;
      if (document.hidden) {
        paused = true;
        cancelAnimationFrame(frame);
        frame = 0;
        clearTimeout(staleTimer);
        for (const c of cursors) {
          clearTimeout(c.timer);
          c.anim?.pause();
        }
      } else if (paused) {
        paused = false;
        last = 0;
        const now = performance.now();
        for (const t of tasks) if (t.readyAt) t.readyAt = now;
        kick();
        for (const c of cursors) if (c.idle) c.anim ? c.anim.play() : drift(c, 300);
        dispatch();
      }
    };
    if (persist) {
      document.addEventListener("visibilitychange", onVisible);
      live.listeners++;
      cleanups.push(() => {
        document.removeEventListener("visibilitychange", onVisible);
        live.listeners--;
      });
    }
    cleanups.push(() => {
      clearTimeout(staleTimer);
      for (const c of cursors) clearTimeout(c.timer);
    });
    cleanups.push(observe(wake));

    /** Removes everything the swarm added; `completed` decides whether onDone runs. */
    let exitTimer = 0;
    const end = (completed) => {
      if (state === "ended") return;
      state = "ended";
      live.cards = 0;
      cancelAnimationFrame(frame);
      clearTimeout(exitTimer);
      active.forEach((tw) => tw.reject(ABORT));
      active.clear();
      wake();
      cleanups.splice(0).reverse().forEach((fn) => fn());
      if (completed) onDone?.();
      resolveFinished();
    };

    // AIP: a persistent swarm's end. The page first and at once: every block still hidden
    // shows, the observers go. Then the cursors fly outwards and fade, with the layer, in 300ms.
    const leave = () => {
      const at = cursors.map((c) => here(c, true));
      state = "leaving";
      cancelAnimationFrame(frame);
      frame = 0;
      active.forEach((tw) => tw.reject(ABORT));
      active.clear();
      cleanups.splice(1).reverse().forEach((fn) => fn());
      cursors.forEach((c, i) => {
        c.anim?.cancel();
        c.anim = null;
        const p = at[i];
        const a = Math.atan2(p.y - innerHeight / 2, p.x - innerWidth / 2);
        const q = { x: p.x + Math.cos(a) * 90, y: p.y + Math.sin(a) * 90 };
        c.node.style.transform = T(p);
        c.node.animate([{ transform: T(p) }, { transform: T(q) }], { duration: 260, easing: "ease-in", fill: "forwards" });
      });
      stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" });
      exitTimer = setTimeout(() => end(true), 280);
    };

    const begin = () => {
      if (state !== "idle") return;
      state = "running";
      live.cards = live.cardsMax = 0;
      // AIP: the cursors join one by one (upstream: each pulls tasks after the same delay).
      cursors.forEach((c, a) =>
        tween(a * 0.2).then(() => {
          if (state !== "running") return;
          free.add(c);
          dispatch();
          if (free.has(c)) goIdle(c);
        }, fail),
      );
    };

    if (start === "now") begin();
    else {
      // Start once the first task scrolls into view.
      const waitForView = async () => {
        while (state === "idle" && !tasks.some((t) => t.seen)) await new Promise((r) => wakers.add(r));
        begin();
      };
      waitForView();
    }

    return {
      finished,
      /** Jumps to the finished result and removes the swarm; onDone runs. */
      finish() {
        if (state === "idle") return end(true);
        if (state !== "running") return;
        // AIP: a persistent swarm ends (see leave).
        if (persist) return leave();
        done = true;
        wake();
        [...active].forEach((tw) => settle(tw, 1));
      },
      /** Removes everything now, wherever the build is; onDone does not run. */
      destroy() {
        end(false);
      },
      /** Changes the speed while it runs: 2 is twice as fast. */
      setSpeed(value) {
        if (value > 0) speed = value;
      },
      /** AIP: every task waiting, and every one being drawn, finishes now; a persistent swarm goes on. */
      flush() {
        if (state !== "running") return;
        rush = true;
        [...active].forEach((tw) => settle(tw, 1));
        stamp++;
        if (persist) for (const t of [...tasks]) if (!t.taken) quickReveal(t, true);
        setTimeout(() => (rush = false), 0);
      },
    };
  }

  // AIP: every block given is already in view, so all are seen at once (upstream: viewWatcher,
  // an IntersectionObserver per block).
  const seenNow = (tasks) => (wake) => {
    tasks.forEach((t) => (t.seen = true));
    wake();
    return () => {};
  };

  function shouldSkip(nodes) {
    // AIP: the page's own reduced-motion setting (Display options, else the system's).
    const reduced = typeof motionReduced === "function" ? motionReduced() : matchMedia("(prefers-reduced-motion: reduce)").matches;
    return reduced || nodes.length === 0;
  }

  // AIP: a block's part inside the viewport and inside every ancestor that clips it (a
  // sideways scroller, say), or null when none of it shows.
  function visibleRect(node) {
    const r = node.getBoundingClientRect();
    let l = Math.max(0, r.left), t = Math.max(0, r.top), rt = Math.min(innerWidth, r.right), b = Math.min(innerHeight, r.bottom);
    for (let p = node.parentElement; p && p !== document.body && l < rt && t < b; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.position === "fixed") break;
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const q = p.getBoundingClientRect();
      if (cs.overflowX !== "visible") (l = Math.max(l, q.left)), (rt = Math.min(rt, q.right));
      if (cs.overflowY !== "visible") (t = Math.max(t, q.top)), (b = Math.min(b, q.bottom));
    }
    return rt - l >= 8 && b - t >= 8 ? { left: l, top: t, width: rt - l, height: b - t, right: rt, bottom: b } : null;
  }

  // AIP: the same, live, for a block that moves while it builds (a persistent swarm): its
  // clipping ancestors are found once, then each read takes the rectangles alone. A block out
  // of sight gives its whole box, so a cursor drawing it follows it off the screen.
  function clippers(node) {
    const out = [];
    for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.position === "fixed") break;
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") out.push({ p, x: cs.overflowX !== "visible", y: cs.overflowY !== "visible" });
    }
    return out;
  }
  function viewPart(node, clips) {
    const r = node.getBoundingClientRect();
    let l = Math.max(0, r.left), t = Math.max(0, r.top), rt = Math.min(innerWidth, r.right), b = Math.min(innerHeight, r.bottom);
    for (const c of clips) {
      if (!(l < rt && t < b)) break;
      const q = c.p.getBoundingClientRect();
      if (c.x) (l = Math.max(l, q.left)), (rt = Math.min(rt, q.right));
      if (c.y) (t = Math.max(t, q.top)), (b = Math.min(b, q.bottom));
    }
    return l < rt && t < b ? { left: l, top: t, width: rt - l, height: b - t, right: rt, bottom: b } : null;
  }
  function liveRect(node, clips) {
    const r = viewPart(node, clips);
    if (r) return r;
    const { left, top, width, height, right, bottom } = node.getBoundingClientRect();
    return { left, top, width, height, right, bottom };
  }

  /**
   * Builds live page elements in place. Every block is hidden, then a cursor drags out its box and
   * it sweeps in, or (AIP) types its text in. A block inside another block waits for it.
   * Blocks below the fold wait until they scroll into view.
   */
  function swarmBuildPage(blocks = "[data-swarm-block]", options = {}) {
    // Unique, connected and rendered: a display:none block would never scroll into view.
    const list = typeof blocks === "string" ? document.querySelectorAll(blocks) : (blocks ?? []);
    const nodes = [...new Set(list)].filter(
      (n) => n instanceof Element && n.isConnected && n.checkVisibility?.() !== false,
    );
    const unpend = () => nodes.forEach((n) => n.removeAttribute("data-swarm-pending"));
    if (shouldSkip(nodes)) {
      unpend();
      options.onDone?.();
      return stopped;
    }
    const typeSpeed = options.typeSpeed > 0 ? options.typeSpeed : 1;
    // AIP: the longest a block types, in the swarm's seconds (at typeSpeed 1), so a page with a
    // lot of text keeps its pace.
    const typeMax = options.typeMax > 0 ? options.typeMax : 4.5;
    // AIP: persistent mode: { blocks: a selector for every block it may build, accept(node):
    // whether to build one that comes, built: blocks on screen now that are left as they are }.
    const persist = options.persist || null;
    const built = new WeakSet(persist?.built || []);
    // AIP: a block inside another that builds itself, so the outer one does not type its text.
    // (A persistent swarm finds its blocks later, by the selector; the ones left as they are
    // show with the block around them, typed with it.)
    const isBlock = persist ? (n) => n.matches(persist.blocks) && !built.has(n) : (n) => byNode.has(n);
    // AIP: the fades of the controls in blocks being typed, cancelled if the swarm ends.
    const fading = new Set();

    // Document order is reading order: top to bottom, parents before children.
    const tasks = nodes.map((node) => ({ node, seen: false, first: !!persist }));
    const byNode = new Map(tasks.map((t) => [t.node, t]));
    tasks.forEach((task) => {
      for (let p = task.node.parentElement; p && !task.parent; p = p.parentElement) task.parent = byNode.get(p);
    });
    let expand = () => {};
    const setup = (task) => {
      const { node } = task;
      if (persist) {
        // AIP: measured live, at most once a frame (the page scrolls under a persistent swarm).
        const clips = clippers(node);
        let at = -1;
        let box = null;
        task.rect = () => {
          if (at !== stamp || !box) {
            at = stamp;
            if (node.isConnected || !box) box = liveRect(node, clips);
          }
          return box;
        };
        task.size = () => {
          const r = task.rect();
          return { width: r.width, height: r.height };
        };
      } else {
        // AIP: measured once, the part in view (upstream: getBoundingClientRect on every call).
        const box = visibleRect(node) || node.getBoundingClientRect();
        task.rect = () => box;
        task.size = () => ({ width: box.width, height: box.height });
      }
      task.radius = getComputedStyle(node).borderRadius;
      // AIP: what it types, found as its cursor sets off (the page may have changed since it was
      // hidden; the blocks inside it are known by then), or null.
      let typing;
      task.typing = () => (typing === undefined ? (typing = typeable(node, isBlock, options.typeInto)) : typing);
      // AIP: where the I-beam goes to type at `offset` in its text (the bar on the gap before
      // that character, its middle on the line's), kept inside the block's part on screen.
      // Measured at most once per stamp, the last point kept while a gap has no box.
      let caret = null, caretStamp = -1, caretOffset = -1;
      task.caretAt = (offset) => {
        if (caretStamp === stamp && caretOffset === offset && caret) return caret;
        caretStamp = stamp;
        caretOffset = offset;
        const box = task.rect();
        const { parts } = typing;
        const part = parts.find((p) => p.end > offset) || parts.at(-1);
        const at = document.createRange();
        at.setStart(part.node, Math.max(0, Math.min(part.node.length, offset - part.start)));
        const r = at.getBoundingClientRect();
        if (r.height || !caret) {
          const mid = r.height ? r.top + r.height / 2 : box.top + 10;
          caret = { x: Math.max(box.left, Math.min(box.right, r.height ? r.left : box.left)),
            y: Math.max(box.top, Math.min(box.bottom, mid)) - 10 };
        }
        return caret;
      };
      task.reveal = async (tween, cursor, fast) => {
        // AIP: the blocks inside it are hidden before it shows (see expand).
        expand(task);
        const text = task.typing();
        unveil(task, text ? task.clip : sweep(0));
        // Focusable again as soon as it starts to show, unless another swarm still hides it.
        if (owned.get(node)?.count <= 1) node.inert = task.inert;
        if (!text) {
          await tween(0.45, (t) => put(node, "clipPath", sweep(easeOut(t))));
          put(node, "clipPath", task.clip);
          return;
        }
        // AIP: the controls and icons among the text fade in as it starts (Web Animations, so no
        // style is written on them), to the opacity each has.
        for (const c of text.controls) {
          if (!c.isConnected) continue;
          const a = c.animate({ opacity: [0, getComputedStyle(c).opacity] }, { duration: 300, easing: "ease-out" });
          fading.add(a);
          a.onfinish = a.oncancel = () => fading.delete(a);
        }
        // A range per text node, from the typing point to the node's end, hidden by the highlight;
        // a node typed through drops out. (The text between them, in controls, is not touched.)
        const { parts, head } = text;
        const ranges = parts.map((p) => {
          const r = document.createRange();
          r.selectNodeContents(p.node);
          return r;
        });
        let highlight = CSS.highlights.get(typeHighlight);
        if (!highlight) CSS.highlights.set(typeHighlight, highlight = new Highlight());
        ranges.forEach((r) => highlight.add(r));
        task.restore = () => {
          ranges.forEach((r) => highlight.delete(r));
          if (!highlight.size && CSS.highlights.get(typeHighlight) === highlight) CSS.highlights.delete(typeHighlight);
        };
        let i = 0;
        const typeTo = (n) => {
          while (i < parts.length && parts[i].end <= n) highlight.delete(ranges[i++]);
          // (the page may have changed a node's text meanwhile: kept inside it)
          if (i < parts.length && n > parts[i].start) ranges[i].setStart(parts[i].node, Math.min(parts[i].node.length, n - parts[i].start));
        };
        try {
          const offset = typingSteps(text.text.slice(0, head));
          let n = -1;
          // (about 20 keys a second at typeSpeed 1, before the swarm's own speed; a cursorless
          // block, `fast`, in a third of that)
          await tween(Math.min(typeMax, 0.25 + head * 0.05) / typeSpeed / (fast ? 3 : 1), (t) => {
            if (task.restore === null) return;
            const next = offset(t);
            if (next === n) return;
            typeTo(n = next);
            if (cursor) cursor.from = cursor.to = task.caretAt(Math.min(n, text.text.length - 1));
          });
        } finally {
          // (past `head`, the rest of a long text shows at once)
          task.restore?.();
          task.restore = null;
        }
      };
      // AIP: a block that comes in without a cursor: a short sweep, or at once without a tween.
      task.quick = async (tween) => {
        // (one with text of its own types it, quickly, with no cursor: the page types as it
        // scrolls, it does not sweep in)
        if (tween && task.typing()) return task.reveal(tween, null, true);
        expand(task);
        unveil(task, tween ? sweep(0) : task.clip);
        if (owned.get(node)?.count <= 1) node.inert = task.inert;
        if (tween) await tween(0.5, (t) => put(node, "clipPath", sweep(easeOut(t))));
        put(node, "clipPath", task.clip);
      };
    };
    tasks.forEach(setup);
    // Hides a block (out of the tab order and the accessibility tree too). AIP: a persistent
    // swarm hides it with opacity until it starts to show (see below).
    const hide = (t) => {
      ({ clip: t.clip, opacity: t.opacity, inert: t.inert } = hold(t.node));
      if (persist) put(t.node, "opacity", "0", true);
      else put(t.node, "clipPath", HIDDEN, true);
      t.node.inert = true;
    };
    // AIP: from opacity to the clip-path that sweeps it in (the sweep's start, or none).
    const unveil = (t, clip) => {
      if (!persist) return;
      put(t.node, "clipPath", clip);
      put(t.node, "opacity", t.opacity);
    };

    const prepare = () => {
      tasks.forEach(hide);
      unpend();
      // (byNode: every task of a one-off swarm; the ones still hidden of a persistent one)
      return () => {
        fading.forEach((a) => a.cancel());
        byNode.forEach((t) => {
          t.restore?.();
          release(t.node);
        });
      };
    };

    if (!persist)
      return runSwarm(tasks, {
        prepare,
        observe: seenNow(tasks),
        settleAll: async () => {},
        options,
      });

    // ----------------------------------------------------------------------------------------
    // AIP: persistent mode. Blocks nest (a card in its time block), and the swarm follows the
    // nesting: a block is watched (an IntersectionObserver with a margin of half a screen) only
    // once the block around it is built or there is none, as one that is hidden hides the
    // blocks inside it. A block coming near is hidden; one in view (a second observer, no
    // margin, so clipping by a sideways scroller counts) is ready to build. It is hidden with
    // opacity until it starts to show, not clip-path: an IntersectionObserver counts a block's
    // own clip-path, so a block hidden by it would never be seen. As a block starts
    // to show, the blocks inside it on screen are hidden first, so they never flash, and the
    // rest watched. A block the page adds (a MutationObserver) is hidden at once if it is
    // near the screen. A built block stays built; its style attribute goes back as it was then.
    const SEL = persist.blocks;
    const accept = persist.accept || (() => true);
    let nearIO = null;
    let seenIO = null;
    const outer = (d) => d.parentElement?.closest(SEL) || null;
    const kids = (node) => [...node.querySelectorAll(SEL)].filter((d) => outer(d) === node);
    const close = (d) => {
      const r = d.getBoundingClientRect();
      return (r.width || r.height) && r.bottom > -120 && r.top < innerHeight + 120 && r.right > -120 && r.left < innerWidth + 120;
    };
    const pend = (node, parent) => {
      const task = { node, seen: false, parent: parent || undefined };
      setup(task);
      hide(task);
      tasks.push(task);
      byNode.set(node, task);
      seenIO.observe(node);
      return task;
    };
    // A block near the screen: hidden and queued, or (one not to build) left alone, with the
    // blocks inside it looked at in its place.
    const consider = (node) => {
      if (built.has(node) || byNode.has(node) || !node.isConnected) return;
      nearIO.unobserve(node);
      const up = outer(node);
      // (a block of less than 8px either way is left as it is, as the first build does)
      const r = node.getBoundingClientRect();
      if (accept(node) && r.width >= 8 && r.height >= 8) pend(node, up ? byNode.get(up) : null);
      else {
        built.add(node);
        expand({ node });
      }
    };
    const look = (d) => {
      if (built.has(d) || byNode.has(d)) return;
      if (close(d)) consider(d);
      else nearIO.observe(d);
    };
    expand = (task) => {
      if (task.expanded) return;
      task.expanded = true;
      for (const d of kids(task.node)) {
        if (byNode.has(d)) continue;
        if (built.has(d)) expand({ node: d });
        else look(d);
      }
    };

    const observe = (wake) => {
      nearIO = new IntersectionObserver(
        (entries) => {
          for (const e of entries) if (e.isIntersecting) consider(e.target);
          wake();
        },
        { rootMargin: "50% 25%", scrollMargin: "50%" },
      );
      seenIO = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const t = byNode.get(e.target);
          if (t) t.seen = e.isIntersecting;
        }
        wake();
      });
      // The page renders more: a block added is looked at unless the block around it is still
      // waiting to show (it looks at its own when it does). A hidden block the page takes away
      // before its cursor came is let go (the page may keep it, a list cached for later).
      const mo = new MutationObserver((records) => {
        for (const t of [...byNode.values()])
          if (!t.taken && !t.node.isConnected) {
            release(t.node);
            byNode.delete(t.node);
            seenIO.unobserve(t.node);
            if (tasks.includes(t)) tasks.splice(tasks.indexOf(t), 1);
          }
        for (const r of records)
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1 || !n.isConnected || n.closest(".swarm-egg")) continue;
            const up = n.parentElement?.closest(SEL) || null;
            if (up && !built.has(up) && !byNode.get(up)?.expanded) continue;
            const tops = n.matches(SEL) ? [n] : [...n.querySelectorAll(SEL)].filter((d) => outer(d) === up);
            tops.forEach(look);
          }
        wake();
      });
      live.observers += 3;
      // The blocks given are on screen; the observer tells when one leaves before it is drawn.
      tasks.forEach((t) => {
        t.seen = true;
        seenIO.observe(t.node);
      });
      // Every other block, from the outside in: around the ones given, or left as they are.
      for (const n of document.querySelectorAll(SEL)) {
        if (outer(n) || n.closest("dialog, .swarm-egg")) continue;
        if (byNode.has(n)) continue;
        if (built.has(n)) expand({ node: n });
        else nearIO.observe(n);
      }
      mo.observe(document.body, { childList: true, subtree: true });
      wake();
      return () => {
        nearIO.disconnect();
        seenIO.disconnect();
        mo.disconnect();
        live.observers -= 3;
      };
    };

    return runSwarm(tasks, {
      prepare,
      observe,
      settleAll: async () => {},
      // Built: its style attribute back as it was, and the blocks inside it watched.
      onBuilt: (task) => {
        if (!byNode.has(task.node)) return;
        byNode.delete(task.node);
        task.restore?.();
        release(task.node);
        built.add(task.node);
        seenIO?.unobserve(task.node);
      },
      options,
    });
  }

  // ------------------------------------------------------------------------------------------
  // AIP: everything below is ours: the glue that points swarm-build at the current view.

  // What gets rebuilt, from the outside in (the engine nests them: a card waits for its block).
  const SWARM_BLOCKS = [
    "header.hero", ".hero-main > h1", ".hero-main .sub-full", ".hero-main .sub-short", ".hero-nn",
    ".toolbar", ".schedule-nav > *", ".searchbox", ".controls > button", ".result-row",
    "#agenda > *", ".week-ov > *", ".hz-day > *", ".vt-wrap > *",
    ".block-time", ".day-head", ".card", ".card-head", ".card-head > h3", ".talks > li", ".t-title",
    "#agenda .abstract > p", "#agenda .desc > p", ".hz-label", ".hz-bar", ".week-dayh", ".week-blk",
    ".vt-ch", ".vt-card", ".ag-day", ".ag-row", ".people-list > *",
    "footer .cols > *", "footer h2", "footer .foot-display", "footer .foot-tips > li",
    "footer .foot-links > li", "footer .foot-facts > div", "footer .foot-egg",
  ].join(",");
  // The cards it builds one at a time (a crew on each: swarmBuildPage's unitOf): a header, the
  // toolbar, a session's card, a My agenda row or day, a person, a column of the footer; in a
  // calendar not each bar (one block apiece: a crew of four on a bar left most of them idle,
  // and Horizontal's first screen took 7s) but what holds a few: a stream's lane in Horizontal,
  // a slot's group in a day's grid, a day's column in the week. A block in none is a card of
  // its own (a time block's frame, its time).
  const SWARM_CARDS = [
    "header.hero", ".toolbar", ".card", ".ag-row", ".ag-day", ".hz-lane", ".vt-grp", ".vt-ch", ".week-col", ".week-dayh",
    ".people-list > *", "footer .cols > *",
  ].join(",");
  const swarmCard = (n) => n.closest(SWARM_CARDS);
  const SWARM_CAP = 48; // blocks at most in the first build; the smallest leaves past it come in with their parent
  const SWARM_AT_ONCE = 12; // blocks drawn at once, once the swarm stays
  const SWARM_NAMES = ["Curie", "Feynman", "Noether", "Bose", "Meitner", "Dirac", "Bragg", "Wu",
    "Raman", "Payne-Scott", "Pauli", "Rubin", "Fermi", "Oliphant"];
  // The stream colours (their solid fills, which carry white text in light and dark), then ink.
  const SWARM_INKS = ["aip", "anzcop", "commad", "focus", "poster", "events", "special", "edu"]
    .map((k) => [`--${k}-fill`, "--fill-ink"]).concat([["--accent", "--accent-ink"]]);

  function swarmAgents(n) {
    const cs = getComputedStyle(document.documentElement);
    const v = (k, d) => cs.getPropertyValue(k).trim() || d;
    return SWARM_NAMES.slice(0, n).map((name, i) => {
      const [bg, ink] = SWARM_INKS[i % SWARM_INKS.length];
      return { name, color: v(bg, "#16181c"), text: v(ink, "#fff") };
    });
  }

  // A block the swarm may build: not in a dialog or a hidden part, and showing.
  const swarmOk = (n) => !n.closest("dialog, [hidden], .swarm-egg") && n.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false;
  // One that comes later, as the reader scrolls. Its own opacity, not its ancestors': it is
  // looked at as the block around it starts to show, still hidden by the swarm's opacity 0
  // (checkVisibility's opacityProperty counted that, and every block inside another was left
  // as it was: on a phone, after a scroll, nothing but the outermost blocks was built). And
  // not the toolbar's: its parts that show only as it folds (the search button) come in
  // while its fold fades them in by inline opacity of its own, which the swarm would take
  // for theirs and put back once the fold was over.
  const swarmLater = (n) => !n.closest("dialog, [hidden], .swarm-egg, .sticky-wrap")
    && n.checkVisibility?.({ visibilityProperty: true }) !== false && getComputedStyle(n).opacity !== "0";

  // The blocks of what is on screen now, parents first (document order), within the cap; and
  // all those on screen (the ones past the cap are left as they are, and count as built).
  function swarmPickAll() {
    const seen = [...document.querySelectorAll(SWARM_BLOCKS)].filter((n) => swarmOk(n) && visibleRect(n));
    const isLeaf = (n) => !seen.some((m) => m !== n && n.contains(m));
    let pick = seen;
    if (pick.length > SWARM_CAP) {
      const area = (n) => { const r = visibleRect(n); return r.width * r.height; };
      const leaves = pick.filter(isLeaf).sort((a, b) => area(a) - area(b));
      const drop = new Set(leaves.slice(0, pick.length - SWARM_CAP));
      pick = pick.filter((n) => !drop.has(n));
    }
    return { pick, seen };
  }
  const swarmPick = () => swarmPickAll().pick;

  let swarmNow = null; // the running swarm, if any

  function swarmSay(msg) {
    const live = document.getElementById("swarmLive");
    if (!live) return;
    live.textContent = "";
    setTimeout(() => (live.textContent = msg), 60);
  }

  // The reader's last place in the program: the scroll, whenever the program (#main) fills at
  // least half the screen. In memory only. The button is in the footer, so a press first goes
  // back there, and the swarm rebuilds the program, not the footer.
  const swarmMain = () => document.getElementById("main");
  const programFills = () => {
    const r = swarmMain()?.getBoundingClientRect();
    return !!r && Math.min(innerHeight, r.bottom) - Math.max(0, r.top) >= innerHeight / 2;
  };
  let swarmPlace = null, swarmPending = 0;
  addEventListener("scroll", () => {
    if (swarmPending) return;
    swarmPending = requestAnimationFrame(() => { swarmPending = 0; if (programFills()) swarmPlace = scrollY; });
  }, { passive: true });

  // Where a press goes: the last place, else the top of the program (the toolbar stuck, the
  // day's first block just under it).
  function swarmTarget() {
    if (swarmPlace !== null) return swarmPlace;
    const agenda = document.getElementById("agenda") || swarmMain();
    const bar = document.querySelector(".sticky-wrap");
    return agenda.getBoundingClientRect().top + scrollY - (bar ? bar.getBoundingClientRect().height : 0);
  }

  // About 500ms, eased (instant under reduced motion), then until the page holds still: two
  // frames with the same scroll and height, 800ms at most (the list lays out more as it shows).
  function swarmGo(y, instant) {
    const max = () => document.documentElement.scrollHeight - innerHeight;
    const to = Math.max(0, Math.min(max(), Math.round(y)));
    const from = scrollY;
    const jump = (v) => scrollTo({ left: scrollX, top: v, behavior: "instant" });
    return new Promise((done) => {
      const settle = () => {
        const t0 = performance.now();
        let last = "", same = 0;
        const step = () => {
          const at = scrollY + "/" + document.documentElement.scrollHeight;
          same = at === last ? same + 1 : 0;
          last = at;
          if (same >= 2 || performance.now() - t0 > 800) done();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      };
      if (instant || Math.abs(to - from) < 2) { jump(to); return settle(); }
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / 500);
        jump(from + (to - from) * easeInOut(t));
        if (t < 1) requestAnimationFrame(step);
        else settle();
      };
      requestAnimationFrame(step);
    });
  }

  // At the end: focus on the program, say where the reader is.
  function swarmLand(persisted) {
    swarmNow = null;
    const main = swarmMain();
    if (main) {
      const temp = !main.hasAttribute("tabindex");
      if (temp) {
        main.setAttribute("tabindex", "-1");
        main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
      }
      main.focus({ preventScroll: true });
    }
    swarmSay((persisted ? "Swarm mode is off. " : "Rebuilt by the swarm. ") +
      (programFills() ? "You're at the program. " : "") + "(The button that did it is in the footer, under Tips.)");
  }

  // Reduced motion: no cursors, just a short dip to the page's ground and back.
  function swarmFade() {
    const veil = el("div", { position: "fixed", inset: "0", background: "var(--bg)", pointerEvents: "none", zIndex: "2147483000", opacity: "0" });
    veil.className = "swarm-egg-fade";
    veil.setAttribute("aria-hidden", "true");
    veil.inert = true;
    document.body.appendChild(veil);
    const a = veil.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 560, easing: "ease-in-out" });
    swarmNow = { finish: () => a.finish() };
    const done = () => { veil.remove(); swarmLand(false); };
    a.finished.then(done, done);
  }

  // Window listeners, counted (for tests/swarm.js).
  const swarmOn = (t, f, o) => { addEventListener(t, f, o); live.listeners++; };
  const swarmOff = (t, f, o) => { removeEventListener(t, f, o); live.listeners--; };

  async function swarmPlay() {
    if (swarmNow) return swarmNow.finish();
    const reduced = typeof motionReduced === "function" && motionReduced();
    // The press is the reader's go-ahead to move: back to the program when it is not on screen.
    if (!programFills()) {
      swarmNow = { finish() {} }; // (a second press while it moves does nothing)
      await swarmGo(swarmTarget(), reduced);
      swarmNow = null;
    }
    const coarse = matchMedia("(pointer: coarse)").matches;
    const stop = coarse ? "Tap anywhere, or press any key, to stop." : "Press any key, or click anywhere, to stop.";
    swarmSay(reduced
      ? "Just for fun: the program fades out and back. Nothing on it changes."
      : "Just for fun: swarm mode is on. A swarm of cursors redraws the program, and keeps redrawing what comes into view as you scroll. Nothing on it changes. " + stop);
    // (for tests/swarm.js: the page as it is here, at the place, is what comes back)
    document.dispatchEvent(new CustomEvent("swarm-egg-start"));
    // Reduced motion: no swarm mode, the short fade only.
    if (reduced) return swarmFade();
    const { pick: nodes, seen } = swarmPickAll();
    const n = nodes.length;
    if (!n) return swarmLand(false);
    // Pace of the first build: about 4s whatever the view (3s at Fast, 5s at Extra slow in
    // Display options), each cursor's block reckoned at 2.2 of the swarm's seconds (most now
    // type, at a person's pace). Then each block that comes in takes about a second.
    const sp = document.documentElement.dataset.speed;
    const target = { fast: 3, xslow: 5 }[sp] || 4;
    const pace = { fast: 3, xslow: 1.8 }[sp] || 2.4;
    // Enough cursors to keep up with a scroll, fewer on a phone's narrow screen.
    const most = Math.min(SWARM_NAMES.length, SWARM_AT_ONCE, innerWidth < 600 ? 6 : 12);
    const nAgents = Math.min(most, Math.max(5, Math.ceil(n / 3.5)));
    const est = Math.ceil(n / nAgents) * 2.2 + (nAgents - 1) * 0.2 * 0.5 + 1.2;
    const speed = Math.min(3.4, Math.max(1, est / target));
    const picked = new Set(nodes);
    const swarm = swarmBuildPage(nodes, {
      agents: swarmAgents(nAgents), speed, typeSpeed: 1.4, typeMax: 2.8, typeInto: ".t-open", unitOf: swarmCard, className: "swarm-egg", cap: SWARM_AT_ONCE,
      hint: coarse ? "Tap or press any key to stop" : "Press any key or click to stop",
      persist: { blocks: SWARM_BLOCKS, accept: swarmLater, built: seen.filter((x) => !picked.has(x)) },
      onFirstBuilt: () => { swarm.setSpeed(pace); live.phase = "on"; },
    });
    swarmNow = swarm;
    live.phase = "first";

    // Scrolling (a wheel, a swipe, the scrollbar) goes on as usual. Any key, a click or a tap
    // stops it, and does nothing else: the key and the click are swallowed, with the presses
    // around a click (so no focus moves, no text selection starts). A touch may be the start
    // of a scroll, so it stops it only once it has lifted as a tap: not moved more than 10px,
    // within 700ms, and not taken by the browser for a scroll (pointercancel). (Not by its click:
    // where the page handles a touch itself, a calendar's bar or day, no click may come.) The
    // page's own pointer handlers do not see a touch meanwhile; its touch events, and the
    // browser's scrolling, go on. A narrower or wider window reveals all that waits and goes
    // on (a phone's bars coming and going change only the height).
    let eat = 0;
    let tap = null;
    const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const end = () => { eat = performance.now(); swarm.finish(); };
    const onKey = (e) => { if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return; swallow(e); swarm.finish(); };
    const onDown = (e) => {
      if (e.pointerType === "touch") {
        e.stopImmediatePropagation();
        if (e.isPrimary) tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
        return;
      }
      const root = document.documentElement;
      if (e.target === root && (e.clientX >= root.clientWidth || e.clientY >= root.clientHeight)) return;
      swallow(e);
      end();
    };
    const far = (e, t) => Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10;
    const onMove = (e) => { if (tap && e.pointerId === tap.id && far(e, tap)) tap = null; };
    const onCancel = (e) => { if (tap && e.pointerId === tap.id) tap = null; };
    const onUp = (e) => {
      if (e.pointerType !== "touch") return;
      e.stopImmediatePropagation();
      const t = tap;
      tap = null;
      if (!t || e.pointerId !== t.id || far(e, t) || performance.now() - t.t > 700) return;
      swallow(e);
      end();
    };
    const onEat = (e) => { if (performance.now() - eat < 1000) swallow(e); };
    const onClick = (e) => {
      if (performance.now() - eat < 1000) return swallow(e);
      if (!e.isTrusted) return;
      swallow(e);
      end();
    };
    let w0 = innerWidth;
    const onResize = () => { if (innerWidth !== w0) { w0 = innerWidth; swarm.flush(); } };
    const eats = [["mousedown", onEat, true], ["mouseup", onEat, true], ["auxclick", onEat, true], ["contextmenu", onEat, true]];
    const on = [["keydown", onKey, true], ["pointerdown", onDown, true], ["pointermove", onMove, { capture: true, passive: true }],
      ["pointercancel", onCancel, true], ["pointerup", onUp, true], ["click", onClick, true], ["resize", onResize, false], ...eats];
    // From the next task on, so the press that started it does not end it.
    let armed = false;
    const arm = setTimeout(() => { armed = true; on.forEach((a) => swarmOn(...a)); }, 0);
    swarm.finished.then(() => {
      clearTimeout(arm);
      if (armed) on.forEach((a) => swarmOff(...a));
      // the click that stopped it may still come after this: keep eating it for a moment
      if (eat) {
        const late = [["click", onEat, true], ...eats];
        late.forEach((a) => swarmOn(...a));
        setTimeout(() => late.forEach((a) => swarmOff(...a)), 1000);
      }
      live.phase = "off";
      swarmLand(true);
    });
  }

  const btn = document.getElementById("swarmEggBtn");
  btn?.addEventListener("click", () => swarmPlay());

  return {
    play: swarmPlay,
    pick: swarmPick,
    get running() { return !!swarmNow; },
    // (for tests/swarm.js: what is live now; all 0 once a swarm has gone and its last click is eaten)
    debug: () => ({ ...live, layers: document.querySelectorAll(".swarm-egg").length }),
    // (for tests/swarm-typing.js: the typing rhythm, with a random source of the test's own)
    typingSteps,
    // (and the card a block belongs to, null: one of its own)
    card: swarmCard,
  };
})();
