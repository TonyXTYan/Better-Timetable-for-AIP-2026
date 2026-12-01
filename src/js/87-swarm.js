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
 *  - The cursor layer is inert as well as aria-hidden, and takes a class name.
 *  - Name tags use the page's font; drag boxes are tinted with their cursor's colour.
 *  - Blocks are measured once, as their part inside the viewport (a scroll ends the swarm, so
 *    nothing moves while it runs): no layout reads per frame, and a block that runs past the
 *    screen is drawn to the screen's edge.
 *  - Every block given is in view, so all are "seen" at once (upstream waits on an
 *    IntersectionObserver whose -10% bottom margin would never see a block at the very bottom).
 *  - Reduced motion follows the page's own setting (motionReduced()); the CSS fallback check
 *    for data-swarm-pending is dropped (the page has no such CSS).
 *  - release() also puts the style attribute back as it was written (or removes it), so the DOM
 *    comes back exactly as it was.
 *  - The glue at the end (swarmEgg) keeps the reader's last place in the program, goes back
 *    there on a press (the button is in the footer), picks the blocks on screen, sets the pace
 *    and wires the footer button, skipping, focus and the reduced-motion cross-fade.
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

  /** Plain text a block can type in, or null when it holds elements or too much text. */
  function typeable(node) {
    if (![...node.childNodes].every((n) => n.nodeType === Node.TEXT_NODE)) return null;
    const text = node.textContent;
    return text.trim().length > 0 && text.length <= 240 ? text : null;
  }

  /** Each block's own clip-path, kept while any swarm holds it, so overlapping swarms restore it once. */
  const owned = new WeakMap();
  function hold(node) {
    // AIP: also remember the style attribute as written (see release).
    const entry = owned.get(node) ?? { clip: node.style.clipPath, inert: node.inert, attr: node.getAttribute("style"), css: node.style.cssText, count: 0 };
    entry.count++;
    owned.set(node, entry);
    return entry;
  }
  function release(node) {
    const entry = owned.get(node);
    if (!entry || --entry.count > 0) return;
    owned.delete(node);
    node.style.clipPath = entry.clip;
    node.inert = entry.inert;
    // AIP: unless something else changed its inline style meanwhile, put the style attribute
    // back as it was written (or take it away), not as the browser writes it out again.
    if (node.style.cssText === entry.css) {
      if (entry.attr === null) node.removeAttribute("style");
      else node.setAttribute("style", entry.attr);
    }
  }

  const stopped = { finished: Promise.resolve(), finish() {}, destroy() {}, setSpeed() {} };

  /**
   * The shared engine: a swarm of cursors works through `tasks`. Each task is a rectangle the
   * cursor drags out, then a `reveal` tween. A task starts once it has scrolled into view and
   * its `parent` task is built.
   */
  function runSwarm(tasks, { prepare, observe, settleAll, onFrame = () => {}, options }) {
    const { start = "now", zIndex = 2147483000, onDone } = options;
    const agents = options.agents?.length ? options.agents : DEFAULT_AGENTS;
    let speed = options.speed > 0 ? options.speed : 1;

    let state = "idle"; // idle, running, ended
    let done = false; // finish() was called: every tween jumps to its end
    let resolveFinished;
    const finished = new Promise((r) => (resolveFinished = r));
    const cleanups = [];

    // One loop drives every tween, the cursors and the drag boxes.
    const active = new Set();
    let frame = 0;
    let last = 0;
    const settle = (tw, t) => {
      tw.update(t);
      if (t >= 1) {
        active.delete(tw);
        tw.resolve();
      }
    };
    const tick = (now) => {
      // Clamped so a tab coming back from the background doesn't jump to the end.
      const dt = last ? Math.min(now - last, 100) * speed : 0;
      last = now;
      for (const tw of [...active]) settle(tw, Math.min(1, (tw.t += dt / tw.duration)));
      render();
      frame = requestAnimationFrame(tick);
    };
    /** Animates t from 0 to 1 over `seconds`; rejects with ABORT once the swarm has ended. */
    const tween = (seconds, update = () => {}) =>
      new Promise((resolve, reject) => {
        if (state === "ended") return reject(ABORT);
        const tw = { t: 0, duration: Math.max(1, seconds * 1000), update, resolve, reject };
        if (done) settle(tw, 1);
        else active.add(tw);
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
    document.body.appendChild(stage);
    cleanups.push(() => stage.remove());
    cleanups.push(prepare());

    // Scheduling: agents pull the first task that is in view and whose parent is built.
    const wakers = new Set();
    const wake = () => {
      wakers.forEach((r) => r());
      wakers.clear();
    };
    cleanups.push(observe(wake));
    const next = async () => {
      for (;;) {
        if (state === "ended") throw ABORT;
        const task = tasks.find((t) => !t.taken && (done || t.seen) && (!t.parent || t.parent.built));
        if (task) {
          task.taken = true;
          return task;
        }
        if (tasks.every((t) => t.taken)) return null;
        await new Promise((r) => wakers.add(r));
      }
    };

    /** An anchor is a point in fractions of a task's rectangle, or in viewport pixels. */
    const resolve = (a) => {
      if (!a.task) return a;
      const r = a.task.rect();
      return { x: r.left + a.fx * r.width, y: r.top + a.fy * r.height };
    };

    const count = Math.max(1, Math.min(agents.length, tasks.length));
    const cursors = Array.from({ length: count }, (_, a) => {
      const agent = { text: "#fff", ...agents[a % agents.length] };
      const node = el("div", { position: "absolute", left: "0", top: "0", transformOrigin: "0 0" }, stage);
      node.appendChild(cursorIcon(agent.color));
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
      return { agent, node, label, flip: false, offstage, from: start, to: start, p: 1, ease: easeInOut, scale: 1 };
    });

    const boxes = new Set();
    const render = () => {
      onFrame();
      for (const c of cursors) {
        const a = resolve(c.from);
        const b = resolve(c.to);
        const t = c.ease(c.p);
        const x = lerp(a.x, b.x, t);
        c.node.style.transform = `translate3d(${x}px, ${lerp(a.y, b.y, t)}px, 0) scale(${c.scale})`;
        // Near the right edge the name tag sits left of the arrow, so it is never cut off.
        c.labelWidth ||= c.label.offsetWidth;
        const flip = x > innerWidth - c.labelWidth - 24;
        if (flip !== c.flip) {
          c.flip = flip;
          c.label.style.transform = flip ? "translateX(calc(-100% - 16px))" : "";
        }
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

    async function draw(c, task) {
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
      await task.reveal(tween, c);
      task.built = true;
      wake();
      tween(0.25, (t) => (box.node.style.opacity = String(1 - t)))
        .catch(() => {})
        .finally(() => {
          boxes.delete(box);
          box.node.remove();
        });
    }

    async function run() {
      frame = requestAnimationFrame(tick);
      await Promise.all(
        cursors.map(async (c, a) => {
          await tween(a * 0.2);
          for (let task = await next(); task; task = await next()) await draw(c, task);
        }),
      );
      const exits = cursors.map((c) => tween(0.2).then(() => move(c, c.offstage(), 0.9, easeIn)));
      await settleAll(tween);
      await Promise.all(exits);
    }

    /** Removes everything the swarm added; `completed` decides whether onDone runs. */
    const end = (completed) => {
      if (state === "ended") return;
      state = "ended";
      cancelAnimationFrame(frame);
      active.forEach((tw) => tw.reject(ABORT));
      active.clear();
      wake();
      cleanups.splice(0).reverse().forEach((fn) => fn());
      if (completed) onDone?.();
      resolveFinished();
    };

    const begin = () => {
      if (state !== "idle") return;
      state = "running";
      run().then(
        () => end(true),
        (error) => {
          if (error !== ABORT) console.error("swarm-build:", error);
          end(error !== ABORT);
        },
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

  /**
   * Builds live page elements in place. Every block is hidden, then a cursor drags out its box and
   * it sweeps in; plain-text blocks type themselves in. A block inside another block waits for it.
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

    // Document order is reading order: top to bottom, parents before children.
    const tasks = nodes.map((node) => ({ node, seen: false }));
    const byNode = new Map(tasks.map((t) => [t.node, t]));
    tasks.forEach((task) => {
      for (let p = task.node.parentElement; p && !task.parent; p = p.parentElement) task.parent = byNode.get(p);
      const { node } = task;
      // AIP: measured once, the part in view (upstream: getBoundingClientRect on every call).
      const box = visibleRect(node) || node.getBoundingClientRect();
      task.rect = () => box;
      task.size = () => ({ width: box.width, height: box.height });
      task.radius = getComputedStyle(node).borderRadius;
      task.text = typeable(node);
      task.reveal = async (tween) => {
        // Focusable again as soon as it starts to show, unless another swarm still hides it.
        if (owned.get(node)?.count <= 1) node.inert = task.inert;
        if (!task.text) {
          await tween(0.45, (t) => (node.style.clipPath = sweep(easeOut(t))));
          node.style.clipPath = task.clip;
          return;
        }
        // Type into one span holding a transparent copy of the rest, so the block keeps its size
        // and a flex block still has a single child.
        const original = [...node.childNodes];
        const typed = document.createTextNode("");
        const rest = el("span", { color: "transparent" });
        const line = el("span");
        line.append(typed, rest);
        node.replaceChildren(line);
        node.style.clipPath = task.clip;
        const text = task.text;
        const restore = () => node.replaceChildren(...original);
        task.restore = restore;
        await tween(Math.min(1.6, 0.15 + text.length * 0.03) / typeSpeed, (t) => {
          const n = Math.round(t * text.length);
          typed.data = text.slice(0, n);
          rest.textContent = text.slice(n);
        });
        restore();
        task.restore = null;
      };
    });

    const prepare = () => {
      tasks.forEach((t) => {
        ({ clip: t.clip, inert: t.inert } = hold(t.node));
        t.node.style.clipPath = HIDDEN;
        // Hidden blocks are out of the tab order and the accessibility tree.
        t.node.inert = true;
      });
      unpend();
      return () =>
        tasks.forEach((t) => {
          t.restore?.();
          release(t.node);
        });
    };

    return runSwarm(tasks, {
      prepare,
      observe: seenNow(tasks),
      settleAll: async () => {},
      options,
    });
  }

  // ------------------------------------------------------------------------------------------
  // AIP: everything below is ours: the glue that points swarm-build at the current view.

  // What gets rebuilt, from the outside in (the engine nests them: a card waits for its block).
  const SWARM_BLOCKS = [
    "header.hero", ".hero-main > h1", ".hero-main > .sub", ".hero-nn",
    ".toolbar", ".schedule-nav > *", ".searchbox", ".controls > button", ".result-row",
    "#agenda > *", ".week-ov > *", ".hz-day > *", ".vt-wrap > *",
    ".block-time", ".day-head", ".card", ".card-head", ".talks > li", ".hz-label", ".hz-bar", ".week-dayh", ".week-blk",
    ".vt-ch", ".vt-card", ".ag-day", ".ag-row", ".people-list > *",
    "footer .cols > *", "footer h2", "footer .foot-display", "footer .foot-tips > li",
    "footer .foot-links > li", "footer .foot-facts > div", "footer .foot-egg",
  ].join(",");
  const SWARM_CAP = 48; // blocks at most; the smallest leaves past it come in with their parent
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

  // The blocks of what is on screen now, parents first (document order), within the cap.
  function swarmPick() {
    const seen = [...document.querySelectorAll(SWARM_BLOCKS)].filter(
      (n) => !n.closest("dialog, [hidden], .swarm-egg") && n.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false && visibleRect(n),
    );
    const isLeaf = (n) => !seen.some((m) => m !== n && n.contains(m));
    let pick = seen;
    if (pick.length > SWARM_CAP) {
      const area = (n) => { const r = visibleRect(n); return r.width * r.height; };
      const leaves = pick.filter(isLeaf).sort((a, b) => area(a) - area(b));
      const drop = new Set(leaves.slice(0, pick.length - SWARM_CAP));
      pick = pick.filter((n) => !drop.has(n));
    }
    return pick;
  }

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

  // At the end, or on a skip: stay at the program, focus on it, say where the reader is.
  function swarmLand() {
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
    swarmSay("Rebuilt by the swarm. You're at the program. (The button that did it is in the footer, under Tips.)");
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
    const done = () => { veil.remove(); swarmLand(); };
    a.finished.then(done, done);
  }

  async function swarmPlay() {
    if (swarmNow) return swarmNow.finish();
    const reduced = typeof motionReduced === "function" && motionReduced();
    // The press is the reader's go-ahead to move: back to the program when it is not on screen.
    if (!programFills()) {
      swarmNow = { finish() {} }; // (a second press while it moves does nothing)
      await swarmGo(swarmTarget(), reduced);
      swarmNow = null;
    }
    swarmSay("Just for fun: a swarm of cursors is redrawing the program. Nothing on it changes. Press any key to skip.");
    // (for tests/swarm.js: the page as it is here, at the place, is what comes back)
    document.dispatchEvent(new CustomEvent("swarm-egg-start"));
    if (reduced) return swarmFade();
    const nodes = swarmPick();
    const n = nodes.length;
    if (!n) return swarmLand();
    // Pace: about 4s whatever the view (3s at Fast, 5s at Extra slow in Display options).
    const target = { fast: 3, xslow: 5 }[document.documentElement.dataset.speed] || 4;
    const nAgents = Math.min(SWARM_NAMES.length, Math.max(4, Math.ceil(n / 3.5)));
    const est = Math.ceil(n / nAgents) * 1.75 + (nAgents - 1) * 0.2 * 0.5 + 1.2;
    const speed = Math.min(3.4, Math.max(1, est / target));
    const swarm = swarmBuildPage(nodes, { agents: swarmAgents(nAgents), speed, typeSpeed: 1.6, className: "swarm-egg" });
    swarmNow = swarm;

    // Any key, click, scroll or resize skips to the end. A click that skips does nothing else.
    let eat = 0;
    const skip = () => swarm.finish();
    const onKey = (e) => { if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); skip(); };
    const onDown = () => { eat = performance.now(); skip(); };
    const onClick = (e) => { if (performance.now() - eat < 1000) { e.preventDefault(); e.stopPropagation(); eat = 0; } };
    // A wheel, a swipe or a key is a scroll by the reader. The page also nudges the scroll a
    // little by itself (the list's heights settle in idle time, and the browser keeps what is on
    // screen in place), so a window scroll counts only once it has gone a quarter screen (a
    // scrollbar drag).
    const y0 = scrollY;
    const onScroll = () => { if (Math.abs(scrollY - y0) > innerHeight / 4) skip(); };
    const on = [["keydown", onKey, true], ["pointerdown", onDown, true], ["click", onClick, true], ["wheel", skip, { passive: true }],
      ["touchmove", skip, { passive: true }], ["scroll", onScroll, { passive: true }], ["resize", skip, false]];
    // From the next task on, so the press that started it does not end it.
    const arm = setTimeout(() => on.forEach(([t, f, o]) => addEventListener(t, f, o)), 0);
    swarm.finished.then(() => {
      clearTimeout(arm);
      on.forEach(([t, f, o]) => removeEventListener(t, f, o));
      // the click that skipped still comes after this: keep eating it for a moment
      if (eat) { addEventListener("click", onClick, true); setTimeout(() => removeEventListener("click", onClick, true), 1000); }
      swarmLand();
    });
  }

  const btn = document.getElementById("swarmEggBtn");
  btn?.addEventListener("click", () => swarmPlay());

  return { play: swarmPlay, pick: swarmPick, get running() { return !!swarmNow; } };
})();

