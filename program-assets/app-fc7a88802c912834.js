// ---------- TeX in titles and abstracts ----------
// Some titles and abstracts arrive with their maths as TeX between single dollar signs
// ($\mu^+\mu^-$). texToUnicode sets what it can as plain Unicode (Greek, arrows, relations,
// accents, super- and subscripts). It works on one field at a time, pairing the dollar
// signs from left to right, and a segment it cannot set whole (a command it does not know,
// a subscript with no Unicode form, a display $$...$$, over 120 characters, or one that
// reads like prose, as "$5 and $6" would) is left exactly as it came, dollar signs
// included. It runs once over the program's titles and abstracts as the page loads, before
// anything is drawn or searched. Speakers and affiliations are not touched.
const TEX_SYM = {
  alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', varepsilon:'ε', zeta:'ζ', eta:'η', theta:'θ', vartheta:'ϑ',
  iota:'ι', kappa:'κ', lambda:'λ', mu:'μ', nu:'ν', xi:'ξ', pi:'π', varpi:'ϖ', rho:'ρ', varrho:'ϱ', sigma:'σ',
  varsigma:'ς', tau:'τ', upsilon:'υ', phi:'φ', varphi:'φ', chi:'χ', psi:'ψ', omega:'ω',
  Gamma:'Γ', Delta:'Δ', Theta:'Θ', Lambda:'Λ', Xi:'Ξ', Pi:'Π', Sigma:'Σ', Upsilon:'Υ', Phi:'Φ', Psi:'Ψ', Omega:'Ω',
  rightarrow:'→', to:'→', leftarrow:'←', leftrightarrow:'↔', pm:'±', mp:'∓', times:'×', cdot:'⋅', sim:'∼',
  approx:'≈', simeq:'≃', le:'≤', leq:'≤', ge:'≥', geq:'≥', neq:'≠', ll:'≪', gg:'≫', infty:'∞', partial:'∂',
  hbar:'ℏ', ell:'ℓ', prime:'′', circ:'∘',
  // a few more of the same kind that the program's own abstracts use
  ast:'*', propto:'∝', equiv:'≡', in:'∈', otimes:'⊗', ldots:'…',
  langle:'⟨', rangle:'⟩', dagger:'†', perp:'⊥', odot:'⊙', cdots:'⋯', vert:'|', nabla:'∇'
};
// (relations and arrows are set with a space each side; the other symbols, as in TeX, take no space after a command name)
const TEX_REL = '→←↔≤≥≠≪≫≈≃∼∝≡∈';
const TEX_OP = new Set(['rightarrow', 'to', 'leftarrow', 'leftrightarrow', 'pm', 'mp', 'times', 'cdot', 'sim', 'approx', 'simeq',
  'le', 'leq', 'ge', 'geq', 'neq', 'll', 'gg', 'propto', 'equiv', 'in', 'otimes']);
const TEX_FN = new Set(['ln', 'log', 'sin', 'cos', 'tan', 'arccos', 'arctan', 'erfc']);
const TEX_KEEP = new Set(['mathrm', 'textrm', 'text', 'mathit', 'textit', 'textup', 'textbf', 'mathbf', 'mathsf', 'mathcal', 'small']);
const TEX_TEXT = new Set(['text', 'textrm', 'textit', 'textup', 'textbf']);
const TEX_SWITCH = new Set(['rm', 'it']);
const TEX_MARK = { bar:'\u0304', overline:'\u0304', hat:'\u0302', tilde:'\u0303', vec:'\u20d7', dot:'\u0307' };
const TEX_BB = { R:'ℝ', Z:'ℤ', N:'ℕ', Q:'ℚ', C:'ℂ' };
const TEX_SUP = (() => {
  const m = {};
  const add = (from, to) => { for (let i = 0; i < from.length; i++) m[from[i]] = to[i]; };
  add('0123456789+−=()', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾');
  add('abcdefghijklmnoprstuvwxyz', 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ');
  add('ABDEGHIJKLMNOPRTUW', 'ᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁᵂ');
  m['*'] = '*'; m['′'] = '′'; m['°'] = '°'; m[','] = ',';
  return m;
})();
const TEX_SUB = (() => {
  const m = {};
  const add = (from, to) => { for (let i = 0; i < from.length; i++) m[from[i]] = to[i]; };
  add('0123456789+−=()', '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎');
  add('aehijklmnoprstuvx', 'ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ');
  m[','] = ',';
  return m;
})();
const TEX_FAIL = {};
// One segment (the text between a pair of dollar signs) as Unicode, or null when it
// cannot be set whole.
function texSegment(src){
  if (!src || src.length > 120 || src.indexOf('$') >= 0) return null;
  // a plain run with spaces at its edges, or words of prose, is not maths
  if (!/[\\^_{}~']/.test(src) && src.trim() !== src) return null;
  if (/[a-z]{5,}/.test(src.replace(/\\(?:text|textrm|textit|textup|textbf|mathrm|mathit|mathbf|mathsf|mathcal|small)\s*\{[^{}]*\}/g, '').replace(/\\[A-Za-z]+/g, ''))) return null;
  let i = 0;
  const fail = () => { throw TEX_FAIL; };
  const skip = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const seq = (stop, text) => {
    let out = '';
    while (i < src.length){
      if (src[i] === stop) return out;
      if (src[i] === '}') fail();
      out += item(text);
    }
    if (stop) fail();
    return out;
  };
  // one argument: a {group}, a command, or one character
  const arg = text => {
    skip();
    if (i >= src.length) fail();
    if (src[i] === '{'){ i++; const r = seq('}', text); i++; return r; }
    if (src[i] === '\\') return command(text);
    const c = src[i];
    if ('^_}{#&%'.includes(c)) fail();
    i++;
    return c === '-' && !text ? '−' : c;
  };
  // a script in Unicode's super- or subscript letters; one they lack (E_F, T_C, S_{1/2},
  // O_{7-δ}) is written as a physicist types it in plain text: E_F, T_C, S_1/2, O_(7−δ). A
  // superscript citation, ^{[1]}, is the citation.
  const script = (a, table, mark) => {
    let r = '';
    // (a formula's index with a Greek letter in it keeps the letter on the line: O₇₋δ)
    if (/^[^\s\p{Script=Greek}]+\p{Script=Greek}$/u.test(a) && [...a].slice(0, -1).every(c => table[c])) return [...a].map(c => table[c] || c).join('');
    for (const c of a){
      if (!table[c]){
        const t = a.trim();
        if (!t) fail();
        if (/^\[[\d,\s–-]+\]$/.test(t)) return t;
        return mark + ([...t].length === 1 || /^−?[\p{L}\p{N}.]+(?:\/[\p{L}\p{N}.]+)?$/u.test(t) ? t : '(' + t + ')');
      }
      r += table[c];
    }
    return r;
  };
  const command = text => {
    i++;
    const m = /^[A-Za-z]+/.exec(src.slice(i, i + 24));
    if (!m){
      const c = src[i++];
      if (c === ',') return '\u2009';
      if (c === ';') return '\u2005';
      if (c === '!') return '';
      if (c === ' ') return ' ';
      if (c === '%') return '%';
      return fail();
    }
    const name = m[0];
    i += name.length;
    if (name === 'quad') return '\u2003';
    if (Object.prototype.hasOwnProperty.call(TEX_SYM, name)){
      // (as in TeX a letter or digit right after a symbol takes no space: "\Delta T" is ΔT; before an
      // operator or a bracket the space typed is kept)
      if (!TEX_OP.has(name)){ const m2 = /^\s+[A-Za-z0-9]/.exec(src.slice(i)); if (m2) skip(); }
      return TEX_SYM[name];
    }
    if (TEX_FN.has(name)) return name;
    if (TEX_SWITCH.has(name)){ skip(); return ''; }
    if (TEX_KEEP.has(name)) return arg(text || TEX_TEXT.has(name));
    if (TEX_MARK[name]){
      const a = arg(text);
      return [...a].length === 1 ? a + TEX_MARK[name] : fail();
    }
    if (name === 'sqrt'){
      skip();
      if (src[i] === '[') fail();
      const a = arg(text).trim();
      return !a ? fail() : [...a].length === 1 ? '√' + a : '√(' + a + ')';
    }
    if (name === 'mathbb'){ const a = arg(text); return TEX_BB[a] || fail(); }
    if (name === 'frac' || name === 'tfrac' || name === 'dfrac'){
      // (a number or one letter with its scripts stands bare; anything longer is bracketed)
      const wrap = x => (x = x.trim()) && (/^[\d.]+$|^\p{L}[\u00b2\u00b3\u00b9\u1d43-\u1dbf\u2070-\u209f]*$/u.test(x) ? x : '(' + x + ')');
      const n = wrap(arg(text)), d = wrap(arg(text));
      return n && d ? n + '/' + d : fail();
    }
    if (name === 'left' || name === 'right'){
      let c = src[i++];
      if (c === '\\' && (src[i] === '{' || src[i] === '}')) c = src[i++];
      else if (c === '.') return '';
      return c && '()[]|{}'.includes(c) ? c : fail();
    }
    return fail();
  };
  function item(text){
    const c = src[i];
    if (c === '{'){ i++; const r = seq('}', text); i++; return r; }
    if (c === '^'){ i++; return script(arg(text), TEX_SUP, '^'); }
    if (c === '_'){ i++; return script(arg(text), TEX_SUB, '_'); }
    if (c === '\\') return command(text);
    if (c === '~'){ i++; return '\u00a0'; }
    if (c === "'" && !text){ i++; return '′'; }
    if (c === '-' && !text){ i++; return '−'; }
    if (c === '#' || c === '&' || c === '%') fail();
    if (/\s/.test(c)){   // a run of spaces is one; none before a script
      let j = i;
      while (j < src.length && /\s/.test(src[j])) j++;
      const nx = src[j], pv = src[i - 1];
      i = j;
      // (no space between a base and its script)
      return (nx === '^' || nx === '_') && (!pv || /[A-Za-z0-9})\]]/.test(pv)) ? '' : ' ';
    }
    i++;
    return c;
  }
  try {
    let out = seq('', false).normalize('NFC');
    // (a hyphen between letters stays a hyphen; any other is the minus sign)
    // (no lookbehind: older Safari cannot parse it) a minus after a plain-text index stays one
    out = out.replace(/([_^][\p{L}\p{N}]*)?([A-Za-z.])\u2212(?=[A-Za-z])/gu, (m, sc, c) => sc === undefined ? c + '-' : m);
    // a space each side of a relation or arrow (none before the script it carries)
    out = out.replace(/[ \u00a0]*([→←↔≤≥≠≪≫≈≃∼∝≡∈])[ \u00a0]*/g, (m, r, at, all) => ' ' + r + (/[\u2070-\u209f\u1d43-\u1d6a*]/.test(all[at + m.length] || '') ? '' : ' '));
    out = out.replace(/ *\u00a0[ \u00a0]*/g, '\u00a0').replace(/ {2,}/g, ' ').replace(/^ +| +$/g, '');
    return out;
  } catch (e){
    if (e !== TEX_FAIL) throw e;
    return null;
  }
}
// A field with its TeX set as Unicode; `log(before, after)` hears of every segment
// (after is null for one left raw).
function texToUnicode(str, log){
  if (typeof str !== 'string' || str.indexOf('$') < 0) return str;
  let out = '', i = 0;
  while (i < str.length){
    const a = str.indexOf('$', i);
    if (a < 0){ out += str.slice(i); break; }
    out += str.slice(i, a);
    if (str[a + 1] === '$'){   // display maths: left as it is
      const d = str.indexOf('$$', a + 2), end = d < 0 ? a + 2 : d + 2;
      out += str.slice(a, end);
      i = end;
      continue;
    }
    const b = str.indexOf('$', a + 1);
    if (b < 0){ out += str.slice(a); break; }
    const seg = str.slice(a, b + 1), r = texSegment(str.slice(a + 1, b));
    out += r === null ? seg : r;
    if (log) log(seg, r);
    i = b + 1;
  }
  return out;
}
(function texProgram(){
  for (const d of DATA.days) for (const s of d.slots){
    s.title = texToUnicode(s.title);
    if (s.desc) s.desc = texToUnicode(s.desc);
    for (const t of s.talks){
      t.t = texToUnicode(t.t);
      if (t.d) t.d = texToUnicode(t.d);
    }
  }
})();
const CAT_COLORS = {
  plenary:['var(--plenary)','var(--plenary-bg)'], aip:['var(--aip)','var(--aip-bg)'],
  anzcop:['var(--anzcop)','var(--anzcop-bg)'], commad:['var(--commad)','var(--commad-bg)'],
  focus:['var(--focus)','var(--focus-bg)'], edu:['var(--edu)','var(--edu-bg)'],
  events:['var(--events)','var(--events-bg)'], special:['var(--special)','var(--special-bg)'],
  business:['var(--business)','var(--business-bg)'], social:['var(--social)','var(--social-bg)'],
  poster:['var(--poster)','var(--poster-bg)']
};
// Affiliation groups from the build: map is raw affiliation -> group key,
// groups is key -> [label, "alias, alias"] (normalize.affiliation_table).
const AFF = DATA.affs || { map: {}, groups: {} };
const state = {
  day: 'all', q: '', cats: new Set(Object.keys(DATA.cats)),
  group: null, layout: 'list',
  scope: 'program', programTalks:false, orient:'h',
  starred: new Set(), hideClashes: false,
  pq: '', // the Participants view's own search
  // My agenda's own search and streams: the toolbar's search box and Streams menu serve
  // the view shown (viewQ, viewCats), so a search in one never hides items in the other
  aq: '', acats: new Set(Object.keys(DATA.cats)),
  psort: 'aff', pcat: '', // the Participants view's sort (aff | first | last) and category
};
// ?txprof=1 in the address: view switches timed, phase by phase (txpBegin and the rest, with
// the view transitions' groundwork); set here, as drawing a view (rerender) is timed too.
const TXP = /[?&]txprof=1(&|$)/.test(location.search);
// Every session and talk id in the program: the only ids a star can hold.
const KNOWN_IDS = new Set(DATA.days.flatMap(d => d.slots.flatMap(s => [s.id, ...s.talks.map(t => t.id)])));
// A retired id (a talk Indico re-created under a new one) reads as its replacement.
const canonId = id => (typeof id === 'string' && !KNOWN_IDS.has(id) && Object.prototype.hasOwnProperty.call(DATA.aliases, id)) ? DATA.aliases[id] : id;
// Stars from storage: only string ids of this program's sessions and talks, once each
// (anything else, from an old version, another tab or a hand edit, is dropped and the
// cleaned list saved back). At most as many as the program has ids.
function loadStars(){
  let raw = null, saved = [];
  try { raw = localStorage.getItem('aip2026-stars'); saved = JSON.parse(raw || '[]'); } catch (e) { saved = []; }
  if (!Array.isArray(saved)) saved = [];
  const ids = new Set();
  for (const x0 of saved.slice(0, 4 * KNOWN_IDS.size + 100)){
    const x = canonId(x0);
    if (typeof x === 'string' && KNOWN_IDS.has(x)) ids.add(x);
    if (ids.size >= KNOWN_IDS.size) break;
  }
  state.starred = ids;
  if (raw !== null && JSON.stringify([...ids]) !== raw){
    try { localStorage.setItem('aip2026-stars', JSON.stringify([...ids])); } catch (e) {}
  }
}
loadStars();
// the header's Now and next: from My agenda ('agenda') or the whole program ('all'), as
// last chosen on this device; never chosen, My agenda when anything is saved (heroSrc())
state.heroSrc = null;
try { const v = localStorage.getItem('aip2026-hero-src'); if (v === 'all' || v === 'agenda') state.heroSrc = v; } catch (e) {}
try { state.hideClashes = localStorage.getItem('aip2026-hide-clashes') === '1'; } catch (e) {}
// "Flag talks whose sessions overlap" (possible clashes): on unless turned off, kept as
// Hide clash warnings is
state.softClashes = true;
try { state.softClashes = localStorage.getItem('aip2026-soft-clashes') !== '0'; } catch (e) {}

let viewGen = 0;
function persistStars(){
  viewGen++;
  try { localStorage.setItem('aip2026-stars', JSON.stringify([...state.starred])); } catch(e){}
  if (state.starred.size){ askPersist(); a2hsTip(1200); }
}
// Stars are the one thing here that cannot be fetched again: ask the browser not to evict
// this site's storage (Safari tabs drop it after 7 days unvisited; iOS 17 and later answer
// persist() by themselves, without a prompt), once a page: when a star is first saved,
// and at launch in a Home Screen app that holds stars (97-boot). Already persistent, or
// no answer: nothing more is asked.
let persistAsked = false;
function askPersist(){
  const s = navigator.storage;
  if (persistAsked || !s || typeof s.persist !== 'function') return;
  persistAsked = true;
  try { Promise.resolve(typeof s.persisted === 'function' ? s.persisted() : false).then(p => p || s.persist()).catch(() => {}); } catch (e) {}
}
// A Home Screen app: display-mode standalone, or iOS's own flag (older WebKit)
function standaloneApp(){
  try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; }
}
// A browser on iPhone or iPad that can put this page on the Home Screen (Share › Add to
// Home Screen), for the tip that offers it (97-boot). iPadOS's desktop-class Safari says
// Macintosh: told from a Mac by its touch points (a Mac has none). Not in the Home Screen
// app itself, and not in apps' own browsers (Facebook, Instagram, Google app, WeChat...),
// whose share sheets have no Add to Home Screen; a bare WKWebView has no "Safari/" at all.
// Chrome, Firefox and Edge add to the Home Screen only from iOS 26 (before, only Safari
// could). The version is the higher of "OS 17_4" and "Version/17.4": Safari 26 freezes
// its OS token at 18_6 but says Version/26. Pure, for tests/a2hs.js.
function iosBrowser(ua = navigator.userAgent, platform = navigator.platform, touch = navigator.maxTouchPoints, standalone = standaloneApp()){
  ua = ua || '';
  if (standalone) return false;
  if (!/iPhone|iPod|iPad/.test(ua) && !((platform === 'MacIntel' || /Macintosh/.test(ua)) && touch > 1)) return false;
  if (/FBAN|FBAV|FB_IAB|Instagram|\bLine\/|LinkedInApp|Twitter|Snapchat|\bGSA\/|MicroMessenger|Slack|Pinterest|BytedanceWebview|musical_ly|Discord/.test(ua) || !/Safari\//.test(ua)) return false;
  const v = Math.max(+(/OS (\d+)_\d/.exec(ua) || [])[1] || 0, +(/Version\/(\d+)/.exec(ua) || [])[1] || 0);
  if (/CriOS|FxiOS|EdgiOS/.test(ua)) return v >= 26;
  // other browsers' own tokens (Opera, DuckDuckGo, Yandex...): only Safari is sure
  return !/OPiOS|OPT\/|Ddg\/|YaBrowser|Mercury|Brave/.test(ua);
}
// The My agenda badge counts what My agenda lists: a saved session with starred talks
// in it is one item, as in the day tabs.
function paintStarCount(){
  const items = agendaItems(), n = items.length, el = document.getElementById('starCount');
  el.textContent = n;
  el.title = (n === 1 ? '1 item in My agenda' : n + ' items in My agenda') + innerNote(items, ' (', ')');
  // (the switch's copy of its labels, for its sliding selection, counts the same: segInkSync)
  segInkSync(el.closest('.agenda-views'));
  // (a change to My agenda keeps the page below the panel where it was)
  const key = state.starred.size + '/' + n, keep = paintStarCount.key !== undefined && paintStarCount.key !== key;
  paintStarCount.key = key;
  paintHeroNow(keep);
}
// Why the count can be lower than the stars: talks saved inside a saved session count
// with it ("6 saved talks are inside saved sessions"). '' when there are none.
function innerNote(items, pre = '', post = ''){
  const n = items.reduce((k, it) => k + (it.inner ? it.inner.length : 0), 0);
  return n ? pre + (n === 1 ? '1 saved talk is inside a saved session and counts with it' : n + ' saved talks are inside saved sessions and count with them') + post : '';
}
// Any ordinary star change also drops a pending "Undo".
function saveStars(){
  persistStars();
  dropUndo();
}

function esc(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function paras(text, fmt = hl){
  return (text || '').split(/\n+/).filter(line => line.trim()).map(line => '<p>' + fmt(line) + '</p>').join('');
}

function personStr(sp){
  return sp.map(p => p.a ? hl(p.n) + ' <span class="aff">(' + (speakerInAlias(p) ? '<mark class="hlm">' + esc(p.a) + '</mark>' : hl(p.a)) + ')</span>' : hl(p.n)).join('; ');
}

// ---------- header tabs & chips ----------
const NO_STREAMS_HTML = '<b>No streams selected</b> &mdash; <button type="button" class="linkish empty-action" data-select-all-streams>Select all</button>';
function programCounts(){ return DATA.days.map(d => d.slots.filter(slotMatches).length); }
// the talks a day's matching sessions hold that match too (as the result line counts them)
function programTalkCounts(){ return DATA.days.map(d => d.slots.reduce((n, s) => n + (slotMatches(s) ? s.talks.filter(t => talkMatches(t, s)).length : 0), 0)); }
// A tab's count says what it counts: the Full program's sessions (every session in the
// program, breaks included, that the search and streams leave) and their talks; My
// agenda's items (as its badge counts them). Never a bare number, nor the sessions without the
// talks: short of room no count shows (the words stay for screen readers); with more a
// short word (.dt-us) and the talks (.dt-tk), then the full unit (.dt-u): which show is
// up to the strip's width, @container dt.
// totals (My agenda while its search or streams are on): the whole agenda's count a day,
// so a tab reads "4/7" ("4/7 items"), 4 of the day's 7 items matching, beside the badge's 7.
function renderTabs(counts, totals = null, talks = null){
  if (!counts){ counts = programCounts(); talks = programTalkCounts(); }
  const el = document.getElementById('daytabs');
  const sum = a => a.reduce((x,y)=>x+y,0), total = sum(counts);
  const allOn = state.day === 'all';
  const ti = todayIdx();
  const unit = talks ? 'session' : 'item', s = n => n === 1 ? '' : 's';
  const of = (n, t) => totals && t !== n ? `<span class="dt-of"><span aria-hidden="true">/</span><span class="visually-hidden"> of </span>${t}</span>` : '';
  const count = (n, t, k) => `<span class="dt-count"><span class="visually-hidden">, </span>${n}${of(n, t)}<span class="dt-u"> ${unit}${s(t === undefined || t === null ? n : Math.max(n, t))}</span><span class="dt-us" aria-hidden="true"> ${talks ? 'sess.' : unit + s(t === undefined || t === null ? n : Math.max(n, t))}</span></span>`
    + (k ? `<span class="dt-tk"><span class="visually-hidden">, </span>${k} talk${s(k)}</span>` : '');
  // a cell of the day ruler: the weekday (or the week's dates) small, the date large, the count
  const cell = (wd, dm) => `<span class="dt-wd">${wd}</span> <span class="dt-dm">${dm}</span>`;
  const dayCell = (label, today) => {
    const i = label.indexOf(' ');
    return cell((today ? '<span class="na-glyph" aria-hidden="true"></span>' : '') + esc(label.slice(0, i)), esc(label.slice(i + 1)));
  };
  const span = DATA.days.length ? DATA.days[0].label.replace(/^\S+ (\d+).*$/, '$1') + '&#8211;' + DATA.days[DATA.days.length - 1].label.replace(/^\S+ /, '') : '';
  const tab = (key, label, n, on, today, t, k) =>
    `<button class="daytab ${on?'on':''} ${n?'':'zero'} ${today?'today':''}" data-day="${key}" tabindex="${on ? 0 : -1}" aria-pressed="${on}"${today?' aria-current="date" title="Today"':''}>${label}${count(n, t, k)}</button>`;
  const html = tab('all', cell(span, 'All week'), total, allOn, false, totals && sum(totals), talks && sum(talks)) +
    DATA.days.map((d,i) => tab(i, dayCell(d.label, i === ti), counts[i], state.day === i, i === ti, totals && totals[i], talks && talks[i])).join('');
  dayTabsDraw(el, html);
  // (only a new choice of day moves the strip: a redraw for new counts leaves it where
  // the user scrolled it)
  if (revealDayTab.day !== state.day){ revealDayTab(revealDayTab.day === undefined); revealDayTab.day = state.day; }
  const day = allOn ? '' : DATA.days[state.day].label;
  if (state.scope !== 'participants') fitPlaceholder(state.scope === 'agenda' ? [day && `Search my agenda, ${day}…`, 'Search my agenda…', 'Search agenda…']
    : allOn ? ['Search talks, speakers, abstracts…', 'Search talks, speakers…', 'Search talks…'] : [`Search ${day}…`, 'Search talks…']);
}
// The tabs are redrawn in place (new counts, a new day): the same buttons stay, so the
// one that has the focus keeps it and the selection's indicator slides from the tab it
// was under (segPlace). Only the first drawing (over the placeholders) makes them anew.
function dayTabsDraw(el, html){
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const fresh = [...tpl.content.children], kids = [...el.children];
  if (kids.length !== fresh.length || kids.some((b, i) => b.tagName !== 'BUTTON' || b.dataset.day !== fresh[i].dataset.day)){
    el.replaceChildren(...fresh);
    segRedrawn(el);
    return;
  }
  fresh.forEach((f, i) => {
    const b = kids[i];
    for (const c of ['on', 'zero', 'today']) b.classList.toggle(c, f.classList.contains(c));
    for (const a of ['tabindex', 'aria-pressed', 'aria-current', 'title']){
      const v = f.getAttribute(a);
      if (v === null) b.removeAttribute(a); else if (b.getAttribute(a) !== v) b.setAttribute(a, v);
    }
    if (b.innerHTML !== f.innerHTML) b.innerHTML = f.innerHTML;
  });
}
// A newly chosen day is brought into the sideways-scrolling tabs (a phone). Measured in
// the next frame, with the layout it needs anyway, and only moved when the tab is wholly
// out of view (one partly in view stays put, as the user left the strip); on the first
// drawing (whole), whenever it is not wholly in view.
let dayTabFrame = 0, dayTabWhole = false;
function revealDayTab(whole){
  dayTabWhole = dayTabWhole || whole;
  if (dayTabFrame) return;
  dayTabFrame = requestAnimationFrame(() => {
    dayTabFrame = 0;
    const el = document.getElementById('daytabs'), t = el.querySelector('.daytab.on'), whole = dayTabWhole;
    dayTabWhole = false;
    if (!t || el.scrollWidth <= el.clientWidth + 1) return;
    const a = dayTabLeft(el, t), w = t.offsetWidth;
    if (whole ? a >= el.scrollLeft && a + w <= el.scrollLeft + el.clientWidth : a + w > el.scrollLeft && a < el.scrollLeft + el.clientWidth) return;
    el.scrollLeft = Math.max(0, a - (el.clientWidth - w) / 2);
  });
}
// (a tab's place in the strip's scrolled content, whether or not the strip is its
// offsetParent: it is while the selection's indicator is on, seg-ind)
function dayTabLeft(el, t){ return t.getBoundingClientRect().left - el.getBoundingClientRect().left - el.clientLeft + el.scrollLeft; }
// The longest of the given placeholders that fits the search box (the last one, or
// "Search…", when none does); kept up to date as the box changes width.
// The box's room and font are read once and again only when it changes size (or the
// text size changes), never while a view is being drawn: a read then would make the
// browser lay out the whole new page at once.
const phCanvas = document.createElement('canvas').getContext('2d');
let phRoom = null;
function fitPlaceholder(list){
  const q = document.getElementById('q');
  if (list){
    const ph = [...list.filter(Boolean), 'Search…', 'Search'];
    if (phRoom && q._ph && ph.join('\n') === q._ph.join('\n')) return;
    q._ph = ph;
  } else phRoom = null;
  if (!q._ph) return;
  if (!phRoom){
    const cs = getComputedStyle(q);
    phRoom = { room: q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2, font: cs.font };
  }
  const room = phRoom.room;
  if (room <= 0){ if (list) q.placeholder = q._ph[0]; return; }
  phCanvas.font = phRoom.font;
  q.placeholder = q._ph.find(t => phCanvas.measureText(t).width <= room) || q._ph[q._ph.length - 1];
}
if (window.ResizeObserver) new ResizeObserver(() => fitPlaceholder()).observe(document.getElementById('q'));
// The chips are built once and then only restyled, so a chip keeps focus
// after a click and a double-click lands on the same element.
function renderChips(){
  const el = document.getElementById('chips'), cats = viewCats();
  if (!el.firstElementChild){
    el.innerHTML = Object.entries(DATA.cats).map(([k,label]) =>
      `<span class="chip-wrap" data-wrap="${k}" style="--chip-c:${CAT_COLORS[k][0]};--chip-fill:var(--${k}-fill)"><button type="button" class="chip" data-cat="${k}" aria-pressed="false"><span class="dot" aria-hidden="true"></span>${esc(label)}</button><button type="button" class="chip-only" data-only="${k}" aria-label="Show only ${esc(label)}" title="Show only ${esc(label)}">only</button></span>`).join('');
  }
  for (const w of el.querySelectorAll('.chip-wrap')){
    const on = cats.has(w.dataset.wrap);
    w.classList.toggle('on', on);
    w.querySelector('.chip').setAttribute('aria-pressed', on);
  }
  const n = cats.size, total = Object.keys(DATA.cats).length;
  const sum = document.getElementById('filterSummary');
  sum.textContent = n === total ? 'All' : n === 0 ? 'None' : n === 1 ? DATA.cats[[...cats][0]] : `${n} of ${total}`;
  sum.title = n === 1 ? sum.textContent : '';
  document.getElementById('filterMenu').classList.toggle('active', n !== total);
  document.getElementById('filterEmpty').hidden = n !== 0;
  const pill = document.getElementById('grpill');
  if (state.group){
    pill.style.display = 'inline-flex';
    const name = document.getElementById('grpname');
    name.textContent = state.group + (DATA.groups[state.group] ? ' — ' + DATA.groups[state.group] : '');
    // (a phone on its side may cut the name short)
    name.title = name.textContent;
  } else pill.style.display = 'none';
}

// ---------- search ----------
// Folding makes search ignore case, accents and typographic punctuation:
// "garcia" finds "García", and iOS smart quotes work like straight ones.
const FOLD = {'‘':"'",'’':"'",'‚':"'",'′':"'",'“':'"','”':'"','„':'"','″':'"',
  '‐':'-','‑':'-','‒':'-','–':'-','—':'-','−':'-','ß':'ss','ﬀ':'ff','ﬁ':'fi','ﬂ':'fl',
  'ı':'i','ø':'o','Ø':'o','ł':'l','Ł':'l','æ':'ae','Æ':'ae','đ':'d','Đ':'d'};
const GREEK_NAMES = {'α':'alpha','β':'beta','γ':'gamma','δ':'delta','ε':'epsilon','ϵ':'epsilon','ζ':'zeta','η':'eta','θ':'theta','ϑ':'theta','ι':'iota','κ':'kappa','ϰ':'kappa','λ':'lambda','μ':'mu','ν':'nu','ξ':'xi','ο':'omicron','π':'pi','ϖ':'pi','ρ':'rho','ϱ':'rho','σ':'sigma','ς':'sigma','τ':'tau','υ':'upsilon','φ':'phi','ϕ':'phi','χ':'chi','ψ':'psi','ω':'omega'};
const GREEK_RE = /[αβγδεϵζηθϑικϰλμνξοπϖρϱσςτυφϕχψω]/g;
const NON_ASCII = /[^\x00-\x7f]/;
const NON_ASCII_ALL = /[^\x00-\x7f]/g;
const _folded = new Map();
let _foldResized = false;
function foldChar(c){
  let f = _folded.get(c);
  if (f === undefined){
    // (NFKD also takes superscripts and subscripts back to their digits and letters, so
    // "B0" finds B̄⁰; a Greek letter folds to its name, so "mu" finds μ)
    f = (FOLD[c] !== undefined ? FOLD[c] : c.normalize('NFKD').replace(/[\u0300-\u036f\u20d0-\u20ff]/g, '')).toLowerCase()
      .replace(GREEK_RE, g => GREEK_NAMES[g]);
    _folded.set(c, f);
  }
  if (f.length !== c.length) _foldResized = true;
  return f;
}
function fold(s){
  s = s || '';
  return (NON_ASCII.test(s) ? s.replace(NON_ASCII_ALL, foldChar) : s).toLowerCase();
}
const EDGE_PUNCT = /^[.,;:!?()[\]{}<>]+|[.,;:!?()[\]{}<>]+$/g;
function parseQuery(q){
  // "quoted phrases" stay together; bare words are independent terms.
  // All terms must match (AND), in any order. An unclosed quote runs to the end.
  q = fold(q);
  if ((q.match(/"/g) || []).length % 2) q += '"';
  const terms = [];
  const re = /"([^"]*)"|([^\s"]+)/g;
  let m;
  while ((m = re.exec(q)) !== null){
    // punctuation at a term's edges is dropped, so "univ." finds "university"
    const t = (m[1] !== undefined ? m[1] : m[2]).replace(/\s+/g, ' ').trim().replace(EDGE_PUNCT, '');
    if (t) terms.push(t);
  }
  return terms;
}
const _termCache = new Map();
function termsOf(q){
  let terms = _termCache.get(q);
  if (!terms){
    if (_termCache.size > 32) _termCache.clear();
    terms = parseQuery(q);
    _termCache.set(q, terms);
  }
  return terms;
}
// The search and streams of the view shown: My agenda's own, else the Full program's.
function viewQ(){ return state.scope === 'agenda' ? state.aq : state.q; }
function viewCats(){ return state.scope === 'agenda' ? state.acats : state.cats; }
function setViewCats(cats){ if (state.scope === 'agenda') state.acats = cats; else state.cats = cats; }
function curTerms(){ return termsOf(viewQ()); }
function norm(s){ return fold(s).replace(/\s+/g, ' '); }

// Institution short forms ("unsw", "anu", "uq" …) from the build's affiliation groups.
// A short one (up to four letters) is a word, not a fragment: it finds talks by people
// at that institution and the word itself in titles, abstracts and affiliations, but
// never a piece of a name or another word ("anu" is not in "Panu" or "manuscript").
const ALIAS = new Map();
for (const [g, [, al]] of Object.entries(AFF.groups)) for (const a of al.split(',')){
  const k = norm(a).trim();
  if (k){ if (!ALIAS.has(k)) ALIAS.set(k, new Set()); ALIAS.get(k).add(g); }
}
const shortAlias = term => term.length <= 4 && ALIAS.has(term);
const _wordRe = new Map();
function wordRe(term){
  let re = _wordRe.get(term);
  if (!re) _wordRe.set(term, re = new RegExp('(?:^|[^a-z0-9])' + escRe(term) + '(?![a-z0-9])'));
  return re;
}
// Text without people's names, for the short forms.
function plainSlot(slot){
  return slot._plain || (slot._plain = norm([slot.title, slot.desc, slot.info, slot.room].join(' ')));
}
function plainTalk(t){
  return t._plain || (t._plain = norm(t.t + ' ' + (t.d||'') + ' ' + t.sp.map(p => p.a).join(' ')));
}
function slotHas(slot, term){
  return shortAlias(term) ? wordRe(term).test(plainSlot(slot)) : hayFor(slot).includes(term);
}
function talkHas(t, term){
  if (!shortAlias(term)) return hayTalk(t).includes(term);
  const gs = ALIAS.get(term);
  return t.sp.some(p => gs.has(AFF.map[p.a])) || wordRe(term).test(plainTalk(t));
}
// The institutions the search's short forms stand for: {term, groups} for each.
function aliasTerms(q = viewQ()){
  return termsOf(q).filter(t => ALIAS.has(t)).map(t => ({ term: t, groups: ALIAS.get(t) }));
}
function speakerInAlias(p, q = viewQ()){
  const g = p.a && AFF.map[p.a];
  return Boolean(g) && aliasTerms(q).some(a => a.groups.has(g));
}

function hayFor(slot){
  if (slot._hay) return slot._hay;
  slot._hay = norm([slot.title, slot.desc, slot.info, slot.room, ...(slot.conv || [])].join(' '));
  return slot._hay;
}
// A speaker's institution label and its aliases ("unsw", "usyd", "anu" …) are
// searchable too, so "unsw" finds talks by anyone at UNSW Sydney.
function affWords(a){
  const g = a && AFF.map[a];
  return g ? ' ' + AFF.groups[g][0] + ' ' + AFF.groups[g][1] : '';
}
function hayTalk(t){
  if (t._hay) return t._hay;
  t._hay = norm(t.t + ' ' + (t.d||'') + ' ' + t.sp.map(p => p.n + ' ' + p.a + affWords(p.a)).join(' '));
  return t._hay;
}

// The search's text for every session and talk is made in idle time after the page
// loads (a day at a time), so the first letter typed does not wait for it.
(window.requestIdleCallback || (f => setTimeout(f, 400)))(() => DATA.days.forEach((d, i) => setTimeout(() => d.slots.forEach(s => { hayFor(s); s.talks.forEach(hayTalk); }), i * 60)));
function slotTextMatches(slot){
  const terms = curTerms();
  return !terms.length || terms.every(term => slotHas(slot, term)) || slot.talks.some(t => talkMatches(t, slot));
}
function slotMatches(slot){
  if (!state.cats.has(slot.cat)) return false;
  if (state.group && slot.grp !== state.group) return false;
  return slotTextMatches(slot);
}

// (kept for the search it was worked out for: one search asks several times a talk)
function talkMatches(t, slot){
  const q = viewQ();
  if (t._mq === q) return t._mv;
  t._mq = q;
  return t._mv = curTerms().every(term => slotHas(slot, term) || talkHas(t, term));
}

function openMatchingTalk(t, slot){
  const terms = curTerms();
  return terms.some(term => !slotHas(slot, term)) && talkMatches(t, slot);
}

function escRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
let _hlRe = { q: null, re: null };
function hl(s){ return hlWith(s, viewQ()); }
function hlWith(s, q){
  if (!s) return '';
  const terms = termsOf(q);
  if (!terms.length) return esc(s);
  if (_hlRe.q !== q){
    // Short aliases ("anu", "unsw") match only as whole tokens. No lookbehind
    // (Safari < 16.4 throws on it): each alias is wrapped in a capture group
    // and the character before it is checked in the loop below. `plain` is the
    // same alternation without the aliases, tried where that check fails.
    // The order is the one the lookbehind form had (25 characters longer).
    const alts = terms.filter(t => t.length > 1)
                      .map(t => { const p = t.split(' ').map(escRe).join('\\s+'), w = shortAlias(t); return { p, w, k: p.length + (w ? 25 : 0) }; })
                      .sort((a,b) => b.k - a.k);
    const pat = alts.map(a => a.w ? '(' + a.p + ')(?![a-z0-9])' : a.p).join('|');
    const plain = alts.some(a => a.w) && alts.filter(a => !a.w).map(a => a.p).join('|');
    _hlRe = { q, re: pat ? new RegExp(pat, 'g') : null, plain: plain ? new RegExp(plain, 'y') : null };
  }
  const re = _hlRe.re, plainRe = _hlRe.plain;
  if (!re) return esc(s);
  // Match on the folded text. Folding nearly always keeps every position;
  // when a character changes length (ß, æ, a lone accent), map positions back.
  _foldResized = false;
  const hay = fold(s);
  let map = null;
  if (_foldResized){
    map = [];
    let i = 0;
    for (const c of s){
      const n = foldChar(c).length;
      for (let k = 0; k < n; k++) map.push(i);
      i += c.length;
    }
    map.push(s.length);
  }
  re.lastIndex = 0;
  let out = '', last = 0, m;
  while ((m = re.exec(hay)) !== null){
    if (m.length > 1 && m.index > 0 && /[a-z0-9]/.test(hay[m.index - 1]) && m.some((g, i) => i && g !== undefined)){
      // An alias glued to a letter or digit: only the other terms may match here.
      const at = m.index;
      if (plainRe){ plainRe.lastIndex = at; m = plainRe.exec(hay); }
      else m = null;
      if (!m){ re.lastIndex = at + 1; continue; }
      re.lastIndex = at + m[0].length;
    }
    if (!m[0].length){ re.lastIndex++; continue; }
    const a = map ? map[m.index] : m.index;
    const b = map ? map[m.index + m[0].length] : m.index + m[0].length;
    if (a < last || b <= a) continue;
    out += esc(s.slice(last, a)) + '<mark class="hlm">' + esc(s.slice(a, b)) + '</mark>';
    last = b;
  }
  return out + esc(s.slice(last));
}
function talkById(id){
  if (!talkById.map){
    talkById.map = Object.create(null);
    DATA.days.forEach(d => d.slots.forEach(s => s.talks.forEach(t => talkById.map[t.id] = { s, t })));
  }
  return talkById.map[canonId(id)];
}

function slotById(id){
  if (!slotById.map){
    slotById.map = Object.create(null);
    DATA.days.forEach(d => d.slots.forEach(s => slotById.map[s.id] = s));
  }
  return slotById.map[id];
}

// A time block's height before it is first drawn (see .block in the CSS): its cards in
// the grid's columns, each card its head and a row a talk. Only roughly: it keeps the
// page about as tall as it will be, so the scrollbar and jumps far down stay close.
function blockEst(slots){
  // (in the page's text size: the figures below are for the default 16px, so the room in
  // a column is counted in them and the height scaled back up)
  const phone = PHONE_MQ.matches, w = listPlateW(), z = remPx() / 16;
  if (slots.every(isInterval)) return Math.round((slots.length * (phone ? 58 : 38) + (phone ? 36 : 0)) * z);
  // (its columns as plateFit sets them; a cell 1000px wide or more sets its talks side by
  // side, in columns of 26rem or more, as the CSS does)
  const cols = plateCols(slots.length, listCols()), cw = w / cols / z;
  const tc = cw * z >= 1000 ? Math.max(1, Math.floor(cw / 416)) : 1, tw = cw / tc;
  const lines = (n, px, room) => n ? Math.ceil(n * px / Math.max(60, room)) : 0;
  const talkH = t => (phone ? 36 : 26) + 20.5 * lines(t.t.length, 8, tw - 90)
    + 20 * lines(t.sp.reduce((n, p) => n + p.n.length + (p.a ? p.a.length + 5 : 2), 0), 7, tw - 90);
  const hs = slots.map(s => {
    const head = 70 + 23 * lines(s.title.length, 9, Math.min(cw - 70, tc > 1 ? 560 : 1e9)) + (s.info ? 100 : 0);
    if (!s.talks.length) return head + (phone ? 50 : 30) + (s.conv && s.conv.length ? 22 : 0) + (s.desc ? 30 : 0);
    let h = head + 25;
    for (let i = 0; i < s.talks.length; i += tc) h += Math.max(...s.talks.slice(i, i + tc).map(talkH));
    return h;
  });
  let h = phone ? 36 : 0;
  for (let i = 0; i < hs.length; i += cols) h += Math.max(...hs.slice(i, i + cols)) + (i ? 12 : 0);
  return Math.round(h * z);
}
// The width of a time block's plate of cards in the list: the page's, less its gutters,
// the time column (88px in Archivo, 5.5rem in the other fonts, as in the CSS) and the gap
// after it; and the columns of 330px it has room for, as its auto-fit works them out (one
// on a phone, where the plate is one column under its time). Kept until the page's width
// or its font changes (platesRefit), since reading it from a page just redrawn would lay
// the whole page out for it.
let plateW = 0;
function listPlateW(){
  if (plateW) return plateW;
  const w = document.documentElement.clientWidth - 40;
  return plateW = PHONE_MQ.matches ? w : w - (document.documentElement.dataset.font === 'archivo' ? 88 : 5.5 * remPx()) - 18 - 2;
}
const listCols = () => PHONE_MQ.matches ? 1 : Math.max(1, Math.floor(listPlateW() / 330));
// k sessions in rows as even as room for m columns allows: 12 in room for 5 go 4+4+4,
// 11 go 4+4+3, 7 go 4+3 (never fewer columns than that: no more rows than m would take)
const plateCols = (k, m) => k <= m ? k : Math.ceil(k / Math.ceil(k / m));
// A plate's sessions showing (data-n) and its columns
// (--pc, where they are fewer than its auto-fit would make: otherwise left to that)
function plateFit(cards, m = listCols()){
  if (cards.classList.contains('ivs')) return;
  let k = 0;
  for (const c of cards.children) if (!c.classList.contains('hidden')) k++;
  if (cards.dataset.n !== String(k)) cards.dataset.n = k;
  const c = plateCols(k, m);
  if (k > m && c < m){ if (cards.style.getPropertyValue('--pc') !== String(c)) cards.style.setProperty('--pc', c); }
  else if (cards.style.length) cards.style.removeProperty('--pc');
}
// (the page's width or its font changed: every plate drawn, again)
let plateM = 0;
function platesRefit(){
  plateW = 0;
  const m = listCols();
  if (m === plateM) return;
  viewGen++;
  plateM = m;
  for (const c of document.querySelectorAll('#agenda .cards')) plateFit(c, m);
}
window.addEventListener('resize', () => { if (plateM) platesRefit(); });
// A break, a meal or a meeting with nothing more to it (no talks, note or description): in
// the list a slim interval row rather than a plate of its own.
const isInterval = s => !s.talks.length && !s.desc && !s.info && (s.cat === 'social' || s.cat === 'business');
function blocksHtml(slots, date){
  const blocks = {}, m = plateM = listCols();
  slots.forEach(s => { (blocks[s.start] = blocks[s.start] || []).push(s); });
  let inner = '';
  Object.keys(blocks).sort().forEach(st => {
    const bl = blocks[st];
    const end = bl.map(x => x.end).sort().slice(-1)[0];
    const iv = bl.every(isInterval);
    inner += `<section class="block${iv ? ' ivb' : ''}" data-date="${date}" data-start="${st}" data-end="${end}" style="--cih:${blockEst(bl)}px"><div class="block-time"><div class="bt">${st}</div><div class="bd">${slotDurLabel(bl)}</div><span class="live live-now">Now</span><span class="live live-next">Next</span></div><div class="cards${iv ? ' ivs' : bl.length === 1 ? ' single' : ''}"${iv ? '' : ` data-n="${bl.length}"`}${!iv && plateCols(bl.length, m) < Math.min(bl.length, m) ? ` style="--pc:${plateCols(bl.length, m)}"` : ''}>`;
    bl.forEach(s => inner += cardHtml(s));
    inner += `</div></section>`;
  });
  return inner;
}

// All week is drawn lazily: each time block is first an empty placeholder of its estimated
// height (the scrollbar and the scroll position are as for the finished page), and the
// blocks near the screen are filled at once, the rest a few at a time in the moments after,
// nearest first. What needs the whole page (a link to a session, Now, printing) fills what
// it needs first (listFill).
function blockPhHtml(slots, date, groups){
  const blocks = {};
  slots.forEach(s => { (blocks[s.start] = blocks[s.start] || []).push(s); });
  return Object.keys(blocks).sort().map(st => {
    groups.push(blocks[st]);
    return `<div class="blk-ph" data-date="${date}" style="height:${blockEst(blocks[st])}px" aria-hidden="true"></div>`;
  }).join('');
}
// the placeholders to fill: those showing, the nearest to the screen first
function listPending(L){
  const vh = innerHeight, out = [];
  for (const p of L.phs){
    if (p.classList.contains('hidden')) continue;
    let d = 1e9;
    if (p.isConnected){ const r = p.getBoundingClientRect(); d = Math.max(0, -r.bottom, r.top - vh); }
    out.push([d, p]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
function fillPh(p, L){
  if (!L.phs.delete(p)) return;
  const g = p._g, tpl = document.createElement('template');
  tpl.innerHTML = blocksHtml(g, p.dataset.date);
  const b = tpl.content.firstElementChild, q = viewQ();
  let any = false;
  for (const card of b.querySelectorAll('.card[data-sid]')){
    const s = slotById(card.dataset.sid), ok = slotMatches(s);
    card._q = q;
    card.classList.toggle('hidden', !ok);
    if (ok){ any = true; filterCard(card, s, filterAuto); }
  }
  b.classList.toggle('hidden', !any);
  const cards = b.querySelector('.cards');
  if (cards) plateFit(cards);
  if (L.expanded) b.querySelectorAll('details').forEach(d => { d.open = true; });
  p.replaceWith(b);
  if (typeof mxBlockIdxBump === 'function') mxBlockIdxBump();
}
function listLazyDone(L){
  paintNow();
  blockHeightsSoon();
  if (typeof mxBlockIdxSoon === 'function') mxBlockIdxSoon();
}
// Fills the block of one session, or (no id) every block showing, now.
function listFill(sid){
  const L = document.getElementById('agenda')._list;
  if (!L || !L.phs || !L.phs.size) return;
  for (const p of [...L.phs]){
    if (sid ? p._g.some(s => s.id === sid) : !p.classList.contains('hidden')) fillPh(p, L);
  }
  if (!sid) listLazyDone(L);
}
// Fills the blocks showing on the screen (and a screen's height either side) now: the
// page was just scrolled somewhere the list's first fill did not look at (Back).
function listFillView(){
  const L = document.getElementById('agenda')._list;
  if (!L || !L.phs || !L.phs.size) return;
  const vh = innerHeight;
  for (const p of [...L.phs]){
    if (p.classList.contains('hidden')) continue;
    const r = p.getBoundingClientRect();
    if (r.bottom > -vh && r.top < vh * 2) fillPh(p, L);
  }
}
// The blocks nearest the screen now, then the rest in short turns (a turn of about 12 ms,
// waiting while a view change animates, up to 700 ms).
function listLazyRun(L, sync){
  const main = document.getElementById('agenda');
  if (main._list !== L || L.job || !L.phs.size || L.frag) return;
  const vh = innerHeight;
  if (sync){
    // (the top of the list counts too: a day tab takes the page to the program's top)
    const top = main.getBoundingClientRect().top;
    for (const [d, p] of listPending(L)){
      if (p.getBoundingClientRect().top - top > vh * .8 && d > vh * .3) continue;
      fillPh(p, L);
    }
    paintNow();
  }
  L.t0 = performance.now();
  const step = () => {
    L.job = 0;
    if (main._list !== L || L.frag) return;
    if (viewTx && performance.now() - L.t0 < 700){ L.job = setTimeout(step, 40); return; }
    const t0 = performance.now(), todo = listPending(L);
    let n = 0;
    for (const [, p] of todo){
      fillPh(p, L);
      n++;
      if (performance.now() - t0 > 12) break;
    }
    if (n < todo.length) L.job = setTimeout(step, 0); else listLazyDone(L);
  };
  if (listPending(L).length) L.job = setTimeout(step, 0); else listLazyDone(L);
}

// Detached list cache: keeps the All-week list plus an LRU of 2 day lists. Each entry
// carries its lazy-fill state, expanded flag, viewGen stamp, and idle block index so an
// unchanged put-back skips syncListStars, applyFilters, and the stale pass.
const LIST_DAY_MAX = 2, listDayCache = new Map();
let listAllCache = null;
function listNowPart(){
  if (typeof aedtNow !== 'function') return '0';
  const n = aedtNow();
  return DATA.days.some(d => d.date === n.date) ? n.date + ':' + n.min : '0';
}
function listStamp(L){
  if (!L) return;
  L.gen = viewGen;
  L.q = state.q;
  L.cats = [...state.cats].sort().join(',');
  L.grp = state.group || '';
  L.w = innerWidth;
  L.rem = remPx();
  L.nowPart = listNowPart();
  const rl = document.getElementById('resultLine');
  L.rlHtml = rl.innerHTML;
  L.rlQuiet = rl.parentElement.classList.contains('rl-quiet');
  L.emptyShow = document.getElementById('emptyNote').classList.contains('show');
  L.xaHtml = document.getElementById('expandAll').innerHTML;
}
function listUnchanged(L){
  return L && L.gen === viewGen && L.q === state.q && L.cats === [...state.cats].sort().join(',')
    && L.grp === (state.group || '') && L.w === innerWidth && L.rem === remPx() && L.nowPart === listNowPart();
}
function listStash(main){
  const L = main && main._list;
  if (!L || main.firstElementChild !== L.first) return;
  main._list = null;
  if (L.job){ clearTimeout(L.job); L.job = 0; }
  if (main.querySelector('[style*="view-transition-name"]')){
    if (TX_DEBUG) console.warn('[listCache] skipped stash: view-transition-name present on day', L.day);
    return;
  }
  if (typeof mxBlockIdx !== 'undefined' && mxBlockIdx && mxBlockIdx.root === main && mxBlockIdx.gen === listIdxGen) L.idx = mxBlockIdx;
  else L.idx = null;
  L.frag = document.createDocumentFragment();
  L.frag.append(...main.childNodes);
  if (L.day === 'all') listAllCache = L;
  else {
    listDayCache.delete(L.day);
    listDayCache.set(L.day, L);
    while (listDayCache.size > LIST_DAY_MAX) listDayCache.delete(listDayCache.keys().next().value);
  }
}

function renderAgenda(){
  renderAgenda.lastFast = false;
  if (state.layout === 'calendar'){ renderCalendar(); return; }
  const main = document.getElementById('agenda');
  if (typeof calCacheStash === 'function') calCacheStash(main);
  if (main._list && main._list.day !== state.day) listStash(main);
  // Put back a stashed list for this day (All week or one of the 2 cached day lists).
  const cached = (!main._list || main._list.day !== state.day)
    ? (state.day === 'all' ? listAllCache : listDayCache.get(state.day))
    : null;
  if (cached && cached.frag){
    if (state.day === 'all') listAllCache = null; else listDayCache.delete(state.day);
    main.replaceChildren(cached.frag);
    cached.frag = null;
    main._list = cached;
  }
  if (main._list && main._list.day === state.day && main.firstElementChild === main._list.first){
    const L = main._list;
    main.classList.remove('wide');
    if (listUnchanged(L)){
      const rl = document.getElementById('resultLine');
      rl.innerHTML = L.rlHtml;
      rl.parentElement.classList.toggle('rl-quiet', L.rlQuiet);
      document.getElementById('emptyNote').classList.toggle('show', L.emptyShow);
      document.getElementById('expandAll').innerHTML = L.xaHtml;
      if (L.phs.size && !L.job) listLazyRun(L);
      if (L.idx && !L.phs.size && typeof mxBlockIdx !== 'undefined'){ mxBlockIdx = L.idx; mxBlockIdx.gen = listIdxGen; }
      else if (typeof mxBlockIdxBump === 'function'){ mxBlockIdxBump(); mxBlockIdxSoon(); }
      renderAgenda.lastFast = true;
      if (TX_DEBUG){
        const before = [...main.querySelectorAll('.card[data-sid]')].map(c => c.dataset.sid + ':' + (c.classList.contains('hidden') ? 1 : 0)).join(',');
        syncListStars(main);
        applyFilters();
        const after = [...main.querySelectorAll('.card[data-sid]')].map(c => c.dataset.sid + ':' + (c.classList.contains('hidden') ? 1 : 0)).join(',');
        if (before !== after) console.error('[listCache] fast put-back mismatch!');
      }
      return;
    }
    syncListStars(main);
    if (typeof mxBlockIdxBump === 'function'){ mxBlockIdxBump(); mxBlockIdxSoon(); }
    if (searchQuick()){ listStamp(L); return; }
  }
  const all = state.day === 'all';
  const days = all ? DATA.days.map((d,i)=>[d,i]) : [[DATA.days[state.day], state.day]];
  // While searching, only build the cards that can match: filters then just toggle visibility.
  const searching = curTerms().length > 0;
  // every view has an h2 above the session cards (h3): a day heading, hidden on a single day
  let html = all ? '' : `<h2 class="visually-hidden">${esc(DATA.days[state.day].label)} 2026</h2>`;
  const groups = [];
  for (const [d,i] of days){
    let inner = all ? blockPhHtml(searching ? d.slots.filter(slotTextMatches) : d.slots, d.date, groups)
      : blocksHtml(searching ? d.slots.filter(slotTextMatches) : d.slots, d.date);
    if (all){
      inner = `<div class="day-head"><div><h2 class="dh-label">${esc(d.label)} 2026</h2><span class="dh-sub">${countWord(d.slots.length, 'session')}</span></div><button class="dh-focus" data-focusday="${i}">Focus this day${CHEV}</button></div>` + inner;
      html += `<div class="day-section" data-dayi="${i}">${inner}</div>`;
    } else html += inner;
  }
  main.innerHTML = html;
  if (typeof mxBlockIdxBump === 'function') mxBlockIdxBump();
  if (xaJob){ clearTimeout(xaJob.t); xaJob = null; }
  main.classList.remove('wide');
  const L = main._list = { day: state.day, first: main.firstElementChild, phs: new Set(), job: 0, frag: null, idx: null };
  if (all) main.querySelectorAll('.blk-ph').forEach((p, i) => { p._g = groups[i]; L.phs.add(p); });
  remarkStop();
  document.getElementById('expandAll').innerHTML = 'Expand all<span class="xa-word"> abstracts</span>';
  applyFilters();
  if (L.phs.size) listLazyRun(L, true);
  else if (typeof mxBlockIdxSoon === 'function') mxBlockIdxSoon();
}

// In idle time after a list is drawn (or its cards change), each time block (My
// agenda: each row) not drawn yet is laid out once to learn its real height, which it
// then keeps while it is away from the screen: the page is as tall as it will be, so a
// long smooth scroll (find in page, a link) lands on its target rather than short of it
// as the blocks on the way are drawn. (A block once drawn keeps its height by itself.)
// One block at a time while the browser is idle, and none while the page scrolls.
let heightsJob = 0, heightsGen = 0, lastScrollAt = -1e9;
let xaJob = null;   // Expand all / Collapse all still being applied (see its button)
window.addEventListener('scroll', () => { lastScrollAt = performance.now(); }, { passive: true });
document.addEventListener('contentvisibilityautostatechange', e => { if (!e.skipped) e.target._drawn = true; }, true);
// A block's or My agenda row's height as its estimate (--cih) takes it: of its content
// box, since the browser adds the padding to the estimate (a row has 14px each way).
function cihOf(b){
  const h = b.offsetHeight;
  if (!h || !b.classList.contains('ag-row')) return h;
  const cs = getComputedStyle(b);
  return Math.round(h - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth));
}
function blockHeightsSoon(){
  clearTimeout(heightsJob);
  const gen = ++heightsGen, blocks = [...document.querySelectorAll('#agenda .block, #builderList .ag-row')];
  const idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(() => f({ timeRemaining: () => 8 }), 50);
  let i = 0;
  const step = dl => {
    if (gen !== heightsGen) return;
    // (never while the page scrolls or a view change animates)
    if (performance.now() - lastScrollAt < 500 || viewTx){ heightsJob = setTimeout(() => idle(step), 500); return; }
    const t0 = performance.now();
    do {
      const b = blocks[i++];
      if (!b || b._drawn || !b.isConnected || !b.getClientRects().length) continue;
      b.style.contentVisibility = 'visible';
      const h = cihOf(b);
      b.style.contentVisibility = '';
      if (h > 0) b.style.setProperty('--cih', h + 'px');
    } while (i < blocks.length && dl.timeRemaining() > 6 && performance.now() - t0 < 12);
    if (i < blocks.length) idle(step);
  };
  heightsJob = setTimeout(() => idle(step), 1000);
}

// Typing in the program list's search: when every card the search finds is already on
// the page (the search got longer), the cards are only shown or hidden, and the marks
// on them redone near the screen at once and on the rest in idle time, instead of the
// whole week being built again. False: the list has to be rebuilt.
let remarkJob = 0;
function remarkStop(){ clearTimeout(remarkJob); remarkJob = 0; }
function searchQuick(){
  const main = document.getElementById('agenda');
  if (state.layout !== 'list' || state.scope !== 'program' || !main._list || main._list.day !== state.day || main.firstElementChild !== main._list.first) return false;
  const have = new Set([...main.querySelectorAll('.card[data-sid]')].filter(c => !c.closest('#fallbackZone')).map(c => c.dataset.sid));
  const days = state.day === 'all' ? DATA.days : [DATA.days[state.day]];
  if (days.some(d => d.slots.some(s => !have.has(s.id) && slotMatches(s)))) return false;
  remarkStop();
  document.getElementById('expandAll').innerHTML = 'Expand all<span class="xa-word"> abstracts</span>';
  applyFilters();
  const q = viewQ(), vh = innerHeight;
  const stale = [...main.querySelectorAll('.card[data-sid]:not(.hidden)')].filter(c => c._q !== q && !c.closest('#fallbackZone'));
  if (!stale.length) return true;
  // near the screen first (one read of the blocks' places), then outwards
  const at = new Map();
  const dist = c => { const b = c.closest('.block'); if (!at.has(b)){ const r = b.getBoundingClientRect(); at.set(b, Math.max(0, -r.bottom, r.top - vh)); } return at.get(b); };
  stale.sort((a, b) => dist(a) - dist(b));
  const n = stale.findIndex(c => dist(c) > vh / 2);
  remarkCards(stale.splice(0, n < 0 ? stale.length : n), q);
  const next = () => {
    remarkJob = 0;
    if (viewQ() !== q) return;
    const t0 = performance.now();
    while (stale.length && performance.now() - t0 < 12) remarkCards(stale.splice(0, 4), q);
    if (stale.length) remarkJob = setTimeout(next, 30); else { paintNow(); blockHeightsSoon(); }
  };
  if (stale.length) remarkJob = setTimeout(next, 120);
  paintNow();
  return true;
}
// The list's stars as the saved items are now (one may have changed elsewhere: in the
// details dialog, in My agenda).
function syncListStars(main){
  for (const b of main.querySelectorAll('[data-sstar], [data-tstar]')){
    const on = state.starred.has(b.dataset.sstar || b.dataset.tstar);
    if (b.classList.contains('on') === on) continue;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.textContent = on ? '★' : '☆';
  }
}
// Cards drawn again for the current search (marks), keeping what applyFilters set.
function remarkCards(cards, q){
  if (typeof mxBlockIdxBump === 'function') mxBlockIdxBump();
  const tpl = document.createElement('template');
  for (const card of cards){
    if (!card.isConnected) continue;
    const s = slotById(card.dataset.sid);
    tpl.innerHTML = cardHtml(s);
    const nc = tpl.content.firstElementChild;
    nc._q = q;
    card.replaceWith(nc);
    filterCard(nc, s, filterAuto);
  }
}

function slotDurLabel(slots){
  const s = slots[0].start, e = slots.map(x => x.end).sort().slice(-1)[0];
  const mins = (parseInt(e.slice(0,2))*60 + parseInt(e.slice(3))) - (parseInt(s.slice(0,2))*60 + parseInt(s.slice(3)));
  if (mins <= 0) return '';
  if (mins >= 60){
    const h = Math.floor(mins/60), m = mins%60;
    return h + ' h' + (m ? ' ' + m + ' min' : '');
  }
  return mins + ' min';
}

// A Congress event's note and official links (s.info, s.links from the build).
function eventInfoHtml(s, fmt = hl){
  if (!s.info && !(s.links || []).length) return '';
  const links = (s.links || []).map(l => `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.l)}<span class="visually-hidden"> (official page, opens in a new tab)</span></a>`).join('');
  return `<div class="ev-info">${s.info ? `<p>${fmt(s.info)}</p>` : ''}${links ? `<p class="ev-links">${links}</p>` : ''}</div>`;
}
// Sessions without a page of their own on Indico link to the bare site; leave those out.
const indicoUrl = u => u && /indico\.global\/./.test(u) ? u : '';
// The congress venue: a room plate only says something when the room is somewhere else
// (the plate is left off for an empty room or the building itself).
const HOME_BUILDING = 'Belinda Hutchinson Building';
const roomPlate = (room, fmt = hl) => room && room !== HOME_BUILDING ? `<span class="room">${fmt(room)}</span>` : '';
// A link that opens a new tab says so (the words are for screen readers).
const NEW_TAB = '<span class="visually-hidden"> (opens in new tab)</span>';
// The University's campus map (MazeMap) for a session's room: ?room=building.level.room,
// all in the Belinda Hutchinson Building (H70): "Room B2010" is H70.B2.B2010, "Room 1050"
// H70.01.1050 (the level is the number's first digit). Only the rooms in ROOM_MAP_IDS,
// each checked by hand to open on that room, get a link: an ID the map does not know
// opens it with nothing selected, which is worse than no link, so a room new to the
// program goes without until it is checked and added. Every "Room XXXX" in the string is
// read ("Room B2010 and Room 1050 (overflow)": two links, the second named as the overflow).
const ROOM_MAP_IDS = new Set(['B2010', '1050', '1060', '1070', '1080', '1170', '2080', '2090', '2100', '2140', '2150', '3110', '3180', '3200', '3310']);
function roomMaps(room){
  const out = [];
  for (const m of String(room || '').matchAll(/\bRoom (B?\d{4})\b( \(overflow\))?/g)){
    const n = m[1];
    if (!ROOM_MAP_IDS.has(n) || out.some(x => x.n === n)) continue;
    const id = n[0] === 'B' ? 'H70.' + n.slice(0, 2) + '.' + n : 'H70.0' + n[0] + '.' + n;
    out.push({ n, over: !!m[2], url: 'https://maps.sydney.edu.au/?room=' + id });
  }
  // (two main rooms, which no session has yet: each link names its room)
  const mains = out.filter(x => !x.over).length;
  out.forEach(x => { x.label = x.over ? 'Overflow map' : mains > 1 ? 'Map ' + x.n : 'Map'; });
  return out;
}
// The links themselves, each wrapped by `wrap` (a list card's row wants each in a span,
// as its Open in Indico is). The visible word is short; the name says which room.
const roomMapLinks = (room, wrap = a => a) => roomMaps(room).map(x =>
  wrap(`<a class="map-link" href="${x.url}" target="_blank" rel="noopener" aria-label="Campus map for ${x.over ? 'overflow ' : ''}Room ${x.n} (opens in new tab)">${x.label}</a>`)).join('');

function cardHtml(s){
  const [c,bg] = CAT_COLORS[s.cat];
  const grp = s.grp ? `<button class="badge" data-grp="${s.grp}" title="Filter to ${esc(DATA.groups[s.grp]||s.grp)}" aria-label="Filter to ${esc(DATA.groups[s.grp]||s.grp)} (${s.grp})">${s.grp}</button>` : `<span class="badge" style="cursor:default">${DATA.cats[s.cat]}</span>`;
  const starOn = state.starred.has(s.id) ? 'on' : '';
  let talksHtml = '';
  if (s.talks.length){
    talksHtml = '<ul class="talks">' + s.talks.map(t => {
      const tStar = state.starred.has(t.id) ? 'on' : '';
      const who = t.sp.map(p => p.n + (p.a ? ' (' + p.a + ')' : '')).join('; ');
      // The row is a button: it opens the talk in the details dialog (fillEventDialog's
      // talk view), grown out of the row. Under it, its abstract in place: a <details> whose
      // summary is hidden, opened only as a reading mode (Expand all, a search that finds
      // words in the abstract, find in page, print) and folded by its own Hide button.
      return `<li class="talk" data-tid="${t.id}">
        <button type="button" class="t-open" data-session-detail="${s.id}" data-talk-detail="${t.id}" aria-haspopup="dialog">
          <span class="t-time">${t.s}</span>
          <span class="t-main">
            <span class="t-title" id="h-${t.id}">${hl(t.t)}</span>
            ${who ? `<span class="t-sp">${personStr(t.sp)}</span>` : ''}
          </span>
          <span class="t-caret" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg></span>
        </button>
        <button type="button" class="talk-star ${tStar}" data-tstar="${t.id}" aria-label="Save talk: ${esc(t.t)}" title="Save to My agenda" aria-pressed="${Boolean(tStar)}">${tStar?'&#9733;':'&#9734;'}</button>
        <details class="talk-d"><summary hidden></summary>
          <div class="t-body">
            ${t.d ? `<div class="abstract">${paras(t.d)}</div>` : '<p class="abstract none">No abstract provided.</p>'}
            <div class="tools">
              <a href="${t.u}" target="_blank" rel="noopener" aria-describedby="h-${t.id}">Open in Indico${NEW_TAB}</a>
              <button type="button" class="linkish t-share" data-share="t=${t.id}" data-share-title="${esc(t.t)}" aria-describedby="h-${t.id}">Share link</button>
              <button type="button" class="linkish t-hide" aria-describedby="h-${t.id}">Hide abstract</button>
            </div>
          </div>
        </details>
      </li>`;
    }).join('') + '</ul>';
  } else if (s.desc){
    talksHtml = `<details class="about"><summary>About this session</summary><div class="desc">${paras(s.desc)}</div></details>`;
  }
  const conv = s.conv && s.conv.length ? `<span class="m-conv">Convened by <b>${s.conv.map(hl).join(', ')}</b></span>` : '';
  const sStar = `<button class="star ${starOn}" data-sstar="${s.id}" aria-label="Save session: ${esc(s.title)}" title="Save to My agenda" aria-pressed="${Boolean(starOn)}">${starOn?'&#9733;':'&#9734;'}</button>`;
  // a break or meeting: one slim row (its title, time and room, its star)
  if (isInterval(s)) return `<article class="card iv" data-sid="${s.id}" data-cat="${s.cat}" data-grp="${s.grp||''}" style="--c:${c};--cbg:${bg}">
    <div class="card-head">${s.grp ? grp : ''}<h3 tabindex="-1" id="h-${s.id}">${hl(s.title)}</h3>${sStar}</div>
    <div class="meta"><span class="m-time">${s.start}&#8211;${s.end}</span>${roomPlate(s.room)}${roomMapLinks(s.room, a => `<span>${a}</span>`)}</div>
  </article>`;
  return `<article class="card" data-sid="${s.id}" data-cat="${s.cat}" data-grp="${s.grp||''}" style="--c:${c};--cbg:${bg}">
    <div class="card-head">
      ${grp}
      <h3 tabindex="-1" id="h-${s.id}">${hl(s.title)}</h3>
      ${sStar}
    </div>
    <div class="meta">
      <span class="m-time">${s.start}&#8211;${s.end}</span>
      ${roomPlate(s.room)}
      ${conv}
      ${s.talks.length ? `<span class="m-n">${s.talks.length} talk${s.talks.length>1?'s':''}</span>` : ''}
      ${indicoUrl(s.url) ? `<span><a href="${s.url}" target="_blank" rel="noopener" aria-describedby="h-${s.id}">Open in Indico${NEW_TAB}</a></span>` : ''}
      ${roomMapLinks(s.room, a => `<span>${a}</span>`)}
      ${s.talks.length || s.desc || s.info ? `<button type="button" class="linkish t-share" data-share="s=${s.id}" data-share-title="${esc(s.title)}" aria-describedby="h-${s.id}">Share</button>` : ''}
    </div>
    ${eventInfoHtml(s)}
    ${talksHtml}
  </article>`;
}

// The chevron after a button that goes somewhere ("Focus this day", "Open in program")
const CHEV = '<svg class="ic" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>';
function fallbackHtml(){
  let out = '', count = 0;
  const dayLabel = DATA.days[state.day].label;
  DATA.days.forEach((d, i) => {
    if (i === state.day) return;
    const slots = d.slots.filter(slotMatches);
    if (!slots.length) return;
    count += slots.length;
    out += `<div class="day-section"><div class="day-head"><div><h2 class="dh-label">${esc(d.label)} 2026</h2><span class="dh-sub">${slots.length} matching session${slots.length>1?'s':''}</span></div><button class="dh-focus" data-focusday="${i}">Go to this day${CHEV}</button></div>${blocksHtml(slots, d.date)}</div>`;
  });
  if (!count) return { html:'', count:0 };
  const why = state.q ? ` for &ldquo;${esc(state.q)}&rdquo;` : ' for the current filters';
  const banner = `<div class="fallback-banner"><div><b>No matches on ${esc(dayLabel)}</b>${why}. Showing results from the rest of the week.</div><div class="fb-actions">${state.q?'<button data-fbclear>Clear search</button>':''}<button data-fball>Show all week</button></div></div>`;
  return { html: `<div class="fallback-wrap" id="fallbackZone">${banner}${out}</div>`, count };
}

function applyFilters(){
  const all = state.day === 'all';
  const days = all ? DATA.days : [DATA.days[state.day]];
  let shownSlots = 0, shownTalks = 0, totalSlots = 0, totalTalks = 0;
  days.forEach(d => d.slots.forEach(s => {
    totalSlots++; totalTalks += s.talks.length;
    if (slotMatches(s)){
      shownSlots++;
      s.talks.forEach(t => { if (talkMatches(t, s)) shownTalks++; });
    }
  }));
  const autoOpen = filterAuto = state.q && (!all || shownTalks <= 30);
  // (the cards and talks found in one pass: a lookup each on a page of thousands of
  // elements would take longer than all the rest)
  const cardOf = new Map();
  for (const card of document.querySelectorAll('#agenda .card[data-sid]')) if (!cardOf.has(card.dataset.sid)) cardOf.set(card.dataset.sid, card);
  const q = viewQ();
  days.forEach(d => d.slots.forEach(s => {
    const card = cardOf.get(s.id);
    if (!card) return;
    if (card._q === undefined) card._q = q;   // (built for this search)
    const ok = slotMatches(s);
    card.classList.toggle('hidden', !ok);
    if (ok) filterCard(card, s, autoOpen);
  }));
  const m = plateM = listCols();
  document.querySelectorAll('#agenda > .block, #agenda > .day-section .block').forEach(b => {
    const any = [...b.querySelectorAll('.card')].some(c => !c.classList.contains('hidden'));
    b.classList.toggle('hidden', !any);
    const cards = b.querySelector('.cards');
    if (any && cards) plateFit(cards, m);
  });
  for (const p of document.querySelectorAll('#agenda .blk-ph')) p.classList.toggle('hidden', !p._g.some(slotMatches));
  document.querySelectorAll('#agenda > .day-section').forEach(sec => {
    const vis = DATA.days[+sec.dataset.dayi].slots.filter(slotMatches).length;
    sec.classList.toggle('hidden', vis === 0);
    const sub = sec.querySelector('.dh-sub');
    if (sub && sec.dataset.dayi !== undefined){
      const tot = DATA.days[+sec.dataset.dayi].slots.length;
      sub.textContent = vis === tot ? countWord(tot, 'session') : `${vis} of ${countWord(tot, 'session')}`;
    }
  });

  // Nothing on this day? Search the rest of the week automatically.
  const main = document.getElementById('agenda');
  const oldFb = document.getElementById('fallbackZone');
  if (oldFb) oldFb.remove();
  let fbCount = 0;
  if (!all && shownSlots === 0){
    const fb = fallbackHtml();
    if (fb.count){
      main.insertAdjacentHTML('beforeend', fb.html);
      fbCount = fb.count;
      document.getElementById('fallbackZone').querySelectorAll('.card').forEach(card => {
        const s = slotById(card.dataset.sid);
        s.talks.forEach(t => {
          const li = card.querySelector(`.talk[data-tid="${t.id}"]`);
          if (!li) return;
          li.classList.toggle('hidden', !talkMatches(t, s));
          if (openMatchingTalk(t, s)) li.querySelector('details').open = true;
        });
      });
    }
  }

  const note = document.getElementById('emptyNote');
  if (!state.cats.size) note.innerHTML = NO_STREAMS_HTML;
  else {
    // the way out, as one button: clear what is narrowing the program
    const narrowed = state.group || state.cats.size < Object.keys(DATA.cats).length;
    const act = state.q && narrowed ? 'Clear the search and filters' : state.q ? 'Clear the search' : narrowed ? 'Reset filters' : '';
    note.innerHTML = (all ? 'No matches anywhere in the program.' : 'Nothing matches on this day or elsewhere this week.')
      + (act ? `<span class="empty-acts"><button type="button" class="toggle" data-reset-filters>${act}</button></span>` : '');
  }
  note.classList.toggle('show', shownSlots === 0 && fbCount === 0);

  const rl = document.getElementById('resultLine');
  if (fbCount){
    rl.innerHTML = `No matches on <b>${DATA.days[state.day].label}</b>. <b>${fbCount}</b> matching session${fbCount>1?'s':''} from the rest of the week below` + aliasChipsHtml();
  } else {
    const filtered = shownSlots !== totalSlots || shownTalks !== totalTalks;
    const of = n => filtered ? ` of ${n}` : '';
    rl.innerHTML = `${all ? 'All week' : '<b>' + DATA.days[state.day].label + '</b>'}: <b>${shownSlots}</b>${of(totalSlots)} session${totalSlots === 1 && shownSlots === 1 ? '' : 's'}, <b>${shownTalks}</b>${of(totalTalks)} talk${totalTalks === 1 && shownTalks === 1 ? '' : 's'}`
      + searchWeekHtml(shownSlots) + aliasChipsHtml() + dayEndedHtml();
  }
  paintStarCount();
  if (state.scope === 'program') renderTabs();
  blockHeightsSoon();
  const L = main._list;
  if (L && main.firstElementChild === L.first) listStamp(L);
  if (L && L.phs && L.phs.size && !L.job && L.t0 !== undefined) listLazyRun(L);
}

// A shown card's talks: those the search finds, opened when few are found.
let filterAuto = false;
function filterCard(card, s, autoOpen){
  if (s.talks.length){
    const lis = new Map([...card.querySelectorAll('.talk[data-tid]')].map(li => [li.dataset.tid, li]));
    s.talks.forEach(t => {
      const li = lis.get(t.id);
      if (!li) return;
      li.classList.toggle('hidden', !talkMatches(t, s));
      if (autoOpen && openMatchingTalk(t, s)) li.querySelector('details').open = true;
    });
  }
  if (autoOpen && curTerms().some(term => norm(s.desc).includes(term))){
    const ab = card.querySelector('details.about'); if (ab) ab.open = true;
  }
}
// A search on one day with few results offers the rest of the week (with none, the
// rest of the week shows by itself).
function searchWeekHtml(shown){
  if (!state.q || state.day === 'all' || !shown || shown > 10) return '';
  const others = DATA.days.reduce((n, d, i) => i === state.day ? n : n + d.slots.filter(slotMatches).length, 0);
  return others ? ` <button type="button" class="linkish rl-act" data-search-week>Search all week <span class="rl-n">(${others} more)</span></button>` : '';
}
// "Matched UNSW → University of New South Wales": a short form whose institution's
// name doesn't spell it out.
function aliasChipsHtml(q = viewQ()){
  return aliasTerms(q).map(({ term, groups }) => {
    const names = [...groups].map(g => { const l = AFF.groups[g][0], m = /\(([^)]+)\)\s*$/.exec(l); return m ? m[1] : l; });
    if (names.every(n => wordRe(term).test(norm(n)))) return '';
    return ` <span class="alias-chip">Matched <b>${esc(term.length <= 5 ? term.toUpperCase() : term)}</b>: ${esc(names.join(', '))}</span>`;
  }).join('');
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-search-week]')) return;
  state.day = 'all';
  rerender();
  document.querySelector('#daytabs [aria-pressed="true"]')?.focus({ preventScroll: true });
  if (window.scrollY > programTop()) scrollToProgramTop();
});

// everything is rendered up front; filtering just toggles visibility
function refresh(){
  if (state.scope === 'agenda') renderBuilder();
  if (state.layout === 'calendar') renderCalendar(); else if (state.scope !== 'agenda') applyFilters();
  agendaKeepHead();
  paintNow(); writeHash();
}
// My agenda's search or streams leaving nothing (Streams: None, a search with no match)
// while scrolled deep: the page shrinks to a short note, which with the agenda's header and
// buttons would end up above the toolbar, out of sight. Bring them back under it.
function agendaKeepHead(){
  if (state.scope !== 'agenda' || !document.querySelector('#builderList .ag-nomatch, #agenda .ag-nomatch')) return;
  if (window.scrollY > programTop()) scrollToProgramTop();
}

function rerender(){
  if (state.scope === 'participants'){
    renderPeople();
    paintStarCount();
    paintNow(); writeHash();
    return;
  }
  const personal = state.scope === 'agenda';
  renderChips();
  if (personal) renderBuilder();
  if (state.layout === 'calendar') renderCalendar();
  else if (!personal){ renderTabs(); renderAgenda(); }
  else blockHeightsSoon();
  agendaKeepHead();
  paintStarCount();
  // (renderCalendar ends with both, on either of its ways: a second time found nothing new
  // to mark or write, and in a Vertical day read its rows' places again, past the toolbar's
  // count just written)
  if (state.layout !== 'calendar'){ paintNow(); writeHash(); }
}
// (?txprof=1: its time, txpRender)
if (TXP){ const f = rerender; rerender = function(){ return txpRender(f, this, arguments); }; }

// The toolbar's static position: offsetTop of a stuck sticky element is the scroll position.
function programTop(){ return document.getElementById('toolbarAnchor').getBoundingClientRect().top + window.scrollY; }
// (inside a view change's redraw (inVT) at once: a smooth scroll would carry the page on
// under the transition, the new view sliding away from what it grows out of or into)
function scrollToProgramTop(){ window.scrollTo({ top: programTop(), behavior: inVT ? 'instant' : 'auto' }); }
// A day tab keeps the page still where it can: above the program nothing moves (no
// scroll down to it); in a day's calendar the scroll, and with it the folded toolbar,
// stays, unless the new day ends above the view; a list (another day's sessions, or
// the week) starts at the program's top.
function dayScroll(){
  if (window.scrollY <= programTop() + 1) return;
  const cal = state.layout === 'calendar' && state.day !== 'all' && document.querySelector('#agenda .hz-day, #agenda .vt-day');
  if (!cal){ scrollToProgramTop(); return; }
  const r = cal.getBoundingClientRect(), bar = document.querySelector('.sticky-wrap').getBoundingClientRect().bottom;
  if (r.bottom < bar + 120) scrollToProgramTop();
}

// ---------- events ----------
document.getElementById('daytabs').addEventListener('keydown', e => {
  const tabs = [...e.currentTarget.querySelectorAll('.daytab')];
  const index = tabs.findIndex(t => t === e.target || (e.target.dataset && t.dataset.day === e.target.dataset.day));   // (the tab may have been redrawn)
  const destination = {ArrowRight:(index+1)%tabs.length, ArrowLeft:(index+tabs.length-1)%tabs.length,
                       Home:0, End:tabs.length-1}[e.key];
  if (destination === undefined || index < 0) return;
  e.preventDefault();
  tabs[destination].focus({ preventScroll: true });   // (a held key: the next press starts from this tab)
  tabs[destination].click();
});
let tabIntent = '';
document.getElementById('daytabs').addEventListener('click', e => {
  const b = e.target.closest('.daytab'); if (!b) return;
  const day = b.dataset.day === 'all' ? 'all' : +b.dataset.day;
  tabIntent = b.dataset.day;
  // The Vertical day view slides between days itself (the tab shows pressed first).
  if (day !== 'all' && day !== state.day && vtShown()){
    const slide = () => vtSlideTo(day, { focus: 'tab', toTop: true });
    txPending(b, slide, slide, 0, false);   // (no snapshots: the tabs' slide starts at the press)
    return;
  }
  const go = () => {
    state.day = day;
    rerender();
    // (focus follows the latest tab pressed: a held arrow key's earlier days land after it)
    (document.querySelector(`#daytabs [data-day="${tabIntent}"]`) || document.querySelector('#daytabs [aria-pressed="true"]')).focus({preventScroll:true});
    dayScroll();
  };
  const vertical = state.layout === 'calendar' && state.scope === 'program' && state.orient === 'v' && state.day !== 'all' && day !== 'all';
  const week = (day === 'all') !== (state.day === 'all');
  if (day === state.day) go();
  else if (vertical) txPending(b, go, go, 0, false);
  // All week <-> a day: in the calendar the day grows out of the week or shrinks back
  // into it; a list zooms in or out (the same pair: a level for both ways, and always some
  // zoom, even for the Full program's long week, whose cards are then not named: plain)
  else if (week && state.layout === 'calendar') withTransition(day === 'all' ? 'dayout' : 'dayin', go, null, txDayOpts(day, { press: b }));
  else if (week) withTransition(day === 'all' ? 'zoomout' : 'zoom', go, null, txListDayOpts(day, { press: b }));
  else withTransition(day === 'all' || (state.day !== 'all' && day < state.day) ? 'back' : 'fwd', go, null, { to: { day }, press: b });
});

// A change of what the program shows by stream or group (a stream ticked or unticked, its
// "only", Select all, Deselect all, Reset filters, a group badge, the group pill's clear):
// `set` changes the choice, and the chips show it at once (the toolbar, with the open
// Streams panel in it, is drawn live over the change and keeps the focus where it is); the
// program is redrawn (`redraw`) as a change of its own ('filter': a pair held to Horizontal
// <-> Vertical's rules, TX_OWN), keyed on the sessions shown before and after (opts.was,
// opts.sees). In a list, a session from a stream hidden now fades and folds away where it
// was, one shown now unfolds in its place, and the rest glide to their new places, closing
// the gaps or making room (session cards only: their talks go with them); in the calendar,
// a hidden one fades out, one shown now fades in, and the rest move to their new lanes or
// columns, at their new sizes. Each change takes over from the last (any click settles the
// one still moving: settleTransition); with reduced motion, a plain swap.
function filterGo(set, redraw = refresh){
  settleTransition();
  const was = filterSees();
  set();
  viewGen++;
  renderChips();
  const sees = filterSees();
  if (state.scope === 'participants'){ redraw(); return; }
  // (the same sessions shown: no change to see, but what the view says about its streams,
  // above the sessions, can change height; the page keeps its place as for a change, the
  // toolbar stuck at the top staying there)
  if (was.size === sees.size && [...was].every(id => sees.has(id))){
    const y0 = window.scrollY, keep = filterPlace(sees);
    filterUnhold();
    filterNoAnchor();
    redraw();
    filterHold(keep(), y0);
    return;
  }
  const list = state.layout !== 'calendar', dir = sees.size > was.size ? 'in' : sees.size < was.size ? 'out' : 'swap';
  withTransition('filt', () => {
    const y0 = window.scrollY, keep = dir === 'in' ? () => y0 : filterPlace(sees);
    filterUnhold();
    filterNoAnchor();
    redraw();
    filterHold(keep(), y0);
  }, null, { to: {}, pair: 'filter', dir, was, sees,
    reshape: true, cap: mxOrientCap(), items: !list ? null : state.scope === 'agenda' ? '.ag-row' : '.card[data-sid]', collapse: list, appear: list ? 'fold' : 'fade', aux: !list,
    marks: list && state.scope === 'program' ? '.block-time, .block > .cards, .day-head' : null });
}
// The reader's place, for a page scrolled into the program, as sessions are hidden: the first
// session in sight (the highest, then the leftmost, under the toolbar) that the change leaves
// shown stays where it is on the screen, and the rest close up under it (a calendar is drawn
// anew, and its lanes hidden above would otherwise take the page's place with them). Not as
// sessions come in: the page keeps its scroll, and they show where they belong, what is under
// them making room (the browser's own keeping of a list's place could hold on to whatever is
// under the program, with no session shown its foot, and take the page down past all that
// comes in above it). Returns the function that gives the page's new scroll (or null: as it
// is), once the new view is drawn.
function filterPlace(sees){
  if (window.scrollY <= programTop() + 1) return () => null;
  const bar = tbEdge(), vh = innerHeight, vw = innerWidth, main = document.getElementById('main');
  let best = null;
  const take = el => {
    const sid = el.dataset.sid || el.dataset.weekSid;
    if (!sid || !sees.has(sid)) return;
    const r = el.getBoundingClientRect();
    if (r.height < 2 || r.top < bar || r.top >= vh || r.right <= 0 || r.left >= vw) return;
    const sc = el.closest(MX_SCROLL);
    if (sc){ const c = sc.getBoundingClientRect(); if (r.right <= c.left + 8 || r.left >= c.right - 8) return; }
    if (!best || r.top < best.top - 1 || (Math.abs(r.top - best.top) <= 1 && r.left < best.left)) best = { el, top: r.top, left: r.left, sid, tid: el.dataset.tid || '' };
  };
  // (a list's time blocks first, so that only those in sight are looked into)
  for (const b of main.querySelectorAll('#agenda > .block:not(.hidden), #agenda > .day-section:not(.hidden) .block:not(.hidden), #builderList .ag-row')){
    const r = b.getBoundingClientRect();
    if (r.bottom <= bar || r.top >= vh) continue;
    if (b.matches('.ag-row')) take(b); else for (const c of b.querySelectorAll('.card[data-sid]:not(.hidden)')) take(c);
    if (best) break;
  }
  if (!best) for (const el of main.querySelectorAll('#agenda :is(.hz-bar, .hz-talk, .vt-card, .week-blk:not(.week-off))')) take(el);
  if (!best) return () => null;
  return () => {
    const sel = best.tid ? `[data-tid="${CSS.escape(best.tid)}"]` : `[data-sid="${CSS.escape(best.sid)}"]:not([data-tid]), [data-week-sid="${CSS.escape(best.sid)}"]`;
    const el = best.el.isConnected && best.el.getClientRects().length ? best.el : [...main.querySelectorAll(sel)].find(x => x.matches(MX_ITEM) && x.getClientRects().length);
    if (!el) return null;
    // (My agenda's rows are drawn anew, each only as tall as its estimate until the browser
    // draws it: the row kept, and those above it up to a screen and a half, are measured first)
    if (el.matches('#builderList .ag-row')) layMeasureAbove(el);
    return Math.round(window.scrollY + el.getBoundingClientRect().top - best.top);
  };
}
// The page's scroll after the change: `y` (the place kept, or null: as it is), but with the
// toolbar stuck at the top before, never so far up that it comes down off it, the open
// Streams panel with it (the sessions move up instead). While the panel is open, a program
// too short for that now (a stream or two, or none) is held tall enough, its foot empty,
// until the panel closes (filterUnhold): held at that height as its least (min-height),
// once it is anywhere near as short, whatever it measures now, since My agenda's rows just
// drawn are only as tall as their estimates, and most come out shorter once the browser
// draws them, a frame on.
let filterHeld = false;
const tbStuckAt = () => Math.ceil(programTop() + (parseFloat(getComputedStyle(stickyWrap).marginTop) || 0));
function filterHold(y, y0){
  const floor = tbStuckAt();
  if (y === null) y = window.scrollY;
  if (y0 >= floor - 1){
    y = Math.max(y, floor);
    if (!filterPanel.hidden){
      const main = document.getElementById('main'), r = main.getBoundingClientRect();
      const below = document.documentElement.scrollHeight - (window.scrollY + r.bottom);
      const need = Math.ceil(y + innerHeight - below - (window.scrollY + r.top));
      // (not for one far taller: only rows in sight or near it are drawn, and shrink)
      if (need > 0 && need > r.height - innerHeight * 1.5){ main.style.minHeight = need + 'px'; filterHeld = true; }
    }
  }
  if (Math.abs(window.scrollY - y) > 1){
    window.scrollTo({ top: y, behavior: 'instant' });
    // (the page's own scroll: the toolbar stays as it is)
    TB.input = -1e9; TB.last = window.scrollY;
  }
  // (and a smooth scroll the redraw started, still to come, is called off: My agenda with
  // nothing left to show goes up to the program's top, the toolbar down off the top with it)
  else if (y0 >= floor - 1) window.scrollTo({ top: window.scrollY, behavior: 'instant' });
}
// (the browser's own keeping of the place is off meanwhile, until two frames on: it would
// otherwise move the page again, after this, on the next frame)
// (on <body> too: with it off on <html> alone, Chromium still kept a place, and one far off,
// as a calendar was drawn anew outside a view transition (Fade, Instant): the page moved by
// itself, 161 -> 1365px as a stream was turned off in a Vertical day above the program's
// top, which nothing put back, and 544 -> 2432 in a Horizontal day, put back only by
// filterHold. With <body>'s off as well it does not move: as with anchoring on, or off on
// every element)
let filterNA = 0;
function filterNoAnchor(){
  const st = document.documentElement.style, bs = document.body.style, n = ++filterNA;
  st.overflowAnchor = bs.overflowAnchor = 'none';
  requestAnimationFrame(() => requestAnimationFrame(() => { if (n === filterNA) st.overflowAnchor = bs.overflowAnchor = ''; }));
}
function filterUnhold(){
  if (!filterHeld) return;
  filterHeld = false;
  document.getElementById('main').style.minHeight = '';
}
// (the ids of the sessions the view's streams, group and search leave shown, on any day; in
// My agenda, of its saved items)
function filterSees(){
  if (state.scope === 'agenda') return new Set(agendaSaved().filter(agendaMatch).map(it => it.s.id));
  const out = new Set();
  for (const d of DATA.days) for (const s of d.slots) if (slotMatches(s)) out.add(s.id);
  return out;
}
// A click toggles one stream; "only" or a double-click shows just that stream.
// An empty selection stays empty (the page says so and offers Select all).
function soloStream(k){ filterGo(() => setViewCats(new Set([k]))); }
document.getElementById('chips').addEventListener('click', e => {
  const only = e.target.closest('[data-only]');
  if (only){ soloStream(only.dataset.only); return; }
  const b = e.target.closest('.chip'); if (!b) return;
  const k = b.dataset.cat;
  filterGo(() => { const cats = viewCats(); if (cats.has(k)) cats.delete(k); else cats.add(k); });
});
document.getElementById('chips').addEventListener('dblclick', e => {
  const b = e.target.closest('.chip');
  if (b) soloStream(b.dataset.cat);
});
function selectAllStreams(){ filterGo(() => setViewCats(new Set(Object.keys(DATA.cats)))); }
document.addEventListener('click', e => {
  if (e.target.closest('[data-select-all-streams]')) selectAllStreams();
});

document.getElementById('agenda').addEventListener('click', e => {
  // the empty My agenda, shown in the calendar too
  const empty = e.target.closest('.ag-empty');
  if (empty){
    const b = e.target.closest('[data-build], [data-open-move], [data-goprogram]');
    if (!b) return;
    if (b.matches('[data-build]')) openBuild(b);
    else if (b.matches('[data-open-move]')) openMoveDialog(b);
    else openInProgram(b);
    return;
  }
  if (e.target.closest('[data-browse-calendar]')){
    showView('calendar','program');
    document.querySelector('[data-scope="program"]').focus();
    return;
  }
  const f = e.target.closest('[data-focusday]');
  if (f){
    state.day = +f.dataset.focusday;
    rerender();
    scrollToProgramTop();
    return;
  }
  if (e.target.closest('[data-fbclear]')){
    clearSearch();
    rerender(); qEl.focus();
    return;
  }
  if (e.target.closest('[data-fball]')){
    state.day = 'all';
    rerender();
    scrollToProgramTop();
    return;
  }
  const badge = e.target.closest('.badge[data-grp]');
  if (badge){
    filterGo(() => { state.group = state.group === badge.dataset.grp ? null : badge.dataset.grp; });
    return;
  }
  const s = e.target.closest('[data-sstar]');
  if (s){
    const id = s.dataset.sstar;
    state.starred.has(id) ? state.starred.delete(id) : state.starred.add(id);
    s.classList.toggle('on', state.starred.has(id));
    s.setAttribute('aria-pressed', state.starred.has(id));
    s.textContent = state.starred.has(id) ? '★' : '☆';
    afterStarChange();
    return;
  }
  const t = e.target.closest('[data-tstar]');
  if (t){
    const id = t.dataset.tstar;
    state.starred.has(id) ? state.starred.delete(id) : state.starred.add(id);
    t.classList.toggle('on', state.starred.has(id));
    t.setAttribute('aria-pressed', state.starred.has(id));
    t.textContent = state.starred.has(id) ? '★' : '☆';
    afterStarChange();
    return;
  }
});

document.getElementById('grpclr').addEventListener('click', () => {
  filterGo(() => { state.group = null; });
});

const qEl = document.getElementById('q');
let qTimer = null, qPending = null;
// The search box serves the program (state.q), My agenda (state.aq) and, in the
// Participants view, the people search (state.pq). `which` names the one to clear.
function searchKey(){ return state.scope === 'participants' ? 'pq' : state.scope === 'agenda' ? 'aq' : 'q'; }
function clearSearch(which = searchKey()){
  clearTimeout(qTimer); qPending = null;
  state[which] = '';
  if (which === searchKey()){
    qEl.value = '';
    document.getElementById('clr').style.display = 'none';
  }
}
// A view change within the typing delay keeps what was typed for the view it was typed in.
function flushSearch(){
  if (!qPending) return;
  clearTimeout(qTimer);
  state[qPending.key] = qPending.v;
  qPending = null;
}
function syncSearchBox(){
  const people = state.scope === 'participants';
  flushSearch();
  qEl.value = state[searchKey()];
  document.getElementById('clr').style.display = qEl.value ? 'block' : 'none';
  qEl.setAttribute('aria-label', people ? 'Search participants by name or affiliation' : state.scope === 'agenda' ? 'Search my agenda' : 'Search the program');
  if (people) fitPlaceholder(['Search people or affiliations…', 'Search people…']);
}
qEl.addEventListener('input', () => {
  clearTimeout(qTimer);
  const key = searchKey();
  qPending = { key, v: qEl.value.trim() };
  qTimer = setTimeout(() => {
    flushSearch();
    if (key !== searchKey()) return;
    document.getElementById('clr').style.display = state[key] ? 'block' : 'none';
    // re-render so highlights update (the program list only shows and hides its cards
    // when it can)
    if (key === 'q' && searchQuick()){ paintStarCount(); writeHash(); }
    else rerender();
    if (window.scrollY > programTop()) scrollToProgramTop();
  }, key === 'pq' ? 120 : PHONE_MQ.matches ? 250 : 160);
});
document.getElementById('clr').addEventListener('click', () => {
  clearSearch();
  rerender(); qEl.focus();
});

// ---------- agenda builder ----------
function toMin(t){ return parseInt(t.slice(0,2),10)*60 + parseInt(t.slice(3,5),10); }

// Every star as an item, in time order: what sharing and moving the agenda carry.
function agendaSaved(ids = state.starred){
  const items = [];
  DATA.days.forEach((d, di) => d.slots.forEach(s => {
    if (ids.has(s.id)) items.push({ kind:'session', di, d, s, t:null, start:s.start, end:s.end });
    s.talks.forEach(t => {
      if (ids.has(t.id)) items.push({ kind:'talk', di, d, s, t, start:t.s, end:t.e });
    });
  }));
  items.sort((a,b) => (a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : (toMin(a.start) - toMin(b.start) || toMin(a.end) - toMin(b.end))));
  return items;
}
// My agenda as shown everywhere (list, calendars, Up next, exports, counts): a saved
// session takes in its saved talks (it.inner, in time order), so the two read as one
// item and never as a clash; a saved talk whose session is not saved stays a talk item.
function mergeSaved(raw){
  const hosts = new Map();
  for (const it of raw) if (it.kind === 'session'){ it.inner = []; hosts.set(it.s, it); }
  const out = [];
  for (const it of raw){
    const host = it.kind === 'talk' && hosts.get(it.s);
    if (host) host.inner.push(it.t); else out.push(it);
  }
  for (const h of hosts.values()) h.inner.sort((a, b) => toMin(a.s) - toMin(b.s) || toMin(a.e) - toMin(b.e));
  return out;
}
function agendaItems(){ return mergeSaved(agendaSaved()); }
// My agenda opens on a day with something saved: when the day it would open on (today,
// or the program's day) has nothing, the first day from today on that has, else the
// first that has. A day in the address (a link, a reload) is kept.
function agendaLandOnSaved(){
  if (state.day === 'all') return;
  const items = agendaItems();
  if (!items.length || items.some(it => it.di === state.day)) return;
  const ti = todayIdx();
  state.day = (items.find(it => it.di >= ti) || items[0]).di;
}

// ---------- My agenda's search and streams ----------
// The program's search (every word, any order, quoted phrases, accents, short forms such
// as "unsw") over saved items: a talk on its own text, speakers, affiliations and its
// session's title; a session on its own text or any talk in it (it.hits: the talks that
// carry the match when the session's text alone does not). Streams go by the session's
// stream. Hidden items get it.off, so a clash with one can say so; clashes, counts in
// the bar, exports, sharing and moving still cover the whole agenda.
function agendaFiltered(){ return termsOf(state.aq).length > 0 || state.acats.size !== Object.keys(DATA.cats).length; }
const titleHas = (s, term) => shortAlias(term) ? wordRe(term).test(norm(s.title)) : norm(s.title).includes(term);
function agendaMatch(it){
  it.hits = [];
  if (!state.acats.has(it.s.cat)) return false;
  const terms = termsOf(state.aq);
  if (!terms.length) return true;
  if (it.t) return terms.every(term => titleHas(it.s, term) || talkHas(it.t, term));
  const left = terms.filter(term => !slotHas(it.s, term));
  if (!left.length) return true;
  it.hits = it.s.talks.filter(t => left.every(term => talkHas(t, term)));
  return it.hits.length > 0;
}
// The items the filters leave shown (all of them when none is set).
function agendaFilter(items){
  const on = agendaFiltered();
  for (const it of items){ it.off = on && !agendaMatch(it); if (!on) it.hits = []; }
  return on ? items.filter(it => !it.off) : items;
}
const clashName = x => itemTitle(x) + (x.off ? ' (hidden by your search or streams)' : '');
function clearAgendaFilters(){
  state.acats = new Set(Object.keys(DATA.cats));
  clearSearch('aq');
  syncSearchBox();
  rerender();
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-clear-agenda-filters]')) return;
  clearAgendaFilters();
  document.getElementById('builderTitle').focus({ preventScroll: true });
});
// "Showing 4 of 7 agenda items · Clear filters" in the result line, and on one day the
// matches on other days.
// A day with nothing saved says so (the filters hide nothing there) and points to the
// matches on other days.
function agendaFilterLine(shown, total, otherDays){
  const day = state.day === 'all' ? '' : ` on ${esc(DATA.days[state.day].label)}`;
  const clear = '<button type="button" class="linkish rl-act" data-clear-agenda-filters>Clear filters</button>';
  if (!total) return `Nothing saved${day}${otherDays ? ` <button type="button" class="linkish rl-act" data-search-week>${otherDays} match${otherDays === 1 ? '' : 'es'} on other days</button>` : ''} ${clear}`;
  const more = otherDays ? ` <button type="button" class="linkish rl-act" data-search-week>All week <span class="rl-n">(${otherDays} more)</span></button>` : '';
  return `Showing <b>${shown}</b> of ${countWord(total, 'agenda item')}${day}${more} <button type="button" class="linkish rl-act" data-clear-agenda-filters>Clear filters</button>` + aliasChipsHtml();
}
// The days with something shown, but the one open, as buttons: "Mon 7 Dec (3)".
function agendaDayButtons(items){
  return DATA.days.map((d, i) => {
    const n = i === state.day ? 0 : items.filter(it => it.di === i).length;
    return n ? `<button type="button" class="toggle" data-agenda-day="${i}">${esc(d.label)} <span class="ag-dn">(${n}<span class="visually-hidden"> item${n === 1 ? '' : 's'}</span>)</span></button>` : '';
  }).join('');
}
// A search echoed in a heading, clipped (a long unbroken one would widen the page).
const clipQ = q => '“' + esc(q.length > 40 ? q.slice(0, 38).trimEnd() + '…' : q) + '”';
// When the filters hide everything on the day (or all week): say what hides it, and offer
// the days with matches and Clear filters. items: what the filters leave, all week.
function agendaNoMatchHtml(items){
  const q = state.aq, nCats = state.acats.size;
  const what = q && nCats < Object.keys(DATA.cats).length ? `${clipQ(q)} in the streams you picked` : q ? clipQ(q) : nCats ? 'the streams you picked' : '';
  const where = state.day === 'all' ? 'in your agenda' : `on ${esc(DATA.days[state.day].label)}`;
  const days = state.day === 'all' ? '' : agendaDayButtons(items);
  return `<div class="ag-empty ag-nomatch">
      <div class="ag-empty-icon" aria-hidden="true"><svg class="ic" viewBox="0 0 16 16" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="6.75" cy="6.75" r="4.75"/><path d="m10.25 10.25 4 4"/></svg></div>
      <h3>${nCats ? `Nothing ${where} matches ${what}` : 'No streams selected'}</h3>
      <p>${!nCats ? 'Pick streams in the Streams menu, or clear the filters.' : days ? 'These days have matches:' : 'Your saved items are all still there; the search and stream filters hide them.'}</p>
      ${days ? `<div class="ag-empty-actions ag-days" role="group" aria-label="Days with matches">${days}</div>` : ''}
      <div class="ag-empty-actions"><button type="button" class="toggle primary" data-clear-agenda-filters>Clear filters</button></div>
    </div>`;
}
// A day with nothing saved, and the days that have something.
function agendaEmptyDayHtml(day, items){
  const di = DATA.days.indexOf(day), days = agendaDayButtons(items);
  return `<div class="ag-empty ag-empty-day"><h3>Nothing saved on ${esc(day.label)}</h3>
    <p>${days ? 'Go to a day with saved items, pick' : 'Pick'} sessions or talks for this day in <b>Build my agenda</b>, or browse the day in the program.</p>
    ${days ? `<div class="ag-empty-actions ag-days" role="group" aria-label="Days with saved items">${days}</div>` : ''}
    <div class="ag-empty-actions"><button class="toggle primary" data-build>Build my agenda</button><button class="toggle" data-goprogram="${di}">Browse this day</button></div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-agenda-day]');
  if (b) document.querySelector(`#daytabs [data-day="${b.dataset.agendaDay}"]`)?.click();
});
// "3 sessions, 1 with a saved talk; 2 talks": a session with saved talks counts
// once; a part with nothing in it is left out. sep joins the parts ("; " by default).
function countWord(n, word, html){ return (html ? `<b>${n}</b>` : n) + ' ' + word + (n === 1 ? '' : 's'); }
function agendaCountText(items, html, sep = '; '){
  const sess = items.filter(x => x.kind === 'session'), nTalk = items.length - sess.length;
  const hosts = sess.filter(x => x.inner && x.inner.length), nInner = hosts.reduce((n, x) => n + x.inner.length, 0);
  const parts = [];
  if (sess.length){
    let t = countWord(sess.length, 'session', html);
    if (hosts.length){
      // the number of talks inside, so the stars add up ("10 holding 14 saved talks")
      const what = nInner === 1 ? 'a saved talk' : nInner + ' saved talks';
      const each = nInner === hosts.length;
      const clause = sess.length === 1 ? ' with ' + what
        : hosts.length === sess.length ? (each ? ', each with a saved talk' : ', holding ' + what)
        : each ? `, ${hosts.length} with a saved talk${nInner === 1 ? '' : ' each'}` : `, ${hosts.length} holding ${what}`;
      // in the bar the clause is detail that gives way first when space is short
      t += html ? `<span class="ag-sx">${clause}</span>` : clause;
    }
    parts.push(t);
  }
  const nPoster = items.filter(x => x.kind === 'talk' && x.s.cat === 'poster').length;
  if (nTalk - nPoster) parts.push(countWord(nTalk - nPoster, 'talk', html));
  if (nPoster) parts.push(countWord(nPoster, 'poster', html));
  return parts.length ? parts.join(sep) : 'nothing saved';
}

// One clash unit everywhere (the bar, the panel, the day views' labels and keys, All
// week's legend, the exports): "2 clashes (5 items)", a clash being a group of items that
// overlap one another. list: agenda items (it.clashes) or day-view entries (e.clash).
const clashKey = x => x.t ? x.t.id : x.s.id;
// (of: what an item clashes with; possible clashes count the same way with x => x.soft)
const trueOf = x => x.clash || x.clashes || [], softOf = x => x.soft || [];
function clashTally(list, of = trueOf){
  const up = new Map(), root = k => { while (up.get(k) !== k) k = up.get(k); return k; };
  for (const x of list){
    const cl = of(x);
    if (!cl.length) continue;
    const a = clashKey(x);
    if (!up.has(a)) up.set(a, a);
    for (const y of cl){
      const b = clashKey(y);
      if (!up.has(b)) up.set(b, b);
      up.set(root(a), root(b));
    }
  }
  return { groups: new Set([...up.keys()].map(root)).size, items: up.size,
    shown: list.filter(x => of(x).length).length };
}
// The same for what My agenda's calendar shows on day di (or all week), counted on its
// items as the bar counts them, not on the blocks that Show full sessions groups.
function agendaClashWords(di, soft){
  const all = agendaItems();
  markClashes(all);
  const items = agendaFilter(all), t = clashTally(di === undefined ? items : items.filter(it => it.di === di), soft ? softOf : trueOf);
  return (soft ? softWords : clashWords)(t.groups, t.items, agendaFiltered() ? t.shown : undefined);
}
// shown: how many of the items are on screen, while a search or streams hide some
// ("1 clash (1 of 2 items shown)").
function clashWords(groups, items, shown){
  const of = !items ? '' : shown !== undefined && shown < items ? `${shown} of ${items} items shown` : `${items} items`;
  return groups + (groups === 1 ? ' clash' : ' clashes') + (of ? ` (${of})` : '');
}
// "2 possible clashes (4 items)": the same unit for talks whose sessions overlap
const softWords = (groups, items, shown) => clashWords(groups, items, shown).replace(/^(\d+) /, '$1 possible ');

// it.clashes: the saved items it overlaps in time (a clash). it.soft: a possible clash
// ("session overlap"), with "Flag talks whose sessions overlap" on: an item in another
// session whose own time does not overlap it, but whose session's time does, so that being
// at both means leaving one session part-way for another room (two talks in parallel
// sessions, or a saved session and a talk in a session overlapping it). Never within one
// session, and never with a meal, break, registration or reception (Meals & Social): those
// are open-door, not a room one sits through.
const SOFT_SKIP = new Set(['social']);
function softLinked(a, b){
  return a.d === b.d && a.s !== b.s && !SOFT_SKIP.has(a.s.cat) && !SOFT_SKIP.has(b.s.cat)
    && toMin(a.s.start) < toMin(b.s.end) && toMin(b.s.start) < toMin(a.s.end)
    && !(toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end));
}
function markClashes(items){
  items.forEach(it => { it.clashes = []; it.soft = []; });
  for (let i = 0; i < items.length; i++){
    for (let j = i+1; j < items.length; j++){
      const a = items[i], b = items[j];
      if (a.d !== b.d) continue;
      // a talk inside its own starred session is not a clash
      if (a.s === b.s && (a.kind !== b.kind || a.s.cat === 'poster')) continue;
      if (toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end)){
        a.clashes.push(b); b.clashes.push(a);
      } else if (state.softClashes && softLinked(a, b)){
        a.soft.push(b); b.soft.push(a);
      }
    }
  }
}
// Possible clashes the setting would flag were it on (so the clash indicator can still
// offer the setting while it is off).
const softWouldFlag = items => items.some((a, i) => items.some((b, j) => j > i && softLinked(a, b)));
// Clash warnings hidden: both kinds go (the Build dialog keeps its marks, as before).
function clearClashes(items){ items.forEach(it => { it.clashes = []; it.soft = []; }); }
// Why a possible clash is one: "Different times, but their sessions (11:00–12:30 and
// 11:30–13:00) overlap", or "…but both sessions run 11:30–13:00".
function softReason(g){
  const spans = [...new Set(g.map(x => x.s.start + '–' + x.s.end))];
  const n = new Set(g.map(x => x.s)).size;
  return 'Different times, but ' + (spans.length === 1 ? `${n === 2 ? 'both' : 'all ' + n} sessions run ${spans[0]}`
    : `their sessions (${spans.slice(0, -1).join(', ')} and ${spans[spans.length - 1]}) overlap`);
}

// Overlap groups: connected clusters of the clash graph (A overlaps B and B
// overlaps C makes one group), in agenda order. Needs markClashes first.
function clashGroups(items, key = 'clashes'){
  const order = new Map(items.map((it, i) => [it, i]));
  const seen = new Set(), groups = [];
  for (const it of items){
    if (!it[key].length || seen.has(it)) continue;
    const group = [], stack = [it];
    seen.add(it);
    while (stack.length){
      const x = stack.pop();
      group.push(x);
      for (const y of x[key]) if (!seen.has(y)){ seen.add(y); stack.push(y); }
    }
    groups.push(group.sort((a, b) => order.get(a) - order.get(b)));
  }
  return groups;
}
function groupSpan(g){
  const start = g.map(x => x.start).sort()[0], end = g.map(x => x.end).sort().slice(-1)[0];
  return start + '–' + end;
}
function kindLabel(it){ return it.kind === 'session' ? 'Session' : it.s.cat === 'poster' ? 'Poster' : 'Talk'; }

// An agenda item's identity for the page (and view transitions): data-sid for a session,
// data-tid (and its session as data-in-sid) for a talk.
const itemIdAttrs = it => it.t ? `data-tid="${it.t.id}" data-in-sid="${it.s.id}"` : `data-sid="${it.s.id}"`;
// The ids an agenda item stands for: the item, and for a saved session the talks starred in it.
function itemIds(it){ return [it.t ? it.t.id : it.s.id, ...(it.inner || []).map(t => t.id)]; }
// The clash panel: each group of overlapping items, and for each item "Keep this", which
// removes the items that overlap it (with Undo).
// Possible clashes (soft) are listed the same way, each with why it is one, and without
// Keep this: moving between parallel sessions is often the plan, so the panel informs and
// leaves the choice (Remove in the list, or the setting) to the reader.
function clashPanelHtml(groups, numbers, soft){
  return `<ol class="cp-groups${soft ? ' cp-soft' : ''}">${groups.map(g => `<li class="cp-group">
      <div class="cp-head">${soft ? '<i class="cx-po" aria-hidden="true"></i><b>Possible clash' : '<i class="cx-fr" aria-hidden="true"></i><b>Clash'} ${numbers.get(g)}</b> <span class="cp-when">${esc(g[0].d.label)}, ${groupSpan(g)}</span>${soft ? `<span class="cp-why">${softReason(g)}</span>` : ''}</div>
      <ul class="cp-items">${g.map(it => {
        const [c, bg] = CAT_COLORS[it.s.cat];
        const drop = it.clashes.flatMap(itemIds), n = it.clashes.length;
        const keep = soft ? '' : `<button type="button" class="cp-keep" data-keep="${esc(itemIds(it)[0])}" data-drop="${esc(drop.join(','))}" aria-label="Keep this, remove the ${n === 1 ? 'other item' : n + ' others'} in clash ${numbers.get(g)}: keep ${esc(itemTitle(it))}" title="Keep this and remove ${n === 1 ? 'the item' : 'the ' + n + ' items'} it overlaps">Keep this</button>`;
        // an item My agenda's search or streams hide is still in the clash: said so
        const sub = [it.t ? `in ${esc(it.s.title)}${soft ? ` (${it.s.start}&#8211;${it.s.end})` : ''}` : '', it.off ? '<span class="cp-hid">Hidden by your search or streams</span>' : ''].filter(Boolean).join('. ');
        return `<li style="--c:${c};--cbg:${bg}" ${itemIdAttrs(it)}${it.off ? ' class="cp-off"' : ''}><span class="cp-time">${it.start}&#8211;${it.end}</span><span class="kind ag-kind${it.t ? ' k-t' : ''}">${kindLabel(it)}</span><button type="button" class="linkish cp-open" ${calendarDetailAttrs(it)}>${esc(itemTitle(it))}${it.off ? '<span class="visually-hidden"> (hidden by your search or streams)</span>' : ''}</button>${keep}${sub ? `<span class="cp-in">${sub}</span>` : ''}</li>`;
      }).join('')}</ul></li>`).join('')}</ol>`;
}
let clashPanelOpen = false;

function plannedHours(items){
  let mins = 0;
  DATA.days.forEach((d, di) => {
    const iv = items.filter(x => x.di === di).map(x => [toMin(x.start), toMin(x.end)]).sort((x,y) => x[0]-y[0]);
    let cur = null;
    for (const [s,e] of iv){
      if (!cur || s > cur[1]){ if (cur) mins += cur[1]-cur[0]; cur = [s,e]; }
      else cur[1] = Math.max(cur[1], e);
    }
    if (cur) mins += cur[1]-cur[0];
  });
  return mins/60;
}

function itemTitle(it){ return it.kind === 'session' ? it.s.title : it.t.t; }

function programJumpAttrs(it){
  const talk = it.t ? ` data-jumptalk="${it.t.id}"` : '';
  return `data-goprogram="${it.di}" data-jump="${it.s.id}"${talk}`;
}

function agRow(it){
  const [c,bg] = CAT_COLORS[it.s.cat];
  // highlighted for My agenda's search (hl is plain esc without one)
  const who = it.kind === 'talk'
    ? (it.t.sp.length ? personStr(it.t.sp) : 'Speaker TBA')
    : roomPlate(it.s.room);
  const word = it.s.cat === 'poster' ? 'poster' : 'talk', nIn = it.inner ? it.inner.length : 0;
  // who (or the room), then where it sits: spaced parts, no separators
  const sub2 = it.kind === 'talk'
    ? `<span class="ag-in">in ${hl(it.s.title)}</span>` + roomPlate(it.s.room, esc)
    : (it.s.talks.length ? `<span class="ag-n">${it.s.talks.length} ${word}${it.s.talks.length === 1 ? '' : 's'}${nIn ? `, ${nIn} saved` : ''}</span>` : '');
  // the room's campus map after it (Map and Overflow map kept together, as in the details)
  const maps = roomMapLinks(it.s.room);
  const clashes = state.hideClashes ? [] : [...new Map(it.clashes.map(x => [itemTitle(x), x])).values()];
  const nOff = clashes.filter(x => x.off).length;
  const clash = clashes.length
    ? `<span class="ag-clash"${nOff ? ` title="${nOff === clashes.length ? 'Hidden' : 'Partly hidden'} by your search or streams: the clash is still real"` : ''}><i class="cx-fr" aria-hidden="true"></i>Clashes with ${clashes.map(x => '“' + esc(itemTitle(x)) + '”' + (x.off ? ' <span class="ag-cx-off">(hidden by filters)</span>' : '')).join(', ')}</span>`
    : '';
  // a possible clash: a lighter, dashed line of its own, naming the other item and its time
  const softs = state.hideClashes ? [] : [...new Map((it.soft || []).map(x => [itemTitle(x), x])).values()];
  const soft = softs.length
    ? `<span class="ag-clash soft"><i class="cx-po" aria-hidden="true"></i><span><b>Possible clash</b>, sessions overlap: ${softs.map(x => '“' + esc(itemTitle(x)) + '” ' + x.start + '&#8211;' + x.end + (x.t ? ` <span class="ag-cx-in">in ${esc(x.s.title)} (${x.s.start}&#8211;${x.s.end})</span>` : '') + (x.off ? ' <span class="ag-cx-off">(hidden by filters)</span>' : '')).join(', ')}</span></span>`
    : '';
  // the search matched talks in this session that are not starred: name them
  const hits = (it.hits || []).filter(t => !(it.inner || []).includes(t));
  // as a list, one title a line (titles have commas of their own): up to five, and past
  // that the rest are a click away in the session's details
  const nHit = hits.length > 5 ? 4 : hits.length;
  const hitsHtml = hits.length ? `<div class="ag-hits"><span class="ag-hits-k" id="agh-${it.s.id}">Matches in this session</span><ul aria-labelledby="agh-${it.s.id}">${hits.slice(0, nHit).map(t =>
    `<li><button type="button" class="linkish" data-session-detail="${it.s.id}" data-talk-detail="${t.id}">${hl(t.t)}</button></li>`).join('')}${hits.length > nHit ? `<li class="ag-hit-more"><button type="button" class="linkish" data-session-detail="${it.s.id}">${hits.length - nHit} more in the session&#8217;s details</button></li>` : ''}</ul></div>` : '';
  const hit = new Set(it.hits || []);
  const tid = it.kind === 'talk' ? ` data-tstar="${it.t.id}"` : ` data-sstar="${it.s.id}"`;
  // a saved session lists the talks saved in it: one item, not a clash. Each has its own
  // star (filled: saved; a tap takes the talk out), apart from the session's Remove.
  const inner = nIn ? `<ul class="ag-inner" aria-label="Saved ${word}s in this session">${it.inner.map(t => {
    const sp = t.sp.map(p => p.n).join(', ');
    return `<li data-tid="${t.id}"${hit.has(t) ? ' class="ag-ihit"' : ''}><span class="ag-itime">${t.s}&#8211;${t.e}</span><span class="ag-imain"><button type="button" class="linkish" data-session-detail="${it.s.id}" data-talk-detail="${t.id}">${hl(t.t)}</button>${sp ? `<span class="ag-isp">${hl(sp)}</span>` : ''}</span><button type="button" class="ag-iun" data-tstar="${t.id}" data-in-session="${it.s.id}" aria-label="Remove ${word} from My agenda: ${esc(t.t)}" title="Saved. Remove this ${word} from My agenda (the session stays)"><span aria-hidden="true">&#9733;</span></button></li>`;
  }).join('')}</ul>` : '';
  const ids = itemIdAttrs(it);
  return `<li class="ag-row ${it.t ? 'is-talk' : 'is-sess'}${clashes.length ? ' has-clash' : ''}${softs.length ? ' has-soft' : ''}${nIn ? ' has-inner' : ''}" ${ids} data-date="${it.d.date}" data-start="${it.start}" data-end="${it.end}" style="--c:${c};--cbg:${bg}${agHeights && agHeights.has(itemIds(it)[0]) ? `;--cih:${agHeights.get(itemIds(it)[0])}px` : ''}">
    <span class="ag-time"><span class="ag-t0">${it.start}</span><span class="ag-t1"><span class="visually-hidden">to </span>${it.end}</span><span class="ag-ended">Ended</span><span class="ag-now">Now</span></span>
    <div class="ag-main">
      <span class="ag-title" id="agt-${it.t ? it.t.id : it.s.id}"><span class="kind ag-kind${it.t ? ' k-t' : ''}">${kindLabel(it)}</span>${hl(itemTitle(it))}</span>
      <span class="ag-sub">${who ? `<span class="ag-who">${who}</span>` : ''}${sub2}${maps ? `<span class="room-maps">${maps}</span>` : ''}</span>
      ${inner}${hitsHtml}${clash}${soft}
    </div>
    <div class="ag-actions">
      <button class="ag-btn" ${calendarDetailAttrs(it)} aria-describedby="agt-${it.t ? it.t.id : it.s.id}">${it.t ? 'Abstract' : 'Session details'}</button>
      <button class="ag-btn" ${programJumpAttrs(it)} aria-describedby="agt-${it.t ? it.t.id : it.s.id}">View in program</button>
      <button class="ag-btn rm"${tid} aria-label="Remove ${kindLabel(it).toLowerCase()} from My agenda: ${esc(itemTitle(it))}" title="Remove from My agenda${nIn ? ` (its saved ${word}${nIn === 1 ? ' stays' : 's stay'})` : ''}"><svg class="ic" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="m4 4 8 8M12 4l-8 8"/></svg><span class="rm-word"> Remove<span class="rm-kind"> ${kindLabel(it).toLowerCase()}</span></span></button>
    </div>
  </li>`;
}

function calendarDetailAttrs(it){
  return `data-session-detail="${it.s.id}" data-talk-detail="${it.t?.id || ''}"`;
}

// The agenda calendar's items: merged as everywhere (agendaItems), clashes marked over
// the whole agenda, then My agenda's search and streams applied (all = true skips them),
// and with "Show full sessions for favourite talks", each saved talk whose session is
// not saved shown inside that session (ctx: the session itself is not in My agenda).
// One render asks for these several times (tabs, each view, its key): they are kept until the
// current task ends, and only while the stars, filters and options they depend on are unchanged.
const acMemo = new Map();
function agendaCalendarItems(all = false, full = document.getElementById('includeParents').checked){
  const sig = [all, [...state.starred].join(), state.aq, [...state.acats].join(), full, state.hideClashes, state.softClashes].join('|');
  if (acMemo.has(sig)) return acMemo.get(sig);
  if (!acMemo.size) queueMicrotask(() => acMemo.clear());
  const out = agendaCalendarItemsNow(all, full);
  acMemo.set(sig, out);
  return out;
}
function agendaCalendarItemsNow(all, full){
  const items = agendaItems();
  markClashes(items);
  const shown = all ? items : agendaFilter(items);
  if (state.hideClashes) clearClashes(items);
  // counts go by the merged items (out.merged: shown; out.whole: the whole agenda), as
  // the badge and the list count them, not by the blocks grouping draws
  const out = groupFavourites(shown, full);
  return Object.assign(out === shown ? [...out] : out, { merged: shown, whole: items });
}
// Without full sessions, posters starred from one poster session (which all share its
// time slot) still show together in it, not as separate blocks stacked in one slot.
function groupFavourites(items, all = document.getElementById('includeParents').checked){
  const nPost = new Map();
  for (const it of items) if (it.kind === 'talk' && it.s.cat === 'poster') nPost.set(it.s, (nPost.get(it.s) || 0) + 1);
  const grouped = it => it.kind === 'talk' && (all || nPost.get(it.s) > 1);
  if (!items.some(grouped)) return items;
  const hosts = new Map(), hostOf = new Map(), out = [];
  for (const it of items){
    if (!grouped(it)){ out.push(it); continue; }
    let h = hosts.get(it.s);
    if (!h){
      // (as, ae: where its first saved talk sits, so the session drawn around the talk
      // keeps the talk's place among the items: see packLanes)
      h = { ...it, kind:'session', ctx:true, t:null, start:it.s.start, end:it.s.end, as:it.start, ae:it.end, inner:[], clashes:[], soft:[] };
      hosts.set(it.s, h);
      out.push(h);
    }
    h.inner.push(it.t);
    hostOf.set(it, h);
  }
  // clashes stay those of the saved talks, now pointing at what is shown
  const shown = x => hostOf.get(x) || x;
  for (const it of items){
    const h = hostOf.get(it);
    if (h) for (const x of it.clashes){ const y = shown(x); if (y !== h && !h.clashes.includes(y)) h.clashes.push(y); }
    if (h) for (const x of it.soft || []){ const y = shown(x); if (y !== h && !h.soft.includes(y)) h.soft.push(y); }
  }
  for (const it of out) if (!it.ctx) it.clashes = [...new Set(it.clashes.map(shown))];
  // (a possible clash with something it also truly clashes with is just a clash)
  for (const it of out) it.soft = [...new Set((it.soft || []).map(shown))].filter(y => y !== it && !it.clashes.includes(y));
  return out.sort((a,b) => a.di-b.di || (a.as || a.start).localeCompare(b.as || b.start) || (a.ae || a.end).localeCompare(b.ae || b.end));
}

// All week overview (Full program > Calendar > All week): the whole congress on one
// page, following the Horizontal | Vertical switch. Horizontal: one row per day on a
// shared time axis running left to right, with an hour ruler that sticks under the
// toolbar. Vertical: one column per day, time running down. Sessions are blocks in their
// stream colour, packed in lanes per cluster of overlapping sessions and labelled with
// their group code and a shortened title; plenaries and breaks are bands behind them.
// Sessions the search or stream filters leave out stay as faint shapes. A click opens
// that day's calendar at the session.
const WEEK_AB = { plenary:'Plenary', aip:'AIP', anzcop:'ANZCOP', commad:'COMMAD', focus:'Focus', poster:'Posters', edu:'EDU', events:'Event', special:'Forum', business:'Meeting', social:'Break' };
const WEEK_BANDS = ['plenary', 'social'];
function weekBounds(slots = DATA.days.flatMap(d => d.slots)){
  return [Math.floor(Math.min(...slots.map(s => toMin(s.start))) / 60) * 60,
          Math.ceil(Math.max(...slots.map(s => toMin(s.end))) / 60) * 60];
}
// "AIP QST: Quantum sensing, estimation & entanglement" -> QST (bold) Quantum sensing, …
// Returns [code, rest]: the block shows <b>code</b> and the rest, or the code alone
// (its badge) when too narrow for whole words (weekFit).
function weekLabelParts(s){
  const code = s.grp && s.grp !== 'Focus' ? s.grp : WEEK_AB[s.cat];
  const r = s.title.replace(/^(AIP|ANZCOP|COMMAD)\b\s*:?\s*/, '');
  const q = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (s.cat === 'focus' ? '(?: Session)?' : '');
  let m = r.match(new RegExp('^' + q + '\\s*[:\\-–]\\s*(.+)$'));
  if (m) return [code, ' ' + m[1], true];
  m = r.match(new RegExp('^' + q + '(\\s+\\d+)?$'));
  if (m) return [code, m[1] || ''];
  if (new RegExp('^' + q + '\\b').test(r)) return [code, r.slice(code.length)];
  return [code, ' ' + r, true];
}
function weekLabel(s){
  const [code, rest] = weekLabelParts(s);
  return `<b>${esc(code)}</b>${rest ? `<em>${esc(rest)}</em>` : ''}`;
}
// My agenda shows its saved items the same way, merged as everywhere: no bands, a
// talk item labelled with a star, a saved session with its starred-talk count, and
// overlapping items hatched side by side.
function weekOverview(){
  const agenda = dvAgenda();
  const days = agenda ? DATA.days.map(d => dayEntries(d)) : DATA.days.map(d => d.slots);
  // My agenda keeps its whole week's span while its search or streams hide items
  const [t0, t1] = agenda ? weekBounds(agendaFiltered() && days.flat().length ? agendaCalendarItems(true) : days.flat()) : weekBounds(), dur = t1 - t0;
  const pct = m => +((m - t0) / dur * 100).toFixed(3);
  const today = aedtNow().date;
  const order = Object.keys(DATA.cats);
  const horiz = state.orient !== 'v';
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  let axis = '';
  for (let m = t0; m <= t1; m += 60) axis += `<span class="${(m - t0) % 120 ? 'week-odd' : ''}" style="--p:${pct(m)}">${hhmm(m)}</span>`;
  const block = (x, di, l, w, band, cl = '') => {
    // x is a session, or (My agenda) an entry
    const s = agenda ? x.s : x, on = agenda || slotMatches(s), [c, bg] = CAT_COLORS[s.cat];
    const a = toMin(x.start), b = toMin(x.end);
    const clash = agenda && x.clash.length > 0, soft = agenda && !clash && x.soft.length > 0;
    const bandText = s.cat === 'plenary' ? 'Plenary' : s.title, parts = weekLabelParts(s);
    // a talk: a mic, then its title, or (weekFit, when narrow) its session's stream code
    const label = band ? esc(bandText)
      : agenda && x.t ? `<i class="k-ic" aria-hidden="true"></i><b class="wk-tc">${esc(parts[0])}</b><em>${esc(x.t.t)}</em>` : weekLabel(s) + (agenda && x.inner.size ? ` <b class="week-n" data-n="${x.inner.size}" aria-hidden="true">★</b>` : '');
    // the accessible name starts with the text shown (the full label; CSS may clamp it)
    const shown = band ? bandText : agenda && x.t ? x.t.t : parts[0] + (parts[2] ? ',' : '') + parts[1];
    const full = agenda && x.t ? `, starred talk in ${s.title}` : shown.endsWith(s.title.replace(/^(AIP|ANZCOP|COMMAD)\b\s*:?\s*/, '')) ? '' : `, ${s.title}`;
    // (a narrow talk shows its session's code instead of its title: both are in its name)
    const kind = agenda ? (x.t ? `${parts[0]} talk, ` : x.ctx ? 'session not saved, ' : 'session, ') : '';
    const aria = esc(`${shown}, ${kind}${DATA.days[di].label} ${x.start}–${x.end}${full}` + (agenda && x.inner.size ? `, ${x.inner.size} starred talk${x.inner.size === 1 ? '' : 's'}` : '') + (clash ? ', clash' : soft ? ', possible clash: sessions overlap' : ''));
    // My agenda: a session's starred talks as marks at their times inside it
    // (buttons of their own after the block, placed over its edge, so each is a stop for
    // the keyboard and has its own name)
    const marks = agenda && !x.t ? x.s.talks.filter(t => x.inner.has(t.id)).map(t => {
      const ta = Math.max(toMin(t.s), a), tb = Math.min(toMin(t.e), b);
      return tb > ta ? `<button type="button" class="week-tk${x.ctx ? ' ctx' : ''}" tabindex="-1" data-tid="${t.id}" data-in-sid="${s.id}" data-week-sid="${s.id}" data-week-tid="${t.id}" data-day="${di}" data-start="${ta}" data-end="${tb}"
        style="--c:${c};--a:${pct(a)};--h:${+((b - a) / dur * 100).toFixed(3)};--l:${l};--w:${w};--ta:${((ta - a) / (b - a) * 100).toFixed(2)};--tw:${((tb - ta) / (b - a) * 100).toFixed(2)}"
        aria-label="${esc(`${t.t}, starred ${s.cat === 'poster' ? 'poster' : 'talk'} in ${s.title}, ${DATA.days[di].label} ${t.s}–${t.e}`)}"></button>` : '';
    }).join('') : '';
    const ids = agenda && x.t ? `data-tid="${x.t.id}" data-in-sid="${s.id}"` : `data-sid="${s.id}"`;
    return `<button type="button" class="week-blk${band ? ' week-band' : ''}${on ? '' : ' week-off'}${clash ? ' has-clash' : soft ? ' has-soft' : ''}${agenda && x.ctx ? ' ctx' : ''}${agenda && x.t ? ' w-talk' : ''}${marks ? ' has-tk' : ''}" tabindex="-1" ${on ? '' : 'disabled aria-hidden="true"'}${cl}
      style="--c:${c};--cbg:${bg};--a:${pct(a)};--h:${+((b - a) / dur * 100).toFixed(3)};--l:${l};--w:${w}"
      ${ids} data-week-sid="${s.id}" data-code="${esc(s.grp && s.grp !== 'Focus' ? s.grp : WEEK_AB[s.cat])}"${agenda ? ` data-week-tid="${dvTid(x)}"` : ''} data-day="${di}" data-date="${DATA.days[di].date}" data-start="${a}" data-end="${b}" aria-label="${aria}"><span>${label}</span></button>${marks}`;
  };
  const counts = [], lanes = [];
  const isBand = s => !agenda && WEEK_BANDS.includes(s.cat);
  const cols = DATA.days.map((d, di) => {
    // (My agenda's items by place: a session drawn around a saved talk has the talk's, it.as)
    const sorted = list => [...list].sort((a, b) => (a.as || a.start).localeCompare(b.as || b.start) || order.indexOf(a.cat) - order.indexOf(b.cat)
      || ((a.s || a).grp || '').localeCompare((b.s || b).grp || '') || (a.ae || a.end).localeCompare(b.ae || b.end) || (a.at || a.title).localeCompare(b.at || b.title));
    const slots = sorted(days[di]);
    counts.push(agenda ? entCount(slots) : slots.filter(slotMatches).length);
    let html = '';
    // longer bands first, so a short break paints over an all-day one
    const bands = slots.filter(isBand).sort((x, y) => (toMin(y.end) - toMin(y.start)) - (toMin(x.end) - toMin(x.start)));
    for (const s of bands) html += block(s, di, 0, 100, true);
    // clusters of overlapping sessions, greedy lanes inside each
    const at = s => toMin(s.start), to = s => toMin(s.end);
    // (My agenda: lanes kept in their order with "Show full sessions" off, dvOffRank)
    const rank = agenda ? dvOffRank(d, off => laneMap(packLanes(sorted(off), at, to))) : null;
    const clusters = packLanes(slots.filter(s => !isBand(s)), at, to, rank);
    lanes.push(Math.max(1, ...clusters.map(c => c.lanes)));
    for (const c of clusters){
      const n = c.lanes;
      // (weekFit folds lanes too narrow for their column into a "+N" chip)
      for (const it of c.items) html += block(it.x, di, +(it.lane * 100 / n).toFixed(3), +(100 / n).toFixed(3), false, ` data-cl="${clusters.indexOf(c)}" data-ln="${it.lane}" data-nl="${n}"`);
    }
    const isToday = d.date === today;
    return `<div class="week-col${isToday ? ' today' : ''}" data-day="${di}" style="--lanes:${lanes[di]}" role="group" aria-label="${esc(d.label)}">${html}${isToday ? '<div class="week-now" hidden></div>' : ''}</div>`;
  });
  // a day with almost nothing on (registration Sunday) gets a narrow column
  const quiet = di => agenda ? !days[di].length : DATA.days[di].slots.length < 4;
  const heads = DATA.days.map((d, di) => {
    const [wd, dd, ...mon] = d.label.split(' ');
    const what = agenda ? 'item' : 'session';
    return `<button type="button" class="week-dayh${d.date === today ? ' today' : ''}${!horiz && quiet(di) ? ' week-dnar' : ''}" data-week-day="${di}" data-date="${d.date}" title="Open ${esc(d.label)}">
      <span>${d.date === today ? '<i class="na-glyph na-resolve" aria-hidden="true"></i>' : ''}${esc(wd)} ${esc(dd)}<span class="week-mon"> ${esc(mon.join(' '))}</span></span><small>${counts[di]}<span class="visually-hidden"> ${what}${counts[di] === 1 ? '' : 's'}</span></small></button>`;
  });
  const cats = order.filter(k => days.some(d => d.some(s => s.cat === k)));
  const nClash = agenda ? days.flat().filter(x => x.clash.length).length : 0;
  // My agenda's key: what each shape is (drawn as in the overview), then the streams
  const all = days.flat(), has = f => all.some(f);
  const key = !agenda ? '' : [
    has(x => !x.t && !x.ctx) ? '<li class="wk-k wk-ks"><i></i>Session</li>' : '',
    has(x => x.t) ? `<li class="wk-k wk-kt"><i></i>${has(x => x.t && x.s.cat !== 'poster') ? 'Talk' + (has(x => x.t && x.s.cat === 'poster') ? ' or poster' : '') : 'Poster'}</li>` : '',
    has(x => x.ctx) ? '<li class="wk-k wk-kg"><i></i>Session not saved (shown for what you saved in it)</li>' : '',
    has(x => !x.t && x.inner.size) ? `<li class="wk-k wk-km"><i><b></b></i>Saved ${has(x => !x.t && x.inner.size && x.s.cat !== 'poster') ? 'talk' : 'poster'} in a session</li>` : ''].join('');
  const legend = key + cats.map(k => `<li class="${agenda || state.cats.has(k) ? '' : 'week-off'}" style="--c:${CAT_COLORS[k][0]}"><i></i>${esc(DATA.cats[k])}</li>`).join('')
    + (nClash ? `<li class="week-lcx"><i></i>${agendaClashWords()}</li>` : '')
    + (agenda && all.some(x => x.soft.length) ? `<li class="week-lcx soft"><i></i>${agendaClashWords(undefined, true)}: sessions overlap</li>` : '');
  // the hint for a mouse or for touch (CSS shows the one that fits the device)
  const hint = `<h2 class="week-title">${agenda ? 'My agenda, all week' : 'All week'} <small>${esc(DATA.days[0].label)} – ${esc(DATA.days[DATA.days.length - 1].label)} 2026</small></h2>
    <p class="week-hint">${agenda ? `<span class="wh-ptr">Your saved items for the week, to scale, in their stream colours: sessions solid, talks outlined. Overlapping items sit side by side, marked by fine ink lines along the top. Click one, or a day, to open that day; with the keyboard, Tab to the grid and use the arrow keys.</span><span class="wh-tch">Your saved items for the week. Tap one to open its day.</span>`
    : `<span class="wh-ptr">The whole congress at a glance. Point at a session for its full title; click it, or a day, to open that day; with the keyboard, Tab to the grid and use the arrow keys.</span><span class="wh-tch">The whole congress at a glance. Tap a session to open its day.</span>`}</p>`;
  // what the keys do, read with the grid's one tab stop (weekFit) until the keys are used
  const keys = `<p class="visually-hidden" id="weekKeys">The grid is one stop for the Tab key. ${horiz ? 'Left and right arrows move along a day, up and down to the day before or after' : 'Up and down arrows move along a day, left and right to the day before or after'}${agenda ? ', stopping at the starred talks marked on a saved session' : ''}; Home and End go to a day's first and last ${agenda ? 'item' : 'session'}. Enter opens that day at the ${agenda ? 'item' : 'session'}.</p>`;
  const tail = `<ul class="week-legend" aria-label="Stream colours">${legend}</ul>${keys}`;
  if (horiz){
    // one row per day; the ruler sits outside the sideways scroller so it can stick
    // under the toolbar, and follows the scroller's position (weekSync)
    const rows = DATA.days.map((d, di) => `<div class="week-row${d.date === today ? ' today' : ''}">${heads[di]}${cols[di]}</div>`);
    return `<div class="week-ov week-h${agenda ? ' week-mine' : ''}" style="--dur:${dur}" data-t0="${t0}" data-t1="${t1}" role="region" aria-label="All week overview">
      ${hint}
      <div class="week-sx sx-box">
      <div class="week-rul"><div class="week-rul-in" aria-hidden="true"><span></span><div class="week-axis">${axis}</div></div>${weekMore(-1)}${weekMore(1)}</div>
      <div class="week-sc sx-sc"><div class="week-body">${rows.join('')}</div></div>
      <i class="sx-fade l" aria-hidden="true"></i><i class="sx-fade r" aria-hidden="true"></i></div>
      ${tail}
    </div>`;
  }
  // on a wide screen every column is wide enough for its busiest cluster to keep readable
  // blocks; on a phone the quiet day's column still holds its "Sun 6" head on one line.
  // A busy day's column is wider, in proportion to its most parallel items.
  const fr = di => +Math.max(1, lanes[di] / 2.5).toFixed(2);
  // (a short screen's: shared like a phone's, the quiet day's head on one line)
  const widths = (sm, short) => DATA.days.map((d, di) => quiet(di) ? `minmax(${short ? '3.5rem' : sm ? '2.5rem' : '5.25rem'},.45fr)`
    : sm ? `minmax(2.5rem,${fr(di)}fr)` : `minmax(max(5.25rem, ${lanes[di]} * var(--vbw)),${fr(di)}fr)`).join(' ');
  return `<div class="week-ov week-v${agenda ? ' week-mine' : ''}" style="--week-cols:${widths(false)};--week-cols-sm:${widths(true)};--week-cols-short:${widths(true, true)};--dur:${dur}" data-t0="${t0}" data-t1="${t1}" role="region" aria-label="All week overview">
    ${hint}
    <div class="week-sx sx-box">
    <div class="week-rul"><div class="week-rul-in week-head"><span></span>${heads.join('')}</div>${weekMore(-1)}${weekMore(1)}</div>
    <div class="week-sc sx-sc"><div class="week-body"><div class="week-axis" aria-hidden="true">${axis}</div>${cols.join('')}</div></div>
    <i class="sx-fade l" aria-hidden="true"></i><i class="sx-fade r" aria-hidden="true"></i></div>
    ${tail}
  </div>`;
}
const weekMore = d => `<button type="button" class="sx-more ${d < 0 ? 'l' : 'r'}" data-sxmore="${d}" tabindex="-1" aria-hidden="true">${d < 0 ? '<svg viewBox="0 0 12 12"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>Earlier' : 'Later<svg viewBox="0 0 12 12"><path d="M4.5 2.5 8 6 4.5 9.5"/></svg>'}</button>`;
// After rendering: fit each label to its block, across, wrapping at whole words onto as
// many lines as the block holds, never mid-word. A block too narrow for its words, or
// whose title would show none of its first word, shows its badge instead: the stream
// code (a talk: a mic and its session's code), cut with an ellipsis when it must be. In
// the vertical overview's tall, narrow columns the code stands in letters set one under
// another; a talk too small for any letters keeps its mic. Every block's full name is in
// its tooltip and accessible name. One tab stop for the blocks (arrow keys move between
// them).
function weekFit(root = document.getElementById('agenda')){
  const ov = root.querySelector('.week-ov');
  if (!ov) return;
  const vert = ov.classList.contains('week-v');
  if (vert){
    weekFold(ov);
    // a saved session's starred talks take a strip down its right side: 15px, or at
    // least 10px (a 9px mark) of a narrow block
    const tk = [...ov.querySelectorAll('.week-blk.has-tk:not(.week-hid)')], ws = tk.map(b => b.offsetWidth);
    tk.forEach((b, i) => b.style.setProperty('--tkw', (ws[i] >= 36 ? 15 : Math.max(10, Math.round(ws[i] * .4))) + 'px'));
  }
  // the marks follow their block: its lane (folded or not), strip and visibility
  for (const m of ov.querySelectorAll('.week-tk')){
    const b = weekMarkBlock(m);
    for (const k of ['--l', '--w', '--tkw']) m.style.setProperty(k, b.style.getPropertyValue(k));
    m.hidden = b.classList.contains('week-hid');
    if (m.hidden) m.tabIndex = -1;
  }
  // how far apart upright letters sit (measured: font, weight and spacing as drawn)
  const probe = document.createElement('i');
  probe.className = 'week-upm';
  probe.textContent = 'MMMMMMMMMM';
  (ov.querySelector('.week-blk:not(.week-hid)') || ov).appendChild(probe);
  const adv = probe.getBoundingClientRect().height / 10 || 9, upw = probe.getBoundingClientRect().width || 9;
  probe.remove();
  const cs = getComputedStyle(ov.querySelector('.week-blk') || ov);
  const fs = parseFloat(cs.fontSize) || 11, lh = fs * 1.12, abFont = `800 ${fs}px ${cs.fontFamily}`;
  // (cleared first: a refit, on resize, must not read the last fit's hidden labels)
  for (const b of ov.querySelectorAll('.week-blk:not(.week-nmore)')){ b.firstElementChild.hidden = false; b.classList.remove('week-up', 'week-ab', 'week-bdg', 'week-mic', 'week-nomic', 'week-tiny'); }
  const shown = getComputedStyle(ov.querySelector('.week-blk span') || ov).display !== 'none';
  const over = el => el.scrollWidth > el.clientWidth + 1;
  const todo = [];
  // (every block's size read first and every label set after: one layout in all, not
  // one a block; a block's size does not depend on its label)
  const blks = [...ov.querySelectorAll('.week-blk:not(.week-nmore)')], size = new Map(blks.map(b => [b, [b.clientWidth, b.clientHeight]]));
  for (const b of blks){
    const span = b.firstElementChild;
    if (b.classList.contains('week-off') || b.classList.contains('week-hid') || !shown || b.classList.contains('week-band')){ span.hidden = true; continue; }
    // (horizontal: a session's starred-talk marks take a strip along its bottom)
    const tk = !vert && b.classList.contains('has-tk');
    const [w, h] = size.get(b), lines = Math.floor((h - (b.classList.contains('has-clash') ? 4 : 2) - (tk ? 13 : 0)) / lh);
    if (lines < 1 || w < 10){
      if (b.classList.contains('w-talk') && w >= 10 && h >= 10) b.classList.add('week-mic'); else span.hidden = true;
      continue;
    }
    span.style.setProperty('--lines', lines);
    todo.push(b);
  }
  // measure after all labels are set (one layout), then fall back to the badge
  const nar = todo.filter(b => over(b.firstElementChild) || !weekWordShown(b.firstElementChild, fs, lh));
  for (const b of nar) b.classList.add('week-bdg');
  // (a badge cut by even part of a letter counts: its ellipsis would show)
  // Each step below is tried on all the blocks left at once: measured together, then set.
  const up = b => { b.classList.remove('week-bdg'); b.classList.add('week-up'); };
  let rest = [];
  for (const b of nar.filter(b => over(b.firstElementChild) || !weekCodeShown(b.firstElementChild, 0, true))){
    const [bw, h] = size.get(b), talk = b.classList.contains('w-talk'), n = b.dataset.code.length;
    const w = bw - (vert && b.classList.contains('has-tk') ? parseFloat(b.style.getPropertyValue('--tkw')) : 0);
    // upright letters (below a 4px top pad): the whole code, or at least three letters
    // of it and an ellipsis
    // (horizontal: a tall, narrow block too, above its starred-talk strip)
    const slots = w >= upw * .8 && (vert || h > 2.5 * w) ? Math.floor((h - (b.classList.contains('has-clash') ? 7 : 5) - (!vert && b.classList.contains('has-tk') ? 13 : 0)) / adv) : 0;
    // a short code across, its first four or three letters, reads better than the whole
    // code set upright: shown where it fits (measured on a canvas, no layout)
    const ab = [4, 3].filter(k => k < n).map(k => b.dataset.code.slice(0, k).trim()).find(t => t.length >= 3 && hzMeasure(abFont, t) <= w - 4);
    if (ab && h >= lh + (b.classList.contains('has-clash') ? 4 : 2)){ b.dataset.ab = ab; b.classList.remove('week-bdg'); b.classList.add('week-ab'); continue; }
    if (slots >= Math.min(n, 4)) up(b); else rest.push({ b, w, talk, slots });
  }
  // the code cut to an ellipsis still shows three letters of it (a talk's without its
  // mic, if need be); failing that, two upright letters and an ellipsis, a talk's
  // mic, or (too small for any of these) the colour alone
  rest = rest.filter(x => !weekCodeShown(x.b.firstElementChild, fs));
  const tl = rest.filter(x => x.talk);
  for (const x of tl) x.b.classList.add('week-nomic');
  const nomic = new Set(tl.filter(x => weekCodeShown(x.b.firstElementChild, fs)));
  for (const x of tl) if (!nomic.has(x)) x.b.classList.remove('week-nomic');
  rest = rest.filter(x => !nomic.has(x));
  for (const x of rest) if (x.slots >= 3) up(x.b);
  // (last: the code in smaller letters)
  rest = rest.filter(x => x.slots < 3);
  for (const x of rest) x.b.classList.add('week-tiny');
  for (const x of rest.filter(x => !weekCodeShown(x.b.firstElementChild, fs * .82))){
    x.b.classList.remove('week-bdg', 'week-tiny');
    if (x.talk && x.w >= 10) x.b.classList.add('week-mic'); else x.b.firstElementChild.hidden = true;
  }
  weekBandLabels([...ov.querySelectorAll('.week-col')], shown, lh);
  const blocks = weekBlocks(ov);
  if (!blocks.some(b => b.tabIndex === 0) && !ov.querySelector('.week-tk[tabindex="0"]:not([hidden])') && blocks[0]) blocks[0].tabIndex = 0;
  const stop = !ov._keyed && ov.querySelector('.week-blk[tabindex="0"], .week-tk[tabindex="0"]');
  if (stop) stop.setAttribute('aria-describedby', 'weekKeys');
  weekSync(ov);
  weekSeedScroll(ov);
  weekPaintNow();
}
// On a phone the sideways overview opens at the time of day that matters: half an hour
// before now during the congress's hours (it is on now there), else the day's 08:30
// start, not at 07:00's empty morning. Once, for the overview just drawn.
function weekSeedScroll(ov){
  if (ov._seeded || !ov.classList.contains('week-h') || !PHONE_MQ.matches) return;
  ov._seeded = true;
  const sc = ov.querySelector('.week-sc'), col = ov.querySelector('.week-col');
  if (!sc || !col || sc.scrollLeft) return;
  const n = aedtNow(), t0 = +ov.dataset.t0, t1 = +ov.dataset.t1, dur = t1 - t0;
  const live = todayIdx() >= 0 && n.min >= t0 && n.min <= t1;
  const m = live ? Math.max(t0, n.min - 30) : Math.max(t0, 8.5 * 60);
  sc.scrollLeft = Math.max(0, (m - t0) / dur * col.offsetWidth);
  if (sc.onscroll) sc.onscroll();
}
// Does a label show at least the start (four letters, or the whole word) of its title's
// first word, with room for the ellipsis when more follows? (No title: nothing to show.)
function weekWordShown(span, fs, lh){
  const tn = span.querySelector('em')?.firstChild;
  if (!tn || tn.nodeType !== 3) return true;
  const t = tn.textContent, i = t.search(/[^\s·:–-]/);
  if (i < 0) return true;
  const sp = t.slice(i).search(/\s/), j = sp < 0 ? t.length : i + sp;
  const r = document.createRange();
  r.setStart(tn, i); r.setEnd(tn, Math.min(j, i + 4));
  // (a text box is taller than its line: compare its middle)
  const rr = r.getBoundingClientRect(), sr = span.getBoundingClientRect(), right = sr.right - 2.5, mid = (rr.top + rr.bottom) / 2;
  if (mid > sr.bottom || rr.right > right) return false;
  const more = Math.min(j, i + 4) < t.length || tn.parentElement.nextSibling;
  return !more || mid < sr.bottom - lh || rr.right + fs * .9 <= right;
}
const weekName = b => { const s = slotById(b.dataset.weekSid), t = b.dataset.weekTid && s.talks.find(x => x.id === b.dataset.weekTid); return t ? t.t : s.title; };
function weekCodeShown(span, fs, whole = false){
  const tn = span.querySelector('b')?.firstChild;
  if (!tn) return false;
  // (against the label's own content edge: a badge may shrink to fit its code)
  const right = span.getBoundingClientRect().right - parseFloat(getComputedStyle(span).paddingRight) + .01;
  const r = document.createRange(), upTo = n => { r.setStart(tn, 0); r.setEnd(tn, n); return r.getBoundingClientRect().right; };
  if (upTo(tn.length) <= right) return true;
  return !whole && tn.length > 3 && upTo(3) + fs * .9 <= right;
}
// Vertical overview: a cluster with more parallel items than its column has room for
// (20px each on a phone or a short screen; a wide screen's columns are sized to hold theirs) keeps the
// lanes that fit and folds the rest into a "+N" chip over their times, which opens the
// day at the first of them.
const WEEK_SHORT = matchMedia('(max-height:450px)');
function weekFold(ov){
  for (const x of ov.querySelectorAll('.week-nmore')) x.remove();
  // (a short screen's shared columns: room beside a code for a starred-talk strip)
  const minW = WEEK_SHORT.matches ? (ov.classList.contains('week-mine') ? 26 : 20) : PHONE_MQ.matches ? 20 : 18, t0 = +ov.dataset.t0, dur = +ov.dataset.t1 - t0;
  const pct = m => +((m - t0) / dur * 100).toFixed(3);
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  for (const col of ov.querySelectorAll('.week-col')){
    const k = Math.max(2, Math.floor(col.clientWidth / minW)), cl = new Map();
    for (const b of col.querySelectorAll('.week-blk[data-cl]')){
      b.classList.remove('week-hid');
      const n = +b.dataset.nl, ln = +b.dataset.ln, fold = n > k;
      b.style.setProperty('--l', +((ln * 100) / (fold ? k : n)).toFixed(3));
      b.style.setProperty('--w', +(100 / (fold ? k : n)).toFixed(3));
      if (!fold || ln < k - 1) continue;
      b.classList.add('week-hid');
      b.tabIndex = -1;
      if (!b.classList.contains('week-off')) cl.set(b.dataset.cl, (cl.get(b.dataset.cl) || []).concat(b));
    }
    for (const hid of cl.values()){
      hid.sort((x, y) => x.dataset.start - y.dataset.start);
      const a = Math.min(...hid.map(b => +b.dataset.start)), z = Math.max(...hid.map(b => +b.dataset.end)), f = hid[0];
      const day = DATA.days[+f.dataset.day];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'week-blk week-nmore';
      chip.tabIndex = -1;
      Object.assign(chip.dataset, { weekSid: f.dataset.weekSid, weekTid: f.dataset.weekTid || '', day: f.dataset.day, date: f.dataset.date, start: a, end: z, more: hid.map(b => b.dataset.weekSid + '/' + (b.dataset.weekTid || '')).join(' ') });
      chip.style.cssText = `--a:${pct(a)};--h:${pct(z) - pct(a)};--l:${+((k - 1) * 100 / k).toFixed(3)};--w:${+(100 / k).toFixed(3)}`;
      chip.setAttribute('aria-label', `${hid.length} more item${hid.length === 1 ? '' : 's'}, ${day.label} ${hhmm(a)}–${hhmm(z)}: ${hid.map(weekName).join('; ')}. Opens the day.`);
      chip.innerHTML = `<span aria-hidden="true">+${hid.length}</span>`;
      col.appendChild(chip);
    }
  }
}
// A band's label, then shorter names for it, longest first.
function weekBandNames(t){
  const short = /^Plenary/.test(t) ? ['Plen.'] : /Tea$/.test(t) ? ['Tea'] : /^Lunch/.test(t) ? ['Lunch'] : /^Registration/.test(t) ? ['Registration', 'Reg.'] : /Breakfast$/.test(t) ? ['Breakfast'] : [];
  return [t, ...short.filter(x => x.length < t.length)];
}
// Band labels (Plenary, Lunch break) sit above the blocks, at the first place inside
// the band that no session block, later band or other label covers; failing that, at
// the band's top right on their own background. A label with no room in full gives way
// to its short name ("Lunch", "Plen."), and one with no room for that is left out.
// (All the columns at once, in steps: every place read, then every label added, then
// their widths read, then every label placed: a few layouts in all, not two a label.)
function weekBandLabels(cols, shown, lh){
  for (const col of cols) for (const x of col.querySelectorAll('.week-blab')) x.remove();
  if (!shown) return;
  const lH = Math.ceil(lh) + 2;
  const jobs = cols.map(col => {
    const cr = col.getBoundingClientRect();
    const items = [...col.querySelectorAll('.week-blk')];
    const rs = items.map(el => { const r = el.getBoundingClientRect(); return { x0: r.left - cr.left, x1: r.right - cr.left, y0: r.top - cr.top, y1: r.bottom - cr.top }; });
    return { col, items, rs, labs: [] };
  });
  for (const job of jobs) job.items.forEach((b, i) => {
    if (!b.classList.contains('week-band') || b.classList.contains('week-off')) return;
    const r = job.rs[i];
    if (r.x1 - r.x0 < 26 || r.y1 - r.y0 < lH - 1) return;
    const lab = document.createElement('span');
    lab.className = 'week-blab' + (b.classList.contains('week-past') ? ' week-past' : '');
    lab.setAttribute('aria-hidden', 'true');
    for (const k of ['--c', '--cbg']) lab.style.setProperty(k, b.style.getPropertyValue(k));
    lab.textContent = b.firstElementChild.textContent;
    job.col.appendChild(lab);
    job.labs.push({ lab, i, r });
  });
  // each label in full, or else a short name ("Lunch break", "Lunch"), never a cut word
  // ("Ple…"): the names' widths from the full one's (same padding) and the text's
  const pen = weekBandLabels.pen = weekBandLabels.pen || document.createElement('canvas').getContext('2d');
  let font = '';
  for (const job of jobs) for (const l of job.labs){
    const want = Math.ceil(l.lab.getBoundingClientRect().width) + 1, full = l.lab.textContent;
    // (every label has the same type)
    if (!font){ font = cssFont(l.lab); if (pen.font !== font) pen.font = font; }
    const pad = want - pen.measureText(full).width;
    l.names = weekBandNames(full).map(t => ({ t, w: t === full ? want : Math.ceil(pen.measureText(t).width + pad) }));
  }
  for (const { col, items, rs, labs } of jobs){
    const placed = [];
    for (const { lab, i, r, names } of labs){
      const b = items[i];
      // what covers this band: session blocks, bands painted over it, labels so far
      const obst = rs.filter((o, j) => items[j] !== b && !items[j].classList.contains('week-off') && (!items[j].classList.contains('week-band') || j > i)).concat(placed);
      // (one pass down the band: the first place for each name, until the full one fits)
      const found = [];
      for (let y = r.y0; y + lH <= r.y1 + 1 && !found[0]; y += 3){
        const cut = obst.filter(o => o.y0 < y + lH && o.y1 > y && o.x1 > r.x0 && o.x0 < r.x1).sort((a, c) => a.x0 - c.x0);
        let x = r.x0 + 3;
        for (const o of cut.concat([{ x0: r.x1, x1: r.x1 }])){
          names.forEach((nm, k) => { if (!found[k] && o.x0 - x >= nm.w) found[k] = { x, y, w: nm.w, t: nm.t }; });
          x = Math.max(x, o.x1 + 2);
        }
      }
      let spot = found.find(Boolean) || null;
      if (!spot){
        // nowhere free: at the band's top right (or bottom right), clear of the blocks'
        // left-aligned labels; in the vertical overview not over a block at all (its
        // letters would hide), so a band covered from top to bottom keeps its colour alone,
        // as does a band too narrow for even its short name
        const nm = names.find(n => n.w <= r.x1 - r.x0 - 4);
        if (!nm){ lab.remove(); continue; }
        const w = nm.w;
        const blk = rs.filter((o, j) => !items[j].classList.contains('week-band') && !items[j].classList.contains('week-off') && !items[j].classList.contains('week-hid'));
        const hits = c => blk.some(o => o.y0 < c.y + lH && o.y1 > c.y && o.x1 > c.x && o.x0 < c.x + c.w);
        const cands = [r.y0, r.y1 - lH].map(y => ({ x: r.x1 - w - 2, y, w, t: nm.t }));
        spot = cands.find(c => !hits(c)) || (col.closest('.week-v') ? null : cands[0]);
        if (!spot){ lab.remove(); continue; }
        lab.classList.add('week-blab-over');
      }
      if (spot.t !== lab.textContent) lab.textContent = spot.t;
      Object.assign(lab.style, { left: spot.x + 'px', top: spot.y + 'px', width: spot.w + 'px' });
      placed.push({ x0: spot.x, x1: spot.x + spot.w, y0: spot.y, y1: spot.y + lH });
    }
  }
}
// The sticky ruler (horizontal) or day heads (vertical) follow the sideways scroller.
function weekSync(ov){
  const sc = ov.querySelector('.week-sc'), rul = ov.querySelector('.week-rul-in');
  if (!sc || !rul) return;
  const move = () => { rul.style.transform = sc.scrollLeft ? `translateX(${-sc.scrollLeft}px)` : ''; ov.classList.toggle('week-scrolled', sc.scrollLeft > 0); };
  sc.onscroll = move;
  move();
}
// A starred-talk mark's session block (the block it follows in its column).
const weekMarkBlock = m => { let b = m.previousElementSibling; while (b && !b.classList.contains('week-blk')) b = b.previousElementSibling; return b; };
const weekBlocks = (root, di) => [...root.querySelectorAll(di === undefined ? '.week-blk:not(.week-off):not(.week-hid)' : `.week-col[data-day="${di}"] .week-blk:not(.week-off):not(.week-hid)`)];
// A day's keyboard stops in time order, each saved session followed by its starred talks.
function weekStops(ov, di){
  const h = ov.classList.contains('week-h');
  return weekBlocks(ov, di).sort((x, y) => x.dataset.start - y.dataset.start || (h ? x.offsetTop - y.offsetTop : x.offsetLeft - y.offsetLeft))
    .flatMap(b => { const r = [b]; for (let m = b.nextElementSibling; m && m.classList.contains('week-tk'); m = m.nextElementSibling) if (!m.hidden) r.push(m); return r; });
}
function weekPaintNow(){
  const ov = document.querySelector('#agenda .week-ov');
  if (!ov) return;
  const n = aedtNow(), t0 = +ov.dataset.t0, t1 = +ov.dataset.t1;
  const line = ov.querySelector('.week-now');
  if (line){
    line.hidden = !(n.min >= t0 && n.min <= t1);
    line.style.setProperty('--np', (n.min - t0) / (t1 - t0) * 100);
  }
  for (const b of ov.querySelectorAll('.week-blk')) b.classList.toggle('week-past', b.dataset.date < n.date || (b.dataset.date === n.date && +b.dataset.end <= n.min));
  for (const d of ov.querySelectorAll('.week-dayh')) d.classList.toggle('week-pastday', d.dataset.date < n.date);
}
function weekTarget(sid, tid = ''){
  const main = document.getElementById('agenda');
  const button = main.querySelector(`[data-session-detail="${sid}"][data-talk-detail="${tid}"]:not(.hz-talk):not(.vt-tk)`)
    || (tid && main.querySelector(`[data-session-detail="${sid}"][data-talk-detail="${tid}"]`))
    || main.querySelector(`[data-session-detail="${sid}"][data-talk-detail=""]`) || main.querySelector(`[data-session-detail="${sid}"]`);
  return button ? { button, box: button.closest('.hz-bar, .vt-card') || button } : null;
}
// Click a block (or a day head) to open that day in the current Horizontal or Vertical
// layout, scrolled to the session: the day grows out of its row or column, the block
// into the session's bar or card.
function weekOpenDay(di, sid, from, tid = ''){
  const day = DATA.days[di], s = sid ? slotById(sid) : null;
  // the timeline opens with the session near its left edge
  if (s && state.orient !== 'v') HZ.left[(dvAgenda() ? 'a:' : '') + day.date] = toMin(s.start) - (PHONE_MQ.matches ? 15 : 30);
  withTransition(state.day === 'all' ? 'dayin' : 'zoom', () => {
    state.day = di;
    rerender();
    const t = s && weekTarget(s.id, tid);
    if (!t){
      scrollToProgramTop();
      document.querySelector('#daytabs [aria-pressed="true"]')?.focus({ preventScroll:true });
      return null;
    }
    const hz = t.box.closest('.hz-day');
    if (hz) hzScrollTo(hz, toMin(s.start) - (PHONE_MQ.matches ? 15 : 30), 0, 'instant');
    else t.box.scrollIntoView({ block:'center', inline:'nearest', behavior:'instant' });
    if (hz) t.box.scrollIntoView({ block:'center', inline:'nearest', behavior:'instant' });
    const bar = document.querySelector('.sticky-wrap').getBoundingClientRect().bottom;
    const stick = hz ? hz.querySelector('.hz-ruler').offsetHeight + 18 : vtStick(t.box);
    const top = t.box.getBoundingClientRect().top - bar - stick - 12;
    if (top < 0) window.scrollBy({ top, behavior:'instant' });
    t.button.focus({ preventScroll:true });
    t.box.classList.add('week-hit');
    setTimeout(() => t.box.classList.remove('week-hit'), 1400 * motionK() + 200);
    return t.box;
  }, from, state.day === 'all' ? txDayOpts(di, { press: document.querySelector(`#daytabs .daytab[data-day="${di}"]`) })
    : { to: { day: di }, press: document.querySelector(`#daytabs .daytab[data-day="${di}"]`) });
}
function weekTip(){
  let tip = document.getElementById('weekTip');
  if (!tip){ tip = document.createElement('div'); tip.id = 'weekTip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip); }
  return tip;
}
function weekShowTip(b, mark){
  const s = slotById(b.dataset.weekSid), d = DATA.days[+b.dataset.day];
  const tid = mark ? mark.dataset.tid : b.dataset.weekTid;
  const t = tid ? s.talks.find(x => x.id === tid) : null;
  const tip = weekTip();
  if (b.classList.contains('week-nmore')){
    const hid = b.dataset.more.split(' ').map(k => {
      const [sid, tid] = k.split('/'), x = slotById(sid), y = tid && x.talks.find(z => z.id === tid);
      return `<br>${y ? `${y.s} ★ ${esc(y.t)}` : `${x.start} ${esc(x.title)}`}`;
    });
    tip.innerHTML = `<b>${hid.length} more on ${esc(d.label)}</b>${hid.join('')}`;
    return weekPlaceTip(tip, b);
  }
  const what = [s.grp && s.grp !== 'Focus' ? (DATA.groups[s.grp] || s.grp) : DATA.cats[s.cat], s.room].filter(Boolean).join(', ');
  // My agenda: the starred talks in a saved session, and what an item clashes with
  const it = dvAgenda() ? agendaCalendarItems().find(x => x.s === s && (x.t ? x.t === t : !t)) : null;
  const extra = it ? (it.inner || []).map(x => `<br>★ ${x.s} ${esc(x.t)}`).join('') + (it.clashes.length ? `<br>Clashes with ${it.clashes.map(x => esc(clashName(x))).join('; ')}` : '')
    + (it.soft && it.soft.length ? `<br>Possible clash, sessions overlap: ${it.soft.map(x => esc(clashName(x)) + ` (${x.start}–${x.end})`).join('; ')}` : '') : '';
  tip.innerHTML = t ? `<b>★ ${esc(t.t)}</b>${esc(d.label)}, ${t.s}–${t.e}<br>in ${esc(s.title)}${mark ? '' : extra}`
    : `<b>${esc(s.title)}</b>${esc(d.label)}, ${s.start}–${s.end}${what ? '<br>' + esc(what) : ''}${extra}`;
  weekPlaceTip(tip, mark || b);
}
function weekPlaceTip(tip, b){
  tip.hidden = false;
  const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const right = r.right + 8 + w < innerWidth - 8;
  tip.style.left = (right ? r.right + 8 : Math.max(8, r.left - w - 8)) + 'px';
  tip.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top + Math.min(r.height, 40) / 2 - h / 2)) + 'px';
}
const weekHideTip = () => { const tip = document.getElementById('weekTip'); if (tip) tip.hidden = true; };
{
  const agendaEl = document.getElementById('agenda');
  agendaEl.addEventListener('click', e => {
    if (!e.target.closest('.week-ov')) return;
    const head = e.target.closest('[data-week-day]');
    if (head){ weekOpenDay(+head.dataset.weekDay, null, null); return; }
    // a starred talk marked on a saved session opens at that talk
    const mark = e.target.closest('.week-tk');
    if (mark){ weekHideTip(); weekOpenDay(+mark.dataset.day, mark.dataset.weekSid, mark, mark.dataset.tid); return; }
    let b = e.target.closest('.week-blk:not(.week-off)');
    const col = e.target.closest('.week-col');
    if (!b && col){
      // a tap between blocks (or on a faint one) opens the nearest session in time
      const r = col.getBoundingClientRect(), ov = col.closest('.week-ov');
      const f = ov.classList.contains('week-h') ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
      const m = +ov.dataset.t0 + f * (+ov.dataset.t1 - +ov.dataset.t0);
      const dist = x => m < +x.dataset.start ? +x.dataset.start - m : m > +x.dataset.end ? m - +x.dataset.end : 0;
      b = weekBlocks(col.closest('.week-ov'), col.dataset.day).sort((x, y) => dist(x) - dist(y))[0];
      if (!b || dist(b) > 45){ weekOpenDay(+col.dataset.day, null, null); return; }
    }
    if (!b) return;
    weekHideTip();
    weekOpenDay(+b.dataset.day, b.dataset.weekSid, b, b.dataset.weekTid || '');
  });
  agendaEl.addEventListener('pointerover', e => {
    const m = e.target.closest && e.target.closest('.week-tk'), b = m ? weekMarkBlock(m) : e.target.closest && e.target.closest('.week-blk:not(.week-off)');
    if (b && e.pointerType === 'mouse') weekShowTip(b, m); else if (!b) weekHideTip();
  });
  agendaEl.addEventListener('pointerleave', weekHideTip);
  agendaEl.addEventListener('focusin', e => {
    if (e.target.matches('.week-blk')) weekShowTip(e.target);
    else if (e.target.matches('.week-tk')) weekShowTip(weekMarkBlock(e.target), e.target);
  });
  agendaEl.addEventListener('focusout', weekHideTip);
  window.addEventListener('scroll', weekHideTip, { passive:true });
  agendaEl.addEventListener('keydown', e => {
    const b = e.target.closest('.week-blk, .week-tk');
    if (!b) return;
    const ov = b.closest('.week-ov'), di = +b.dataset.day, h = ov.classList.contains('week-h');
    const col = weekStops(ov, di), i = col.indexOf(b);
    // along a day: down in the vertical overview, right in the horizontal one
    const [later, earlier, nextDay, prevDay] = h ? ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'] : ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'];
    let next = null;
    if (e.key === later) next = col[i + 1];
    else if (e.key === earlier) next = col[i - 1];
    else if (e.key === 'Home') next = col[0];
    else if (e.key === 'End') next = col[col.length - 1];
    else if (e.key === prevDay || e.key === nextDay){
      for (let d = di + (e.key === prevDay ? -1 : 1); d >= 0 && d < DATA.days.length && !next; d += e.key === prevDay ? -1 : 1){
        next = weekStops(ov, d).sort((x, y) => Math.abs(x.dataset.start - b.dataset.start) - Math.abs(y.dataset.start - b.dataset.start))[0];
      }
    } else return;
    e.preventDefault();
    // (the keys are known now, even at an edge where focus stays: the hint is not read again)
    b.removeAttribute('aria-describedby'); ov._keyed = true;
    if (!next) return;
    b.tabIndex = -1; next.tabIndex = 0;
    next.focus();
  });
  let weekResize = 0;
  window.addEventListener('resize', () => { clearTimeout(weekResize); weekResize = setTimeout(() => weekFit(), 120); });
}

function agendaEmptyHtml(){
  return `<div class="ag-empty">
      <div class="ag-empty-icon">&#9733;</div>
      <h3>Your agenda is empty</h3>
      <p>Let <b>Build my agenda</b> walk you through the week one time slot at a time, or use the star beside any talk or session in the program, or bring your agenda over from another device.</p>
      <div class="ag-empty-actions">
        <button class="toggle primary" data-build>Build my agenda</button>
        <button class="toggle" data-goprogram="${state.day}">Browse the program</button>
        <button class="toggle" data-open-move>Import from another device</button>
      </div>
    </div>`;
}
// The clash indicator in the bar and the panel it opens, for what is shown: the day (or
// the whole week) and, while My agenda's search or streams are on, the clashes with an
// item they leave shown. The week's total follows when it differs ("Tue: 1 clash (2
// items) · week 5"). In the list and the calendar alike.
function renderClashes(items){
  const slot = document.getElementById('clashSlot'), box = document.getElementById('clashBox');
  agendaFilter(items);   // marks the items the filters hide (it.off)
  const day = state.day === 'all' ? null : state.day;
  // one kind's groups, scoped as the bar counts them: the day's (or the week's), those with
  // an item the filters leave shown, and what the panel lists
  const scope = gs => {
    const dayG = day === null ? gs : gs.filter(g => g[0].di === day), sc = dayG.filter(g => g.some(x => !x.off));
    return { all: gs, dayG, scoped: sc, shown: sc.length ? sc : dayG.length ? dayG : gs };
  };
  const T = scope(clashGroups(items)), S = scope(state.hideClashes ? [] : clashGroups(items, 'soft'));
  const groups = T.all, dayGroups = T.dayG, scoped = T.scoped, shown = T.shown;
  // numbered within what the panel lists, as the bar counts them ("Clash 1" of "Wed: 2 clashes")
  const numbers = new Map(shown.map((g, i) => [g, i + 1])), sNumbers = new Map(S.shown.map((g, i) => [g, i + 1]));
  const caret = '<svg class="ic caret" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4"/></svg>';
  const nItems = g => g.reduce((n, x) => n + x.length, 0);
  // the items left shown, while My agenda's search or streams are on
  const nShown = g => agendaFiltered() ? g.reduce((n, x) => n + x.filter(y => !y.off).length, 0) : undefined;
  // possible clashes the settings keep out of sight: the indicator stays, quiet, to reach them
  const softHidden = state.hideClashes ? items.some(it => it.soft.length) : !state.softClashes && softWouldFlag(items);
  if (!groups.length && !S.all.length && !softHidden){
    slot.innerHTML = items.length ? '<span class="ag-ok">&#10003; No clashes</span>' : '';
    box.hidden = true; box.innerHTML = '';
    return;
  }
  const where = day === null ? 'Week' : DATA.days[day].label.split(' ')[0];
  const n = scoped.length, all = groups.length, cxWk = t => `<span class="cx-wk">; ${t}</span>`;
  const allWords = clashWords(all, nItems(groups));
  const ns = S.scoped.length, sAll = S.all.length, sAllWords = softWords(sAll, nItems(S.all));
  const PO = '<i class="cx-po" aria-hidden="true"></i>';
  let label;
  if (all) label = state.hideClashes ? `${allWords} hidden`
    : !n && ns ? `${PO}${where}: ` + softWords(ns, nItems(S.scoped), nShown(S.scoped)) + cxWk((day === null ? 'in all: ' : 'week: ') + allWords)
    : !n ? (day === null ? 'No clashes shown' + cxWk(allWords + ' in all') : `No clashes on ${where}` + cxWk('week: ' + allWords))
    : `<i class="cx-fr" aria-hidden="true"></i>${where}: ` + clashWords(n, nItems(scoped), nShown(scoped))
      + (ns ? `<span class="cx-sp">, ${PO}${ns} possible</span>` : '') + (n < all ? cxWk((day === null ? 'in all: ' : 'week: ') + allWords) : '');
  else if (sAll) label = !ns ? (day === null ? 'No clashes shown' + cxWk(sAllWords + ' in all') : `No clashes on ${where}` + cxWk('week: ' + sAllWords))
    : `${PO}${where}: ` + softWords(ns, nItems(S.scoped), nShown(S.scoped)) + (ns < sAll ? cxWk((day === null ? 'in all: ' : 'week: ') + sAllWords) : '');
  else {
    // (only possible clashes, and the settings hide them)
    const t = clashTally(items, softOf);
    label = state.hideClashes ? `${softWords(t.groups, t.items)} hidden` : '&#10003; No clashes';
  }
  const quiet = state.hideClashes || (!scoped.length && !ns);
  slot.innerHTML = `<button type="button" class="ag-clash-ind${quiet ? ' quiet' : !n ? ' soft' : ''}" id="clashToggle" aria-expanded="${clashPanelOpen}" aria-controls="clashBox"><span>${label}</span>${caret}</button>`;
  box.hidden = !clashPanelOpen;
  const tools = `<span class="clash-tools"><button type="button" class="toggle" id="hideClashes" aria-pressed="${state.hideClashes}">Hide clash warnings</button>`
    + `<button type="button" class="toggle" id="softClashes" aria-pressed="${state.softClashes && !state.hideClashes}"${state.hideClashes ? ' disabled title="Clash warnings are hidden"' : ''}>Flag talks whose sessions overlap</button></span>`;
  const K = all ? T : S;
  const onWhat = K.shown === K.all && day !== null && !K.dayG.length ? ' on other days' : day === null ? ' this week' : ' on ' + esc(DATA.days[day].label);
  const count = [all ? clashWords(shown.length, nItems(shown), nShown(shown)) : '', sAll ? softWords(S.shown.length, nItems(S.shown), nShown(S.shown)) : ''].filter(Boolean).join(', ');
  const softNote = '<p class="clash-box-note cp-softnote"><b>Possible clashes</b>: talks at different times in sessions that overlap. Being at both means leaving one session part-way for another room.</p>';
  box.innerHTML = `<div class="clash-box-head"><h3 id="clashBoxTitle">Clashes${state.hideClashes || !(all || sAll) ? '' : onWhat} <span class="cp-count">${state.hideClashes ? '' : count}</span></h3>${tools}</div>` +
    (state.hideClashes ? '<p class="clash-box-note">Clash warnings are hidden in the list, the calendar and the exports.</p>'
      : (all ? '<p class="clash-box-note">Items that overlap in time. <b>Keep this</b> removes the items that overlap it; you can undo.</p>' + clashPanelHtml(shown, numbers) : '')
      + (sAll ? softNote + clashPanelHtml(S.shown, sNumbers, true) : '')
      + (!all && !sAll ? '<p class="clash-box-note">No saved items overlap in time. Talks in sessions that overlap are not flagged while <b>Flag talks whose sessions overlap</b> is off.</p>' : ''));
  box.setAttribute('aria-labelledby', 'clashBoxTitle');
  box.setAttribute('role', 'region');
}
// The bar's summary of what the list or calendar shows: the day (or the week) and, while
// My agenda's search or streams are on, only what they leave ("Tue 8 Dec, matching: 1
// session · about 1.5 h"). Counted as the badge counts: a saved session with the talks
// saved in it is one item, a talk on its own is one.
function agendaStatsHtml(shown, whole, filtered){
  const where = `<span class="ag-where">${state.day === 'all' ? 'Week' : esc(DATA.days[state.day].label)}${filtered ? ', matching' : ''}:</span> `;
  if (!shown.length) return `<span class="ag-cnt">${where}${filtered ? 'nothing' : 'nothing saved'}</span>` +
    (state.day === 'all' ? '' : `<span class="ag-hrs">, ${countWord(whole.length, 'item', true)} this week</span>`);
  // the counts may end in an ellipsis on a tight bar; the planned hours never do
  const why = innerNote(shown);
  return `<span class="ag-cnt"${why ? ` title="${countWord(shown.length, 'item')}: ${why}"` : ''}>${where}${agendaCountText(shown, true)}</span><span class="ag-hrs">, <span class="ag-about">about </span><b>${plannedHours(shown).toFixed(1)} h</b><span class="ag-tz">. All times AEDT</span></span>`;
}
// Up next and Now: today's items, on today's tab or All week (not on another day's).
// While the header's Now and next shows My agenda, this would say the same a little
// lower on the same screen: it stands aside.
function agendaUpNext(items){
  return agendaFiltered() || heroFromAgenda() || (state.day !== 'all' && state.day !== todayIdx()) ? '' : upNextHtml(items);
}
function renderBuilder(){
  const whole = agendaItems();
  markClashes(whole);
  const stats = document.getElementById('builderStats');
  const body = document.getElementById('builderList');
  for (const id of ['printAgenda', 'copyAgenda', 'icsAgenda', 'shareAgenda', 'clearAgenda']) {
    document.getElementById(id).disabled = whole.length === 0;
  }
  document.getElementById('exportStatus').textContent = '';
  document.getElementById('copyNote').hidden = true;
  document.getElementById('icsNote').hidden = true;
  // nothing saved: no Build in the bar (the empty note has it) and no search or streams
  document.body.classList.toggle('agenda-none', !whole.length);
  renderClashes(whole);
  // the list shows what My agenda's search and streams leave; the exports keep to the
  // whole agenda
  const items = agendaFilter(whole), filtered = agendaFiltered();
  paintExportNote(items, whole);

  const personalList = state.layout === 'list' && state.scope === 'agenda';
  if (personalList) renderTabs(DATA.days.map((d,di) => items.filter(it => it.di === di).length), filtered ? DATA.days.map((d,di) => whole.filter(it => it.di === di).length) : null);
  if (!whole.length){
    stats.textContent = 'Nothing saved yet';
    body.innerHTML = agendaEmptyHtml();
    if (personalList){ document.querySelector('.result-row').hidden = true; document.getElementById('resultLine').textContent = 'Nothing saved yet'; }
    return;
  }
  const onDay = state.day === 'all' ? items : items.filter(x => x.di === state.day);
  stats.innerHTML = agendaStatsHtml(onDay, whole, filtered);
  if (personalList){
    const total = state.day === 'all' ? whole.length : whole.filter(x => x.di === state.day).length;
    document.querySelector('.result-row').hidden = !filtered;
    // always for this view, shown or not: never a line left over from another view
    document.getElementById('resultLine').innerHTML = filtered ? agendaFilterLine(onDay.length, total, !total || onDay.length < 10 ? items.length - onDay.length : 0)
      : `${state.day === 'all' ? 'All week' : '<b>' + esc(DATA.days[state.day].label) + '</b>'}: ${countWord(onDay.length, 'agenda item', true)}`;
  }
  // the calendar hides the list: it is built when the list is shown (showView rerenders)
  if (state.layout === 'calendar'){ body.innerHTML = ''; return; }
  // nothing shown on the day: what the search or streams hide, or that nothing is saved
  // there, with the days that do have something
  if (!onDay.length){
    body.innerHTML = filtered ? agendaNoMatchHtml(items) : agendaEmptyDayHtml(DATA.days[state.day], items);
    return;
  }
  let html = '';
  DATA.days.forEach((d, di) => {
    if (personalList && state.day !== 'all' && state.day !== di) return;
    const dayItems = items.filter(x => x.di === di);
    if (!dayItems.length) return;
    const of = filtered ? `${dayItems.length} of ${countWord(whole.filter(x => x.di === di).length, 'item')}` : countWord(dayItems.length, 'item');
    html += `<div class="ag-day"><div class="day-head"><div><h3 class="dh-label">${esc(d.label)} 2026</h3><span class="dh-sub">${of}, ${plannedHours(dayItems).toFixed(1)} h</span></div><button class="dh-focus" data-goprogram="${di}">Open in program${CHEV}</button></div><ul class="ag-list">${dayItems.map(agRow).join('')}</ul></div>`;
  });
  body.innerHTML = agendaUpNext(items) + html;
  if (typeof mxBlockIdxBump === 'function'){ mxBlockIdxBump(); mxBlockIdxSoon(); }
}

// View changes animate: withTransition(kind, fn, from, opts) runs fn (which changes
// state and renders) inside document.startViewTransition, so the main area cross-fades
// with a slight slide ('fwd', 'back'), rise ('fade') or zoom ('zoom'). 'mx' keeps the
// main area still and only moves the items (expanding a session, Sessions/Talks, My
// agenda removals); 'dlg' grows the details dialog out of a block or back into it.
// On top of that, every session or talk on screen in both states moves and resizes from
// its old place to its new one (mx*, below); fn may return the element the `from`
// element turns into. Browsers without view transitions get a short fade. Display
// options' View changes (vxTier, 38-tx.js) can make every change a fade without snapshots,
// or instant; while none is chosen, a device too slow for the snapshots (the browser's time
// taking them, not our redraw: vxPause) steps down to them by itself. Nothing animates when motion is reduced (system setting, unless Display
// options say Full, or Reduce there). A click, key press or input while a change is pending applies it first
// and skips the animation, so the state is never stale. The button pressed for a change
// (opts.press) shows its new state in the next frame, before any of that work.
let viewTx = null;
const dxRunning = new Set();   // abstracts unfolding or folding (see dxFold)
const DX_AUTO = CSS.supports('interpolate-size', 'allow-keywords');
// Animation speed (Display options): every duration here and in the CSS (--mo) is the
// Fast one times this.
const motionK = () => ({ fast: 1, xslow: 4 })[document.documentElement.dataset.speed] || 2;
// ?txprof=1 in the address: each view switch timed, phase by phase, for measuring (no
// console output, unlike ?txdebug=1, whose logging would itself cost the times it reads).
// One record per switch in window.__txprof, pushed as it starts and filled in as it goes;
// each time is performance.now()'s, and each is also a performance mark ('tx<n> <phase>',
// with the parts as measures), which a DevTools trace shows. The phases, as each is
// reached (some only for some switches):
//   pd, click (the input events' own timeStamp) and pdRun, clickRun (when the page got to
//   them); key/keyRun for a key; wt (withTransition); press (txPending: the pressed button
//   shown) and pressRaf (that frame); go (the change starts: txStart); guard (txGuards'
//   answer: kind (morph kinds, 'none', 'reduced', 'dialog'), level, why); old0, old1 (the
//   old view measured and named: mxBegin, and a day's band); svt (startViewTransition
//   called); cb (its update callback starts: the old snapshot is taken); render0, render1
//   (the new view drawn: rerender, renderCalendar, outermost); layout1 (laid out: a pass
//   forced here, only while profiling, so drawing and layout read apart); fn1 (the change's
//   own function done, with its own measuring: layLand, orientKeep ...); reflow (its
//   layout after that); new0, new1 (mx.after's look at the new view), plan1 (its moves
//   worked out), after1 (the update callback done); ready (the transition's parts built:
//   the new snapshot taken); raf1 (the next frame); anim0 (the start time of the first of
//   the switch's animations, which a view transition's begin some frames after ready) and
//   moving (the frame after it: the first that shows anything moved); finished; end. slide0: a Vertical day's slide made (vtSlideTo, no view transition).
//   pill, pillRaf: the segmented control's selection starts its slide, and the frame after;
//   hold: it waits for the new view (segWait).
//   d: each part's ms (settle, anchor, old, render, layout, new, plan, animate), summed
//   where it runs more than once. Counts: nodes0, nodes1 (elements in #main before, after),
//   oldNamed, seen (mxBegin), pairs, folds, fades, adds, anims (mx.after), named (at ready).
//   The toolbar's fold is a record of its own (sw 'fold': input, wt, built, raf1).
// Off, each place that records is a check of TXP, a const (set with `state`).
let txpCur = null, txpN = 0, txpDepth = 0, txpNodes = -1;
const txpIn = { pd: -1e9, click: -1e9, key: -1e9 };
if (TXP){
  window.__txprof = [];
  document.addEventListener('pointerdown', e => { txpIn.pd = e.timeStamp; txpIn.pdRun = performance.now(); }, true);
  document.addEventListener('click', e => { txpIn.click = e.timeStamp; txpIn.clickRun = performance.now(); }, true);
  document.addEventListener('keydown', e => { txpIn.key = e.timeStamp; txpIn.keyRun = performance.now(); }, true);
}
const txpCount = () => document.getElementById('main').getElementsByTagName('*').length;
// A new record (cur: the one the code that runs now records into, txpCur)
function txpBegin(sw, extra, cur = true){
  const t = performance.now(), R = { n: ++txpN, sw, at: t, view: [state.scope, state.layout, state.day, state.orient, state.programTalks ? 'talks' : 'sessions'].join('|'), d: {} };
  if (t - txpIn.click < 1000){
    R.click = txpIn.click; R.clickRun = txpIn.clickRun;
    if (txpIn.pd <= txpIn.click && txpIn.click - txpIn.pd < 1500){ R.pd = txpIn.pd; R.pdRun = txpIn.pdRun; }
  } else if (t - txpIn.key < 1000){ R.key = txpIn.key; R.keyRun = txpIn.keyRun; }
  if (cur && txpNodes < 0) txpNodes = txpCount();
  if (cur) R.nodes0 = txpNodes;
  Object.assign(R, extra);
  for (const k of ['pd', 'click', 'key']) if (R[k] !== undefined) performance.mark(`tx${R.n} ${k}`, { startTime: R[k] });
  window.__txprof.push(R);
  if (cur) txpCur = R;
  return R;
}
// (a record still under way: one that has ended takes no more)
const txpLive = R => !!R && R.end === undefined;
// a phase reached: its first time (or, `last`, its latest)
function txpAt(phase, R = txpCur, last = false){
  if (!txpLive(R)) return 0;
  const t = performance.now();
  if (last || R[phase] === undefined){ R[phase] = t; performance.mark(`tx${R.n} ${phase}`); }
  return t;
}
// a part's time, from t0 to now
function txpAdd(part, t0, R = txpCur){
  if (!txpLive(R)) return;
  const t = performance.now();
  R.d[part] = (R.d[part] || 0) + t - t0;
  performance.measure(`tx${R.n} ${part}`, { start: t0, end: t });
}
// the next frame: when its callbacks run (and, phase + 'Ts', the frame's own time, as
// requestAnimationFrame gives it, which can be well before). raf1 then watches, frame by
// frame, for the animations this switch began to start (a view transition's wait some
// frames, pending, after ready): anim0, the earliest one's start time, and moving, the
// first frame after it, the first that shows them moved (running: how many); with `end`,
// it ends the record once they have (a switch with no view transition)
function txpFrame(R, phase, end){
  if (!txpLive(R)) return;
  requestAnimationFrame(ts => {
    if (!txpLive(R)) return;
    txpAt(phase, R);
    R[phase + 'Ts'] = ts;
    if (phase === 'raf1') txpMotion(R, end, 0);
    else if (end) txpEnd(R);
  });
}
function txpMotion(R, end, k){
  const from = R.cb ?? R.go ?? R.wt ?? R.at;
  let a0 = Infinity, n = 0, wait = false;
  // (a view transition's own parts' animations; else any on the document's timeline (not a
  // scroll's, which never starts) but the toolbar's (a switch's own slide: pill), but for a
  // fold's own)
  const bar = document.querySelector('.sticky-wrap');
  for (const a of document.getAnimations()){
    const tg = a.effect && a.effect.target;
    if (a.timeline !== document.timeline || (R.vt ? !String(a.effect && a.effect.pseudoElement).startsWith('::view-transition') : R.sw !== 'fold' && tg && bar.contains(tg))) continue;
    const s = a.startTime;
    if (a.pending) wait = true;
    else if (typeof s === 'number' && s >= from - 1){ a0 = Math.min(a0, s); n++; }
  }
  const t = performance.now();
  if (!wait && n && t > a0 + 1){
    R.anim0 = a0; R.running = n; txpAt('moving', R);
    performance.mark(`tx${R.n} anim0`, { startTime: a0 });
    if (end) txpEnd(R);
    return;
  }
  if (k > 60 || !txpLive(R)){ if (end) txpEnd(R); return; }
  requestAnimationFrame(() => { if (txpLive(R)) txpMotion(R, end, k + 1); });
}
function txpEnd(R){
  if (!txpLive(R)) return;
  R.end = performance.now();
  if (R.nodes0 !== undefined) txpNodes = R.nodes1 = txpCount();
  const s = R.pd ?? R.click ?? R.key ?? R.wt ?? R.at;
  for (const [name, e] of [['press→ready', R.ready], ['press→motion', R.raf1], ['press→pill', R.pill]])
    if (e !== undefined && e >= s) performance.measure(`tx${R.n} ${name}`, { start: s, end: e });
}
// The new view's drawing (rerender, renderCalendar: wrapped where each is defined), the
// outermost only, then its layout, forced
function txpRender(f, self, args){
  const R = txpCur, top = !txpDepth++ && txpLive(R), t0 = performance.now();
  if (top) txpAt('render0', R);
  try { return f.apply(self, args); }
  finally {
    txpDepth--;
    if (top){
      txpAt('render1', R, true);
      txpAdd('render', t0, R);
      const t1 = performance.now();
      void document.body.offsetHeight;
      txpAt('layout1', R, true);
      txpAdd('layout', t1, R);
    }
  }
}
// A press on the page's root while a transition runs: the option of a switch under it as the
// screen showed it at the press. Until the transition's first moving frame (tx.shown, its
// time), the screen stands still on the old picture, and the switches are where they were
// when it began (tx.seen, read then); the page under it may already be the new view, laid out
// elsewhere (a view that opens at its top, the toolbar no longer stuck), so its own hit test
// would find something else. (The browser holds a press made meanwhile until that frame, so
// it is told by its own time, not by when it comes.) null: none there; undefined: not known
// (the new view showed: the page's own places hold).
function txSeenAt(tx, e){
  if (!tx || !tx.seen || typeof e.clientX !== 'number' || (tx.shown && e.timeStamp >= tx.shown)) return undefined;
  const x = e.clientX, y = e.clientY;
  for (const [b, r] of tx.seen) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return b;
  return null;
}
// (the toolbar's switches and day tabs, each cut to its strip's box: a day tab scrolled out
// of the strip shows nowhere)
function txSeenRects(){
  const seen = [];
  for (const b of stickyWrap.querySelectorAll('.agenda-views > button, .daytabs > .daytab')){
    if (b.hidden) continue;
    const a = b.getBoundingClientRect(), c = b.parentElement.getBoundingClientRect();
    const r = { left: Math.max(a.left, c.left), right: Math.min(a.right, c.right), top: Math.max(a.top, c.top), bottom: Math.min(a.bottom, c.bottom) };
    if (r.right > r.left && r.bottom > r.top) seen.push([b, r]);
  }
  return seen;
}
function txHitPress(tx, e){
  if (!tx || !tx.press || !e) return false;
  if (e.target instanceof Element && tx.press.contains(e.target)) return true;
  if (e.target === document.documentElement && typeof e.clientX === 'number'){
    const b = txSeenAt(tx, e);
    if (b !== undefined) return !!b && tx.press.contains(b);
    const r = tx.press.getBoundingClientRect();
    return r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  return false;
}
function settleTransition(e){
  const tx = viewTx;
  if (!tx) return;
  // (a second click or pointerdown on the same button that started this transition — a
  // double-click — is ignored whether the change is still pending or already running)
  if (txHitPress(tx, e) && (e.type === 'click' || e.type === 'pointerdown')){
    if (e.type === 'click') e.stopImmediatePropagation();
    return;
  }
  // (another press in the same row of buttons, while a change still waits for its frame:
  // that change gives way to the new one, rather than being drawn first)
  if (tx.group && e && e.target instanceof Element && tx.group.contains(e.target) && e.target.closest('[aria-pressed]')
    && (e.type === 'click' || e.type === 'pointerdown' || (e.type === 'keydown' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)))){
    if (e.type !== 'pointerdown') tx.drop(e);
    return;
  }
  viewTx = null;
  try { tx.run(); }
  finally { try { tx.vt?.skipTransition(); } catch (e) {} }
}
// While a transition shows, a pointer lands on the page root (the ::view-transition
// overlay). Such a press settles the change, and its click goes on to whatever is under
// the pointer now, focused as a real press would focus it; or, pressed while the screen
// still showed the old picture, to the switch it showed there (txSeenAt), wherever the
// settled page has it now: the browser hit-tests a tap's click itself, on the new view's
// layout, and would give it to whatever lies there instead. Only a press that began on
// the root is forwarded, and only by the click that ends it.
let redirectArmed = -1e9, redirectTo = null;
document.addEventListener('pointerdown', e => {
  const arm = viewTx && e.isTrusted && !txHitPress(viewTx, e)
    && (e.target === document.documentElement || (viewTx.group && e.target instanceof Element && viewTx.group.contains(e.target)));
  redirectArmed = arm ? performance.now() : -1e9;
  redirectTo = arm && e.target === document.documentElement ? txSeenAt(viewTx, e) || null : null;
}, true);
// (and the focus stays where it is until that click, rather than going to the page for the
// frames between: the press on the root would otherwise blur it)
document.addEventListener('mousedown', e => {
  if (e.isTrusted && e.target === document.documentElement && performance.now() - redirectArmed <= 1000) e.preventDefault();
}, true);
for (const type of ['pointerdown', 'click', 'keydown', 'input']) document.addEventListener(type, settleTransition, true);
document.addEventListener('click', e => {
  const armed = redirectArmed, to = redirectTo && redirectTo.isConnected && !redirectTo.hidden && !redirectTo.disabled ? redirectTo : null;
  redirectArmed = -1e9;
  redirectTo = null;
  if (!e.isTrusted || performance.now() - armed > 1000) return;
  if (e.target !== document.documentElement && !(to && e.target instanceof Node && !to.contains(e.target))) return;
  const el = to || document.elementFromPoint(e.clientX, e.clientY);
  const f = el && el.closest('input, textarea, select, button, a[href], summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]');
  // (a press on nothing that takes the focus leaves it with the page, as a real press would)
  if (f && !f.disabled) f.focus({ preventScroll: true });
  else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (!el || el === document.documentElement || el === document.body) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  // a text field only takes the focus; anything else gets its click
  if (f && f.matches('textarea, select, [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=color]):not([type=range])')) return;
  // (the control itself, not the icon under the pointer: an SVG inside a button has no click())
  const t = f || el;
  if (typeof t.click === 'function') t.click();
  else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY }));
}, true);
document.addEventListener('keydown', () => { redirectArmed = -1e9; redirectTo = null; }, true);
// (and a double-click: its second click, landing on the root while the change the first one
// started still shows, went on to the element under the pointer; so does the double-click,
// as a stream chip's "only")
document.addEventListener('dblclick', e => {
  if (!e.isTrusted || e.target !== document.documentElement) return;
  if (viewTx && txHitPress(viewTx, e)){ e.stopImmediatePropagation(); return; }
  settleTransition();
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || el === document.documentElement || el === document.body) return;
  e.stopImmediatePropagation();
  el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, composed: true, detail: 2, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY }));
}, true);

// ---------- shared-element morphs ----------
// Items are matched by data-sid / data-tid ("s-<id>", "t-<id>"). A talk with no
// partner grows out of its session (data-in-sid, or the session block around it) or
// folds back into it. Sticky heads and label columns get names of their own and sit
// above the moving items, as they do on the page. Names are set only while a
// transition runs, only on elements near the viewport, never twice in one state, at
// most MX_CAP of them, and are cleared afterwards.
// Budget, so morphs never make the page feel stuck: fewer names on phones (and fewer
// still for a change at one place, opts.near); no morph on pages with too many items to
// measure cheaply; none at all (a plain change, or the usual fade) when changes come in
// quick succession, recent redraws were slow or the view is slow to draw (txHeavy); and
// a plain cross-fade while recent transitions were slow to start or janky (txWatch).
const mxCap = () => PHONE_MQ.matches ? 28 : 56, mxNearCap = () => PHONE_MQ.matches ? 20 : 30, mxScanMax = () => PHONE_MQ.matches ? 450 : 1400;
// Horizontal <-> Vertical names every item on screen (opts.sight), up to these: more than a
// phone or a desktop screen holds even in Talks (at most about 30 and 80 seen)
const mxOrientCap = () => PHONE_MQ.matches ? 60 : 150;
// Orientation only: bound independent snapshots, not layout-switch animations.
const mxOrientBudget = () => PHONE_MQ.matches ? 14 : 32;
const MX_NOOP = { after(){}, animate(){}, done(){} };
let txLast = -1e9, txSlow = 0;
// Motion tokens (as in the CSS: --dur-s, --dur-l, --ease, --ease-em): a short and a long
// duration (Fast's; times the speed setting), a standard ease-out and an emphasised one
// for things that move.
const MO_S = 120, MO_L = 200, EASE = 'cubic-bezier(.2,0,0,1)', EASE_EM = 'cubic-bezier(.3,.15,0,1)';
const MX_MS = MO_L, MX_EASE = EASE_EM;
// Dialogs in a browser that cannot animate a closing dialog by CSS (no allow-discrete on
// display and overlay: Firefox, Safari): close() runs Web Animations on the dialog and its
// backdrop (the short duration), then closes. Chromium keeps its CSS transitions; DLG_JS
// is off there (window.__forceDlgJs, set before the page loads, turns it on for testing).
// dlgNow closes at once. Inside a view transition (inVT) the dialog closes at once too.
const DLG_JS = !!window.HTMLDialogElement && (window.__forceDlgJs === true
  || !(CSS.supports('transition-behavior', 'allow-discrete') && CSS.supports('overlay', 'auto')));
let inVT = false;
const dlgNativeClose = HTMLDialogElement.prototype.close, dlgNativeShow = HTMLDialogElement.prototype.showModal;
function dlgAbortClose(d){
  const a = d.__closing;
  if (!a) return false;
  d.__closing = null;
  a.forEach(x => x.cancel());
  return true;
}
const dlgNow = d => { dlgAbortClose(d); dlgNativeClose.call(d); };
if (DLG_JS){
  document.documentElement.classList.add('dlg-js');
  HTMLDialogElement.prototype.close = function(rv){
    const d = this;
    if (d.__closing) return;
    if (!d.open || inVT || motionReduced() || !d.animate) return dlgNativeClose.call(d, rv);
    const opt = { duration: MO_S * motionK(), easing: 'ease-in', fill: 'forwards' };
    const sheet = PHONE_MQ.matches && /^(eventDialog|displayDialog|moveDialog)$/.test(d.id);
    const a = [d.animate([{ opacity: 1, translate: '0 0' }, { opacity: sheet ? 1 : 0, translate: sheet ? '0 100%' : '0 8px' }], opt)];
    try { a.push(d.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, pseudoElement: '::backdrop' })); } catch (_) {}
    d.__closing = a;
    Promise.all(a.map(x => x.finished)).then(() => {
      if (d.__closing !== a) return;
      d.__closing = null;
      dlgNativeClose.call(d, rv);
      a.forEach(x => x.cancel());
    }, () => {});
  };
  // opening again while it closes: it stays open
  HTMLDialogElement.prototype.showModal = function(){
    if (dlgAbortClose(this)) return;
    return dlgNativeShow.call(this);
  };
}
const MX_ITEM = '.card[data-sid], .talk[data-tid], .ag-row, .ag-row li[data-tid], .hz-bar, .hz-talk, .vt-card, .vt-tk, .week-blk:not(.week-off), .week-tk:not([hidden])';
const MX_GRID = '.vt-line.f[data-m], .vt-t[data-m]:not(.tk)';
const MX_COVER = '.hz-top, .hz-label, .vt-hbar, .vt-grid > .vt-head, .vt-grid > .vt-corner, .vt-picker, .vt-lh, .week-rul, .week-v .week-axis, .week-h .week-dayh';
const MX_SCROLL = '.hz-vp, .vt-wrap.scroll, .week-sc';
// (the heads a calendar keeps stuck under the toolbar, over its items)
const MX_HEADS = '.hz-top, .vt-hbar, .vt-grid > .vt-head, .vt-grid > .vt-corner, .vt-picker, .vt-lh, .week-rul';
// A test of whether a box on screen is partly under one of those heads (in sight).
function mxUnderHeads(){
  const vh = innerHeight, hs = [];
  for (const h of document.getElementById('main').querySelectorAll(MX_HEADS)){
    const r = h.getBoundingClientRect();
    if (r.height && r.bottom > 0 && r.top < vh) hs.push(r);
  }
  return r => hs.some(h => h.bottom > r.top + 1 && h.top < r.bottom - 1 && h.right > r.left + 1 && h.left < r.right - 1);
}
let mxNamed = [], mxOwner = null, mxShown = [], mxUnshow = new Set();
// (what the last morph named and found, for ?txdebug=1; and mxPlan, how each item it
// named moves, by key)
let mxStat = {}, mxPlan = null;
// (this transition's own rules: each moving group's size, a clip that stays put, a look
// the page fades itself; set once, in the update callback, before the browser builds the
// transition's parts, so it styles them once)
let mxSheet = null;
function mxRules(css){
  if (!mxSheet){
    if (!css) return;
    try { mxSheet = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, mxSheet]; }
    catch (e){ mxSheet = false; }
  }
  if (mxSheet) mxSheet.replaceSync(css);
}
function mxClear(){
  for (const el of mxNamed){ el.style.viewTransitionName = ''; el.style.viewTransitionClass = ''; }
  // (the blocks drawn for it are left to the browser again two frames on, not at once: one
  // far off screen, skipped (content-visibility) in the very frame its item's name comes
  // off, can crash Chrome's compositor at the next transition; one a later morph draws in
  // the meantime is its own)
  if (mxShown.length){
    const bs = mxShown;
    for (const b of bs) mxUnshow.add(b);
    requestAnimationFrame(() => requestAnimationFrame(() => { for (const b of bs) if (mxUnshow.delete(b)) b.style.contentVisibility = ''; }));
  }
  if (mxSheet && mxSheet.cssRules.length) mxSheet.replaceSync('');
  mxNamed = []; mxShown = [];
}
// keys are made safe for view-transition-name before they are compared, so two keys
// never end up as one name (which would abort the whole transition): in lower case, with
// any other character as its code between underscores (a Web Animation's pseudoElement
// finds a name in lower case only; one with a capital, such as a lane's, would run its
// animation on nothing). A key made safe stays as it is.
const mxSafe = key => key.replace(/[^a-z0-9_-]/g, c => '_' + c.charCodeAt(0).toString(16) + '_');
function mxName(el, key, cls){
  el.style.viewTransitionName = 'mx-' + mxSafe(key);
  el.style.viewTransitionClass = cls;
  mxNamed.push(el);
}
// (in the new state, a list's time block or My agenda row the browser has not drawn yet,
// as one just put on the page by the change: drawn now, once for each, or its item would
// have no picture to move to)
function mxShow(blocks){
  for (const b of blocks) if (mxUnshow.delete(b) || !b.style.contentVisibility){ b.style.contentVisibility = 'visible'; mxShown.push(b); }
}
const mxPart = (part, key) => '::view-transition-' + part + '(mx-' + mxSafe(key) + ')';
// What is on screen now: items, grid marks (aux) and sticky covers by key, each with its
// rect, its scroll box's rect (the part of it that shows) and its session's key. Near
// the screen only, but for the keys in `keep` (the old state's, which may have moved
// further): up to a screen and a half away. With `only` (a set of keys): those items
// alone, looked up by their ids, and no grid marks or covers; with `any` as well, each
// wherever it is, even scrolled out of its box or off the screen (and with `sel`, only
// those matching it); with `cov`, the covers too. With `lay` (List <-> Calendar), the time
// labels and day heads on the screen as well (layMarks). With `x` (a change of the streams
// shown): x.items, the items to look at (a list's session cards only, not their talks), and
// x.wide, how far from the screen (a screen and a half, for the items that move into it).
// Idle-time block index for list views (#agenda / #builderList): maps each .block / .ag-row
// to its MX_ITEM elements (keys already mxSafe) and records list LAY_MARKS in document order.
// Built in requestIdleCallback after listLazyDone / renderAgenda / renderBuilder; invalidated
// by listIdxGen whenever list DOM changes. Avoids scanning 21,000+ DOM nodes at switch time.
let listIdxGen = 0, mxBlockIdx = null, mxBlockIdxJob = 0;
function mxBlockIdxBump(){
  listIdxGen++;
  mxBlockIdx = null;
}
function mxBlockIdxSoon(){
  if (mxBlockIdxJob) return;
  const run = () => {
    mxBlockIdxJob = 0;
    if (state.layout !== 'list' || state.scope === 'participants') return;
    if (viewTx){ mxBlockIdxJob = setTimeout(run, 150); return; }
    mxBlockIdxBuild(listIdxGen);
  };
  const idle = window.requestIdleCallback || (f => setTimeout(f, 80));
  mxBlockIdxJob = idle(run, { timeout: 400 });
}
function mxBlockIdxBuild(gen){
  const root = state.scope === 'agenda' ? document.getElementById('builderList') : document.getElementById('agenda');
  if (!root || root.hidden || !root.isConnected) return;
  const blocks = [], dayOf = i => DATA.days[+i] && DATA.days[+i].date;
  const blockSel = state.scope === 'agenda' ? '.ag-row' : '.block';
  for (const b of root.querySelectorAll(blockSel)){
    const items = [];
    if (b.matches('.ag-row')){
      const k = b.dataset.tid ? mxSafe('t-' + b.dataset.tid) : b.dataset.sid ? mxSafe('s-' + b.dataset.sid) : null;
      if (k) items.push([b, k]);
      for (const li of b.querySelectorAll('li[data-tid]')) items.push([li, mxSafe('t-' + li.dataset.tid)]);
    } else {
      for (const el of b.querySelectorAll('.card[data-sid], .talk[data-tid]')){
        items.push([el, el.dataset.tid ? mxSafe('t-' + el.dataset.tid) : mxSafe('s-' + el.dataset.sid)]);
      }
    }
    blocks.push({ b, items });
  }
  const marks = [];
  for (const el of root.querySelectorAll('.block-time, .ag-row .ag-t0, .day-head')){
    if (!el.textContent.trim()) continue;
    if (el.matches('.block-time')){
      const b = el.closest('.block');
      if (b && b.dataset.start){ const m = toMin(b.dataset.start); marks.push({ b, el, u: 'm-' + m, d: 'm-' + b.dataset.date + '-' + m }); }
    } else if (el.matches('.ag-t0')){
      const row = el.closest('.ag-row');
      if (row && row.dataset.start){ const m = toMin(row.dataset.start); marks.push({ b: row, el, u: 'm-' + m, d: 'm-' + row.dataset.date + '-' + m }); }
    } else if (el.matches('.day-head')){
      const btn = el.querySelector('[data-goprogram], [data-focusday]'), dt = btn && dayOf(btn.dataset.goprogram ?? btn.dataset.focusday);
      if (dt) marks.push({ b: null, el, u: 'd-' + dt, d: 'd-' + dt });
    }
  }
  if (gen === listIdxGen) mxBlockIdx = { gen, root, blocks, marks };
}
function mxScan(aux, keep, only, any, sel, cov, lay, x, _noIdx){
  const vw = innerWidth, vh = innerHeight, mn = x && x.wide || Math.max(240, vh * .5), mf = Math.max(mn, vh * 1.5);
  const main = document.getElementById('main'), items = new Map();
  // (a day sliding away in Vertical is not on the page any more)
  const ghost = main.querySelector('.vt-ghost'), boxes = new Map();
  // (Horizontal: an item's box starts right of the lanes' names, which stay over the
  // canvas as it scrolls, so nothing moving shows over them; the names themselves are
  // covers, in the whole box)
  const box = (el, kind) => {
    const sc = el.closest(MX_SCROLL);
    if (!sc) return null;
    const k = kind === 'item' ? sc : sc.parentNode;
    let r = boxes.get(k);
    if (!r){
      // (and the All week rows' day heads, stuck at the left of its scroller in Horizontal)
      const b = sc.getBoundingClientRect(), hz = sc.classList.contains('hz-vp');
      const lab = kind !== 'item' ? null : hz ? sc.querySelector('.hz-label') : sc.matches('.week-h .week-sc') ? sc.querySelector('.week-dayh') : null;
      const lw = !lab ? 0 : hz ? lab.offsetWidth : Math.max(0, lab.getBoundingClientRect().right - b.left);
      boxes.set(k, r = lw ? { left: b.left + lw, right: b.right, top: b.top, bottom: b.bottom, width: b.width - lw, height: b.height } : b);
    }
    return r;
  };
  // (a list's time blocks far from the screen are not laid out by the browser, and
  // measuring an item in one would make it lay that block out: such items are skipped)
  const blocks = new Map();
  const off = (el, m) => {
    const b = el.closest('.block, .ag-row');
    if (!b) return false;
    let r = blocks.get(b);
    if (!r) blocks.set(b, r = b.getBoundingClientRect());
    return r.bottom < -m || r.top > vh + m;
  };
  const add = (el, key, kind) => {
    if (ghost && ghost.contains(el)) return;
    key = mxSafe(key);
    const m = keep && keep.has(key) ? mf : mn;
    if (kind === 'item' && !any && off(el, m)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (!any && (r.bottom < -m || r.top > vh + m || r.right < -m / 2 || r.left > vw + m / 2)) return;
    const c = box(el, kind);
    // (scrolled out of its box; but with `cov` (opts.either), one of `keep` slides in or out
    // across its box's edge, clipped by it)
    if (c && !any && !(cov && keep && keep.has(key)) && (r.right <= c.left + 2 || r.left >= c.right - 2)) return;
    const was = items.get(key);
    if (was && was.r.width * was.r.height >= r.width * r.height) return;
    const ps = kind === 'item' && !el.dataset.inSid && el.parentElement.closest('[data-sid]');
    const p = mxSafe(kind !== 'item' ? '' : el.dataset.inSid ? 's-' + el.dataset.inSid : ps ? 's-' + ps.dataset.sid : '');
    const d = Math.max(0, -r.bottom, r.top - vh);   // distance from the viewport
    items.set(key, { key, el, r, c, p, kind, d });
  };
  // Fast path for list views using the idle block index (avoids 21k-node querySelectorAll)
  if (!_noIdx && !only && !aux && !(x && x.items) && !(x && x.marks) && mxBlockIdx && mxBlockIdx.gen === listIdxGen
    && mxBlockIdx.root && !mxBlockIdx.root.hidden && mxBlockIdx.root.isConnected
    && (!mxBlockIdx.blocks.length || mxBlockIdx.blocks[0].b.isConnected)){
    const maxM = keep && keep.size ? mf : mn;
    for (const entry of mxBlockIdx.blocks){
      const b = entry.b;
      if (b.classList.contains('hidden')) continue;
      const r = b.getBoundingClientRect();
      blocks.set(b, r);
      if (!any && (r.bottom < -maxM || r.top > vh + maxM)) continue;
      for (const [el, key] of entry.items) add(el, key, 'item');
    }
    if (lay){
      const bar = stickyWrap.getBoundingClientRect().bottom, under = mxUnderHeads(), dated = lay === 'dated';
      for (const mk of mxBlockIdx.marks){
        const key = dated ? mk.d : mk.u;
        if (items.has(key)) continue;
        if (mk.b){
          if (mk.b.classList.contains('hidden')) continue;
          let br = blocks.get(mk.b);
          if (!br) blocks.set(mk.b, br = mk.b.getBoundingClientRect());
          if (br.bottom < 0 || br.top > vh) continue;
        }
        const r = mk.el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom <= bar + 2 || r.top >= vh - 2 || r.right <= 8 || r.left >= vw - 8) continue;
        if (under(r)) continue;
        items.set(key, { key, el: mk.el, r, c: null, p: '', kind: 'mark', d: 0 });
      }
    }
    if (TX_DEBUG){
      const ref = mxScan(aux, keep, only, any, sel, cov, lay, x, true);
      const a = [...items.keys()].join(','), b = [...ref.keys()].join(',');
      if (a !== b) console.error('[mxBlockIdx] MISMATCH', { idx: a, ref: b });
    }
    return items;
  }
  // (with `lay`, the time labels and day heads on the screen (layMarks): each on the screen,
  // below the toolbar and clear of a calendar's stuck heads (but for one in them), in the
  // part of its box that shows; the first of a key only. `lay` 'dated': a list's, keyed by
  // their day as well, Full program <-> My agenda)
  const marks = () => {
    const bar = stickyWrap.getBoundingClientRect().bottom, under = mxUnderHeads();
    for (const [el, key, c] of layMarks(main, lay === 'dated')){
      if (items.has(key) || off(el, 0)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom <= bar + 2 || r.top >= vh - 2 || r.right <= 8 || r.left >= vw - 8) continue;
      if (c && (r.right <= c.left + 8 || r.left >= c.right - 8)) continue;
      if (!el.closest(MX_HEADS) && under(r)) continue;
      items.set(key, { key, el, r, c, p: '', kind: 'mark', d: 0 });
    }
  };
  const nth = new Map();
  if (!only || cov) for (const el of main.querySelectorAll(MX_COVER)){
    // (a phone's Vertical list heads a group of sessions with their time: a time label)
    if (lay && el.matches(LAY_MARK_HEAD)) continue;
    const cls = el.classList[0], i = nth.get(cls) || 0;
    nth.set(cls, i + 1);
    const lane = cls === 'hz-label' && el.parentElement.getAttribute('aria-label');
    add(el, 'c-' + cls + '-' + (lane || i), 'cover');
  }
  if (only){
    // (many keys (Full program <-> My agenda's saved items): looked up in one pass over the
    // page's items, not one search of the whole page each, which on the full list cost
    // about a millisecond a key; the same elements, in the same order)
    const by = only.size > 6 ? new Map() : null;
    if (by) for (const el of main.querySelectorAll('[data-sid], [data-tid]')){
      const k = el.dataset.tid ? mxSafe('t-' + el.dataset.tid) : mxSafe('s-' + el.dataset.sid);
      if (!only.has(k)) continue;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(el);
    }
    for (const k of only) for (const el of by ? by.get(k) || [] : main.querySelectorAll(`[data-${k[0] === 't' ? 'tid' : 'sid'}="${CSS.escape(k.slice(2))}"]`))
      if (el.matches(MX_ITEM) && (!sel || el.matches(sel)) && (k[0] === 't' || !el.dataset.tid)) add(el, k, 'item');
    if (lay && !any) marks();
    return items;
  }
  if (aux) for (const el of main.querySelectorAll(MX_GRID)) add(el, 'g-' + el.classList[0] + '-' + el.dataset.m, 'grid');
  // (a phone's week folds what has no room into "+N" chips: each by the first it holds)
  // (x.marks: a list's time blocks, each by its day and time: its time, a cover, and the plate
  // that holds its cards; and a day's heading in the week)
  if (x && x.marks) for (const el of main.querySelectorAll(x.marks)){
    const b = el.closest('.block, .day-section');
    // (and, as for its items, never one of a block far from the screen: measuring it would
    // lay that block out)
    if (!b || b.classList.contains('hidden') || off(el, mf)) continue;
    if (b.matches('.day-section')){ add(el, 'c-dh-' + b.dataset.dayi, 'cover'); continue; }
    add(el, (el.matches('.cards') ? 'p-' : 'c-bt-') + b.dataset.date + '-' + b.dataset.start, el.matches('.cards') ? 'plate' : 'cover');
  }
  for (const el of main.querySelectorAll(x && x.items || MX_ITEM)) add(el, el.dataset.tid ? 't-' + el.dataset.tid : el.dataset.sid ? 's-' + el.dataset.sid : 'x-' + el.dataset.weekSid, 'item');
  if (lay) marks();
  return items;
}
// List <-> Calendar: the time labels and day heads either layout shows, keyed by the minute
// or the day they name, so that a list's "11:00" over its time block goes to the 11:00 of
// the calendar's ruler or time axis (and back), and a list's day heading to the week's head
// for that day: [element, key, the box it shows in (a calendar's ruler and axes scroll
// sideways with its canvas), or null].
const LAY_MARK_HEAD = '.vt-lh';
const LAY_MARKS = '.block-time, .ag-row .ag-t0, .day-head, .hz-ruler .t[data-m], .vt-t[data-m], .vt-lh, .week-axis > span, .week-dayh[data-date]';
function layMarks(main, dated){
  const out = [], boxes = new Map(), dayOf = i => DATA.days[+i] && DATA.days[+i].date;
  // (dated: a list's times by their day too, Full program <-> My agenda, as All week shows
  // the same time on each day)
  const at = (el, m) => 'm-' + (dated ? el.dataset.date + '-' : '') + m;
  // (the part of a scroller that shows, past its stuck column of labels: `lab`)
  const box = (sc, lab) => {
    if (!sc) return null;
    if (!boxes.has(sc)){
      const b = sc.getBoundingClientRect(), l = lab ? sc.querySelector(lab) : null;
      boxes.set(sc, { left: b.left + (l ? l.getBoundingClientRect().width : 0), right: b.right, top: -1e9, bottom: 1e9 });
    }
    return boxes.get(sc);
  };
  for (const el of main.querySelectorAll(LAY_MARKS)){
    if (!el.textContent.trim()) continue;
    let key = null, c = null;
    if (el.matches('.block-time')){ const b = el.closest('.block'); if (b && !b.classList.contains('hidden')) key = at(b, toMin(b.dataset.start)); }
    else if (el.matches('.ag-t0')){ const row = el.closest('.ag-row'); if (row && row.dataset.start) key = at(row, toMin(row.dataset.start)); }
    else if (el.matches('.day-head')){ const b = el.querySelector('[data-goprogram], [data-focusday]'), d = b && dayOf(b.dataset.goprogram ?? b.dataset.focusday); if (d) key = 'd-' + d; }
    else if (el.matches('.vt-lh')){ const lb = el.nextElementSibling; if (lb && lb.dataset.m) key = 'm-' + lb.dataset.m; }
    else if (el.matches('.week-dayh')){
      key = 'd-' + el.dataset.date;
      if (el.closest('.week-v')) c = box(el.closest('.week-ov').querySelector('.week-sc'), '.week-axis');
    } else if (el.closest('.week-axis')){
      const m = /^\d\d:\d\d/.exec(el.textContent.trim());
      if (m) key = 'm-' + toMin(m[0]);
      if (el.closest('.week-h')) c = box(el.closest('.week-ov').querySelector('.week-sc'), '.week-dayh');
    } else {
      key = 'm-' + el.dataset.m;
      if (el.closest('.hz-ruler')) c = box(el.closest('.hz-day').querySelector('.hz-vp'), '.hz-label');
    }
    if (key) out.push([el, key, c]);
  }
  return out;
}
// A session's talks whose times overlap, each in a lane of its own, by start (and their
// order): talk -> [its lane, the lanes of the run of overlapping talks it is in]. Most
// sessions' talks follow one another: one lane each.
function layLanes(s){
  if (!layLanes.m) layLanes.m = new WeakMap();
  let m = layLanes.m.get(s);
  if (m) return m;
  m = new Map();
  const ts = s.talks.map(t => ({ t, a: toMin(t.s), b: toMin(t.e) })).sort((p, q) => p.a - q.a);
  let run = [], ends = [], hi = -1;
  const close = () => { for (const [t, i] of run) m.set(t, [i, ends.length]); run = []; ends = []; };
  for (const x of ts){
    if (x.a >= hi) close();
    let i = ends.findIndex(e => e <= x.a);
    if (i < 0) i = ends.push(0) - 1;
    ends[i] = x.b; hi = Math.max(hi, x.b); run.push([x.t, i]);
  }
  close();
  return m;
}
// How far an item's time is from `at` (a day's date and a minute): its session's (or its
// own, a talk's; a "+N" chip's first) start, the days between counting most.
function layFar(at){
  return it => {
    const el = it.el, x = el.dataset.tid ? talkById(el.dataset.tid) : null, s = x ? x.s : slotById(el.dataset.sid || el.dataset.inSid || el.dataset.weekSid);
    if (!s) return 1e9;
    const d = el.dataset.date || el.closest('[data-date]')?.dataset.date || at.date;
    return (d === at.date ? 0 : d < at.date ? 1e5 : 2e5) + Math.abs(toMin(x ? x.t.s : s.start) - at.min);
  };
}
// Too many items to measure: counted by class first (live lists, no search of the page),
// and only a page under the limit by that count is searched with the full selector.
const MX_CLASSES = ['card', 'talk', 'ag-row', 'hz-bar', 'hz-talk', 'vt-card', 'vt-tk', 'week-blk', 'week-tk'];
function mxMany(){
  const main = document.getElementById('main');
  return MX_CLASSES.reduce((n, c) => n + main.getElementsByClassName(c).length, 0) > mxScanMax() * 2 || main.querySelectorAll(MX_ITEM).length > mxScanMax();
}
// Starts a morph: names the old state's elements. Returns { after(target), animate() }.
function mxBegin(kind, from, opts){
  mxClear();
  // (opts.only, a list of keys: those items alone are named, the first before the rest,
  // and with opts.lite the first only; looked up by id, so a long page costs no more.
  // With opts.either, the keys of items either view may show (Full program <-> My
  // agenda's saved items): none goes first, each is looked for in the new view too, not
  // only those the old one showed, and opts.lite names the nearer half)
  const only = opts.only ? new Set((opts.lite && !opts.either ? opts.only.slice(0, 1) : opts.only).map(mxSafe)) : null, first = only && !opts.either && [...only][0];
  mxStat = {}; mxPlan = null;
  // (List <-> Calendar looks only into what shows: a list's time blocks in sight, and the
  // calendar's items; never too many to measure)
  const lay = kind === 'lay';
  // (and Full program <-> My agenda in the list, opts.marks: a list's day heads and times,
  // each by its day)
  const marks = lay || (opts.marks ? 'dated' : false);
  // (a change of the streams shown, opts.was and opts.sees: the sessions shown before and
  // after it, by id. It looks at its own items only, opts.items (a list's session cards,
  // whose talks go with them), never too many to measure: filt)
  const filt = !!opts.was, fx = filt ? { items: opts.items, marks: opts.marks, wide: innerHeight * 1.5 } : null, far = new Map();
  // (an item's session, by id)
  const sessOf = it => it.el.dataset.tid ? talkById(it.el.dataset.tid)?.s.id || '' : it.el.dataset.sid || it.el.dataset.inSid || it.el.dataset.weekSid || '';
  if (opts.plain || (!only && !lay && !filt && mxMany())){ mxStat = opts.plain ? {} : { many: 1 }; return MX_NOOP; }
  const pop = kind === 'dlg', old = new Map();
  let fromKey = '';
  if (from){
    fromKey = mxSafe(pop ? 'pop' : from.dataset.tid ? 't-' + from.dataset.tid : from.dataset.sid ? 's-' + from.dataset.sid : 'pop');
    old.set(fromKey, { key: fromKey, el: from, r: from.getBoundingClientRect(), c: null, p: '', kind: 'item', d: 0 });
  }
  if (!pop){
    // (opts.either: the items up to a screen and a half away, as in the new view, and the
    // covers, which they move under, as Horizontal <-> Vertical's do)
    let seen = [...mxScan(kind === 'mx' || opts.aux, opts.either ? only : null, only, false, null, opts.either, marks, fx).values()];
    // (filt: the items on screen are named; those up to a screen and a half off it are only
    // measured, for the ones the change brings onto the screen to come from: far. A talk
    // inside its session's block or card (a week's, a vertical day's) goes in the session's
    // picture, not as an item of its own: the change moves whole sessions)
    if (filt){
      const ks = new Set(seen.map(it => it.key)), inner = it => it.kind === 'item' && !!it.p && ks.has(it.p);
      // (opts.appear 'fade', a calendar: one of a session hidden now goes with the page,
      // which fades over to the new one as it would itself; only what moves is named)
      seen = seen.filter(it => !inner(it) && (opts.appear !== 'fade' || it.kind !== 'item' || opts.sees.has(sessOf(it))));
      for (const it of seen) if (it.kind === 'item' && it.d > 0) far.set(it.key, it);
      seen = seen.filter(it => it.d === 0);
    }
    // A change that starts at one place (opts.near: a card opening or closing, the page
    // kept still around it): what is above it stays put and needs no name; the rest are
    // named nearest first, and fewer of them (the others go with the page).
    const y0 = opts.near && opts.near.isConnected ? opts.near.getBoundingClientRect().top : null;
    // (Vertical's hour labels count as covers: they sit over its time column, which hides
    // whatever is under it while items move; its hour lines come after the items)
    // (and so do List <-> Calendar's time labels and day heads: marks)
    const coverish = it => it.kind === 'cover' || it.kind === 'mark' || (it.kind === 'grid' && !it.el.classList.contains('vt-line'));
    const line = it => it.kind === 'grid' && !coverish(it);
    if (y0 !== null) seen = seen.filter(it => it.kind === 'cover' || it.r.bottom > y0 - 2)
      .sort((a, b) => (a.kind !== 'cover') - (b.kind !== 'cover') || Math.abs(a.r.top - y0) - Math.abs(b.r.top - y0));
    else seen.sort((a, b) => a.d - b.d || !coverish(a) - !coverish(b) || line(a) - line(b));
    // Sessions <-> talks (opts.nest): sessions are named before talks, and a talk only
    // once its session has a name (else it could not fold into it, only fade), out of
    // the whole budget, as the talks unfolding the other way get it (so folding and
    // unfolding move as many talks). Hour lines come after the sessions, so they never
    // take a session's place.
    const keys = new Set(seen.map(it => it.key)), nested = it => it.kind === 'item' && !!it.p && keys.has(it.p);
    // List <-> Calendar (opts.at, the item you were at: its day and minute): sessions, then
    // talks, each nearest that item's time first (the other layout shows what is near it),
    // then nearest the screen
    if (opts.nest){
      const rank = it => coverish(it) ? 0 : it.kind !== 'item' ? 2 : /^[sx]-/.test(it.key) ? 1 : 3;
      const at = lay && opts.at ? layFar(opts.at) : () => 0;
      seen.sort((a, b) => rank(a) - rank(b) || at(a) - at(b) || a.d - b.d);
      // (and a session's talks together, in its order: the list shows a card's talks
      // one after another, the nearest card's first)
      if (lay){
        const pos = new Map(seen.map((it, i) => [it.key, i])), of = it => rank(it) === 3 ? pos.get(it.p) ?? 1e6 : 0;
        seen.sort((a, b) => rank(a) - rank(b) || of(a) - of(b) || at(a) - at(b) || a.d - b.d);
      }
    }
    // (opts.lite, on a device slow to draw or move these: what is on screen only, and no
    // hour lines; the covers and every session (or item on its own) in sight first, then
    // what is inside them, up to half the budget)
    let must = 0, all = -1;
    // (opts.only: a named item is drawn above the whole page, so one partly under a
    // calendar's stuck heads would cover them while it moves; but for the first, those
    // are left to the page, at either end)
    if (only && !opts.either){
      const under = mxUnderHeads();
      seen = seen.filter(it => it.key === first || !under(it.r)).sort((a, b) => (b.key === first) - (a.key === first) || a.d - b.d);
    }
    // (opts.sight: the items on screen only, all of them; one off it goes with the page)
    if (opts.sight && !only && y0 === null) seen = seen.filter(it => coverish(it) || (it.kind === 'item' && it.d === 0));
    if (opts.lite && !only && !lay && y0 === null && opts.band === undefined){
      all = seen.length;
      seen = seen.filter(it => coverish(it) || (it.kind === 'item' && it.d === 0));
      const rank = it => coverish(it) ? 0 : nested(it) ? 2 : 1;
      seen.sort((a, b) => rank(a) - rank(b) || a.d - b.d);
      must = seen.filter(it => rank(it) < 2).length;
    }
    // All week <-> a day (opts.band, the day): only that day's sessions (and talks shown on
    // their own) are named, each moving between its week block and its bar or card; the
    // rest of either page grows or shrinks with the day (txBandAnim). A session's talks
    // go inside its picture.
    if (opts.band !== undefined) seen = seen.filter(it => it.kind === 'item' && (it.key.startsWith('s-') || it.el.dataset.inSid)
      && (!it.el.closest('.week-ov') || it.el.closest('.week-col')?.dataset.day === String(opts.band)));
    // (opts.lite: half as many as it would name, but never fewer than the covers and the
    // sessions in sight)
    // (opts.cap: a change's own budget, as Horizontal <-> Vertical's, mxOrientCap)
    let cap = opts.cap || (y0 !== null ? mxNearCap() : opts.nest || opts.band !== undefined ? mxCap() : mxCap() * .75);
    if (only && opts.either) cap = Math.min(opts.cap || mxCap(), seen.length - (opts.lite ? Math.floor(seen.filter(it => it.kind === 'item').length / 2) : 0));
    else if (only) cap = Math.min(only.size, PHONE_MQ.matches ? 6 : 12);
    // (List <-> Calendar: the budget is the items', and the marks and covers all go; at
    // opts.lite, half the items in sight, but every session among them)
    else if (lay && opts.lite){ const its = seen.filter(it => it.kind === 'item'); cap = Math.min(cap, Math.max(its.filter(it => !nested(it)).length, Math.ceil(its.length / 2))); }
    else if (opts.lite) cap = Math.min(cap, Math.max(must, Math.ceil(Math.min(cap, all < 0 ? seen.length : all) / 2)));
    mxStat = { seen: seen.length, cap: Math.round(cap), vis0: seen.filter(it => it.kind === 'item' && it.d === 0).length };
    let nIt = 0;
    for (const it of seen){
      if (lay ? it.kind === 'item' && nIt >= cap : old.size >= cap){ if (lay) continue; break; }
      // (but a talk shown on its own, its session nowhere near: My agenda's)
      if (opts.nest && it.p && !old.has(it.p) && (!lay || keys.has(it.p))) continue;
      if (!old.has(it.key) && it.el !== from){ old.set(it.key, it); if (it.kind === 'item') nIt++; }
    }
    // (a vertical day scrolled sideways: its time column, the background the cards slide
    // under, moves as a cover too, under the hour labels)
    const tc = kind === 'mx' && document.getElementById('main').querySelector('.vt-wrap.scroll .vt-tcol');
    if (tc) old.set('vt-tcol', { key: 'vt-tcol', el: tc, r: tc.getBoundingClientRect(), c: null, p: '', kind: 'cover', d: 0 });
  }
  // (covers sit above the items; so do a sideways-scrolled vertical day's hour labels,
  // over its time column)
  // (and List <-> Calendar's marks above those, as some move into or out of a stuck head)
  const base = it => it.kind === 'plate' ? 'mx-plate' : it.kind === 'mark' ? 'mx-cover mx-label' : it.kind === 'cover' || (kind === 'mx' && it.kind === 'grid' && it.el.classList.contains('vt-t') && !!it.el.closest('.vt-wrap.scroll')) ? 'mx-cover' : 'mx';
  for (const [key, it] of old) mxName(it.el, key, base(it));
  const plan = { pairs: [], grow: [], fold: [], fade: [], added: [], emerge: [], sink: [], rise: [], slide: [], away: [], plates: [] }, live = [], anims = [], rules = [];
  const k = motionK(), MS = opts.band !== undefined || kind === 'lay' ? TX_DAY_MS : MX_MS;
  // ---- the moves, worked out in the update callback (names and their rules are set before
  // the browser builds the transition's parts) and started once it has (animate). Each
  // group stays where the browser puts it (at the new item's place, or the old one's for an
  // item with no new look), with no animation, and its looks move: every part with a
  // running animation is styled again in each frame the page itself draws (for whatever
  // reason: a colour fading in the toolbar), and a moving group would bring all it holds
  // with it, at several times the cost of its two looks alone.
  // the part of a rect its scroll box shows, as an inset (so items in a side-scrolling
  // canvas do not spill past its edges while they move)
  const ins = (r, c) => c ? [c.top - r.top, r.right - c.right, r.bottom - c.bottom, c.left - r.left] : [0, 0, 0, 0];
  const inset = v => `inset(${v.map(x => Math.max(0, x).toFixed(1) + 'px').join(' ')})`, NO_CLIP = inset([0, 0, 0, 0]);
  const px = x => +x.toFixed(2) + 'px';
  const tr = (x, y) => `translate(${px(x)},${px(y)})`;
  const R = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const lerp = (a, b, q) => R(a.left + (b.left - a.left) * q, a.top + (b.top - a.top) * q, a.width + (b.width - a.width) * q, a.height + (b.height - a.height) * q);
  // A look's move from rect a to rect b (ca, cb: its scroll boxes', the parts that show),
  // its group at g (or, with no g, the group's own move, to the page's top left): it is
  // moved (translate) and clipped (inset) to the box it would have at that point, from its
  // top left (it is pinned there, at its own size, in its group, which keeps the larger of
  // its two sizes: W, H), and to its scroll box's edges: each side of that inset moves on a
  // straight line with the item, held at 0 once that edge is inside its box, with a
  // keyframe where it gets there (between two keyframes only, the inset would reach 0 late
  // and cut the item short of the box's edge; and a negative inset, which would not need
  // the keyframe, makes every frame repaint). Width and height themselves never animate:
  // the browser would lay the group out every frame, on the main thread. With `stay`, the
  // look stays where it is and only the box over it moves (a session growing out of its
  // talks, or shrinking back into them).
  const move = (a, ca, b, cb, g, stay) => {
    const W = Math.max(a.width, b.width), H = Math.max(a.height, b.height);
    const ia = ins(a, ca), ib = ins(b, cb), at = new Set([0, 1]);
    for (let i = 0; i < 4; i++) if ((ia[i] > 0) !== (ib[i] > 0)){ const q = ia[i] / (ia[i] - ib[i]); if (q > .002 && q < .998) at.add(q); }
    const o = g || { left: 0, top: 0, width: W, height: H };
    // (the box, and the part of it its scroll box shows, from the look's top left: with a
    // keyframe too where an edge of the box passes the look's)
    const box = q => {
      const r = lerp(a, b, q), v = ia.map((x, i) => Math.max(0, x + (ib[i] - x) * q));
      return [r.top + v[0] - o.top, o.left + o.width - r.right + v[1], o.top + o.height - r.bottom + v[2], r.left + v[3] - o.left];
    };
    if (stay){
      const qs = [...at].sort((x, y) => x - y);
      for (let j = 1; j < qs.length; j++){
        const p = box(qs[j - 1]), n = box(qs[j]);
        for (let i = 0; i < 4; i++) if ((p[i] > 0) !== (n[i] > 0)){ const q = qs[j - 1] + (qs[j] - qs[j - 1]) * p[i] / (p[i] - n[i]); if (q > qs[j - 1] + .002 && q < qs[j] - .002) at.add(q); }
      }
    }
    const frames = [...at].sort((x, y) => x - y).map(q => {
      if (stay) return { offset: q, clipPath: inset(box(q)) };
      const r = lerp(a, b, q), v = ia.map((x, i) => Math.max(0, x + (ib[i] - x) * q));
      v[1] += W - r.width; v[2] += H - r.height;
      return { offset: q, transform: tr(r.left - o.left, r.top - o.top), clipPath: inset(v) };
    });
    const clip = frames.some(f => f.clipPath !== NO_CLIP), still = frames.every(f => f.transform === frames[0].transform && f.clipPath === frames[0].clipPath);
    if (!clip) for (const f of frames) delete f.clipPath;
    // (a look that stays is in a group of its own size)
    return { W: stay ? undefined : W, H, frames: still ? null : frames, clip: still && clip ? frames[0].clipPath : null };
  };
  // a look's fade: keyframes (or [from, to] opacities), Fast's duration, its easing, its
  // delay (a lift, by translate: its move is the transform)
  const fade = (frames, duration = MS, easing = MX_EASE, delay = 0) => ({ frames: typeof frames[0] === 'number' ? [{ opacity: frames[0] }, { opacity: frames[1] }] : frames, duration, easing, delay });
  // Each look's move and fade as one animation (each animation costs every frame the page
  // draws while it runs): their keyframes together where they keep the same time; else on
  // one timeline as long as both, each keeping its own timing by its keyframes' easing (a
  // part of two keyframes, or a linear one: a move with keyframes where it meets its
  // scroll box's edges is eased across them); else one each. And its
  // group's size and still clip, as rules of this transition's own (each under html: a
  // rule with no element of its own would restyle every element on the page when it
  // comes and goes).
  const ruled = new Set();
  const offs = t => t.frames.map((x, i) => x.offset ?? i / (t.frames.length - 1));
  const look = (key, part, m, f) => {
    if (m && !ruled.has(key)){
      ruled.add(key);
      if (m.W !== undefined) rules.push(`html${mxPart('group', key)}{width:${px(m.W)};height:${px(m.H)}}`);
      if (m.clip) rules.push(`html${mxPart('group', key)}{clip-path:${m.clip}}`);
    }
    const ts = [m && m.frames && { frames: m.frames, duration: MS, easing: MX_EASE, delay: m.delay || 0 }, f].filter(Boolean);
    if (ts.length < 2){ for (const t of ts) anims.push([key, part, t.frames, t]); return; }
    const [a, b] = ts;
    if (a.duration === b.duration && a.easing === b.easing && a.delay === b.delay){
      const at = new Map();
      for (const t of ts) offs(t).forEach((q, i) => { q = +q.toFixed(4); at.set(q, { ...at.get(q), ...t.frames[i], offset: q }); });
      anims.push([key, part, [...at.values()].sort((x, y) => x.offset - y.offset), a]);
      return;
    }
    if (!ts.every(t => t.frames.length === 2 || t.easing === 'linear')){ for (const t of ts) anims.push([key, part, t.frames, t]); return; }
    // (one timeline from the earlier start to the later end: each part held at its first
    // values before it starts and its last after it ends, its first keyframe carrying its
    // easing; parts never share a keyframe, so each property keeps its own)
    const t0 = Math.min(a.delay, b.delay), end = Math.max(a.delay + a.duration, b.delay + b.duration) - t0, frames = [];
    for (const t of ts){
      const o = offs(t), at = q => +((t.delay - t0 + q * t.duration) / end).toFixed(4), { offset: _a, ...first } = t.frames[0], { offset: _b, ...last } = t.frames.at(-1);
      if (at(0) > 0) frames.push({ ...first, offset: 0 });
      t.frames.forEach((x, i) => frames.push({ ...x, offset: at(o[i]), easing: t.frames.length === 2 && i === 0 ? t.easing : 'linear' }));
      if (at(1) < 1) frames.push({ ...last, offset: 1 });
    }
    anims.push([key, part, frames.sort((x, y) => x.offset - y.offset), { duration: end, easing: 'linear', delay: t0 }]);
  };
  // (an item with no new look: its old one's own fade is off, the page fades it itself)
  const own = key => rules.push(`html${mxPart('old', key)}{animation:none}`);
  // (only an item that reaches past its box at either end needs the clip)
  const out = x => x.c && (x.r.left < x.c.left - 1 || x.r.right > x.c.right + 1 || x.r.top < x.c.top - 1 || x.r.bottom > x.c.bottom + 1);
  const same = (a, b) => Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2 && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2;
  // a rect inside `a` taken to the same place inside `b`
  const map = (r, a, b) => {
    const sx = b.width / (a.width || 1), sy = b.height / (a.height || 1);
    return R(b.left + (r.left - a.left) * sx, b.top + (r.top - a.top) * sy, r.width * sx, r.height * sy);
  };
  // List <-> Calendar: a talk folds into (or grows out of) the stretch of its session's bar,
  // card or week block that its own times take, along the calendar's time axis (across in
  // Horizontal, down in Vertical); else (a list's card) it keeps its place inside it, as
  // map does. `r`, `key`: the talk's rect and key; `a` its session's item where the talk
  // is, `b` the one it goes into. Talks whose times overlap (a poster session's, all at
  // once) share their stretch's height, each its own band of it, top to bottom in their
  // order: as the list stacks them, so none moves over another (layLanes).
  const into = (r, key, a, b) => {
    const x = lay && b.el.closest('.hz-day, .vt-day, .week-ov') ? talkById(key.slice(2)) : null;
    if (!x) return map(r, a.r, b.r);
    const s0 = toMin(x.s.start), d = Math.max(1, toMin(x.s.end) - s0), q = b.r;
    const f0 = Math.min(1, Math.max(0, (toMin(x.t.s) - s0) / d)), f1 = Math.min(1, Math.max(f0, (toMin(x.t.e) - s0) / d));
    const z = b.el.closest('.hz-day, .week-h') ? R(q.left + f0 * q.width, q.top, Math.max(2, (f1 - f0) * q.width), q.height)
      : R(q.left, q.top + f0 * q.height, q.width, Math.max(2, (f1 - f0) * q.height));
    const [i, n] = layLanes(x.s).get(x.t) || [0, 1];
    if (n < 2) return z;
    const h = Math.max(1, z.height / n);
    return R(z.left, z.top + (z.height - h) * i / (n - 1), z.width, h);
  };
  return {
    after(target, rect){
      const tn = TXP ? txpAt('new0') : 0;
      // ---- what the new page shows (all of it measured before anything is named, so the
      // new view is laid out once: a list's time blocks and My agenda's rows in sight, which
      // the browser has not drawn yet (just put on the page by the change), are drawn first,
      // together, before anything in them is measured)
      if (!pop){
        const vh = innerHeight, sight = [];
        for (const b of document.getElementById('main').querySelectorAll('.block, .ag-row')){
          const r = b.getBoundingClientRect();
          if (r.top >= vh) break;
          if (r.bottom > 0) sight.push(b);
        }
        mxShow(sight);
      }
      // (opts.either: every key up to a screen and a half away, as in the old view, not only
      // the old view's: a saved talk on its own there moves into its session here, which
      // the old view did not show)
      const now = pop || (!only && !lay && !filt && mxMany()) ? new Map() : mxScan(kind === 'mx' || opts.aux, opts.either ? new Set([...old.keys(), ...only]) : new Set(old.keys()), only && (opts.either ? only : new Set(old.keys())), false, null, opts.either || lay || filt, marks, fx && { items: fx.items, marks: fx.marks });
      if (from && target && target.isConnected && target.getClientRects().length)
        now.set(fromKey, { key: fromKey, el: target, r: target.getBoundingClientRect(), c: null, p: '', kind: 'item', d: 0 });
      const tp = TXP ? txpAt('new1') : 0;
      if (TXP) txpAdd('new', tn);
      const names = [], heads = [];
      if (only && !opts.either){
        const under = mxUnderHeads();
        for (const [key, n] of now) if (key !== first && under(n.r)) now.delete(key);
      }
      // (and the heads stuck at the top of the new page (a phone's time head sits 50px
      // under its stream chips) are shown over the items at once, with the toolbar, so
      // nothing moving crosses over them: mx-head, in the style sheet. Also for a change
      // whose two views have heads of their own (opts.sight: Horizontal <-> Vertical))
      if (only || opts.sight){
        const bar = stickyWrap.getBoundingClientRect().bottom;
        for (const h of document.getElementById('main').querySelectorAll(MX_HEADS)){
          const r = h.getBoundingClientRect();
          if (r.height && r.bottom > bar + 1 && r.top < bar + 64 && r.top < innerHeight) heads.push(h);
        }
      }
      if (old.has('vt-tcol')){
        const tc = document.getElementById('main').querySelector('.vt-wrap.scroll .vt-tcol');
        if (tc) now.set('vt-tcol', { key: 'vt-tcol', el: tc, r: tc.getBoundingClientRect(), c: null, p: '', kind: 'cover', d: 0 });
      }
      // All week <-> a day: a session of the day whose bar or card (or week block) is not in
      // sight in the new view (scrolled out of the day's side-scrolling canvas, or further
      // down the page) still moves to it, wherever it is, clipped by its scroll box's edges
      // as it goes in; taken anywhere else (with the day, as it grows out of its row), it
      // would land where it has no bar
      if (opts.band !== undefined && !pop){
        const miss = new Set([...old.keys()].filter(key => !now.has(key)));
        const sel = kind === 'dayout' ? `.week-col[data-day="${opts.band}"] .week-blk` : '.hz-bar, .hz-talk, .vt-card, .vt-tk';
        // (more than two screens away it goes with the page instead: no capture that far)
        if (miss.size) for (const [key, n] of mxScan(false, null, miss, true, sel))
          if (n.r.bottom > -innerHeight * 2 && n.r.top < innerHeight * 3) now.set(key, n);
      }
      const near = it => it.d <= Math.max(240, innerHeight * .5);
      const named = new Set(), cand = [];
      let count = old.size;
      // (room for the talks that unfold; List <-> Calendar: its own budget, past what it named)
      const lim = lay ? old.size + mxOrientCap() * (opts.lite ? .5 : 1) : ((opts.either || filt) && opts.cap ? opts.cap : opts.near ? mxNearCap() + 12 : mxCap()) * (opts.lite ? .5 : 1);
      // (opts.either: a session the new view shows only as the one saved talk in it, or a
      // saved talk on its own that the new view shows only as its session, moves into that
      // talk or session, as one item: Full program at Sessions <-> My agenda)
      const lone = it => it.kind === 'item' && !!it.el.dataset.inSid;
      const standIn = (key, o) => {
        if (!opts.either || o.kind !== 'item') return null;
        const ns = key.startsWith('s-') ? [...now.values()].filter(n => n.p === key && lone(n) && !old.has(n.key))
          : lone(o) && !old.has(o.p) && now.has(o.p) && [...old.values()].filter(x => x.p === o.p && lone(x)).length === 1 ? [now.get(o.p)] : [];
        return ns.length === 1 && !named.has(ns[0].el) ? ns[0] : null;
      };
      // (List <-> Calendar: a session a phone's week folds into a "+N" chip moves into that
      // chip, or out of it, the first of those the other view shows: the chip stands in
      // for it)
      const chips = new Map();
      if (lay) for (const side of [old, now]) for (const x of side.values()) if (x.kind === 'item' && x.el.matches('.week-nmore'))
        for (const m of x.el.dataset.more.split(' ')){ const [sid, tid] = m.split('/'); chips.set(mxSafe(tid ? 't-' + tid : 's-' + sid), x); }
      const chipIn = (key, o) => {
        if (!lay || o.kind !== 'item') return null;
        if (o.el.matches('.week-nmore')){
          let best = null;
          for (const [k, c] of chips){ const n = c === o && !old.has(k) && now.get(k); if (n && !named.has(n.el) && (!best || n.d < best.d)) best = n; }
          return best;
        }
        const c = chips.get(key);
        return c && now.get(c.key) === c && !old.has(c.key) && !named.has(c.el) ? c : null;
      };
      const partner = new Map();
      for (const [key, o] of old){
        const n = now.get(key) || standIn(key, o) || chipIn(key, o);
        const c = lay && chips.get(key);
        if (n && !named.has(n.el)){ named.add(n.el); cand.push({ key, o, n }); partner.set(key, n); }
        // (another session that chip holds, the chip taken: it folds into it, talks and all)
        else if (c && now.get(c.key) === c && o.kind === 'item'){ plan.fold.push({ key, o, po: o, pn: c }); partner.set(key, c); }
        else if (o.p && old.has(o.p) && (now.has(o.p) || partner.has(o.p))) plan.fold.push({ key, o, po: old.get(o.p), pn: now.get(o.p) || partner.get(o.p) });
        else plan.fade.push({ key, o });
      }
      // most items changing shape wildly (a day's cards into the week's thin blocks): no
      // morph but the clicked item's; the rest fade where they were, with the page
      const ratio = (a, b) => Math.max(a.width / (b.width || 1), b.width / (a.width || 1), a.height / (b.height || 1), b.height / (a.height || 1));
      const its = cand.filter(x => x.o.kind === 'item' && x.key !== fromKey);
      // (opts.reshape: the change is meant to reshape items, as "Show full sessions" does)
      const wild = !opts.reshape && its.length > 2 && its.filter(x => ratio(x.o.r, x.n.r) > 2.5).length > its.length / 2;
      Object.assign(mxStat, { old: old.size, now: now.size, its: its.length, wild: its.filter(x => ratio(x.o.r, x.n.r) > 2.5).length + (wild ? ' WILD' : '') });
      for (const x of cand){
        if (wild && x.o.kind === 'item' && x.key !== fromKey){ named.delete(x.n.el); plan.fade.push({ key: x.key, o: x.o }); continue; }
        // (filt: an item the change pushes off the screen goes as its old look alone, its
        // group kept where it was: a group placed off the screen is not drawn, whatever its
        // looks' moves bring into it)
        if (filt && x.o.kind === 'item' && x.n.d > 0){ named.delete(x.n.el); plan.away.push({ key: x.key, o: x.o, n: x.n }); continue; }
        if (x.o.kind === 'plate'){ if (x.n.d > 0) named.delete(x.n.el); plan.plates.push({ key: x.key, o: x.o, n: x.n, both: x.n.d === 0 }); continue; }
        plan.pairs.push(x);
      }
      if (wild){
        for (const { key, o } of plan.fold) plan.fade.push({ key, o });
        plan.fold = [];
        // (the old pictures go quickly: the two pages are too unlike to show together)
        plan.quick = true;
      }
      mxStat.pairs = plan.pairs.filter(x => x.o.kind === 'item').length;
      mxStat.vis1 = [...now.values()].filter(it => it.kind === 'item' && it.d === 0).length;
      mxStat.pv = plan.pairs.filter(x => x.o.kind === 'item' && (x.o.d === 0 || x.n.d === 0)).length;
      // A change of the streams shown (filt): an item the new view has not near the screen
      // whose session still shows was pushed further off by the sessions coming in: it goes
      // there (away), its old look moving off the screen; one whose session is hidden now
      // goes where it is (fade: folding up with opts.collapse). An item new to the screen
      // comes from where it was measured off it (slide), or, measured nowhere near, rises
      // into its place; one of a session shown now that was not before comes in where it
      // is (added).
      if (filt){
        const miss = plan.fade.filter(({ o }) => o.kind === 'item' && opts.sees.has(sessOf(o)));
        const at = miss.length ? mxScan(false, null, new Set(miss.map(x => x.key)), true, null, false, false, fx && { items: fx.items }) : new Map(), vh = innerHeight;
        for (const x of miss){
          const n = at.get(x.key);
          if (!n || n.r.bottom < -vh * 3 || n.r.top > vh * 4) continue;
          plan.away.push({ key: x.key, o: x.o, n });
          plan.fade.splice(plan.fade.indexOf(x), 1);
        }
      }
      // A session that comes or goes around saved talks shown on their own (My agenda's
      // "Show full sessions", or saving or removing the session): it grows out of those
      // talks (emerge) or shrinks back into them (sink), while each talk moves between
      // its own block and its place inside the session.
      const alone = it => it.kind === 'item' && it.el.dataset.inSid;
      const union = rs => rs.reduce((u, r) => u ? { left: Math.min(u.left, r.left), top: Math.min(u.top, r.top), right: Math.max(u.right, r.right), bottom: Math.max(u.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, null);
      const box = u => u && { left: u.left, top: u.top, right: u.right, bottom: u.bottom, width: u.right - u.left, height: u.bottom - u.top };
      const band = opts.band !== undefined;
      if (!wild && !pop && !band && !filt){
        plan.fade = plan.fade.filter(({ key, o }) => {
          if (o.kind !== 'item' || !key.startsWith('s-')) return true;
          const to = box(union([...now.values()].filter(n => n.p === key && alone(n)).map(n => n.r)));
          if (!to) return true;
          plan.sink.push({ key, o, to });
          return false;
        });
        for (const [key, n] of now){
          if (old.has(key) || named.has(n.el) || n.kind !== 'item' || !key.startsWith('s-') || count >= lim) continue;
          const from = box(union([...old.values()].filter(o => o.p === key && alone(o)).map(o => o.r)));
          if (!from) continue;
          named.add(n.el); count++;
          plan.emerge.push({ key, n, from });
        }
      }
      for (const [key, n] of band ? [] : now){
        if (old.has(key) || named.has(n.el) || !near(n) || count >= lim) continue;
        if (filt && n.kind === 'item'){
          // (one inside its session's block or card goes with it, in its picture)
          if (n.d !== 0 || (n.p && now.has(n.p))) continue;
          named.add(n.el); count++;
          const f = far.get(key);
          if (f) plan.slide.push({ key, n, f });
          else if (opts.was.has(sessOf(n))) plan.rise.push({ key, el: n.el, r: n.r, i: plan.rise.length });
          // (and one of a session shown now that was not: with the page, as it fades in)
          else if (opts.appear === 'fade'){ named.delete(n.el); count--; }
          else plan.added.push({ key, n });
          continue;
        }
        const pr = n.kind === 'item' && n.p && now.has(n.p) && plan.pairs.find(x => x.n.key === n.p);
        const c = lay && n.kind === 'item' && n.d === 0 && chips.get(key);
        if (pr){
          named.add(n.el); count++;
          plan.grow.push({ key, n, po: pr.o, pn: pr.n });
        } else if (c && old.get(c.key) === c){
          // (and out of a chip, each other session it held)
          named.add(n.el); count++;
          plan.grow.push({ key, n, po: c, pn: n });
        } else if (opts.grow && n.kind === 'item' && n.d === 0){
          named.add(n.el); count++;
          plan.added.push({ key, n });
        }
      }
      // List <-> Calendar: every other session in sight in the new layout, with no card or
      // bar of its own to come from on the old screen, rises into its place, nearest the
      // item you were at first, so the whole screen moves as one, not one item alone
      if (lay && !opts.lite && !pop){
        const under = mxUnderHeads(), vh = innerHeight, vw = innerWidth, y = target && target.isConnected ? target.getBoundingClientRect().top : 0;
        const rise = [], seen = [], blk = new Map();
        for (const el of document.getElementById('main').querySelectorAll(state.layout === 'list' ? '.card[data-sid], .ag-row[data-sid]' : LAY_CAL)){
          const sid = el.dataset.sid;
          if (!sid || named.has(el) || el.dataset.tid) continue;
          const key = mxSafe('s-' + sid);
          if (old.has(key)) continue;
          // (a time block off screen is not laid out (content-visibility): measuring an
          // item in it would lay the whole block out, one block at a time; each block is
          // measured once, and only items in a block in sight, drawn already, are)
          const b = el.closest('.block, .ag-row');
          if (b){ let br = blk.get(b); if (!br) blk.set(b, br = b.getBoundingClientRect()); if (br.bottom <= 0 || br.top >= vh) continue; }
          seen.push({ el, key });
        }
        for (const { el, key } of seen){
          const r = el.getBoundingClientRect();
          if (r.height < 2 || r.bottom <= 0 || r.top >= vh || r.left < 0 || r.right > vw || under(r)) continue;
          // (whole in its scroll box: a named item is drawn above the page, unclipped)
          const sb = el.closest('.hz-vp, .vt-wrap.scroll, .week-scroll, .sx-box');
          if (sb){ const c = sb.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1) continue; }
          rise.push({ key, el, r, d: Math.abs(r.top - y) + Math.abs(r.left) / 4 });
        }
        rise.sort((p, q) => p.d - q.d);
        for (const x of rise){
          if (plan.rise.length >= mxCap()) break;
          named.add(x.el); count++;
          plan.rise.push({ key: x.key, el: x.el, r: x.r, i: plan.rise.length });
        }
      }
      // (the other blocks of the new page that hold a named item are drawn too, once each,
      // and only now that nothing more is measured)
      const blocks = new Set();
      for (const el of [...named, ...heads]){ const b = el.closest('.block, .ag-row'); if (b) blocks.add(b); }
      mxShow(blocks);
      // ---- each one's move (all Fast's times, as the speed setting scales them in animate)
      for (const x of plan.pairs){
        const { key, o, n } = x, cls = base(o);
        const clipped = out(o) || out(n);
        const dw = Math.abs(o.r.width - n.r.width), dh = Math.abs(o.r.height - n.r.height);
        // a cover that stays where it is but whose contents change (the ruler and minimap
        // at another zoom, with Now somewhere else): the new one replaces the old quickly,
        // rather than the two showing over each other all the way
        if (o.kind === 'cover' && same(o.r, n.r)){
          names.push([n.el, key, cls + ' mx-own mx-cover-same']);
          look(key, 'old', clipped ? { clip: inset(ins(n.r, n.c)) } : null, fade([1, 0], MO_S / 3, 'linear'));
          continue;
        }
        // (the time column has no looks, only its group's background, which moves)
        if (key === 'vt-tcol'){
          names.push([n.el, key, cls + ' mx-own']);
          look(key, 'group', move(o.r, o.c, n.r, n.c));
          continue;
        }
        // the same size: its two looks move, as they cross-fade (mx-still); else (a block
        // that changes shape) its new look comes in over the old one early, so the two never
        // show as doubled text for long (a card and a bar, between List and Calendar, are
        // too unlike to show together for long: the old look goes at once, as the new one
        // comes in; between List and Calendar, whatever its size, as no two look alike); an
        // hour line just cross-fades as it moves
        const still = dw <= .5 && dh <= .5, shape = !still && o.kind !== 'grid' && (lay || dw > 6 || dh > 6);
        const looks = !shape ? { old: fade([1, 0]), neu: fade([0, 1]) }
          : kind === 'lay' ? { old: fade([1, 0], 90, 'linear'), neu: fade([0, 1], 90, EASE) }
          : { old: fade([{ opacity: 1 }, { opacity: 1, offset: .4 }, { opacity: 0 }], MS * .55, 'linear'), neu: fade([0, 1], MS * .4, EASE) };
        names.push([n.el, key, cls + ' mx-own' + (still ? ' mx-still' : '') + (shape ? '' : ' mx-plus')]);
        const m = move(o.r, o.c, n.r, n.c, n.r);
        look(key, 'old', m, looks.old);
        look(key, 'new', m, looks.neu);
      }
      // (List <-> Calendar: a talk row and its stretch of a bar are too unlike to show
      // together: a talk shows over the first half of its move into the bar, cut to the box
      // it shrinks into, and coming out of one, from a sixth of the way on)
      plan.grow.forEach(({ key, n, po, pn }, i) => {
        names.push([n.el, key, 'mx mx-own']);
        look(key, 'new', move(into(n.r, key, pn, po), po.c, n.r, n.c, n.r), lay ? fade([0, 1], MS * .45, EASE, MS / 6 + Math.min(i, 5) * 8)
          : fade([{ opacity: 0, translate: '0px -4px' }, { opacity: 1, translate: '0px 0px' }], MO_S, EASE, 25 + Math.min(i, 5) * 12));
      });
      // folding is unfolding run backwards: each talk shrinks into its place in the
      // session and only then fades (and lifts), the first to unfold the last to go
      plan.fold.forEach(({ key, o, po, pn }, i) => {
        own(key);
        look(key, 'old', move(o.r, o.c, into(o.r, key, po, pn), pn.c, o.r), lay ? fade([1, 0], MS * .5, 'cubic-bezier(.4,0,1,1)', Math.min(i, 5) * 8)
          : fade([{ opacity: 1, translate: '0px 0px' }, { opacity: 0, translate: '0px -4px' }], MO_S, 'cubic-bezier(1,0,.8,1)', Math.max(0, MX_MS - MO_S - 25 - Math.min(i, 5) * 12)));
      });
      // (the rest go where they are, with their own fade (the style sheet's, with
      // data-view-tx-quick or data-view-tx-band), clipped to their scroll boxes;
      // opts.collapse: an item folds up as it goes)
      for (const { key, o } of plan.fade){
        if (o.kind === 'plate'){ plan.plates.push({ key, o, n: null }); continue; }
        if (opts.collapse && o.kind === 'item'){
          const f = rect ? [MS * .4, 'linear'] : [MO_S, EASE];
          own(key);
          look(key, 'old', move(o.r, o.c, R(o.r.left, o.r.top, o.r.width, 0), o.c, o.r), fade([1, 0], f[0], f[1]));
        } else if (out(o)) look(key, 'old', { clip: inset(ins(o.r, o.c)) });
      }
      for (const { key, n } of plan.added){
        names.push([n.el, key, 'mx mx-own']);
        look(key, 'new', move(R(n.r.left, n.r.top, n.r.width, 0), null, n.r, null, n.r), fade([0, 1], MO_S, EASE, MO_S / 3));
      }
      for (const { key, n, f } of plan.slide){
        names.push([n.el, key, 'mx mx-own']);
        look(key, 'new', move(f.r, f.c, n.r, n.c, n.r));
      }
      for (const { key, o, n } of plan.away){
        own(key);
        look(key, 'old', move(o.r, o.c, n.r, n.c, o.r));
      }
      // A list's plates (filt), the boxes that hold a time block's cards: each drawn by its
      // group (mx-plate, in the style sheet: no looks), which goes from its old box to its
      // new one by a translate and a scale (its 1px edge thins or thickens a little on the
      // way), under the cards; kept where it was and taken there when the new one is off the
      // screen (a group placed off it is not drawn); one whose block is gone fades
      for (const { key, o, n, both } of plan.plates){
        const tf = (r, sx, sy) => ({ transform: `translate(${px(r.left)},${px(r.top)}) scale(${sx.toFixed(4)},${sy.toFixed(4)})` });
        const k = (a, b) => [a.width / (b.width || 1), a.height / (b.height || 1)];
        if (!n) look(key, 'group', null, fade([1, 0], MO_S, EASE));
        else if (both){ names.push([n.el, key, 'mx-plate']); look(key, 'group', { frames: [tf(o.r, ...k(o.r, n.r)), tf(n.r, 1, 1)] }); }
        else look(key, 'group', { frames: [tf(o.r, 1, 1), tf(n.r, ...k(n.r, o.r))] });
      }
      for (const { key, el, r, i } of plan.rise){
        const delay = Math.min(i, 10) * 16;
        names.push([el, key, 'mx mx-own']);
        look(key, 'new', { frames: [{ offset: 0, transform: tr(0, Math.min(32, r.height * .25 + 12)) }, { offset: 1, transform: tr(0, 0) }], delay }, fade([0, 1], MS * .7, EASE, delay));
      }
      // the session's box grows from its talks' to its own, its picture staying put on the
      // page as the box uncovers it; shrinking, the reverse, fading out at the end
      for (const { key, n, from } of plan.emerge){
        // (under the talks moving into it)
        names.push([n.el, key, 'mx mx-under mx-own']);
        look(key, 'new', move(from, n.c, n.r, n.c, n.r, true), fade([{ opacity: 0 }, { opacity: 1, offset: .35 }, { opacity: 1 }]));
      }
      for (const { key, o, to } of plan.sink){
        own(key);
        look(key, 'old', move(o.r, o.c, to, o.c, o.r, true), fade([{ opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: 0 }]));
      }
      // (?txdebug=1: each item named, by key, as it moves: from its old place to its new
      // (pair), into or out of its session (fold, grow), going (fade, sink) or coming
      // (added, emerge, rise))
      if (TX_DEBUG){
        const ks = xs => xs.map(x => x.key);
        mxPlan = { pair: ks(plan.pairs), fold: ks(plan.fold), grow: ks(plan.grow), fade: ks(plan.fade), sink: ks(plan.sink), added: ks(plan.added), emerge: ks(plan.emerge), rise: ks(plan.rise), slide: ks(plan.slide), away: ks(plan.away), plates: ks(plan.plates) };
      }
      // ---- and now the names, and this transition's rules (nothing is measured after this)
      for (const [el, key, cls] of names) mxName(el, key, cls);
      let i = 0;
      for (const h of heads) if (!named.has(h)) mxName(h, 'h-' + i++, 'mx-cover mx-head');   // (one paired as a cover moves instead)
      if (plan.quick) document.documentElement.dataset.viewTxQuick = 'mx';
      mxRules(rules.join('\n'));
      if (TXP && txpLive(txpCur)){
        Object.assign(txpCur, { pairs: plan.pairs.length, folds: plan.fold.length + plan.grow.length, fades: plan.fade.length + plan.sink.length + plan.away.length, adds: plan.added.length + plan.emerge.length + plan.rise.length, anims: anims.length });
        txpAt('plan1');
        txpAdd('plan', tp);
      }
    },
    animate(){
      const root = document.documentElement;
      // durations and delays are Fast's, times the speed setting
      for (const [key, part, frames, o] of anims)
        try { live.push(root.animate(frames, { fill: 'both', easing: o.easing, duration: o.duration * k, delay: o.delay * k, pseudoElement: mxPart(part, key) })); } catch (e) {}
    },
    // (once the transition is over: its animations, which fill forwards, would otherwise
    // outlive it and pin a later transition's parts of the same name where these ended)
    done(){ for (const a of live.splice(0)) a.cancel(); },
  };
}
// The pressed control (opts.press) shows its new state in the very next frame: the
// change itself (redraw, snapshot, measuring) starts once that frame is painted.
function withTransition(kind, fn, from, opts = {}){
  const tw = TXP ? performance.now() : 0;
  // (the reader's place, opts.pre, is read once the pressed frame is painted; but with an
  // earlier change still to settle, here, from the page as it shows at the press: settled
  // first, it would be read from a view not yet shown)
  if (opts.pre && (viewTx || vtSlideEnd || dxRunning.size)) txPre(opts);
  settleTransition();
  dxSettleAll();   // (an abstract still unfolding is snapshotted where it ends)
  if (vtSlideEnd) vtSlideEnd();   // (a day sliding in Vertical lands first, its ghost gone)
  const R = TXP ? txpBegin(kind, { wt: tw, pair: opts.pair ? opts.pair + ':' + opts.dir : '' }) : null;
  if (R){ R.d.settle = performance.now() - tw; performance.mark(`tx${R.n} wt`, { startTime: tw }); }
  // No snapshot while a modal dialog is up, but for the details dialog's own opening and
  // closing (a guard: rare renderer crashes in testing came with dialogs and transitions).
  if ([...document.querySelectorAll('dialog[open]')].some(d => kind !== 'dlg' || d !== eventDialog)){ if (R) R.kind = 'dialog'; txPre(opts); fn(); if (R) txpFrame(R, 'raf1', true); return; }
  if (opts.press){
    // (a change with snapshots starts at once, its slide begun at the press (or at the
    // pointer's press before it, segSpecStart) going on under it: held where the old
    // picture has it while the screen stands still for the snapshots, it goes on from there
    // in the first moving frame, segFreeze. A change with none redraws while its slide runs
    // on the compositor, segPlace; were it slow to show, it starts two frames on, lead, once
    // the compositor has the slide going: else the slide can stall a while as the page
    // redraws)
    const o = { ...opts, press: null, pressEl: opts.press }, freeze = txFreezes(kind, o), first = freeze ? 0 : txSlideFirst(o, opts.press);
    const go = () => { txPre(o); txStart(kind, fn, from, o); }, run = txTimed(fn, o), now = () => { txPre(o); run(); };
    if (R) R.freezes = freeze;
    txPending(opts.press, go, now, freeze, first > 0);
    return;
  }
  txPre(opts);
  txStart(kind, fn, from, opts);
}
// (opts.pre: what the change reads of the page as it is before it (the reader's place),
// read once the pressed button's frame is painted, not in the press's own task: it may
// fill in opts, as mxBegin reads them)
function txPre(o){
  const f = o.pre;
  if (!f) return;
  o.pre = null;
  f(o);
}
// A toolbar switch (or a day tab crossing All week) whose change takes no snapshot but will
// take a while to show (its redraw and the wait for its first frame, as last time or
// guessed, over TX_SLIDE_FIRST) starts two frames after the press, once the compositor has
// its slide going (txPending's lead).
// (a pair's first change, with no wait of its own seen yet: its wait is guessed to take
// about as long as its redraw again)
const TX_SLIDE_FIRST = 250;
function txSlideFirst(o, press){
  if (motionReduced() || !press.parentElement || !(press.parentElement.matches('.agenda-views') || (o.pair === 'day' && press.parentElement.matches('.daytabs')))) return 0;
  const t = performance.now(), p = o.pair ? txPairRec(o) : null, redraw = o.to !== undefined ? txGuess(o.to) : txAvg;
  // (Fade and Instant take no snapshot: the wait is the redraw alone)
  if (vxTier() !== 'morph') return redraw > TX_SLIDE_FIRST ? 200 * motionK() + 20 : 0;
  // (List <-> Calendar at its level 0 takes no snapshot: its wait is the redraw alone)
  if (p && o.pair === 'layout' && txPairLevel(o, p) === 0) return redraw > TX_SLIDE_FIRST ? 200 * motionK() + 20 : 0;
  // (with no wait of its own seen yet, never less than snapshots take on this device as
  // fast as it runs now: TX_SNAP_GUESS at a typical desktop's speed, segCpu; the redraw
  // guessed may have been timed while the device ran faster, at its first drawing)
  const snap = p && p.last ? p.last.freeze : Math.max(txAged(txFreeze, t), p ? redraw : 0);
  const wait = Math.max(redraw + snap, p && p.last ? 0 : TX_SNAP_GUESS * segCpu());
  return wait > TX_SLIDE_FIRST ? 200 * motionK() + 20 : 0;
}
const TX_SNAP_GUESS = 120;
// How long the old picture takes to take (startViewTransition to its update callback), as of
// late: about two frames at first. (How slow the page is just now, for segFreeze.)
let txCapMs = 33;
// Whether the change will take snapshots (a view transition), which hold the page still
// while it redraws: a switch's slide, begun at the press, is held meanwhile (segFreeze); a
// change without them (none: drawn in place, at most faded in) slides at the press, on the
// compositor, while the page redraws.
// (one without them keeps that answer, o.still, for txStart: its slide is under way from
// the press, and a snapshot begun under it, the guards having changed their mind by then
// (quick succession or slow redraws wearing off), would stop it part way, then jump)
function txFreezes(kind, o){
  if (!document.startViewTransition || motionReduced()) return false;
  const g = txGuards(kind, o, performance.now());
  if (g.none) o.still = g;
  return !g.none;
}
// fn, timed: its cost is the script and the layout it causes
const txTimed = (fn, opts, after) => () => {
  const t0 = performance.now();
  if (TXP) txpAt('cb');
  fn();
  if (TXP) txpAt('fn1');
  void document.body.offsetHeight;
  if (TXP) txpAt('reflow');
  const ms = performance.now() - t0;
  txNote(ms, opts.to);
  if (after) after(ms);
};
function txStart(kind, fn, from, opts){
  const root = document.documentElement;
  const clear = () => { delete root.dataset.viewTx; delete root.dataset.viewTxNew; delete root.dataset.viewTxQuick; delete root.dataset.viewTxBand; };
  const noTx = () => { if (!viewTx?.vt) clear(); };
  const R = TXP && txpLive(txpCur) ? txpCur : null;
  if (R) txpAt('go', R);
  if (motionReduced()){ if (R) R.kind = 'reduced'; txTimed(fn, opts)(); if (R) txpFrame(R, 'raf1', true); return; }
  const t = performance.now(), g = opts.still || txGuards(kind, opts, t), log = txDbg(kind, g, opts, t);
  if (R){ txpAt('guard', R); R.kind = g.none ? 'none' : g.kind; R.level = g.none ? (g.enter ? 'fade only' : 'instant') : g.opts.plain ? 'plain' : g.opts.lite ? 'lite' : 'full'; R.why = g.why.join(', '); R.tier = vxTier(); }
  txLast = t;
  // (a change of view that may change the toolbar: its parts where they show now, tbShift;
  // not for Instant, where nothing of the view moves)
  const tb = opts.tb && g.tier !== 'instant' ? tbShiftBegin() : null;
  if (g.none){
    noTx();
    // (Fade's fade is the opacity alone, for every change: no zoom)
    txTimed(fn, opts, ms => { if (tb) tbShiftStart(tbShiftGo(tb)); if (g.enter) viewEnter(g.tier ? undefined : opts.enter); if (g.pr) txPairPlain(g.pr, ms); if (g.tier === 'fade') vxRedraw(ms); if (log) txDbgEnd(log, { redraw: ms }); })();
    if (R) txpFrame(R, 'raf1', true);
    return;
  }
  kind = g.kind; opts = g.opts;
  const band = opts.band !== undefined;
  if (!document.startViewTransition){
    fn();
    if (tb) tbShiftStart(tbShiftGo(tb));
    if (R) txpFrame(R, 'raf1', true);
    if (kind === 'mx' || kind === 'dlg') return;
    viewEnter(opts.enter);
    return;
  }
  delete root.dataset.viewTxNew;
  delete root.dataset.viewTxQuick;
  delete root.dataset.viewTxBand;
  delete root.dataset.viewTxDisp;
  root.dataset.viewTx = kind;
  // (List <-> Calendar: the point its new page comes in about, read with the place
  // (layAnchor, in opts.pre), written now that a view transition will use it, for the same
  // style pass as data-view-tx's)
  if (opts.origin) layOrigin(opts.origin);
  // (All week -> a day: the day grows out of its row or column, measured in the week now;
  // a day -> All week: it shrinks into the one the new week shows)
  const to = R ? txpAt('old0', R) : 0;
  let rect = kind === 'dayin' ? txBandRect(opts.band) : null;
  const mx = mxBegin(kind, from, opts), pr = opts.pair ? txPairRec(opts) : null;
  if (R){ txpAt('old1', R); txpAdd('old', to, R); R.oldNamed = mxNamed.length; R.seen = mxStat.seen; }
  // (the browser's own part of the pause, for the step down, vxPause: the old picture,
  // startViewTransition to the update callback, oldMs, and the new one, the end of our
  // update, ours1, to ready; our redraw, place keeping and scans between them are not
  // counted: Fade does them too. The same phases as ?txprof=1's svt, cb, after1, ready)
  let ran = false, done, redraw = 0, sh = null, after = 0, oldMs = 0, ours1 = 0;
  const run = () => {
    if (ran) return done;
    ran = true;
    const pv = txpCur;
    if (R){ txpCur = R; txpAt('cb', R); }
    oldMs = performance.now() - svt0;
    txCapMs = txCapMs * .6 + Math.min(200, oldMs) * .4;
    // (the old picture is taken: a selection sliding meanwhile is held, segFreeze)
    segFreeze(Math.min(80, 16 + txCapMs));
    mxClear();
    // (the toolbar's own change is set out once the new view's items are measured: the page
    // under the bar is not moved by it, and its parts start from where they showed)
    const finish = target => { const t1 = performance.now(); mx.after(target || null, rect); if (tb) sh = tbShiftGo(tb, true); root.dataset.viewTxNew = ''; ours1 = performance.now(); after = ours1 - t1; if (R) txpAt('after1', R); };
    const t0 = performance.now(), y0 = window.scrollY;
    inVT = true;
    let out;
    try { out = fn(); } finally { inVT = false; }
    if (R) txpAt('fn1', R);
    void document.body.offsetHeight;
    if (R) txpAt('reflow', R);
    redraw = performance.now() - t0;
    txNote(redraw, opts.to);
    if (kind === 'dayout') rect = txBandRect(opts.band);
    // (All week <-> a day: the two pictures' fades and clips are txBandAnim's alone; with
    // the day's row or column in sight, the items with no place in the other view fade
    // quickly. Both by the style sheet)
    if (band) root.dataset.viewTxBand = rect ? 'rect' : '';
    // a page that jumped (to the top of a new view): the old picture goes at once, so the
    // two never show doubled (a day growing or shrinking covers the jump itself)
    if (Math.abs(window.scrollY - y0) > 40 && !band) root.dataset.viewTxQuick = '';
    done = out && typeof out.then === 'function' ? out.then(finish) : finish(out);
    if (R) txpCur = pv;
    return done;
  };
  // (the switches where the old picture will show them, txSeenAt: the page is laid out now)
  const seen = txSeenRects();
  let vt;
  if (R){ txpAt('svt', R); R.vt = true; }
  const svt0 = performance.now();
  try { vt = document.startViewTransition(run); }
  catch (e){ try { run(); } finally { segThaw(); mxClear(); clear(); } return; }
  const tx = viewTx = mxOwner = { vt, run, press: opts.pressEl, seen };
  let bandAnims = [];
  // (its first moving frame: a slide held goes on, segThaw, and the new view shows, the
  // switches where it has them, from the frame after ready, txSeenAt; a transition skipped
  // shows the new view in the next frame too)
  const shown = () => { segThaw(); requestAnimationFrame(() => { tx.shown = performance.now(); }); };
  // (the wait is counted without the redraw itself: that is judged on its own, by txNote,
  // the same with or without a transition, and a costly redraw (Talks) would otherwise
  // cost the next change (back to Sessions) its morph)
  vt.ready.then(() => {
    shown();
    // (the screen stood still from svt0 to now; the browser's pictures in it, what Fade
    // saves: Morph's own cost, for its step down, vxPause)
    vxPause(oldMs + (ours1 ? performance.now() - ours1 : 0));
    const named = mxNamed.length;
    const ta = R ? txpAt('ready', R) : 0;
    if (R){ R.named = named; txpFrame(R, 'raf1'); }
    mx.animate();
    if (R) txpAdd('animate', ta, R);
    if (sh) tbShiftStart(sh);
    if (band) bandAnims = txBandAnim(kind, rect);
    txWatch(vt, t + redraw, (freeze, jank) => {
      if (pr) txPairNote(pr, opts.level, freeze, jank);
      if (log) txDbgEnd(log, { redraw, after, freeze, jank, named, mx: Object.entries(mxStat).map(([k, x]) => k + '=' + x).join(' '), plan: mxPlan });
    }, opts.pair === 'orient');
  }, () => { shown(); if (sh) tbShiftStart(sh, true); if (log) txDbgEnd(log, { redraw, skipped: true }); if (R){ R.skipped = true; txpAt('ready', R); } });
  vt.updateCallbackDone.catch(e => console.error(e));
  vt.finished.catch(() => {}).then(() => {
    if (R){ txpAt('finished', R); txpEnd(R); }
    if (viewTx === tx) viewTx = null;
    mx.done();
    for (const a of bandAnims.splice(0)) a.cancel();
    if (mxOwner === tx){ mxOwner = null; mxClear(); }
    if (!viewTx || !viewTx.vt) clear();
  });
}
// ---- View changes: Morph, Fade or Instant (Display options, display.vx) ----
// The policy over everything below. Morph (the default): view transitions, with their
// shared-element morphs and the guards' and pairs' levels under them (txGuards); the screen
// stands still while the browser takes its two pictures. Fade: no pictures at all; the new
// view is drawn in place and fades in, #main's opacity alone (viewEnter), the toolbar going
// to its new height and parts (tbShift), the selection sliding on the compositor all the
// while. Instant: drawn in place, nothing of the view moves (the selection may still slide).
// Reduced motion makes every tier Instant. (In-place changes of the morph-only kinds, mx,
// without a pair (a removal, Undo) take no fade, only their redraw; the details dialog, dlg,
// opens and closes by its own transition.)
// While the reader has chosen none, Morph steps down by itself on a device too slow for it:
// to Fade once a morph's pause for its pictures is over VX_PAUSE[0] in two of the last three
// (a slow phone can take turns, one way quick, the other slow), or over VX_PAUSE[1] once;
// the visit's first morph, drawn from cold, is not counted. The pause counted is the
// browser's alone (txStart: startViewTransition to the update callback, the old picture,
// plus the end of our update to ready, the new one), not our redraw, place keeping and
// scans between them, which Fade does too (r48: they were 45-60% of the whole pause).
// From Fade to Instant after two redraws in a row over VX_REDRAW. The step is kept on this
// device for VX_KEEP (localStorage VX_KEY, with the measure's version, VX_V: one taken by an
// older measure is forgotten once), so a slow phone starts in Fade on its next visit;
// choosing a tier, or Reset, forgets it.
const VX_TIERS = ['morph', 'fade', 'instant'], VX_KEY = 'aip2026-vx-auto';
const VX_PAUSE = [180, 300], VX_REDRAW = 500, VX_KEEP = 7 * 864e5, VX_V = 2;
let vxAuto = (() => {
  try {
    const a = JSON.parse(localStorage.getItem(VX_KEY) || 'null');
    // (r48: a step down by the old measure, which counted our redraw, is dropped: a fast
    // device stepped down by it gets Morph back, and steps down again only by the new one)
    if (a && a.v !== VX_V){ localStorage.removeItem(VX_KEY); return null; }
    return a && (a.tier === 'fade' || a.tier === 'instant') && Date.now() - a.at < VX_KEEP && Date.now() >= a.at ? a : null;
  } catch (e){ return null; }
})();
let vxRun = [], vxSlowN = 0, vxN = 0;
// (the tier chosen, or stepped to, or Morph: what the Display options show)
const vxChosen = () => display.vx || (vxAuto ? vxAuto.tier : 'morph');
const vxTier = () => motionReduced() ? 'instant' : vxChosen();
function vxStep(tier, ms, why){
  vxAuto = { tier, ms: Math.round(ms), why, at: Date.now(), v: VX_V };
  vxRun = []; vxSlowN = 0;
  try { localStorage.setItem(VX_KEY, JSON.stringify(vxAuto)); } catch (e) {}
  if (TX_DEBUG) console.log(`[tx] view changes step down to ${tier}: ${why} ${Math.round(ms)}ms`);
}
function vxForget(){
  vxAuto = null;
  vxRun = []; vxSlowN = 0;
  try { localStorage.removeItem(VX_KEY); } catch (e) {}
}
// (a morph's pause for its pictures, ms; each counts only while Morph is the page's own
// choice, and the visit's first not at all)
function vxPause(ms){
  if (display.vx || vxTier() !== 'morph') return;
  if (!vxN++) return;
  vxRun = [...vxRun.slice(-2), ms];
  const over = vxRun.filter(x => x > VX_PAUSE[0]);
  if (over.length >= 2) vxStep('fade', Math.max(...over), 'pause');
  else if (ms > VX_PAUSE[1]) vxStep('fade', ms, 'pause');
}
// (a fade's redraw, ms)
function vxRedraw(ms){
  if (display.vx || vxTier() !== 'fade') return;
  vxSlowN = ms > VX_REDRAW ? vxSlowN + 1 : 0;
  if (vxSlowN >= 2) vxStep('instant', ms, 'redraw');
}
// The guards, in one place: what a change gets (its kind, with no morph: opts.plain, or a
// lighter one: opts.lite), or no snapshot at all (none; enter: the short fade instead),
// and why.
// - A reversible change (opts.pair, with opts.dir 'in' or 'out': Sessions <-> Talks, All
//   week <-> a day, Show full sessions) gets its pair's
//   level, the same both ways, never one set by whatever ran just before it (txPairRec):
//   a full morph, a lighter one (half the names) or a plain cross-fade (All week <-> a
//   day still grows or shrinks); never nothing.
// - Any other change: a view slow to draw (going to one: opts.to, or leaving one: also,
//   pageHeavy) gets no snapshot, only the short fade (a morph-only change on a page that
//   is not a long list: a plain cross-fade). Quick succession (another change under
//   450ms ago) or slow redraws: no morph, and for the morph-only kinds (expand, dialog)
//   no transition at all. Recent changes slow to show their first frame, or janky while
//   they moved: no morph (a morph-only change cross-fades instead), until changes run
//   smoothly again (those readings fade with time: txAged).
function txGuards(kind, opts, t){
  const o = { ...opts }, why = [], v = {};
  let none = false, enter = false;
  // (Fade and Instant: no snapshot; Fade fades the new view in, but for an in-place change
  // of the morph-only kind and the details dialog)
  const tier = vxTier();
  if (tier !== 'morph') return { kind, opts: o, none: true, enter: tier === 'fade' && kind !== 'dlg' && (kind !== 'mx' || !!o.pair), tier, why: ['view changes: ' + tier], v };
  // The week overview and phone Talks mode create many separate pictures with
  // little visible correspondence. In Auto, fade the live calendar instead of pausing
  // to capture both screens. Selecting Morph explicitly keeps the bounded morph.
  if (o.pair === 'orient' && !display.vx &&
      (state.day === 'all' || (PHONE_MQ.matches && state.scope === 'program' && state.programTalks))){
    return { kind, opts: o, none: true, enter: true, why: ['dense calendar'], v };
  }
  const plain = w => { why.push(w); o.plain = true; if (kind === 'mx') kind = 'xf'; };
  if (o.pair){
    const p = txPairRec(o), lv = txPairLevel(o, p);
    Object.assign(v, { level: lv }, p.last || {});
    o.level = lv;
    // (List <-> Calendar at level 0: no snapshot at all, as below for a heavy view; the
    // new layout is drawn at once, in its place, and fades in)
    if (lv === 0 && TX_PAIR_NOSNAP.has(o.pair)){ why.push('pair level 0: ' + p.why); return { kind, opts: o, none: true, enter: true, why, v, pr: p }; }
    if (lv === 0) plain('pair level 0: ' + p.why);
    else if (lv === 1){ o.lite = true; why.push('pair level 1: ' + p.why); }
    return { kind, opts: o, none, enter, why, v };
  }
  const slow = txSlowNow(t), busy = t - txLast < 450 || slow >= 2;
  const fz = txAged(txFreeze, t), jk = txAged(txJank, t), ph = pageHeavy();
  const heavy = kind !== 'dlg' && ((o.to !== undefined && [o.to, ...(o.also || [])].some(txHeavy)) || ph);
  Object.assign(v, { guess: o.to !== undefined ? txGuess(o.to) : null, freeze: fz, jank: jk, slow, since: Math.min(t - txLast, 99999) });
  if (heavy && kind === 'mx' && !ph && !busy) plain('heavy');
  else if (heavy || busy){
    if (heavy || kind === 'mx' || kind === 'dlg' || slow >= 3){
      none = true; enter = heavy && kind !== 'mx';
      why.push(heavy ? (ph ? 'page heavy' : 'heavy') : slow >= 3 ? 'slow redraws' : 'busy');
      return { kind, opts: o, none, enter, why, v };
    }
    o.plain = true; why.push(slow >= 2 ? 'slow redraws' : 'busy');
  }
  if (kind !== 'dlg' && (fz > TX_FREEZE || jk > TX_JANK)) plain(fz > TX_FREEZE ? 'first frame>' + TX_FREEZE : 'worst frame>' + TX_JANK);
  return { kind, opts: o, none, enter, why, v };
}
// Each transition's wait for its first moving frame (txFreeze) and its slowest frame
// while it moves (txJank); each later one halves what an earlier one left, and so does
// each second that passes without one (txAged). `done(freeze, jank)` gets this one's own.
const TX_FREEZE = 150, TX_JANK = 50;
let txFreeze = 0, txJank = 0, txSeen = -1e9;
const txAged = (x, t) => x * 0.5 ** Math.max(0, (t - txSeen) / 1000);
// (the slowest frame is read from the browser's long animation frames (those over 50ms)
// where it reports them, so watching asks for no frame of its own: a transition that runs
// on the compositor alone leaves the page's main thread idle; elsewhere, by a frame loop)
const TX_LOAF = (() => { try { return PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'); } catch (e){ return false; } })();
function txWatch(vt, t, done, orientation = false){
  const t1 = performance.now();
  let last = t1, worst = 0, on = true, obs = null;
  const freeze = t1 - t;
  txFreeze = Math.max(freeze, txAged(txFreeze, t1) / 2);
  txSeen = t1;
  // (a frame that began before the transition's first moving one is its wait, not a jank)
  const take = es => { for (const e of es) if (e.startTime >= t1 - 1) worst = Math.max(worst, e.duration); };
  if (TX_LOAF){
    try { obs = new PerformanceObserver(l => { if (on) take(l.getEntries()); }); obs.observe({ type: 'long-animation-frame' }); }
    catch (e){ obs = null; }
  }
  if (!obs || orientation){
    // LoAF only reports frames >=50ms. For orientation, also sample frame gaps
    // under that threshold; the first callback merely establishes the clock.
    let frame = null;
    const tick = now => {
      if (!on) return;
      if (!orientation || frame !== null) worst = Math.max(worst, now - (orientation ? frame : last));
      frame = last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  vt.finished.catch(() => {}).then(() => {
    if (obs){ take(obs.takeRecords()); obs.disconnect(); }
    on = false;
    const now = performance.now();
    txJank = Math.max(worst, txAged(txJank, now) / 2);
    txSeen = now;
    if (done) done(freeze, worst);
  });
}
// Reversible changes each keep one level for both ways (by what changes and the view it
// changes in): 2, a full morph; 1, half the names; 0, a plain cross-fade. The first one
// starts from the redraw expected (the slower way's, guessed: txGuess for the view it
// goes to, the last redraw of this one for the way back): over TX_PAIR_LITE, 1, over
// TX_PAIR_SLOW, 0. After each, one step down when its first moving frame came over
// TX_PAIR_DOWN[0] after the redraw, or a frame took over TX_PAIR_DOWN[1] while it
// moved; one step up when both were well within (TX_FREEZE, TX_JANK) twice in a row.
// Whichever way comes next gets the level that leaves, so the two ways never take turns.
// Some never go below a floor (TX_PAIR_FLOOR): Sessions <-> Talks and My agenda's Show
// full sessions always fold and unfold, if lighter, since a cross-fade there shows
// nothing of what changed.
// Orientation starts lighter on phones in Auto and caps independent snapshots
// even at full detail. It has a tighter frame budget than other pairs.
// Explicit Morph keeps at least the light version; Auto can fall back to a fade.
// Full program <-> My agenda in the calendar ('scope'), List <-> Calendar ('layout') and a
// change of the streams shown ('filter') are held to the same rules: their items move on the
// compositor whatever the two views cost to draw (TX_OWN), and the page is redrawn either
// way, morph or not.
// (A level 0 without a snapshot steps back up to 1 after two redraws in a row within
// TX_PLAIN_UP.)
const TX_PAIR_LITE = 180, TX_PAIR_SLOW = 900, TX_PAIR_DOWN = [600, 125], TX_PAIR_FLOOR = { level: 1, full: 1 }, TX_PLAIN_UP = 120;
// (the pairs whose level 0 takes no snapshot at all: drawn at once, in place, faded in)
const TX_PAIR_NOSNAP = new Set(['layout', 'orient', 'scope', 'filter']);
// Horizontal <-> Vertical: [first moving frame after the redraw, worst frame while it moves]
const TX_ORI_DOWN = [120, 42], TX_OWN_DOWN = [400, 250];
// Pairs that measure the morph overhead separately from the redraw.
const TX_OWN = new Set(['orient', 'scope', 'layout', 'filter']);
// Orientation in Auto, some phone switches, and scope changes on the list may
// skip snapshots entirely. Explicit orientation Morph never drops below light.
const txPairFloor = p => p.pair === 'orient' ? (display.vx === 'morph' ? 1 : 0) : TX_OWN.has(p.pair) ? (PHONE_MQ.matches || p.any0 ? 0 : 1) : TX_PAIR_FLOOR[p.pair] || 0;
const txPairs = new Map();
// (List <-> Calendar changes the layout itself: its record is the view's but for that,
// so both ways share it)
// (and Horizontal <-> Vertical the orientation itself: by the view and its level; Full
// program <-> My agenda the view itself: by the list, or the calendar it shows, a day or
// the week, in its orientation; the streams shown, by the view)
const txPairKey = o => (o.pair === 'layout' ? [o.pair, state.scope, state.day === 'all' ? 'all' : 'day', state.orient, !!state.programTalks]
  : o.pair === 'orient' ? [o.pair, state.scope, state.day === 'all' ? 'all' : 'day', !!state.programTalks && state.day !== 'all']
  : o.pair === 'scope' ? [o.pair, state.layout, state.day === 'all' ? 'all' : 'day', state.orient]
  : o.pair === 'filter' ? [o.pair, state.scope, state.layout, state.day === 'all' ? 'all' : 'day', state.orient, !!state.programTalks && state.day !== 'all']
  : [o.pair, state.scope, state.layout, state.orient]).join('|');
function txPairRec(o){
  const k = txPairKey(o);
  if (!txPairs.has(k)) txPairs.set(k, { pair: o.pair, level: null, why: '', last: null, any0: o.pair === 'scope' && state.layout === 'list' });
  return txPairs.get(k);
}
function txPairLevel(o, p){
  if (p.level !== null) return p.pair === 'orient' ? Math.max(txPairFloor(p), p.level) : p.level;
  // (Horizontal <-> Vertical redraws as much either way, morph or not: only what the
  // morph adds counts, as it is measured)
  if (TX_OWN.has(o.pair)){
    const light = o.pair === 'orient' && !display.vx && (PHONE_MQ.matches || state.day === 'all' || state.programTalks);
    p.why = light ? 'bounded phone morph' : '';
    return p.level = light ? 1 : 2;
  }
  const here = txCost.has(txKey()) ? txCost.get(txKey()) : txAvg, cost = Math.max(txGuess(o.to), here);
  p.why = 'redraw ' + Math.round(cost) + 'ms expected';
  return p.level = Math.max(TX_PAIR_FLOOR[p.pair] || 0, cost > TX_PAIR_SLOW ? 0 : cost > TX_PAIR_LITE ? 1 : 2);
}
function txPairNote(p, lv, freeze, jank){
  p.last = { freeze, jank };
  let down = freeze > TX_PAIR_DOWN[0] || jank > TX_PAIR_DOWN[1];
  // A step down on two consecutive slow changes, or one severe stall.
  const [freezeLimit, frameLimit] = p.pair === 'orient' ? TX_ORI_DOWN : TX_OWN_DOWN;
  if (TX_OWN.has(p.pair)){
    const bad = freeze > freezeLimit || jank > frameLimit;
    p.bad = bad ? (p.bad || 0) + 1 : 0;
    down = p.bad >= 2 || freeze > 2 * freezeLimit || jank > 2 * frameLimit;
    if (down) p.bad = 0;
  }
  // (smooth: within TX_FREEZE and TX_JANK; Horizontal <-> Vertical, within half its own)
  const smooth = TX_OWN.has(p.pair) ? freeze < freezeLimit / 2 && jank <= frameLimit / 2 : freeze < TX_FREEZE && jank <= TX_JANK;
  p.ok = !down && smooth ? (p.ok || 0) + 1 : 0;
  const up = p.ok >= 2;   // (twice in a row, so it does not flip back and forth)
  if (up) p.ok = 0;
  p.level = down ? Math.max(txPairFloor(p), lv - 1) : up ? Math.min(2, lv + 1) : lv;
  if (p.level !== lv){ p.why = p.step = (down ? `slow at level ${lv}: ` : `smooth at level ${lv}: `) + `first frame +${Math.round(freeze)}ms, worst frame ${Math.round(jank)}ms`; }
}
// (a pair's change made with no snapshot (at level 0, on a phone: TX_PAIR_NOSNAP): two
// quick redraws in a row lift its own level back to 1)
function txPairPlain(p, ms){
  if (p.level !== 0) return;
  p.ok = ms <= TX_PLAIN_UP ? (p.ok || 0) + 1 : 0;
  if (p.ok >= 2){ p.ok = 0; p.level = 1; p.last = null; p.why = p.step = `quick at level 0: redraw ${Math.round(ms)}ms`; }
}
// ?txdebug=1 in the address: each change's decision (the kind asked for and the kind
// given, the guards' readings, why it was toned down) and, once it has moved, its redraw,
// wait for the first moving frame and worst frame, in the console (and window.__txlog).
const TX_DEBUG = /[?&]txdebug=1(&|$)/.test(location.search);
let txDbgN = 0;
function txDbg(kind, g, opts, t){
  if (!TX_DEBUG) return null;
  const r = { n: ++txDbgN, at: Math.round(t), asked: kind, kind: g.none ? 'none' : g.kind, pair: opts.pair ? opts.pair + ':' + opts.dir : '',
    level: g.none ? (g.enter ? 'fade only' : 'instant') : g.opts.plain ? 'plain' : g.opts.lite ? 'lite' : 'full', why: g.why.join(', '),
    v: Object.fromEntries(Object.entries(g.v).filter(([, x]) => x !== null).map(([k, x]) => [k, Math.round(x)])) };
  (window.__txlog = window.__txlog || []).push(r);
  return r;
}
function txDbgEnd(r, m){
  for (const [k, x] of Object.entries(m)) r[k] = typeof x === 'number' ? Math.round(x) : x;
  const vals = Object.entries(r.v).map(([k, x]) => k + '=' + x).join(' ');
  console.log(`[tx] #${r.n} ${r.asked}${r.kind !== r.asked ? '->' + r.kind : ''} ${r.level}${r.pair ? ' (' + r.pair + ')' : ''}${r.why ? ' because ' + r.why : ''} | ${vals}`
    + (r.redraw !== undefined ? ` | redraw ${r.redraw}ms` + (r.after ? ` (+${r.after}ms after)` : '') : '') + (r.freeze !== undefined ? `, first frame +${r.freeze}ms, worst frame ${r.jank}ms, ${r.named} named` : '') + (r.mx ? ' | ' + r.mx : '') + (r.skipped ? ', skipped' : ''));
}
// The cheap way in for a new view (no snapshot): the main area comes up from half
// faded, quickly; the old one stays on screen while the new one is drawn. `dir`: 'in'
// (a day out of the week) or 'out' (back to the week) zooms it a little, in or out,
// about the middle of the screen.
function viewEnter(dir){
  const main = document.getElementById('main');
  if (!main.animate) return;
  const s = dir === 'in' ? .96 : dir === 'out' ? 1.04 : 1;
  const o = `50% ${Math.round(Math.max(0, innerHeight / 2 - main.getBoundingClientRect().top))}px`;
  main.animate(s === 1 ? [{ opacity: .4 }, { opacity: 1 }] : [{ opacity: .4, scale: s, transformOrigin: o }, { opacity: 1, scale: 1, transformOrigin: o }],
    { duration: (s === 1 ? MO_S : MO_L) * motionK(), easing: EASE });
}
// All week <-> a day in the calendar ('dayin', 'dayout'): the day grows out of its row
// (Horizontal) or column (Vertical) in the week until it fills the screen, over the week
// as that fades; going back, it shrinks into its place in the week as the week comes up
// under it. Its sessions move between their bars or cards and their week blocks
// (mxBegin, opts.band). Fast's 300ms, times the speed setting.
const TX_DAY_MS = 300;
// Its options, going to `day` (All week: 'all') from the day or week shown; `from` the
// day it leaves (by default, the one shown). (enter: a browser without view transitions
// zooms the new view in or out a little, viewEnter)
const txDayOpts = (day, o = {}, from = state.day) => ({ to: { day }, pair: 'day', dir: day === 'all' ? 'out' : 'in', band: day === 'all' ? from : day, reshape: true, enter: day === 'all' ? 'out' : 'in', ...o });
// A list's (it zooms: 'zoom', 'zoomout')
const txListDayOpts = (day, o = {}) => ({ to: { day }, pair: 'day', dir: day === 'all' ? 'out' : 'in', enter: day === 'all' ? 'out' : 'in', ...o });
// The day's row or column in the week overview, on screen: the part the week's scroller
// shows (a column with its head), kept on the screen (a row below it: a strip along its
// bottom edge, above it: along its top).
function txBandRect(di){
  const main = document.getElementById('agenda'), col = main.querySelector(`.week-col[data-day="${di}"]`);
  if (!col) return null;
  const ov = col.closest('.week-ov'), sc = ov.querySelector('.week-sc'), head = ov.querySelector(`.week-dayh[data-week-day="${di}"]`);
  const r = (ov.classList.contains('week-h') ? col.closest('.week-row') : col).getBoundingClientRect();
  let { left, right, top, bottom } = r;
  if (head && !ov.classList.contains('week-h')) top = Math.min(top, head.getBoundingClientRect().top);
  if (sc){ const c = sc.getBoundingClientRect(); left = Math.max(left, c.left); right = Math.min(right, c.right); }
  const vw = innerWidth, vh = innerHeight, m = Math.min(48, vh / 8);
  if (right - left < 8){ left = Math.max(0, Math.min(left, vw - 8)); right = left + 8; }
  top = Math.max(0, Math.min(top, vh - m));
  bottom = Math.min(vh, Math.max(bottom, top + m));
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}
function txBandAnim(kind, r){
  const root = document.documentElement, k = motionK(), vw = innerWidth, vh = innerHeight, live = [];
  const go = (part, frames, o = {}) => {
    try { live.push(root.animate(frames, { duration: TX_DAY_MS * k, easing: EASE_EM, fill: 'both', ...o, pseudoElement: `::view-transition-${part}(root)` })); } catch (e) {}
  };
  // (the whole screen's corners are rounded a tenth of a pixel, never 0: a clip whose two
  // ends are not both rounded runs on the main thread)
  const band = r && `inset(${r.top.toFixed(1)}px ${(vw - r.right).toFixed(1)}px ${(vh - r.bottom).toFixed(1)}px ${r.left.toFixed(1)}px round 8px)`, all = 'inset(0px 0px 0px 0px round 0.1px)';
  if (kind === 'dayin'){
    if (band) go('new', [{ clipPath: band }, { clipPath: all }]);
    go('new', [{ opacity: 0 }, { opacity: 1 }], { duration: MO_S * k, easing: EASE });
    go('old', [{ opacity: 1 }, { opacity: 0 }], { easing: 'cubic-bezier(.4,0,1,1)' });
  } else {
    if (band) go('old', [{ clipPath: all }, { clipPath: band }]);
    // (gone by the time it is down to its row or column, where the week's own shows)
    go('old', [{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: 0, offset: .7 }, { opacity: 0 }], { easing: 'linear' });
    go('new', [{ opacity: 0 }, { opacity: 1 }], { duration: MO_L * k, easing: EASE });
  }
  return live;
}
// A redraw over 250ms counts as slow (after two in a row, changes stop animating, for
// two seconds); a quick one earns back trust. Each view's last redraw time is kept too
// (by txKey), so going to a view known (or guessed) to take over TX_HEAVY to draw is not
// animated.
const TX_HEAVY = 90;
const txCost = new Map(), txCostHit = new Map();
let txAvg = 0, txSlowAt = -1e9;
// (All week shows sessions either way: Talks is kept for the days)
const txKey = (to = {}) => { const v = { ...state, ...to }; return [v.scope, v.layout, v.day === 'all' ? 'all' : 'day', v.orient, v.programTalks && v.day !== 'all'].join('|'); };
const txSlowNow = t => t - txSlowAt > 2000 ? 0 : txSlow;
function txNote(ms, to){
  const t = performance.now();
  const hit = !!(typeof renderCalendar === 'function' && renderCalendar.lastHit);
  if (typeof renderCalendar === 'function') renderCalendar.lastHit = false;
  txSlow = txSlowNow(t);
  txSlow = ms > 250 ? txSlow + 1 : ms < 120 ? Math.max(0, txSlow - 1) : txSlow;
  if (ms > 250) txSlowAt = t;
  txAvg = txAvg ? txAvg * .6 + ms * .4 : ms;
  if (to !== undefined) (hit ? txCostHit : txCost).set(txKey(), ms);
}
// A view's redraw time: as last time, or for one not drawn yet, guessed from this one's
// (on this device), half as long again when a calendar day turns its sessions into
// talks, and for All week from a day, as many times as it has the day's sessions (up to
// twice: the first All week is drawn from cold, and its first change is the one the
// guess sets the level of).
function txGuess(to){
  const k = txKey(to);
  if (typeof calCacheHas === 'function' && calCacheHas(to) && txCostHit.has(k)) return txCostHit.get(k);
  if (txCost.has(k)) return txCost.get(k);
  const v = { ...state, ...to };
  let m = v.programTalks && !state.programTalks && v.layout === 'calendar' && v.day !== 'all' ? 1.5 : 1;
  if (v.day === 'all' && state.day !== 'all' && v.scope === 'program'){
    const n = programCounts();
    m = Math.min(2, Math.max(1, n.reduce((a, b) => a + b, 0) / Math.max(1, n[state.day] || 0)));
  }
  return (txCost.has(txKey()) ? txCost.get(txKey()) : txAvg) * m;
}
// Slow to draw: a guessed redraw over TX_HEAVY, the people list, or a list of more than
// ~150 sessions or saved items (the Full program's whole week).
function txHeavy(to){
  const v = { ...state, ...to };
  if (txGuess(to) > TX_HEAVY || v.scope === 'participants') return true;
  if (v.layout !== 'list') return false;
  if (v.scope === 'agenda') return agendaSaved().filter(it => v.day === 'all' || it.di === v.day).length > 150;
  const n = programCounts();
  return (v.day === 'all' ? n.reduce((a, b) => a + b, 0) : n[v.day]) > 150;
}
// The page as it is now: a long list (or the people), which a snapshot (and the morph's
// measuring) would hold up.
function pageHeavy(){
  const ag = document.getElementById('agenda'), bl = document.getElementById('builderList');
  return state.scope === 'participants' || (!ag.hidden && ag.getElementsByClassName('card').length > 150) || (!bl.hidden && bl.getElementsByTagName('li').length > 150);
}
// The pressed button shows first; `go` runs in the next task, after that frame is painted
// (no busy cursor: a class on the root restyles the whole page, which on a slow phone
// costs as much as the frame itself). A click or key meanwhile applies the change at
// once (`now`, unanimated); Back, Forward or a new address drops it.
function txPending(press, go, now, freeze = true, lead = false){
  // (a record of its own, but for withTransition's, just made)
  const R = !TXP ? null : txpLive(txpCur) && txpCur.press === undefined && performance.now() - txpCur.at < 100 ? txpCur : txpBegin('pending', { own: true });
  if (R){ txpAt('press', R); Object.defineProperty(R, 'g', { value: press.parentElement, configurable: true }); }
  if (!press.parentElement){ go(); if (R && R.own) txpFrame(R, 'raf1', true); return; }   // (a button a redraw has since replaced)
  const g = press.parentElement, btns = [...g.querySelectorAll('[aria-pressed]')], was = btns.map(b => b.getAttribute('aria-pressed'));
  const spec = g._segSpec && g._segSpec.on === press ? g._segSpec : null;
  if (g._segSpec) segSpecClear(g, false);
  if (R && spec && R.pill === undefined){ R.pill = spec.t0; if (spec.pillRaf !== undefined) R.pillRaf = spec.pillRaf; }
  const paint = on => btns.forEach((b, i) => { const p = on ? b === press : was[i] === 'true'; b.setAttribute('aria-pressed', p); if (b.classList.contains('daytab')) b.classList.toggle('on', p); });
  paint(true);
  let ran = false;
  const end = () => {
    ran = true;
    if (viewTx === tx) viewTx = null;
  };
  // (slide: the selection slides at the press, never held for the new view, segPlace)
  const tx = viewTx = { run: () => { if (!ran){ end(); if (R){ R.settled = true; txpCur = R; } now(); if (R) txpFrame(R, 'raf1', true); } }, vt: null, slide: true, freeze, group: g, press,
    drop: e => { if (!ran){ end(); if (R){ R.dropped = true; txpEnd(R); } segDefer(g, e); paint(false); } } };
  requestAnimationFrame(ts => {
    if (R){ txpAt('pressRaf', R); R.pressRafTs = ts; }
    const run = () => setTimeout(() => { if (!ran){ end(); if (R) txpCur = R; go(); if (R && R.own) txpFrame(R, 'raf1', true); } });
    // (lead: two frames on, withTransition)
    if (lead) requestAnimationFrame(() => requestAnimationFrame(run)); else run();
  });
}
const SCOPE_ORDER = ['program', 'agenda', 'participants'];

let shownScope = null; // the scope showView last drew (readHash may already have moved state.scope)
// (tb: the caller measures the toolbar right after, syncToolbarHeight: its height for the
// new view may be set on the root before the view is drawn, tbPredict)
function showView(layout, scope, tb = false){
  const scopeWas = shownScope;
  shownScope = scope;
  state.layout = layout;
  state.scope = scope;
  // The Participants view keeps the layout for when you return; it has none.
  const people = scope === 'participants';
  const calendar = layout === 'calendar' && !people;
  const personal = scope === 'agenda';
  const agendaList = personal && !calendar;
  document.body.classList.toggle('favourites-calendar', personal && calendar);
  document.body.classList.toggle('participants-view', people);
  // a calendar uses the full width, and the header and toolbar line up with it
  document.body.classList.toggle('wide-view', calendar);
  document.getElementById('main').setAttribute('aria-label', people ? 'Participants' : personal ? 'My agenda' : 'Full program');
  for (const button of document.querySelectorAll('[data-scope]')){
    button.setAttribute('aria-pressed', button.dataset.scope === scope);
  }
  for (const button of document.querySelectorAll('[data-layout]')){
    button.setAttribute('aria-pressed', button.dataset.layout === layout);
  }
  document.getElementById('agenda').hidden = agendaList || people;
  document.getElementById('people').hidden = !people;
  document.getElementById('emptyNote').hidden = personal || calendar || people;
  document.getElementById('builder').hidden = !personal;
  document.getElementById('builderList').hidden = !agendaList;
  // the agenda list shows the result line only while its search or streams hide items
  document.querySelector('.result-row').hidden = agendaList;
  document.getElementById('expandAll').hidden = calendar || personal || people;
  document.getElementById('programLevel').hidden = !calendar || personal;
  document.getElementById('programOrient').hidden = !calendar;
  document.getElementById('parentOption').hidden = !calendar || !personal;
  document.getElementById('scheduleLayout').hidden = people;
  document.getElementById('daytabs').hidden = people;
  document.getElementById('filterMenu').hidden = people;
  // the program and My agenda each have their own streams: the open panel would show the other's
  if (people || scope !== scopeWas) setFilterOpen(false);
  filterPanel.classList.toggle('fp-agenda', personal);
  document.getElementById('grpill').hidden = personal || people;
  if (!personal) document.body.classList.remove('agenda-none');
  syncSearchBox();
  if (tb) tbPredict();
  rerender();
}

function afterStarChange(){
  saveStars();
  paintStarCount();
  if (state.scope === 'agenda') rerender();
}

// ---------- export helpers ----------
function icsEscape(s){ return (s||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r\n?|\n/g,'\\n'); }
function icsFold(line){
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const out = [];
  let chunk = '', bytes = 0;
  for (const char of line){
    const size = encoder.encode(char).length;
    if (bytes + size > 75){
      out.push(chunk);
      chunk = ' ';
      bytes = 1;
    }
    chunk += char;
    bytes += size;
  }
  out.push(chunk);
  return out.join('\r\n');
}
function toUTCStamp(date, time){
  // Congress runs on Australian Eastern Daylight Time (UTC+11) in December 2026
  const iso = date.includes('-') ? date : (date.slice(0,4) + '-' + date.slice(4,6) + '-' + date.slice(6));
  const dt = new Date(iso + 'T' + time + ':00+11:00');
  return dt.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
}
function exportClashes(items){
  markClashes(items);
  if (state.hideClashes) clearClashes(items);
}
function buildIcs(){
  const items = agendaItems();
  exportClashes(items);
  // A saved session is one event; the talks starred in it lead its description.
  const speakers = t => t.sp.map(p => p.n + (p.a ? ' (' + p.a + ')' : '')).join('; ');
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AIP Congress 2026 Program Explorer//EN','CALSCALE:GREGORIAN','X-WR-CALNAME:AIP Congress 2026 - My agenda'];
  items.forEach(it => {
    let desc = it.kind === 'talk' ? (it.t.d || '') : (it.s.desc || '');
    const chars = Array.from(desc);
    if (chars.length > 900) desc = chars.slice(0, 900).join('') + '…';
    const who = it.kind === 'talk' ? speakers(it.t) : (it.s.conv || []).join('; ');
    // a session with no Indico page (breaks, the Welcome Reception) carries the bare site
    // root: leave it out; a Congress event gives its note and official pages instead
    const url = indicoUrl(it.kind === 'talk' ? it.t.u : it.s.url);
    const official = it.kind === 'talk' ? '' : [it.s.info || '', ...(it.s.links || []).map(l => l.l + ': ' + l.u)].filter(Boolean).join('\n');
    const parent = it.kind === 'talk' ? 'Part of: ' + it.s.title : '';
    const word = it.s.cat === 'poster' ? 'posters' : 'talks';
    const starred = it.inner && it.inner.length ? `Saved ${word} in this session:\n` +
      it.inner.map(t => `★ ${t.s}–${t.e} ${t.t}${t.sp.length ? ' — ' + speakers(t) : ''}`).join('\n') : '';
    const clashLine = it.clashes.length ? 'Overlaps: ' + it.clashes.map(x => `${itemTitle(x)} (${x.start}–${x.end})`).join('; ') : '';
    const softLine = it.soft.length ? 'Possible clash, sessions overlap: ' + it.soft.map(x => `${itemTitle(x)} (${x.start}–${x.end})`).join('; ') : '';
    // the campus map for the room (LOCATION keeps the building and room as words)
    const maps = roomMaps(it.s.room).map(x => x.label + ': ' + x.url).join('\n');
    const body = [starred, who ? (it.kind === 'talk' ? 'Speakers: ' : 'Convened by: ') + who : '', clashLine, softLine, desc, official, parent, url, maps].filter(Boolean).join('\n\n');
    lines.push('BEGIN:VEVENT');
    lines.push(icsFold('UID:' + it.s.id + (it.t ? '-' + it.t.id : '') + '@aip2026-program'));
    lines.push('DTSTAMP:' + stamp);
    lines.push('DTSTART:' + toUTCStamp(it.d.date, it.start));
    lines.push('DTEND:' + toUTCStamp(it.d.date, it.end));
    lines.push(icsFold('SUMMARY:' + icsEscape(itemTitle(it))));
    lines.push(icsFold('DESCRIPTION:' + icsEscape(body)));
    lines.push(icsFold('LOCATION:' + icsEscape('Belinda Hutchinson Building, The University of Sydney' + (it.s.room && it.s.room !== 'Belinda Hutchinson Building' ? ' — ' + it.s.room : ''))));
    if (url) lines.push(icsFold('URL:' + url));
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
function agendaText(){
  const items = agendaItems();
  exportClashes(items);
  const cx = clashTally(items), cxs = clashTally(items, softOf);
  let out = 'AIP Congress 2026 — My agenda\n=============================\nAll times AEDT (Australia/Sydney)\n';
  const speakers = t => t.sp.map(p => p.n + (p.a ? ' (' + p.a + ')' : '')).join('; ');
  out += `${agendaCountText(items, false)}, about ${plannedHours(items).toFixed(1)} h` +
         (cx.groups ? `; ${clashWords(cx.groups, cx.items)}` : '; no clashes') + (cxs.groups ? `; ${softWords(cxs.groups, cxs.items)}, sessions overlap` : '') + '\n';
  DATA.days.forEach((d, di) => {
    const dayItems = items.filter(x => x.di === di);
    if (!dayItems.length) return;
    out += `\n${d.label} 2026\n${'-'.repeat(d.label.length + 5)}\n`;
    dayItems.forEach(it => {
      out += `  ${it.start}–${it.end}  ${itemTitle(it)}  [${kindLabel(it)}]\n`;
      const who = it.kind === 'talk' ? (speakers(it.t) || 'Speaker TBA') : (it.s.room || '');
      if (who) out += `             ${who}\n`;
      if (it.kind === 'talk') out += `             part of ${it.s.title}\n`;
      if (it.kind === 'talk' && it.s.room) out += `             ${it.s.room}\n`;
      (it.inner || []).forEach(t => out += `             ★ ${t.s}–${t.e}  ${t.t}${t.sp.length ? ' — ' + speakers(t) : ''}\n`);
      it.clashes.forEach(x => out += `             Clashes with “${itemTitle(x)}” (${x.start}–${x.end})\n`);
      it.soft.forEach(x => out += `             Possible clash with “${itemTitle(x)}” (${x.start}–${x.end}): sessions overlap\n`);
    });
  });
  out += '\nSource: official AIP Congress 2026 Indico timetable — https://indico.global/event/16926/timetable/\n';
  return out;
}
// Every Export action says what it did in the line under the bar, in place of what the
// last one said (and closes the last one's text box).
function exportSay(msg){
  document.getElementById('exportStatus').textContent = msg;
  document.getElementById('copyNote').hidden = true;
  document.getElementById('icsNote').hidden = true;
}
const agendaSize = () => countWord(agendaItems().length, 'item');
async function copyToClipboard(txt){
  const note = document.getElementById('copyNote');
  try {
    await navigator.clipboard.writeText(txt);
    exportSay(`Copied your agenda (${agendaSize()}) as text.`);
    toast('Agenda copied as text');
  } catch {
    const box = document.getElementById('copyBox');
    exportSay('Copying is blocked here: select the text below and copy it.');
    note.hidden = false;
    box.value = txt;
    box.focus();
    box.select();
  }
}
// A phone (or a Home Screen app, where a blob download is unreliable on iOS) hands the
// file to the share sheet, whose Calendar and Files take it; a desktop browser keeps the
// plain download. Cancelled: nothing said, and what an earlier press said (Saved…, Shared…)
// cleared, so it does not read as this one's. Refused otherwise: the download, then the text.
const ICS_NAME = 'aip-congress-2026-my-agenda.ics';
async function downloadIcs(){
  const txt = buildIcs();
  const n = (txt.match(/BEGIN:VEVENT/g) || []).length;
  let file = null;
  try {
    if (navigator.share && navigator.canShare && (standaloneApp() || matchMedia('(pointer: coarse)').matches)){
      file = new File([txt], ICS_NAME, { type: 'text/calendar' });
      if (!navigator.canShare({ files: [file] })) file = null;
    }
  } catch (e) { file = null; }
  if (file){
    try {
      // (no await before this: the share needs the press's own activation)
      await navigator.share({ files: [file], title: 'AIP Congress 2026 — My agenda' });
      exportSay(`Shared ${ICS_NAME} with ${n} event${n===1?'':'s'}.`);
      return;
    } catch (e) { if (e && e.name === 'AbortError'){ exportSay(''); return; } }
  }
  // (after a refused share the download may well not start either: the text stands open)
  let ok = true;
  try {
    const blob = new Blob([txt], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ICS_NAME;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch(e){ ok = false; }
  // (after a refused share, "Saved" may not be so: said as what to do if nothing came)
  exportSay(!ok ? 'The download didn’t start: copy the calendar text below.'
    : file ? `The share sheet didn’t open. If ${ICS_NAME} doesn’t download, copy the calendar text below.`
    : `Saved ${ICS_NAME} with ${n} event${n===1?'':'s'}. Open it to add them to your calendar.`);
  const note = document.getElementById('icsNote');
  note.hidden = false;
  note.open = !ok || !!file;
  document.getElementById('icsBox').value = txt;
}

function programCalendarItems(){
  const items = [], talks = state.programTalks && state.day !== 'all';   // (All week: sessions)
  DATA.days.forEach((d,di) => {
    for (const s of d.slots.filter(slotMatches)){
      if (talks && s.talks.length && s.cat !== 'poster'){
        for (const t of s.talks.filter(t => talkMatches(t,s))){
          items.push({di,d,s,t,kind:'talk',start:t.s,end:t.e,clashes:[]});
        }
      } else {
        items.push({di,d,s,t:null,kind:'session',start:s.start,end:s.end,clashes:[],
                    children:s.talks.filter(t => state.starred.has(t.id))});
      }
    }
  });
  return items.sort((a,b) => a.di-b.di || a.start.localeCompare(b.start));
}

// Program day view: the Horizontal | Vertical switch picks the timeline
// (hzDayView) or the stream columns (vtDayView). All week keeps the week table.
const PHONE_MQ = matchMedia('(max-width:720px)');
// The root's font size, remembered: getComputedStyle on the root recalculates whatever
// styles are out of date first, and the redraws ask for it (calCacheKey, listUnchanged)
// just after showView has changed the body's classes and the toolbar's hidden flags, so
// each view change paid for a style pass of the old view with the new classes, apart from
// the one the new view needs anyway. Only the text size (data-text) and print change it
// (applyDisplay sets the one; the print rules are not in force while scripts run), so it
// is read again when data-text is not what it was read with, and after a resize or a
// print, for anything else (a browser's own default size, changed with the page open, waits
// for one of those).
let remMemo = 0, remMemoK = null;
const remPx = () => {
  const de = document.documentElement, k = de.dataset.text || '';
  if (k !== remMemoK || !remMemo){ remMemo = parseFloat(getComputedStyle(de).fontSize) || 16; remMemoK = k; }
  return remMemo;
};
for (const t of ['resize', 'beforeprint', 'afterprint']) window.addEventListener(t, () => { remMemo = 0; }, true);
function programDaySlots(day){
  return day.slots.filter(slotMatches)
    .sort((a,b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.title.localeCompare(b.title));
}
function programDayGrid(day){
  return state.orient === 'v' ? vtDayView(day) : hzDayView(day);
}

// Horizontal day view: one wide canvas for the whole day (first start to last
// end) at a zoom in px per minute, scrolled natively sideways inside .hz-vp;
// the page does all the vertical scrolling. The hour ruler cannot stick to the
// page from inside a sideways scroller, so it sits outside it in a sticky head
// (.hz-top, under the page toolbar) and follows the canvas's scroll; lane
// labels stick to the left inside the scroller. The one range control, an
// overview minimap of the whole day with the visible window, lives in the same
// head: full size at the top of the view, a slim strip once the head is stuck.
// Zoom buttons (Fit day, 4 h, 2 h, 1 h) set the scale, Morning / Afternoon /
// Evening / Now scroll to those times, ctrl/cmd + wheel (trackpad pinch) zooms
// around the pointer. Zoom and scroll (each per day) are kept in
// memory. Groups collapse; a lane shows if it has anything that day. Sessions
// mode marks each talk start inside a bar (the talk on now in red); Talks mode
// splits bars into talks, with a zoom that keeps a 15-minute talk readable.
const HZ = { zoom: {}, left: {}, collapsed: new Set() };
const HZ_GROUPS = [
  { k:'plenary', name:'Plenary', ab:'Plenary', cats:['plenary'] },
  { k:'events', name:'Congress events', ab:'Events', cats:['events'] },
  { k:'aip', name:'AIP groups', ab:'AIP', cats:['aip'], split:'grp' },
  { k:'anzcop', name:'ANZCOP', ab:'ANZCOP', cats:['anzcop'] },
  { k:'commad', name:'COMMAD', ab:'COMMAD', cats:['commad'] },
  { k:'focus', name:'Focus', ab:'Focus', cats:['focus'] },
  { k:'poster', name:'Posters', ab:'Posters', cats:['poster'] },
  { k:'edu', name:'Education & PEG', ab:'Edu', cats:['edu'] },
  { k:'misc', name:'Forums, meetings, breaks', ab:'Other', cats:['special','business','social'], split:'cat' },
];
// short lane names for phones (whole words, never three-letter codes)
const HZ_CAT_AB = { edu:'Edu', events:'Events', special:'Forums', business:'Meetings', social:'Breaks' };
// the stream badge a bar or block shows when it is too narrow for its title
const dvCode = s => s.grp && s.grp !== 'Focus' ? s.grp : WEEK_AB[s.cat];
// a narrow break bar's badge: which break it is, so two in one lane read apart
const hzAb = s => { const t = s.cat === 'social' ? s.title : '', ab = /regist/i.test(t) ? 'Reg' : /tea\b/i.test(t) ? 'Tea' : /lunch/i.test(t) ? 'Lunch' : /breakfast/i.test(t) ? 'Bfast' : ''; return ab ? ` data-ab="${ab}"` : ''; };
// between the parts of a bar's meta line: a space (a comma to a screen reader)
const HZ_SEP = '<span class="hz-sep"><span class="visually-hidden">, </span></span>';
const HZ_ZOOMS = [['fit', 'Fit day'], [240, '4 h'], [120, '2 h'], [60, '1 h']];
const hzHM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
const hzDur = m => m >= 60 ? (Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + Math.round(m % 60) + ' min' : '')) : Math.round(m) + ' min';
const hzSmooth = () => motionReduced() ? 'instant' : 'smooth';
function hzBounds(slots){
  return [Math.floor(Math.min(...slots.map(s => toMin(s.start))) / 60) * 60,
          Math.ceil(Math.max(...slots.map(s => toMin(s.end))) / 60) * 60];
}
// Day views (Horizontal and Vertical) draw entries: the Full program's sessions that
// match the search and streams, or My agenda's saved items (agendaCalendarItems).
// An entry is { s, t (the talk of a saved talk item, else null), start, end, title,
// cat, star (in My agenda), and for My agenda: inner (ids of the talks starred inside
// a saved session), ctx (a session shown only for its starred talks), clash (what the
// item overlaps, empty when clash warnings are hidden), hits (ids of the talks that carry
// a search match in a saved session; the day views open the session on its talks) }.
const dvAgenda = () => state.scope === 'agenda';
function dayEntries(day, full){
  if (!dvAgenda()) return programDaySlots(day).map(s => ({ s, t:null, start:s.start, end:s.end, title:s.title, cat:s.cat, star:state.starred.has(s.id) }));
  const di = DATA.days.indexOf(day);
  return agendaCalendarItems(false, full).filter(it => it.di === di).map(it => ({
    s: it.s, t: it.t, start: it.start, end: it.end, as: it.as || it.start, ae: it.ae || it.end, at: it.ctx ? it.inner[0].t : undefined, title: itemTitle(it), cat: it.s.cat, star: !it.ctx, ctx: !!it.ctx,
    inner: new Set((it.inner || []).map(t => t.id)), clash: it.clashes, soft: it.soft || [],
    hits: new Set((it.hits || []).map(t => t.id)), // talks My agenda's search matched in a saved session
  }));
}
const dvTid = e => e.t ? e.t.id : '';
// My agenda with "Show full sessions": where each of the day's items sits with the option
// off (its lane or row there, from pack(entries) -> Map), as a function of an entry, so
// the packers (packLanes, hzPack) keep that order and a session drawn around a saved
// talk takes the talk's place; null when the option is off.
function dvOffRank(day, pack){
  if (!dvAgenda() || !document.getElementById('includeParents').checked) return null;
  const off = dayEntries(day, false), lane = pack(off), at = new Map();
  for (const e of off) at.set(e.t ? 't' + e.t.id : 's' + e.s.id, lane.get(e));
  const of = k => at.has(k) ? at.get(k) : Infinity;
  return e => e.t ? of('t' + e.t.id) : at.has('s' + e.s.id) ? at.get('s' + e.s.id) : Math.min(Infinity, ...[...e.inner].map(id => of('t' + id)));
}
// Entries counted as My agenda counts items (the tabs, the bar, the badge): a saved
// session with its saved talks is one, a saved talk on its own is one, and a session
// drawn only around saved talks (ctx) is not an item of its own: its talks are.
const entCount = ents => ents.reduce((n, e) => n + (e.ctx ? e.inner.size : 1), 0);
// My agenda's kind pill: a saved session (solid, its stream colour), a session shown only
// for its starred talks (dashed), or a talk / poster (outlined, with a speaker icon).
const dvKind = e => e.t ? `<span class="kind k-t">${e.s.cat === 'poster' ? 'Poster' : 'Talk'}</span>`
  : e.ctx ? '<span class="kind k-g">Session, not saved</span>' : '<span class="kind">Session</span>';
// My agenda's key under the day heading: the shapes the day uses, as drawn.
function dvKey(ents, inline = true){
  const has = f => ents.some(f), n = c => `<i class="ak-sw ${c}" aria-hidden="true"></i>`;
  // talks and posters carry their own pill (dvKind), so the key names the ones drawn
  const starred = e => e.t || e.inner.size, post = e => e.s.cat === 'poster';
  const tk = has(e => starred(e) && !post(e)), ps = has(e => starred(e) && post(e));
  const gw = has(e => e.ctx && !post(e)) ? (has(e => e.ctx && post(e)) ? 'talks and posters' : 'talks') : 'posters';
  const items = [
    has(e => !e.t && !e.ctx) ? `<li><span class="kind">Session</span> saved session</li>` : '',
    tk ? `<li><span class="kind k-t">Talk</span> saved talk</li>` : '',
    ps ? `<li><span class="kind k-t">Poster</span> saved poster</li>` : '',
    has(e => e.ctx) ? `<li><span class="kind k-g">Session, not saved</span> shown for your saved ${gw}</li>` : '',
    has(e => !e.t && e.inner.size && e.s.cat !== 'poster' && e.s.talks.length > e.inner.size) ? `<li>${n('ak-dim')} the session’s other talks</li>` : '',
    has(e => e.clash.length) ? `<li>${n('ak-cx')} ${agendaClashWords(state.day)}</li>` : '',
    has(e => e.soft.length) ? `<li>${n('ak-cxs')} ${agendaClashWords(state.day, true)}, sessions overlap</li>` : ''].join('');
  return `<ul class="ag-key${inline ? ' ak-inline' : ''}" aria-label="Key">${items}<li class="ak-note">Colours show the stream</li></ul>`;
}
// On a phone (or a short landscape screen) the key folds into a small Key button in the
// calendar's top-left corner, which opens it as a popover (dvKeyPlace puts it under the button).
const DV_KEY_BTN = '<button type="button" class="dv-keyb" popovertarget="dvKeyPop" aria-controls="dvKeyPop" aria-expanded="false" title="What the shapes mean">Key</button>';
const dvKeyPop = ents => `<div class="dv-keypop" id="dvKeyPop" popover>${dvKey(ents, false)}</div>`;
const DV_POPOVER = 'popover' in HTMLElement.prototype;
if (!DV_POPOVER) document.documentElement.classList.add('no-popover');
function dvKeyPlace(pop, btn){
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  pop.style.top = (r.bottom + 6 + h > innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : r.bottom + 6) + 'px';
}
document.addEventListener('toggle', e => {
  const pop = e.target;
  if (pop.id !== 'dvKeyPop') return;
  const btn = document.querySelector('#agenda .dv-keyb');
  if (!btn) return;
  btn.setAttribute('aria-expanded', e.newState === 'open');
  if (e.newState === 'open') dvKeyPlace(pop, btn);
}, true);
// A resize (a phone's toolbar folding away as the page scrolls, or turning the phone) keeps
// the key open under its button; it closes only when the button itself is gone (a wide screen).
window.addEventListener('resize', () => {
  const pop = DV_POPOVER && document.getElementById('dvKeyPop');
  if (!pop || !pop.matches(':popover-open')) return;
  const btn = document.querySelector('#agenda .dv-keyb');
  if (btn && btn.offsetWidth) dvKeyPlace(pop, btn); else pop.hidePopover();
});
const dvClashText = e => e.clash && e.clash.length ? 'Clashes with ' + e.clash.map(x => `${itemTitle(x)} (${x.start}–${x.end})${x.off ? ', hidden by your search or streams' : ''}`).join('; ') : '';
// a possible clash (its sessions overlap), said as the tooltips and accessible names say a clash
const dvSoftText = e => e.soft && e.soft.length ? 'Possible clash, sessions overlap: ' + e.soft.map(x => `${itemTitle(x)} (${x.start}–${x.end}${x.t ? `, in a session ${x.s.start}–${x.s.end}` : ''})${x.off ? ', hidden by your search or streams' : ''}`).join('; ') : '';
// Where saved items' sessions overlap for a possible clash: merged minute ranges.
function dvSoftSpans(ents){
  const iv = [];
  for (const e of ents) for (const x of e.soft || []){
    const a = Math.max(toMin(e.s.start), toMin(x.s.start)), b = Math.min(toMin(e.s.end), toMin(x.s.end));
    if (b > a) iv.push([a, b]);
  }
  iv.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [a, b] of iv){
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
// Where saved items overlap: merged [start, end] minute ranges, for the time axis.
function dvClashSpans(ents){
  const iv = [];
  for (const e of ents) for (const x of e.clash || []){
    const a = Math.max(toMin(e.start), toMin(x.start)), b = Math.min(toMin(e.end), toMin(x.end));
    if (b > a) iv.push([a, b]);
  }
  iv.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [a, b] of iv){
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
// My agenda's horizontal rows: items that overlap go on separate rows.
function dvTimeRows(ents){
  const rows = [];
  for (const e of ents){
    const a = toMin(e.start), b = toMin(e.end);
    // (free when nothing in the row overlaps, as hzPack: the items are in place order)
    let r = rows.find(x => x.items.every(o => toMin(o.end) <= a || b <= toMin(o.start)));
    if (!r){ r = { end: 0, items: [] }; rows.push(r); }
    r.end = Math.max(r.end, b); r.items.push(e);
  }
  return rows.map(r => r.items);
}
const hzKey = h => h.dataset.key || h.dataset.date;
// (one zoom per day, Sessions and Talks alike: a zoom picked in one stays for the other)
const hzZoomKey = key => key;
// Minutes across the viewport: the zoom the user picked, else the default
// (4 h on a desktop, 2 h on a phone; Talks mode zooms in until a 15-minute
// talk is 6rem wide on a phone, or wide enough for full talk text on a desktop).
function hzSpan(key, trackW, d0, d1){
  const z = HZ.zoom[hzZoomKey(key)];
  let span = z === 'fit' ? d1 - d0 : typeof z === 'number' ? z : PHONE_MQ.matches ? 120 : 240;
  return Math.max(20, Math.min(d1 - d0, span));
}
function hzPack(items, ppm, rank){
  const subs = [];
  // (with a rank, dvOffRank: in that order, each below every row it overlaps an item in)
  const order = rank ? items.map((it, i) => ({ it, i, r: rank(it) })).sort((p, q) => (p.r - q.r) || p.i - q.i) : items.map((it, i) => ({ it, i }));
  for (const { it, i } of order){
    const a = it.a, b = Math.max(it.b, a + 8 / ppm);
    const free = x => x.spans.every(([p, q]) => q <= a + 1e-6 || b <= p + 1e-6);
    let sub = rank ? subs[subs.reduce((k, x, j) => free(x) ? k : j + 1, 0)] : subs.find(free);
    if (!sub){ sub = { end: 0, items: [], spans: [], at: [] }; subs.push(sub); }
    sub.end = Math.max(sub.end, b); sub.spans.push([a, b]); sub.items.push(it); sub.at.push(i);
  }
  // each row's items in time order, as they read
  if (rank) for (const sub of subs){ const k = sub.at.map((i, j) => [i, sub.items[j]]).sort((p, q) => p[0] - q[0]); sub.items = k.map(x => x[1]); }
  return subs;
}
// Lanes for items that overlap, as the calendars pack them: clusters of items running at
// once, and in each the first lane free for the item's whole time, taking the items in
// the order given. That is by start time, or in My agenda by place: a saved talk's
// session drawn around it ("Show full sessions") takes the talk's place (it.as), so
// turning the option on or off never reorders the items in a time slot.
// Returns [{ start, end, items: [{ x, lane }], lanes }] in time order.
function packLanes(list, a, b, rank){
  const its = list.map((x, i) => ({ x, i, a: a(x), b: b(x), lane: 0 }));
  const clusters = [];
  let cl = null;
  for (const it of [...its].sort((p, q) => p.a - q.a || p.i - q.i)){
    if (!cl || it.a >= cl.end){ cl = { start: it.a, end: it.b, items: [], lanes: 0 }; clusters.push(cl); }
    cl.end = Math.max(cl.end, it.b);
    cl.items.push(it);
  }
  for (const c of clusters){
    c.items.sort((p, q) => p.i - q.i);
    if (rank){
      // (with a rank, dvOffRank: in that order, each right of every item it overlaps; with
      // no session drawn around a talk this is the very layout the greedy lanes give)
      const done = [];
      for (const it of [...c.items].sort((p, q) => (rank(p.x) - rank(q.x)) || p.i - q.i)){
        it.lane = done.reduce((l, o) => o.a < it.b && it.a < o.b ? Math.max(l, o.lane + 1) : l, 0);
        done.push(it);
      }
      c.lanes = 1 + Math.max(0, ...c.items.map(it => it.lane));
      continue;
    }
    const lanes = [];
    for (const it of c.items){
      let l = lanes.findIndex(L => L.every(o => o.b <= it.a || it.b <= o.a));
      if (l < 0){ l = lanes.length; lanes.push([]); }
      lanes[l].push(it);
      it.lane = l;
    }
    c.lanes = lanes.length;
  }
  return clusters;
}
// packLanes' lanes as a Map from item to lane (dvOffRank)
const laneMap = clusters => new Map(clusters.flatMap(c => c.items.map(it => [it.x, it.lane])));
// Scroll targets at the current zoom (start minute), or null where the day has none.
function hzTargets(d0, d1, date){
  const n = aedtNow();
  return {
    morning: d0,
    afternoon: d1 > 13 * 60 && d0 < 12 * 60 ? 12 * 60 : null,
    evening: d1 > 17 * 60 + 30 && d0 < 17 * 60 ? 17 * 60 : null,
    now: n.date === date && n.min >= d0 - 30 && n.min <= d1 ? n.min : null,
  };
}

function hzDayView(day){
  const ents = dayEntries(day), agenda = dvAgenda();
  if (!ents.length) return `<h2 class="cal-day-title">${esc(day.label)} 2026</h2><div class="hz-empty">No sessions match.</div>`;
  const [d0, d1] = hzBounds(ents), full = d1 - d0;
  const pc = m => ((m - d0) / full * 100).toFixed(3);
  // minimap: every session as a tick, one row per stream group (overlaps merge);
  // My agenda: one row per row of the canvas, its clashes marked
  const gsets = agenda ? dvTimeRows(ents) : HZ_GROUPS.map(g => ents.filter(s => g.cats.includes(s.cat))).filter(gs => gs.length);
  const R = Math.max(6, gsets.length), off = (R - gsets.length) / 2;
  let mt = '';
  if (agenda) for (const [a, b] of dvSoftSpans(ents)) mt += `<i class="hz-mcx soft" style="left:${pc(a)}%;width:${((b - a) / full * 100).toFixed(3)}%"></i>`;
  if (agenda) for (const [a, b] of dvClashSpans(ents)) mt += `<i class="hz-mcx" style="left:${pc(a)}%;width:${((b - a) / full * 100).toFixed(3)}%"></i>`;
  gsets.forEach((gs, i) => { for (const s of gs){
    const a = toMin(s.start), b = toMin(s.end), [col] = CAT_COLORS[s.cat];
    mt += `<i class="hz-mtk" style="--c:${col};left:${pc(a)}%;width:${((b - a) / full * 100).toFixed(3)}%;top:${((i + off) / R * 100).toFixed(2)}%;height:${(0.8 / R * 100).toFixed(2)}%"></i>`;
  } });
  let mh = '';
  // a label on every hour; hzMapLabels shows as many as fit apart at the drawn width
  const h0 = Math.ceil(d0 / 60) * 60, lstep = full > 600 ? 120 : 60;
  for (let m = h0; m <= d1; m += 60){
    mh += `<i class="hz-mh" style="left:${pc(m)}%"></i>`;
    if (m < d1) mh += `<span class="hz-mlab" style="left:min(${pc(m)}%, calc(100% - 3.7em))"${(m - h0) % lstep ? ' hidden' : ''}>${hzHM(m)}</span>`;
  }
  const t = hzTargets(d0, d1, day.date);
  // (on the narrowest phones the presets read AM, PM and Eve; the full word stays their name)
  const go = (k, label, short) => t[k] === null ? '' : short
    ? `<button type="button" data-hzgo="${k}" aria-label="${label}"><span class="hz-lw">${label}</span><span class="hz-ls" aria-hidden="true">${short}</span></button>`
    : `<button type="button" data-hzgo="${k}">${label}</button>`;
  return `<div class="hz-hd"><h2 class="cal-day-title">${esc(day.label)} 2026</h2>
    <div class="hz-ctl">
      <div class="hz-pre hz-zoom" role="group" aria-label="Zoom">${HZ_ZOOMS.map(([z, l]) => `<button type="button" data-hzzoom="${z}" aria-pressed="false">${l}</button>`).join('')}</div>
      <div class="hz-pre" role="group" aria-label="Go to">${go('morning', 'Morning', 'AM')}${go('afternoon', 'Afternoon', 'PM')}${go('evening', 'Evening', 'Eve')}${go('now', 'Now')}</div>
    </div></div>
    ${agenda ? dvKey(ents) : ''}<div class="hz-day${agenda ? ' hz-agenda' : ''}" data-date="${day.date}"${agenda ? ` data-key="a:${day.date}"` : ''} data-d0="${d0}" data-d1="${d1}">
      <div class="hz-top">
        <div class="hz-corner">${agenda ? DV_KEY_BTN : ''}<span class="hz-tz">AEDT<span class="hz-zb"><button type="button" data-hzstep="1" aria-label="Zoom out" title="Zoom out"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7h9"/></svg></button><button type="button" data-hzstep="-1" aria-label="Zoom in" title="Zoom in"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7h9M7 2.5v9"/></svg></button></span></span><span class="hz-read" aria-live="polite"></span></div>
        <div class="hz-map" role="group" aria-label="Whole day. Drag the window or click to move through the day.">
          <div class="hz-mt" aria-hidden="true">${mt}</div><div aria-hidden="true">${mh}</div><div class="hz-shade hz-sl"></div><div class="hz-shade hz-sr"></div><div class="hz-ovnow" hidden></div>
          <div class="hz-brush" tabindex="0" role="slider" aria-label="Visible time window" aria-valuemin="${d0}" aria-valuemax="${d1}"></div>
        </div>
        <div class="hz-ruler" aria-hidden="true"><div class="hz-ticks"></div></div>
      </div>
      <div class="hz-vp"><div class="hz-inner"><div class="hz-lines"></div><div class="hz-nowl" hidden></div><div class="hz-rows"></div></div></div>
    </div>${agenda ? dvKeyPop(ents) : ''}`;
}

// Build the canvas at the current zoom; scroll it to `left` (a minute) or the kept position.
function hzDraw(root, left){
  const h = root.querySelector('.hz-day');
  if (!h) return;
  if (typeof calCacheSync === 'function') calCacheSync(root);
  hzPopHide();
  hzMorphStop(h);   // (a zoom still moving lands: this draw is the last word)
  const date = h.dataset.date, key = hzKey(h), day = DATA.days.find(d => d.date === date);
  const d0 = +h.dataset.d0, d1 = +h.dataset.d1, full = d1 - d0;
  const vp = h.querySelector('.hz-vp'), lw = h.querySelector('.hz-corner').offsetWidth;
  const rs = remPx() / 16;   // (read before the writes below, which would make it recalculate styles)
  const trackW = Math.max(120, vp.clientWidth - lw);
  const span = hzSpan(key, trackW, d0, d1), ppm = trackW / span, W = Math.floor(full * ppm + 1e-6); // floor: Fit day fits exactly
  const X = m => ((m - d0) * ppm).toFixed(1);
  const ents = dayEntries(day), agenda = dvAgenda();
  const talksMode = state.programTalks && !agenda;
  const tmode = ppm >= 5.2 ? 'full' : ppm >= 2.4 ? 'mid' : 'tick';
  Object.assign(h.dataset, { ppm, tw: trackW, w: W, span });
  // My agenda splits a saved session into its talks when some are starred
  const talksOf = e => e.t || e.s.cat === 'poster' ? [] : agenda ? (e.inner.size || e.hits.size ? e.s.talks : [])
    : talksMode ? e.s.talks.filter(t => talkMatches(t, e.s)) : [];
  const splits = agenda ? ents.some(e => talksOf(e).length) : talksMode;
  h.classList.toggle('hz-mid', splits && tmode === 'mid');
  h.classList.toggle('hz-tick', splits && tmode === 'tick');
  const star = id => state.starred.has(id) ? '<span class="hz-star" aria-label="In my agenda">★</span> ' : '';
  // ruler + grid
  const px60 = ppm * 60;
  const lstep = px60 >= 50 ? 60 : px60 >= 26 ? 120 : 180;
  const mstep = px60 >= 200 ? 15 : px60 >= 96 ? 30 : lstep;
  let tk = '<span class="hz-nowpill" hidden>Now</span>', gl = '';
  for (let m = Math.ceil(d0 / mstep) * mstep; m <= d1; m += mstep){
    const major = m % lstep === 0;
    // the closing line sits just inside the canvas, so Fit day leaves no sideways overflow
    gl += `<i class="${major ? '' : 'm'}" style="left:${X(m)}px${m === d1 ? ';margin-left:-1px' : ''}" data-m="${m}"></i>`;
    // (quarter-hour labels only once an hour is wide, as at 1 h; elsewhere a bare tick)
    if (m < d1 && (major || px60 >= 900)) tk += `<span class="t${major ? '' : ' m'}" style="left:${X(m)}px" data-m="${m}">${hzHM(m)}</span>`;
    else if (m < d1 && m > d0) tk += `<span class="t m" style="left:${X(m)}px" data-m="${m}"></span>`;
  }
  // My agenda: where sessions overlap for a possible clash, a dashed line on the time axis
  // (under a clash's mark, which comes after), and each clash marked on the axis and
  // hatched down the canvas
  if (agenda) for (const [a, b] of dvSoftSpans(ents)) tk += `<i class="hz-cx soft" style="left:${X(a)}px;width:${((b - a) * ppm).toFixed(1)}px" title="Possible clash: sessions overlap ${hzHM(a)}–${hzHM(b)}"></i>`;
  if (agenda) for (const [a, b] of dvClashSpans(ents)){
    const pos = `left:${X(a)}px;width:${((b - a) * ppm).toFixed(1)}px`;
    tk += `<i class="hz-cx" style="${pos}" title="Clash ${hzHM(a)}–${hzHM(b)}"></i>`;
    gl += `<i class="cx" style="${pos}"></i>`;
  }
  const ticksEl = h.querySelector('.hz-ticks');
  ticksEl.innerHTML = tk; ticksEl.style.width = W + 'px';
  h.querySelector('.hz-lines').innerHTML = gl;
  h.querySelector('.hz-inner').style.width = `calc(var(--lw) + ${W}px)`;
  // lane heights: talks mode lets the bar grow with the text it must show
  const lineH = 16.5 * rs;
  const estLines = (len, w, cw) => Math.max(1, Math.ceil(len * cw * rs / Math.max(24, w)));
  // whole-word wrapping, for narrow talk columns where long words take a line each
  const wrapLines = (text, w, cw) => {
    const cpl = Math.max(1, Math.floor(Math.max(24, w) / (cw * rs)));
    let n = 1, cur = 0;
    for (const wd of text.split(/\s+/)){
      if (!wd) continue;
      if (cur && cur + 1 + wd.length > cpl){ n++; cur = 0; }
      cur += (cur ? 1 : 0) + wd.length;
      while (cur > cpl){ n++; cur -= cpl; }
    }
    return Math.max(n, estLines(text.length, w, cw));
  };
  // starred posters (no split) are listed in their session's bar
  const listed = e => agenda && !talksOf(e).length ? e.s.talks.filter(t => e.inner.has(t.id)) : [];
  const marked = e => !e.t && !talksOf(e).length && !listed(e).length && (agenda || !talksMode) && e.s.cat !== 'poster' && e.s.talks.length;
  const barModel = e => {
    const s = e.s, a = toMin(e.start), b = toMin(e.end), w = Math.min((b - a) * ppm, trackW);
    const tks = talksOf(e);
    const markRoom = marked(e) ? 14 : 0;
    // My agenda: the kind pill makes the meta line a little taller; a talk adds its speakers and session
    const extra = agenda ? 3 * rs + (e.t ? (e.t.sp.length ? 14 * rs : 0) + 14 * rs : 0) : 0;
    // a bar narrower than the title's longest word shows only its stream code (hzFitText),
    // so it needs one line, not a column of broken words
    const longest = Math.max(...e.title.split(/\s+/).map(x => x.length));
    const codeOnly = w - 14 < longest * 6 * rs;
    if (!tks.length) return { e, s, a, b, w, tks, h: Math.min(150 * rs, 12 + (codeOnly ? 1 : Math.min(7, estLines(e.title.length, w - 16, agenda && e.t ? 7.6 : 6.7))) * lineH + 14 * rs) + markRoom + extra
      + Math.min(4, listed(e).length) * 14 * rs };
    const hl2 = Math.min(2, estLines(e.title.length, Math.min(w, 520) - 16, 7.4));
    // (a clash's hatched band adds to the head's top padding)
    const head = 9 + hl2 * 15.5 * rs + 14 * rs + extra + (agenda ? 2 : 0) + (agenda && e.clash.length ? 5 : 0);
    let segs;
    if (tmode === 'full'){
      segs = 0;
      for (const t of tks){
        const tw = (toMin(t.e) - toMin(t.s)) * ppm - 10;
        const sp = t.sp.map(p => p.n).join(', ');
        const narrow = tw < 100; // a few lines with an ellipsis, not a column of single words
        const hh = 18 * rs + Math.min(narrow ? 4 : 9, wrapLines(t.t, tw, 7)) * 14.5 * rs + (sp ? Math.min(narrow ? 1 : 3, wrapLines(sp, tw, 6.1)) * 13 * rs : 0) + 4;
        segs = Math.max(segs, hh);
      }
    } else segs = tmode === 'mid' ? 64 * rs : agenda ? 42 * rs : 24;
    return { e, s, a, b, w, tks, h: head + segs, head };
  };
  // One lane's bars, packed into rows where they overlap. `col` is the lane's
  // colour (program), else each bar takes its stream's.
  const laneBars = (models, col, shownOf, rank) => {
    const subs = hzPack(models.map(m => ({ m, a: m.a, b: m.b })), ppm, rank && (x => rank(x.m.e)));
    let yy = 5, bars = '';
    for (const sub of subs){
      const hh = Math.max(...sub.items.map(x => x.m.h));
      for (const { m } of sub.items){
        const e = m.e, s = m.s, n = s.talks.length, [lc, lbg] = col || CAT_COLORS[e.cat];
        const clash = dvClashText(e), soft = dvSoftText(e);
        const word = s.cat === 'poster' ? 'poster' : 'talk';
        const meta = (e.t ? [`${e.start}–${e.end}`, agenda ? '' : 'in ' + s.title]
          : [`${s.start}–${s.end}`, n ? `${e.inner && e.inner.size ? `★${e.inner.size}<span class="visually-hidden"> starred</span> of ` : ''}${n} ${word}${n > 1 ? 's' : ''}` : '',
            s.room && s.room !== 'Belinda Hutchinson Building' ? hl(s.room) : '']).filter(Boolean).join(HZ_SEP);
        const conv = !e.t && s.conv.length ? '; convened by ' + s.conv.join(', ') : '';
        const tip = esc(e.t ? `${e.title} (${e.start}–${e.end}, in ${s.title})${clash ? '\n' + clash : ''}${soft ? '\n' + soft : ''}`
          : `${s.title} (${s.start}–${s.end}${s.room ? ', ' + s.room : ''}${conv})${e.ctx ? '\nShown for your starred talks; the session is not in My agenda' : ''}${clash ? '\n' + clash : ''}${soft ? '\n' + soft : ''}`);
        const pos = `left:${X(m.a)}px;width:${Math.max(5, (m.b - m.a) * ppm).toFixed(1)}px;top:${yy}px;height:${hh}px;--c:${lc};--cbg:${lbg}`;
        const attrs = `data-date="${day.date}" data-start="${m.a}" data-end="${m.b}"`;
        const cls = (clash ? ' has-clash' : soft ? ' has-soft' : '') + (e.ctx ? ' ctx' : '');
        const tiny = !agenda && (m.b - m.a) * ppm < 30;
        const shown = shownOf ? shownOf(s) : e.title;
        const lst = listed(e).map(t => `<span class="hz-inl" data-tid="${t.id}">★ ${esc(t.t)}</span>`).join('');
        const title = `<span class="hz-title">${clash ? `<span class="hz-cxb" role="img" aria-label="Clash">${VT_CX_ICO}</span>` : soft ? `<span class="hz-cxb soft" role="img" aria-label="Possible clash">${VT_CXS_ICO}</span>` : ''}${e.star ? star(e.t ? e.t.id : s.id) : ''}${vtWbr(hl(shown || e.title))}</span>`;
        // My agenda says what each item is: its kind first, then title; a talk adds its speakers and session
        const sp = e.t ? e.t.sp.map(p => p.n).join(', ') : '';
        const inner = tiny ? '' : agenda
          ? `<span class="hz-in"><span class="hz-bdg" aria-hidden="true"${hzAb(s)}>${esc(dvCode(s))}</span> <span class="hz-meta">${dvKind(e)} <span class="hz-mtx">${meta}</span></span>${title}${sp ? ` <span class="hz-sp">${hl(sp)}</span>` : ''}${e.t ? ` <span class="hz-meta hz-of">in ${hl(s.title)}</span>` : ''}${lst}</span>`
          : `<span class="hz-in"><span class="hz-bdg" aria-hidden="true"${hzAb(s)}>${esc(dvCode(s))}</span> ${title}<span class="hz-meta">${meta}</span>${lst}</span>`;
        const ids = e.t ? `data-tid="${e.t.id}" data-in-sid="${s.id}"` : `data-sid="${s.id}"`;
        if (!m.tks.length){
          let marks = '';
          if (marked(e) && !tiny){
            for (const t of s.talks){
              const ta = Math.max(toMin(t.s), m.a), tb = Math.min(toMin(t.e), m.b);
              if (tb <= ta) continue;
              const fa = (ta - m.a) / (m.b - m.a), fw = (tb - ta) / (m.b - m.a);
              // left/width are of the bar's padding box (3px left border, 1px right)
              marks += `<i class="hz-mark${toMin(t.s) < m.a + 1 ? ' first' : ''}" data-tid="${t.id}" style="left:calc((100% + 4px) * ${fa.toFixed(4)} - 3px);width:calc((100% + 4px) * ${fw.toFixed(4)})" data-date="${day.date}" data-s="${t.s}" data-e="${t.e}"></i>`;
            }
          }
          bars += `<button type="button" class="hz-bar${marks ? ' marked' : ''}${cls}${e.t ? ' is-talk' : ''}" style="${pos}" ${attrs} ${ids} title="${tip}" data-session-detail="${s.id}" data-talk-detail="${dvTid(e)}">${inner}${marks}</button>`;
        } else {
          let segs = '';
          const bw = m.b - m.a;
          for (const t of m.tks){
            const ta = Math.max(toMin(t.s), m.a), tb = Math.min(toMin(t.e), m.b);
            const sp = t.sp.map(p => p.n).join(', ');
            const tip2 = `${t.t}\n${t.s}–${t.e}${sp ? '\n' + sp : ''}\nin ${s.title}`;
            const mine = agenda ? (e.inner.has(t.id) ? ' mine' : e.hits.has(t.id) ? ' hit' : ' dim') : '';
            segs += `<button type="button" class="hz-talk${mine}" data-tid="${t.id}" style="left:${(ta - m.a) / bw * 100}%;width:calc(${(tb - ta) / bw * 100}% - 2px)" data-date="${day.date}" data-s="${t.s}" data-e="${t.e}" data-tip="${esc(tip2)}" title="" aria-label="${esc(t.s + ' ' + t.t + (sp ? ' ' + sp : '') + ', ' + t.s + '–' + t.e + ', in ' + s.title + (state.starred.has(t.id) ? ', in My agenda' : ''))}" data-session-detail="${s.id}" data-talk-detail="${t.id}">
              <span class="hz-tt">${agenda ? '<i class="k-ic" aria-hidden="true"></i>' : ''}<span class="hz-hh">${t.s.slice(0, 2)}</span>${t.s.slice(2)}</span> <span class="hz-tl">${state.starred.has(t.id) ? '<span class="hz-star" aria-hidden="true">★</span> ' : ''}${hl(t.t)}</span>${sp ? ` <span class="hz-ts">${hl(sp)}</span>` : ''}</button>`;
          }
          bars += `<div class="hz-bar hz-split${cls}" style="${pos}" ${attrs} ${ids} title="${tip}">
            <button type="button" class="hz-head" style="height:${m.head}px" title="${tip}" data-session-detail="${s.id}" data-talk-detail="">${inner}</button><div class="hz-segs">${segs}</div></div>`;
        }
      }
      yy += hh + 4;
    }
    return { bars, yy, rows: subs.length };
  };
  let rows = '';
  if (agenda){
    // My agenda: one lane in time order; items that overlap take rows of their own
    // (rows kept in their order with "Show full sessions" off, dvOffRank)
    const rank = dvOffRank(day, off => {
      const m = new Map();
      hzPack(off.map(e => ({ e, a: toMin(e.start), b: toMin(e.end) })), ppm).forEach((sub, i) => sub.items.forEach(x => m.set(x.e, i)));
      return m;
    });
    const { bars, yy, rows: n } = laneBars(ents.map(barModel), null, null, rank);
    const nClash = ents.filter(e => e.clash.length).length, nSoft = ents.some(e => e.soft.length);
    rows = `<div class="hz-lane sole hz-mine" role="group" aria-label="My agenda" style="--c:var(--accent);--cbg:var(--active-bg)"><div class="hz-label" style="--c:var(--accent)"><b><span class="hz-full">My agenda</span><span class="hz-ab">Mine</span></b><small>${countWord(entCount(ents), 'item')}</small>${nClash ? `<small class="hz-lcx">${VT_CX_ICO}${agendaClashWords(DATA.days.indexOf(day))}${n > 1 ? `, ${n} rows` : ''}</small>` : ''}${nSoft ? `<small class="hz-lcx soft">${VT_CXS_ICO}${agendaClashWords(DATA.days.indexOf(day), true)}</small>` : ''}</div><div class="hz-track" style="width:${W}px;height:${yy + 1}px">${bars}</div></div>`;
  }
  // groups -> lanes (a lane is shown if it has anything that day)
  for (const g of agenda ? [] : HZ_GROUPS){
    const gs = ents.filter(e => g.cats.includes(e.cat));
    if (!gs.length) continue;
    const lanes = new Map();
    for (const e of gs){
      const k = g.split === 'grp' ? (e.s.grp || 'other') : g.split === 'cat' ? e.cat : g.k;
      if (!lanes.has(k)) lanes.set(k, []);
      lanes.get(k).push(e);
    }
    const laneKeys = [...lanes.keys()].sort((a,b) => g.split === 'grp' ? Object.keys(DATA.groups).indexOf(a) - Object.keys(DATA.groups).indexOf(b)
      : g.cats.indexOf(a) - g.cats.indexOf(b));
    const col = CAT_COLORS[g.cats[0]], multi = laneKeys.length > 1, collapsed = HZ.collapsed.has(g.k);
    const ticks = () => gs.map(e => {
      const s = e.s, a = toMin(s.start), b = toMin(s.end), [c] = CAT_COLORS[s.cat];
      return `<i class="hz-colt" style="--c:${c};left:${X(a)}px;width:${((b - a) * ppm).toFixed(1)}px" title="${esc(s.title + ' (' + s.start + '–' + s.end + ')')}"></i>`;
    }).join('');
    const gbtn = `<button type="button" class="hz-gl" data-hzgrp="${g.k}" aria-expanded="${!collapsed}" title="${collapsed ? 'Expand' : 'Collapse'} ${esc(g.name)}"><span class="hz-car" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></span><span class="hz-full">${esc(g.name)}</span><span class="hz-ab">${g.ab}</span><span class="hz-cnt">${gs.length}</span></button>`;
    if (collapsed){
      rows += `<div class="hz-${multi ? 'grp' : 'lane sole col'}" role="group" aria-label="${esc(g.name)}" style="--c:${col[0]}"><div class="hz-label" style="--c:${col[0]}">${gbtn}</div><div class="hz-track" style="width:${W}px">${ticks()}</div></div>`;
      continue;
    }
    if (multi) rows += `<div class="hz-grp" role="group" aria-label="${esc(g.name)}" style="--c:${col[0]}"><div class="hz-label" style="--c:${col[0]}">${gbtn}</div><div class="hz-track" style="width:${W}px"></div></div>`;
    for (const k of laneKeys){
      const ls = lanes.get(k);
      const cat = ls[0].cat, [lc, lbg] = CAT_COLORS[cat];
      // a lane already named after the group (QST, ANZCOP …) needs no "AIP QST:" in each title
      const shownOf = s => multi && g.split === 'grp' ? s.title.replace(/^AIP(\s+[A-Z]{2,6})?\s*:\s*/, '') : !multi ? s.title.replace(/^(ANZCOP|COMMAD)\s*:\s*/, '') : s.title;
      const { bars, yy } = laneBars(ls.map(barModel), [lc, lbg], shownOf);
      let label, gname = g.name;
      if (!multi) label = `<div class="hz-label" style="--c:${lc}">${gbtn}</div>`;
      else {
        const isGrp = g.split === 'grp';
        const main = isGrp ? k : DATA.cats[cat], ab = isGrp ? k : (HZ_CAT_AB[cat] || k.toUpperCase());
        const sub = isGrp ? (DATA.groups[k] || '') : '';
        gname = isGrp ? `${k}${sub ? ' ' + sub : ''}` : main;
        label = `<div class="hz-label" style="--c:${lc}" title="${esc(sub || main)}"><b><span class="hz-full">${esc(main)}</span><span class="hz-ab">${esc(ab)}</span></b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
      }
      rows += `<div class="hz-lane${multi ? '' : ' sole'}" role="group" aria-label="${esc(gname)}" style="--c:${lc};--cbg:${lbg}">${label}<div class="hz-track" style="width:${W}px;height:${yy + 1}px">${bars}</div></div>`;
    }
  }
  h.querySelector('.hz-rows').innerHTML = rows;
  // What paintNow marks (ended, next; a talk on now), set before the new canvas is first
  // styled, so that paintNow, after, finds it in place and styles none of it again. (A bar on
  // now, whose title is set a step bolder, is still marked by paintNow: the text fit measures
  // titles as they were before.)
  if (h.closest('#agenda')){
    const n = aedtNow();
    let nextMin = Infinity;
    for (const x of document.querySelectorAll('#agenda .hz-bar, #agenda .vt-card')) if (x.dataset.date === n.date && +x.dataset.start > n.min) nextMin = Math.min(nextMin, +x.dataset.start);
    for (const x of h.querySelectorAll('.hz-rows .hz-bar')){
      if (x.dataset.date !== n.date) continue;
      if (+x.dataset.end <= n.min) x.classList.add('past');
      if (+x.dataset.start === nextMin) x.classList.add('is-next');
    }
    for (const x of h.querySelectorAll('.hz-rows .hz-talk, .hz-rows .hz-mark')) if (x.dataset.date === n.date && toMin(x.dataset.s) <= n.min && n.min < toMin(x.dataset.e)) x.classList.add('is-now');
  }
  // the minute the canvas scrolls to: the one asked for, the kept one, else now on a
  // congress day, else the first session (a glide under way lands where it was going)
  if (left === undefined && h._glide) left = h._glide.m;
  hzGlideStop(h);
  if (left === undefined) left = HZ.left[key];
  if (left === undefined){
    const n = aedtNow();
    left = n.date === date && n.min >= d0 && n.min < d1 ? n.min - span * 0.2 : Math.min(...ents.map(e => toMin(e.start))) - 10;
  }
  // Read first, write after: the ruler, the minimap and the scroll position are taken from
  // the canvas's first layout (the one the new markup needs anyway), the text fit reads its
  // bars in one more, and hzSync runs inside that one, between the fit's reads and its
  // writes, so nothing else here lays the canvas out again (the frame lays out the fit's
  // writes). Every box is as it was: only the text inside bars and talks is fitted.
  h._ticks = [...ticksEl.querySelectorAll('span.t')].map(el => ({ el, x: parseFloat(el.style.left), w: el.offsetWidth, cut: false }));
  hzMapLabels(h);
  // scroll to that minute (on a laid-out canvas, so setting it lays out nothing)
  const sl = Math.max(0, (left - d0) * ppm);
  vp.scrollLeft = sl;
  // bars that can start off to the left: hzSync pads their text into view
  // (My agenda's bars pad their header strip, which carries the padding there)
  h._edge = [...h.querySelectorAll('button.hz-bar, .hz-head')].map(el => {
    const bar = el.classList.contains('hz-head') ? el.parentElement : el;
    const pel = agenda && el === bar ? el.querySelector('.hz-in') || el : el;
    return { el: pel, x: parseFloat(bar.style.left), w: parseFloat(bar.style.width), pad: 0 };
  });
  hzFitFirst(h, sl, trackW, () => hzSync(h));
  // zoom buttons
  const z = HZ.zoom[hzZoomKey(key)];
  h.parentElement.querySelectorAll('[data-hzzoom]').forEach(b => {
    const v = b.dataset.hzzoom === 'fit' ? full : +b.dataset.hzzoom;
    b.setAttribute('aria-pressed', Math.abs(span - v) < 0.5);
    b.hidden = b.dataset.hzzoom !== 'fit' && v >= full;
  });
  segAdopt(h.parentElement.querySelector('.hz-zoom'));
  h.querySelectorAll('[data-hzstep]').forEach(b => { b.disabled = +b.dataset.hzstep > 0 ? span >= full - 0.5 : span <= 30.5; });
  paintNow();
}

// Minimap hour labels: every 1, 2, 3, 4 or 6 hours (a long day at least every 2), the closest
// that keeps them apart at the minimap's width; one moved in from the right edge goes if it
// would meet the one before.
function hzMapLabels(h){
  const map = h.querySelector('.hz-map'), labs = [...map.querySelectorAll('.hz-mlab')], mw = map.clientWidth;
  if (!labs.length || !mw || +map.dataset.mw === mw) return;
  map.dataset.mw = mw;
  for (const l of labs) l.hidden = false;
  const pos = labs.map(l => [l.offsetLeft, l.offsetWidth]), gap = 6;
  const full = +h.dataset.d1 - +h.dataset.d0, lw = Math.max(...pos.map(p => p[1])) + gap, ph = mw * 60 / full;
  const step = [1, 2, 3, 4, 6].find(k => k * 60 >= (full > 600 ? 120 : 60) && k * ph >= lw) || 12;
  let end = -Infinity;
  map._labs = [];
  labs.forEach((l, i) => {
    const [x, w] = pos[i], show = i % step === 0 && x >= end + gap;
    l.hidden = !show;
    l.classList.remove('on-edge');
    if (show){ end = x + w; map._labs.push({ el: l, x, w, on: false }); }
  });
}

// An element's font as a canvas font. (The computed `font` shorthand reads "" when a
// longhand it cannot express is set, as tabular figures are; a canvas then measures in
// its default 10px sans-serif, so the shorthand is built from the longhands instead.)
function cssFont(el){
  const cs = getComputedStyle(el), wd = { '75%':'condensed', '87.5%':'semi-condensed', '112.5%':'semi-expanded', '125%':'expanded' };
  return cs.font || [cs.fontStyle, cs.fontWeight, wd[cs.fontStretch] || '', cs.fontSize, cs.fontFamily].filter(Boolean).join(' ');
}
// Whole words in lines `w` px wide, at most n lines (the first starts after `lead`, the
// star). A word longer than a line gets a line of its own and the last line takes the rest
// of the title; both are cut by CSS with an ellipsis, so the text itself stays whole.
const hzMeasure = (() => { let c; return (font, s) => { c = c || document.createElement('canvas').getContext('2d'); if (c.font !== font) c.font = font; return c.measureText(s).width; }; })();
function hzWords(words, w, n, font, lead = ''){
  const fit = s => hzMeasure(font, s) <= w, lines = [];
  let cur = '';
  for (let i = 0; i < words.length; i++){
    const pre = lines.length ? '' : lead;
    if (!cur){
      // the star alone on the first line rather than the first word cut short
      if (pre && !fit(pre + words[i]) && fit(words[i]) && n > 1) lines.push('');
      cur = words[i];
      continue;
    }
    const cand = cur + ' ' + words[i];
    if (fit(pre + cand)){ cur = cand; continue; }
    if (lines.length === n - 1) return [...lines, cur + ' ' + words.slice(i).join(' ')];
    lines.push(cur);
    cur = words[i];
  }
  return [...lines, cur];
}
// A title set as lines (hzWords: each a piece of it, in order) with its search marks:
// marked as a whole and then cut at the line breaks, so a phrase that runs from one line
// onto the next ("dark | matter") keeps its mark on both.
function hlLines(full, lines){
  const html = hl(full);
  if (!html.includes('<mark')) return lines.map(esc);
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const segs = [...tpl.content.childNodes].map(n => [n.textContent.length, n.nodeType === 1]);
  let pos = 0;
  return lines.map(l => {
    if (!l) return '';
    const a = Math.max(pos, full.indexOf(l, pos)), b = a + l.length;
    pos = b;
    let out = '', o = 0;
    for (const [len, m] of segs){
      const x = Math.max(a, o), y = Math.min(b, o + len);
      if (y > x) out += m ? '<mark class="hlm">' + esc(full.slice(x, y)) + '</mark>' : esc(full.slice(x, y));
      o += len;
    }
    return out;
  });
}
// Titles wrap at whole words only: a bar (or talk) whose title has a word wider than
// the bar shows just its stream badge (a talk: its title on one line with an ellipsis, or
// only its time when thinner still); the title is in its tooltip and details. A badge that does not fit either is set tighter (hz-nar0) and
// then cut to three, two or one letters ("ASTRO" -> "AST" -> "AS" -> "A"); only a sliver too thin
// for one letter is left as colour alone (hz-nar1).
// A search match cut off whole by a calendar card's clamped title loses its highlight:
// hidden, it would only leave a gap in the text the card shows (which screen readers and
// checkers compare with the card's name). Read every position first, then unwrap.
function hlUnclip(root, pick){
  const ms = root.querySelectorAll('mark.hlm');
  if (!ms.length) return;
  const gone = [];
  for (const m of ms){
    if (pick){ const bar = m.closest('.hz-bar'); if (bar && !pick(bar)) continue; }
    const r = m.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    for (let a = m.parentElement; a && a !== root; a = a.parentElement){
      const cs = getComputedStyle(a);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible'){
        const c = a.getBoundingClientRect();
        if (r.left >= c.right - 1 || r.top >= c.bottom - 1 || r.right <= c.left + 1 || r.bottom <= c.top + 1){ gone.push(m); break; }
      }
      if (a.matches('button, .vt-card, .week-blk, .vt-tk')) break;
    }
  }
  for (const m of gone) m.replaceWith(m.textContent);
}
// `pick(bar)` limits the fit to some bars (and their talks): hzDraw fits those near what
// shows first, the rest follow in idle time (hzFitLater) or on scroll (hzFitNear).
function hzFitText(h, pick, mid){
  const over = el => el && el.scrollWidth > el.clientWidth + 1;
  const inPick = el => !pick || pick(el.classList.contains('hz-head') || el.classList.contains('hz-talk') ? el.closest('.hz-bar') : el);
  const bars = [...h.querySelectorAll('button.hz-bar, .hz-head')].filter(b => b.querySelector('.hz-title') && inPick(b)), nar = bars.filter(b => over(b.querySelector('.hz-title')));
  const talks = [...h.querySelectorAll('.hz-talk')].filter(inPick);
  // Measure everything first and write after, so the canvas is laid out a few times in
  // all rather than once per bar or talk. A talk too narrow for whole words shows its
  // title on one line with an ellipsis (hz-nar); one too thin for that shows its time only
  // (hz-thin). My agenda leaves out a kind pill (SESSION, TALK) wider than its bar.
  // (thin: narrower than 30px, or than its time at the usual size; hz-noic: no room for
  // the time and its kind icon both; hz-mm: thinner than its time even when small, so it
  // shows the hour over the minutes, "11" / ":30", never the minutes alone)
  const ttf = talks.length ? cssFont(talks[0].querySelector('.hz-tt')) : '';
  const ttw = ttf ? hzMeasure(ttf, '00:00') : 0, ttw0 = ttf ? hzMeasure(ttf.replace(/[\d.]+px/, remPx() * .5 + 'px'), '00:00') : 0;
  const tfit = talks.map(t => { const w = t.clientWidth; return [over(t.querySelector('.hz-tl')) || over(t.querySelector('.hz-ts')), w < 30 || w - 8 < ttw, w < 18, w - 8 < ttw + 10, w - 4 < ttw0]; });
  // (it needs room beside it for the start of the time)
  const nokind = bars.filter(b => { const k = b.querySelector('.hz-meta .kind'), m = k && k.parentElement; return k && k.offsetLeft + k.offsetWidth + 28 > m.offsetLeft + m.clientWidth; });
  for (const b of nar){
    b.classList.add('hz-nar');
    // a break's badge says which break ("Tea", "Lunch") rather than "Break" for all
    const bdg = b.querySelector('.hz-bdg');
    if (bdg.dataset.ab) bdg.textContent = bdg.dataset.ab;
    b._code = bdg.textContent;
  }
  talks.forEach((t, i) => { if (tfit[i][0]) t.classList.add('hz-nar'); if (tfit[i][1]) t.classList.add('hz-thin'); if (tfit[i][2]) t.classList.add('hz-sliver'); if (tfit[i][3]) t.classList.add('hz-noic'); if (tfit[i][1] && tfit[i][4]) t.classList.add('hz-mm'); });
  for (const b of nokind) b.classList.add('hz-nokind');
  // One layout for all that those classes change, read together: the narrow bars whose
  // code does not fit (nar0), the talks taller than their row (clamp), and the other bars
  // whose title runs into the lines under it (fix). Each is a bar or a talk laid out on its
  // own (contain), so none of these reads depends on another's writes.
  const nar0 = nar.filter(b => over(b.querySelector('.hz-in')));
  // Row heights are estimated (and capped): a talk still taller than its row keeps its
  // whole title if it can and shortens its speakers, else drops them and ends the title
  // with an ellipsis, so no line is cut through.
  const lh = el => parseFloat(getComputedStyle(el).lineHeight) || 13;
  // A talk too narrow for whole words (hz-nar) gets its title set here (hzWords): whole
  // words on as many lines as fit, a word too long for a line cut with an ellipsis, so it
  // reads "Spectral / amplifica… / for / simulation…" rather than one cut line.
  const fits = [], notl = [];
  const clamp = talks.map(t => {
    const tl = t.querySelector('.hz-tl'), ts = t.querySelector('.hz-ts'), tt = t.querySelector('.hz-tt');
    if (!tl || getComputedStyle(tl).display === 'none') return null;
    const cs = getComputedStyle(t), room = t.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - (tt ? tt.offsetHeight + 1 : 0);
    // a thin talk's one title line, where there is room for it under the time
    if (t.classList.contains('hz-thin')){ if (room < lh(tl) - 1) notl.push(t); return null; }
    if (t.classList.contains('hz-nar')){
      const ls = getComputedStyle(tl);
      fits.push([tl, t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) - 1,
        Math.max(1, Math.floor(room / (parseFloat(ls.lineHeight) || 13))), ls.font]);
      return null;
    }
    if (t.scrollHeight <= t.clientHeight + 1) return null;
    const showsSp = ts && getComputedStyle(ts).display !== 'none', th = tl.offsetHeight;
    return showsSp && th <= room - lh(ts) - 1 ? [ts, Math.floor((room - th - 1) / lh(ts))]
      : [tl, Math.max(1, Math.floor(room / lh(tl))), showsSp ? ts : null];
  }).filter(Boolean);
  // Bar heights are estimated from the title's length; where the title wraps to more lines
  // than that allowed, end it in an ellipsis (fewer lines) so the time line below stays
  // whole, and drop the time line only if one title line is all that fits. (Text may run
  // into a plain bar's bottom padding; a split head or a bar with talk marks clips at its
  // content edge.)
  const fix = bars.filter(b => !b.classList.contains('hz-nar')).map(b => {
    // m: the lines under the title (the time; in My agenda also speakers and session)
    const t = b.querySelector('.hz-title'), m = [];
    for (let n = t.nextElementSibling; n; n = n.nextElementSibling) if (getComputedStyle(n).display !== 'none') m.push(n);
    const cs = getComputedStyle(b), ts = getComputedStyle(t), r = b.getBoundingClientRect();
    const tight = b.classList.contains('hz-head') || b.classList.contains('marked');
    const avail = r.bottom - parseFloat(cs.borderBottomWidth) - (tight ? parseFloat(cs.paddingBottom) : 2) - t.getBoundingClientRect().top;
    const lh = parseFloat(ts.lineHeight) || 16, max = parseInt(ts.webkitLineClamp) || 6;
    const lines = Math.min(max, Math.round(t.scrollHeight / lh)), mh = m.reduce((n, x) => n + x.scrollHeight, 0) + 1; // natural heights (either may be squeezed)
    return { t, m, lh, lines, mh, avail };
  }).filter(x => x.lines * x.lh + x.mh > x.avail + 1);
  for (const b of nar0) b.classList.add('hz-nar0');
  // codes cut to three, two or one letters, every bar at each step (a layout a step, only
  // while some code is still cut)
  let cut = nar0;
  for (const n of [3, 2, 1]){
    cut = cut.filter(b => over(b.querySelector('.hz-in')));
    for (const b of cut){ const bdg = b.querySelector('.hz-bdg'); if (n < bdg.textContent.length) bdg.textContent = bdg.textContent.slice(0, n); }
  }
  const nar1 = cut.filter(b => over(b.querySelector('.hz-in')));
  for (const b of nar1) b.classList.add('hz-nar1');
  // My agenda: a bar too narrow for its whole code sets it upright when it is tall enough
  const vert = h.classList.contains('hz-agenda') ? nar0.filter(b => b.clientWidth >= 9 && b.clientHeight > 2 * b.clientWidth
    && (b.classList.contains('hz-nar1') || b.querySelector('.hz-bdg').textContent !== b._code)) : [];
  for (const b of vert){ const bdg = b.querySelector('.hz-bdg'); b._cut = bdg.textContent; b.classList.add('hz-vert'); bdg.textContent = b._code; }
  for (const n of [3, 2, 1]){
    for (const b of vert.filter(b => b.querySelector('.hz-bdg').getBoundingClientRect().bottom > b.getBoundingClientRect().bottom - 3)){
      const bdg = b.querySelector('.hz-bdg');
      if (n < bdg.textContent.length) bdg.textContent = bdg.textContent.slice(0, n);
      else if (b.classList.contains('hz-vert')){ b.classList.remove('hz-vert'); bdg.textContent = b._cut; }
    }
  }
  // A narrow bar shows only its code (and time): name it by its title, then the text it
  // shows, then the tooltip's notes (clash, shown for starred talks)
  for (const b of nar){
    const t = b.querySelector('.hz-title');
    // (My agenda's bars also show a kind pill, speakers and the talk's session)
    const vis = [...b.querySelector('.hz-in').children].filter(c => c !== t && !c.classList.contains('hz-bdg') && getComputedStyle(c).display !== 'none');
    // (a kind pill left out for room is not read either)
    const text = c => [...c.childNodes].filter(n => !(n.classList && n.classList.contains('kind') && b.classList.contains('hz-nokind'))).map(n => n.textContent).join('').trim();
    const shown = (b.classList.contains('hz-nar1') && !b.classList.contains('hz-vert') ? '' : b.querySelector('.hz-bdg').textContent + ' ') + vis.map(text).filter(Boolean).join(' ');
    const notes = (b.title || '').split('\n').slice(1);
    const kind = b.classList.contains('hz-nokind') ? b.querySelector('.hz-meta .kind').textContent : '';
    b.setAttribute('aria-label', [t.textContent.replace(/^[\s⚠★]+/, '').trim(), shown, kind,
      t.querySelector('.hz-star') ? 'in My agenda' : '', ...notes].filter(Boolean).join(', '));
  }
  // (the caller's own reads, in this same layout: hzDraw's hzSync)
  if (mid) mid();
  // then the clamps and fits, with nothing read after them
  for (const t of notl) t.classList.add('hz-notl');
  for (const [el, n, hide] of clamp){
    if (hide) hide.hidden = true;
    el.classList.add('hz-clamp');
    el.style.setProperty('--cl', n);
  }
  for (const [tl, w, n, font] of fits){
    const star = tl.querySelector('.hz-star');
    const words = [...tl.childNodes].filter(x => x !== star).map(x => x.textContent).join('').trim().split(/\s+/);
    // (each line marked again for My agenda's search)
    tl.innerHTML = hlLines(words.join(' '), hzWords(words, w, n, font, star ? '★ ' : '')).map(l => `<span class="hz-ln">${l}</span>`).join(' ');
    if (star) tl.firstChild.prepend(star, ' ');
    tl.classList.add('hz-fit');
  }
  for (const { t, m, lh, lines, mh, avail } of fix){
    const keep = Math.floor((avail - mh + 1) / lh);
    if (keep >= 1){ t.style.webkitLineClamp = Math.min(lines, keep); continue; }
    m.forEach(x => x.style.display = 'none');
    t.style.webkitLineClamp = Math.max(1, Math.min(lines, Math.floor((avail + 1) / lh)));
  }
}
// Fit the bars near the first view (a screen to the left of it, two to the right) now and
// the others later: a bar off the screen need not be laid out and measured before the
// first frame. They are fitted in small batches in idle time, nearest first, and any that
// scroll into view before then are fitted at once (hzFitNear, from hzSync, so before the
// frame that shows them). Inside a view change's redraw, whose picture is the screen
// itself, the fit takes only the screen, and the rest waits until the change has moved.
// (`mid` runs between the fit's reads and its writes: hzDraw's hzSync)
function hzFitFirst(h, sl, tw, mid){
  const pos = new Map(), at = b => { let p = pos.get(b); if (!p) pos.set(b, p = [parseFloat(b.style.left), parseFloat(b.style.width)]); return p; };
  const vt = inVT && viewTx && viewTx.vt, lo = vt ? sl : sl - tw, hi = vt ? sl + tw : sl + 2 * tw;
  const near = b => { const [x, w] = at(b); return x + w > lo && x < hi; };
  const pend = [...h.querySelectorAll('.hz-rows .hz-bar')].filter(b => !near(b));
  pend.sort((a, b) => Math.abs(at(a)[0] - sl) - Math.abs(at(b)[0] - sl));
  // (none is pending while `mid` runs, so its hzSync fits none of them in the middle of
  // this fit; they are pending once it is done)
  h._fitPend = [];
  h._fitHold = vt || null;
  if (vt) vt.finished.catch(() => {}).then(() => { if (h._fitHold === vt) h._fitHold = null; });
  h._fitMarks = !!h.querySelector('mark.hlm');
  hzFitText(h, near, mid);
  h._fitPend = pend;
  hlUnclip(h, near);
  const gen = h._fitGen = (h._fitGen || 0) + 1;
  if (pend.length) hzFitLater(h, gen, vt);
}
function hzFitBatch(h, bars){
  if (!bars.length) return;
  const set = new Set(bars);
  hzFitText(h, b => set.has(b));
  if (h._fitMarks) hlUnclip(h, b => set.has(b));
}
function hzFitLater(h, gen, after){
  if (after){ after.finished.catch(() => {}).then(() => hzFitLater(h, gen)); return; }
  const run = () => {
    if (h._fitGen !== gen || !h.isConnected) return;
    hzFitBatch(h, h._fitPend.splice(0, 6));
    if (h._fitPend.length) hzFitLater(h, gen);
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 400 }); else setTimeout(run, 60);
}
function hzFitNear(h){
  const pend = h._fitPend;
  if (!pend || !pend.length) return;
  const sl = h.querySelector('.hz-vp').scrollLeft, tw = +h.dataset.tw;
  // (while a view change moves, only what comes on screen: the rest waits for it, hzFitFirst)
  const lo = h._fitHold ? sl : sl - tw / 2, hi = h._fitHold ? sl + tw : sl + tw * 1.5;
  const hit = [], keep = [];
  for (const b of pend) (parseFloat(b.style.left) + parseFloat(b.style.width) > lo && parseFloat(b.style.left) < hi ? hit : keep).push(b);
  if (!hit.length) return;
  h._fitPend = keep;
  hzFitBatch(h, hit);
}
// The minimap window's 1.5px outline, as a clip of its box (a rounded rectangle less a
// rounded hole, four points to each quarter circle): the stuck strip and a zoom's change of
// width then move it on the compositor. t: its top; r: how far in its right edge is; b: how
// far below the box its foot is; q: its corner radius (CSS lengths). (1.5px as a border
// draws it: whole device pixels, rounded down)
const HZ_ARC = [[0, 1], [.07612, .61732], [.29289, .29289], [.61732, .07612], [1, 0]];
function hzRing(t, r, b, q){
  const box = (l, t, r, b, q) => {
    const x = (e, s, k) => `calc(${e} ${s} ${q} * ${k})`, pts = [];
    for (const [k, m] of HZ_ARC) pts.push(`${x(l, '+', k)} ${x(t, '+', m)}`);
    for (const [k, m] of [...HZ_ARC].reverse()) pts.push(`${x(r, '-', k)} ${x(t, '+', m)}`);
    for (const [k, m] of HZ_ARC) pts.push(`${x(r, '-', k)} ${x(b, '-', m)}`);
    for (const [k, m] of [...HZ_ARC].reverse()) pts.push(`${x(l, '+', k)} ${x(b, '-', m)}`);
    return [...pts, pts[0]];
  };
  const w = Math.max(1, Math.floor(1.5 * devicePixelRatio)) / devicePixelRatio + 'px';
  return `polygon(evenodd,${[...box('0px', t, `calc(100% - ${r})`, `calc(100% + ${b})`, q),
    ...box(w, `calc(${t} + ${w})`, `calc(100% - ${r} - ${w})`, `calc(100% + ${b} - ${w})`, `(${q} - ${w})`)].join(',')})`;
}
const hzRingCss = document.head.appendChild(document.createElement('style'));
(function hzRingDpr(){
  hzRingCss.textContent = `.hz-brush::after{clip-path:${hzRing('var(--bt)', '0px', 'var(--bb)', 'var(--bq)')}}`;
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', hzRingDpr, { once: true });
})();
// Ruler, minimap window and readout follow the canvas's scroll (no redraw).
function hzSync(h){
  const vp = h.querySelector('.hz-vp'), ppm = +h.dataset.ppm, tw = +h.dataset.tw;
  if (!ppm) return;
  const d0 = +h.dataset.d0, d1 = +h.dataset.d1, full = d1 - d0, sl = vp.scrollLeft;
  hzFitNear(h);
  h.querySelector('.hz-ticks').style.transform = `translateX(${-sl}px)`;
  // a ruler label cut by the left edge would read as a stray digit
  for (const t of h._ticks || []){
    const cut = t.x < sl - 1 && t.x + t.w > sl;
    if (cut !== t.cut){ t.cut = cut; t.el.classList.toggle('cut', cut); }
  }
  // a bar cut by the left edge keeps the start of its title in view
  for (const e of h._edge || []){
    const cut = sl - e.x, pad = cut > 0 && cut < e.w - 48 ? Math.round(cut) : 0;
    if (pad !== e.pad){ e.pad = pad; e.el.style.paddingLeft = pad ? `calc(${pad}px + 6px)` : ''; }
  }
  const a = d0 + sl / ppm, b = Math.min(d1, a + tw / ppm);
  HZ.left[hzKey(h)] = a;
  const f = m => (m - d0) / full * 100;
  // (the window by its width, which only a zoom changes, and a translate, a share of that
  // width; the shades by a scale: no layout. A zoom's motion moves them meanwhile: hzMorph)
  const brush = h.querySelector('.hz-brush'), fa = f(a), fb = f(b), fw = Math.max(1e-3, fb - fa);
  if (!h._zm){
    const w = fw.toFixed(4) + '%';
    if (brush.style.width !== w) brush.style.width = w;
    brush.style.translate = (fa / fw * 100).toFixed(3) + '% 0';
    h.querySelector('.hz-sl').style.scale = (fa / 100).toFixed(5) + ' 1';
    h.querySelector('.hz-sr').style.scale = ((100 - fb) / 100).toFixed(5) + ' 1';
  }
  // (the slider's value is told once a glide has landed, not each frame on the way)
  if (!h._glide){
    const v = String(Math.round(a)), vt = hzHM(a) + ' to ' + hzHM(b);
    if (brush.getAttribute('aria-valuenow') !== v) brush.setAttribute('aria-valuenow', v);
    if (brush.getAttribute('aria-valuetext') !== vt) brush.setAttribute('aria-valuetext', vt);
  }
  // a minimap label under either edge of the window is lifted clear of its outline
  const map = h.querySelector('.hz-map'), mw = +map.dataset.mw;
  if (map._labs && mw){
    const ex = [f(a) / 100 * mw, f(b) / 100 * mw - 2];
    for (const l of map._labs){
      const on = ex.some(e => l.x < e + 2 && l.x + l.w > e);
      if (on !== l.on){ l.on = on; l.el.classList.toggle('on-edge', on); }
    }
  }
  const r = h.querySelector('.hz-read'), txt = `${hzHM(Math.round(a / 5) * 5)}–${hzHM(Math.round(b / 5) * 5)}`;
  if (r.textContent !== txt) r.textContent = txt;
}

function hzPaintNow(h){
  const n = aedtNow(), ppm = +h.dataset.ppm, d0 = +h.dataset.d0, d1 = +h.dataset.d1;
  if (!ppm) return;
  const show = h.dataset.date === n.date && n.min >= d0 && n.min <= d1, x = (n.min - d0) * ppm;
  const line = h.querySelector('.hz-nowl'), pill = h.querySelector('.hz-nowpill'), ov = h.querySelector('.hz-ovnow');
  line.hidden = pill.hidden = ov.hidden = !show;
  line.style.left = `calc(var(--lw) + ${x}px)`;
  pill.style.left = x + 'px';
  ov.style.left = (n.min - d0) / (d1 - d0) * 100 + '%';
  h.querySelectorAll('.hz-ticks .t').forEach(t => { const tx = (+t.dataset.m - d0) * ppm; t.style.visibility = show && tx > x - 62 && tx < x + 18 ? 'hidden' : ''; });
  // The doublet runs under the bars; a bar (or talk) on now draws its stretch of it on its
  // own fill, under its text (--nowx: where the line's centre crosses its padding box).
  // Worked out from the positions the canvas was drawn with, not read from its layout, so
  // this lays nothing out: the line's centre is `x` along the track, a bar's padding box
  // starts its left plus its 3px border, a talk's its share of its session's padding box
  // (less My agenda's margins) plus its 1px border.
  const on = show ? h.querySelectorAll('.hz-bar.is-now, .hz-talk.is-now') : [];
  const ag = h.classList.contains('hz-agenda');
  const padL = el => {
    if (!el.classList.contains('hz-talk')) return parseFloat(el.style.left) + 3;
    const bar = el.closest('.hz-bar'), bl = parseFloat(bar.style.left) + 3 + (ag ? 1 : 0);
    return bl + parseFloat(el.style.left) / 100 * (parseFloat(bar.style.width) - 4 - (ag ? 4 : 0)) + 1;
  };
  for (const el of h.querySelectorAll('.hz-now-in')) el.classList.remove('hz-now-in');
  for (const el of on){
    el.style.setProperty('--nowx', (x - padL(el)).toFixed(1) + 'px');
    el.classList.add('hz-now-in');
  }
}

// Full minimap at the top of the view, slim once its head sticks under the toolbar.
function hzStuck(){
  const h = document.querySelector('#agenda .hz-day');
  // (as the toolbar folds or unfolds the head moves with its edge; tbCompact looks again
  // after. Meanwhile a head the page has taken well below the full bar's edge (Home, a
  // jump) is loose whatever the edge does: it lets go at once)
  if (!h) return;
  // (asked for while a view transition draws the new page: it looks in the first frame
  // the transition shows, not in the middle of the redraw, which it would lay out early)
  if (inVT && viewTx && viewTx.vt){
    if (!hzStuck.wait){
      hzStuck.wait = true;
      const go = () => requestAnimationFrame(() => { hzStuck.wait = false; hzStuck(); });
      viewTx.vt.ready.then(go, go);
    }
    return;
  }
  if (TB.anim){
    if (TB.fullCss > 0 && h.classList.contains('stuck') && h.getBoundingClientRect().top > TB.fullCss + 1) h.classList.remove('stuck');
    return;
  }
  // Stuck once the head has reached its sticky place (its top part under the toolbar):
  // the head keeps its height either way, so toggling moves nothing on the page.
  const top = parseFloat(getComputedStyle(h.querySelector('.hz-top')).top);
  h.classList.toggle('stuck', h.getBoundingClientRect().top < (Number.isFinite(top) ? top : tbEdge()) - 0.5);
}
let hzStuckRaf = 0;
window.addEventListener('scroll', () => {
  if (!hzStuckRaf) hzStuckRaf = requestAnimationFrame(() => { hzStuckRaf = 0; hzStuck(); });
}, { passive: true });

// Scroll the canvas so minute m is at fraction `at` of the visible width.
// Smooth: a glide of our own (hzGlide), at the animation speed setting; else at once.
function hzScrollTo(h, m, at = 0, behavior = hzSmooth()){
  const vp = h.querySelector('.hz-vp'), ppm = +h.dataset.ppm, left = Math.max(0, (m - +h.dataset.d0) * ppm - at * +h.dataset.tw);
  if (behavior === 'smooth') return hzGlide(h, left);
  hzGlideStop(h);
  vp.scrollTo({ left, behavior });
}
function hzGo(root, key){
  const h = root.querySelector('.hz-day');
  if (!h) return;
  const m = hzTargets(+h.dataset.d0, +h.dataset.d1, h.dataset.date)[key];
  if (m !== null && m !== undefined) hzScrollTo(h, key === 'now' ? m : m - 5, key === 'now' ? 0.2 : 0);
}
// Page-scroll a bar to just under the sticky stack (toolbar + slim head); the canvas scrolls itself.
function hzReveal(bar){
  const h = bar.closest('.hz-day'), th = tbEdge();
  const head = h.querySelector('.hz-ruler').offsetHeight + 18;
  window.scrollTo({ top: Math.max(0, scrollY + bar.getBoundingClientRect().top - th - head - 8), behavior: hzSmooth() });
}
// New zoom (minutes across), keeping minute `m` at fraction `at` of the visible width
// (by default the middle of what shows, or of where a glide under way is going). `ms`:
// animated over that long (Fast's, times the speed setting: hzMorph); else at once.
function hzZoom(root, span, m, at, ms){
  const h = root.querySelector('.hz-day'), d0 = +h.dataset.d0, d1 = +h.dataset.d1, cur = +h.dataset.span;
  if (m === undefined){ at = 0.5; m = (h._glide ? h._glide.m : HZ.left[hzKey(h)]) + cur * at; }
  span = span === 'fit' ? 'fit' : Math.max(30, Math.min(d1 - d0, span));
  HZ.zoom[hzZoomKey(hzKey(h))] = span === 'fit' || span >= d1 - d0 - 0.5 ? 'fit' : span;
  const s = span === 'fit' ? d1 - d0 : span;
  hzMorph(h, () => hzDraw(root, m - at * s), ms);
}

/* ---------- zoom and go-to motion ----------
   A new zoom moves the canvas from the old scale to the new (FLIP): what shows is
   measured, the canvas is redrawn exactly as hzDraw draws it, and each piece then moves
   from where it was on screen to where it now is, on the compositor (translates and
   clips; no layout per frame):
   - a bar is laid out once at the wider and taller of its two sizes, with its content
     held at its new size (so its title is wrapped as it will be throughout, and nothing
     re-wraps at the end), and shows the size it has reached as a clip (inset, round 5px),
     its right and bottom border drawn by a cap that moves with the clip (::after); a
     title kept in view at the left edge (hzSync's padding) moves by a translate of its
     text (.hz-in);
   - each lane is held at the taller of its two heights and clipped to the height it has
     reached, and moves to where it will be (the lanes above it grow or shrink): its line
     under the lane above is drawn on its own top meanwhile;
   - ruler labels, grid lines and the now line move by translate; the minimap window, as
     wide as the wider of its two widths, moves by translate and shows its width as clips
     (its outline: hzRing), and the shades scale.
   A piece with nothing to come from starts where the old scale would have drawn it; a
   ruler label or grid line the new scale leaves out stays as a ghost that moves with the
   rest and fades. The animations only lead into the styles hzDraw wrote, and end there.
   A zoom meanwhile starts from wherever things are on screen at that moment (the last
   one's animations stop there), so quick clicks or a pinch never queue. (A bar outlined
   as a clash keeps its outline: it is resized as it is drawn, frame by frame.) */
const HZ_ZOOM_MS = 300, HZ_WHEEL_MS = 180, HZ_GO_MS = 380;
function hzMorphStop(h){
  const z = h._zm;
  if (!z) return;
  h._zm = null;
  for (const a of z.anims) a.cancel();
  for (const g of z.ghosts) g.remove();
  // (the sizes the motion held, back to those hzDraw wrote)
  for (const [el, css] of z.held) el.style.cssText = css;
  for (const e of h._edge || []) if (z.held.has(e.el)) e.pad = NaN;
  for (const el of z.cls) el.classList.remove('hz-zm');
  const root = document.documentElement;
  if (z.anchor !== undefined) requestAnimationFrame(() => { if (!document.querySelector('.hz-rows.hz-zm')) root.style.overflowAnchor = z.anchor; });
  if (h.isConnected) hzSync(h);
}
// Where a piece shows now: its box, or mid-motion, the size its clip has reached.
function hzMorphVis(z, el){
  const m = z && z.at.get(el);
  if (!m) return null;
  const p = m.a.effect.getComputedTiming().progress ?? 0;
  return { w: m.w0 + (m.w1 - m.w0) * p, h: m.h0 + (m.h1 - m.h0) * p };
}
function hzMorph(h, redraw, ms){
  if (!ms || motionReduced() || !h.animate || !h.isConnected){ hzMorphStop(h); redraw(); return; }
  hzGlideStop(h);
  const vp = h.querySelector('.hz-vp'), ticks = h.querySelector('.hz-ticks'), lines = h.querySelector('.hz-lines'), map = h.querySelector('.hz-map');
  const rows = h.querySelector('.hz-rows');
  const keyOf = el => el.dataset.tid ? 't' + el.dataset.tid : 's' + el.dataset.sid;
  const laneOf = ln => (ln.getAttribute('aria-label') || '') + '|' + [...ln.parentElement.children].indexOf(ln);
  // before: where everything shows now (mid-motion included), then the old animations go
  const z0 = h._zm;
  const ppm0 = +h.dataset.ppm, bo0 = lines.getBoundingClientRect().left, to0 = ticks.getBoundingClientRect().left;
  const bars0 = new Map(), lanes0 = new Map(), ticks0 = new Map(), lines0 = new Map(), pads0 = new Map();
  for (const ln of rows.children){
    const tr = ln.querySelector(':scope > .hz-track'), v = tr && hzMorphVis(z0, tr);
    lanes0.set(laneOf(ln), { top: ln.getBoundingClientRect().top, th: tr ? (v ? v.h : tr.offsetHeight) : 0 });
  }
  const edge0 = new Map((h._edge || []).map(e => [e.el.closest('.hz-bar'), e]));
  for (const el of rows.querySelectorAll('.hz-bar')){
    const r = el.getBoundingClientRect(), v = hzMorphVis(z0, el);
    bars0.set(keyOf(el), { x: r.left, w: v ? v.w : r.width, ht: v ? v.h : r.height, top: r.top - el.parentElement.getBoundingClientRect().top });
    // (the padding hzSync gives a bar cut by the left edge, which keeps its title in view;
    // mid-motion, less the translate that stands in for its change)
    const e = edge0.get(el);
    if (e && r.right > 0 && r.left < innerWidth && r.bottom > -120 && r.top < innerHeight + 120){
      const tx = z0 && z0.pads.get(e.el);
      pads0.set(keyOf(el), parseFloat(getComputedStyle(e.el).paddingLeft) + (tx ? (parseFloat(getComputedStyle(tx).translate) || 0) : 0));
    }
  }
  for (const el of ticks.querySelectorAll('span.t[data-m]:not(.hz-ghost)')) ticks0.set(el.dataset.m, { x: el.getBoundingClientRect().left, el });
  for (const el of lines.querySelectorAll('i[data-m]:not(.hz-ghost)')) lines0.set(el.dataset.m, { x: el.getBoundingClientRect().left, el });
  const nowl = h.querySelector('.hz-nowl'), pill0 = (p => p && !p.hidden && p.getBoundingClientRect().left)(h.querySelector('.hz-nowpill'));
  const now0 = !nowl.hidden && nowl.getBoundingClientRect().left;
  const br = h.querySelector('.hz-brush'), sl = h.querySelector('.hz-sl'), sr = h.querySelector('.hz-sr');
  const mr = map.getBoundingClientRect().left + map.clientLeft, bv = hzMorphVis(z0, br), brr = br.getBoundingClientRect();
  const map0 = { x: brr.left - mr, w: bv ? bv.w : brr.width, sl: getComputedStyle(sl).scale, sr: getComputedStyle(sr).scale };
  hzMorphStop(h);
  redraw();
  if (!h.isConnected) return;
  // after: the same pieces as drawn now, each animated from before. All that is read is
  // read first, in the one layout the redraw made; then the writes; then one more layout
  // (the lanes, held at their taller heights); then the animations.
  const ppm1 = +h.dataset.ppm, bo1 = lines.getBoundingClientRect().left, to1 = ticks.getBoundingClientRect().left, k = ppm0 / ppm1;
  const vr = vp.getBoundingClientRect(), lw = h.querySelector('.hz-corner').offsetWidth;
  const xa = vr.left + lw - 40, xb = vr.right + 40, ya = -120, yb = innerHeight + 120;
  const seen = (x, w, y, ht) => x + w > xa && x < xb && y + ht > ya && y < yb;
  const lanes = [...rows.children].map(ln => {
    const tr = ln.querySelector(':scope > .hz-track');
    return { ln, tr, was: lanes0.get(laneOf(ln)), top1: ln.getBoundingClientRect().top, th1: tr ? tr.offsetHeight : 0 };
  });
  const edge = new Map((h._edge || []).map(e => [e.el.closest('.hz-bar'), e]));
  const bars = [];
  for (const el of rows.querySelectorAll('.hz-bar')){
    const r1 = el.getBoundingClientRect(), was = bars0.get(keyOf(el));
    // (from nowhere: where the old scale had it, in its lane as it is now)
    const x0 = was ? was.x : bo0 + (r1.left - bo1) * k, w0 = was ? was.w : r1.width * k;
    if (!seen(r1.left, r1.width, r1.top, r1.height) && !seen(x0, w0, r1.top, r1.height)) continue;
    const top1 = r1.top - el.parentElement.getBoundingClientRect().top;
    const b = { el, x0, w0, x1: r1.left, w1: r1.width, h0: was ? was.ht : r1.height, h1: r1.height, dy: was ? was.top - top1 : 0, key: keyOf(el) };
    b.plain = !el.matches('.has-clash, .has-soft');
    // its content, as laid out now (fractions kept: a title one pixel short wraps anew)
    const pl = r1.left + el.clientLeft, pt = r1.top + el.clientTop;
    if (b.plain) b.kids = [...el.children].map(c => { const q = c.getBoundingClientRect(); return [c, q.left - pl, q.width, q.height, q.top - pt]; });
    // a title kept in view at the left edge: its padding now and before
    const e = edge.get(el), p0 = pads0.get(b.key);
    if (e && (e.pad || p0 !== undefined)){
      const p1 = parseFloat(getComputedStyle(e.el).paddingLeft);
      const tx = e.el.classList.contains('hz-in') ? e.el : e.el.querySelector(':scope > .hz-in');
      if (tx && p0 !== undefined && Math.abs(p0 - p1) > 0.5) b.pad = [e.el, tx, p0 - p1];
    }
    bars.push(b);
  }
  const spans = [];
  for (const el of h.querySelectorAll('.hz-colt, .hz-lines i.cx, .hz-ticks .hz-cx')){
    const r1 = el.getBoundingClientRect(), o0 = el.closest('.hz-ticks') ? to0 : bo0, o1 = el.closest('.hz-ticks') ? to1 : bo1;
    const x0 = o0 + (r1.left - o1) * k;
    if (seen(r1.left, r1.width, r1.top, r1.height) || seen(x0, r1.width * k, r1.top, r1.height)) spans.push([el, x0 - r1.left]);
  }
  const markX = (box, sel) => [...box.querySelectorAll(sel)].map(el => [el, el.getBoundingClientRect().left]);
  const ticks1 = markX(ticks, 'span.t[data-m]'), lines1 = markX(lines, 'i[data-m]');
  const now1 = !nowl.hidden && nowl.getBoundingClientRect().left;
  const pill = h.querySelector('.hz-nowpill'), pill1 = pill && !pill.hidden && pill.getBoundingClientRect().left;
  const brr1 = br.getBoundingClientRect(), x1 = brr1.left - mr, w1 = brr1.width, W = Math.max(map0.w, w1);
  const stuck = h.classList.contains('stuck'), T = stuck ? map.offsetHeight - 14 + 'px' : '0px', Q = stuck ? '3px' : '5px';
  const BB = stuck && matchMedia('(pointer: coarse)').matches ? '28px' : '0px';
  const rad = getComputedStyle(vp).borderBottomLeftRadius;
  // -- writes
  const z = h._zm = { anims: [], ghosts: [], held: new Map(), cls: [], at: new Map(), pads: new Map() };
  const opt = { duration: ms * motionK(), easing: EASE_EM };
  const go = (el, frames, o = opt) => { const a = el.animate(frames, o); z.anims.push(a); return a; };
  const hold = el => { if (!z.held.has(el)) z.held.set(el, el.style.cssText); };
  const zm = el => { el.classList.add('hz-zm'); z.cls.push(el); };
  // lanes: each at the taller of its heights (the page is not to follow: the motion places
  // it, so scroll anchoring stays out of it until the end)
  const anyLane = lanes.some(l => l.was && l.tr && Math.abs(l.was.th - l.th1) > 0.5);
  if (anyLane){
    z.anchor = document.documentElement.style.overflowAnchor;
    document.documentElement.style.overflowAnchor = 'none';
    for (const l of lanes) if (l.was && l.tr && l.was.th > l.th1 + 0.5){ hold(l.tr); l.tr.style.height = l.was.th + 'px'; }
    zm(rows);
  }
  // bars: laid out at the larger size, their content held at the new one
  for (const b of bars){
    if (!b.plain) continue;
    b.W = Math.max(b.w0, b.w1); b.H = Math.max(b.h0, b.h1);
    b.clip = b.W - b.w1 >= 0.5 || b.H - b.h1 >= 0.5 || Math.abs(b.w0 - b.w1) > 0.5 || Math.abs(b.h0 - b.h1) > 0.5;
    if (b.clip) zm(b.el);
    if (b.W - b.w1 < 0.5 && b.H - b.h1 < 0.5) continue;
    for (const [c, l, w, ht, tp] of b.kids){
      hold(c);
      // (the talk marks along its foot stay where its foot will be)
      if (c.classList.contains('hz-mark')){ c.style.left = l + 'px'; c.style.width = w + 'px'; c.style.top = tp + 'px'; c.style.bottom = 'auto'; }
      else { c.style.width = w + 'px'; c.style.height = ht + 'px'; c.style.flex = 'none'; }
    }
    hold(b.el);
    b.el.style.width = b.W + 'px';
    b.el.style.height = b.H + 'px';
  }
  // the minimap window: as wide as the wider of its widths (a stuck strip still on its way
  // lands, so its outline has one motion at a time)
  for (const a of br.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.finish();
  hold(br);
  br.style.width = W + 'px'; br.style.translate = '0px 0px';
  // -- where the lanes now sit (the one more layout)
  if (anyLane) for (const l of lanes){ l.L = l.ln.getBoundingClientRect().top; l.Ht = l.tr ? l.tr.offsetHeight : 0; }
  // -- the motion
  if (anyLane){
    let vpD0 = 0, vpD1 = 0;
    for (const l of lanes){
      if (!l.was) continue;
      const th0 = l.tr ? l.was.th : 0, th1 = l.th1, L = l.L, Ht = l.Ht;
      vpD0 += Ht - th0; vpD1 += Ht - th1;
      const y0 = l.was.top - L, y1 = l.top1 - L;
      if (!seen(xa, 1, L + Math.min(y0, y1), Ht + Math.abs(y1 - y0))) continue;
      const f = { translate: `0px ${y0.toFixed(1)}px` }, t = { translate: `0px ${y1.toFixed(1)}px` };
      if (l.tr && Math.abs(th0 - th1) > 0.5){
        // (clipped to the height it has reached; its own line below goes, the next lane's
        // top draws it)
        const last = l.ln.nextElementSibling ? 1 : 0;
        f.clipPath = `inset(-1px 0 ${(Ht - th0 + last).toFixed(1)}px 0)`; t.clipPath = `inset(-1px 0 ${(Ht - th1 + last).toFixed(1)}px 0)`;
        z.at.set(l.tr, { a: go(l.ln, [f, t]), w0: 0, w1: 0, h0: th0, h1: th1 });
      } else if (Math.abs(y0) > 0.5 || Math.abs(y1) > 0.5) go(l.ln, [f, t]);
    }
    // (the canvas's foot follows the lanes' total)
    if (vpD0 > 0.5 || vpD1 > 0.5){
      const a = go(vp, [{ clipPath: `inset(0 0 ${vpD0.toFixed(1)}px 0 round 0 0 ${rad} ${rad})` }, { clipPath: `inset(0 0 ${vpD1.toFixed(1)}px 0 round 0 0 ${rad} ${rad})` }]);
      z.vpD = () => vpD0 + (vpD1 - vpD0) * (a.effect.getComputedTiming().progress ?? 0);
    }
  }
  for (const b of bars){
    const el = b.el;
    if (!b.plain){
      // (outlined as a clash: resized frame by frame, as it is drawn, so its outline stays)
      const f = { translate: `${(b.x0 - b.x1).toFixed(1)}px ${b.dy.toFixed(1)}px`, width: (parseFloat(el.style.width) + b.w0 - b.w1).toFixed(1) + 'px' }, t = { translate: '0px 0px', width: el.style.width };
      if (Math.abs(b.h0 - b.h1) > 0.5){ f.height = (parseFloat(el.style.height) + b.h0 - b.h1) + 'px'; t.height = el.style.height; }
      go(el, [f, t]);
    } else {
      const f = { translate: `${(b.x0 - b.x1).toFixed(1)}px ${b.dy.toFixed(1)}px` }, t = { translate: '0px 0px' };
      if (b.clip){
        f.clipPath = `inset(0 ${(b.W - b.w0).toFixed(1)}px ${(b.H - b.h0).toFixed(1)}px 0 round 5px)`;
        t.clipPath = `inset(0 ${(b.W - b.w1).toFixed(1)}px ${(b.H - b.h1).toFixed(1)}px 0 round 5px)`;
        go(el, [{ translate: `${(b.w0 - b.W).toFixed(1)}px ${(b.h0 - b.H).toFixed(1)}px` }, { translate: `${(b.w1 - b.W).toFixed(1)}px ${(b.h1 - b.H).toFixed(1)}px` }], { ...opt, pseudoElement: '::after' });
      }
      z.at.set(el, { a: go(el, [f, t]), w0: b.w0, w1: b.w1, h0: b.h0, h1: b.h1 });
    }
    // a title kept in view at the left edge: its new padding, less the old, as a translate
    if (b.pad){ z.pads.set(b.pad[0], b.pad[1]); go(b.pad[1], [{ translate: `${b.pad[2].toFixed(1)}px 0px` }, { translate: '0px 0px' }]); }
  }
  // collapsed groups' ticks and My agenda's clash spans: from where the old scale had them
  for (const [el, dx] of spans) go(el, [{ translate: `${dx.toFixed(1)}px 0px`, width: (parseFloat(el.style.width) * k).toFixed(1) + 'px' }, { translate: '0px 0px', width: el.style.width }]);
  // ruler labels and grid lines: each from where it was (or would have been); those the new
  // scale leaves out move on as ghosts and fade
  const marks = (box, was, now, o0, o1) => {
    const d0 = +h.dataset.d0, keep = new Set();
    for (const [el, x1] of now){
      const m = el.dataset.m, w = was.get(m);
      keep.add(m);
      const x0 = w ? w.x : o0 + (x1 - o1) * k;
      if ((x1 < xa || x1 > xb) && (x0 < xa || x0 > xb)) continue;
      go(el, w ? [{ translate: `${(x0 - x1).toFixed(1)}px 0px` }, { translate: '0px 0px' }]
        : [{ translate: `${(x0 - x1).toFixed(1)}px 0px`, opacity: 0 }, { translate: '0px 0px', opacity: 1 }]);
    }
    for (const [m, w] of was){
      if (keep.has(m)) continue;
      const x1 = o1 + (m - d0) * ppm1;
      if ((x1 < xa || x1 > xb) && (w.x < xa || w.x > xb)) continue;
      const g = w.el.cloneNode(true);
      g.classList.add('hz-ghost');
      g.setAttribute('aria-hidden', 'true');
      g.style.left = ((m - d0) * ppm1).toFixed(1) + 'px';
      g.style.marginLeft = '';
      box.appendChild(g);
      z.ghosts.push(g);
      go(g, [{ translate: `${(w.x - x1).toFixed(1)}px 0px`, opacity: 1 }, { translate: '0px 0px', opacity: 0 }], { ...opt, fill: 'forwards' });
    }
  };
  marks(ticks, ticks0, ticks1, to0, to1);
  marks(lines, lines0, lines1, bo0, bo1);
  if (now0 !== false && now1 !== false) go(nowl, [{ translate: `${(now0 - now1).toFixed(1)}px 0px` }, { translate: '0px 0px' }]);
  // (a pill that was showing moves; it does not fade in again as a new one would)
  if (typeof pill0 === 'number' && typeof pill1 === 'number'){
    for (const a of pill.getAnimations()) a.finish();
    go(pill, [{ translate: `${(pill0 - pill1).toFixed(1)}px 0px` }, { translate: '0px 0px' }]);
  }
  // the minimap window follows (hzSync has set where it ends): moved by a translate, its
  // width a clip of its fill and its outline; the shades scale
  z.at.set(br, { a: go(br, [{ translate: `${map0.x.toFixed(1)}px 0px` }, { translate: `${x1.toFixed(1)}px 0px` }]), w0: map0.w, w1, h0: 0, h1: 0 });
  go(br, [{ clipPath: `inset(${T} ${(W - map0.w).toFixed(1)}px calc(0px - ${BB}) 0 round ${Q})` }, { clipPath: `inset(${T} ${(W - w1).toFixed(1)}px calc(0px - ${BB}) 0 round ${Q})` }], { ...opt, pseudoElement: '::before' });
  go(br, [{ clipPath: hzRing(T, (W - map0.w).toFixed(1) + 'px', BB, Q) }, { clipPath: hzRing(T, (W - w1).toFixed(1) + 'px', BB, Q) }], { ...opt, pseudoElement: '::after' });
  go(sl, [{ scale: map0.sl }, { scale: sl.style.scale }]);
  go(sr, [{ scale: map0.sr }, { scale: sr.style.scale }]);
  // done: ghosts go; the pieces are where hzDraw put them
  Promise.all(z.anims.map(a => a.finished)).then(() => { if (h._zm === z) hzMorphStop(h); }, () => {});
}
// Go-to (Morning, Afternoon, Evening, Now, a click on the minimap): the canvas glides to
// `left` (px) over HZ_GO_MS times the speed setting, on the standard ease; the ruler and
// minimap follow it as they follow any scroll (hzSync). A new glide starts from wherever
// this one is; a wheel, touch, drag or key on the canvas stops it where it is; a redraw
// (a zoom, a resize) lands at its end.
const hzEase = (() => {   // cubic-bezier(.2,0,0,1), as EASE
  const bz = (a, b, t) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  return x => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++){ const m = (lo + hi) / 2; if (bz(.2, 0, m) < x) lo = m; else hi = m; } return bz(0, 1, (lo + hi) / 2); };
})();
function hzGlideStop(h){
  const g = h && h._glide;
  if (!g) return;
  h._glide = null;
  cancelAnimationFrame(g.raf);
}
function hzGlide(h, left){
  const vp = h.querySelector('.hz-vp');
  hzGlideStop(h);
  left = Math.max(0, Math.min(vp.scrollWidth - vp.clientWidth, left));
  const from = vp.scrollLeft, d = left - from;
  if (motionReduced() || Math.abs(d) < 1){ vp.scrollLeft = left; return; }
  const dur = HZ_GO_MS * motionK(), t0 = performance.now();
  const g = h._glide = { m: +h.dataset.d0 + left / +h.dataset.ppm, raf: 0 };
  const step = now => {
    if (h._glide !== g) return;
    if (!vp.isConnected){ h._glide = null; return; }
    const t = Math.min(1, (now - t0) / dur);
    vp.scrollLeft = from + d * hzEase(t);
    if (t < 1) g.raf = requestAnimationFrame(step);
    else { h._glide = null; hzSync(h); }
  };
  g.raf = requestAnimationFrame(step);
}

// A horizontal card whose text is cut (a clamped or one-line title, speakers left out, a
// narrow card showing only its code) opens in full on hover (a mouse) or keyboard focus,
// like the vertical view's: a copy over the card at its left edge and width (a narrow one
// widens to 11rem) that grows down over the cards below (up, near the bottom of the
// screen), adding the convenors and any clash note. It moves nothing, sits inside the
// day (not the side-scrolling canvas, so nothing clips it) under the sticky head, and goes
// on leaving, scrolling, a click or Escape. Touch keeps a tap for the details.
const hzPop = { el: null, src: null, y: 0, titled: [] };
function hzPopHide(){
  const p = hzPop.el;
  if (p && !p.hidden){ p.hidden = true; p.textContent = ''; }
  for (const [x, t] of hzPop.titled) x.setAttribute('title', t);
  hzPop.titled = []; hzPop.src = null;
}
function hzPopHtml(el){
  if (el.classList.contains('hz-talk')){
    const hit = talkById(el.dataset.tid);
    if (!hit) return '';
    const t = hit.t, sp = t.sp.map(p => p.n).join(', ');
    return `<span class="hz-ptt">${esc(t.s)}–${esc(t.e)}</span><span class="hz-ptl">${state.starred.has(t.id) ? '<span class="hz-star">★</span> ' : ''}${hl(t.t)}</span>${sp ? `<span class="hz-pts">${hl(sp)}</span>` : ''}`;
  }
  const bar = el.closest('.hz-bar'), hit = bar.dataset.tid && talkById(bar.dataset.tid), s = hit ? hit.s : slotById(bar.dataset.sid);
  const inn = el.querySelector('.hz-in');
  let html = '';
  if (inn){
    // the card's own text, without the sizes, cuts and ids its fitting gave it
    const c = inn.cloneNode(true);
    for (const x of [c, ...c.querySelectorAll('*')]) for (const a of [...x.attributes]) if (a.name === 'style' || a.name === 'hidden' || a.name === 'id' || a.name.startsWith('data-')) x.removeAttribute(a.name);
    html = [...c.children].map(x => x.outerHTML).join(' ');
  } else if (s){
    const t = hit && hit.t;
    html = `<span class="hz-title">${hl(t ? t.t : s.title)}</span><span class="hz-meta">${t ? esc(t.s + '–' + t.e) : esc(s.start + '–' + s.end) + (s.room ? HZ_SEP + hl(s.room) : '')}</span>`;
  }
  if (s && !hit && s.conv.length) html += `<span class="hz-pconv">Convened by ${hl(s.conv.join(', '))}</span>`;
  for (const n of (bar.getAttribute('title') || '').split('\n').slice(1)) html += `<span class="${/^Clash/.test(n) ? 'hz-pnote' : /^Possible clash/.test(n) ? 'hz-pnote soft' : 'hz-pconv'}">${esc(n)}</span>`;
  return html;
}
function hzPopShow(el, h, mouse){
  if (hzPop.src === el && hzPop.el && !hzPop.el.hidden) return;
  hzPopHide();
  const isTalk = el.classList.contains('hz-talk');
  const r = el.getBoundingClientRect(), vr = h.querySelector('.hz-vp').getBoundingClientRect();
  const L = vr.left + h.querySelector('.hz-corner').offsetWidth, R = vr.right;
  if (r.right < L + 4 || r.left > R - 4 || !r.height) return;
  const cut = el.classList.contains('hz-nar') || !el.querySelector('.hz-in, .hz-tl') || [...el.querySelectorAll('.hz-title, .hz-tl, .hz-ts, .hz-meta, .hz-sp, .hz-of, .hz-inl')]
    .some(x => x.hidden || x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1 || getComputedStyle(x).display === 'none');
  const html = hzPopHtml(el);
  if (!html) return;
  let p = hzPop.el;
  if (!p || p.parentElement !== h){
    if (p) p.remove();
    p = hzPop.el = document.createElement('div');
    p.setAttribute('aria-hidden', 'true');
    h.appendChild(p);
  }
  p.className = 'hz-pop' + (isTalk ? ' tk' + (el.classList.contains('mine') ? ' mine' : el.classList.contains('dim') ? ' dim' : '') : el.closest('.hz-bar').classList.contains('ctx') ? ' ctx' : '');
  const cs = getComputedStyle(isTalk ? el : el.closest('.hz-bar'));
  for (const k of ['--c', '--cbg']) p.style.setProperty(k, cs.getPropertyValue(k));
  const rem = remPx(), left0 = Math.max(r.left, L);
  const w = Math.min(R - L, Math.max(Math.min(r.right, R) - left0, 11 * rem)), left = Math.max(L, Math.min(left0, R - w));
  // (measured at the day's top, so it never lengthens the page)
  p.style.transition = 'none';
  p.style.top = '0px';
  p.style.width = w + 'px';
  p.style.height = 'auto';
  p.innerHTML = html;
  p.hidden = false;
  const nh = Math.max(p.offsetHeight, r.height);
  if (!cut && nh <= r.height + 2){ p.hidden = true; p.textContent = ''; return; }
  hzPop.src = el; hzPop.y = scrollY;
  // under the sticky head; near the bottom of the screen it grows up instead
  const lim = Math.max(h.querySelector('.hz-top').getBoundingClientRect().bottom + 2, 8), bot = innerHeight - 8;
  const top0 = Math.max(r.top, lim), hh = Math.min(nh, Math.max(bot - lim, r.height)), top = top0 + hh > bot ? Math.max(lim, bot - hh) : top0;
  const hd = h.getBoundingClientRect(), ox = hd.left + h.clientLeft, oy = hd.top + h.clientTop;
  p.style.left = (left - ox) + 'px';
  if (motionReduced()){ p.style.top = (top - oy) + 'px'; p.style.height = hh + 'px'; p.style.transition = ''; }
  else {
    p.style.top = (top0 - oy) + 'px';
    p.style.height = Math.max(1, r.bottom - top0) + 'px';
    p.offsetHeight;
    p.style.transition = '';
    p.style.top = (top - oy) + 'px';
    p.style.height = hh + 'px';
  }
  // the card's own tooltip would only repeat it
  if (mouse) for (const x of [el, el.classList.contains('hz-head') ? el.parentElement : null])
    if (x && x.getAttribute('title')){ hzPop.titled.push([x, x.getAttribute('title')]); x.removeAttribute('title'); }
}
// A keyboard-focused card keeps its copy: the focus scroll moves it, so it is shown
// again where the card lands once the scrolling stops.
let hzPopRe = 0, hzPopGap = 0;
function hzPopScrolled(){
  const src = hzPop.src;
  if (!src) return;
  const keyed = src.matches(':focus-visible'), h = src.closest('.hz-day');
  hzPopHide();
  clearTimeout(hzPopRe);
  if (keyed && h) hzPopRe = setTimeout(() => { if (document.activeElement === src && src.isConnected) hzPopShow(src, h, false); }, 140);
}
window.addEventListener('scroll', () => { if (hzPop.src && Math.abs(scrollY - hzPop.y) > 1) hzPopScrolled(); }, { passive: true });
// The colour key's spectral rule (in Display options): hover near a line, or touch the
// scale and slide along it, to name the nearest line; the legend entry for it lights up too,
// and pointing at a legend entry lights its line. The dialog is in the page from the start
// (only hidden while closed), so its parts are found once; positions are measured as needed.
(function(){
  const sc = document.querySelector('#colourKey .sp-scale'); if (!sc) return;
  const tip = sc.querySelector('.sp-tip'), lines = [...sc.querySelectorAll('i[data-n]')];
  const legend = [...document.querySelectorAll('#colourKey .sp-legend li[data-k]')];
  const entry = k => legend.find(li => li.dataset.k === k);
  let hot = null, tapT = 0, scrub = false;
  const hide = () => {
    clearTimeout(tapT); scrub = false;
    if (!hot) return;
    hot.classList.remove('sp-hot'); entry(hot.dataset.k)?.classList.remove('sp-hot');
    hot = null; sc.classList.remove('sp-on'); tip.hidden = true;
  };
  const pick = best => {
    if (best === hot) return;
    if (hot){ hot.classList.remove('sp-hot'); entry(hot.dataset.k)?.classList.remove('sp-hot'); }
    hot = best; hot.classList.add('sp-hot'); sc.classList.add('sp-on');
    entry(hot.dataset.k)?.classList.add('sp-hot');
    tip.firstChild.textContent = hot.dataset.n; tip.lastChild.textContent = hot.dataset.d;
    tip.style.setProperty('--hc', hot.classList.contains('sp-na') ? 'var(--na)' : getComputedStyle(hot).backgroundColor);
    tip.hidden = false;
    const r = sc.getBoundingClientRect(), b = hot.getBoundingClientRect(), cx = b.left + b.width / 2 - r.left, w = tip.offsetWidth;
    const left = Math.max(0, Math.min(r.width - w, cx - w / 2));
    tip.style.left = left + 'px'; tip.style.setProperty('--ax', (cx - left) + 'px');
  };
  const show = (x, reach) => {
    let best = null, bd = 1e9;
    for (const l of lines){ const b = l.getBoundingClientRect(), d = Math.abs(b.left + b.width / 2 - x); if (d < bd){ bd = d; best = l; } }
    if (!best || bd > reach){ hide(); return; }
    pick(best);
  };
  const mouse = e => e.pointerType === 'mouse' || e.pointerType === 'pen';
  sc.addEventListener('pointermove', e => {
    if (mouse(e)) show(e.clientX, 24);
    else if (scrub) show(e.clientX, 40);
  });
  sc.addEventListener('pointerleave', e => { if (mouse(e)) hide(); });
  // (a touch picks the nearest line and may slide along the scale; the readout stays a
  // moment after the finger lifts. The scale lets vertical pans through to the sheet.)
  sc.addEventListener('pointerdown', e => {
    if (mouse(e)) return;
    clearTimeout(tapT); scrub = true; show(e.clientX, 40);
  });
  const lift = () => { if (!scrub) return; scrub = false; clearTimeout(tapT); if (hot) tapT = setTimeout(hide, 3200); };
  sc.addEventListener('pointerup', lift);
  sc.addEventListener('pointercancel', lift);
  for (const li of legend){
    const l = lines.find(x => x.dataset.k === li.dataset.k);
    if (!l) continue;
    li.addEventListener('pointerenter', e => { if (mouse(e)) pick(l); });
    li.addEventListener('pointerleave', e => { if (mouse(e) && hot === l) hide(); });
  }
  document.addEventListener('pointerdown', e => { if (hot && !sc.contains(e.target)) hide(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  // (the readout is placed when shown: any scroll, of the page or the dialog, puts it away)
  document.addEventListener('scroll', hide, { passive: true, capture: true });
  sc.closest('dialog')?.addEventListener('close', hide);
})();
document.addEventListener('keydown', e => { if (e.key === 'Escape') hzPopHide(); });
function hzInit(root){
  const h = root.querySelector('.hz-day');
  if (!h) return;
  const ctl = root.querySelector('.hz-ctl'), vp = h.querySelector('.hz-vp'), map = h.querySelector('.hz-map');
  const date = h.dataset.date, d0 = +h.dataset.d0, d1 = +h.dataset.d1;
  ctl.addEventListener('click', e => {
    const zb = e.target.closest('[data-hzzoom]'), gb = e.target.closest('[data-hzgo]');
    if (zb) hzZoom(root, zb.dataset.hzzoom === 'fit' ? 'fit' : +zb.dataset.hzzoom, undefined, undefined, HZ_ZOOM_MS);
    else if (gb) hzGo(root, gb.dataset.hzgo);
  });
  let raf = 0;
  vp.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; hzSync(h); }); }, { passive: true });
  // a hand on the canvas takes over from a glide (hzGlide)
  for (const t of ['wheel', 'pointerdown', 'touchstart', 'keydown']) vp.addEventListener(t, () => hzGlideStop(h), { passive: true });
  // ctrl/cmd + wheel (a trackpad pinch arrives as ctrl + wheel) zooms around the pointer
  let zf = 1, zx = 0, zraf = 0;
  vp.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zf *= Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0025));
    zx = e.clientX;
    if (zraf) return;
    zraf = requestAnimationFrame(() => {
      zraf = 0;
      const tw = +h.dataset.tw, cur = +h.dataset.span, rect = vp.getBoundingClientRect();
      const lw = h.querySelector('.hz-corner').offsetWidth;
      const at = Math.max(0, Math.min(1, (zx - rect.left - lw) / tw));
      const m = HZ.left[hzKey(h)] + at * cur;
      hzZoom(root, cur * zf, m, at, HZ_WHEEL_MS);
      zf = 1;
    });
  }, { passive: false });
  // A touch can scroll the page or pinch from this strip. Only a horizontal
  // drag, or an uncancelled tap, changes the calendar's position.
  let mapPointer = null;
  map.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || mapPointer !== null) return;
    const rect = map.getBoundingClientRect(), W = +h.dataset.w, k = W / rect.width;
    if (!rect.width || !Number.isFinite(k)) return;
    const id = e.pointerId, touch = e.pointerType === 'touch';
    const onBrush = !!e.target.closest('.hz-brush'), x0 = e.clientX, y0 = e.clientY, sl0 = vp.scrollLeft;
    const centre = (x, behavior) => hzScrollTo(h, d0 + (x - rect.left) / rect.width * (d1 - d0), 0.5, behavior);
    mapPointer = id;
    try { map.setPointerCapture(id); } catch (_) {}
    if (!touch) e.preventDefault();
    let moved = false, vertical = false;
    const mv = ev => {
      if (ev.pointerId !== id || vertical) return;
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved && touch && Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)){ vertical = true; return; }
      if (Math.abs(dx) > (touch ? 6 : 3)) moved = true;
      if (!moved) return;
      if (onBrush) vp.scrollLeft = sl0 + dx * k;
      else centre(ev.clientX, 'instant');
    };
    const end = ev => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      map.removeEventListener('lostpointercapture', end);
      mapPointer = null;
      if (ev.type === 'pointerup' && !moved && !vertical && !onBrush &&
          Math.hypot(ev.clientX - x0, ev.clientY - y0) <= (touch ? 8 : 4)) centre(x0);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    map.addEventListener('lostpointercapture', end);
  });
  h.querySelector('.hz-brush').addEventListener('keydown', e => {
    const step = { ArrowLeft: -30, ArrowRight: 30, PageUp: -120, PageDown: 120 }[e.key];
    if (step) hzScrollTo(h, HZ.left[hzKey(h)] + step, 0, 'instant');
    else if (e.key === 'Home') hzScrollTo(h, d0, 0, 'instant');
    else if (e.key === 'End') hzScrollTo(h, d1, 1, 'instant');
    else return;
    e.preventDefault();
  });
  h.addEventListener('click', e => {
    const st = e.target.closest('[data-hzstep]');
    if (st){
      const cur = +h.dataset.span, levels = [30, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
      const next = +st.dataset.hzstep > 0 ? levels.find(v => v > cur + 1) : [...levels].reverse().find(v => v < cur - 1);
      hzZoom(root, next || (d1 - d0), undefined, undefined, HZ_ZOOM_MS);
      return;
    }
    const g = e.target.closest('[data-hzgrp]');
    if (!g) return;
    const k = g.dataset.hzgrp;
    HZ.collapsed.has(k) ? HZ.collapsed.delete(k) : HZ.collapsed.add(k);
    hzDraw(root);
    h.querySelector(`[data-hzgrp="${k}"]`)?.focus({ preventScroll: true });
  });
  // hover/focus text for talks too small to print
  let tip = document.getElementById('hzTip');
  if (!tip){ tip = document.createElement('div'); tip.id = 'hzTip'; tip.hidden = true; document.body.appendChild(tip); }
  const showTip = e => {
    // a mouse or keyboard focus opens the card in full (hzPopShow); a touch keeps the tip
    const card = e.target.closest && e.target.closest('.hz-talk, button.hz-bar, .hz-head');
    clearTimeout(hzPopGap);
    if (card && (e.type === 'focusin' ? card.matches(':focus-visible') : e.pointerType === 'mouse')){ tip.hidden = true; hzPopShow(card, h, e.type !== 'focusin'); return; }
    // the gap between two cards: keep the copy a moment, so a move along a row
    // goes from one card's copy to the next without a blank
    if (e.pointerType === 'mouse' && hzPop.src && !hzPop.src.matches(':focus-visible')){ tip.hidden = true; hzPopGap = setTimeout(hzPopHide, 220); return; }
    hzPopHide();
    const t = e.target.closest && e.target.closest('.hz-talk');
    // every talk card in My agenda; in the program, those whose text is cut
    const cut = t && (h.classList.contains('hz-agenda') || h.classList.contains('hz-tick') || h.classList.contains('hz-mid') || t.classList.contains('hz-nar') || !!t.querySelector('.hz-clamp, [hidden]'));
    if (!t || !cut){ tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
    const r = t.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (r.top - hh - 8 < 8 ? r.bottom + 8 : r.top - hh - 8) + 'px';
  };
  vp.addEventListener('pointerover', showTip);
  vp.addEventListener('focusin', showTip);
  vp.addEventListener('pointerleave', () => { tip.hidden = true; clearTimeout(hzPopGap); if (!(hzPop.src && hzPop.src.matches(':focus-visible'))) hzPopHide(); });
  vp.addEventListener('focusout', e => { tip.hidden = true; if (hzPop.src && hzPop.src.contains(e.target)) hzPopHide(); });
  vp.addEventListener('scroll', () => { tip.hidden = true; hzPopScrolled(); }, { passive: true });
  vp.addEventListener('click', hzPopHide);
  hzStuck();
  hzDraw(root);
}

// Vertical day view: time runs down the page, one column per stream family
// (adaptive sub-columns share the width by how many sessions run side by side),
// with plenaries and breaks as full-width bands and sticky column heads.
// Grid rows are the day's start times: a heading row for each time a session
// starts and, where talks are shown (Talks mode, or My agenda's sessions with
// saved or matching talks), a row for each time a talk starts. A card that shows talks spans
// its rows with a subgrid and puts each talk on the row of its start time, so
// reading across from a time label meets every talk that starts then. Phones
// get a single list grouped by start time instead of the grid.
let vtPick = 'all';
let vtWidth = 0;
// the one clash mark, the fringe (.cx-fr), as in the list and My agenda
const VT_CX_ICO = '<i class="cx-fr" aria-hidden="true"></i>';
// and a possible clash's lighter mark: an open, dashed plate (.cx-po)
const VT_CXS_ICO = '<i class="cx-po" aria-hidden="true"></i>';
const VT_COLS = [
  { key:'phys',   label:'AIP physics groups', short:'AIP groups', col:'var(--aip)', of:s => s.cat === 'aip' },
  { key:'anzcop', label:'ANZCOP', short:'ANZCOP', col:'var(--anzcop)', of:s => s.cat === 'anzcop' },
  { key:'commad', label:'COMMAD', short:'COMMAD', col:'var(--commad)', of:s => s.cat === 'commad' },
  { key:'focus',  label:'Focus sessions', short:'Focus', col:'var(--focus)', of:s => s.cat === 'focus' },
  { key:'misc',   label:'Posters and Edu', short:'Posters, Edu', col:'var(--poster)', of:s => ['poster','edu'].includes(s.cat) },
  { key:'event',  label:'Forums & meetings', short:'Forums, Meetings', col:'var(--special)', of:() => true },
];
const VT_BAND_CATS = ['plenary','events','special','business','social'];
const VT_TRACK_REM = 7.5;   // narrowest sub-column

// Titles may break after a slash ("Atomic/Molecular") rather than mid-word.
const vtWbr = h => h.replace(/([^<])\/(?=\S)/g, '$1/<wbr>');
// My agenda's one column: saved items in time order, side by side where they overlap.
const VT_MINE = { key:'mine', label:'My agenda', short:'My agenda', col:'var(--accent)', of:() => true };

// Unlike the proportional Horizontal and All week calendars, Vertical day
// packs rows by content. Keep a sliver of breathing room for actual downtime
// and around scheduled tea/lunch breaks, but never split an ongoing session.
function vtBreakBefore(entries){
  const gaps = new Set(), starts = new Map(), breaks = new Set();
  for (const e of entries){
    const a = toMin(e.start), b = toMin(e.end);
    starts.set(a, Math.max(starts.get(a) || 0, b));
    if (!e.t && e.cat === 'social' && /\b(tea|lunch|break)\b/i.test((e.s || e).title)){
      breaks.add(a); breaks.add(b);
    }
  }
  let end = -1;
  for (const [a, b] of [...starts].sort(([p], [q]) => p - q)){
    if (end >= 0 && (a > end || (a === end && breaks.has(a)))) gaps.add(a);
    end = Math.max(end, b);
  }
  return gaps;
}

function vtDayView(day){
  const slots = dayEntries(day), agenda = dvAgenda();
  const gaps = vtBreakBefore(agenda ? slots : day.slots);
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const who = t => t.sp.map(p => p.n).join(', ');
  // My agenda opens a saved session on its talks when some are starred (starred
  // posters only, as a list) or its search finds some; the program shows talks in Talks mode
  const talksOf = e => agenda ? (e.t ? [] : e.s.cat === 'poster' ? e.s.talks.filter(t => e.inner.has(t.id)) : e.s.talks)
    : e.s.cat === 'poster' ? [] : e.s.talks.filter(t => talkMatches(t, e.s));
  const merged = e => agenda && e.inner && e.inner.size > 0;
  const hitSess = e => agenda && !merged(e) && !e.t && e.hits && e.hits.size > 0;
  const isOpen = e => (merged(e) || hitSess(e) || (!agenda && state.programTalks)) && talksOf(e).length > 0;
  const listOnly = e => e.s.cat === 'poster';
  const star = id => state.starred.has(id) ? '<span class="vt-star" aria-label="In my agenda">★</span> ' : '';
  const isBandCat = e => !agenda && VT_BAND_CATS.includes(e.cat);
  const regular = slots.filter(s => !isBandCat(s));
  const overlaps = (s, o) => toMin(s.start) < toMin(o.end) && toMin(o.start) < toMin(s.end);
  const colOf = e => agenda ? VT_MINE : VT_COLS.find(c => c.of(e.s));
  const bands = [], colSlots = {};
  for (const c of agenda ? [VT_MINE] : VT_COLS) colSlots[c.key] = [];
  for (const s of slots){
    if (isBandCat(s) && !regular.some(o => overlaps(s, o))) bands.push(s);
    else colSlots[colOf(s).key].push(s);
  }
  const cols = (agenda ? [VT_MINE] : VT_COLS).filter(c => colSlots[c.key].length).map(c => ({ ...c }));
  // The day heading sits between previous/next day buttons; the whole view is
  // one focusable box, so arrow keys work on it (vtDayNav below).
  const step = d => { const i = vtDayStep(d); return i < 0 ? null : DATA.days[i]; };
  const go = (d, to) => to
    ? `<button type="button" class="vt-go ${d < 0 ? 'prev' : 'next'}" data-vtgo="${d}" aria-label="${d < 0 ? 'Previous' : 'Next'} day, ${esc(to.label)}" title="${d < 0 ? 'Previous' : 'Next'} day: Alt + ${d < 0 ? 'Left' : 'Right'} arrow, or ${d < 0 ? 'Left' : 'Right'} arrow once the timetable is scrolled to its ${d < 0 ? 'left' : 'right'} edge">${d < 0 ? '<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M6 1 2 6l4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}${esc(to.label.split(' ')[0])}<span class="vt-god"> ${esc(to.label.split(' ').slice(1).join(' '))}</span>${d > 0 ? '<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M2 1l4 5-4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</button>`
    : `<span class="vt-go none"></span>`;
  const head = `<div class="vt-day${agenda ? ' vt-agenda' : ''}" tabindex="-1" data-date="${day.date}"><div class="vt-daynav">${go(-1, step(-1))}<h2 class="cal-day-title" tabindex="-1">${esc(day.label)}<span class="vt-yr"> 2026</span></h2>${go(1, step(1))}</div>${agenda ? dvKey(slots) : ''}`;

  // One card. With `rows` the card shows its talks on the grid rows given
  // (subgrid); without, talks (if open) are a plain list under the heading.
  const card = (e, o) => {
    const s = e.s, [col, bg] = CAT_COLORS[s.cat];
    const tk = talksOf(e), open = isOpen(e), nTalk = s.talks.length;
    const label = s.grp ? s.grp : DATA.cats[s.cat];
    const clash = dvClashText(e), soft = dvSoftText(e);
    const conv = e.t ? `<span class="vt-conv" title="${esc(s.title)}">in ${esc(s.title)}</span>`
      : s.conv.length ? `<span class="vt-conv" title="Convened by ${esc(s.conv.join(', '))}">${s.conv.map(hl).join(', ')}</span>`
      : s.room && s.room !== 'Belinda Hutchinson Building' ? `<span class="vt-conv rm">${hl(s.room)}</span>` : '<span></span>';
    // "N talks" is part of the card's text: the card opens the session's details, talks
    // and all. A search that finds only some of them says how many.
    const count = `${nTalk} ${s.cat === 'poster' ? 'poster' : 'talk'}${nTalk > 1 ? 's' : ''}`;
    const found = hitSess(e) ? e.hits.size : !agenda && !open && tk.length < nTalk ? tk.length : 0;
    const tally = merged(e) ? `${count}, <span aria-hidden="true">★ ${e.inner.size}</span><span class="visually-hidden">${e.inner.size} saved</span>` : found ? `${count}, ${found} matching`
      : !e.t && nTalk && !open ? count : '';
    const tog = tally ? `<span class="vt-count">${tally}</span>` : '';
    const talkBtn = (t, style) => {
      const mine = agenda ? (e.inner.has(t.id) ? ' mine' : e.hits.has(t.id) ? ' hit' : ' dim') : '';
      return `<button type="button" class="vt-tk${mine}" data-tid="${t.id}" style="${style}" title="${esc(t.t + (t.sp.length ? ' — ' + who(t) : ''))}" data-date="${day.date}" data-s="${t.s}" data-e="${t.e}" data-session-detail="${s.id}" data-talk-detail="${t.id}"><span class="vt-ttl"><span class="vt-ttime">${agenda && mine === ' mine' ? '<i class="k-ic" aria-hidden="true"></i>' : ''}${t.s}</span> ${star(t.id)}${vtWbr(hl(t.t))}</span>${t.sp.length ? `<span class="vt-tsp">${hl(who(t))}</span>` : ''}</button>`;
    };
    let talks = '';
    if (open && o.rows && !listOnly(e)){
      const { a, b, lineR, lineAt } = o.rows;
      tk.forEach((t, i) => {
        const r0 = Math.min(b - 1, Math.max(a + 1, lineR.get(Math.max(toMin(t.s), toMin(e.start)))));
        // a talk runs to the next talk's row (or the card's end) when they are back to back
        const next = tk[i + 1];
        let r1 = Math.min(b, toMin(t.e) >= toMin(e.end) ? b : lineAt(toMin(t.e)));
        if (next) r1 = toMin(t.e) >= toMin(next.s) ? lineR.get(toMin(next.s)) : Math.min(r1, lineR.get(toMin(next.s)));
        talks += talkBtn(t, `grid-row:${r0 - a + 1} / ${Math.max(r0 + 1, r1) - a + 1}`);
      });
    } else if (open){
      talks = `<div class="vt-talks">${tk.map(t => talkBtn(t, '')).join('')}</div>`;
    }
    const cls = 'vt-card' + (o.band ? ' band' : '') + (open && o.rows && !listOnly(e) ? ' sub' : '') + (open ? ' open' : '')
      + (clash ? ' has-clash' : soft ? ' has-soft' : '') + (e.ctx ? ' ctx' : '') + (e.t ? ' is-talk' : '');
    const badge = clash ? `<span class="vt-cx" title="${esc(clash)}">${VT_CX_ICO}Clash</span>` : soft ? `<span class="vt-cx soft" title="${esc(soft)}">${VT_CXS_ICO}Possible</span>` : '';
    const desc = [clash, soft].filter(Boolean).join('. ');
    const what = e.ctx ? ' title="Shown for your starred talks; the session is not in My agenda"' : '';
    const ids = e.t ? `data-tid="${e.t.id}" data-in-sid="${s.id}"` : `data-sid="${s.id}"`;
    return `<div class="${cls}" style="--c:${col};--cbg:${bg};${o.place || ''}" ${ids} data-col="${colOf(e).key}" data-date="${day.date}" data-start="${toMin(e.start)}" data-end="${toMin(e.end)}"${what}>
      <div class="vt-hd"><button type="button" class="vt-open" data-session-detail="${s.id}" data-talk-detail="${dvTid(e)}"${desc ? ` aria-description="${esc(desc)}"` : ''}>
        <span class="vt-top">${agenda ? dvKind(e) : ''}<span class="vt-time">${e.start}–${e.end}</span>${badge}<span class="vt-badge">${esc(label)}</span></span>
        <span class="vt-title" title="${esc(e.title)}">${e.star ? star(e.t ? e.t.id : s.id) : ''}${vtWbr(hl(e.title))}</span>${e.t && e.t.sp.length ? `<span class="vt-tsp">${hl(who(e.t))}</span>` : ''}
        <span class="vt-foot">${conv}${tog}</span></button></div>${talks}</div>`;
  };

  if (PHONE_MQ.matches && !agenda){
    // Phone: one list grouped by start time, filtered by the stream chips.
    const pickKey = vtPick !== 'all' && cols.some(c => c.key === vtPick) ? vtPick : 'all';
    let html = head + `<div class="vt-picker" role="group" aria-label="Show stream"><button type="button" data-vtpick="all" aria-pressed="${pickKey === 'all'}">All<small>${slots.length}</small></button>${cols.map(c => `<button type="button" style="--c:${c.col}" data-vtpick="${c.key}" aria-pressed="${pickKey === c.key}">${esc(c.short)}<small>${colSlots[c.key].length}</small></button>`).join('')}</div>`;
    const shown = s => pickKey === 'all' || colOf(s).key === pickKey || (pickKey === 'event' && bands.includes(s));
    const groups = new Map();
    slots.filter(shown).forEach(s => { const k = toMin(s.start); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
    html += `<section class="vt-list" aria-label="Timetable by time">`;
    for (const [m, g] of groups){
      html += `<div class="vt-lh${gaps.has(m) ? ' vt-after-break' : ''}">${hhmm(m)}<small>${g.length} session${g.length > 1 ? 's' : ''} starting</small></div><div class="vt-lb" data-m="${m}">${g.map(s => card(s, { band: bands.includes(s) })).join('')}</div>`;
    }
    if (!groups.size) html += '<p class="vt-none">Nothing in this stream today.</p>';
    return html + '</section></div>';
  }

  // Clusters of overlapping sessions per column, with greedy lanes.
  const cells = [];
  const at = s => toMin(s.start), to = s => toMin(s.end);
  // (My agenda: lanes kept in their order with "Show full sessions" off, dvOffRank)
  const rank = agenda ? dvOffRank(day, off => laneMap(packLanes(off, at, to))) : null;
  for (const c of cols){
    for (const cl of packLanes(colSlots[c.key], at, to, rank))
      cells.push({ col:c, slots: cl.items.map(it => it.x), start: cl.start, end: cl.end, lanes: { length: cl.lanes }, lane: new Map(cl.items.map(it => [it.x, it.lane])) });
    c.demand = Math.max(1, ...cells.filter(x => x.col === c).map(x => x.lanes.length));
  }
  // Share the width: each stream gets one sub-column per session running side
  // by side (its demand), so no card stacks under another and every card and
  // talk keeps its own start-time row; the sub-columns share the width equally.
  // If they would be narrower than VT_TRACK_REM, the grid scrolls sideways
  // inside its own box (time column and heads stay put).
  const R = remPx(), GAP = 6;
  vtWidth = document.getElementById('agenda').clientWidth || 1200;
  const avail = vtWidth - 3.1 * R - GAP;
  cols.forEach(c => { c.k = c.demand; });
  const tracks = cols.reduce((n, c) => n + c.k, 0) || 1;
  const scroll = tracks * (VT_TRACK_REM * R + GAP) > avail + GAP + 1;
  let track = 2;
  cols.forEach(c => { c.t0 = track; track += c.k; });
  bands.forEach(s => cells.push({ band:true, slots:[s], start:toMin(s.start), end:toMin(s.end) }));

  // Rows: a heading row per session start, then a talk row per talk start.
  const marks = new Map();
  const mark = (m, k) => { if (!marks.has(m)) marks.set(m, {}); marks.get(m)[k] = true; };
  for (const s of slots){
    mark(toMin(s.start), 'h');
    if (isOpen(s) && !listOnly(s)) talksOf(s).forEach(t => mark(Math.max(toMin(t.s), toMin(s.start)), 'r'));
  }
  const rows = [], lineH = new Map(), lineR = new Map(), gapLines = new Map();
  const heights = [scroll ? '4px' : 'minmax(1.75rem,auto)'];
  let line = 2;
  for (const m of [...marks.keys()].sort((a,b) => a - b)){
    const k = marks.get(m);
    if (gaps.has(m)){ gapLines.set(m, line++); heights.push('var(--vt-break-gap)'); }
    if (k.h){ lineH.set(m, line); rows.push({ m, line, k:'h' }); line++; heights.push('minmax(1.75rem,auto)'); }
    if (k.r){ lineR.set(m, line); rows.push({ m, line, k:'r', also: !!k.h }); line++; heights.push('minmax(1.75rem,auto)'); }
  }
  const endLine = line, lastEnd = Math.max(...slots.map(s => toMin(s.end)));
  const lineAt = m => {
    const next = rows.find(r => r.m >= m);
    return next ? gapLines.get(next.m) || next.line : endLine;
  };
  const span = s => { const a = lineH.get(toMin(s.start)); return { a, b: Math.max(a + 1, lineAt(toMin(s.end))) }; };

  const talksCls = state.programTalks && !agenda ? ' talks' : '';
  const tr = scroll ? `${VT_TRACK_REM}rem` : 'minmax(0,1fr)';
  const colsCss = `--vtcols:${cols.map(c => `repeat(${c.k},${tr})`).join(' ') || 'minmax(0,1fr)'}`;
  const nClash = agenda ? slots.filter(e => e.clash.length).length : 0;
  const cx = nClash && agendaClashWords(DATA.days.indexOf(day));
  const cxs = agenda && slots.some(e => e.soft.length) && agendaClashWords(DATA.days.indexOf(day), true);
  const headNote = c => agenda ? `<small>${countWord(entCount(colSlots[c.key]), 'item')}${nClash ? `, <span class="vt-hcx">${VT_CX_ICO}${cx}</span>` : ''}${cxs ? `, <span class="vt-hcx soft" title="${cxs}, sessions overlap">${VT_CXS_ICO}${cxs.replace(/^(\d+ possible)(.*)$/, '$1<span class="visually-hidden">$2</span>')}</span>` : ''}</small>` : `<small>${colSlots[c.key].length}</small>`;
  const heads = `<div class="vt-corner">${agenda && !scroll ? DV_KEY_BTN : ''}</div>` + cols.map(c => `<div class="vt-head" style="--c:${c.col};grid-column:${c.t0} / span ${c.k}"><span title="${esc(c.label)}">${esc(c.label)}</span>${headNote(c)}</div>`).join('');
  // A grid that scrolls sideways keeps its column heads in a bar above it,
  // sticky under the toolbar and kept in step with the grid's scroll (a head
  // inside the scroll box could only stick to the box, not the page).
  // Columns off to either side show as a shade on that edge and a "More" button in the
  // heads bar (sxEdges).
  const more = d => `<button type="button" class="sx-more ${d < 0 ? 'l' : 'r'}" data-sxmore="${d}" tabindex="-1" aria-hidden="true">${d < 0 ? '<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M6 1 2 6l4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>More' : 'More<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M2 1l4 5-4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</button>`;
  let html = head + (scroll ? `<div class="vt-sx sx-box"><div class="vt-hbar"><div class="vt-hsc"><div class="vt-hgrid" style="${colsCss}" aria-hidden="true">${heads}</div></div>${agenda ? DV_KEY_BTN : ''}${more(-1)}${more(1)}</div>` : '')
    + `<div class="vt-wrap${scroll ? ' scroll sx-sc' : ''}"><section class="vt-grid${talksCls}" data-date="${day.date}" style="${colsCss}${gaps.size ? ';grid-template-rows:' + heights.join(' ') : ''}" aria-label="${agenda ? 'My agenda by time' : 'Timetable by stream'}">`;
  html += `${scroll ? '' : heads}<div class="vt-tcol" style="grid-row:1 / ${endLine + 1}"></div><div class="vt-nowl" hidden></div><div class="vt-nowd" aria-hidden="true" hidden></div>`;
  // Each time has a solid line and label on its first row; a talk row under a
  // heading row of the same time gets a dashed line and a lighter label.
  for (const r of rows){
    html += r.also ? `<div class="vt-line tk" style="grid-row:${r.line}"></div>`
      : `<div class="vt-line f" data-m="${r.m}" style="grid-row:${r.line}"></div>`;
    html += `<div class="vt-t${r.also ? ' tk' : ''}" aria-hidden="true" data-date="${day.date}" data-m="${r.m}" data-row="${r.k}" style="grid-row:${r.line}">${hhmm(r.m)}</div>`;
  }
  html += `<div class="vt-t end" aria-hidden="true" data-date="${day.date}" data-m="${lastEnd}" style="grid-row:${endLine}">${hhmm(lastEnd)}</div>`;
  const placed = (s, cols0, base, band) => {
    const { a, b } = span(s);
    return card(s, { band, place: `grid-column:${cols0};grid-row:${a - base + 1} / ${b - base + 1}`, rows: { a, b, lineR, lineAt } });
  };
  // Each stream's cards are a labelled group (display:contents, so they stay grid
  // items); the full-width bands are a group of their own.
  for (const col of cols){
    html += `<div class="vt-grp" role="group" aria-label="${esc(col.label)}">`;
    for (const c of cells.filter(c => c.col === col)){
      // every stream has a sub-column per parallel session, so no card ever
      // stacks under another: each one's top sits on its start-time row
      const L = c.lanes.length, K = c.col.k;
      for (const s of c.slots){
        const l = c.lane.get(s), a = Math.floor(l * K / L), b = Math.floor((l + 1) * K / L);
        html += placed(s, `${c.col.t0 + a} / ${c.col.t0 + b}`, 1);
      }
    }
    html += '</div>';
  }
  if (bands.length) html += `<div class="vt-grp" role="group" aria-label="Plenaries, events and breaks (all streams)">${cells.filter(c => c.band).map(c => placed(c.slots[0], '2 / -1', 1, true)).join('')}</div>`;
  return html + `</section></div>${scroll ? '<i class="sx-fade l" aria-hidden="true"></i><i class="sx-fade r" aria-hidden="true"></i></div>' : ''}${agenda ? dvKeyPop(slots) : ''}</div>`;
}

document.getElementById('agenda').addEventListener('click', e => {
  const b = e.target.closest('[data-vtpick]');
  if (b){ vtPick = b.dataset.vtpick; renderCalendar(); }
});

// Vertical day view: moving between days. Previous/next buttons, Left/Right
// arrow keys on the calendar, a sideways touch swipe or trackpad swipe all
// step to the nearest day with matching sessions, and the days slide past
// (vtSlideTo). A swipe never takes over from the grid's own sideways scroll:
// it turns the day only when the gesture starts with the grid at its edge.
function vtDayStep(dir){
  if (state.day === 'all') return -1;
  // My agenda steps through every day, empty ones too (they say so), as its day tabs do
  const has = dvAgenda() ? () => true : i => DATA.days[i].slots.some(slotMatches);
  for (let i = state.day + dir; i >= 0 && i < DATA.days.length; i += dir)
    if (has(i)) return i;
  return -1;
}
const vtShown = () => dayViewShown() && state.orient === 'v' && !!document.querySelector('#agenda > .vt-day');
// [can scroll left, can scroll right] for the grid's sideways scroll box
const vtCanScroll = w => w ? [w.scrollLeft > 1, w.scrollLeft < w.scrollWidth - w.clientWidth - 1] : [false, false];
// The time row near the top of the screen, to keep the same time of day in view.
function vtAnchor(){
  const main = document.getElementById('agenda');
  const y = (tbEdge() || 150) + 3 * remPx();
  if (main.getBoundingClientRect().top > y) return null;
  let best = null;
  for (const el of main.querySelectorAll('.vt-line.f[data-m], .vt-lb[data-m]')){
    const top = el.getBoundingClientRect().top;
    if (top > y && best) break;
    best = { m: +el.dataset.m, top };
  }
  return best;
}
// Sideways scrollers (the vertical day grid in its scroll box, the horizontal week
// timeline): a shade on each edge with more off that way, and "More" buttons in the
// sticky bar above (.sx-box holds them, .sx-sc is the scroller).
function sxEdges(box){
  const sc = box && box.querySelector('.sx-sc');
  if (!sc) return;
  const max = sc.scrollWidth - sc.clientWidth;
  box.classList.toggle('sx-l', sc.scrollLeft > 1);
  box.classList.toggle('sx-r', sc.scrollLeft < max - 1);
  // name what is off to the right (vertical day: the stream heads past the edge)
  const r = box.querySelector('.sx-more.r'), heads = [...box.querySelectorAll('.vt-head')];
  if (r && heads.length){
    const edge = sc.getBoundingClientRect().right, left = sc.getBoundingClientRect().left + 3.1 * remPx();
    const off = d => heads.filter(h => d > 0 ? h.getBoundingClientRect().right > edge + 2 : h.getBoundingClientRect().left < left - 2).map(h => h.firstElementChild.textContent);
    r.title = off(1).length ? 'More to the right: ' + off(1).join(', ') : '';
    box.querySelector('.sx-more.l').title = off(-1).length ? 'More to the left: ' + off(-1).join(', ') : '';
  }
}
document.getElementById('agenda').addEventListener('click', e => {
  const m = e.target.closest('[data-sxmore]');
  if (!m) return;
  const sc = m.closest('.sx-box').querySelector('.sx-sc');
  sc.scrollBy({ left: +m.dataset.sxmore * Math.max(120, sc.clientWidth * .7), behavior: hzSmooth() });
});
// A clamped title in the vertical view (a session heading or a talk) opens in full over
// its card on hover or focus, as a pop-over that moves nothing.
function vtPopHide(){ const p = document.getElementById('vtPop'); if (p) p.hidden = true; }
function vtPopShow(el){
  const clamped = [...el.querySelectorAll('.vt-title, .vt-ttl, .vt-conv')].some(x => x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1);
  if (!clamped) return vtPopHide();
  let p = document.getElementById('vtPop');
  if (!p){ p = document.createElement('div'); p.id = 'vtPop'; p.setAttribute('aria-hidden', 'true'); document.body.appendChild(p); }
  const card = el.closest('.vt-card'), r = el.getBoundingClientRect();
  p.className = el.classList.contains('vt-tk') ? 'tk' + (el.classList.contains('dim') ? ' dim' : '') : card.classList.contains('ctx') ? 'ctx' : '';
  p.innerHTML = el.innerHTML;
  for (const k of ['--c', '--cbg']) p.style.setProperty(k, card.style.getPropertyValue(k));
  const w = Math.max(r.width, Math.min(14 * remPx(), innerWidth - 16));
  p.style.width = w + 'px';
  p.style.left = Math.max(8 + scrollX, Math.min(r.left + scrollX, scrollX + innerWidth - w - 8)) + 'px';
  p.style.top = (r.top + scrollY) + 'px';
  p.hidden = false;
}
{
  const main = document.getElementById('agenda');
  const target = e => e.target.closest && e.target.closest('.vt-grid .vt-open, .vt-grid .vt-tk');
  main.addEventListener('pointerover', e => { const el = target(e); if (el && e.pointerType === 'mouse') vtPopShow(el); else if (!el) vtPopHide(); });
  main.addEventListener('pointerleave', vtPopHide);
  main.addEventListener('focusin', e => { const el = target(e); if (el && el.matches(':focus-visible')) vtPopShow(el); else vtPopHide(); });
  main.addEventListener('focusout', vtPopHide);
  main.addEventListener('click', vtPopHide);
  window.addEventListener('scroll', vtPopHide, { passive: true });
  window.addEventListener('resize', () => { for (const b of main.querySelectorAll('.sx-box')) sxEdges(b); });
}
let vtSlideEnd = null;
// My agenda after a day change that keeps the scroll (a swipe, an arrow key): when the
// new day ends above the view (a shorter day, or nothing saved), back to its heading.
function agendaRevealDay(box){
  if (state.scope !== 'agenda') return;
  const r = box.getBoundingClientRect(), bar = document.querySelector('.sticky-wrap').getBoundingClientRect().bottom;
  if (r.bottom < bar + 120 || (box.querySelector('.ag-empty') && r.top < bar)) scrollToProgramTop();
}
function vtSlideTo(i, { focus = '', toTop = false, edge = false } = {}){
  if (i < 0 || state.day === 'all' || i === state.day) return false;
  settleTransition();
  if (vtSlideEnd) vtSlideEnd();
  const main = document.getElementById('agenda'), dir = i > state.day ? 1 : -1;
  const anchor = toTop ? null : vtAnchor(), top0 = main.getBoundingClientRect().top;
  const hadFocus = main.contains(document.activeElement);
  vtPopHide();
  const oldWrap = main.querySelector('.vt-wrap.scroll'), oldLeft = oldWrap ? oldWrap.scrollLeft : 0;
  let ghost = null;
  const tier = vxTier();
  // Fade changes opacity only; reduce motion and Instant skip the ghost.
  if (tier !== 'instant' && main.animate && main.querySelector(':scope > .vt-day')){
    ghost = document.createElement('div');
    ghost.className = 'vt-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    main.style.minHeight = main.offsetHeight + 'px';   // the page keeps its height (and scroll) meanwhile
    ghost.append(...main.childNodes);
  }
  state.day = i;
  rerender();
  main.style.minHeight = '';
  // The new day opens at its start, or after a swipe or arrow key at the
  // grid's edge, at the side the gesture came from.
  const w = main.querySelector('.vt-wrap.scroll');
  if (w) w.scrollLeft = edge && dir < 0 ? w.scrollWidth : 0;
  if (toTop) dayScroll();
  else if (anchor){
    const marks = [...main.querySelectorAll('.vt-line.f[data-m], .vt-lb[data-m]')];
    const to = marks.filter(el => +el.dataset.m <= anchor.m).pop() || marks[0];
    if (to) window.scrollBy(0, to.getBoundingClientRect().top - anchor.top);
  }
  if (!toTop) agendaRevealDay(main);
  const view = main.querySelector(':scope > .vt-day');
  // a swipe while focus was in the old day keeps focus in the view (on its heading)
  if (!focus && hadFocus) focus = 'view';
  if (focus === 'tab') document.querySelector('#daytabs [aria-pressed="true"]')?.focus({ preventScroll: true });
  else if (focus && view)
    (focus === 'nav' && (view.querySelector(`[data-vtgo="${dir}"]`) || view.querySelector('[data-vtgo]')) || view.querySelector('.cal-day-title') || view).focus({ preventScroll: true });
  if (!ghost || !view) return true;
  ghost.style.top = (top0 - main.getBoundingClientRect().top) + 'px';
  main.classList.add('vt-sliding');
  main.prepend(ghost);
  const gw = ghost.querySelector('.vt-wrap.scroll');
  if (gw) gw.scrollLeft = oldLeft;
  // The old day fades before the new day appears. Only Morph travels.
  const k = motionK(), anims = [
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MO_S / 2 * k, easing: EASE, fill: 'forwards' }),
    view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MO_S * k, delay: MO_S / 2 * k, easing: EASE, fill: 'backwards' }),
  ];
  if (tier === 'morph'){
    anims.push(
      ghost.animate([{ transform: 'none' }, { transform: `translateX(${-dir * 28}%)` }], { duration: MO_L * k, easing: EASE, fill: 'forwards' }),
      view.animate([{ transform: `translateX(${dir * 28}%)` }, { transform: 'none' }], { duration: MO_L * k, easing: EASE_EM }),
    );
  }
  if (TXP) txpAt('slide0');   // (?txprof=1: its motion made; the frame after it, txPending's)
  const end = () => { if (vtSlideEnd !== end) return; vtSlideEnd = null; for (const a of anims) a.cancel(); ghost.remove(); main.classList.remove('vt-sliding'); };
  vtSlideEnd = end;
  anims.reduce((a,b) => a.effect.getComputedTiming().endTime >= b.effect.getComputedTiming().endTime ? a : b).onfinish = end;
  return true;
}
{
  const main = document.getElementById('agenda');
  // The heads bar follows the grid's sideways scroll.
  main.addEventListener('scroll', e => {
    const w = e.target, bar = w.matches?.('.vt-wrap.scroll') && w.previousElementSibling;
    if (bar && bar.matches('.vt-hbar')) bar.querySelector('.vt-hsc').scrollLeft = w.scrollLeft;
    if (w.matches?.('.sx-sc')) sxEdges(w.closest('.sx-box'));
    vtPopHide();
  }, { capture: true, passive: true });
  main.addEventListener('click', e => {
    const b = e.target.closest('[data-vtgo]');
    if (b) vtSlideTo(vtDayStep(+b.dataset.vtgo), { focus: 'nav' });
  });
  // Left/Right anywhere in the vertical calendar: the grid scrolls sideways while it
  // can that way, then the day turns; Alt (Option) + Left/Right always turns the day.
  main.addEventListener('keydown', e => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented || !vtShown()) return;
    if (!e.target.closest('.vt-day') || e.target.closest('input, select, textarea, [contenteditable], .vt-picker')) return;
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    if (!e.altKey){
      const w = main.querySelector(':scope > .vt-day .vt-wrap.scroll');
      if (vtCanScroll(w)[dir > 0 ? 1 : 0]){
        // one sub-column per press
        e.preventDefault();
        w.scrollBy({ left: dir * (VT_TRACK_REM * remPx() + 6), behavior: 'instant' });
        return;
      }
    }
    const i = vtDayStep(dir);
    if (i < 0) return;
    e.preventDefault();
    vtSlideTo(i, { focus: e.target.closest('[data-vtgo]') ? 'nav' : 'view', edge: !e.altKey });
  });
  // Touch: a mostly sideways swipe of 60px or more (or a quick flick).
  // (the first swipe that brings a wide grid to its edge says, once, that the next one
  // turns the day)
  let touch = null, swipeHint = false;
  main.addEventListener('touchstart', e => {
    touch = null;
    if (e.touches.length !== 1 || !vtShown() || e.target.closest('.vt-picker, input, select, textarea')) return;
    const t = e.touches[0];
    const w = e.target.closest('.vt-wrap.scroll');
    touch = { x: t.clientX, y: t.clientY, at: performance.now(), w, can: vtCanScroll(w) };
  }, { passive: true });
  main.addEventListener('touchmove', e => { if (e.touches.length > 1) touch = null; }, { passive: true });
  main.addEventListener('touchcancel', () => { touch = null; });
  main.addEventListener('touchend', e => {
    const s = touch; touch = null;
    if (!s || e.touches.length || !vtShown()) return;
    const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, ax = Math.abs(dx);
    const v = ax / Math.max(1, performance.now() - s.at);
    if (ax < 1.5 * Math.abs(dy) || (ax < 60 && !(ax > 30 && v > 0.5))) return;
    const dir = dx < 0 ? 1 : -1;
    if (s.can[dir > 0 ? 1 : 0]){
      if (!swipeHint) setTimeout(() => {
        const i = vtDayStep(dir);
        if (swipeHint || !s.w.isConnected || vtCanScroll(s.w)[dir > 0 ? 1 : 0] || i < 0) return;
        swipeHint = true;
        toast(`End of the day's streams: swipe ${dir > 0 ? 'left' : 'right'} again for ${DATA.days[i].label}`);
      }, 500);
      return;
    }
    vtSlideTo(vtDayStep(dir), { edge: true });
  }, { passive: true });
  // Trackpad: sideways wheel deltas add up within one gesture (events less than
  // 250ms apart); past 90px the day turns once, and the rest of that gesture
  // (its momentum) is swallowed.
  const g = { acc: 0, last: -1e9, done: false, scrolled: false };
  main.addEventListener('wheel', e => {
    if (e.ctrlKey || !vtShown()) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerWidth : 1;
    const dx = e.deltaX * k, dy = e.deltaY * k, now = performance.now();
    if (now - g.last > 250){ g.acc = 0; g.done = false; g.scrolled = false; }
    g.last = now;
    if (Math.abs(dx) <= Math.abs(dy)) return;
    if (g.done){ e.preventDefault(); return; }   // the rest of a swipe that turned the day
    if (vtCanScroll(e.target.closest('.vt-wrap.scroll'))[dx > 0 ? 1 : 0]){ g.scrolled = true; g.acc = 0; return; }
    e.preventDefault();   // no browser back/forward swipe here
    if (g.scrolled) return;
    g.acc += dx;
    if (Math.abs(g.acc) < 90) return;
    g.done = true;
    vtSlideTo(vtDayStep(g.acc > 0 ? 1 : -1), { edge: true });
  }, { passive: false });
}

// A day of My agenda with nothing saved. In Vertical it keeps the day's heading between
// the previous/next day buttons (the markup of vtDayView's), so buttons, arrow keys and
// swipes go on from it.
function agendaEmptyDay(day, msg){
  const di = DATA.days.indexOf(day);
  msg = msg || agendaEmptyDayHtml(day, agendaFilter(agendaItems()));
  if (state.orient !== 'v') return msg;
  const go = d => {
    const to = DATA.days[di + d];
    if (!to) return '<span class="vt-go none"></span>';
    const [wd, ...rest] = to.label.split(' ');
    return `<button type="button" class="vt-go ${d < 0 ? 'prev' : 'next'}" data-vtgo="${d}" aria-label="${d < 0 ? 'Previous' : 'Next'} day, ${esc(to.label)}" title="${d < 0 ? 'Previous' : 'Next'} day (${d < 0 ? 'Left' : 'Right'} arrow key)">${d < 0 ? '<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M6 1 2 6l4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}${esc(wd)}<span class="vt-god"> ${esc(rest.join(' '))}</span>${d > 0 ? '<svg class="vt-ch" viewBox="0 0 8 12" width="8" height="12" aria-hidden="true"><path d="M2 1l4 5-4 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</button>`;
  };
  return `<div class="vt-day vt-agenda vt-none" tabindex="-1" data-date="${day.date}"><div class="vt-daynav">${go(-1)}<h3 class="cal-day-title">${esc(day.label)}<span class="vt-yr"> 2026</span></h3>${go(1)}</div>${msg}</div>`;
}
// The same when My agenda's search or streams hide everything on the day (or all week).
function agendaNoMatchDay(items){
  const msg = agendaNoMatchHtml(items);
  return state.day === 'all' ? msg : agendaEmptyDay(DATA.days[state.day], msg);
}
// Detached calendar view cache (LRU of 4): stashes the outgoing calendar's already-fitted
// DOM fragment when leaving it, and puts it back on an exact key match (scope, day, orient,
// talks, agendaParents, HZ zoom/collapsed, viewGen, width/rem, font/text, now-minute bucket,
// search/filters). Avoids re-running hzInit/weekFit on revisits.
const CAL_CACHE_MAX = 4, calCache = new Map();
function calCacheKey(to = {}){
  const v = { ...state, ...to };
  if (v.layout !== 'calendar' || v.scope === 'participants') return null;
  const ag = v.scope === 'agenda', day = v.day;
  const hzK = v.orient === 'h' && day !== 'all' && DATA.days[day] ? (ag ? 'a:' : '') + DATA.days[day].date : '';
  const hzPart = hzK ? (HZ.zoom[hzZoomKey(hzK)] ?? '') + ';' + [...HZ.collapsed].sort().join(',') : '';
  const n = aedtNow();
  const nowPart = DATA.days.some(d => d.date === n.date) ? n.date + ':' + n.min : '0';
  const q = ag ? v.aq : v.q;
  const cats = [...(ag ? v.acats : v.cats)].sort().join(',');
  const grp = ag ? '' : (v.group || '');
  const de = document.documentElement.dataset;
  const incP = ag && (to.includeParents !== undefined ? to.includeParents : document.getElementById('includeParents')?.checked) ? 1 : 0;
  const agOpts = ag ? `${incP}${v.hideClashes ? 1 : 0}${v.softClashes ? 1 : 0}` : '';
  return [v.scope, day, v.orient, !ag && v.programTalks && day !== 'all' ? 1 : 0, agOpts,
    hzPart, viewGen, innerWidth, remPx(), de.font || '', de.text || '', nowPart, q, cats, grp].join('|');
}
function calCacheHas(to = {}){
  const k = calCacheKey(to);
  return !!(k && calCache.has(k));
}
function calCacheSync(root){
  if (!root || !root._calKey) return;
  calCache.delete(root._calKey);
  root._calKey = calCacheKey();
}
// The width a stashed calendar was drawn at (hit.w, against a scrollbar come or gone since)
// is the view's as the browser last laid it out, told by a ResizeObserver, not read at the
// stash: that comes after showView has changed the body's classes and the old view is out,
// and a read there laid out the page (empty, between the two views) for that alone, apart
// from the layout the new view has anyway (cal -> list: 6ms of 1x, a quarter of the redraw).
// The view's box is as wide in either layout (the key has innerWidth); a hidden view's 0 is
// not kept, so it is the width last shown. Without the observer, read as before.
const calW = { w: 0 };
if (window.ResizeObserver) new ResizeObserver(es => { for (const e of es){ const b = e.borderBoxSize && e.borderBoxSize[0], w = b ? b.inlineSize : e.contentRect.width; if (w > 0) calW.w = Math.round(w); } }).observe(document.getElementById('agenda'));
function calCacheStash(main){
  const key = main && main._calKey;
  if (!key) return;
  const meta = main._calMeta;
  main._calKey = null;
  main._calMeta = null;
  // (never stash a list that replaced the calendar)
  if (main._list && main.firstElementChild === main._list.first) return;
  hzPopHide();
  vtPopHide();
  // (assert no view-transition-name remains on any outgoing calendar node)
  if (main.querySelector('[style*="view-transition-name"]')){
    if (TX_DEBUG) console.warn('[calCache] skipped stash: view-transition-name present on', key);
    calCache.delete(key);
    return;
  }
  const wsc = main.querySelector('.week-sc'), vtw = main.querySelector('.vt-wrap.scroll');
  const result = document.getElementById('resultLine');
  const frag = document.createDocumentFragment();
  frag.append(...main.childNodes);
  calCache.delete(key);
  calCache.set(key, {
    frag,
    w: calW.w || main.clientWidth,
    resultHtml: meta ? meta.resultHtml : result.innerHTML,
    rlQuiet: meta ? meta.rlQuiet : result.parentElement.classList.contains('rl-quiet'),
    weekScroll: wsc ? wsc.scrollLeft : 0,
    vtScroll: vtw ? [vtw.scrollLeft, vtw.scrollTop] : null,
  });
  while (calCache.size > CAL_CACHE_MAX) calCache.delete(calCache.keys().next().value);
}
function renderCalendar(){
  renderCalendar.lastHit = false;
  paintLevel();   // (All week greys out Talks)
  const favourites = state.scope === 'agenda';
  // My agenda draws its saved items with the program's own day views and week overview
  const items = favourites ? agendaCalendarItems() : programCalendarItems();
  const counted = favourites ? items.merged : items;
  const wholeAg = favourites && agendaFiltered() ? agendaItems() : null;
  // (the Full program's tabs count its sessions and talks, whichever the calendar draws)
  if (favourites) renderTabs(DATA.days.map((d,i) => counted.filter(it => it.di === i).length), wholeAg && DATA.days.map((d,i) => wholeAg.filter(it => it.di === i).length));
  else renderTabs();
  const main = document.getElementById('agenda');
  const selected = state.day === 'all' ? items : items.filter(it => it.di === state.day);
  const fallback = !favourites && !selected.length && items.length > 0;
  const vw = main.querySelector('.vt-wrap.scroll'), vtKeep = vw && [vw.scrollLeft, vw.scrollTop];
  const result = document.getElementById('resultLine');
  // the list is kept aside, not thrown away, for a return to it (renderAgenda)
  if (main._list && main.firstElementChild === main._list.first){ listStash(main); main._calKey = null; main._calMeta = null; }
  else calCacheStash(main);
  main.classList.add('wide');
  const key = !fallback && selected.length ? calCacheKey() : null;
  const hit = key && calCache.get(key);
  if (hit){
    calCache.delete(key);
    main.replaceChildren(hit.frag);
    const h = main.querySelector('.hz-day');
    const hvp = h && h.querySelector('.hz-vp'), lw = h && h.querySelector('.hz-corner')?.offsetWidth;
    const widthMismatch = (hit.w && Math.abs(main.clientWidth - hit.w) > 2)
      || (h && hvp && +h.dataset.tw && Math.abs(Math.max(120, hvp.clientWidth - (lw || 0)) - +h.dataset.tw) > 2);
    if (!widthMismatch){
      if (h){
        const hk = hzKey(h);
        if (HZ.left[hk] !== undefined) hzScrollTo(h, HZ.left[hk], 0, 'instant');
        hzSync(h);
        for (const z of main.querySelectorAll('.hz-zoom')) if (typeof segPlace === 'function' && z._segOn !== undefined) segPlace(z, true);
      }
      const nw = main.querySelector('.vt-wrap.scroll');
      if (nw){
        const sc = vtKeep || hit.vtScroll;
        if (sc){ nw.scrollLeft = sc[0]; nw.scrollTop = sc[1]; }
      }
      const wsc = main.querySelector('.week-sc');
      if (wsc && hit.weekScroll) wsc.scrollLeft = hit.weekScroll;
      vtPopHide();
      result.innerHTML = hit.resultHtml;
      result.parentElement.classList.toggle('rl-quiet', hit.rlQuiet);
      document.getElementById('emptyNote').classList.remove('show');
      if (!h) hlUnclip(main);
      for (const b of main.querySelectorAll('.sx-box')) sxEdges(b);
      paintNow();
      writeHash();
      main._calKey = key;
      main._calMeta = { resultHtml: hit.resultHtml, rlQuiet: hit.rlQuiet };
      renderCalendar.lastHit = true;
      return;
    }
  }
  if (fallback){
    const message = `No matches on ${DATA.days[state.day].label}. Showing matches from the rest of the week.`;
    main.innerHTML = `<div class="fallback-banner">${esc(message)} <button class="toggle" data-fball>Show all week</button></div>` + weekOverview();
    result.textContent = message;
  } else {
    // My agenda with its search or streams on: counted against the whole agenda
    const filtered = favourites && agendaFiltered();
    const whole = favourites ? items.whole : items;
    const wholeSel = state.day === 'all' ? whole : whole.filter(it => it.di === state.day);
    const shownSel = state.day === 'all' ? counted : counted.filter(it => it.di === state.day);
    const others = filtered && state.day !== 'all' ? counted.length - shownSel.length : 0;
    const empty = favourites
      ? (!whole.length ? agendaEmptyHtml()
        : filtered ? agendaNoMatchDay(counted)
        : state.day === 'all' ? agendaEmptyHtml() : agendaEmptyDay(DATA.days[state.day], agendaEmptyDayHtml(DATA.days[state.day], counted)))
      : !state.cats.size ? `<div class="empty-note show">${NO_STREAMS_HTML}</div>`
      : '<p>No matching events. Change the search or stream filters.</p>';
    main.innerHTML = !selected.length ? empty
      : state.day === 'all' ? weekOverview() : programDayGrid(DATA.days[state.day]);
    if (main.querySelector('.hz-day')) hzInit(main);
    const nw = vtKeep && main.querySelector('.vt-wrap.scroll');
    if (nw){ nw.scrollLeft = vtKeep[0]; nw.scrollTop = vtKeep[1]; }
    vtPopHide();
    main.classList.toggle('wide', true);
    result.innerHTML = filtered ? agendaFilterLine(shownSel.length, wholeSel.length, !wholeSel.length || shownSel.length && shownSel.length < 10 ? others : 0)
      : (favourites ? countWord(shownSel.length, 'agenda item') : selected.length + (state.programTalks && state.day !== 'all' ? ' matching events' : ' matching sessions')) + ', all times AEDT' + (favourites ? '' : searchWeekHtml(selected.length) + aliasChipsHtml());
  }
  document.getElementById('emptyNote').classList.remove('show');
  // with no search or stream filter the line only repeats the counts: phones keep it for
  // screen readers only, so the calendar starts higher
  result.parentElement.classList.toggle('rl-quiet', !fallback && !(favourites ? agendaFiltered()
    : termsOf(state.q).length || state.cats.size !== Object.keys(DATA.cats).length || state.group));
  weekFit(main);
  if (!main.querySelector('.hz-day')) hlUnclip(main);
  for (const b of main.querySelectorAll('.sx-box')) sxEdges(b);
  paintNow();
  writeHash();
  main._calKey = key;
  main._calMeta = key ? { resultHtml: result.innerHTML, rlQuiet: result.parentElement.classList.contains('rl-quiet') } : null;
}
// (?txprof=1: its time, txpRender)
if (TXP){ const f = renderCalendar; renderCalendar = function(){ return txpRender(f, this, arguments); }; }

// List <-> Calendar keeps your place: the item you were at (layAnchor) lands where it
// was on the screen in the other layout (layLand). Everything the two layouts both show
// on the screen moves between its places in them: each session between its card (or My
// agenda row) and its bar or block; each talk of a session's card into its stretch of the
// session's bar (or out of it), or to its own talk in Talks; each time block's time to
// that time on the calendar's ruler or axis, and a day's heading to the week's head for
// that day (layMarks). The rest of the old page goes quickly, and the new one comes in
// about that item, its other sessions in sight rising into place. A pair of its own
// ('layout', held to Horizontal <-> Vertical's rules: TX_OWN), so it morphs however much
// the two layouts cost to draw, a full morph unless its own morphs were slow. Reduced
// motion keeps the place, with no movement. Pressed back while that change still moves
// (layUndo: within a second, times the speed setting, and the page not scrolled by you
// since), it goes back to where that change began, as from there, not to wherever the
// change had got to.
let layUndo = null;
document.getElementById('scheduleLayout').addEventListener('click', e => {
  const button = e.target.closest('[data-layout]');
  if (!button || button.dataset.layout === state.layout) return;
  const to = button.dataset.layout, t = performance.now();
  const u = layUndo && layUndo.from === to && layUndo.to === state.layout && t - layUndo.t < 1000 * motionK() && TB.input < layUndo.t ? layUndo : null;
  const rec = u ? null : { from: state.layout, to, a: null, t };
  layUndo = rec;
  // (the place is read once the pressed button's frame is painted, opts.pre; an undo's
  // change, pressed earlier, has read its own by then: settleTransition)
  let a = null;
  const pre = o => {
    const t1 = TXP ? performance.now() : 0;
    a = u ? u.a && { ...u.a, again: true } : layAnchor();
    if (TXP && txpLive(txpCur)) txpCur.d.anchor = performance.now() - t1;   // (?txprof=1: the old view's place, measured)
    if (rec) rec.a = a;
    o.at = a && { date: DATA.days[a.day].date, min: a.min };
    // (the point the new page comes in about: written by txStart, for a view transition alone)
    o.origin = a && a.origin;
  };
  withTransition('lay', () => {
    layPrep(a, to);
    showView(to, state.scope, true);
    // (the toolbar takes the calendar's switches, or leaves them: the heads stuck under it
    // go under its new edge now, before the item is placed and the new view measured, not
    // once the browser reports its new size)
    syncToolbarHeight();
    return layLand(a);
  }, null, { to: { layout: to }, pair: 'layout', dir: to === 'calendar' ? 'in' : 'out', reshape: true, sight: true, nest: true, cap: layCap(to), pre, press: button });
});
// The items to name on the old screen: into the calendar, all the list shows; into the
// list, which shows a few sessions about the item you were at, the calendar's nearest it
// in time (mxBegin: opts.at), and their talks
const layCap = to => to === 'calendar' ? mxOrientCap() : PHONE_MQ.matches ? 36 : 60;
// The item at the top of what you are reading, under the sticky toolbar: in the list,
// the first card (or My agenda row) reaching well below it (the tail of one above does
// not count), found through the time blocks' own boxes (so the blocks far away are not
// laid out); in a calendar, of the bars or blocks in sight, the earliest (Horizontal and
// a sideways week: leftmost, in a week in the day row you are reading) or top-most
// (Vertical), one whose start shows if any does.
// Returns its key, where it is on the screen (y), its start (day, minute) and the keys of
// the sessions starting with it (itself first); with none, the time you were at (layAt);
// null when there is neither. Straight back
// (the item it landed on not moved on the screen since): where it was before (layBack),
// and the item you were at then if the other layout had shown one beside it in its
// place. With the page at the program's top or above it (top), nothing is kept: the
// other layout starts at its own top, as the page did.
const LAY_CAL = '.hz-bar, .vt-card, .week-blk:not(.week-off)';
let layBack = null;
function layAnchor(kind = 'lay'){
  const main = document.getElementById('main'), vh = innerHeight, bar = stickyWrap.getBoundingClientRect().bottom;
  let el = null;
  if (state.scope === 'participants') return null;
  // (straight back: the item it landed on still where it landed on the screen; the page's
  // scroll may have crept meanwhile, as blocks above it were drawn and the browser kept it
  // still)
  // (Full program <-> My agenda keeps its own: kind 'scope', straight back from the view it
  // went to)
  let back = layBack && layBack.kind === kind && layBack.layout === state.layout && (kind !== 'scope' || layBack.scope === state.scope) && layBack.el.isConnected ? layBack : null;
  if (back){
    const r = back.el.getBoundingClientRect();
    if (r.height && Math.abs(r.top - back.top) < 2 && Math.abs(r.left - back.left) < 2) el = back.el;
    else back = null;
  }
  if (el);
  else if (state.layout === 'list'){
    const sel = state.scope === 'agenda' ? '#builderList .ag-row' : '#agenda .block:not(.hidden)';
    for (const b of main.querySelectorAll(sel)){
      const r = b.getBoundingClientRect();
      if (!r.height || r.bottom <= bar + 64) continue;
      if (r.top >= vh) break;
      el = b.matches('.ag-row') ? b : [...b.querySelectorAll('.card[data-sid]:not(.hidden)')].find(c => { const q = c.getBoundingClientRect(); return q.height > 2 && q.bottom > bar + 64; });
      if (el) break;
    }
  } else {
    // (a sideways week: its day rows, by how much of the upper half of what you read
    // each covers (under its ruler), the most first; then, within a row, the earliest)
    const cand = [], rows = new Map(), rul = main.querySelector('.week-h .week-rul');
    const r0 = Math.max(bar, rul ? rul.getBoundingClientRect().bottom : 0), r1 = r0 + (vh - r0) / 2;
    const rowRank = row => {
      if (!row) return 0;
      if (!rows.has(row)){ const q = row.getBoundingClientRect(); rows.set(row, -Math.max(0, Math.min(q.bottom, r1) - Math.max(q.top, r0)) * 1e4 + q.top); }
      return rows.get(row);
    };
    for (const x of main.querySelectorAll(LAY_CAL)){
      if (!x.dataset.sid && !x.dataset.tid && !x.dataset.weekSid) continue;
      // (what sticks under the toolbar over it: Horizontal's ruler, Vertical's heads)
      const r = x.getBoundingClientRect(), hz = x.closest('.hz-day'), stick = hz ? layStick(x) : vtStick(x);
      if (r.width < 2 || r.bottom < bar + stick + 24 || r.top > vh - 24) continue;
      const sc = x.closest('.hz-vp, .vt-wrap.scroll, .week-sc'), c = sc && sc.getBoundingClientRect();
      const lw = sc && sc.matches('.hz-vp') ? sc.querySelector('.hz-label')?.offsetWidth || 0 : sc ? sc.querySelector('.vt-tcol')?.offsetWidth || 0 : 0;
      const left = c ? c.left + lw : 0, right = c ? c.right : innerWidth;
      if (r.right < left + 8 || r.left > right - 8) continue;
      const across = !!(hz || x.closest('.week-h'));
      // (its start shows: its left edge in the box, or its top below what sticks)
      const shown = across ? r.left >= left - 2 : r.top >= bar + stick - 2;
      cand.push({ x, r, shown, w: rowRank(x.closest('.week-h .week-row')), a: across ? Math.max(r.left, left) : Math.max(r.top, bar + stick), b: across ? r.top : r.left });
    }
    cand.sort((p, q) => p.w - q.w || q.shown - p.shown || p.a - q.a || p.b - q.b);
    el = cand.length ? cand[0].x : null;
  }
  if (!el) return layAt(bar);
  const { tid, sid } = layIds(el);
  const s = sid && slotById(sid), t = tid && talkById(tid);
  if (!s && !t) return null;
  const slot = s || t.s, start = t ? t.t.s : s.start, day = DATA.days.findIndex(d => d.slots.includes(slot));
  const key = tid ? 't-' + tid : 's-' + sid, r = el.getBoundingClientRect();
  const keys = [key, ...DATA.days[day].slots.filter(x => x.start === slot.start && 's-' + x.id !== key).map(x => 's-' + x.id)];
  // (the new page comes in about it: carried with the place and written by txStart, only as
  // a view transition starts, layOrigin. Written here, at every read of the place, the
  // change to a style sheet's rule had WebKit restyle the whole page at the next read of
  // its layout, a few lines on (programTop): 25ms in a calendar, 100 in a list, in Safari
  // timelines; at the press, and for nothing on the paths with no view transition (Fade,
  // Instant, List <-> Calendar's level 0), where the rule is never in force)
  const origin = kind === 'lay' ? `${Math.round(r.left + Math.min(r.width, 160) / 2)}px ${Math.round(Math.max(0, r.top))}px` : null;
  const lead = back && back.key === key && back.ret || key;
  if (lead !== key){ const i = keys.indexOf(lead); if (i > 0) keys.splice(i, 1); keys.unshift(lead); }
  const top = !back && window.scrollY <= programTop() + 8;
  const again = !!(back && back.key === key);
  return { key: lead, keys, y: again ? back.y : r.top, again, from: r.top, day, min: toMin(start), top, origin };
}
// No item to keep (an empty stretch of a calendar, or a list scrolled past its items): the
// time of day you were at, as Horizontal <-> Vertical and Full program <-> My agenda keep
// it (in a day, orientPlace; All week, weekPlace; the list, its time block, or My agenda
// row, at the top), and what that day shows at that time or next stands for it, landing
// at the top of what you read.
function layAt(bar){
  if (window.scrollY <= programTop() + 8) return null;
  let day = -1, min = null;
  if (state.layout === 'list'){
    for (const b of document.querySelectorAll(state.scope === 'agenda' ? '#builderList .ag-row[data-date]' : '#agenda .block:not(.hidden)')){
      const r = b.getBoundingClientRect();
      if (!r.height || r.bottom <= bar) continue;
      if (r.top < innerHeight){ day = DATA.days.findIndex(d => d.date === b.dataset.date); min = toMin(b.dataset.start); }
      break;
    }
  } else if (state.day === 'all'){ const w = weekPlace(); if (w){ day = +w.di; min = w.m; } }
  else { const k = orientPlace(); if (k && k.m !== null){ day = state.day; min = k.m; } }
  if (!(day >= 0) || min === null) return null;
  const its = state.scope === 'agenda' ? agendaSaved().filter(it => it.di === day).map(it => ({ key: it.t ? 't-' + it.t.id : 's-' + it.s.id, a: toMin(it.t ? it.t.s : it.s.start), b: toMin(it.t ? it.t.e : it.s.end) }))
    : DATA.days[day].slots.map(s => ({ key: 's-' + s.id, a: toMin(s.start), b: toMin(s.end) }));
  const keys = its.filter(x => x.b > min).sort((p, q) => p.a - q.a).slice(0, 16).map(x => x.key);
  if (!keys.length) return null;
  const y = bar + 24;
  return { key: keys[0], keys, y, again: false, from: y, day, min, top: false };
}
// The point the new layout comes in about, kept in a rule of its own for the new page's
// picture alone: a custom property on the root would be inherited by every element, and
// changing it would restyle the whole page, at the press, before it shows. (A change to the
// rule restyles the whole page in WebKit all the same: so it is written only as a view
// transition starts, with <html>'s data-view-tx, which restyles it then anyway, and only
// when it is another place.)
function layOrigin(o){
  if (!layOrigin.rule){
    const st = document.createElement('style');
    st.textContent = 'html[data-view-tx="lay"]::view-transition-new(root){}';
    document.head.append(st);
    layOrigin.rule = st.sheet.cssRules[0].style;
  }
  if (layOrigin.o === o) return;
  layOrigin.o = o;
  layOrigin.rule.setProperty('transform-origin', o);
}
// A calendar item's session and talk; a week's "+N" chip stands for the first item it folds.
const layIds = el => el.matches('.week-nmore') ? { tid: el.dataset.weekTid || undefined, sid: el.dataset.weekSid }
  : { tid: el.dataset.tid, sid: el.dataset.sid || el.dataset.inSid };
// How far below the toolbar an item must start to be clear of what sticks over it: a
// Horizontal day's ruler; the week's ruler (Horizontal) or day heads (Vertical), with the
// Earlier and Later buttons that hang under them while the week scrolls sideways; a
// Vertical day's heads.
function layStick(el){
  const hz = el.closest('.hz-day');
  if (hz) return hz.querySelector('.hz-ruler').offsetHeight + 18;
  const wk = el.closest('.week-sx');
  if (wk){
    const rul = wk.querySelector(':scope > .week-rul'), sc = wk.querySelector(':scope > .week-sc');
    if (!rul || getComputedStyle(rul).position !== 'sticky') return 0;
    const more = sc && sc.scrollWidth > sc.clientWidth + 1 ? Math.max(0, ...[...rul.querySelectorAll(':scope > .sx-more')].map(b => parseFloat(getComputedStyle(b).minHeight) || 0)) + 4 : 0;
    return rul.offsetHeight + more;
  }
  return el.closest('.vt-day, .vt-grid, .vt-sx') ? vtStick(el) : 0;
}
// Before the other layout is drawn: a Horizontal day opens with the item near its left
// edge (as from the week), so it is drawn there at once; straight back, where you had it.
function layPrep(a, to){
  if (!a || a.top || a.again || to !== 'calendar' || state.orient === 'v' || state.day === 'all' || a.day !== state.day) return;
  HZ.left[(dvAgenda() ? 'a:' : '') + DATA.days[a.day].date] = a.min - (PHONE_MQ.matches ? 15 : 30);
}
// Once it is drawn: the item where it was on the screen (never under the toolbar or the
// calendar's sticky heads, and in sight), its canvas or sideways scroller showing it.
// Returns it (the target of the move), or with no such item, starts the new layout at
// its top if the page was further down.
function layLand(a, kind = 'lay'){
  const main = document.getElementById('main');
  // (it, or if the other layout does not show it (a phone's week leaves some out), a
  // session starting with it)
  const find = k => {
    const id = CSS.escape(k.slice(2)), talk = k[0] === 't';
    for (const el of main.querySelectorAll(`[data-${talk ? 'tid' : 'sid'}="${id}"]`))
      if (el.matches(MX_ITEM) && (talk || !el.dataset.tid) && el.getClientRects().length) return el;
    return null;
  };
  layBack = null;
  if (a && a.top){
    if (window.scrollY > programTop()) scrollToProgramTop();
    return null;
  }
  if (a && state.layout === 'list' && a.key[0] === 's') listFill(a.key.slice(2));   // (its block, if not drawn yet)
  let el = null;
  for (const k of a ? a.keys : []) if ((el = find(k))) break;
  // (a phone's week folds what has no room into "+N" chips: the chip holding it; failing
  // that, the item that day starting nearest it)
  if (!el && a && state.layout === 'calendar'){
    const ids = new Set(a.keys.map(k => k[0] === 't' ? '/' + k.slice(2) : k.slice(2) + '/'));
    const vis = x => x.getClientRects().length > 0;
    el = [...main.querySelectorAll('.week-nmore')].find(c => vis(c) && c.dataset.more.split(' ').some(m => ids.has(m.slice(0, m.indexOf('/') + 1)) || ids.has(m.slice(m.indexOf('/')))));
    if (!el){
      let best = Infinity;
      for (const x of main.querySelectorAll(`.week-blk[data-day="${a.day}"]:not(.week-off)`)){
        const d = Math.abs(+x.dataset.start - a.min);
        if (d < best && vis(x) && layIds(x).sid){ best = d; el = x; }
      }
    }
  }
  if (!el){
    if (window.scrollY > programTop()) scrollToProgramTop();
    return null;
  }
  // (straight back to the item you were at: exactly where it was, if a tall card's top was
  // above the screen, or a bar's start under a Horizontal day's labels)
  const exact = a.again && el === find(a.keys[0]);
  const hz = el.closest('.hz-day');
  if (hz && !exact){
    const vp = hz.querySelector('.hz-vp'), lw = vp.querySelector('.hz-label')?.offsetWidth || 0, c = vp.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.left < c.left + lw || r.left > c.right - 40) hzScrollTo(hz, a.min - (PHONE_MQ.matches ? 15 : 30), 0, 'instant');
  } else {
    const sc = el.closest('.vt-wrap.scroll, .week-sc');
    if (sc){
      const c = sc.getBoundingClientRect(), lead = sc.querySelector('.vt-tcol')?.offsetWidth || 0, r = el.getBoundingClientRect();
      if (r.left < c.left + lead) sc.scrollLeft -= c.left + lead - r.left + 8;
      else if (r.right > c.right) sc.scrollLeft += Math.min(r.right - c.right + 8, r.left - c.left - lead - 8);
    }
  }
  const stick = layStick(el);
  // (in sight, and in the upper part of it: where reading goes on; but straight back,
  // exactly where it was)
  const place = () => {
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - a.y), behavior: 'instant' });
    if (exact) return;
    const top = stickyWrap.getBoundingClientRect().bottom + stick + 12, low = Math.max(top, innerHeight * .45), y = el.getBoundingClientRect().top;
    if (y < top || y > low) window.scrollBy({ top: y - (y < top ? top : low), behavior: 'instant' });
  };
  place();
  // A list: the blocks around it filled now, and those just above it (which the browser
  // draws next, until then at their estimated heights) measured, so it stays where it
  // lands; then placed again.
  if (state.layout === 'list'){
    listFillView();
    layMeasureAbove(el);
    place();
  }
  // (the page's own scroll: it never folds or unfolds the toolbar, as a scroll of yours
  // just before the press otherwise would)
  TB.input = -1e9; TB.last = window.scrollY;
  // (straight back: from it to where the item you were at was; if this is a session beside
  // that item (a phone's week leaves some out), to that item, not this)
  const ids = layIds(el), key = ids.tid ? 't-' + ids.tid : 's-' + ids.sid, r = el.getBoundingClientRect();
  const lb = layBack = { key, el, top: r.top, left: r.left, y: a.from, layout: state.layout, scope: state.scope, kind, ret: key !== a.keys[0] ? a.keys[0] : null };
  // (where it is once the view transition is over, two frames on, if nothing of yours has
  // come since (layInN: a press, key, wheel or touch): where it then shows is where it was
  // left. In WebKit the view transition's path missed straight back (xbrowser, layout-day
  // #3, Calendar -> List, desktop and phone: y646 where Chromium and the flip engine, with
  // no view transition, land at y1064, 418px, the difference between straight back and a
  // fresh landing): the item it had landed on had moved by the next press, with no scroll of
  // the reader's, so layAnchor no longer took it for the place left. Not reproduced here
  // (no WebKit): this takes in any move the browser makes during the transition (its scroll
  // anchoring, which in WebKit follows translated boxes, or a scroller's place set late),
  // and changes nothing where the item stays put, as in Chromium)
  const vt = viewTx && viewTx.vt, n = layInN;
  if (vt){
    const fix = () => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (layBack !== lb || layInN !== n || !el.isConnected) return;
      const q = el.getBoundingClientRect();
      if (q.height){ lb.top = q.top; lb.left = q.left; }
    }));
    vt.finished.then(fix, fix);
  }
  return el;
}
let layInN = 0;
for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(t, () => { layInN++; }, { capture: true, passive: true });
// (its own block too: one not drawn yet is only as tall as its estimate, and if that falls
// short of the item, the block ends above the screen and is never drawn, the item in it
// with it, whatever is below the block showing in its place)
function layMeasureAbove(el){
  const row = el.closest('#builderList .ag-row'), sel = row ? '#builderList .ag-row' : '#agenda .block';
  const all = [...document.querySelectorAll(sel)], at = all.indexOf(row || el.closest('.block')), lim = el.getBoundingClientRect().top - innerHeight * 1.5;
  const above = [];
  for (let i = at; i >= 0; i--){
    const r = all[i].getBoundingClientRect();
    if (r.bottom < lim) break;
    if (r.height) above.push(all[i]);
  }
  for (const b of above) b.style.contentVisibility = 'visible';
  const hs = above.map(cihOf);
  above.forEach((b, i) => { b.style.contentVisibility = ''; if (hs[i] > 0) b.style.setProperty('--cih', hs[i] + 'px'); });
}
document.getElementById('scheduleScope').addEventListener('click', e => {
  const button = e.target.closest('[data-scope]');
  if (!button || button.dataset.scope === state.scope) return;
  const to = button.dataset.scope;
  const kind = SCOPE_ORDER.indexOf(to) > SCOPE_ORDER.indexOf(state.scope) ? 'fwd' : 'back';
  // Full program <-> My agenda in the calendar: one pair, both ways alike (txGuards), whose
  // saved items move between their places in the two views (scopeKeys), each free to
  // change shape (reshape: My agenda draws a day to its own extent), the rest of either
  // view fading; the reader's place is kept (scopeGo)
  const cal = state.layout === 'calendar' && to !== 'participants' && state.scope !== 'participants';
  // In the list, the same pair: each saved session and talk moves between its card (or its
  // row in its session's card) and its My agenda row, the day headings and times with them
  // (opts.marks), one the other view shows nowhere near folding up or opening out as it
  // fades (opts.collapse, opts.grow); the item you were at stays where it was on the screen,
  // or the nearest the other view shows to it in time (scopeListAnchor, layLand)
  const list = state.layout === 'list' && to !== 'participants' && state.scope !== 'participants';
  // (read once the pressed button's frame is painted: opts.pre)
  let a = null;
  const pre = () => {
    const ta = TXP ? performance.now() : 0;
    a = list ? scopeListAnchor(to) : null;
    if (TXP && txpLive(txpCur)) txpCur.d.anchor = performance.now() - ta;   // (?txprof=1: the old view's place, measured)
  };
  // (and the toolbar, which each view has its own way, goes from one to the other as the
  // view changes: opts.tb)
  withTransition(cal || list ? 'fade' : kind, () => {
  if (cal){ scopeGo(to); return; }
  if (to === 'agenda') agendaLandOnSaved();
  showView(state.layout, to, list);
  if (list){ syncToolbarHeight(); return layLand(a, 'scope'); }
  // scrolled deep into the other view: start this one at its top, under the toolbar
  if (window.scrollY > programTop()) scrollToProgramTop();
  }, null, cal || list ? { to: { scope: to }, pair: 'scope', dir: to === 'agenda' ? 'in' : 'out', reshape: true, only: scopeKeys(), either: true, grow: true, cap: mxOrientCap(), pre, press: button, tb: true, ...(list ? { marks: true, collapse: true } : {}) }
    : { to: { scope: to }, pre, press: button, tb: true });
});
// The list's place, Full program <-> My agenda: the item at the top of what you read
// (layAnchor), and after it, should the other view not show it (a session not saved, or a
// saved one the program's search or streams hide), what that view shows from the same day
// and time on, then just before it.
function scopeListAnchor(to){
  const a = layAnchor('scope');
  if (!a || a.top || a.again) return a;
  const at = (d, m) => d * 1440 + m, here = at(a.day, a.min);
  const its = to === 'agenda'
    ? agendaSaved().filter(it => state.day === 'all' || it.di === state.day).map(it => ({ key: it.t ? 't-' + it.t.id : 's-' + it.s.id, a: at(it.di, toMin(it.start)), b: at(it.di, toMin(it.end)) }))
    : DATA.days.flatMap((d, di) => state.day !== 'all' && di !== state.day ? [] : d.slots.map(s => ({ key: 's-' + s.id, a: at(di, toMin(s.start)), b: at(di, toMin(s.end)) })));
  const next = its.filter(x => x.b > here).sort((p, q) => p.a - q.a).slice(0, 16), prev = its.filter(x => x.b <= here).sort((p, q) => q.a - p.a).slice(0, 4);
  return { ...a, keys: [...new Set([...a.keys, ...next.map(x => x.key), ...prev.map(x => x.key)])] };
}
// The keys of the saved items the calendar shows (the day's, or the week's): each saved
// session, and each saved talk with its session (which the Full program shows in its
// place, at Sessions; My agenda, with "Show full sessions"), for mxBegin to look up by id
// in both views (opts.only, opts.either): the rest of the Full program is no part of the
// change, and is not looked into.
function scopeKeys(){
  const keys = new Set();
  for (const it of agendaSaved()){
    if (state.day !== 'all' && it.di !== state.day) continue;
    keys.add('s-' + it.s.id);
    if (it.t) keys.add('t-' + it.t.id);
  }
  return [...keys];
}
// Full program <-> My agenda in the calendar, keeping the reader's place: a day at the
// same time of day (Horizontal: the canvas's left minute; Vertical: the time row under
// the stuck heads: orientPlace and orientKeep), All week at the same day and time
// (weekPlace); a switch straight back, nothing scrolled or changed in between, back to
// the very place it left (scopeLast), unless nothing showed there. A view that opens on
// another day (My agenda with nothing saved on this one: agendaLandOnSaved), or shows no
// calendar (nothing saved), starts at its top, as before.
let scopeLast = null;
function scopeGo(to){
  const day = state.day, from = scopeMark(), L = scopeLast;
  const same = L && L.to === state.scope && L.day === day && L.orient === state.orient && L.talks === state.programTalks && scopeSame(L.at, from);
  const back = same && L.any ? L.from : null;
  const keep = !back && dayViewShown() ? orientPlace() : null, wk = !back && state.day === 'all' ? weekPlace() : null;
  if (to === 'agenda') agendaLandOnSaved();
  const m = back ? back.m : keep && keep.m;
  if (m !== null && m !== undefined && day !== 'all' && state.day === day && state.orient === 'h') HZ.left[(to === 'agenda' ? 'a:' : '') + DATA.days[day].date] = m;
  showView(state.layout, to);
  if (state.day !== day || !document.querySelector('#agenda :is(.hz-day, .vt-day, .week-ov)')){
    if (window.scrollY > programTop()) scrollToProgramTop();
    scopeLast = null;
    return;
  }
  if (back) scopeReturn(back);
  else if (keep) orientKeep(keep);
  else if (wk) weekKeep(wk);
  else if (window.scrollY > programTop()) scrollToProgramTop();
  // (the page's own scroll: the tap on the switch is no scroll of the reader's, and the
  // toolbar, with the switch in it, stays as it was)
  TB.input = -1e9; TB.last = window.scrollY;
  scopeLast = { to, day, orient: state.orient, talks: state.programTalks, any: scopeAny(), from, at: scopeMark() };
}
// (where a calendar is: orientMark's page scroll and canvas minute, and All week's
// sideways scroll)
function scopeMark(){
  const sc = document.querySelector('#agenda .week-sc');
  return { ...orientMark(), wl: sc ? sc.scrollLeft : null };
}
const scopeSame = (a, b) => orientSame(a, b) && Math.abs((a.wl || 0) - (b.wl || 0)) < 2;
function scopeReturn(f){
  orientReturn(f);
  const sc = document.querySelector('#agenda .week-sc');
  if (sc && f.wl !== null && Math.abs(sc.scrollLeft - f.wl) > 1){ sc.scrollLeft = f.wl; sc.onscroll?.(); sxEdges(sc.closest('.sx-box')); }
}
// (whether any item shows below the toolbar)
function scopeAny(){
  const bar = stickyWrap.getBoundingClientRect().bottom, vh = innerHeight;
  for (const el of document.querySelectorAll('#agenda :is(.hz-bar, .vt-card, .week-blk:not(.week-off))')){
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > bar && r.top < vh) return true;
  }
  return false;
}
// All week: the day and the minute at the top left of what shows (Horizontal: the day's
// row at the line under the stuck ruler, the minute at the left of its scroller, past the
// day heads; Vertical: the day's column at the left, past the time axis, the minute at
// the line under the stuck day heads), and where that day's row or column is on the
// screen. weekKeep puts the same day and minute in the same place in the other week, as
// far as it goes (the page's scroll only when it is scrolled into the week, and never so
// far that the week ends above the bottom of the screen).
function weekPlace(){
  const ov = document.querySelector('#agenda .week-ov'), sc = ov && ov.querySelector('.week-sc');
  if (!sc) return null;
  const h = ov.classList.contains('week-h'), t0 = +ov.dataset.t0, t1 = +ov.dataset.t1, b = sc.getBoundingClientRect();
  const y = Math.max(ov.querySelector('.week-rul').getBoundingClientRect().bottom, tbEdge()), lab = ov.querySelector(h ? '.week-dayh' : '.week-axis');
  const x = b.left + (lab ? lab.getBoundingClientRect().width : 0);
  let col = null;
  for (const c of ov.querySelectorAll('.week-col')){
    const r = (h ? c.closest('.week-row') : c).getBoundingClientRect();
    col = c;
    if (h ? r.bottom > y + 8 : r.right > x + 8) break;
  }
  if (!col) return null;
  const r = col.getBoundingClientRect(), q = h ? (x - r.left) / (r.width || 1) : (y - r.top) / (r.height || 1);
  // (scrolled into the week: its top near the toolbar's edge or above, as a day's (orientPlace);
  // not the stuck ruler's bottom, which is below the week's top wherever the page is, so the
  // page scrolled even from its top, the header and the toolbar jumping with it)
  return { di: col.dataset.day, m: t0 + Math.min(1, Math.max(0, q)) * (t1 - t0), at: h ? col.closest('.week-row').getBoundingClientRect().top : r.left, x, y, into: ov.getBoundingClientRect().top < tbEdge() + 3 * remPx() };
}
function weekKeep(k){
  const ov = document.querySelector('#agenda .week-ov'), sc = ov && ov.querySelector('.week-sc'), col = ov && ov.querySelector(`.week-col[data-day="${k.di}"]`);
  if (!sc || !col) return;
  const h = ov.classList.contains('week-h'), t0 = +ov.dataset.t0, t1 = +ov.dataset.t1, q = Math.min(1, Math.max(0, (k.m - t0) / ((t1 - t0) || 1)));
  // (sideways first: Horizontal, to the minute; Vertical, the day's column where it was)
  let r = col.getBoundingClientRect();
  const dx = h ? r.left + q * r.width - k.x : r.left - k.at;
  if (Math.abs(dx) > 1){ sc.scrollLeft += dx; sc.onscroll?.(); sxEdges(sc.closest('.sx-box')); }
  if (!k.into) return;
  r = col.getBoundingClientRect();
  let dy = h ? col.closest('.week-row').getBoundingClientRect().top - k.at : r.top + q * r.height - k.y;
  const d = ov.getBoundingClientRect(), fill = d.bottom - (innerHeight - 16);
  if (fill < dy) dy = Math.max(fill, Math.min(dy, d.top - tbEdge() - 8));
  if (Math.abs(dy) > 1) window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + dy)), behavior: 'instant' });
}
// All week shows sessions only: there Sessions shows pressed and Talks is greyed out
// (aria-disabled, still focusable, with a tip and a description saying why, which a
// press also shows), while the choice itself (programTalks, and talks=1 in the address)
// is kept for the days.
function paintLevel(){
  const week = state.day === 'all';
  for (const b of document.querySelectorAll('[data-level]')){
    const talks = b.dataset.level === 'talks';
    b.setAttribute('aria-pressed', talks === (state.programTalks && !week));
    if (!talks) continue;
    if (week){ b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', 'levelWhy'); b.title = document.getElementById('levelWhy').textContent; }
    else if (b.hasAttribute('aria-disabled')){ b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); b.removeAttribute('title'); }
  }
}
document.getElementById('programLevel').addEventListener('click', e => {
  const b = e.target.closest('[data-level]');
  if (b && b.getAttribute('aria-disabled') === 'true'){ toast(document.getElementById('levelWhy').textContent); return; }
  if (!b || state.day === 'all' || (b.dataset.level === 'talks') === state.programTalks) return;
  // each session block turns into its talks (or folds them back in). Both ways alike: one
  // pair (txGuards), sessions named before their talks (nest), and the blocks free to
  // change shape (reshape: Vertical stretches its hours for the talks, which would
  // otherwise read as a page too unlike to morph).
  const talks = b.dataset.level === 'talks', day = state.layout === 'calendar';
  withTransition(day ? 'mx' : 'fade', () => {
    state.programTalks = talks;
    paintLevel();
    renderCalendar();
  }, null, { to: { programTalks: talks }, pair: 'level', dir: talks ? 'in' : 'out', press: b, ...(day ? { nest: true, reshape: true } : {}) });
});
function savedOrient(){
  try { return localStorage.getItem('aip2026-orient') === 'v' ? 'v' : 'h'; } catch (e) { return 'h'; }
}
function paintOrient(){
  for (const b of document.querySelectorAll('[data-orient]')) b.setAttribute('aria-pressed', b.dataset.orient === state.orient);
}
// Horizontal <-> Vertical: the sessions in sight move to their places in the other
// direction. Both ways alike: one pair (txGuards), each item free to change shape (a bar
// becomes a card: reshape), and the reader's place kept (orientPlace), so the two views
// show the same sessions and nearly all of them have somewhere to move to.
document.getElementById('programOrient').addEventListener('click', e => {
  const b = e.target.closest('[data-orient]');
  if (!b || b.dataset.orient === state.orient) return;
  const to = b.dataset.orient;
  withTransition('fade', () => {
    const keep = orientPlace(), from = orientMark();
    // (a switch straight back, nothing scrolled or changed in between: back to the very
    // place the reader left, not to a place read again off the other view; unless nothing
    // showed there, an empty stretch of a day: then the place this view shows is kept)
    const L = orientLast, back = keep && L && L.any && L.to === state.orient && L.hz === keep.hz && L.talks === state.programTalks && orientSame(L.at, from) ? L.from : null;
    state.orient = to;
    try { localStorage.setItem('aip2026-orient', state.orient); } catch (err) {}
    paintOrient();
    const m = back ? back.m : keep && keep.m;
    if (keep && m !== null && to === 'h') HZ.left[keep.hz] = m;
    renderCalendar();
    if (back) orientReturn(back); else orientKeep(keep);
    revealCalendar();
    // (the page's own scroll: the tap on the switch is no scroll of the reader's, and the
    // toolbar, with the switch in it, stays as it was)
    TB.input = -1e9; TB.last = window.scrollY;
    orientLast = keep && { to, hz: keep.hz, talks: state.programTalks, any: keep.seen > 0, from, at: orientMark() };
  }, null, { to: { orient: to }, pair: 'orient', dir: to === 'v' ? 'in' : 'out', reshape: true, sight: true, cap: mxOrientBudget(), press: b });
});
// Where the reader is in a day's calendar, to keep across Horizontal <-> Vertical: the
// minute at the start of what shows (Horizontal: the canvas's left edge; Vertical: the
// time row at the top, under the stuck heads), the first session (or talk) in sight
// there, and whether the page is scrolled into the day (its head stuck under the toolbar).
// null: not a day calendar.
function orientPlace(){
  if (!dayViewShown()) return null;
  const main = document.getElementById('agenda'), h = main.querySelector('.hz-day'), v = main.querySelector(':scope > .vt-day');
  const top = (tbEdge() || 150) + 3 * remPx(), vh = innerHeight;
  const date = DATA.days[state.day].date, hz = (dvAgenda() ? 'a:' : '') + date;
  // (the items in sight (seen: how many), and those nearest the top left of the part that
  // shows: by their row, then by how far they start from that edge; a few, best first, as
  // the other view takes the first it can show at that place. Vertical's full-width rows
  // (a meal, a plenary) are seen but not among them: they say nothing about which lanes
  // to show, and their lane in Horizontal is mostly at the very bottom.)
  const first = (els, box, place) => {
    const all = [];
    for (const el of els){
      const r = el.getBoundingClientRect();
      if (r.height < 2 || r.bottom <= box.top + 4 || r.top >= vh - 8 || r.right <= box.left + 4 || r.left >= box.right - 4) continue;
      all.push({ s: Math.max(0, r.top - box.top) * 4 + Math.abs(Math.max(r.left, box.left) - box.left), ok: place(el), it: { sid: el.dataset.sid || el.dataset.inSid || '', tid: el.dataset.tid || '' } });
    }
    return { seen: all.length, items: all.filter(a => a.ok).sort((a, b) => a.s - b.s).slice(0, 24).map(a => a.it) };
  };
  if (h){
    const vp = h.querySelector('.hz-vp'), head = h.querySelector('.hz-top').getBoundingClientRect(), b = vp.getBoundingClientRect();
    const lab = vp.querySelector('.hz-label'), left = b.left + (lab ? lab.offsetWidth : 0);
    const m = HZ.left[hzKey(h)];
    return { hz, m: Number.isFinite(m) ? m : null, into: h.getBoundingClientRect().top < top, ...first(h.querySelectorAll('.hz-bar[data-sid], .hz-talk[data-tid]'), { top: Math.max(head.bottom, 0), left, right: b.right }, () => true) };
  }
  if (v){
    const grid = v.querySelector('.vt-grid, .vt-list');
    if (!grid) return null;
    const g = grid.getBoundingClientRect(), y = Math.max(top, g.top);
    let m = null;
    for (const el of v.querySelectorAll('.vt-line.f[data-m], .vt-lb[data-m]')){
      if (el.getBoundingClientRect().top > y + 2 && m !== null) break;
      m = +el.dataset.m;
    }
    const w = v.querySelector('.vt-wrap.scroll'), wb = w ? w.getBoundingClientRect() : g;
    const tc = v.querySelector('.vt-tcol'), left = wb.left + (w && tc ? tc.offsetWidth : 0);
    return { hz, m, into: v.getBoundingClientRect().top < top, ...first(v.querySelectorAll('.vt-card:is([data-sid], [data-tid]), .vt-card .vt-tk[data-tid]'), { top: y, left, right: wb.right }, el => !el.closest('.vt-card.band')) };
  }
  return null;
}
// ...and the same place in the new direction: Vertical scrolls the page to that minute's
// row (at once, under the stuck heads: the row the next switch reads back) and its grid
// sideways to the item's column; Horizontal (its canvas already at that minute: HZ.left)
// scrolls the page to the item's lane. The item is the first in sight that has a stream of
// its own in Vertical and that the other view shows at that place. A page not scrolled
// into the day stays where it is while the place shows in the upper half of the screen,
// and a day never ends above the bottom of the screen while it has more above to show.
function orientKeep(k){
  if (!k) return;
  const main = document.getElementById('agenda'), vh = innerHeight, top = (tbEdge() || 150) + 3 * remPx();
  const sel = it => it.tid ? `[data-tid="${CSS.escape(it.tid)}"]` : `[data-sid="${CSS.escape(it.sid)}"]:not([data-tid])`;
  const h = main.querySelector('.hz-day'), v = main.querySelector(':scope > .vt-day');
  if (!h && !v) return;
  let dy = 0;
  if (v){
    const marks = [...v.querySelectorAll('.vt-line.f[data-m], .vt-lb[data-m]')];
    const row = k.m === null ? null : marks.filter(el => +el.dataset.m <= k.m + .5).pop() || marks[0];
    if (row){ const t = row.getBoundingClientRect().top; if (k.into || t > vh * .5) dy = t - top + 1; }
    let el = null;
    for (const it of k.items){
      el = v.querySelector('.vt-card' + sel(it)) || v.querySelector('.vt-tk' + sel(it)) || (it.tid && it.sid && v.querySelector(`.vt-card[data-sid="${CSS.escape(it.sid)}"]:not([data-tid])`));
      if (el && !el.closest('.vt-card.band')) break;
      el = null;
    }
    const w = v.querySelector('.vt-wrap.scroll');
    if (el && w){
      const wb = w.getBoundingClientRect(), r = el.getBoundingClientRect(), tc = v.querySelector('.vt-tcol'), l = wb.left + (tc ? tc.offsetWidth : 0);
      if (r.left < l || r.right > wb.right){
        w.scrollLeft += r.left - l - 6;
        const bar = w.previousElementSibling;
        if (bar && bar.matches('.vt-hbar')) bar.querySelector('.vt-hsc').scrollLeft = w.scrollLeft;
        sxEdges(w.closest('.sx-box'));
      }
    } else if (el){
      // (a phone's list: the sessions starting at that minute one under another, so the
      // item can be screens below its row's head; then the page goes to the item)
      const t = el.getBoundingClientRect().top;
      if (t - dy > vh * .5) dy = t - top - 1;
    }
  } else {
    // (only an item the canvas shows at that minute: one starting past its right edge
    // would bring up a lane with nothing in sight)
    const vp = h.querySelector('.hz-vp'), b = vp.getBoundingClientRect(), lab = vp.querySelector('.hz-label'), l = b.left + (lab ? lab.offsetWidth : 0);
    let el = null;
    for (const it of k.items){
      el = h.querySelector('.hz-bar' + sel(it)) || h.querySelector('.hz-talk' + sel(it)) || (it.tid && it.sid && h.querySelector(`.hz-bar[data-sid="${CSS.escape(it.sid)}"]`));
      const r = el && el.getBoundingClientRect();
      if (r && r.right > l + 8 && r.left < b.right - 8) break;
      el = null;
    }
    const lane = el && (el.closest('.hz-lane') || el);
    if (lane){
      // (under the toolbar and the slim head, as hzReveal puts a bar)
      const t = lane.getBoundingClientRect().top, head = h.querySelector('.hz-ruler').offsetHeight + 18;
      if (k.into || t > vh * .5) dy = t - tbEdge() - head - 8;
    }
  }
  const d = (h || v).getBoundingClientRect(), fill = d.bottom - (vh - 16);
  if (fill < dy) dy = Math.max(fill, Math.min(dy, d.top - tbEdge() - 8));
  if (Math.abs(dy) > 1) window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + dy)), behavior: 'instant' });
}
// The last switch, to know a switch straight back (orientLast: where it came from and
// where it put the reader): the page's scroll, the canvas's left minute (Horizontal) or the
// grid's sideways scroll (Vertical), and the page's height (a redraw in between changes it).
let orientLast = null;
function orientMark(){
  const main = document.getElementById('agenda'), h = main.querySelector('.hz-day'), v = main.querySelector(':scope > .vt-day');
  const w = v && v.querySelector('.vt-wrap.scroll'), m = h ? HZ.left[hzKey(h)] : null;
  return { y: window.scrollY, m: Number.isFinite(m) ? m : null, sl: w ? w.scrollLeft : null, ph: document.documentElement.scrollHeight };
}
const orientSame = (a, b) => Math.abs(a.y - b.y) < 2 && Math.abs((a.sl || 0) - (b.sl || 0)) < 2 && Math.abs(a.ph - b.ph) < 2
  && (a.m === null) === (b.m === null) && Math.abs((a.m || 0) - (b.m || 0)) < .5;
function orientReturn(f){
  const w = document.querySelector('#agenda > .vt-day .vt-wrap.scroll');
  if (w && f.sl !== null){
    w.scrollLeft = f.sl;
    const bar = w.previousElementSibling;
    if (bar && bar.matches('.vt-hbar')) bar.querySelector('.vt-hsc').scrollLeft = w.scrollLeft;
    sxEdges(w.closest('.sx-box'));
  }
  if (Math.abs(window.scrollY - f.y) > 1) window.scrollTo({ top: Math.round(f.y), behavior: 'instant' });
}
// A switch in the toolbar whose result is out of sight below it (a phone's tall toolbar
// over All week): bring the calendar's top up under the toolbar, so the change shows.
function revealCalendar(){
  const el = document.querySelector('#agenda .week-sx, #agenda .hz-day, #agenda .vt-day');
  if (!el) return;
  const top = el.getBoundingClientRect().top;
  // phones: bring it up when only its top edge shows; desktops: only when it is off screen
  if (top < innerHeight - (PHONE_MQ.matches ? 160 : 24)) return;
  window.scrollTo({ top: Math.round(window.scrollY + top - stickyWrap.getBoundingClientRect().height - 12), behavior: 'instant' });
}
// A day of the Full program or of My agenda in Horizontal or Vertical.
const dayViewShown = () => state.layout === 'calendar' && state.scope !== 'participants' && state.day !== 'all';
PHONE_MQ.addEventListener('change', () => {
  if (dayViewShown()) renderCalendar();
});
let dayViewResize = 0;
window.addEventListener('resize', () => {
  clearTimeout(dayViewResize);
  dayViewResize = setTimeout(() => {
    const main = document.getElementById('agenda');
    if (main.querySelector('.hz-day')) hzDraw(main);
    else if (main.querySelector('.vt-grid') && Math.abs(main.clientWidth - vtWidth) > 40) renderCalendar();
  }, 120);
});
// "Show full sessions" is remembered, as Hide clash warnings is, and carried in the
// address of My agenda's calendar (full=1) so a shared or reloaded view keeps it.
function savedFull(){
  try { return localStorage.getItem('aip2026-full-sessions') === '1'; } catch (e) { return false; }
}
document.getElementById('includeParents').checked = savedFull();
document.getElementById('includeParents').addEventListener('change', e => {
  try { localStorage.setItem('aip2026-full-sessions', e.target.checked ? '1' : '0'); } catch (err) {}
  // each saved talk's session grows out of it (or shrinks back into it); the rest move
  // the page stays where it was (quick toggles redraw while a morph is still running,
  // and a redraw can briefly shorten the page and pull the scroll up)
  const y = window.scrollY;
  withTransition('mx', () => { renderCalendar(); if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' }); }, null, { to: {}, reshape: true, pair: 'full', dir: e.target.checked ? 'in' : 'out' });
});

const eventDialog = document.getElementById('eventDialog');
let dialogTrigger, dialogBefore = null;
// The details' save button says what is so and what a click does: "☆ Save talk", or
// "★ Saved" (its name adds "remove from My agenda"). The words change with the state,
// so it is a plain button, not a toggle (aria-pressed would contradict the words).
function favouriteButtonInner(saved, kind){
  return saved ? `<span aria-hidden="true">★</span> Saved<span class="visually-hidden">: remove ${kind} from My agenda</span>`
    : `<span aria-hidden="true">☆</span> Save ${kind}`;
}
function favouriteButton(id, kind){
  const saved = state.starred.has(id);
  return `<button type="button" class="ag-btn detail-save${saved ? ' on' : ''}" data-detail-save="${id}" data-kind="${kind}" title="${saved ? `In My agenda. Click to remove the ${kind}` : 'Save to My agenda'}">${favouriteButtonInner(saved, kind)}</button>`;
}
function replaceButton(s, t){
  if (state.starred.has(s.id)) return '';
  const saved = s.talks.filter(x => state.starred.has(x.id));
  if (t ? !state.starred.has(t.id) : !saved.length) return '';
  const n = saved.length;
  return `<button class="ag-btn" data-replace-session="${s.id}">Replace with whole session</button>
    <small class="replace-note">Saves the whole session and removes ${n === 1 ? 'your saved talk' : 'your ' + n + ' saved talks'} from it.</small>`;
}
// The details of a session (its talks as folds), or of one talk (the talk view: its
// speakers, when and where, the session it is in, its abstract). The search's words are
// marked in them as in the view behind (not over Participants, whose search is its own).
// `at`, in a session's details: the talk shown open (the one they were opened from).
function fillEventDialog(sid, tid, at){
  const s = slotById(sid);
  const t = s.talks.find(talk => talk.id === tid);
  eventDialog.dataset.sid = s.id;
  eventDialog.dataset.tid = t ? t.id : '';
  const day = DATA.days.find(d => d.slots.includes(s));
  const talks = t ? [t] : [...s.talks];
  const personal = state.scope === 'agenda';
  if (personal) talks.sort((a,b) => Number(state.starred.has(b.id)) - Number(state.starred.has(a.id)));
  const fmt = state.scope === 'participants' ? esc : hl;
  const aff = p => fmt !== esc && speakerInAlias(p) ? '<mark class="hlm">' + esc(p.a) + '</mark>' : fmt(p.a);
  const names = sp => sp.map(p => `<i class="ed-name">${fmt(p.n)}</i>` + (p.a ? ` <span class="ed-aff">(${aff(p)})</span>` : '')).join('; ');
  const details = talks.map(talk => {
    const saved = state.starred.has(talk.id);
    const open = t || talk.id === at || (personal && saved) || openMatchingTalk(talk,s);
    const who = talk.sp.length ? `<p class="ed-who">${names(talk.sp)}</p>` : '';
    if (t) return `${who}<h3>Abstract</h3><div class="detail-text">${paras(t.d || 'No abstract provided.', fmt)}</div>`;
    return `<details ${open?'open':''} data-tid="${talk.id}"><summary><span class="ed-ttime">${saved?'<span class="saved-marker">★</span> ':''}${talk.s}–${talk.e}</span><span class="ed-ttitle">${fmt(talk.t)}</span></summary>
      ${who}<div class="detail-text">${paras(talk.d || 'No abstract provided.', fmt)}</div>
      ${favouriteButton(talk.id,'talk')}</details>`;
  }).join('');
  const [c, bg] = CAT_COLORS[s.cat];
  const sessionSaved = t && state.starred.has(s.id) ? ' <span class="ed-saved">★ Whole session in your agenda</span>' : '';
  // (the stream's name beside its short form: QST, Quantum Science & Technology)
  const stream = s.grp && DATA.groups[s.grp] ? `<span class="ed-stream">${esc(DATA.groups[s.grp])}</span>` : '';
  const kicker = `<span class="badge" style="cursor:default">${esc(s.grp || DATA.cats[s.cat])}</span><span>${t ? 'Talk' : 'Session'}</span>${stream}`;
  const body = `${eventInfoHtml(s, fmt)}${!t && s.desc ? '<div class="detail-text">' + paras(s.desc, fmt) + '</div>' : ''}${t ? details : ''}`;
  // (over the program's list, View in program would only close them onto the same row)
  const overList = state.scope === 'program' && state.layout === 'list';
  // the room's campus map beside it (Map and Overflow map kept together on a narrow screen)
  const maps = roomMapLinks(s.room);
  document.getElementById('eventContent').innerHTML = `<div class="ed-head" style="--c:${c};--cbg:${bg}">
    <p class="ed-kicker">${kicker}</p>
    <h2 id="eventTitle" tabindex="-1">${fmt(t ? t.t : s.title)}</h2>
    <p class="ed-meta"><span class="ed-day">${esc(day.label)}</span><span class="visually-hidden">, </span><span class="ed-time">${t ? t.s : s.start}–${t ? t.e : s.end}<small>AEDT</small></span><span class="visually-hidden">, </span><span class="ed-room">${esc(s.room || 'Room to be confirmed')}</span>${maps ? `<span class="room-maps">${maps}</span>` : ''}</p>
    ${t ? `<p class="ed-parent"><span><span class="ed-in">In </span>${fmt(s.title)}<span class="ed-in">, ${s.start}–${s.end}</span></span>${sessionSaved}</p>` : (s.conv && s.conv.length ? '<p class="ed-conv"><span>Convened by ' + s.conv.map(n => `<i class="ed-name">${fmt(n)}</i>`).join(', ') + '</span></p>' : '')}
  </div>
  <div class="ed-actions">${favouriteButton(t ? t.id : s.id, t ? 'talk' : 'session')}
    ${overList ? '' : `<button class="ag-btn" ${programJumpAttrs({di:DATA.days.indexOf(day), s, t})}>View in program</button>`}
    <button class="ag-btn" data-share="${t ? 't=' + t.id : 's=' + s.id}" data-share-title="${esc(t ? t.t : s.title)}">Share link</button>
    ${t && t.u ? `<a class="ag-btn" href="${esc(t.u)}" target="_blank" rel="noopener">Open in Indico${NEW_TAB}</a>` : ''}
    ${t ? `<button type="button" class="ag-btn" data-dlg-session="${s.id}" data-dlg-from="${t.id}">Whole session<span class="visually-hidden">: ${esc(s.title)}</span></button>` : ''}
    ${replaceButton(s, t)}</div>
  ${body ? `<div class="ed-body">${body}</div>` : ''}
  ${!t ? (details ? `<div class="ed-talks">${details}</div>` : (!s.desc && !s.info ? '<div class="ed-body"><p class="ed-who">No abstract provided.</p></div>' : '')) : ''}`;
}
// Opening the details adds a step to the browser history, so Back (or a phone's back
// gesture) closes them; Forward opens them again. `button` is the block that opened them
// (null when only the history knows what was open).
let dlgSeq = 0, dlgDoneSeq = 0;
// What the details grow out of and shrink back into: the item that opened them; for a
// talk in the list, its row (not its abstract under it, when that is shown in place).
const dlgBox = el => el.matches('.t-open') ? el : el.closest(MX_ITEM) || el;
function openEventDialog(button, sid, tid, fromHistory, still){
  // opened again while it closes (DLG_JS): that closing is over, the dialog stays open
  const again = dlgAbortClose(eventDialog);
  if (again) eventDialogDone();
  fillEventDialog(sid, tid);
  dialogTrigger = button;
  dialogBefore = new Set(state.starred);
  if (!eventDialog.open || again){ dlgSeq++; dlgClosing = false; if (!fromHistory) dlgHistoryOpen(sid, tid); }
  const open = () => { hideToast(); if (!eventDialog.open) eventDialog.showModal(); eventDialog.scrollTop = 0; };
  // the dialog grows out of the block that opened it (not from inside another dialog)
  if (still || !button || button.closest('dialog') || !button.getClientRects().length) open();
  else withTransition('dlg', () => { open(); return eventDialog; }, dlgBox(button));
}
document.addEventListener('click', e => {
  const button = e.target.closest('[data-session-detail]');
  if (!button) return;
  openEventDialog(button, button.dataset.sessionDetail, button.dataset.talkDetail || '');
});
// the block in the page that opens these details, if one is showing
function detailButton(sid, tid){
  return [...document.querySelectorAll(`#main [data-session-detail="${CSS.escape(sid)}"]`)]
    .find(b => (b.dataset.talkDetail || '') === (tid || '') && b.getClientRects().length) || null;
}
// ...and shrinks back into it (or into what now stands for it) on Close, Escape, a click
// outside it or Back
function closeEventDialog(){
  if (!eventDialog.open) return;
  dlgClosing = true;   // until it has closed: Back going through must not open it a step again
  dlgHistoryClose();
  if (buildDialog.open){ eventDialog.close(); return; }
  withTransition('dlg', () => {
    eventDialog.close();
    if (eventDialog.open) return null;
    eventDialogDone();   // may redraw; moves the focus back
    const f = document.activeElement, el = f && f.closest && f.closest('#main [data-session-detail]') ? f
      : dialogTrigger && dialogTrigger.isConnected ? dialogTrigger : null;
    const box = el && dlgBox(el), r = box && box.getBoundingClientRect();
    return r && r.width && r.bottom > 0 && r.top < innerHeight ? box : null;
  }, eventDialog);
}
eventDialog.querySelector('form').addEventListener('submit', e => {
  if (motionReduced() || !document.startViewTransition) return;
  e.preventDefault();
  closeEventDialog();
});
eventDialog.addEventListener('cancel', e => {
  if (!e.cancelable || motionReduced() || !document.startViewTransition) return;
  e.preventDefault();
  closeEventDialog();
});
eventDialog.addEventListener('click', e => {
  const jump = e.target.closest('[data-goprogram]');
  if (jump){
    delete eventDialog.dataset.changed;
    dlgNow(eventDialog);
    dlgHistoryClose();
    if (buildDialog.open){ bd.nav = true; dlgNow(buildDialog); pnlHistoryClose(); }
    openInProgram(jump);
    return;
  }
  // A talk's details give way to its session's, with that talk open among the others; the
  // step in the history is the session's now (Back closes them, as it would have).
  const whole = e.target.closest('[data-dlg-session]');
  if (whole){
    const sid = whole.dataset.dlgSession, from = whole.dataset.dlgFrom;
    fillEventDialog(sid, '', from);
    if (dlgEntry && history.state && history.state.dlg) try { history.replaceState({ ...history.state, dlg: { s: sid, t: '' } }, ''); } catch (err) {}
    eventDialog.scrollTop = 0;
    const fold = eventDialog.querySelector(`details[data-tid="${CSS.escape(from)}"]`);
    if (fold){
      fold.querySelector('summary').focus({ preventScroll: true });
      fold.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else document.getElementById('eventTitle').focus();
    return;
  }
  const rep = e.target.closest('[data-replace-session]');
  if (rep){
    const s = slotById(rep.dataset.replaceSession);
    let n = 0;
    s.talks.forEach(x => { if (state.starred.delete(x.id)) n++; });
    state.starred.add(s.id);
    saveStars();
    paintStarCount();
    eventDialog.dataset.changed = 'true';
    fillEventDialog(eventDialog.dataset.sid, eventDialog.dataset.tid);
    document.getElementById('eventTitle').focus();
    toast(`Saved the whole session in place of ${n} talk${n === 1 ? '' : 's'}`);
    return;
  }
  const btn = e.target.closest('[data-detail-save]');
  if (!btn) return;
  const id = btn.dataset.detailSave;
  const wasSaved = state.starred.delete(id);
  if (!wasSaved) state.starred.add(id);
  btn.classList.toggle('on', !wasSaved);
  btn.title = wasSaved ? 'Save to My agenda' : `In My agenda. Click to remove the ${btn.dataset.kind}`;
  btn.innerHTML = favouriteButtonInner(!wasSaved, btn.dataset.kind);
  const marker = btn.closest('details')?.querySelector('.saved-marker');
  if (marker) marker.textContent = wasSaved ? '' : '★ ';
  saveStars();
  paintStarCount();
  eventDialog.dataset.changed = 'true';
});
// Runs once per opening, whichever comes first: closeEventDialog (the close event can wait
// until a transition ends) or the close event (any other way of closing).
eventDialog.addEventListener('close', eventDialogDone);
// While the details are open the page under them holds still: a wheel or a swipe beside
// them, or one that runs past the end of a long abstract, moved the page (and could fold
// the toolbar) under a modal. The root's overflow is hidden (html.scroll-lock): the page
// keeps its scroll, so nothing scrolls and nothing is redrawn (a body fixed at -scrollY
// would scroll the page to 0 and back, and the toolbar would unfold at the top and fold
// again); iOS Safari keeps a hidden root still since 16. The dialog scrolls on its own, its
// overscroll contained (styles.css). Where the page had a scrollbar, its gutter is kept
// (scroll-lock-gutter), so nothing moves sideways. Driven by the open attribute, so every
// way of opening and closing counts, and the page stays held through the closing animation.
// On release the scroll is put back where it was, should anything have moved it.
const dlgLock = { y: 0, on: false };
new MutationObserver(() => {
  const open = eventDialog.open, root = document.documentElement;
  if (open === dlgLock.on) return;
  dlgLock.on = open;
  if (open){
    dlgLock.y = scrollY;
    root.classList.toggle('scroll-lock-gutter', innerWidth - root.clientWidth > 0);
    root.classList.add('scroll-lock');
  } else {
    root.classList.remove('scroll-lock', 'scroll-lock-gutter');
    if (Math.abs(scrollY - dlgLock.y) > 0.5) scrollTo({ left: scrollX, top: dlgLock.y, behavior: 'instant' });
  }
}).observe(eventDialog, { attributes: true, attributeFilter: ['open'] });
function eventDialogDone(){
  if (!eventDialog.open) dlgClosing = false;
  if (dlgDoneSeq === dlgSeq) return;
  dlgDoneSeq = dlgSeq;
  dlgHistoryClose();
  eventDialogClosed();
}
lightDismiss(eventDialog, closeEventDialog);
function eventDialogClosed(){
  if (buildDialog.open && dialogTrigger && buildDialog.contains(dialogTrigger)){
    // Opened from Build my agenda: refresh its ticks and stay in it.
    if (eventDialog.dataset.changed){ delete eventDialog.dataset.changed; bd.changed = true; bdPaintChecks(); }
    dialogTrigger.focus({ preventScroll: true });
    return;
  }
  if (!eventDialog.dataset.changed) return;
  delete eventDialog.dataset.changed;
  const oldScroll = dialogTrigger?.closest('.week-scroll,.cal-scroll');
  const left = oldScroll?.scrollLeft || 0, top = oldScroll?.scrollTop || 0;
  rerender();
  // unstarred here while in My agenda: offer Undo, as Remove does
  if (state.scope === 'agenda' && dialogBefore && starsLeft(dialogBefore)) offerUndo(dialogBefore, removedMessage(dialogBefore));
  const scope = state.scope === 'participants' ? document.querySelector('#people')
    : state.scope === 'agenda' && state.layout === 'list' ? document.querySelector('#builder') : document.querySelector('#agenda');
  const selector = dialogTrigger && `[data-session-detail="${dialogTrigger.dataset.sessionDetail}"][data-talk-detail="${dialogTrigger.dataset.talkDetail}"]` +
    (dialogTrigger.dataset.pi ? `[data-pi="${dialogTrigger.dataset.pi}"]` : '');
  const replacement = selector ? [...scope.querySelectorAll(selector)].find(b => b.offsetWidth) : null;
  const scroller = replacement?.closest('.week-scroll,.cal-scroll');
  if (scroller) scroller.scrollTo({left,top,behavior:'instant'});
  const fallback = state.scope === 'agenda' ? document.getElementById('builderTitle') : document.querySelector('#scheduleScope [aria-pressed="true"]');
  (replacement || fallback).focus({preventScroll:true});
}

// ---------- print or save as PDF ----------
// My agenda prints from a dedicated A4 list; the program view prints the page as before.
const PRINT_TITLE = 'AIP Congress 2026 - My agenda';
let titleBeforePrint = null;
function buildPrintDoc(){
  const items = agendaItems();
  exportClashes(items);
  const groups = clashGroups(items);
  const groupNo = new Map(), softs = clashGroups(items, 'soft'), softNo = new Map();
  groups.forEach((g, i) => g.forEach(it => groupNo.set(it, i + 1)));
  softs.forEach((g, i) => g.forEach(it => softNo.set(it, i + 1)));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  let generated;
  try { generated = new Date().toLocaleString('en-AU', { day:'numeric', month:'long', year:'numeric', hour:'numeric', minute:'2-digit' }); }
  catch (e) { generated = new Date().toString(); }
  const people = sp => sp.map(p => `<span class="pd-p"><i class="pd-n">${esc(p.n)}</i>${p.a ? `<span class="pd-aff">${esc(p.a)}</span>` : ''}</span>`).join('');
  const row = it => {
    const who = it.t ? (it.t.sp.length ? people(it.t.sp) : 'Speaker TBA') : (it.s.conv || []).map(n => `<i class="pd-n">${esc(n)}</i>`).join('; ');
    const sess = it.t ? `${esc(it.s.title)}${it.s.room ? `<span class="pd-room">${esc(it.s.room)}</span>` : ''}`
      : `${esc(it.s.room || 'Belinda Hutchinson Building')}${it.s.talks.length ? `<span class="pd-room">${plural(it.s.talks.length, it.s.cat === 'poster' ? 'poster' : 'talk')}</span>` : ''}`;
    const clash = (groupNo.has(it) ? `<span class="pd-clash">Clash ${groupNo.get(it)}</span>` : '')
      + (softNo.has(it) ? `<span class="pd-clash soft">Possible clash ${softNo.get(it)}</span>` : '');
    const inner = it.inner && it.inner.length ? `<ul class="pd-inner">${it.inner.map(t =>
      `<li><span class="pd-it">&#9733; ${t.s}&#8211;${t.e}</span>${esc(t.t)}${t.sp.length ? ` <i class="pd-aff pd-n">${esc(t.sp.map(p => p.n).join(', '))}</i>` : ''}</li>`).join('')}</ul>` : '';
    return `<tr style="--c:${CAT_COLORS[it.s.cat][0]}"><td class="pd-time">${it.start}&#8211;${it.end}</td><td class="pd-kind">${kindLabel(it)}</td><td class="pd-title">${esc(itemTitle(it))}${inner}${clash}</td><td class="pd-who">${who}</td><td class="pd-sess">${sess}</td></tr>`;
  };
  let html = `<h1>AIP Congress 2026<span class="pd-sub">My agenda</span></h1>
    <p class="pd-meta"><span>${esc(agendaCountText(items, false, ', '))}</span><span>about ${plannedHours(items).toFixed(1)} h</span><span>${groups.length ? clashWords(groups.length, groups.reduce((n, g) => n + g.length, 0)) : 'no clashes'}${softs.length ? ', ' + softWords(softs.length, softs.reduce((n, g) => n + g.length, 0)) : ''}</span></p>
    <p class="pd-meta"><span>All times AEDT (Australia/Sydney)</span><span>Belinda Hutchinson Building, The University of Sydney</span><span>Generated ${esc(generated)}</span></p>`;
  DATA.days.forEach((d, di) => {
    const dayItems = items.filter(x => x.di === di);
    if (!dayItems.length) return;
    html += `<section class="pd-day"><h2>${esc(d.label)} 2026</h2><table>
      <thead><tr><th scope="col" class="pd-time">Time</th><th scope="col" class="pd-kind">Kind</th><th scope="col" class="pd-title">Title</th><th scope="col" class="pd-who">Speakers</th><th scope="col" class="pd-sess">Session / room</th></tr></thead>
      <tbody>${dayItems.map(row).join('')}</tbody></table></section>`;
  });
  if (groups.length){
    html += `<section class="pd-clashes"><h2>Clash details</h2>` + groups.map((g, i) => `<div class="pd-group">
      <h3>Clash ${i + 1}<span class="pd-it">${esc(g[0].d.label)}</span><span class="pd-it">${groupSpan(g)}</span></h3>
      <ul>${g.map(it => `<li><span class="pd-it">${it.start}&#8211;${it.end}</span><span class="pd-k">${kindLabel(it)}</span>${esc(itemTitle(it))}${it.t ? ` (in ${esc(it.s.title)})` : ''}</li>`).join('')}</ul></div>`).join('') + `</section>`;
  }
  if (softs.length){
    html += `<section class="pd-clashes"><h2>Possible clashes</h2><p class="pd-note">Talks at different times in sessions that overlap: being at both means leaving one session part-way.</p>` + softs.map((g, i) => `<div class="pd-group">
      <h3>Possible clash ${i + 1}<span class="pd-it">${esc(g[0].d.label)}</span><span class="pd-it">${groupSpan(g)}</span></h3>
      <p class="pd-note">${softReason(g)}.</p>
      <ul>${g.map(it => `<li><span class="pd-it">${it.start}&#8211;${it.end}</span><span class="pd-k">${kindLabel(it)}</span>${esc(itemTitle(it))}${it.t ? ` (in ${esc(it.s.title)}, ${it.s.start}&#8211;${it.s.end})` : ''}</li>`).join('')}</ul></div>`).join('') + `</section>`;
  }
  html += `<p class="pd-foot">From the AIP Congress 2026 Program Explorer, built from the official Indico timetable. Times and rooms can change; check the official program close to the day.</p>`;
  return html;
}
function preparePrint(){
  if (titleBeforePrint !== null || state.scope !== 'agenda' || !state.starred.size) return;
  document.getElementById('printDoc').innerHTML = buildPrintDoc();
  document.body.classList.add('print-agenda');
  const page = document.createElement('style');
  page.id = 'printPage';
  page.textContent = '@page{size:A4;margin:14mm 12mm}';
  document.head.appendChild(page);
  titleBeforePrint = document.title;
  document.title = PRINT_TITLE;
}
function finishPrint(){
  if (titleBeforePrint === null) return;
  document.title = titleBeforePrint;
  titleBeforePrint = null;
  document.body.classList.remove('print-agenda');
  document.getElementById('printPage')?.remove();
  document.getElementById('printDoc').innerHTML = '';
}
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', finishPrint);
document.getElementById('printAgenda').addEventListener('click', () => {
  exportSay(`Opened printing for your agenda (${agendaSize()}). To keep a file, choose Save as PDF as the printer.`);
  preparePrint();
  window.print();
});

// ---------- undo: removals, Clear all, Replace ----------
// Any removal from My agenda (Remove, unstarring in the list or the details, Keep this,
// Clear all, Replace) offers Undo in a bar at the foot of the screen, until the next
// ordinary star change, Dismiss, or a while without attention. Ctrl/Cmd+Z undoes too.
let undoSnapshot = null, undoTimer = 0;
const undoBar = document.getElementById('undoBar');
// Focus that follows a change made inside a transition (Remove, Keep this, Undo, Clear
// all): the browser's own scroll to a focused control, run in a view transition's
// update, can throw the page hundreds of pixels; so the focus never scrolls, and only a
// control really out of sight (above the screen, under the sticky toolbar, or under the
// Undo bar) is brought back into view, by the least scroll.
function focusQuiet(el){
  if (!el) return;
  el.focus({ preventScroll: true });
  // measured once the change has settled: in the update, rows off screen still have
  // their estimated heights (content-visibility), and a scroll would not show yet
  const check = () => {
    if (document.activeElement !== el || !el.isConnected) return;
    const r = el.getBoundingClientRect();
    if (!r.height || getComputedStyle(el).position === 'fixed') return;
    const top = stickyWrap.getBoundingClientRect().bottom + 8;
    const ub = undoBar.hidden ? null : undoBar.getBoundingClientRect();
    const bottom = (ub && ub.height ? ub.top : innerHeight) - 8;
    const d = r.top < top ? r.top - top : r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : 0;
    if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
  };
  const vt = viewTx && viewTx.vt;
  if (vt) vt.finished.then(check, check);
  else requestAnimationFrame(() => requestAnimationFrame(check));
}
// My agenda's rows (content-visibility) have only estimated heights until they have been
// on screen, and a redraw replaces them all: the rows above shift, and with them the page.
// A removal or an Undo names a row that should stay where it is (or land where the removed
// one stood); this puts it there, by scrolling, once the redraw has been laid out, and
// again as rows scrolled to meet the screen take their true heights.
// ...and the rows keep the heights they had (a redraw made for a removal or an Undo draws
// them with these as their estimates: nothing above the change moves)
let agHeights = null;
function agRemember(){
  agHeights = new Map();
  for (const r of document.querySelectorAll('#builderList .ag-row')){
    const b = r.querySelector('.rm'), cs = getComputedStyle(r);   // (the estimate is of the content box)
    const h = Math.round(r.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth));
    if (b && h > 0) agHeights.set(b.dataset.sstar || b.dataset.tstar, h);
  }
}
const agRowBtn = id => document.querySelector(`#builderList [data-sstar="${CSS.escape(id)}"], #builderList [data-tstar="${CSS.escape(id)}"]`);
const agRowTop = el => { const r = el && (el.closest('.ag-row') || el); return r && r.getClientRects().length ? r.getBoundingClientRect().top : null; };
function agKeepStill(find, top){
  let calm = 0, n = 0;
  const fix = () => {
    const t = agRowTop(find());
    if (t === null) return true;
    const d = t - top;
    if (Math.abs(d) > 1){ window.scrollBy({ top: d, behavior: 'instant' }); calm = 0; } else calm++;
    return false;
  };
  fix();
  // (the neighbours' own heights settle a moment after the redraw: keep watching a while)
  const again = () => { if (++n < 40 && !fix() && calm < 20) requestAnimationFrame(again); };
  const vt = viewTx && viewTx.vt;
  if (vt) vt.finished.then(() => requestAnimationFrame(again), () => requestAnimationFrame(again));
  else requestAnimationFrame(again);
}
function dropUndo(){
  clearInterval(undoTimer);
  if (!undoSnapshot && undoBar.hidden) return;
  undoSnapshot = null;
  undoBar.hidden = true;
}
// The bar goes after 12 s on screen (not counting time under the pointer or focus, or
// in another view, e.g. after Replace from the shared-agenda banner).
function undoArm(){
  clearInterval(undoTimer);
  let shown = 0;
  undoTimer = setInterval(() => {
    if (!undoBar.getClientRects().length || undoBar.matches(':hover, :focus-within')) return;
    if (++shown >= 12) dropUndo();
  }, 1000);
}
// before: the stars to go back to; message: what happened, e.g. Removed “Title”.
function offerUndo(before, message){
  undoSnapshot = { ids: [...before], message };
  // (the Home Screen tip, a toast over the bar's place and above it, gives way: 97-boot.js)
  a2hsYield();
  const msg = document.getElementById('undoMsg'), fresh = undoBar.hidden;
  undoBar.hidden = false;
  // (it rises in by CSS; under a transition's snapshot that would not show, so it rises
  // in once the change has settled)
  const vt = fresh && viewTx && viewTx.vt;
  if (vt) vt.finished.then(() => {
    if (!undoBar.hidden && !motionReduced() && undoBar.animate)
      undoBar.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 140 * motionK(), easing: 'cubic-bezier(.2,.7,.3,1)' });
  }, () => {});
  msg.textContent = '';
  // set after the bar shows, so screen readers announce it
  requestAnimationFrame(() => { if (undoSnapshot && undoSnapshot.message === message) msg.textContent = message; });
  undoArm();
}
const quoteTitle = t => '“' + (t.length > 60 ? t.slice(0, 57).trimEnd() + '…' : t) + '”';
// What a change from `before` removed, in words: Removed “Title” or Removed 3 items.
// (a talk now inside a saved session is not gone)
function goneItems(before){
  return mergeSaved(agendaSaved(before)).filter(it => !state.starred.has(itemIds(it)[0]) && !(it.t && state.starred.has(it.s.id)));
}
// From the starred-set diff, so a talk unstarred inside a saved session (not an item of
// its own) is still named, and a removed session whose starred talks stay says so.
function removedMessage(before){
  const left = [...before].filter(id => !state.starred.has(id));
  const gone = goneItems(before), parts = [];
  if (gone.length) parts.push('Removed ' + (gone.length === 1 ? quoteTitle(itemTitle(gone[0])) : countWord(gone.length, 'item')));
  const unst = left.map(talkById).filter(x => x && state.starred.has(x.s.id));
  if (unst.length) parts.push((parts.length ? 'removed ' : 'Removed ') + (unst.length === 1 ? quoteTitle(unst[0].t.t) : countWord(unst.length, 'talk')));
  const kept = [...state.starred].map(talkById).filter(x => x && left.includes(x.s.id)).length;
  const msg = parts.join('; ') || 'Removed ' + countWord(left.length, 'star');
  if (!kept) return msg;
  // the talks saved in a removed session stay, each now an item of its own (so the count
  // of items may not go down): say so, or the removal looks as if it did nothing
  const sess = gone.filter(it => it.kind === 'session').length;
  return msg + `; ${sess === 1 ? 'its ' : ''}${kept === 1 ? 'saved talk stays in My agenda on its own' : kept + ' saved talks stay in My agenda on their own'}`;
}
// Whether a change from `before` took anything out of My agenda (for Undo).
const starsLeft = before => [...before].some(id => !state.starred.has(id));
// Replaces the whole agenda and offers Undo.
function replaceStars(ids, message){
  const before = [...state.starred];
  state.starred.clear();
  ids.forEach(id => state.starred.add(id));
  persistStars();
  paintStarCount();
  rerender();
  offerUndo(before, message);
}
// Removes ids from the agenda and offers Undo.
function removeStars(ids, message){
  let before = new Set(state.starred), merged = false;
  // removals made while Undo is still offered join it: one tap puts them all back
  if (undoSnapshot && !undoBar.hidden && [...before].every(id => undoSnapshot.ids.includes(id))){ before = new Set(undoSnapshot.ids); merged = true; }
  ids.forEach(id => state.starred.delete(id));
  afterStarChange();
  offerUndo(before, merged ? removedMessage(before) : message || removedMessage(before));
}
document.getElementById('clearAgenda').addEventListener('click', () => {
  closeExportMenu();
  if (!state.starred.size) return;
  const n = agendaItems().length;
  replaceStars([], `Agenda cleared (${countWord(n, 'item')})`);
  document.getElementById('undoBtn').focus({ preventScroll: true });
});
function undoNow(){
  if (!undoSnapshot) return false;
  const restore = undoSnapshot.ids, removed = restore.filter(id => !state.starred.has(id)), snapStill = undoSnapshot.still;
  undoSnapshot = null;
  dropUndo();
  // the row that was next to the removal stays, or the one that comes back lands in its place
  const still = snapStill && removed.length === 1 && removed[0] === snapStill.id ? snapStill : null,
    refTop = still && agRowTop(agRowBtn(still.key));
  state.starred = new Set(restore);
  persistStars();
  paintStarCount();
  agRemember();
  // what comes back opens out, the rest make room
  withTransition('mx', () => {
    try { rerender(); } finally { agHeights = null; }
    if (still && refTop !== null) agKeepStill(() => agRowBtn(still.at ? still.id : still.key), refTop);
    toast('Agenda restored');
    // back to what came back, or the top of My agenda
    const back = removed.flatMap(id => [...document.querySelectorAll(`#builder [data-sstar="${id}"], #builder [data-tstar="${id}"], #agenda [data-talk-detail="${id}"], #agenda [data-session-detail="${id}"][data-talk-detail=""]`)])
      .find(el => el.getClientRects().length);
    if (back) focusQuiet(back); else document.getElementById('builderTitle').focus({ preventScroll: true });
  }, null, { grow: true });
  return true;
}
document.getElementById('undoBtn').addEventListener('click', undoNow);
document.getElementById('undoDismiss').addEventListener('click', () => {
  dropUndo();
  document.getElementById('builderTitle').focus({ preventScroll: true });
});
document.addEventListener('keydown', e => {
  if (e.key !== 'z' && e.key !== 'Z') return;
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !undoSnapshot || undoBar.hidden) return;
  if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  undoNow();
});

// ---------- the Export menu ----------
const exportBtn = document.getElementById('exportBtn'), exportMenu = document.getElementById('exportMenu');
const exportItems = () => [...exportMenu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
// While My agenda's search or streams hide items, the menu says that its exports, link
// and move still carry the whole agenda.
function paintExportNote(shown, whole){
  const note = document.getElementById('exportNote'), on = agendaFiltered() && shown.length < whole.length;
  note.hidden = !on;
  note.textContent = on ? `All ${countWord(whole.length, 'item')}, not just the ${shown.length} shown` : '';
  for (const b of exportMenu.querySelectorAll('[role="menuitem"]')) if (on) b.setAttribute('aria-describedby', 'exportNote'); else b.removeAttribute('aria-describedby');
}
function openExportMenu(focusLast){
  exportMenu.hidden = false;
  exportBtn.setAttribute('aria-expanded', 'true');
  const list = exportItems();
  (focusLast ? list[list.length - 1] : list[0])?.focus();
}
function closeExportMenu(focusButton){
  if (exportMenu.hidden) return;
  exportMenu.hidden = true;
  exportBtn.setAttribute('aria-expanded', 'false');
  if (focusButton) exportBtn.focus();
}
exportBtn.addEventListener('click', () => exportMenu.hidden ? openExportMenu() : closeExportMenu());
exportBtn.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); openExportMenu(e.key === 'ArrowUp'); }
});
exportMenu.addEventListener('keydown', e => {
  const list = exportItems(), i = list.indexOf(document.activeElement);
  const to = { ArrowDown: (i + 1) % list.length, ArrowUp: (i - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
  if (to !== undefined){ e.preventDefault(); list[to].focus(); return; }
  if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeExportMenu(true); return; }
  if (e.key === 'Tab') closeExportMenu();
  if (e.key.length === 1 && /\S/.test(e.key)){
    const k = e.key.toLowerCase(), hit = [...list.slice(i + 1), ...list.slice(0, i + 1)].find(b => b.textContent.trim().toLowerCase().startsWith(k));
    if (hit) hit.focus();
  }
});
// a pick closes the menu; focus goes back to Export unless the action moves it
exportMenu.addEventListener('click', e => {
  if (!e.target.closest('[role="menuitem"]')) return;
  closeExportMenu();
  if (!document.activeElement || document.activeElement === document.body || exportMenu.contains(document.activeElement)) exportBtn.focus();
});
document.addEventListener('pointerdown', e => {
  if (!exportMenu.hidden && !e.target.closest('#exportWrap')) closeExportMenu();
});
document.getElementById('exportWrap').addEventListener('focusout', e => {
  if (!exportMenu.hidden && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) closeExportMenu();
});

// ---------- clash indicator and panel ----------
document.getElementById('builder').addEventListener('click', e => {
  if (e.target.closest('#clashToggle')){
    clashPanelOpen = !clashPanelOpen;
    renderClashes((() => { const items = agendaItems(); markClashes(items); return items; })());
    document.getElementById('clashToggle').focus();
    return;
  }
  if (e.target.closest('#hideClashes')){
    state.hideClashes = !state.hideClashes;
    try { localStorage.setItem('aip2026-hide-clashes', state.hideClashes ? '1' : '0'); } catch (err) {}
    rerender();
    document.getElementById('hideClashes')?.focus();
    return;
  }
  if (e.target.closest('#softClashes')){
    state.softClashes = !state.softClashes;
    try { localStorage.setItem('aip2026-soft-clashes', state.softClashes ? '1' : '0'); } catch (err) {}
    rerender();
    document.getElementById('softClashes')?.focus();
    return;
  }
  const keep = e.target.closest('[data-keep]');
  if (keep){
    const drop = keep.dataset.drop.split(',').filter(Boolean);
    const kept = agendaItems().find(it => itemIds(it)[0] === keep.dataset.keep);
    const before = new Set(state.starred);
    drop.forEach(id => state.starred.delete(id));
    const n = goneItems(before).length;
    withTransition('mx', () => {
      afterStarChange();
      offerUndo(before, `Kept ${quoteTitle(kept ? itemTitle(kept) : '')}, removed ${countWord(n, 'item')}`);
      focusQuiet(document.querySelector('#clashBox [data-keep]') || document.getElementById('clashToggle') || document.getElementById('builderTitle'));
    }, null, { collapse: true });
  }
});
document.getElementById('copyAgenda').addEventListener('click', () => copyToClipboard(agendaText()));
document.getElementById('icsAgenda').addEventListener('click', () => downloadIcs());
document.getElementById('shareAgenda').addEventListener('click', async () => {
  exportSay('');
  const size = agendaSize(), how = await shareUrl(linkTo('agenda=' + agendaIds().join(',')), 'My AIP Congress 2026 agenda');
  exportSay(how === 'shared' ? `Shared a link to your agenda (${size}).` : how === 'copied' ? `Copied a link to your agenda (${size}). Anyone who opens it can add it to theirs.`
    : how === 'box' ? 'Copying is blocked here: copy the link from the box at the foot of the screen.' : '');
});

document.getElementById('builder').addEventListener('click', e => {
  const rm = e.target.closest('#builderList [data-sstar], #builderList [data-tstar]');
  if (rm){
    const id = rm.dataset.sstar || rm.dataset.tstar;
    const removedIndex = [...document.querySelectorAll('#builder .rm')].indexOf(rm);
    // the row that stays put: the one before, if it shows on screen (the removed row folds
    // away under the next, which closes up to its place); else the next one lands where the
    // removed one stood (not when saved talks of a removed session take its place)
    const rmRow = rm.closest('.ag-row'), rms = [...document.querySelectorAll('#builderList .ag-row .rm')];
    const onScreen = b => { const r = b.closest('.ag-row').getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
    const prev = rms.filter(b => b.compareDocumentPosition(rm) & Node.DOCUMENT_POSITION_FOLLOWING && !rmRow.contains(b)).pop(),
      next = rms.find(b => b.compareDocumentPosition(rm) & Node.DOCUMENT_POSITION_PRECEDING && !rmRow.contains(b)),
      key = b => b.dataset.sstar || b.dataset.tstar,
      still = rm.dataset.inSession || !rmRow ? null
        : prev && onScreen(prev) ? { id, key: key(prev), top: agRowTop(prev), at: false }
        : next && !rmRow.classList.contains('has-inner') ? { id, key: key(next), top: agRowTop(rm), at: true } : null;
    agRemember();
    // the row folds away and the rest close up
    withTransition('mx', () => {
      try { removeStars([id]); } finally { agHeights = null; }
      if (still && undoSnapshot) undoSnapshot.still = still;
      if (still) agKeepStill(() => agRowBtn(still.key), still.top);
      // a talk unstarred inside its saved session: stay on that session
      const host = rm.dataset.inSession && document.querySelector(`#builder [data-sstar="${rm.dataset.inSession}"]`);
      if (host){ focusQuiet(host); return; }
      const remaining = document.querySelectorAll('#builder .rm');
      const next = remaining[Math.min(removedIndex, remaining.length - 1)];
      focusQuiet(next || document.querySelector('#builderBody [data-goprogram]') || document.getElementById('builderTitle'));
    }, null, { collapse: true });
    return;
  }
  const build = e.target.closest('[data-build]');
  if (build){ openBuild(build); return; }
  const go = e.target.closest('[data-goprogram]');
  if (go) openInProgram(go);
});

// ---------- build my agenda: a guided walk through the time slots ----------
// Sessions whose times overlap share a slot, as in the program calendar, but a
// long session or a lunch break does not chain two slots into one: each session
// joins the slot it overlaps most. Ticks are saved the moment they change, so
// moving around never drops a choice.
const buildDialog = document.getElementById('buildDialog');
const ADMIN_CATS = new Set(['social', 'business']);
const isAdminSession = s => ADMIN_CATS.has(s.cat);
const bdEl = id => document.getElementById(id);
const bd = { slots: [], i: 0, done: false, admin: false, expand: false, folds: new Map(), cats: new Set(), before: null, changed: false, nav: false, trigger: null, lastKey: null, want: null, press: null };
try { bd.admin = sessionStorage.getItem('aip2026-build-admin') === '1'; } catch (e) {}
try { bd.expand = sessionStorage.getItem('aip2026-build-expand') === '1'; } catch (e) {}
try { (sessionStorage.getItem('aip2026-build-cats') || '').split(',').filter(k => k in DATA.cats).forEach(k => bd.cats.add(k)); } catch (e) {}
// Phones and short (landscape) screens: one compact row per session, talks folded away.
const BD_COMPACT = matchMedia('(max-width:720px), (max-height:520px)');
const BD_AB = { plenary:'Plenary', aip:'AIP', anzcop:'ANZCOP', commad:'COMMAD', focus:'Focus', poster:'Posters', edu:'Education', events:'Events', special:'Forums', business:'Meetings', social:'Breaks' };
try { bd.lastKey = sessionStorage.getItem('aip2026-build-pos'); } catch (e) {}

function hhmmOf(m){ return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
function dayShort(d){ return d.label.replace(/ \w+$/, ''); }

function congressSlots(){
  if (congressSlots.list) return congressSlots.list;
  const out = [];
  DATA.days.forEach((d, di) => {
    const ss = [...d.slots].sort((a,b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.title.localeCompare(b.title));
    // Slot starts: a session opens a new slot once the current slot's shortest session is over.
    const starts = [];
    let coreEnd = -1;
    for (const s of ss){
      const a = toMin(s.start), b = toMin(s.end);
      if (!starts.length || (a >= coreEnd && a > starts[starts.length - 1])){ starts.push(a); coreEnd = b; }
      else coreEnd = Math.min(coreEnd, b);
    }
    const groups = starts.map(() => []);
    for (const s of ss){
      const a = toMin(s.start), b = toMin(s.end);
      let best = -1, most = 0;
      starts.forEach((st, k) => {
        const overlap = Math.min(b, k + 1 < starts.length ? starts[k + 1] : Infinity) - Math.max(a, st);
        if (overlap > most){ best = k; most = overlap; }
      });
      // A session without length goes to the last slot that has started by then.
      if (best < 0){ best = 0; starts.forEach((st, k) => { if (st <= a) best = k; }); }
      groups[best].push(s);
    }
    groups.filter(g => g.length).forEach(g => {
      const start = Math.min(...g.map(s => toMin(s.start)));
      out.push({ di, d, sessions: g, key: d.date + ' ' + hhmmOf(start), admin: g.every(isAdminSession) });
    });
  });
  return congressSlots.list = out;
}
// A slot's sessions as shown: breaks and meetings only when asked for, and only the
// streams picked in the chip row (none picked: all).
function bdSessions(slot){
  return slot.sessions.filter(s => (bd.admin || !isAdminSession(s)) && (!bd.cats.size || bd.cats.has(s.cat)));
}
function bdSpan(slot){
  const ss = bdSessions(slot);
  return [hhmmOf(Math.min(...ss.map(s => toMin(s.start)))), hhmmOf(Math.max(...ss.map(s => toMin(s.end))))];
}
function bdVisibleSlots(){
  const list = congressSlots().filter(sl => bdSessions(sl).length);
  return list.length ? list : congressSlots().filter(sl => bd.admin || !sl.admin);
}
function bdIndexFor(key){
  if (!key) return 0;
  const i = bd.slots.findIndex(sl => sl.key >= key);
  return i < 0 ? bd.slots.length - 1 : i;
}
function bdStartIndex(){
  // During the congress, at the first slot that is not over yet, unless another day is
  // picked: then (and before or after the congress) at the start of the day picked.
  const n = aedtNow(), days = DATA.days;
  const live = n.date >= days[0].date && n.date <= days[days.length - 1].date;
  const day = state.day === 'all' ? null : days[state.day];
  if (day && !(live && day.date === n.date)){
    const i = bd.slots.findIndex(sl => sl.d.date >= day.date);
    return i < 0 ? bd.slots.length - 1 : i;
  }
  if (!live) return 0;
  const i = bd.slots.findIndex(sl => sl.d.date > n.date || (sl.d.date === n.date && toMin(bdSpan(sl)[1]) > n.min));
  return i < 0 ? 0 : i;
}
function bdSlotItems(slot){
  const items = [];
  for (const s of bdSessions(slot)){
    if (state.starred.has(s.id)) items.push({ kind:'session', d:slot.d, s, t:null, start:s.start, end:s.end });
    for (const t of s.talks) if (state.starred.has(t.id)) items.push({ kind:'talk', d:slot.d, s, t, start:t.s, end:t.e });
  }
  return items;
}

function bdTalk(s, t){
  const who = t.sp.map(p => p.n).join(', ');
  return `<li data-tid="${esc(t.id)}"><label class="bd-check bd-talk"><input type="checkbox" data-bd-id="${esc(t.id)}"${state.starred.has(t.id) ? ' checked' : ''}>
    <span class="bd-ttime">${esc(t.s)}</span><span class="bd-tmain"><span class="bd-ttitle">${esc(t.t)}</span>${who ? `<span class="bd-sp">${esc(who)}</span>` : ''}</span></label>
    <button type="button" class="bd-abs" data-session-detail="${esc(s.id)}" data-talk-detail="${esc(t.id)}" aria-label="Abstract of ${esc(t.t)}">Abstract</button></li>`;
}
// Whether a session's talks show: as folded or unfolded by hand on this visit (bd.folds,
// kept as you move from slot to slot until the dialog closes or Expand all talks changes),
// else all of them with Expand all talks, else where any is saved or there is room.
function bdTalksOpen(s, parallel){
  if (bd.folds.has(s.id)) return bd.folds.get(s.id);
  if (bd.expand) return true;
  return s.talks.some(t => state.starred.has(t.id)) || (!BD_COMPACT.matches && (s.talks.length <= 3 || parallel <= 2));
}
// A session's talks folding out or away: the list's height (and margins) run from where
// they are now, so a reversal half way turns back smoothly; at once with reduced motion.
function bdFold(list, open){
  const card = list.closest('.bd-card'), tog = card.querySelector('.bd-tog');
  tog.setAttribute('aria-expanded', open);
  card.classList.toggle('open', open);
  const run = list.__bd, cs = getComputedStyle(list);
  const from = list.hidden ? { height: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 }
    : { height: list.getBoundingClientRect().height + 'px', marginTop: cs.marginTop, marginBottom: cs.marginBottom, opacity: run ? +cs.opacity : 1 };
  if (run){ run.cancel(); list.__bd = null; }
  list.classList.remove('bd-run');
  list.hidden = false;
  const cs2 = getComputedStyle(list);
  const to = open ? { height: list.getBoundingClientRect().height + 'px', marginTop: cs2.marginTop, marginBottom: cs2.marginBottom, opacity: 1 }
    : { height: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 };
  if (motionReduced() || !list.animate || !list.getClientRects().length || from.height === to.height){ list.hidden = !open; return; }
  list.classList.add('bd-run');
  const a = list.__bd = list.animate([from, to], { duration: MO_L * motionK(), easing: EASE, fill: 'forwards' });
  a.finished.then(() => {
    if (list.__bd !== a) return;
    list.__bd = null;
    list.hidden = !open;
    list.classList.remove('bd-run');
    a.cancel();
  }, () => {});
}
function bdCard(s, parallel){
  const [c, bg] = CAT_COLORS[s.cat];
  const poster = s.cat === 'poster';
  const talks = poster ? [] : s.talks;
  const open = !!talks.length && bdTalksOpen(s, parallel);
  const meta = [s.conv.length ? 'Convened by ' + s.conv.join(', ') : '',
    s.room && s.room !== 'Belinda Hutchinson Building' ? s.room : '',
    poster && s.talks.length ? s.talks.length + (s.talks.length === 1 ? ' poster' : ' posters') : ''].filter(Boolean).join('; ');
  const hint = poster ? 'Save the poster session' : talks.length ? 'Save the whole session, all its talks included' : 'Save this session';
  const n = talks.length, word = n > 1 ? ' talks' : ' talk';
  return `<article class="bd-card${open ? ' open' : ''}" data-bd-card="${esc(s.id)}" data-sid="${esc(s.id)}" style="--c:${c};--cbg:${bg}">
    <div class="bd-card-top"><span class="badge" title="${esc(DATA.groups[s.grp] || DATA.cats[s.cat])}">${esc(s.grp || DATA.cats[s.cat])}</span>
      <span class="bd-when">${esc(s.start)}–${esc(s.end)}</span><span class="bd-cxp" hidden><i class="cx-fr" aria-hidden="true"></i>Clash</span><span class="bd-cxp bd-cxs" hidden><i class="cx-po" aria-hidden="true"></i>Possible clash</span>
      <button type="button" class="linkish bd-info" data-session-detail="${esc(s.id)}" data-talk-detail="" aria-label="Details of ${esc(s.title)}">Details</button></div>
    <label class="bd-check bd-sess"><input type="checkbox" data-bd-id="${esc(s.id)}"${state.starred.has(s.id) ? ' checked' : ''}>
      <span class="bd-sess-main"><span class="bd-title">${esc(s.title)}</span>${meta ? `<span class="bd-meta">${esc(meta)}</span>` : ''}<span class="bd-hint">${hint}</span></span></label>
    ${n ? `<button type="button" class="bd-tog" aria-expanded="${open}" aria-controls="bdt-${esc(s.id)}"><span class="visually-hidden">${esc(s.title)}: </span><span class="bd-show"><span class="bd-sw">Show </span>${n}${word}</span><span class="bd-tcount"></span><span class="caret" aria-hidden="true"></span></button>
      <ul class="bd-tlist" id="bdt-${esc(s.id)}"${open ? '' : ' hidden'}>${talks.map(t => bdTalk(s, t)).join('')}</ul>` : ''}
  </article>`;
}
// The stream chips: All, then each stream with sessions in the slots shown. They are kept
// from one paint to the next (only their state changes, so its colour eases across, and the
// focus stays); a chip new to the row (breaks and meetings included) fades in.
function bdPaintChips(){
  const present = new Set(congressSlots().flatMap(sl => sl.sessions.filter(s => bd.admin || !isAdminSession(s)).map(s => s.cat)));
  for (const k of [...bd.cats]) if (!present.has(k)) bd.cats.delete(k);
  const box = bdEl('bdChips'), keys = ['', ...Object.keys(DATA.cats).filter(k => present.has(k))];
  const have = new Map([...box.children].map(b => [b.dataset.bdCat, b]));
  const fresh = [];
  keys.forEach((k, i) => {
    let b = have.get(k);
    if (!b){
      b = bdFrag(k ? `<button type="button" class="bd-chip" data-bd-cat="${k}" title="${esc(DATA.cats[k])}" style="--c:${CAT_COLORS[k][0]};--cf:var(--${k}-fill)"><i aria-hidden="true"></i>${esc(BD_AB[k] || DATA.cats[k])}</button>`
        : '<button type="button" class="bd-chip bd-all" data-bd-cat="">All streams</button>');
      fresh.push(b);
    }
    have.delete(k);
    if (box.children[i] !== b) box.insertBefore(b, box.children[i] || null);
    b.setAttribute('aria-pressed', k ? bd.cats.has(k) : !bd.cats.size);
  });
  for (const b of have.values()) b.remove();
  if (buildDialog.open && !motionReduced() && box.animate && fresh.length < keys.length)
    for (const b of fresh) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MO_S * motionK(), delay: MO_S / 3 * motionK(), easing: EASE, fill: 'backwards' });
}
function bdFrag(html){
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function bdRenderSlot(){
  const body = bdEl('bdBody');
  if (bd.done){
    const items = agendaItems();
    markClashes(items);
    const added = [...state.starred].filter(id => !bd.before.has(id)).length;
    const removed = [...bd.before].filter(id => !state.starred.has(id)).length;
    const clashes = items.filter(x => x.clashes.length).length, softs = items.filter(x => x.soft.length && !x.clashes.length).length;
    const run = added || removed ? ` This time you added ${added} and removed ${removed}.` : '';
    body.innerHTML = `<div class="bd-done">
      <div class="ag-empty-icon" aria-hidden="true">&#9733;</div>
      <h3 id="bdDoneTitle" tabindex="-1">${items.length} item${items.length !== 1 ? 's' : ''} saved</h3>
      <p>${items.length ? `My agenda has ${agendaCountText(items, false, ' and ')}, about ${plannedHours(items).toFixed(1)} h.` : 'My agenda is empty.'}${run}
      ${clashes ? `<br><span class="ag-warn"><i class="cx-fr" aria-hidden="true"></i>${countWord(clashes, 'item')} ${clashes === 1 ? 'overlaps' : 'overlap'}</span>; My agenda shows where.` : ''}
      ${softs ? `<br><span class="ag-warn soft"><i class="cx-po" aria-hidden="true"></i>${countWord(softs, 'item')} in overlapping sessions</span> (possible clash${softs === 1 ? '' : 'es'}).` : ''}</p>
      <div class="ag-empty-actions"><button type="button" class="toggle primary" data-bd-view>View my agenda</button><button type="button" class="toggle" data-bd-restart>Start again</button></div>
    </div>`;
    body.scrollTop = 0;
    return;
  }
  const slot = bd.slots[bd.i];
  const sessions = bdSessions(slot);
  body.innerHTML = bdHead(slot, sessions) + `<div class="bd-cards">${sessions.map(s => bdCard(s, sessions.length)).join('')}</div>`;
  body.scrollTop = 0;
}
// The slot's heading: its day and time, how many sessions show, what is saved, its clashes
// (bdPaintChecks fills in the last two).
function bdHead(slot, sessions){
  const [a, b] = bdSpan(slot);
  return `<div class="bd-slot-head"><h3>${esc(slot.d.label)}<span class="visually-hidden">, </span><span class="bd-slot-t">${a}–${b}</span></h3>
    <p class="bd-slot-sub">${sessions.length === 1 ? 'One session' : sessions.length + ' parallel sessions'}${bd.cats.size ? ` in the streams picked (of ${slot.sessions.filter(s => bd.admin || !isAdminSession(s)).length})` : ''}, <span id="bdSlotSaved"></span></p>
    <button type="button" class="bd-cxkey" id="bdCxKey" hidden></button><p class="bd-cxnote" id="bdSlotCx" hidden></p><p class="bd-cxnote soft" id="bdSlotCxs" hidden></p></div>`;
}

// Ticks follow the saved stars, so a change made anywhere (the details dialog too) shows here.
// The agenda's clashes, by slot (each item under the slot its session is shown in): marks
// on the slider, its value text, the slot's note and its cards.
function bdClashes(){
  const key = [...state.starred].join() + '|' + bd.admin + '|' + [...bd.cats].join() + '|' + bd.slots.map(sl => sl.key).join() + '|' + state.softClashes;
  if (bdClashes.key === key) return bdClashes.v;
  const items = agendaItems(), at = new Map(), by = new Map(), soft = new Map();
  markClashes(items);
  bd.slots.forEach((sl, i) => { for (const s of bdSessions(sl)) at.set(s, i); });
  for (const it of items) if (it.clashes.length && at.has(it.s)){
    const i = at.get(it.s);
    if (!by.has(i)) by.set(i, []);
    by.get(i).push(it);
  }
  // possible clashes (sessions overlap) by slot too, kept apart (bdClashes.soft)
  for (const it of items) if (it.soft.length && at.has(it.s)){
    const i = at.get(it.s);
    if (!soft.has(i)) soft.set(i, []);
    soft.get(i).push(it);
  }
  bdClashes.key = key;
  bdClashes.soft = soft;
  return bdClashes.v = by;
}
function bdPaintChecks(){
  paintStarCount();
  const cx = bdClashes(), sx = bdClashes.soft, range = bdEl('bdRange');
  bdEl('bdTicks').querySelectorAll(':scope > :not(.bd-mg)').forEach((tick, i) => { tick.classList.toggle('has', bdSlotItems(bd.slots[i]).length > 0); tick.classList.toggle('cx', cx.has(i)); tick.classList.toggle('sx', !cx.has(i) && sx.has(i)); });
  bdPaintMap(cx, sx);
  const vt = (range.getAttribute('aria-valuetext') || '').replace(/, this slot has a (possible )?clash$/, '');
  range.setAttribute('aria-valuetext', vt + (!bd.done && cx.has(bd.i) ? ', this slot has a clash' : !bd.done && sx.has(bd.i) ? ', this slot has a possible clash' : ''));
  if (bd.done) return;
  const body = bdEl('bdBody');
  body.querySelectorAll('[data-bd-id]').forEach(cb => {
    // A talk in a saved session is part of it: shown ticked and locked until the session is unticked.
    const hit = talkById(cb.dataset.bdId);
    const included = !!hit && state.starred.has(hit.s.id);
    cb.disabled = included;
    cb.checked = included || state.starred.has(cb.dataset.bdId);
    cb.title = included ? 'Included in the saved session' : '';
    cb.closest('.bd-check').classList.toggle('on', cb.checked);
    cb.closest('.bd-check').classList.toggle('inc', included);
  });
  const mine = cx.get(bd.i) || [], mineS = sx.get(bd.i) || [];
  body.querySelectorAll('[data-bd-card]').forEach(card => {
    const s = slotById(card.dataset.bdCard);
    card.classList.toggle('on', state.starred.has(s.id));
    const isCx = !(card.querySelector('.bd-cxp').hidden = !mine.some(it => it.s === s));
    card.classList.toggle('cx', isCx);
    // a possible clash: the lighter plate, unless the card has a clash
    card.classList.toggle('sx', !(card.querySelector('.bd-cxs').hidden = isCx || !mineS.some(it => it.s === s)));
    const n = s.cat === 'poster' ? 0 : s.talks.filter(t => state.starred.has(t.id)).length;
    const count = card.querySelector('.bd-tcount');
    if (count) count.innerHTML = state.starred.has(s.id) ? '<span class="bd-tc-l">, all included</span><span class="bd-tc-s"> (&#9733; all)</span>'
      : n ? `<span class="bd-tc-l">, ${n} saved</span><span class="bd-tc-s"> (&#9733;${n})</span>` : '';
  });
  const items = mergeSaved(bdSlotItems(bd.slots[bd.i]));
  bdEl('bdSlotSaved').innerHTML = items.length ? `<b>${items.length}</b> saved in this slot` : 'nothing saved here yet';
  // what overlaps what (the other item may be in another slot, or hidden by the streams picked)
  const pairs = [];
  for (const a of mine) for (const o of a.clashes) if (!pairs.some(([x, y]) => x === o && y === a)) pairs.push([a, o]);
  const nm = it => `“${esc(itemTitle(it))}” ${it.start}–${it.end}`;
  const note = bdEl('bdSlotCx');
  note.hidden = !pairs.length;
  note.title = pairs.length > 2 ? pairs.map(([a, o]) => `${itemTitle(a)} overlaps ${itemTitle(o)}`).join('\n') : '';
  note.innerHTML = pairs.length ? '<i class="cx-fr" aria-hidden="true"></i>Clash: ' + pairs.slice(0, 2).map(([a, o]) => `${nm(a)} overlaps ${nm(o)}`).join('; ') + (pairs.length > 2 ? `; and ${pairs.length - 2} more` : '') : '';
  // and the possible clashes: saved items in this slot's sessions whose sessions overlap
  const sp = [];
  for (const a of mineS) for (const o of a.soft) if (!sp.some(([x, y]) => x === o && y === a)) sp.push([a, o]);
  const snote = bdEl('bdSlotCxs');
  snote.hidden = !sp.length;
  snote.title = sp.length > 2 ? sp.map(([a, o]) => `${itemTitle(a)} and ${itemTitle(o)}`).join('\n') : '';
  snote.innerHTML = sp.length ? '<i class="cx-po" aria-hidden="true"></i>Possible clash, sessions overlap: ' + sp.slice(0, 2).map(([a, o]) => `${nm(a)} and ${nm(o)}`).join('; ') + (sp.length > 2 ? `; and ${sp.length - 2} more` : '') : '';
  // the key to the slider's marks, which steps to the next slot with a clash (or a possible one)
  const key = bdEl('bdCxKey'), all = [...cx.keys()].sort((a, b) => a - b);
  const sAll = [...sx.keys()].filter(i => !cx.has(i)), steps = [...all, ...sAll].sort((a, b) => a - b);
  const next = steps.find(i => i > bd.i) ?? steps.find(i => i !== bd.i);
  key.hidden = !steps.length;
  key.classList.toggle('soft', !all.length && sAll.length > 0);
  if (steps.length){
    const sl = next === undefined ? null : bd.slots[next];
    key.disabled = !sl;
    key.dataset.next = sl ? next : '';
    key.title = sAll.length ? 'Marks under the slider show the slots where saved items overlap (solid) or their sessions overlap (open)' : 'Marks under the slider show the slots where saved items overlap';
    const words = [all.length ? `<i class="cx-fr" aria-hidden="true"></i>${all.length === 1 ? 'Clash in 1 slot' : `Clashes in ${all.length} slots`}` : '',
      sAll.length ? `<i class="cx-po" aria-hidden="true"></i>${all.length ? `${sAll.length} possible` : sAll.length === 1 ? 'Possible clash in 1 slot' : `Possible clashes in ${sAll.length} slots`}` : ''].filter(Boolean).join('<span class="bd-cxsep">,</span>');
    key.innerHTML = words + '<span class="visually-hidden">, marked on the slider</span>'
      + (sl ? `<span class="bd-cxn">next<span class="visually-hidden">: ${esc(sl.d.label)}, ${bdSpan(sl)[0]}</span>${BD_CHEV}</span>` : '');
  }
}
bdEl('bdBody').addEventListener('click', e => {
  const k = e.target.closest('#bdCxKey');
  if (!k || k.dataset.next === '') return;
  bdGo(+k.dataset.next, 'nav');
  bdEl('bdCxKey').focus();
});

// The slider: one step per slot, a day label at each day's first slot, and the
// start times underneath, thinned out wherever they would collide.
function bdFrac(i){ return bd.slots.length > 1 ? i / (bd.slots.length - 1) : 0; }
function bdPlace(box, idx, keepAll){
  const W = box.clientWidth, pad = parseFloat(getComputedStyle(box).marginLeft) || 0, gap = keepAll ? 3 : 12;
  const els = [...box.children];
  // (all shown and measured first: one layout, not one per label)
  for (const el of els) el.hidden = false;
  const ws = els.map(el => el.offsetWidth);
  let right = -Infinity;
  els.forEach((el, k) => {
    const w = ws[k];
    let left = Math.min(Math.max(bdFrac(idx[k]) * W - w / 2, -pad), W + pad - w);
    if (left < right + gap){
      if (!keepAll){ el.hidden = true; return; }
      left = right + gap;
    }
    el.style.left = left + 'px';
    right = left + w;
  });
  if (!keepAll) return;
  // Day labels must all stay: push back any that ran past the right edge.
  let limit = W + pad;
  for (let k = els.length - 1; k >= 0; k--){
    const w = ws[k], left = Math.min(parseFloat(els[k].style.left), limit - w);
    els[k].style.left = left + 'px';
    limit = left - gap;
  }
}
function bdLayoutScale(){
  // (first: the thumb's width, and so the labels' inset, follows the number of slots)
  bdEl('bdScale').style.setProperty('--bd-n', Math.max(1, bd.slots.length));
  const firsts = bd.slots.map((sl, i) => i).filter(i => i === 0 || bd.slots[i].di !== bd.slots[i - 1].di);
  bdEl('bdTicks').innerHTML = bd.slots.map((sl, i) =>
    `<span class="bd-tick${firsts.includes(i) ? ' day' : ''}" data-k="${sl.key}" style="left:${(bdFrac(i) * 100).toFixed(3)}%"></span>`).join('');
  bdEl('bdDays').innerHTML = firsts.map(i =>
    `<button type="button" class="bd-day" data-bd-go="${i}" data-k="${bd.slots[i].key}" aria-label="Jump to ${esc(bd.slots[i].d.label)}">${esc(dayShort(bd.slots[i].d))}</button>`).join('');
  bdEl('bdTimes').innerHTML = bd.slots.map(sl => `<span class="bd-time" data-k="${sl.key}">${bdSpan(sl)[0]}</span>`).join('');
  bdPlace(bdEl('bdDays'), firsts, true);
  bdPlace(bdEl('bdTimes'), bd.slots.map((sl, i) => i), false);
  bdEl('bdRange').max = Math.max(0, bd.slots.length - 1);
  bdLayoutMap(firsts);
}
// The slider's track is the week in small: each slot a cell of equal width centred on its
// step (as the scale is: a drag still steps slot by slot), its sessions drawn in it as thin
// bars in one row per stream, in the stream's colour and placed by time within the slot,
// so one stream reads along the week as in the Horizontal view's minimap. Where the rows
// would be too thin to tell apart (a phone, a short window), each cell stacks its sessions
// instead, one thin tick each in stream order, centred: a compact row of ticks. Saved ones show in full and the rest
// faded, a clash or a possible clash marks the cell, and a rule parts the days. Drawn as
// a few spans per slot, under the range input, which takes every press: a click on a bar
// is a click on the track at that slot. bdPaintChecks only toggles classes on them.
const BD_MM_CATS = HZ_GROUPS.flatMap(g => g.cats);
function bdLayoutMap(firsts){
  const mm = bdEl('bdMm'), n = bd.slots.length, step = n > 1 ? 100 / (n - 1) : 100;
  const cats = BD_MM_CATS.filter(c => bd.slots.some(sl => bdSessions(sl).some(s => s.cat === c)));
  const R = Math.max(1, cats.length), one = mm.clientHeight / R < 3;
  mm.classList.toggle('bd-mm1', one);
  mm.style.setProperty('--rows', R);
  bdEl('bdScale').style.setProperty('--bd-n1', Math.max(1, n - 1));
  const lists = bd.slots.map(sl => bdSessions(sl).sort((a, b) => BD_MM_CATS.indexOf(a.cat) - BD_MM_CATS.indexOf(b.cat) || a.start.localeCompare(b.start)));
  let html = '';
  lists.forEach((ss, i) => {
    const t0 = Math.min(...ss.map(s => toMin(s.start))), t1 = Math.max(...ss.map(s => toMin(s.end))), span = Math.max(1, t1 - t0);
    const l = ((i - .5) * step).toFixed(3), r = (100 - (i + .5) * step).toFixed(3);
    html += `<span class="bd-mc${firsts.includes(i) && i ? ' day' : ''}" data-k="${bd.slots[i].key}" style="left:max(${l}%,var(--thumb) / -2);right:max(${r}%,var(--thumb) / -2)">`
      + ss.map((s, k) => {
        const a = (toMin(s.start) - t0) / span, w = Math.max(0, toMin(s.end) - toMin(s.start)) / span;
        const y = one ? `--k:${k};--n:${ss.length}` : `top:${(cats.indexOf(s.cat) / R * 100).toFixed(2)}%`;
        return `<i data-s="${esc(s.id)}" style="--c:${CAT_COLORS[s.cat][0]};--fa:var(--fa-${s.cat},.15);left:${(a * 100).toFixed(2)}%;width:${(w * 100).toFixed(2)}%;${y}"></i>`;
      }).join('') + '</span>';
  });
  mm.innerHTML = html;
  bd.mm = [...mm.children].map((cell, i) => ({ cell, bars: [...cell.children], ss: lists[i] }));
}
// An unsaved bar fades by its own colour: each stream's alpha is set so its bar stands the
// same small perceived difference (BD_MM_FADE, as OKLab distance, which counts a colour's
// vividness as well as its lightness) off the strip's background, so a dark or vivid stream
// fades as far as a pale one looks; worked out again when the background changes (theme).
const BD_MM_FADE = .08;
function bdMmFades(){
  const mm = bdEl('bdMm'), probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;visibility:hidden;background:none';
  mm.append(probe);
  const rgb = v => {
    probe.style.color = ''; probe.style.color = v;
    const t = getComputedStyle(probe).color, n = (t.match(/[\d.]+/g) || []).map(Number);
    return /^color\(/.test(t) ? n.slice(0, 3).map(x => x * 255) : n.slice(0, 3);
  };
  const bg = rgb('var(--card)'), key = bg.join();
  if (bd.fadeKey !== key){
    const ok = c => {
      const [r, g, b] = c.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
      const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
      return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
    };
    const con = (a, b) => { const x = ok(a), y = ok(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
    BD_MM_CATS.forEach(cat => {
      const c = rgb(CAT_COLORS[cat][0]);
      if (c.length < 3 || bg.length < 3) return;
      let lo = 0, hi = 1;
      for (let k = 0; k < 14; k++){ const a = (lo + hi) / 2; if (con(bg.map((b, i) => b + (c[i] - b) * a), bg) < BD_MM_FADE) lo = a; else hi = a; }
      mm.style.setProperty('--fa-' + cat, Math.min(.5, Math.max(.06, hi)).toFixed(3));
    });
    bd.fadeKey = key;
  }
  probe.remove();
}
function bdPaintMap(cx, sx){
  bdMmFades();
  (bd.mm || []).forEach(({ cell, bars, ss }, i) => {
    let any = false;
    ss.forEach((s, k) => {
      const on = state.starred.has(s.id) || s.talks.some(t => state.starred.has(t.id));
      any ||= on;
      bars[k].classList.toggle('on', on);
    });
    cell.classList.toggle('has', any);
    cell.classList.toggle('cx', cx.has(i));
    cell.classList.toggle('sx', !cx.has(i) && sx.has(i));
    cell.classList.toggle('cur', !bd.done && i === bd.i);
  });
}
const BD_CHEV = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// (glide: how the thumb gets there, as bdThumbTo takes it; at once without)
function bdPaintScale(glide){
  const range = bdEl('bdRange'), slot = bd.slots[bd.i], n = bd.slots.length;
  const [a, b] = bdSpan(slot);
  range.value = bd.i;
  range.setAttribute('aria-valuetext', `${slot.d.label}, ${a} to ${b}, slot ${bd.i + 1} of ${n}`);
  const bubble = bdEl('bdBubble');
  bubble.textContent = `${dayShort(slot.d)}, ${a}–${b}`;
  bubble.style.setProperty('--bw', bubble.offsetWidth + 'px');
  bdThumbTo(bdFrac(bd.i), glide);
  bdEl('bdDays').querySelectorAll('[data-bd-go]').forEach(btn => btn.classList.toggle('cur', bd.slots[+btn.dataset.bdGo].di === slot.di));
  // (the line keeps the width of its longest form, so the intro beside it never rewraps as
  // the slot number gains a digit: the other forms sit hidden in the same cell)
  const pgL = '<span class="bd-pg-l">. Ticks are saved as you go</span>';
  bdEl('bdProgress').innerHTML = `<span>${bd.done ? 'All slots done' : `Slot ${bd.i + 1} of ${n}`}${pgL}</span>`
    + `<span class="bd-pg-g" aria-hidden="true">Slot ${'8'.repeat(String(n).length)} of ${n}${pgL}</span><span class="bd-pg-g" aria-hidden="true">All slots done${pgL}</span>`;
  bdEl('bdBack').disabled = !bd.done && bd.i === 0;
  bdEl('bdSkipDay').hidden = bdEl('bdNext').hidden = bd.done;
  bdEl('bdNext').innerHTML = bd.i === n - 1 ? 'Finish' : 'Next slot' + BD_CHEV;
  bdEl('bdKbd').hidden = bd.done;
  bdEl('bdSkipDay').textContent = bd.slots.slice(bd.i + 1).some(sl => sl.di !== slot.di) ? 'Skip day' : 'Skip to end';
}
// The thumb, its bubble and the filled track going to the slot (--bd-f on the scale): with
// kind ('step', 'jump' or 'quick', as the slot itself moves) they glide there, on the slot's
// duration (a step and a jump on its ease too), from wherever they show now; at once without,
// as while the thumb is dragged. A quick one (a key held, fast clicks) leaves at speed and
// slows down: each starts from where the last had got to, and one that eased in would stall
// at every repeat and fall further behind. (at: where to glide from instead, as the scale's
// change of slots works it out; it can lie off the scale's ends)
let bdGlide = null;
function bdThumbTo(f, kind, at){
  const sc = bdEl('bdScale'), g = bdGlide;
  const from = at ?? (kind && g ? parseFloat(getComputedStyle(sc).getPropertyValue('--bd-f')) : +sc.style.getPropertyValue('--bd-f'));
  if (g){ bdGlide = null; g.cancel(); }
  sc.style.setProperty('--bd-f', f);
  if (!kind || !sc.animate || !Number.isFinite(from) || (at == null && from < 0) || Math.abs(from - f) < 1e-4 || motionReduced() || !buildDialog.open) return;
  const k = motionK(), quick = kind === 'quick';
  const a = bdGlide = sc.animate([{ '--bd-f': from }, { '--bd-f': f }],
    { duration: quick ? MO_S * k : MO_L * k * (kind === 'jump' ? 1.25 : 1), easing: quick ? 'cubic-bezier(0,0,.2,1)' : EASE_EM });
  // (started now, not with the slot's motion: that waits a frame or two for the compositor, and
  // a key's repeats come faster, so the thumb would never get going; but with the scale's own
  // change, on the frame its cells start on, which may come a while later)
  if (document.timeline && at == null) a.startTime = document.timeline.currentTime;
  a.finished.then(() => { if (bdGlide === a) bdGlide = null; }, () => {});
}
// The slots shown changing (a stream chip, Include breaks): the scale is laid out afresh, then
// carried over from how it showed. The slots keep their order in the week, so a slot that stays
// glides to its new place: its cell on the strip moves and resizes (left and width: its bars
// are placed in shares of it and come along), its tick and its time with it. A slot taken out
// folds to nothing at the gap its neighbours close, fading; a new one unfolds from the gap it
// opens. Within a cell that stays, a stream's bars glide to their new row and time (the rows
// change with the streams shown), a bar taken out folds flat into its row's middle as it fades
// and a new one grows out of its own. A day label goes with its day's first slot; a time whose
// text changes (the slot's first session shown starts later) or that is thinned out leaves as
// a copy going with its slot while the new one fades in. The frame and its bubble glide to the
// slot (bdThumbTo, from where the frame showed, worked out on the new scale) and the frame
// sizes with the cell. The long duration on the emphasised ease for what moves, the short one
// for fades, as for the cards (bdRestream), all set off on the next frame with the thumb's
// glide, so the frame stays on its cell. A change while one runs starts from wherever
// everything shows (a cell on its way out comes back from there). Left and width on some 30
// cells (the strip laid out on its own: contain), a transform on each of their few hundred
// bars (a bar moves only within its cell, as a share of it, unless its slot's span changes):
// some 500 elements restyled a frame, about 3 ms of style and half a millisecond of layout on
// a slow shared machine (tests/chipmotion.js --cost), against 0.6 ms without. Nothing moves
// with reduced motion; with forced colours (no strip) the ticks and labels still go with
// their slots.
let bdScFx = null;   // the scale's change in motion: { anims, ghosts }
function bdScFxEnd(){
  const f = bdScFx;
  if (!f) return;
  bdScFx = null;
  for (const a of f.anims) a.cancel();
  for (const g of f.ghosts) g.remove();
}
// (x and widths against the scale's box, unscaled: the dialog may be scaled as it opens)
function bdScBox(){
  const sc = bdEl('bdScale'), o = sc.getBoundingClientRect(), s = o.width / sc.offsetWidth || 1;
  return el => { const r = el.getBoundingClientRect(); return { x: (r.left - o.left) / s, y: (r.top - o.top) / s, w: r.width / s, h: r.height / s }; };
}
// First: where everything shows now (cells, bars, ticks, labels, the frame), copies on their way out included
function bdScaleFrom(){
  const sc = bdEl('bdScale');
  if (motionReduced() || !buildDialog.open || !sc.animate || !sc.offsetWidth){ bdScFxEnd(); return null; }
  const box = bdScBox(), op = el => +getComputedStyle(el).opacity;
  const was = { cells: new Map(), ticks: new Map(), times: new Map(), days: new Map(), order: [] };
  for (const c of bdEl('bdMm').children){
    const r = box(c), bars = new Map(), w = r.w > 1 ? r.w : 0;
    for (const b of c.children){
      const q = box(b);
      bars.set(b.dataset.s, { el: b, x: w ? (q.x - r.x) / w : parseFloat(b.style.left) / 100, w: w ? q.w / w : parseFloat(b.style.width) / 100, y: q.y - r.y, h: q.h, op: op(b) });
    }
    was.cells.set(c.dataset.k, { el: c, x: r.x, w: r.w, op: op(c), day: c.classList.contains('day'), bars });
  }
  for (const t of bdEl('bdTicks').children){
    const r = box(t);
    was.ticks.set(t.dataset.k, { el: t, c: r.x + r.w / 2, op: op(t) });
    if (!t.classList.contains('bd-mg')) was.order.push(t.dataset.k);
  }
  // (a time on its way out and the new one for the same slot: the new one counts)
  for (const t of bdEl('bdTimes').children) if (!t.hidden && t.offsetWidth && (!t.classList.contains('bd-mg') || !was.times.has(t.dataset.k)))
    was.times.set(t.dataset.k, { el: t, x: box(t).x, t: t.textContent, op: op(t) });
  for (const d of bdEl('bdDays').children) was.days.set(d.dataset.k.slice(0, 10), { el: d, k: d.dataset.k, x: box(d).x, op: op(d) });
  const th = box(sc.querySelector('.bd-thumb'));
  was.thumb = { c: th.x + th.w / 2, w: th.w };
  bdScFxEnd();
  return was;
}
// Last, once the scale is laid out and painted for the new slots, and the motion between. (All
// read first, then all written: an element set moving would make the next read lay out again.)
function bdScaleTo(was){
  if (!was || !buildDialog.open) return;
  const sc = bdEl('bdScale'), mm = bdEl('bdMm'), tr = bdEl('bdTicks'), tm = bdEl('bdTimes'), dr = bdEl('bdDays'), th = sc.querySelector('.bd-thumb');
  const box = bdScBox(), k = motionK(), ms = MO_L * k, fade = MO_S * k;
  // Last: where everything is now
  const rows = new Map([tr, tm, dr].map(r => [r, box(r)]));
  const ticks = [...tr.children].map(t => { const r = box(t); return { el: t, key: t.dataset.k, c: r.x + r.w / 2 }; });
  const times = tm.offsetWidth ? [...tm.children].filter(t => !t.hidden).map(t => ({ el: t, key: t.dataset.k, x: box(t).x, t: t.textContent })) : null;
  const days = [...dr.children].map(d => ({ el: d, key: d.dataset.k, x: box(d).x }));
  const cells = mm.offsetWidth ? [...mm.children].map(c => { const r = box(c); return { el: c, key: c.dataset.k, ...r, bars: [...c.children].map(b => { const q = box(b); return { el: b, y: q.y - r.y, h: q.h }; }) }; }) : null;
  const m = mm.offsetWidth ? box(mm).x + 1 : 0;   // (a cell's left: against the strip, inside its 1px margin)
  const t1 = box(th), run = rows.get(tr).w, f1 = +sc.style.getPropertyValue('--bd-f');
  // each slot's centre before and after, and the edges between slots: a slot new to the scale
  // unfolds from the edge before the first old slot after it, one taken out folds to the edge
  // before the first new one after it
  const keys = ticks.map(t => t.key), at = new Map(ticks.map(t => [t.key, t.c]));
  const edges = (ks, c) => {
    const n = ks.length, h = n > 1 ? (c(ks[1]) - c(ks[0])) / 2 : run / 2;
    return n ? ks.map((key, i) => i ? (c(ks[i - 1]) + c(key)) / 2 : c(key) - h).concat(c(ks[n - 1]) + h) : [rows.get(tr).x];
  };
  const oE = edges(was.order, key => was.ticks.get(key).c), nE = edges(keys, key => at.get(key));
  const gap = (ks, E, key) => { const i = ks.findIndex(x => x > key); return E[i < 0 ? ks.length : i]; };
  const fromC = key => was.ticks.get(key)?.c ?? gap(was.order, oE, key);
  const toC = key => at.get(key) ?? gap(keys, nE, key);
  // and the motion
  const anims = [], ghosts = [], px = v => v.toFixed(2) + 'px';
  const glide = { duration: ms, easing: EASE_EM }, gone = { ...glide, fill: 'forwards' };
  const fin = { duration: fade, delay: fade / 3, easing: EASE, fill: 'backwards' };
  const fout = op => ({ duration: fade * Math.max(.4, op), easing: EASE, fill: 'forwards' });
  // a tick or a label that stays (or comes in, fading) slides from where it showed; one on its
  // way out stays as a copy where it showed, going with its slot as it fades
  const slide = (el, dx, op0, arrive) => {
    if (Math.abs(dx) > .5) anims.push(el.animate([{ translate: px(dx) + ' 0' }, { translate: '0 0' }], glide));
    if (arrive) anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], fin));
    else if (op0 < .99) anims.push(el.animate([{ opacity: op0 }, { opacity: 1 }], { duration: fade, easing: EASE }));
  };
  const leave = (el, row, x, dx, op0) => {
    el.removeAttribute('data-bd-go');
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    el.tabIndex = -1;
    el.classList.add('bd-mg');
    el.style.left = px(x - rows.get(row).x);
    row.append(el);
    ghosts.push(el);
    anims.push(el.animate([{ translate: '0 0' }, { translate: px(dx) + ' 0' }], gone), el.animate([{ opacity: op0 }, { opacity: 0 }], fout(op0)));
  };
  for (const t of ticks){ const f = was.ticks.get(t.key); slide(t.el, fromC(t.key) - t.c, f ? f.op : 0, !f); }
  for (const [key, f] of was.ticks) if (!at.has(key)) leave(f.el, tr, f.c, toC(key) - f.c, f.op);
  if (times){
    const now = new Map(times.map(t => [t.key, t.t]));
    for (const t of times){ const f = was.times.get(t.key); if (f && f.t === t.t) slide(t.el, f.x - t.x, f.op, false); else slide(t.el, fromC(t.key) - at.get(t.key), 0, true); }
    for (const [key, f] of was.times) if (now.get(key) !== f.t) leave(f.el, tm, f.x, toC(key) - (was.ticks.get(key)?.c ?? f.x), f.op);
  }
  const dnow = new Set(days.map(d => d.key.slice(0, 10)));
  for (const d of days){ const f = was.days.get(d.key.slice(0, 10)); if (f) slide(d.el, f.x - d.x, f.op, false); else slide(d.el, fromC(d.key) - at.get(d.key), 0, true); }
  for (const [day, f] of was.days) if (!dnow.has(day)) leave(f.el, dr, f.x, toC(f.k) - (was.ticks.get(f.k)?.c ?? f.x), f.op);
  // the strip (not drawn with forced colours)
  if (cells){
    const geo = (x, w) => ({ left: px(x - m), width: px(Math.max(0, w)), right: 'auto' }), live = new Set(keys);
    for (const c of cells){
      const f = was.cells.get(c.key), el = c.el;
      if (!f){
        anims.push(el.animate([geo(gap(was.order, oE, c.key), 0), geo(c.x, c.w)], glide), el.animate([{ opacity: 0 }, { opacity: 1 }], fin));
        continue;
      }
      if (Math.abs(f.x - c.x) > .5 || Math.abs(f.w - c.w) > .5) anims.push(el.animate([geo(f.x, f.w), geo(c.x, c.w)], glide));
      if (f.op < .99) anims.push(el.animate([{ opacity: f.op }, { opacity: 1 }], { duration: fade, easing: EASE }));
      if (el.classList.contains('day') && !f.day) anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { ...fin, pseudoElement: '::before' }));
      const here = new Set();
      for (const { el: b, y, h } of c.bars){
        const fb = f.bars.get(b.dataset.s);
        here.add(b.dataset.s);
        if (!fb){ anims.push(b.animate([{ transform: `translateY(${px(h / 2)}) scaleY(0)` }, { transform: 'none' }], glide), b.animate([{ opacity: 0 }, { opacity: 1 }], fin)); continue; }
        const x0 = fb.x * 100, w0 = fb.w * 100;
        if (Math.abs(x0 - parseFloat(b.style.left)) > .2 || Math.abs(w0 - parseFloat(b.style.width)) > .2)
          anims.push(b.animate([{ left: x0 + '%', width: w0 + '%' }, { left: b.style.left, width: b.style.width }], glide));
        if (Math.abs(fb.y - y) > .3 || Math.abs(fb.h - h) > .3)
          anims.push(b.animate([{ transform: `translateY(${px(fb.y - y)}) scaleY(${(fb.h / Math.max(h, .5)).toFixed(4)})` }, { transform: 'none' }], glide));
        if (fb.op < .99) anims.push(b.animate([{ opacity: fb.op }, { opacity: 1 }], { duration: fade, easing: EASE }));
      }
      for (const [sid, fb] of f.bars) if (!here.has(sid)){
        const b = fb.el;
        Object.assign(b.style, { left: fb.x * 100 + '%', width: fb.w * 100 + '%', top: px(fb.y), height: px(fb.h) });
        b.classList.add('bd-mg');
        el.append(b);
        ghosts.push(b);
        anims.push(b.animate([{ transform: 'none' }, { transform: `translateY(${px(fb.h / 2)}) scaleY(0)` }], gone), b.animate([{ opacity: fb.op }, { opacity: 0 }], fout(fb.op)));
      }
    }
    for (const [key, f] of was.cells) if (!live.has(key)){
      // (its bars held as they showed, those on their way out too)
      const g = f.el;
      for (const fb of f.bars.values()){
        if (fb.el.parentNode !== g) g.append(fb.el);
        Object.assign(fb.el.style, { left: fb.x * 100 + '%', width: fb.w * 100 + '%', top: px(fb.y), height: px(fb.h), opacity: fb.op });
      }
      g.classList.add('bd-mg');
      mm.append(g);
      ghosts.push(g);
      anims.push(g.animate([geo(f.x, f.w), geo(gap(keys, nE, key), 0)], gone), g.animate([{ opacity: f.op }, { opacity: 0 }], fout(f.op)));
    }
  }
  // the frame: its centre moves with --bd-f at a fixed rate on the new scale (the ticks' row is
  // its run), so the glide starts at the value that puts it where it showed
  if (run > 0) bdThumbTo(f1, 'step', f1 + (was.thumb.c - (t1.x + t1.w / 2)) / run);
  if (Math.abs(was.thumb.w - t1.w) > .5) anims.push(th.animate([{ width: px(was.thumb.w) }, { width: px(t1.w) }], glide));
  if (!anims.length){ for (const g of ghosts) g.remove(); return; }
  const f = bdScFx = { anims, ghosts };
  const last = anims.reduce((a, b) => b.effect.getComputedTiming().endTime > a.effect.getComputedTiming().endTime ? b : a);
  last.finished.then(() => { if (bdScFx === f) bdScFxEnd(); }, () => {});
}
// Changing slot: the slot's heading and cards come in from the side travelled to while the
// old ones leave the other way; the dialog's own parts (title, slider, chips, buttons) stay
// still. Web Animations on the body's children, transform and opacity only, with the old
// content moved into a ghost laid over the body (a page view transition would draw over
// the whole top layer, the dialog with it). As in the calendar's day slide, the old content
// has all but faded (a sixth of its fade left, at a tenth of its strength) before the new
// starts to show, so two headings never show over each other and the body is not left blank. A step is
// 32px over the long duration with the emphasised ease (the ghost leaves on the standard
// one); a jump of more than one slot (Skip day, a day label, a click on the track, Home,
// End) 64px and a quarter longer. A change soon after the last (an arrow key held, fast
// clicks) and every change while the slider's thumb is dragged only fade the new slot in
// from half way, quickly and with no ghost, so nothing queues and the content keeps up
// with the thumb; letting go settles it with a short nudge. Each change cancels the last
// one's motion, the ghost leaving from where the content had got to. A change of streams
// or of breaks shown that keeps the slot moves its sessions (bdRestream); one that leaves
// the slot with none to show steps to the nearest slot that has some, as a step does (the
// way it lies in time). Nothing moves with reduced motion.
const BD_STEP = 32, BD_JUMP = 64;
let bdMove = null;   // the change in motion: { anims, ghost, t, dir }
function bdMoveEnd(){
  const m = bdMove;
  if (!m) return;
  bdMove = null;
  for (const a of m.anims) a.cancel();
  m.ghost?.remove();
}
// Before the body is redrawn: the old content goes into a ghost (not yet placed), and the
// returned function, called once the new content is in, starts the motion.
function bdMovePrep(how, dir, far){
  const body = bdEl('bdBody'), prev = bdMove, k = motionK(), now = performance.now();
  if (!how || motionReduced() || !buildDialog.open || !body.animate || !body.firstElementChild){ bdMoveEnd(); bdFlipEnd(); return null; }
  const quick = how === 'drag' || how === 'fade' || (!!prev && now - prev.t < MO_S * k);
  if (quick) bdFlipEnd();
  // where the shown content had got to, for the ghost to leave from
  let from = null;
  if (prev && !quick){
    const cs = getComputedStyle(body.firstElementChild);
    from = { transform: cs.transform, opacity: +cs.opacity };
  }
  bdMoveEnd();
  let ghost = null, top = 0;
  if (!quick){
    top = body.scrollTop;
    ghost = document.createElement('div');
    ghost.className = 'bd-body bd-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    // placed exactly over the body's content (unrounded, against the dialog's padding box,
    // allowing for the dialog being scaled while it opens) and as wide as the body less its
    // scrollbar: the ghost has none, so the old content keeps its width and does not re-wrap
    const par = body.offsetParent, br = body.getBoundingClientRect(), pr = par.getBoundingClientRect();
    const s = pr.width / par.offsetWidth || 1;
    Object.assign(ghost.style, {
      top: (br.top - pr.top) / s - par.clientTop + par.scrollTop + 'px',
      left: (br.left - pr.left) / s - par.clientLeft + par.scrollLeft + 'px',
      width: br.width / s - (body.offsetWidth - body.clientWidth) + 'px',
      height: br.height / s + 'px' });
    ghost.append(...body.childNodes);
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    bdFlipDrop();
  }
  return () => {
    const kids = [...body.children], anims = [];
    if (!kids.length){ ghost = null; return; }
    let end;
    if (quick){
      // a fade from half way (from a quarter for a change of streams); a held key or a
      // fast click also nudges it 10px the way travelled
      const nudge = how === 'drag' || how === 'fade' ? 0 : 10 * dir;
      const kf = [{ opacity: how === 'fade' ? .25 : .5, transform: `translateX(${nudge}px)` }, { opacity: 1, transform: 'none' }];
      const opt = { duration: MO_S * k * (how === 'drag' ? .75 : 1), easing: EASE };
      for (const el of kids) anims.push(el.animate(kf, opt));
      end = anims[0];
    } else {
      const d = (far ? BD_JUMP : BD_STEP) * dir, ms = MO_L * k * (far ? 1.25 : 1);
      body.after(ghost);
      ghost.scrollTop = top;
      anims.push(ghost.animate([{ transform: from?.transform || 'none' }, { transform: `translateX(${-d}px)` }], { duration: ms, easing: EASE, fill: 'forwards' }),
        ghost.animate([{ opacity: from ? from.opacity : 1 }, { opacity: 0 }], { duration: MO_S / 2 * k, easing: EASE, fill: 'forwards' }));
      for (const el of kids){
        const a = el.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: ms, easing: EASE_EM });
        anims.push(a, el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MO_S * k, delay: MO_S / 3 * k, easing: EASE, fill: 'backwards' }));
        end = end || a;
      }
    }
    const m = bdMove = { anims, ghost, t: now, dir };
    end.finished.then(() => { if (bdMove === m) bdMoveEnd(); }, () => {});
  };
}
// Letting go of the slider after a drag: the slot just reached settles with a short nudge
// (only while the drag's last change is still fading in).
function bdSettle(){
  const m = bdMove, body = bdEl('bdBody'), k = motionK();
  if (!m || m.ghost || performance.now() - m.t > MO_S * k || motionReduced()) return;
  const kids = [...body.children];
  if (!kids.length) return;
  const op = +getComputedStyle(kids[0]).opacity;
  bdMoveEnd();
  const kf = [{ opacity: op, transform: `translateX(${8 * m.dir}px)` }, { opacity: 1, transform: 'none' }];
  const anims = kids.map(el => el.animate(kf, { duration: MO_S * k, easing: EASE_EM }));
  const s = bdMove = { anims, ghost: null, t: m.t, dir: m.dir };
  anims[0].finished.then(() => { if (bdMove === s) bdMoveEnd(); }, () => {});
}
// Streams or breaks shown changing while the slot stays (a stream chip, Include breaks):
// the slot is updated in place. The cards that stay are the same elements, so their talks
// stay open or folded and the body keeps its scroll; new cards are added and the others
// taken out. With motion (FLIP): each card that stays glides from where it showed to its new
// place, a card taken out leaves as a copy fading and shrinking where it was, a new one
// fades and grows in where it belongs, a line of the heading that changes ("5 parallel
// sessions") fades over to the new one, and the plate's bottom edge moves with its height
// (an edge drawn over the plate, which is held at the taller height until it settles).
// Transform and opacity only, as Web Animations; the long duration with the emphasised ease
// for what moves, the short one for fades, both times Speed. A change while the last one
// still runs starts from wherever everything showed (a card on its way out comes back from
// there), as does one while a change of slot runs; a change of slot during one takes over
// (the old slot leaves as it is). Nothing moves with reduced motion.
let bdFlip = null;   // the change in motion: { anims, gone, fin }
function bdFlipEnd(){
  const f = bdFlip;
  if (!f) return;
  bdFlip = null;
  for (const a of f.anims) a.cancel();
  f.fin();
}
// (a change of slot takes the content as it shows into its ghost, effects included)
function bdFlipDrop(){
  const f = bdFlip;
  if (!f) return;
  bdFlip = null;
  bdEl('bdBody').classList.remove('bd-fxon', 'bd-fit');
}
// (prep: the slider's new slots and scale, painted once what shows now is measured: its
// text can change the header's height and so move the body)
function bdRestream(prep){
  const body = bdEl('bdBody'), k = motionK();
  const head = body.querySelector(':scope > .bd-slot-head'), box = body.querySelector(':scope > .bd-cards');
  const move = !motionReduced() && buildDialog.open && !!body.animate && !!head && !!box;
  // First: where everything shows now, against the body's box (the dialog may be scaled)
  let bR = body.getBoundingClientRect();
  const sc = bR.width / body.offsetWidth || 1;
  const at = el => { const r = el.getBoundingClientRect(); return { x: (r.left - bR.left) / sc, y: (r.top - bR.top) / sc, w: r.width / sc, h: r.height / sc }; };
  const seen = el => { let o = 1; for (let e = el; e && e !== body; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const was = new Map();
  let plate = null, edge = 0, lines = null;
  if (move){
    for (const c of box.children){
      const id = c.dataset.bdCard || c.dataset.bdLeave;
      if (id) was.set(id, { ...at(c), op: seen(c), ow: c.offsetWidth, oh: c.offsetHeight });
    }
    plate = { ...at(box), op: seen(box) };
    const cap = bdFlip?.cap;
    edge = cap ? at(cap).y + at(cap).h : plate.y + plate.h;
    lines = [...head.children].map(el => ({ t: el.textContent, hid: el.hidden, op: seen(el) }));
    lines.r = at(head);
  }
  const top = body.scrollTop, gone = bdFlip?.gone || new Map();
  bdMoveEnd();
  bdFlipEnd();
  prep();
  if (!head || !box){ bdGo(bd.i, 'fade'); return; }
  const slot = bd.slots[bd.i], sessions = bdSessions(slot), ids = new Set(sessions.map(s => s.id));
  // the update itself
  const have = new Map([...box.querySelectorAll(':scope > [data-bd-card]')].map(c => [c.dataset.bdCard, c]));
  for (const [id, c] of have) if (!ids.has(id)){ c.remove(); gone.set(id, c); }
  sessions.forEach((s, i) => {
    let c = have.get(s.id) || gone.get(s.id);
    gone.delete(s.id);
    if (!c) c = bdFrag(bdCard(s, sessions.length));
    if (box.children[i] !== c) box.insertBefore(c, box.children[i] || null);
  });
  const nh = bdFrag(bdHead(slot, sessions));
  head.replaceWith(nh);
  bdPaintChecks();
  body.scrollTop = top;
  if (!move) return;
  // (all against the body's box as it is now: where the body moved, its content shows still)
  const b2 = body.getBoundingClientRect(), sx0 = (b2.left - bR.left) / sc, sy0 = (b2.top - bR.top) / sc;
  bR = b2;
  for (const f of [...was.values(), plate, lines.r]){ f.x -= sx0; f.y -= sy0; }
  edge -= sy0;
  // Last, and the motion from the one to the other
  const ms = MO_L * k, fade = MO_S * k, anims = [], vh = body.clientHeight;
  const now = at(box), off = (r, h) => r.y + h < -8 || r.y > vh + 8;
  if (body.scrollHeight <= vh) body.classList.add('bd-fit');
  const rs = new Map([...box.children].map(c => [c, at(c)]));   // (all read before any motion starts)
  const dx = plate.x - now.x, dy = plate.y - now.y;
  const glide = { duration: ms, easing: EASE_EM };
  if (Math.abs(dx) > .5 || Math.abs(dy) > .5) anims.push(box.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], glide));
  if (plate.op < .99) anims.push(box.animate([{ opacity: plate.op }, { opacity: 1 }], { duration: fade, easing: EASE }));
  for (const c of box.children){
    const f = was.get(c.dataset.bdCard), r = rs.get(c);
    if (!f){
      if (!off(r, r.h)) anims.push(c.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: fade, delay: fade / 3, easing: EASE_EM, fill: 'backwards' }));
      continue;
    }
    if (off(f, f.h) && off(r, r.h)) continue;
    // (from its top left as it showed, at the size it showed: a card on its way in or out is smaller)
    const s = f.w / r.w, tx = f.x - r.x - dx - r.w * (1 - s) / 2, ty = f.y - r.y - dy - r.h * (1 - s) / 2;
    if (Math.abs(tx) > .5 || Math.abs(ty) > .5 || Math.abs(s - 1) > .002)
      anims.push(c.animate([{ transform: `translate(${tx}px,${ty}px)${Math.abs(s - 1) > .002 ? ` scale(${s})` : ''}` }, { transform: 'none' }], glide));
    if (f.op < .99) anims.push(c.animate([{ opacity: f.op }, { opacity: 1 }], { duration: fade, easing: EASE }));
  }
  // the cards taken out: a copy of each, where it showed, fading and shrinking (one already on
  // its way out goes the rest of the way, at the pace of a fresh one: what is left of its fade,
  // and as much of its shrink)
  const fx = document.createElement('div');
  fx.className = 'bd-fx';
  fx.setAttribute('aria-hidden', 'true');
  fx.inert = true;
  const strip = el => {
    el.removeAttribute('id');
    el.querySelectorAll('[id],[data-bd-id],[data-session-detail],[aria-controls]').forEach(x => ['id', 'data-bd-id', 'data-session-detail', 'data-talk-detail', 'aria-controls'].forEach(a => x.removeAttribute(a)));
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    return el;
  };
  const leave = [];
  for (const [id, src] of gone){
    const f = was.get(id);
    if (!f || f.op < .03 || off(f, f.h)){ continue; }
    const c = strip(src.cloneNode(true));
    c.removeAttribute('data-bd-card');
    c.removeAttribute('data-sid');
    c.dataset.bdLeave = id;
    c.classList.add('bd-leave');
    const s = Math.abs(f.w / f.ow - 1) < .01 ? 1 : f.w / f.ow;
    Object.assign(c.style, { left: f.x + f.w / 2 - f.ow / 2 - now.x - dx - box.clientLeft + 'px', top: f.y + f.h / 2 - f.oh / 2 - now.y - dy - box.clientTop + 'px', width: f.ow + 'px', height: f.oh + 'px' });
    leave.push([c, f, s]);
  }
  if (leave.length) box.classList.add('bd-fxon');
  for (const [c, f, s] of leave){
    box.prepend(c);   // (under the cards that stay, which may glide over it)
    anims.push(c.animate([{ opacity: f.op, transform: s === 1 ? 'none' : `scale(${s})` }, { opacity: 0, transform: `scale(${s * (1 - .1 * Math.max(.4, f.op))})` }], { duration: fade * Math.max(.4, f.op), easing: EASE, fill: 'forwards' }));
  }
  // the plate's bottom edge: from where it showed to where it ends, the plate held at the
  // taller height meanwhile (its rows at the top, as they will be)
  const end = now.y + now.h, sy = body.scrollTop, cs = getComputedStyle(box);
  let cap = null, held = 0;
  if (Math.abs(edge - end) > .5){
    if (edge - dy > end){ held = edge - dy - now.y; box.style.minHeight = held + 'px'; box.classList.add('bd-hold'); }
    const R = parseFloat(cs.borderBottomLeftRadius) || 0, ch = Math.max(R, 2) + 1, sx = Math.abs(dx) + 2;
    const t0 = Math.min(edge, end) - ch, t1 = Math.max(edge, end, now.y + held);
    const wrap = document.createElement('div');
    Object.assign(wrap.style, { left: now.x - sx + 'px', top: t0 + sy + 'px', width: now.w + 2 * sx + 'px', height: t1 - t0 + 'px', overflow: 'hidden' });
    cap = document.createElement('div');
    cap.className = 'bd-cap';
    const sp = Math.ceil((t1 - t0) / 2) + sx + 2;
    Object.assign(cap.style, { position: 'absolute', left: sx + 'px', top: end - ch - t0 + 'px', width: now.w + 'px', height: ch + 'px', borderRadius: `0 0 ${cs.borderBottomRightRadius} ${cs.borderBottomLeftRadius}`, boxShadow: `0 ${sp}px 0 ${sp}px var(--card)` });
    wrap.append(cap);
    fx.append(wrap);
    anims.push(cap.animate([{ transform: `translate(${dx}px,${edge - end}px)` }, { transform: 'none' }], glide));
  }
  // the heading: a line that changed fades out (a copy, where it showed) as the new one fades in
  const kids = [...nh.children];
  const diff = kids.map((el, i) => !lines[i] || lines[i].t !== el.textContent || lines[i].hid !== el.hidden);
  if (diff.some(Boolean)){
    strip(head);
    head.classList.add('bd-hghost');
    [...head.children].forEach((el, i) => { if (!diff[i] || lines[i].hid) el.style.visibility = 'hidden'; else if (lines[i].op < .99) el.style.opacity = lines[i].op; });
    Object.assign(head.style, { position: 'absolute', zIndex: 2, boxSizing: 'border-box', left: lines.r.x + 'px', top: lines.r.y + sy + 'px', width: lines.r.w + 'px', height: lines.r.h + 'px', margin: 0, background: 'none', border: 0 });
    fx.append(head);
    anims.push(head.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade / 2, easing: EASE, fill: 'forwards' }));
    kids.forEach((el, i) => { if (diff[i] && !el.hidden) anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, delay: fade / 3, easing: EASE, fill: 'backwards' })); });
  }
  if (fx.childElementCount){ body.classList.add('bd-fxon'); body.append(fx); }
  if (!anims.length){ fx.remove(); box.classList.remove('bd-fxon'); body.classList.remove('bd-fit'); return; }
  const f = bdFlip = { anims, gone, cap, fin(){
    fx.remove();
    for (const [c] of leave) c.remove();
    box.classList.remove('bd-fxon', 'bd-hold');
    box.style.minHeight = '';
    body.classList.remove('bd-fxon', 'bd-fit');
  } };
  const last = anims.reduce((a, b) => b.effect.getComputedTiming().endTime > a.effect.getComputedTiming().endTime ? b : a);
  last.finished.then(() => { if (bdFlip === f) bdFlipEnd(); }, () => {});
}
// how: undefined (at once), 'nav' (a step or a jump, by distance), 'drag' or 'fade'; dir: a
// change of the slots shown moving on (bdReslot): a step that way, the old slot's index meaning
// nothing in the new slots, the thumb left to the scale's motion, and the slot asked for kept
function bdGo(i, how, dir){
  const at = bd.done ? bd.slots.length : bd.i;
  i = Math.max(0, Math.min(bd.slots.length - 1, i));
  if (how === 'nav' && i === at && !dir) how = 'fade';
  // the thumb moves as the slot will (a drag, or a change of streams, moves it at once); a far
  // one soon after the last (Home then End) glides as a jump, as the quick one's fast start
  // would throw the thumb a long way in its first frame
  const far = dir ? 0 : Math.abs(i - at);
  const glide = how !== 'nav' || dir ? null : far <= 2 && bdMove && performance.now() - bdMove.t < MO_S * motionK() ? 'quick' : far > 1 ? 'jump' : 'step';
  const start = bdMovePrep(how, dir || (i < at ? -1 : 1), far > 1);
  bd.done = false;
  bd.i = i;
  if (!dir) bd.want = bd.slots[i].key;
  bd.lastKey = bd.slots[bd.i].key;
  try { sessionStorage.setItem('aip2026-build-pos', bd.lastKey); } catch (e) {}
  bdPaintScale(glide);
  bdRenderSlot();
  bdPaintChecks();
  start?.();
}
function bdFinish(how){
  const start = bdMovePrep(how, 1, bd.slots.length - bd.i > 1);
  bd.done = true;
  bdPaintScale();
  bdRenderSlot();
  bdPaintChecks();
  start?.();
  bdEl('bdDoneTitle').focus({ preventScroll: true });
}
function openBuild(trigger, fromHistory){
  bd.trigger = trigger;
  bd.before = new Set(state.starred);
  bd.changed = false;
  bd.nav = false;
  bd.done = false;
  bd.press = null;
  bdEl('bdAdmin').checked = bd.admin;
  bdEl('bdExpand').checked = bd.expand;
  bd.folds.clear();
  bdPaintChips();
  bd.slots = bdVisibleSlots();
  hideToast();
  buildDialog.showModal();
  if (!fromHistory) pnlHistoryOpen('build');
  bdLayoutScale();
  // back where the last walk stopped, if that is on the day picked (or no day is)
  const resume = bd.lastKey && (state.day === 'all' || bd.lastKey.startsWith(DATA.days[state.day].date + ' '));
  bdGo(resume ? bdIndexFor(bd.lastKey) : bdStartIndex());
  bdEl('bdRange').focus();
}
function bdKeepFocus(){
  // A button that just became disabled or hidden would drop focus out of the dialog.
  const a = document.activeElement;
  if (!a || a === document.body || a.disabled || a.hidden || !buildDialog.contains(a)) bdEl('bdRange').focus();
}
// The new slot, said once the step is made from a button or a key (the slider says it
// itself when it has the focus; the summary at the end takes the focus).
function bdAnnounce(){
  const range = bdEl('bdRange');
  bdEl('bdLive').textContent = bd.done || document.activeElement === range ? '' : range.getAttribute('aria-valuetext');
}

// A press on the slider: on the thumb it drags (each slot passed fades in quickly); on the
// track the thumb jumps there first, moving as a jump does. Letting go after a drag settles.
bdEl('bdRange').addEventListener('pointerdown', e => {
  const r = e.currentTarget, box = r.getBoundingClientRect(), cs = getComputedStyle(r), th = parseFloat(cs.getPropertyValue('--thumb')) || 14;
  const f = parseFloat(cs.getPropertyValue('--bd-f')), x = box.left + th / 2 + (box.width - th) * (f >= 0 ? f : bdFrac(bd.i));   // (where it shows, mid-glide too)
  // (on the thumb drawn: the frame round the slot on the week's strip, wider than the native one)
  const half = Math.max(th, r.parentElement.querySelector('.bd-thumb').offsetWidth) / 2;
  bd.press = { jump: Math.abs(e.clientX - x) > half + (e.pointerType === 'mouse' ? 3 : 12), n: 0, dragged: false };
});
bdEl('bdRange').addEventListener('keydown', e => {
  bd.press = null;   // (a press that never ended)
  // Left and Right on the slider step it themselves: the button that would do the same shows pressed
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.defaultPrevented){
    const r = e.target, v = +r.value;
    bdKeyPress(e, e.key === 'ArrowLeft' ? v > +r.min : v < +r.max);
  }
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => {
  const p = bd.press;
  bd.press = null;
  if (p && p.dragged) bdSettle();
}, true);
bdEl('bdRange').addEventListener('input', e => {
  const p = bd.press, how = !p || (p.jump && !p.n) ? 'nav' : 'drag';
  if (p){ p.n++; p.dragged ||= how === 'drag'; }
  bdGo(+e.target.value, how);
});
bdEl('bdBack').addEventListener('click', () => { bdGo(bd.done ? bd.i : bd.i - 1, 'nav'); bdKeepFocus(); bdAnnounce(); });
bdEl('bdNext').addEventListener('click', () => {
  if (bd.i >= bd.slots.length - 1) bdFinish('nav'); else { bdGo(bd.i + 1, 'nav'); bdKeepFocus(); }
  bdAnnounce();
});
bdEl('bdSkipDay').addEventListener('click', () => {
  const next = bd.slots.findIndex((sl, k) => k > bd.i && sl.di !== bd.slots[bd.i].di);
  if (next < 0) bdFinish('nav'); else { bdGo(next, 'nav'); bdKeepFocus(); }
  bdAnnounce();
});
// Left and Right step back and on, as Back and Next do (at the first slot Left does
// nothing; at the last Right finishes, and after that only Left goes back). Not with a
// modifier, nor where the arrows are already the field's own: a text field, the slider
// (it steps by itself), a radio group; tick boxes and buttons have no use for them.
document.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (!buildDialog.open || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
  if (document.querySelectorAll('dialog[open]').length > 1) return;   // the details dialog on top
  const t = e.target instanceof Element ? e.target : document.body;
  if (t !== document.body && !buildDialog.contains(t)) return;
  if (t.closest('textarea, select, [contenteditable]:not([contenteditable="false"]), [role="radiogroup"], [role="tablist"], [role="listbox"], [role="menu"], [role="slider"]')) return;
  if (t.matches('input') && !['checkbox', 'button', 'submit', 'reset'].includes(t.type)) return;
  const btn = bdEl(e.key === 'ArrowLeft' ? 'bdBack' : 'bdNext');
  if (btn.hidden || btn.disabled){ bdKeyPress(e, false); return; }
  e.preventDefault();
  btn.click();
  bdKeyPress(e, true);
});
// A step made with Left or Right shows the button for it (Back, Next slot) pressed, as a click
// does (.bd-press, the buttons' :active look): pressed at once and while the key is held, let go
// on keyup but not before a tap's length from the first press, so a quick tap still shows. A key
// that does nothing (Left at the first slot) presses nothing, and a repeat that no longer steps
// lets go. With reduced motion, the tint without the press-in.
const BD_TAP = 110, bdKeyDown = new Map();   // key: { btn, t, timer }
function bdKeyPress(e, stepped){
  const was = bdKeyDown.get(e.key);
  if (!stepped){ if (was) bdKeyUp(e.key, true); return; }
  const btn = bdEl(e.key === 'ArrowLeft' ? 'bdBack' : 'bdNext');
  if (was){ clearTimeout(was.timer); if (was.btn !== btn) was.btn.classList.remove('bd-press'); }
  btn.classList.add('bd-press');
  bdKeyDown.set(e.key, { btn, t: was && e.repeat ? was.t : performance.now(), timer: 0 });
}
function bdKeyUp(key, now){
  const p = bdKeyDown.get(key);
  if (!p) return;
  clearTimeout(p.timer);
  const off = () => { if (bdKeyDown.get(key) !== p) return; bdKeyDown.delete(key); p.btn.classList.remove('bd-press'); };
  const left = now ? 0 : BD_TAP - (performance.now() - p.t);
  if (left > 0) p.timer = setTimeout(off, left); else off();
}
document.addEventListener('keyup', e => bdKeyUp(e.key));
window.addEventListener('blur', () => { for (const k of [...bdKeyDown.keys()]) bdKeyUp(k, true); });
bdEl('bdDays').addEventListener('click', e => {
  const b = e.target.closest('[data-bd-go]');
  if (b){ bdGo(+b.dataset.bdGo, 'nav'); bdEl('bdRange').focus(); }
});
// After the slots shown change (breaks, streams): stay at the same time of the week, the slot
// last gone to (so a stream taken out and put back, however fast, returns there), or the
// nearest to it that shows. The slot staying: its sessions change in place (bdRestream); the
// slot gone: on to that nearest one with a step's slide, the way it lies in time. The scale
// moves over meanwhile (bdScaleFrom, bdScaleTo).
function bdNearest(slots, key){
  const t = k => Date.parse(k.replace(' ', 'T')), at = t(key);
  let best = 0;
  slots.forEach((sl, i) => {
    const d = Math.abs(t(sl.key) - at), b = Math.abs(t(slots[best].key) - at);
    if (d < b || (d === b && sl.key > slots[best].key)) best = i;
  });
  return best;
}
function bdReslot(){
  const key = bd.slots[bd.i].key, slots = bdVisibleSlots(), i = bdNearest(slots, bd.done ? key : bd.want || key), was = bdScaleFrom();
  const lay = () => { bd.slots = slots; bdLayoutScale(); };
  if (bd.done){ lay(); bd.i = i; bdPaintScale(); bdPaintChecks(); }
  else if (slots[i].key === key) bdRestream(() => { lay(); bd.i = i; bdPaintScale(); });
  else { lay(); bdGo(i, 'nav', slots[i].key < key ? -1 : 1); }
  bdScaleTo(was);
}
// Expand all talks: every session's talks unfold here and in each slot after; a session
// folded by hand stays folded until the box changes again (or the dialog closes).
bdEl('bdExpand').addEventListener('change', e => {
  bd.expand = e.target.checked;
  try { sessionStorage.setItem('aip2026-build-expand', bd.expand ? '1' : '0'); } catch (err) {}
  bd.folds.clear();
  if (bd.done) return;
  const n = bdSessions(bd.slots[bd.i]).length;
  bdEl('bdBody').querySelectorAll('[data-bd-card] .bd-tlist').forEach(ul => bdFold(ul, bdTalksOpen(slotById(ul.closest('[data-bd-card]').dataset.bdCard), n)));
});
bdEl('bdAdmin').addEventListener('change', e => {
  bd.admin = e.target.checked;
  try { sessionStorage.setItem('aip2026-build-admin', bd.admin ? '1' : '0'); } catch (err) {}
  bdPaintChips();
  bdReslot();
});
// Stream chips: the first pick narrows to that stream, later picks add or remove streams;
// All (or removing the last) shows every stream again.
bdEl('bdChips').addEventListener('click', e => {
  const b = e.target.closest('[data-bd-cat]');
  if (!b) return;
  const k = b.dataset.bdCat;
  if (!k) bd.cats.clear();
  else if (bd.cats.has(k)) bd.cats.delete(k);
  else bd.cats.add(k);
  try { sessionStorage.setItem('aip2026-build-cats', [...bd.cats].join(',')); } catch (err) {}
  bdPaintChips();
  bdReslot();
  bdEl('bdChips').querySelector(`[data-bd-cat="${k}"]`)?.focus();
});
bdEl('bdBody').addEventListener('change', e => {
  const cb = e.target.closest('[data-bd-id]');
  if (!cb) return;
  if (cb.checked) state.starred.add(cb.dataset.bdId); else state.starred.delete(cb.dataset.bdId);
  saveStars();
  bd.changed = true;
  bdPaintChecks();
});
bdEl('bdBody').addEventListener('click', e => {
  const tog = e.target.closest('.bd-tog');
  if (tog){
    const open = tog.getAttribute('aria-expanded') !== 'true';
    bd.folds.set(tog.closest('[data-bd-card]').dataset.bdCard, open);
    bdFold(document.getElementById(tog.getAttribute('aria-controls')), open);
    return;
  }
  if (e.target.closest('[data-bd-restart]')){ bdGo(0, 'nav'); bdEl('bdRange').focus(); return; }
  if (!e.target.closest('[data-bd-view]')) return;
  bd.nav = true;
  dlgNow(buildDialog);
  pnlHistoryClose();
  showView('list', 'agenda');
  scrollToProgramTop();
  document.getElementById('builderTitle').focus({ preventScroll: true });
});
bdEl('bdClose').addEventListener('click', () => buildDialog.close());
lightDismiss(buildDialog, () => buildDialog.close());
buildDialog.addEventListener('close', () => {
  bdMoveEnd();
  bdFlipEnd();
  bdScFxEnd();
  bdThumbTo(bdFrac(bd.i));
  for (const k of [...bdKeyDown.keys()]) bdKeyUp(k, true);
  pnlHistoryClose();
  if (bd.nav){ bd.nav = false; return; }
  if (bd.changed) rerender();
  bd.changed = false;
  const back = [bd.trigger, document.getElementById('buildAgenda'), document.getElementById('builderTitle')]
    .find(el => el && el.isConnected && el.getClientRects().length);
  if (back) back.focus({ preventScroll: true });
});
function bdRelayout(){
  if (!buildDialog.open) return;
  bdMoveEnd();
  bdScFxEnd();
  bdLayoutScale();
  bdPaintScale();
  bdPaintChecks();
}
window.addEventListener('resize', bdRelayout);
// Fill the screen: the pop-up takes the whole window (its sessions run to more columns) and
// the same button returns it to its usual size. It stays so for the rest of the visit
// (reopening keeps it), and a new visit opens the usual pop-up. The dialog is named for the
// change and the browser carries it from its old box to its new one, its old and new looks
// cross-fading at their own size and clipped to the moving box (the shared-element rules,
// class mx), the page behind staying as it is; with reduced motion, or Fade view changes
// (vxTier), the whole page only fades, nothing moves; Instant view changes, at once.
function bdFullSwitch(on){
  const d = buildDialog, b = bdEl('bdFull'), t = on ? 'Back to the pop-up size' : 'Fill the screen';
  let ran = false;
  const go = () => {
    if (ran) return;
    ran = true;
    d.classList.toggle('bd-full', on);
    b.setAttribute('aria-label', t);
    b.title = t;
    bdRelayout();
  };
  settleTransition();
  if (!d.open || !document.startViewTransition || vxTier() === 'instant'){ go(); return; }
  const root = document.documentElement, still = motionReduced() || vxTier() !== 'morph';
  root.dataset.viewTx = still ? 'bdfade' : 'bdfull';
  if (!still){ d.style.viewTransitionName = 'bdlg'; d.style.viewTransitionClass = 'mx'; }
  const clear = () => { delete root.dataset.viewTx; d.style.viewTransitionName = ''; d.style.viewTransitionClass = ''; };
  let vt;
  try { vt = document.startViewTransition(go); }
  catch (e){ clear(); go(); return; }
  const tx = viewTx = { vt, run: go };
  vt.ready.catch(() => {});   // (skipped: a newer change took over)
  vt.updateCallbackDone.catch(e => console.error(e));
  vt.finished.catch(() => {}).then(() => {
    if (viewTx === tx) viewTx = null;
    if (!viewTx) clear();
  });
}
bdEl('bdFull').addEventListener('click', () => bdFullSwitch(!buildDialog.classList.contains('bd-full')));

function openInProgram(go){
  jumpTo(go.dataset.goprogram, go.dataset.jump || '', go.dataset.jumptalk || '');
}

// Open the program on a day and, with `jump`, at that session (and talk). A link in the
// calendar layout (#s=…&layout=calendar) stays in the calendar, in its orientation.
function jumpTo(dayAttr, jump, jumpTalk, layout = 'list'){
  state.day = dayAttr === 'all' || dayAttr === undefined ? 'all' : +dayAttr;
  if (jump){
    clearSearch('q');
    state.group = null;
    state.cats = new Set(Object.keys(DATA.cats));
  }
  const s = jump && slotById(jump);
  // the timeline opens with the session near its left edge
  if (layout === 'calendar' && s && state.day !== 'all' && state.orient !== 'v')
    HZ.left[DATA.days[state.day].date] = toMin(s.start) - (PHONE_MQ.matches ? 15 : 30);
  showView(layout, 'program');
  if (s && layout === 'calendar' && calendarJump(s, jumpTalk)) return;
  if (jump){
    // A day is drawn whole and marked (what has ended, what is on now) before the landing
    // is worked out, and the blocks above the target are measured, not estimated: the page
    // is then where it will stay (All week fills only the session's own block).
    if (state.day === 'all'){ listFill(jump); paintNow(); } else listFill();
    const card = document.querySelector(`#agenda .card[data-sid="${jump}"]`);
    if (card){
      listMeasureAbove(card);
      // (a talk: its row, which opens its details; its abstract stays as it was)
      const talk = jumpTalk && card.querySelector(`.talk[data-tid="${jumpTalk}"] > .t-open`);
      const target = talk || card.querySelector('h3');
      // (with a mouse the target keeps its focus ring, as before; on touch the tint marks it)
      target.focus({ preventScroll: true, focusVisible: !matchMedia('(pointer: coarse)').matches });
      markJumpTarget(target);
      revealInCard(card, talk);
      // (a face still loading, the italic names say, rewraps the text above: place it again
      // once the type is in, unless the reader has scrolled meanwhile)
      if (document.fonts && document.fonts.status === 'loading'){
        let mine = true;
        const ins = ['wheel', 'touchstart', 'keydown', 'pointerdown'], off = () => { mine = false; for (const k of ins) window.removeEventListener(k, off, true); };
        for (const k of ins) window.addEventListener(k, off, { capture: true, passive: true });
        document.fonts.ready.then(() => { if (mine && card.isConnected) revealInCard(card, talk); off(); });
      }
      card.classList.add('flash');
      setTimeout(() => card.classList.remove('flash'), 1400 * motionK() + 100);
      return;
    }
  }
  document.querySelector('#daytabs [aria-pressed="true"]').focus();
}
// The blocks above a jump's target, and its own, are measured at their real height (they
// are only estimated until the browser draws them), so the landing does not move once they
// are, and its block reaches down to it.
function listMeasureAbove(card){
  const all = [...document.querySelectorAll('#agenda .block')], at = all.indexOf(card.closest('.block'));
  const above = all.slice(0, Math.max(0, at + 1)).filter(b => !b._drawn && b.getClientRects().length);
  for (const b of above) b.style.contentVisibility = 'visible';
  const hs = above.map(cihOf);
  above.forEach((b, i) => { b.style.contentVisibility = ''; if (hs[i] > 0) b.style.setProperty('--cih', hs[i] + 'px'); });
}
// On a touch screen the target of a link is marked by a short tint, not a focus ring (a
// ring there crosses the star beside the title); the first key press takes the mark away.
function markJumpTarget(el){
  document.querySelectorAll('.jump-target').forEach(x => x.classList.remove('jump-target'));
  el.classList.add('jump-target');
}
window.addEventListener('keydown', () => {
  document.querySelector('.jump-target')?.classList.remove('jump-target');
}, true);
// Scroll a session card to just under the sticky toolbar, so its header shows above
// the talk; a talk far down a long session goes a quarter of the way down the screen.
function revealInCard(card, summary){
  const bar = stickyWrap.getBoundingClientRect().height, room = window.innerHeight - bar;
  const y = el => el.getBoundingClientRect().top + window.scrollY;
  let top = y(card) - bar - 12;
  if (summary && y(summary) + summary.offsetHeight - top - bar > room * 0.7) top = y(summary) - bar - room * 0.25;
  window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
}
// What a vertical day keeps stuck under the toolbar over an item: its column heads, in
// their own bar (a grid that scrolls sideways) or atop the grid, unless a short screen
// lets them scroll away (My agenda's one column on a phone on its side); on a phone, whose
// day is one list by start time, the stream chips and the item's time head.
function vtStick(el){
  const lb = el.closest('.vt-lb');
  if (lb){
    const th = tbEdge();
    const low = h => { const cs = h && getComputedStyle(h); return cs && cs.position === 'sticky' ? parseFloat(cs.top) - th + h.offsetHeight : 0; };
    const lh = lb.previousElementSibling, pk = lb.closest('.vt-list')?.previousElementSibling;
    return Math.max(0, low(pk && pk.matches('.vt-picker') ? pk : null), low(lh && lh.matches('.vt-lh') ? lh : null));
  }
  const h = el.closest('.vt-sx')?.querySelector('.vt-hbar') || el.closest('.vt-grid')?.querySelector(':scope > .vt-head');
  return h && getComputedStyle(h).position === 'sticky' ? h.offsetHeight : 0;
}
// The same in a day calendar: the session (or talk) scrolled into view and focused.
function calendarJump(s, tid){
  const t = weekTarget(s.id, tid || '');
  if (!t) return false;
  const hz = t.box.closest('.hz-day');
  if (hz) hzScrollTo(hz, toMin(s.start) - (PHONE_MQ.matches ? 15 : 30), 0, 'instant');
  t.box.scrollIntoView({ block:'center', inline:'nearest', behavior:'instant' });
  const bar = stickyWrap.getBoundingClientRect().bottom;
  const stick = hz ? hz.querySelector('.hz-ruler').offsetHeight + 18 : vtStick(t.box);
  const top = t.box.getBoundingClientRect().top - bar - stick - 12;
  if (top < 0) window.scrollBy({ top, behavior:'instant' });
  t.button.focus({ preventScroll:true });
  t.box.classList.add('week-hit');
  setTimeout(() => t.box.classList.remove('week-hit'), 1400 * motionK() + 200);
  return true;
}

// ---------- abstracts that unfold ----------
// A <details> opened or closed by its summary (a talk in the list, a talk in the details
// dialog, About this session, the dialogs' own folds), or by Expand all near the screen,
// unfolds or folds: its height runs between its closed and open heights (--dur-l on --ease,
// times the speed setting), what is under the summary fades, and the caret turns alongside
// (its CSS transition, on the same tokens). A closing one keeps `open` until it has folded;
// the class dx-shut turns its caret back meanwhile. A press while it moves reverses it from
// where it is, over the part of the way left. Everything else that sets `open` (a link to a
// talk, a search opening its matches, find in page, print, Expand all away from the screen)
// stays instant, as does all of it with reduced motion. Only the space under the summary
// grows or shrinks, so the summary stays where it was pressed (scroll anchoring keeps
// whatever is above it in place).
// d.__dx, while it moves: { open (where it is going), anims, hc, ho (its closed and open heights) };
// dxRunning (with viewTx) holds those that move.
const dxFades = d => [...d.children].filter(c => c.tagName !== 'SUMMARY');
const dxGoal = d => d.__dx ? d.__dx.open : d.open;
function dxEnd(d){
  const st = d.__dx;
  d.classList.remove('dx-run', 'dx-shut');
  if (!st) return;
  d.__dx = null;
  dxRunning.delete(d);
  st.anims.forEach(a => a.cancel());
}
// at once where it was going (before a view change is snapshotted; Expand all far away)
function dxSet(d, open){ dxEnd(d); d.open = open; }
function dxSettleAll(){ for (const d of [...dxRunning]) dxSet(d, d.__dx.open); }
// Opens or shuts each of ds, moving. Given together, they are measured in one layout
// between them, not a few each; `also` makes the changes that go with them at once (after
// their heights now are read from the layout on screen, before the one that measures them).
function dxFold(ds, open, also){
  if (typeof mxBlockIdxBump === 'function'){ mxBlockIdxBump(); mxBlockIdxSoon(); }
  ds = ds.filter(d => d.isConnected && dxGoal(d) !== open);
  if (!ds.length || motionReduced() || !ds[0].animate){ ds.forEach(d => dxSet(d, open)); if (also) also(); return; }
  // where each is now (part of the way, when it moves), and how far its text has faded
  const xs = ds.map(d => {
    const fades = dxFades(d), st = d.__dx;
    return { d, fades, st, h0: d.getBoundingClientRect().height, on: d.getClientRects().length > 0, o0: st ? fades.map(c => +getComputedStyle(c).opacity) : null };
  });
  for (const x of xs){
    if (x.st){ x.st.anims.forEach(a => a.cancel()); x.d.__dx = null; dxRunning.delete(x.d); }
    // (the caret's turn starts here, once: a closing one stays shut while it is measured)
    x.d.classList.toggle('dx-shut', !open);
  }
  if (also) also();
  // The end it has not been to yet, as laid out (a reversal knows both from its first run).
  // Unfolding where the browser can run a height to auto (interpolate-size), its open height
  // is left to the next frame's layout, not measured now: Expand all costs no extra layout.
  // (A reversal of that run reads it once its run is cancelled: open, at its full height.)
  const fresh = xs.filter(x => !x.st);
  if (open){
    for (const x of fresh){ x.hc = x.h0; x.d.open = true; }
    if (!DX_AUTO) for (const x of fresh) x.ho = x.d.getBoundingClientRect().height;
  } else {
    for (const x of fresh){ x.ho = x.h0; x.d.open = false; }
    for (const x of fresh) x.hc = x.d.getBoundingClientRect().height;
    for (const x of fresh) x.d.open = true;
  }
  for (const x of xs) if (x.st){ x.hc = x.st.hc; x.ho = x.st.ho ?? x.d.getBoundingClientRect().height; }
  const k = motionK();
  for (const x of xs){
    const { d, fades, h0, hc, ho } = x, to = open ? ho : hc, span = ho == null ? 1 / 0 : Math.abs(ho - hc);
    const part = ho == null ? 1 : span < 1 ? 0 : Math.min(1, Math.abs(to - h0) / span), ms = MO_L * k * part;
    // (not on the page: at once; a list talk's abstract, whose summary is hidden, is 0px
    // high while it is closed, and moves from there)
    if (ms < 8 || !x.on || (!h0 && !d.matches('.talk-d'))){ dxSet(d, open); continue; }
    d.classList.add('dx-run');
    const o0 = x.o0 || fades.map(() => open ? 0 : 1);
    const opt = { duration: ms, easing: EASE, fill: 'forwards' };
    const anims = [d.animate([{ height: h0 + 'px' }, { height: to == null ? 'auto' : to + 'px' }], opt)];
    // (opening, the text comes in with its room; closing, it is gone a little before)
    fades.forEach((c, i) => anims.push(c.animate([{ opacity: o0[i] }, { opacity: open ? 1 : 0 }], open ? opt : { ...opt, duration: ms * .7 })));
    const st = d.__dx = { open, anims, hc, ho };
    dxRunning.add(d);
    anims[0].finished.then(() => { if (d.__dx === st) dxSet(d, open); }, () => {});
  }
}
document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button) return;
  const sm = e.target.closest('summary'), d = sm && sm.parentElement;
  if (!d || d.tagName !== 'DETAILS' || d.querySelector(':scope > summary') !== sm) return;
  // (a link or button inside a summary is its own)
  const own = e.target.closest('a[href], button, input, select, textarea, label');
  if (own && sm.contains(own)) return;
  if (motionReduced() || !d.animate){ dxEnd(d); return; }
  e.preventDefault();
  dxFold([d], !dxGoal(d));
});
// A list talk's abstract shown in place (Expand all, a search): its Hide button folds it
// back under the row, and the focus goes to the row (the button is folding away): from the
// keyboard, the row is then brought into sight if the fold left it above the screen.
document.addEventListener('click', e => {
  const hide = e.target.closest('.t-hide'), d = hide && hide.closest('details.talk-d');
  if (!d) return;
  const row = d.closest('.talk').querySelector('.t-open');
  row.focus({ preventScroll: true });
  dxFold([d], false);
  if (!e.detail) setTimeout(() => { if (document.activeElement === row) row.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }, d.__dx ? MO_L * motionK() + 40 : 0);
});
document.getElementById('expandAll').addEventListener('click', e => {
  viewGen++;
  if (typeof mxBlockIdxBump === 'function'){ mxBlockIdxBump(); mxBlockIdxSoon(); }
  const ds = [...document.querySelectorAll('.card:not(.hidden) details')];
  // (blocks of All week not drawn yet follow the choice as they are drawn)
  const L = document.getElementById('agenda')._list, later = L && L.phs && [...L.phs].some(p => !p.classList.contains('hidden'));
  // (while a choice is still being applied, a press reverses it)
  const anyClosed = xaJob ? !xaJob.open : ds.some(d => !dxGoal(d)) || (later && !L.expanded);
  if (xaJob){ clearTimeout(xaJob.t); xaJob = null; }
  if (later) L.expanded = anyClosed;
  // The abstracts on screen unfold or fold (a few dozen at most); the rest change at once
  // (a long list: those in the blocks near the screen at once, the others in short turns).
  const vh = innerHeight, at = new Map(), cap = PHONE_MQ.matches ? 12 : 24, move = [], now = [], far = [];
  for (const d of ds){
    if (dxGoal(d) === anyClosed) continue;
    const b = d.closest('.block');
    if (!at.has(b)){ const r = b && b.getBoundingClientRect(); at.set(b, !r || (r.bottom > 0 && r.top < vh)); }
    if (!at.get(b)){ (ds.length > 120 ? far : now).push(d); continue; }
    const r = d.getBoundingClientRect();
    (move.length < cap && r.bottom > 0 && r.top < vh ? move : now).push(d);
  }
  dxFold(move, anyClosed, () => now.forEach(d => dxSet(d, anyClosed)));
  if (far.length){
    const job = xaJob = { open: anyClosed, t: 0 }, step = () => {
      const t0 = performance.now();
      while (far.length && performance.now() - t0 < 10){ const d = far.shift(); if (d.isConnected) dxSet(d, anyClosed); }
      if (far.length) job.t = setTimeout(step, 0); else { xaJob = null; blockHeightsSoon(); }
    };
    job.t = setTimeout(step, 0);
  }
  e.currentTarget.innerHTML = (anyClosed ? 'Collapse all' : 'Expand all') + '<span class="xa-word"> abstracts</span>';
  blockHeightsSoon();
});

document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && !filterPanel.hidden){ setFilterOpen(false); filterBtn.focus(); return; }
  if (e.key === '/' && !e.target.closest('input, textarea, [contenteditable]') &&
      !e.ctrlKey && !e.metaKey && !e.altKey){ e.preventDefault(); tbCompact(false); qEl.focus({ preventScroll:true }); }
  // Escape leaves the search box and keeps the search; the ✕ button clears it.
  if (e.key === 'Escape' && document.activeElement === qEl){ e.preventDefault(); qEl.blur(); }
});
window.addEventListener('beforeprint', () => {
  dxSettleAll();
  if (state.layout === 'list' && state.scope === 'program') listFill();
  if (state.layout === 'list' && state.scope === 'program') document.querySelectorAll('#agenda details').forEach(d => d.open = true);
});
// Print: a horizontal day calendar on screen is drawn "Fit day" (the whole day across the page, the
// same code as the Fit day button) at a page-like width, and put back as it was afterwards.
// (The print CSS shrinks it further to a narrower page.)
const PRINT_HZ_W = 1000;
let printHz = null;
window.addEventListener('beforeprint', () => {
  printHz = null;
  if (document.body.classList.contains('print-agenda')) return;   // My agenda prints from its own list
  const h = document.querySelector('.hz-day');
  if (!h || !h.getClientRects().length) return;
  const key = hzKey(h), zk = hzZoomKey(key), vp = h.querySelector('.hz-vp');
  printHz = { root: h.parentElement, key, zk, had: zk in HZ.zoom, zoom: HZ.zoom[zk], left: HZ.left[key], sx: vp.scrollLeft, sy: scrollY, w: h.style.width };
  h.style.width = PRINT_HZ_W + 'px';
  h.classList.add('hz-printing');
  hzZoom(printHz.root, 'fit');
});
window.addEventListener('afterprint', () => {
  if (!printHz) return;
  const q = printHz; printHz = null;
  const h = q.root.querySelector('.hz-day');
  if (!h) return;
  h.style.width = q.w;
  h.classList.remove('hz-printing');
  if (q.had) HZ.zoom[q.zk] = q.zoom; else delete HZ.zoom[q.zk];
  hzDraw(q.root, q.left);
  const vp = h.querySelector('.hz-vp');
  if (vp) vp.scrollLeft = q.sx;
  window.scrollTo({ top: q.sy, behavior: 'instant' });
});

// ---------- streams filter menu ----------
const filterBtn = document.getElementById('filterBtn');
const filterPanel = document.getElementById('filterPanel');
function setFilterOpen(open){
  if (open) tbCompact(false);
  filterPanel.hidden = !open;
  filterBtn.setAttribute('aria-expanded', open);
  if (!open) filterUnhold();
  // Opened from the top of the page on a phone, the menu would hang below the screen.
  if (open && filterPanel.getBoundingClientRect().bottom > window.innerHeight)
    window.scrollTo({ top: programTop(), behavior: 'instant' });
}
filterBtn.addEventListener('click', () => setFilterOpen(filterPanel.hidden));
document.addEventListener('click', e => {
  // composedPath still holds chips that a re-render has since replaced
  if (!filterPanel.hidden && !e.composedPath().includes(document.getElementById('filterMenu'))) setFilterOpen(false);
});
document.getElementById('filterAll').addEventListener('click', selectAllStreams);
document.getElementById('filterNone').addEventListener('click', () => {
  filterGo(() => setViewCats(new Set()));
});
function resetFilters(){
  filterGo(() => {
    if (state.scope !== 'agenda') state.group = null;
    setViewCats(new Set(Object.keys(DATA.cats)));
    clearSearch();
  }, rerender);
}
document.getElementById('filterReset').addEventListener('click', () => { resetFilters(); toast('Filters reset'); });
// the empty program's way out: the button goes with the note, so the focus moves to the search box
document.addEventListener('click', e => {
  if (!e.target.closest('#emptyNote [data-reset-filters]')) return;
  resetFilters();
  qEl.focus({ preventScroll: true });
});

// ---------- participants ----------
// Every speaker and convener, grouped by the institution the build worked out
// for their affiliation (AFF), or listed by first or last name under letter
// headings. One person may be listed with a title on one talk and without it on
// another, so people are matched without titles.
const NO_AFF = 'Affiliation not listed';
const HONORIFIC = /^(?:dr|prof(?:essor)?|a\/prof|assoc\.? prof\.?|mr|mrs|ms|miss)\.? +/;
function personKey(n){ return norm(n).trim().replace(HONORIFIC, '').replace(/[^a-z0-9]+/g, ''); }
function groupLabel(g){ return g ? AFF.groups[g][0] : NO_AFF; }
function groupAliases(g){ return g ? AFF.groups[g][1].split(',').map(x => norm(x).trim()).filter(Boolean) : []; }

// Names for sorting. Titles and asides in brackets are dropped; the last name
// keeps the particles before it ("de Sterke", "Van Schalkwyk", "Di Fronzo",
// "Wylie-van Eerd"). A lower-case particle is passed over when filing, as Dutch
// and German directories do ("de Sterke" files under S); a capitalised one
// files under itself ("Van Schalkwyk" under V, "Di Fronzo" under D).
const NAME_TITLES = /^(?:(?:dr|prof(?:essor)?|a\/prof|assoc(?:iate)?\.? prof(?:essor)?|emeritus prof(?:essor)?|mr|mrs|ms|miss|mx|sir|dame)\.?\s+)+/i;
const NAME_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'delle', 'dalle', 'degli', 'dei', 'di', 'da', 'das', 'dos', 'du', 'le', 'la', 'les', 'ten', 'ter', 'al', 'el', 'bin', 'ibn', 'st', 'st.']);
const PP_COLLATE = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
function sortKey(s){ return fold(s).replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim(); }
function initialOf(key){ return /^[a-z]/.test(key) ? key[0].toUpperCase() : '#'; }
function nameParts(name){
  let bare = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  bare = bare.replace(NAME_TITLES, '').replace(/,?\s+(?:jr|sr|ii|iii|iv)\.?$/i, '').trim() || name.trim();
  const w = bare.split(' ');
  let i = w.length - 1;
  while (i > 1 && NAME_PARTICLES.has(w[i - 1].toLowerCase())) i--;
  if (i === w.length - 1 && i > 1 && /-(?:van|von|de|der|den|di|da|le|la)$/i.test(w[i - 1])) i--;
  const last = w.slice(i).join(' '), given = w.slice(0, i).join(' ');
  const file = last.replace(/^(?:(?:van|von|der|den|de|del|della|di|da|das|dos|du|le|la|ten|ter)\s+)+(?=\S)/, '');
  const lastKey = sortKey(file + ' ' + given), firstKey = sortKey(bare);
  return { bare, given, last, lastKey, firstKey, lastL: initialOf(lastKey), firstL: initialOf(firstKey) };
}

let _people = null;
function peopleIndex(){
  if (_people) return _people;
  const byKey = new Map();
  const person = name => {
    const k = personKey(name) || norm(name);
    let p = byKey.get(k);
    if (!p){ p = { names: new Map(), affs: new Map(), groups: new Map(), roles: [] }; byKey.set(k, p); }
    p.names.set(name, (p.names.get(name) || 0) + 1);
    return p;
  };
  DATA.days.forEach((d, di) => d.slots.forEach(s => {
    for (const n of s.conv || []){
      const p = person(n);
      if (!p.roles.some(r => r.s === s && !r.t)) p.roles.push({ di, d, s, t: null, start: s.start });
    }
    for (const t of s.talks) for (const sp of t.sp){
      // an organisation listed as the speaker ("ANZOS", affiliation "ANZOS") stays on
      // the talk but is not a participant
      if (sp.n === sp.a && /^[A-Z0-9&]{2,}$/.test(sp.n)) continue;
      const p = person(sp.n);
      if (!p.roles.some(r => r.t === t)) p.roles.push({ di, d, s, t, start: t.s });
      if (!sp.a) continue;
      p.affs.set(sp.a, (p.affs.get(sp.a) || 0) + 1);
      const g = AFF.map[sp.a];
      if (g) p.groups.set(g, (p.groups.get(g) || 0) + 1);
    }
  }));
  // Most used wins; a stable sort keeps the first seen on a tie.
  const top = m => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  const people = [];
  for (const p of byKey.values()){
    p.name = [...p.names.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
    p.np = nameParts(p.name);
    p.g = top(p.groups)?.[0] || '';
    p.roles.sort((a, b) => a.di - b.di || a.start.localeCompare(b.start));
    p.cats = new Set(p.roles.map(r => r.s.cat));
    const groupWords = [...p.groups.keys()].map(g => AFF.groups[g].join(' '));
    p.hay = norm([...p.names.keys(), ...p.affs.keys(), ...groupWords].join(' '));
    people.push(p);
  }
  people.sort((a, b) => PP_COLLATE.compare(a.np.lastKey, b.np.lastKey));
  people.forEach((p, i) => p.i = i);
  const groups = new Map();
  for (const p of people){
    if (!groups.has(p.g)) groups.set(p.g, { g: p.g, label: groupLabel(p.g), people: [] });
    groups.get(p.g).people.push(p);
  }
  // Institutions A–Z; people with none listed come last.
  for (const grp of groups.values()){ grp.key = sortKey(grp.label); grp.letter = initialOf(grp.key); }
  const order = [...groups.values()].sort((a, b) => (a.g === '') - (b.g === '') || PP_COLLATE.compare(a.key, b.key));
  return (_people = { people, groups: order });
}

// A query that is exactly an institution's alias ("unsw", "sydney uni") or its
// full name of two or more words ("monash university") lists that institution;
// anything else, a single plain word included, matches every word in names and
// affiliations. A one-word name is never taken as an alias, so a common word
// that happens to be a group label cannot narrow the search.
function aliasGroupFor(q){
  const nq = norm(q.replace(/"/g, '')).trim();
  if (!nq) return null;
  for (const g of Object.keys(AFF.groups)){
    if (groupAliases(g).includes(nq)) return g;
    const label = norm(AFF.groups[g][0]).trim();
    if (label === nq && /\s/.test(label)) return g;
  }
  return null;
}

function roleHtml(p, r){
  const saved = state.starred.has(r.t ? r.t.id : r.s.id);
  const what = r.t ? esc(r.t.t) : 'Convener of ' + esc(r.s.title);
  return `<li><button type="button" class="pp-role${r.t ? '' : ' pp-conv'}" data-pi="${p.i}" data-session-detail="${r.s.id}" data-talk-detail="${r.t ? r.t.id : ''}"><span class="pp-when">${esc(r.d.label)}, ${r.start}${saved ? ' <span class="pp-star">★ in my agenda</span>' : ''}</span><span class="pp-what">${what}</span></button></li>`;
}

function nameHtml(p, q){
  // By last name, the given names step back so the filing name stands out.
  const at = state.psort === 'last' ? p.name.lastIndexOf(p.np.last) : -1;
  if (at <= 0) return hlWith(p.name, q);
  return `<span class="pp-given">${hlWith(p.name.slice(0, at), q)}</span>${hlWith(p.name.slice(at), q)}`;
}

function personHtml(p, label, named){
  // Show the affiliation as written when it says more than the group label.
  const key = s => norm(s).replace(/^the /, '').replace(/ \([a-z]{2}\)$/, '');
  const raw = [...p.affs.keys()].filter(a => !key(label).includes(key(a)));
  const q = state.pq;
  // In a list by name, each person carries their institution under the name;
  // an affiliation that only adds to the label's start ("Sage University,
  // Indore") stands in for it.
  let aff = '';
  if (named && p.g && raw.length && raw.every(a => key(a).startsWith(key(label)))){
    aff = `<div class="pp-affl">${hlWith(raw.join('; '), q)}</div>`;
    raw.length = 0;
  } else if (named) aff = p.g ? `<div class="pp-affl">${hlWith(label, q)}</div>` : raw.length ? '' : `<div class="pp-affl pp-nil">${NO_AFF}</div>`;
  return `<li class="pp-person" id="ppp${p.i}" tabindex="-1"><div class="pp-name">${nameHtml(p, q)}</div>` + aff +
    (raw.length ? `<div class="pp-raw" title="${esc(raw.join('; '))}">${hlWith(raw.join('; '), q)}</div>` : '') +
    `<ul class="pp-roles">${p.roles.map(r => roleHtml(p, r)).join('')}</ul></li>`;
}

function paintPeopleControls(matching, cat){
  for (const b of document.querySelectorAll('[data-psort]')) b.setAttribute('aria-pressed', b.dataset.psort === state.psort);
  // Category counts follow the search: people with any role in that category.
  const counts = {};
  for (const p of matching) for (const c of p.cats) counts[c] = (counts[c] || 0) + 1;
  const sel = document.getElementById('peopleCat');
  // categories nobody in the list is in are left out (the chosen one stays)
  sel.innerHTML = `<option value="">All (${matching.length})</option>` + Object.entries(DATA.cats).filter(([k]) => counts[k] || k === cat).map(([k, label]) =>
    `<option value="${k}">${esc(label)} (${counts[k] || 0})</option>`).join('');
  sel.value = cat;
  sel.classList.toggle('pp-on', Boolean(cat));
}

// Detached cache for #people (LRU of 2 + live-in-DOM fast path): when returning to
// Participants with unchanged pq, pcat, psort, width/rem, font/text and viewGen, reuse
// the already-rendered DOM instead of rebuilding #peopleList and #peopleRail.
const PP_CACHE_MAX = 2, ppCache = new Map();
let ppLive = null;
function ppCacheKey(){
  const cat = Object.hasOwn(DATA.cats, state.pcat) ? state.pcat : '';
  const de = document.documentElement.dataset;
  return [state.pq, cat, state.psort, innerWidth, remPx(), de.font || '', de.text || '', viewGen].join('|');
}

function renderPeople(){
  renderPeople.lastHit = false;
  const el = document.getElementById('peopleList'), key = ppCacheKey();
  const rl = document.getElementById('resultLine'), sel = document.getElementById('peopleCat');
  if (ppLive && ppLive.key === key && el.firstElementChild === ppLive.first){
    rl.innerHTML = ppLive.rlHtml;
    rl.parentElement.classList.remove('rl-quiet');
    if (PP.rest.length) ppMore(60);
    renderPeople.lastHit = true;
    return;
  }
  if (ppLive && el.firstElementChild === ppLive.first && el.childNodes.length){
    PP.gen++;
    const frag = document.createDocumentFragment();
    frag.append(...el.childNodes);
    ppCache.delete(ppLive.key);
    ppCache.set(ppLive.key, {
      frag, rest: PP.rest, rlHtml: ppLive.rlHtml, rail: ppLive.rail, railLabels: ppLive.railLabels,
      catHtml: ppLive.catHtml, catVal: ppLive.catVal, catOn: ppLive.catOn,
    });
    while (ppCache.size > PP_CACHE_MAX) ppCache.delete(ppCache.keys().next().value);
    ppLive = null;
  }
  const hit = ppCache.get(key);
  if (hit){
    ppCache.delete(key);
    el.replaceChildren(hit.frag);
    PP.rest = hit.rest; PP.gen++;
    for (const b of document.querySelectorAll('[data-psort]')) b.setAttribute('aria-pressed', b.dataset.psort === state.psort);
    sel.innerHTML = hit.catHtml; sel.value = hit.catVal; sel.classList.toggle('pp-on', hit.catOn);
    renderRail(hit.rail, hit.railLabels);
    rl.innerHTML = hit.rlHtml;
    rl.parentElement.classList.remove('rl-quiet');
    if (PP.rest.length) ppMore(60);
    ppLive = {
      key, first: el.firstElementChild, rlHtml: hit.rlHtml, rail: hit.rail, railLabels: hit.railLabels,
      catHtml: hit.catHtml, catVal: hit.catVal, catOn: hit.catOn,
    };
    renderPeople.lastHit = true;
    return;
  }
  const { people, groups } = peopleIndex();
  const q = state.pq;
  const alias = aliasGroupFor(q);
  const terms = termsOf(q);
  const fullName = alias ? norm(groupLabel(alias)).replace(/^the /, '').replace(/ \(.*\)$/, '').trim() : '';
  const byQuery = alias ? p => p.groups.has(alias) || (fullName.length > 6 && p.hay.includes(fullName))
    : terms.length ? p => terms.every(t => shortAlias(t) ? [...ALIAS.get(t)].some(g => p.groups.has(g)) : p.hay.includes(t)) : () => true;
  const cat = Object.hasOwn(DATA.cats, state.pcat) ? state.pcat : '';
  const shown = cat ? p => byQuery(p) && p.cats.has(cat) : byQuery;
  paintPeopleControls(people.filter(byQuery), cat);
  // The alphabet rail: letter -> the section it jumps to and what it lists.
  const rail = new Map();
  const toRail = (L, anchor, item) => {
    let r = rail.get(L);
    if (!r) rail.set(L, r = { id: anchor, items: [] });
    r.items.push(item);
  };
  const plural = (n, one, many) => n === 1 ? one : many;
  // Sections off screen are not laid out until they come near it (content-visibility in
  // the CSS); each starts at a guess of its height, from its cards and the columns: its
  // heading, then each row of cards as tall as its tallest (a card about 52px and 63px a
  // role, 18px more with its affiliation; a row of several a little more, as the longest
  // titles there wrap). Close guesses keep a jump down the list (the A–Z rail) on target
  // as the sections it passes are drawn.
  const pw = el.clientWidth || document.getElementById('main').clientWidth - 70;
  const cols = Math.max(1, Math.floor(pw / 290));
  const card = (p, named) => 52 + (named ? 18 : 0) + 63 * p.roles.length;
  const guess = (list, named) => {
    let h = 46;
    for (let i = 0; i < list.length; i += cols) h += list.slice(i, i + cols).reduce((m, p) => Math.max(m, card(p, named)), 0) + (cols > 1 ? 12 : 0);
    return Math.round(h);
  };
  // (each section's markup is made when it goes in: ppMore)
  const parts = [], part = (list, named, make) => { const h = guess(list, named); parts.push({ n: list.length, h, html: () => make(`style="contain-intrinsic-size:auto ${h}px"`) }); };
  let nPeople = 0, nGroups = 0, nNone = 0;
  if (state.psort === 'aff'){
    groups.forEach((grp, gi) => {
      const list = grp.people.filter(shown);
      if (!list.length) return;
      nPeople += list.length;
      if (grp.g) nGroups++; else nNone = list.length;
      const n = list.length === grp.people.length ? `${list.length}` : `${list.length} of ${grp.people.length}`;
      if (grp.g) toRail(grp.letter, `ppg${gi}`, { label: grp.label, n: list.length, id: `ppg${gi}` });
      part(list, false, st => `<section class="pp-group${grp.g ? '' : ' pp-none'}" aria-labelledby="ppg${gi}" ${st}><h3 class="pp-aff" id="ppg${gi}" tabindex="-1"><span>${hlWith(grp.label, q)}</span><span class="pp-n">${n} ${plural(grp.people.length, 'person', 'people')}</span></h3><ul class="pp-people">${list.map(p => personHtml(p, grp.label, false)).join('')}</ul></section>`);
    });
  } else {
    const byFirst = state.psort === 'first';
    const letterOf = p => byFirst ? p.np.firstL : p.np.lastL;
    const list = people.filter(shown);
    if (byFirst) list.sort((a, b) => PP_COLLATE.compare(a.np.firstKey, b.np.firstKey) || PP_COLLATE.compare(a.np.lastKey, b.np.lastKey));
    list.sort((a, b) => (letterOf(a) === '#') - (letterOf(b) === '#'));
    const inGroups = new Set();
    for (const p of list){ if (p.g) inGroups.add(p.g); else nNone++; }
    nPeople = list.length; nGroups = inGroups.size;
    let cur = null, run = [];
    const flush = () => {
      if (!run.length) return;
      const id = 'ppl-' + (cur === '#' ? 'num' : cur), L = cur, those = run;
      part(those, true, st => `<section class="pp-letter" aria-labelledby="${id}" ${st}><h3 class="pp-aff pp-lh" id="${id}" tabindex="-1"><span>${L}</span><span class="pp-n">${those.length} ${plural(those.length, 'person', 'people')}</span></h3><ul class="pp-people">${those.map(p => personHtml(p, groupLabel(p.g), true)).join('')}</ul></section>`);
    };
    for (const p of list){
      const L = letterOf(p);
      if (L !== cur){ flush(); cur = L; run = []; }
      run.push(p);
      toRail(L, 'ppl-' + (L === '#' ? 'num' : L), {
        label: byFirst ? p.np.bare : p.np.last + (p.np.given ? ', ' + p.np.given : ''),
        sub: p.g ? groupLabel(p.g) : '', id: `ppp${p.i}`,
      });
    }
    flush();
  }
  const catName = cat ? DATA.cats[cat] : '';
  PP.rest = parts;
  if (parts.length){
    // the first screens' worth now; a stand-in of the rest's guessed height keeps the
    // page as long as it will be
    el.innerHTML = '<div class="pp-rest" aria-hidden="true"></div>';
    ppMore(60);
  } else el.innerHTML = `<div class="ag-empty"><h3>${q ? `No one${cat ? ' in ' + esc(catName) : ''} matches &ldquo;${esc(q)}&rdquo;` : `No one in ${esc(catName)}`}</h3>` +
    (q ? `<p>Search a name, an institution or a short form such as <i>unsw</i>, <i>anu</i> or <i>csiro</i>.</p><button type="button" class="toggle" data-people-clear>Clear search</button> ` : '') +
    (cat ? `<button type="button" class="toggle" data-people-allcats>Show all categories</button>` : '') + `</div>`;
  const railLabels = state.psort === 'aff' ? ['affiliation', 'affiliations'] : ['person', 'people'];
  renderRail(rail, railLabels);
  // Affiliations count institutions only; people with none listed are counted apart.
  const total = people.length, totalGroups = groups.filter(g => g.g).length;
  const filtered = nPeople !== total;
  const none = nNone ? `, <b>${nNone}</b> with no institution listed` : '';
  const where = (cat ? `, in <b>${esc(catName)}</b>` : '') + (alias ? `, at <b>${esc(groupLabel(alias))}</b>` : '');
  rl.innerHTML = filtered
    ? `<b>${nPeople}</b> of ${total} people, <b>${nGroups}</b> of ${totalGroups} affiliations` + none + where
    : `<b>${total}</b> speakers and conveners, <b>${totalGroups}</b> ${plural(totalGroups, 'affiliation', 'affiliations')}` + none;
  rl.parentElement.classList.remove('rl-quiet');
  ppLive = {
    key, first: el.firstElementChild, rlHtml: rl.innerHTML, rail, railLabels,
    catHtml: sel.innerHTML, catVal: cat, catOn: !!cat,
  };
}

// The people list's sections go in a few at a time (renderPeople puts in the first
// screens' worth): `n` more people now, the next lot after the next frame; ppMore(Infinity)
// puts in all the rest at once (a jump or a link to someone not in yet).
const PP = { rest: [], gen: 0 };
function ppMore(n){
  const g = ++PP.gen, ph = document.querySelector('#peopleList > .pp-rest');
  if (!ph){ PP.rest = []; return; }   // (a list since drawn without it)
  let html = '';
  for (let k = 0; PP.rest.length && k < n;){ const pt = PP.rest.shift(); html += pt.html(); k += pt.n; }
  ph.insertAdjacentHTML('beforebegin', html);
  if (!PP.rest.length){ ph.remove(); return; }
  ph.style.height = PP.rest.reduce((h, pt) => h + pt.h + 18, 0) + 'px';
  requestAnimationFrame(() => setTimeout(() => { if (g === PP.gen) ppMore(120); }, 0));
}
// Scroll a heading or person to just below the sticky toolbar.
function ppJump(id, smooth, focus, done){
  if (!document.getElementById(id) && PP.rest.length) ppMore(Infinity);
  const el = document.getElementById(id);
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - stickyWrap.getBoundingClientRect().height - 10;
  smooth = smooth && !motionReduced();
  const y0 = window.scrollY;
  window.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'instant' });
  if (focus) el.focus({ preventScroll: true });
  // (the sections passed on the way were drawn, so their real heights replaced guessed
  // ones: once there, put it in place again)
  if (smooth) scrollSettle(el, null, y0, () => { ppJump(id, false, false); if (done) done(); });
  else if (done) done();
}

// ---------- participants: alphabet rail ----------
// A–Z down the right edge: tap, click or drag along it to jump to a letter.
// With a mouse, hovering a letter opens a panel of that letter's affiliations
// (or names, in a list by name). Letters with nothing under them are dimmed.
const RAIL = {
  nav: document.getElementById('ppRail'), letters: document.getElementById('ppLetters'),
  panel: document.getElementById('ppPanel'), bubble: document.getElementById('ppBubble'),
  data: new Map(), unit: ['', ''], drag: null, closeT: 0, bubbleT: 0,
};
const railHover = matchMedia('(hover: hover) and (pointer: fine)');
function renderRail(rail, unit){
  RAIL.data = rail; RAIL.unit = unit;
  closeRailPanel();
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  if (rail.has('#')) letters.push('#');
  RAIL.nav.hidden = rail.size < 2;
  RAIL.nav.parentElement.classList.toggle('pp-norail', RAIL.nav.hidden);
  RAIL.nav.firstElementChild.style.setProperty('--n', letters.length);
  let tab = true;
  RAIL.letters.innerHTML = letters.map(L => {
    const r = rail.get(L);
    const n = r ? r.items.length : 0;
    const label = r ? `${L}, ${n} ${n === 1 ? unit[0] : unit[1]}` : `${L}, none`;
    const ti = r && tab ? (tab = false, 0) : -1;
    return `<li><button type="button" data-l="${L}" tabindex="${ti}" aria-label="${label}"${r ? '' : ' aria-disabled="true"'}>${L}</button></li>`;
  }).join('');
}
function railButtons(){ return [...RAIL.letters.querySelectorAll('button[data-l]')]; }
// The letter under a point; over a dimmed letter, the nearest one with entries (next first).
function railLetterAt(y){
  const bs = railButtons();
  let i = bs.findIndex(b => b.getBoundingClientRect().bottom > y);
  if (i < 0) i = bs.length - 1;
  for (let d = 0; d < bs.length; d++){
    for (const j of [i + d, i - d]){
      if (bs[j] && bs[j].getAttribute('aria-disabled') !== 'true') return bs[j];
    }
  }
  return null;
}
function railJump(L, smooth, flash = true){
  const r = RAIL.data.get(L);
  if (r) ppJump(r.id, smooth, false, flash ? () => railFlash(L) : null);
}
// The headings a letter stands for (its affiliations, or its one heading in a list by
// name) light up briefly where the jump lands; with reduced motion they stay lit a moment
// and go, with no fade.
function railFlash(L){
  const r = RAIL.data.get(L);
  if (!r) return;
  const ids = new Set([r.id, ...r.items.map(it => it.id).filter(Boolean)]);
  const still = motionReduced();
  for (const id of ids){
    const el = document.getElementById(id);
    if (!el || !el.classList.contains('pp-aff')) continue;
    el.classList.remove('pp-flash', 'pp-flash-still');
    clearTimeout(el._ppFlashT);
    if (still){
      el.classList.add('pp-flash-still');
      el._ppFlashT = setTimeout(() => el.classList.remove('pp-flash-still'), 900);
    } else {
      void el.offsetWidth;   // (restart it if the same letter is picked again)
      el.classList.add('pp-flash');
      el.addEventListener('animationend', () => el.classList.remove('pp-flash'), { once: true });
    }
  }
}
function showRailBubble(L){
  clearTimeout(RAIL.bubbleT);
  RAIL.bubble.textContent = L;
  RAIL.bubble.hidden = false;
}
function hideRailBubble(delay){
  clearTimeout(RAIL.bubbleT);
  RAIL.bubbleT = setTimeout(() => { RAIL.bubble.hidden = true; }, delay);
}
function openRailPanel(btn){
  const L = btn.dataset.l, r = RAIL.data.get(L);
  if (!r) return;
  clearTimeout(RAIL.closeT);
  for (const b of railButtons()) b.classList.toggle('pp-hot', b === btn);
  const n = r.items.length;
  RAIL.panel.innerHTML = `<div class="pp-ph">${esc(L)} <small>${n} ${n === 1 ? RAIL.unit[0] : RAIL.unit[1]}</small></div>` +
    r.items.map(it => `<button type="button" class="pp-pi" data-jump="${it.id}"><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.n ? `<b>${it.n}</b>` : ''}</button>`).join('');
  RAIL.panel.hidden = false;
  RAIL.panel.scrollTop = 0;
  // Beside the letter, kept inside the space below the toolbar.
  const box = RAIL.panel.parentElement.getBoundingClientRect(), b = btn.getBoundingClientRect();
  const h = RAIL.panel.offsetHeight, minTop = stickyWrap.getBoundingClientRect().bottom + 8;
  const top = Math.max(minTop, Math.min(b.top + b.height / 2 - h / 2, window.innerHeight - h - 8));
  RAIL.panel.style.top = (top - box.top) + 'px';
}
function closeRailPanel(){
  clearTimeout(RAIL.closeT);
  RAIL.panel.hidden = true;
  for (const b of RAIL.letters.querySelectorAll('.pp-hot')) b.classList.remove('pp-hot');
}
RAIL.letters.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || RAIL.drag || !railHover.matches) return;
  const b = e.target.closest('button[data-l]');
  if (!b) return;
  if (b.getAttribute('aria-disabled') !== 'true') openRailPanel(b);
  else { clearTimeout(RAIL.closeT); RAIL.closeT = setTimeout(closeRailPanel, 90); } // a dimmed letter has no panel
});
RAIL.nav.firstElementChild.addEventListener('pointerleave', e => {
  if (e.pointerType === 'mouse') RAIL.closeT = setTimeout(closeRailPanel, 280);
});
RAIL.nav.firstElementChild.addEventListener('pointerenter', () => clearTimeout(RAIL.closeT));
RAIL.letters.addEventListener('pointerdown', e => {
  const b = e.target.closest('button[data-l]');
  if (!b || e.button > 0) return;
  e.preventDefault();
  try { RAIL.letters.setPointerCapture(e.pointerId); } catch (err) {}
  closeRailPanel();
  RAIL.drag = { id: e.pointerId, y: e.clientY, moved: false, L: null, touch: e.pointerType !== 'mouse', start: b };
  const on = b.getAttribute('aria-disabled') !== 'true';
  if (RAIL.drag.touch && on) showRailBubble(b.dataset.l);
});
RAIL.letters.addEventListener('pointermove', e => {
  const d = RAIL.drag;
  if (!d || d.id !== e.pointerId) return;
  if (!d.moved && Math.abs(e.clientY - d.y) < 6) return;
  d.moved = true;
  const b = railLetterAt(e.clientY);
  if (!b || b.dataset.l === d.L) return;
  d.L = b.dataset.l;
  for (const x of railButtons()) x.classList.toggle('pp-hot', x === b);
  showRailBubble(d.L);
  railJump(d.L, false, false);
});
function endRailDrag(e){
  const d = RAIL.drag;
  if (!d || d.id !== e.pointerId) return;
  RAIL.drag = null;
  for (const x of RAIL.letters.querySelectorAll('.pp-hot')) x.classList.remove('pp-hot');
  if (e.type === 'pointerup' && !d.moved && d.start.getAttribute('aria-disabled') !== 'true') railJump(d.start.dataset.l, true);
  else if (d.moved && d.L) railFlash(d.L);
  hideRailBubble(d.touch ? 450 : 250);
}
RAIL.letters.addEventListener('pointerup', endRailDrag);
RAIL.letters.addEventListener('pointercancel', endRailDrag);
// Keyboard: one tab stop; arrows move along the letters, Enter jumps.
RAIL.letters.addEventListener('click', e => {
  const b = e.target.closest('button[data-l]');
  if (b && e.detail === 0 && b.getAttribute('aria-disabled') !== 'true') railJump(b.dataset.l, true);
});
RAIL.letters.addEventListener('keydown', e => {
  const on = railButtons().filter(b => b.getAttribute('aria-disabled') !== 'true');
  const i = on.indexOf(document.activeElement);
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: on.length - 1 }[e.key];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  const b = on[Math.max(0, Math.min(on.length - 1, to))];
  for (const x of on) x.tabIndex = x === b ? 0 : -1;
  b.focus();
});
RAIL.panel.addEventListener('keydown', e => { if (e.key === 'Escape') closeRailPanel(); });

document.getElementById('peopleSort').addEventListener('click', e => {
  const b = e.target.closest('[data-psort]');
  if (!b || b.dataset.psort === state.psort) return;
  state.psort = b.dataset.psort;
  rerender();
  if (window.scrollY > programTop()) scrollToProgramTop();
});
document.getElementById('peopleCat').addEventListener('change', e => {
  state.pcat = e.target.value;
  rerender();
  if (window.scrollY > programTop()) scrollToProgramTop();
});
document.getElementById('people').addEventListener('click', e => {
  if (e.target.closest('[data-people-clear]')){ clearSearch('pq'); rerender(); qEl.focus(); return; }
  if (e.target.closest('[data-people-allcats]')){ state.pcat = ''; rerender(); return; }
  const go = e.target.closest('[data-jump]');
  if (go){ closeRailPanel(); ppJump(go.dataset.jump, true, true); }
});

// ---------- congress events ----------
// "Congress events" links (footer) open the program with only that stream shown.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-show-stream]');
  if (!b) return;
  e.preventDefault();
  state.day = 'all';
  clearSearch('q');
  state.group = null;
  state.cats = new Set([b.dataset.showStream]);
  renderChips();
  if (state.scope !== 'program') showView(state.layout, 'program'); else rerender();
  scrollToProgramTop();
  document.querySelector('#daytabs [aria-pressed="true"]')?.focus({ preventScroll: true });
});

// ---------- live "now" ----------
// ?now=2026-12-08T11:40 (AEDT) pins the clock, for previews and testing.
const NOW_OVERRIDE = (() => {
  const m = /[?&]now=([^&#]+)/.exec(location.search);
  if (!m) return null;
  let v = decodeURIComponent(m[1]).replace(' ', 'T');
  if (/^\d{4}-\d\d-\d\d$/.test(v)) v += 'T09:00';
  if (!/(z|[+-]\d\d:?\d\d)$/i.test(v)) v += '+11:00';
  const d = new Date(v);
  return isNaN(d) ? null : d;
})();
function aedtNow(){
  // The congress runs entirely in Australian Eastern Daylight Time (UTC+11).
  const d = new Date((NOW_OVERRIDE || new Date()).getTime() + 11 * 3600e3);
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function todayIdx(){ const n = aedtNow(); return DATA.days.findIndex(d => d.date === n.date); }
function fmtMins(m){ return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'; }

// What is on now among items in time order (My agenda's, or the program's sessions as
// items) and what starts next: the items at the next start time today, or with `ahead`
// the next start time from now on, whichever day it falls on.
function nowNextOf(items, ahead){
  const n = aedtNow();
  const today = items.filter(it => it.d.date === n.date);
  const current = today.filter(it => toMin(it.start) <= n.min && n.min < toMin(it.end));
  const first = (ahead ? items : today).find(it => it.d.date > n.date || (it.d.date === n.date && toMin(it.start) > n.min));
  const next = first ? items.filter(it => it.d === first.d && it.start === first.start) : [];
  return { n, current, next };
}
// One row of Now and Next (My agenda's block, the header's panel): its label, the item
// (which opens its details) and when. A saved session names the saved talk in it that is
// on now, or comes next (on a later day, the first of them).
function unStarred(it, n){
  const later = it.d.date > n.date, t = (it.inner || []).find(t => later || toMin(t.e) > n.min);
  if (!t) return '';
  const on = !later && toMin(t.s) <= n.min, word = it.s.cat === 'poster' ? 'Poster' : 'Talk';
  return ` <span class="un-in" data-tid="${t.id}"><span class="un-tk">${word} ${on ? 'now' : t.s}</span> <button class="linkish" data-session-detail="${it.s.id}" data-talk-detail="${t.id}">${esc(t.t)}</button>${on ? ` <span class="un-when">until ${t.e}</span>` : ''}</span>`;
}
function unRow(label, it, when, n, k = '', more = '', inner = true){
  return `<div ${itemIdAttrs(it)}><span class="un-k${label === 'Now' ? ' is-now' : ''}${k}">${label}</span>${more}<button class="linkish" ${calendarDetailAttrs(it)}>${esc(itemTitle(it))}</button> <span class="un-when">${when}</span>${inner ? unStarred(it, n) : ''}</div>`;
}
const unIn = (it, n) => `${it.start}<span class="un-soon">, in ${fmtMins(toMin(it.start) - n.min)}</span>`;
function upNextHtml(items){
  const { n, current, next } = nowNextOf(items);
  if (!current.length && !next.length) return '';
  return `<div class="up-next" id="upNext">` +
    current.map(it => unRow('Now', it, `until ${it.end}`, n)).join('') +
    next.map(it => unRow('Next', it, unIn(it, n), n)).join('') + `</div>`;
}

// ---------- Now and next (the header's right) ----------
// Before and during the congress the panel shows My agenda or the whole program, picked
// with My agenda | Everything (kept on the device as aip2026-hero-src; never picked, My
// agenda when anything is saved). During it: what is on now and what starts next. Before
// it: the countdown, then the first saved items, or the congress's opening sessions, each
// with its day and time. My agenda with nothing saved says so, with Build my agenda.
// After it: the finished note alone. Each row opens its details, as in My agenda's Up
// next; a longer list ends in "+N", which opens the program there.
// Both sources are drawn, one over the other, and the one not picked is hidden: the panel
// is as tall as the taller, so the switch never moves the page.
// A shared agenda (#agenda=…) is only a banner until merged: the panel stays the viewer's own.
const HN_MAX = 2;   // rows per group: a phone's panel stays within four rows
const HN_FIRST = { plenary: 0, events: 1, social: 2 };   // what everyone is at comes first
function programItems(){
  return programItems.all || (programItems.all = DATA.days.flatMap((d, di) => d.slots.map(s => ({ kind: 'session', di, d, s, t: null, start: s.start, end: s.end }))));
}
const weekday = d => d.label.split(' ')[0];
// the panel's source: the one picked, else My agenda when anything is saved
function heroSrc(){ return state.heroSrc || (state.starred.size > 0 ? 'agenda' : 'all'); }
// the panel shows the viewer's own saved items now (My agenda's Up next then stands aside)
function heroFromAgenda(){ return todayIdx() >= 0 && heroSrc() === 'agenda' && state.starred.size > 0; }
function heroNowHtml(){
  const n = aedtNow(), ti = todayIdx(), whens = [];
  if (n.date > DATA.days[DATA.days.length - 1].date) return { name: '', html: '', whens };
  // (each time is written as a mark, filled in when painted: what the panel shows, less
  // its times, tells a new minute from a change)
  const w = s => (whens.push(s), '\u0001' + (whens.length - 1) + '\u0002');
  // a group's rows: at most max, the rest as "+N" in the label column, which opens the
  // program at the first of them (before the congress the rest spread over days: its
  // label names where they start)
  const group = (label, list, when, sort, max = HN_MAX) => {
    const all = sort ? [...list].sort((a, b) => (HN_FIRST[a.s.cat] ?? 9) - (HN_FIRST[b.s.cat] ?? 9)) : list;
    const shown = all.length > max ? all.slice(0, max) : all, rest = all.slice(shown.length);
    return shown.map((it, i) => {
      const where = !rest.length ? '' : label === 'Now' ? 'on now' : ti < 0 ? `from ${rest[0].d.label}, ${rest[0].start}` : 'at ' + rest[0].start;
      const more = i === 1 && rest.length ? `<button type="button" class="linkish hn-more" data-hn-more="${rest[0].di}" data-jump="${rest[0].s.id}" aria-label="${rest.length} more ${where}: show them in the program" title="${rest.length} more: show them in the program">+${rest.length}</button>` : '';
      return unRow(label, it, w(when(it)), n, i ? ' un-rep' : '', more, ti >= 0);
    }).join('');
  };
  const plate = rows => rows ? `<div class="up-next hn-plate">${rows}</div>` : '';
  const mine = agendaItems();
  // (which one is picked is set as it is drawn, heroPanes: the other is drawn for its height
  // only, out of reach and out of the reading)
  const pane = (k, body) => `<div class="hn-pane" data-hn-pane="${k}">${body}</div>`;
  const empty = `<p class="hn-empty">Nothing saved yet. <button type="button" class="linkish" data-build>Build my agenda</button></p>`;
  if (ti < 0){
    // its day and time ("Sun 6 Dec, 15:00"; a narrow panel leaves out the month)
    // (the narrowest panel puts the time under the day, leaving the title the room)
    const when = it => `<span class="un-d">${dayShort(it.d)}<span class="un-mo"> ${it.d.label.split(' ').pop()}</span>,</span> ${it.start}`;
    // the opening: registration, then the first sessions (not the breaks between them)
    const opening = programItems().filter((it, i, a) => it.s.cat !== 'social' || a.findIndex(x => x.s.cat === 'social') === i).slice(0, 3);
    return { name: 'Coming up', sw: true, whens,
      html: pane('agenda', mine.length ? plate(group('Next', mine, when, false, 3)) : empty)
        + pane('all', plate(group('Next', opening, when, false, 3))) };
  }
  // what is on now and next, from My agenda (all of the program once it has nothing more)
  // or the whole program
  const nowNext = fromMine => {
    let list = fromMine ? mine : programItems(), note = '';
    let { current, next } = nowNextOf(list, true);
    if (fromMine && !current.length && !next.length){
      note = 'Nothing more in My agenda. The whole program:';
      list = programItems();
      ({ current, next } = nowNextOf(list, true));
    }
    const everything = list !== mine;
    if (!current.length && !next.length) note = 'Nothing more on the program.';
    else if (!current.length && next[0].d.date !== n.date && !note)
      note = !fromMine ? 'Nothing more today.' : mine.some(it => it.d.date === n.date) ? 'Nothing more in My agenda today.' : 'Nothing in My agenda today.';
    const rows = group('Now', current, it => `until ${it.end}`, everything)
      + group('Next', next, it => it.d.date === n.date ? unIn(it, n) : weekday(it.d) + ' ' + it.start, everything);
    return (note ? `<p class="hn-note">${note}</p>` : '') + plate(rows);
  };
  return { name: 'Now and next', sw: true, whens,
    html: pane('agenda', mine.length ? nowNext(true) : empty) + pane('all', nowNext(false)) };
}
// Painted with the countdown (every 30 s, on a return to the tab, after each redraw) and
// on every change to My agenda. The times alone change from one minute to the next: then
// only they are written, so a focused row (or the details it opened) keeps its place.
// keep (a change to My agenda): what is below the header stays where it was, as the
// browser's own scroll anchoring does, which does not act at the very top of the page.
function paintHeroNow(keep, swap){
  const box = document.getElementById('heroNow');
  if (!box || !paintHeroNow.ready) return;
  const r = heroNowHtml();
  const src = heroSrc();
  const shape = (r.sw ? 's' : '') + '|' + r.html;
  const hero = keep && box._shape !== shape ? box.closest('header') : null, b0 = hero && hero.getBoundingClientRect().bottom;
  document.getElementById('heroNowName').textContent = r.name ? r.name + ': ' : '';
  box.classList.toggle('hn-on', !!r.html);
  const done = () => {
    heroSwitch(r.sw, src);
    if (box._src === src) return;
    // (the other source picked, nothing else changed: the rows go over to it and the
    // indicator slides; any other change is plain)
    if (swap && box._src && box._shape === shape) heroSwap(box, box._src, src);
    else heroPanes(box, src);
  };
  if (box._shape === shape){
    // (the times: in the order they were written)
    const whens = box.querySelectorAll('.hn-plate > div > .un-when');
    if (whens.length === r.whens.length) whens.forEach((el, i) => { if (el.innerHTML !== r.whens[i]) el.innerHTML = r.whens[i]; });
    done();
    return;
  }
  const moved = box._src !== src && swap && box._src && r.html && box._shape !== undefined;
  heroSwapEnd(box);
  const from = box._src;
  box._shape = shape;
  const html = r.html.replace(/\u0001(\d+)\u0002/g, (_, i) => r.whens[i]);
  const f = document.activeElement, mine = f && box.contains(f);
  const key = el => el.dataset.hnSrc || el.dataset.hnMore && 'more' + el.closest('.hn-plate > div')?.querySelector('.un-k')?.textContent
    || el.hasAttribute('data-build') && 'build' || (el.dataset.sessionDetail || '') + '/' + (el.dataset.talkDetail || '');
  const was = mine ? key(f) : null, trigger = dialogTrigger && box.contains(dialogTrigger) ? key(dialogTrigger) : null;
  document.getElementById('heroNowBody').innerHTML = html;
  // (the pane that was shown stays the one shown until the rows go over to the new one)
  heroPanes(box, moved ? from : src);
  heroSwitch(r.sw, src);
  // (only what can be reached: the switch and the source shown)
  const find = k => [...box.querySelectorAll('.hn-sw button, .hn-pane.is-on button')].find(b => key(b) === k);
  if (was) (find(was) || box.querySelector('button') || document.getElementById('heroWhen')).focus({ preventScroll: true });
  if (trigger) dialogTrigger = find(trigger) || dialogTrigger;
  if (moved && box._src !== src) heroSwap(box, from, src);
  if (hero){
    const d = hero.getBoundingClientRect().bottom - b0;
    if (Math.abs(d) >= 0.5) window.scrollBy({ top: d, behavior: 'instant' });
  }
}
// The switch is drawn once and kept (so its indicator can slide, the segmented switches'
// own mechanism, and focus stays on it); a change of source only sets which is pressed.
function heroSwitch(on, src){
  const sw = document.getElementById('heroNowSw');
  let g = sw.firstElementChild;
  if (!on){ if (g) sw.textContent = ''; return; }
  if (!g){
    sw.innerHTML = `<div class="hn-src" role="group" aria-label="Now and next from"><button type="button" data-hn-src="agenda">My agenda</button><button type="button" data-hn-src="all">Everything</button></div>`;
    g = sw.firstElementChild;
    for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.hnSrc === src));
    if (paintHeroNow.segs) segAdopt(g);
    return;
  }
  for (const b of g.children){
    const v = String(b.dataset.hnSrc === src);
    if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
  }
}
// The pane picked is the one shown and reachable; the other is drawn for its height only.
function heroPanes(box, src){
  box._src = src;
  for (const p of box.querySelectorAll('.hn-pane')){
    const on = p.dataset.hnPane === src;
    p.classList.toggle('is-on', on);
    p.toggleAttribute('inert', !on);
    if (on) p.removeAttribute('aria-hidden'); else p.setAttribute('aria-hidden', 'true');
  }
}
// The switch between My agenda and Everything, animated. The two lists lie one over the
// other; what is in both (the same session or talk) stays, and glides to its new row if
// that is lower or higher; the rest of the leaving list fades out and slides away from
// the button pressed, the rest of the other fades in sliding from it (Everything is the
// right button: the leaving rows go left, the others come from the right; back, the
// reverse). The plate's frame, the one of the list picked, grows or shrinks from the
// leaving one's size. Nothing here changes the panel's size (the body's height is held
// while the frames move). A switch made while one is on its way goes on from where
// everything shows: the sources are read from the page, not from where they were going.
// Reduced motion: at once. Speed: as the rest of the page.
const HN_OUT = 120, HN_IN = 170, HN_IN_DELAY = 60, HN_SLIDE = 14;
const hnUnits = p => [...p.querySelectorAll(':scope > .hn-note, :scope > .hn-empty, :scope > .hn-plate > div')];
const hnId = u => u.dataset.sid ? 's' + u.dataset.sid : u.dataset.tid ? 't' + u.dataset.tid : '';
function heroSwapEnd(box){
  box._hnGen = (box._hnGen || 0) + 1;
  const body = box.querySelector('.hn-body');
  if (!body || !body.classList.contains('hn-anim')) return;
  for (const el of body.querySelectorAll('.hn-pane, .hn-pane *')){
    if (el.getAnimations().length) for (const a of el.getAnimations()) a.cancel();
  }
  for (const el of body.querySelectorAll('[data-hn-hide]')){ el.style.removeProperty('opacity'); el.removeAttribute('data-hn-hide'); }
  for (const el of body.querySelectorAll('.hn-ghost')) el.classList.remove('hn-ghost');
  if (box._hnSize){ box._hnSize.cancel(); box._hnSize = null; }
  body.style.removeProperty('height');
  body.classList.remove('hn-anim');
}
function heroSwap(box, from, to){
  const body = box.querySelector('.hn-body');
  const O = body.querySelector(`.hn-pane[data-hn-pane="${from}"]`), I = body.querySelector(`.hn-pane[data-hn-pane="${to}"]`);
  if (!O || !I || motionReduced() || !body.animate){ heroSwapEnd(box); heroPanes(box, to); return; }
  const k = motionK(), dir = to === 'all' ? 1 : -1;
  const compact = PHONE_MQ.matches, fromHeight = body.getBoundingClientRect().height;
  const uO = hnUnits(O), uI = hnUnits(I), pO = O.querySelector(':scope > .hn-plate'), pI = I.querySelector(':scope > .hn-plate');
  // 1. what shows now (a unit being animated shows its own opacity and place; one at rest
  // in the pane shown shows as it is; one in the other pane does not show)
  const cur = new Map(), rect = new Map();
  for (const u of [...uO, ...uI, pO, pI]){
    if (!u) continue;
    const cs = getComputedStyle(u);
    cur.set(u, { op: parseFloat(cs.opacity), tf: cs.transform, anim: u.getAnimations().length > 0 });
    rect.set(u, u.getBoundingClientRect());
  }
  // 2. everything as it lies, no animation on it
  heroSwapEnd(box);
  const gen = box._hnGen;
  // (its height, not a least one: a pane whose plate starts at the other's size can be the
  // taller for a moment, a note above it counted; that overflow is only in the layout, as
  // the plate is moved up over the note by as much while its frame shrinks)
  body.style.height = fromHeight + 'px';
  body.classList.add('hn-anim');
  heroPanes(box, to);
  const lay = new Map();
  for (const u of [...uO, ...uI, pO, pI]) if (u) lay.set(u, u.getBoundingClientRect());
  const anims = [], D = 'both';
  const go = (el, kf, o) => { const a = el.animate(kf, { fill: D, ...o }); anims.push(a); return a; };
  // On a phone the hidden pane reserves no space. Match the height of the
  // active pane while it crossfades, rather than leaving a blank block below it.
  if (compact){
    const toHeight = I.getBoundingClientRect().height;
    if (Math.abs(toHeight - fromHeight) > .5) box._hnSize = go(body, [
      { height: fromHeight + 'px' }, { height: toHeight + 'px' }
    ], { duration: Math.max(MO_L,HN_IN + HN_IN_DELAY) * k, easing: EASE });
  }
  const outO = { duration: HN_OUT * k, easing: 'cubic-bezier(.2,0,.5,1)' }, inO = d => ({ duration: HN_IN * k, delay: d, easing: EASE });
  const tx = x => `translateX(${x}px)`;
  // 3. the rows in both lists: the one in the pane picked glides from where the other shows
  const idsO = new Map(), shared = new Map();
  for (const u of uO){ const id = hnId(u); if (id && !idsO.has(id)) idsO.set(id, u); }
  for (const u of uI){ const id = hnId(u), a = id && idsO.get(id); if (a && !shared.has(a)){ shared.set(a, u); idsO.delete(id); } }
  // the plate's own move first: the one picked starts at the size and place of the one that
  // was shown (as it shows now), the leaving one's frame goes at once
  let plateDy = 0;
  if (pO && pI){
    const a = rect.get(pO), b = lay.get(pI);
    plateDy = a.top - b.top;
    pO.classList.add('hn-ghost');
    if (Math.abs(a.height - b.height) > .5 || Math.abs(plateDy) > .5)
      go(pI, [{ height: a.height + 'px', transform: `translateY(${plateDy}px)` }, { height: b.height + 'px', transform: 'translateY(0px)' }], { duration: MO_L * k, easing: EASE });
  } else {
    const fade = (el, show) => {
      const cs = getComputedStyle(el), on = { borderColor: cs.borderTopColor, backgroundColor: cs.backgroundColor }, off = { borderColor: 'transparent', backgroundColor: 'transparent' };
      go(el, show ? [off, on] : [on, off], show ? inO(HN_IN_DELAY * k) : outO);
    };
    if (pO) fade(pO, false);
    if (pI) fade(pI, true);
  }
  for (const u of uO){
    const mate = shared.get(u);
    if (mate){ u.setAttribute('data-hn-hide', ''); u.style.opacity = '0'; continue; }
    const c = cur.get(u), tf = c.anim && c.tf !== 'none' ? c.tf : 'translateX(0px)';
    go(u, [{ opacity: c.anim ? c.op : 1, transform: tf }, { opacity: 0, transform: tx(-dir * HN_SLIDE) }], outO);
  }
  for (const u of uI){
    const a = [...shared].find(([, b]) => b === u)?.[0];
    if (a){
      // (it stays; from where the other copy shows, its plate's own move counted)
      const dy = rect.get(a).top - lay.get(u).top - plateDy;
      if (Math.abs(dy) > .5) go(u, [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0px)' }], { duration: MO_L * k, easing: EASE });
      continue;
    }
    const c = cur.get(u), live = c.anim && c.op > .02;
    go(u, [{ opacity: live ? c.op : 0, transform: live && c.tf !== 'none' ? c.tf : tx(dir * HN_SLIDE) }, { opacity: 1, transform: tx(0) }], inO(live ? 0 : HN_IN_DELAY * k));
  }
  // (a shared row whose copy in the pane picked was showing at its own place before: no
  // change; it comes from the other list's copy, which is at this moment at rest in it)
  box._hnAnims = anims;
  const fin = () => { if (box._hnGen === gen) heroSwapEnd(box); };
  Promise.allSettled(anims.map(a => a.finished)).then(fin);
}
document.getElementById('heroNow').addEventListener('click', e => {
  const src = e.target.closest('[data-hn-src]');
  if (src){
    if (src.getAttribute('aria-pressed') === 'true') return;
    state.heroSrc = src.dataset.hnSrc;
    try { localStorage.setItem('aip2026-hero-src', state.heroSrc); } catch (err) {}
    // (the page below stays where it was; My agenda's own Up next shows again when the
    // panel no longer shows the same)
    paintHeroNow(true, true);
    paintNow();
    return;
  }
  const build = e.target.closest('[data-build]');
  if (build){ openBuild(build); return; }
  const more = e.target.closest('[data-hn-more]');
  if (more) jumpTo(more.dataset.hnMore, more.dataset.jump, '', state.layout === 'calendar' ? 'calendar' : 'list');
});
// (painted from here on: the first redraw comes after every name it uses is set)
paintHeroNow.ready = true;

function paintCountdown(){
  const el = document.getElementById('countdown');
  const n = aedtNow(), ti = todayIdx();
  const days = Math.ceil((new Date('2026-12-07T09:00:00+11:00') - (NOW_OVERRIDE || new Date())) / 864e5);
  el.textContent = ti >= 0 ? 'Today: ' + DATA.days[ti].label
    : n.date > DATA.days[DATA.days.length - 1].date ? '7–11 Dec 2026, finished'
    : days > 1 ? 'Starts in ' + days + ' days'
    : days === 1 ? 'Starts tomorrow' : '7–11 Dec 2026';
  // (the sodium doublet marks "now": it stands beside the countdown only on a congress day)
  el.parentNode.classList.toggle('is-today', ti >= 0);
  paintHeroNow();
}

// A day of the list whose every session has ended says so under its summary.
function dayEnded(i){
  const d = DATA.days[i], n = aedtNow();
  return d.date < n.date || (d.date === n.date && d.slots.length > 0 && d.slots.every(s => toMin(s.end) <= n.min));
}
function dayEndedHtml(){
  return state.scope === 'program' && state.layout === 'list' && state.day !== 'all' && dayEnded(state.day)
    ? '<p class="day-ended">This day has ended.</p>' : '';
}
function paintDayEnded(){
  const rl = document.getElementById('resultLine'), on = dayEndedHtml(), has = rl.querySelector('.day-ended');
  if (on && !has) rl.insertAdjacentHTML('beforeend', on);
  else if (!on && has) has.remove();
}
// Marks what is on now and next. It only toggles classes, so a timer can run it.
function paintNow(){
  const n = aedtNow();
  const nowBtn = document.getElementById('nowBtn');
  nowBtn.hidden = todayIdx() < 0 || !(state.scope === 'program' || (state.scope === 'agenda' && state.layout === 'calendar'));
  nowBtn.classList.remove('now-pending');
  const blocks = [...document.querySelectorAll('#agenda .block')];
  let next = null;
  for (const b of blocks){
    const today = b.dataset.date === n.date;
    const st = toMin(b.dataset.start), en = toMin(b.dataset.end);
    // (a block that ended is past whichever day is open; a day before today is past whole)
    b.classList.toggle('past', b.dataset.date < n.date || (today && en <= n.min));
    b.classList.toggle('is-now', today && st <= n.min && n.min < en);
    b.classList.remove('is-next');
    if (!next && today && st > n.min && !b.classList.contains('hidden') && !b.closest('.day-section.hidden')) next = b;
  }
  if (next) next.classList.add('is-next');
  document.querySelectorAll('#agenda .talk.is-now').forEach(li => li.classList.remove('is-now'));
  // the talks that have ended (the open days up to today)
  for (const b of blocks){
    if (b.dataset.date > n.date) continue;
    const ended = b.dataset.date < n.date;
    for (const li of b.querySelectorAll('.talk[data-tid]')){
      const hit = talkById(li.dataset.tid);
      li.classList.toggle('past', ended || (hit && toMin(hit.t.e) <= n.min));
    }
  }
  paintDayEnded();
  for (const b of blocks){
    if (!b.classList.contains('is-now')) continue;
    for (const card of b.querySelectorAll('.card')){
      const s = slotById(card.dataset.sid);
      if (s.cat === 'poster') continue;
      for (const t of s.talks){
        if (toMin(t.s) <= n.min && n.min < toMin(t.e)) card.querySelector(`.talk[data-tid="${t.id}"]`)?.classList.add('is-now');
      }
    }
  }
  // Full program day views: sessions and talks on now, and the next start.
  // (none while the list is in: its blocks hold no calendar items, and each of these
  // searches walked the whole list for nothing, 2-4ms of a switch into the All week list)
  const ag = document.getElementById('agenda'), listIn = !!(ag._list && ag.firstElementChild === ag._list.first);
  const dayItems = listIn ? [] : [...document.querySelectorAll('#agenda .hz-bar, #agenda .vt-card')];
  let nextMin = Infinity;
  for (const x of dayItems){
    const today = x.dataset.date === n.date, st = +x.dataset.start, en = +x.dataset.end;
    x.classList.toggle('past', today && en <= n.min);
    x.classList.toggle('is-now', today && st <= n.min && n.min < en);
    if (today && st > n.min) nextMin = Math.min(nextMin, st);
  }
  for (const x of dayItems) x.classList.toggle('is-next', x.dataset.date === n.date && +x.dataset.start === nextMin);
  if (!listIn){
    document.querySelectorAll('#agenda .hz-talk, #agenda .hz-mark, #agenda .vt-tk').forEach(x =>
      x.classList.toggle('is-now', x.dataset.date === n.date && toMin(x.dataset.s) <= n.min && n.min < toMin(x.dataset.e)));
    document.querySelectorAll('#agenda .hz-day').forEach(hzPaintNow);
    weekPaintNow();
  }
  // Vertical view: a now line at the exact time, between the rows around it. Every grid is
  // read before any is written (a line or pill shown for the first time is measured once
  // shown); the line moves by translate (--y), which its transition runs off the main thread.
  const vts = (listIn ? [] : [...document.querySelectorAll('#agenda .vt-grid')]).map(g => {
    const line = g.querySelector('.vt-nowl'), end = g.querySelector('.vt-t.end'), dot = g.querySelector('.vt-nowd');
    const marks = [...g.querySelectorAll('.vt-line.f'), end].map(e => [+e.dataset.m, e.offsetTop]);
    let y = null;
    if (g.dataset.date === n.date) for (let i = 0; i + 1 < marks.length; i++){
      const [m0, y0] = marks[i], [m1, y1] = marks[i + 1];
      if (m0 <= n.min && n.min < m1){ y = y0 + (n.min - m0) / (m1 - m0) * (y1 - y0); break; }
    }
    return { g, line, dot, y, sw: g.scrollWidth, ll: line.hidden ? null : line.offsetLeft, dh: dot && !dot.hidden ? dot.offsetHeight : null,
      ts: [...g.querySelectorAll('.vt-t:not(.tk)')].map(t => [t, t.offsetTop, t.offsetHeight]),
      subs: [...g.querySelectorAll('.vt-card')].map(c => [c, c.offsetTop, c.offsetHeight]) };
  });
  for (const { line, dot, y } of vts){
    line.hidden = y === null;
    // (on the device pixel, where its top used to land, so the doublet stays sharp)
    if (y !== null) line.style.setProperty('--y', Math.round(y * devicePixelRatio) / devicePixelRatio + 'px');
    // the time itself in the gutter, and the line through any saved session it crosses
    if (dot){ dot.hidden = y === null; if (y !== null){ dot.style.top = y + 'px'; const hm = hzHM(Math.floor(n.min)); if (dot.textContent !== hm) dot.textContent = hm; } }
  }
  for (const v of vts) if (v.y !== null){ if (v.ll === null) v.ll = v.line.offsetLeft; if (v.dot && v.dh === null) v.dh = v.dot.offsetHeight; }
  for (const { line, dot, y, sw, ll, dh, ts, subs } of vts){
    if (y !== null) line.style.width = (sw - ll) + 'px';
    // (a gutter time the pill would half cover steps aside)
    const ph = dot && y !== null ? dh / 2 + 1 : 0;
    for (const [t, top, h] of ts){ const on = ph > 0 && top < y + ph && top + h > y - ph; if (on !== t.classList.contains('now-hid')) t.classList.toggle('now-hid', on); }
    for (const [c, top, h] of subs){
      const on = y !== null && y > top + 2 && y < top + h - 2;
      if (on) c.style.setProperty('--nowy', (y - top) + 'px');
      if (on !== c.classList.contains('now-in')) c.classList.toggle('now-in', on);
    }
  }
  document.querySelectorAll('#builder .ag-row[data-date]').forEach(r => {
    const today = r.dataset.date === n.date;
    r.classList.toggle('past', today && toMin(r.dataset.end) <= n.min);
    r.classList.toggle('is-now', today && toMin(r.dataset.start) <= n.min && n.min < toMin(r.dataset.end));
  });
  if (state.scope === 'agenda' && state.layout === 'list'){
    const old = document.getElementById('upNext');
    // Up next stands aside while My agenda's search or streams are on
    const html = agendaUpNext(agendaItems());
    if (old) old.outerHTML = html;
    else if (html) document.getElementById('builderList').insertAdjacentHTML('afterbegin', html);
  }
  paintCountdown();
}

document.getElementById('nowBtn').addEventListener('click', () => {
  const ti = todayIdx();
  if (ti < 0) return;
  // (a tap on Now is no scroll of the reader's: the page's jump leaves the toolbar as it is)
  TB.input = -1e9;
  if (vtSlideEnd) vtSlideEnd();
  if (state.day !== ti && (state.day !== 'all' || state.layout === 'calendar')){ state.day = ti; rerender(); }
  if (state.layout === 'list' && state.scope === 'program') listFill();
  paintNow();
  // The timeline scrolls its canvas to now; then go to the topmost item on now (or next).
  const hzOn = state.layout === 'calendar' && document.querySelector('#agenda .hz-day');
  if (hzOn) hzGo(document.getElementById('agenda'), 'now');
  const topmost = sel => [...document.querySelectorAll(sel)].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
  const target = state.layout === 'calendar'
    ? document.querySelector('#agenda .vt-nowl:not([hidden])')
      || topmost('#agenda .hz-bar.is-now, #agenda .vt-card.is-now') || topmost('#agenda .hz-bar.is-next, #agenda .vt-card.is-next')
    : document.querySelector('#agenda .block.is-now:not(.hidden), #agenda .block.is-next');
  if (hzOn && target) return hzReveal(target);
  if (target){ const o = { block: target.matches('.vt-nowl') ? 'center' : 'start' }, y0 = window.scrollY; target.scrollIntoView(o); scrollSettle(target, o, y0); }
  else toast(viewQ() || (state.scope !== 'agenda' && state.group) || viewCats().size !== Object.keys(DATA.cats).length
    ? 'Nothing on now matches your search or filters' : 'Nothing more on today’s program');
});

// A long smooth scroll passes list blocks whose heights were only estimated (.block in
// the CSS) and are drawn on the way: once it ends, the target is put in place again.
// Only a scroll that moved arms it, and the reader's own wheel, touch, key or press
// meanwhile drops it, so it never takes the page back from them.
function scrollSettle(el, o, y0, redo){
  let t = 0, armed = true;
  const ins = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  const drop = () => { armed = false; clearTimeout(t); window.removeEventListener('scrollend', fix); for (const k of ins) window.removeEventListener(k, drop, true); };
  const fix = () => { const go = armed; drop(); if (go && el.isConnected){ if (redo) redo(); else { el.scrollIntoView({ ...o, behavior: 'instant' }); recheck(); } } };
  // (heights are still being learned as blocks are drawn: look again a few times, until
  // the target stays put, and drop out when the reader takes over)
  const recheck = () => {
    let n = 0, calm = 0, live = true;
    const stop = () => { live = false; for (const k of ins) window.removeEventListener(k, stop, true); };
    for (const k of ins) window.addEventListener(k, stop, { capture: true, passive: true });
    const look = () => {
      if (!live || !el.isConnected){ stop(); return; }
      const y = window.scrollY;
      el.scrollIntoView({ ...o, behavior: 'instant' });
      if (Math.abs(window.scrollY - y) > 2) calm = 0; else calm++;
      if (++n < 30 && calm < 4) setTimeout(look, 150); else stop();
    };
    setTimeout(look, 150);
  };
  window.addEventListener('scrollend', fix);
  for (const k of ins) window.addEventListener(k, drop, { capture: true, passive: true });
  t = setTimeout(fix, 1500);
  // (already in place: no scroll, so no scrollend either; a far target whose scroll has
  // not started yet, on a slow device, still counts)
  requestAnimationFrame(() => requestAnimationFrame(() => { if (armed && Math.abs(window.scrollY - y0) < 1 && Math.abs(el.getBoundingClientRect().top) < innerHeight) drop(); }));
}

// ---------- links: the address keeps the view, and items can be shared ----------
function stateHash(){
  const p = new URLSearchParams();
  if (state.scope !== 'program') p.set('view', state.scope);
  // The people list ignores the program's day, search, streams and layout, so
  // its address carries only its own search, sort and category.
  if (state.scope === 'participants'){
    if (state.pq) p.set('pq', state.pq);
    if (state.psort !== 'aff') p.set('psort', state.psort);
    if (state.pcat) p.set('pcat', state.pcat);
    return p.toString();
  }
  if (state.layout !== 'list') p.set('layout', state.layout);
  // An explicit week stays the week when a shared URL is opened during the congress.
  p.set('day', state.day === 'all' ? 'all' : DATA.days[state.day].date);
  // q and streams are the view's own: My agenda's (view=agenda) or the Full program's
  const q = viewQ(), cats = viewCats();
  if (q) p.set('q', q);
  if (cats.size !== Object.keys(DATA.cats).length) p.set('streams', [...cats].join(',') || 'none');
  if (state.group && state.scope !== 'agenda') p.set('group', state.group);
  if (state.programTalks) p.set('talks', '1');
  if (state.orient === 'v' && state.layout === 'calendar') p.set('orient', 'v');
  if (state.scope === 'agenda' && state.layout === 'calendar' && document.getElementById('includeParents').checked) p.set('full', '1');
  return p.toString();
}
let hashReady = false;
// A followed link (#t=, #s=) stays in the address until the view changes, and a
// shared agenda (#agenda=) until its banner is handled, so a reload keeps them.
let pinned = '', pinnedFor = null, pinnedAgenda = '';
// Browser history: a change of view (Full program, My agenda, Participants), day (All
// week included), List or Calendar, Horizontal or Vertical, Sessions or Talks adds a
// step, so Back and Forward walk through the views; searching, streams and the like
// only rewrite the current step. Steps made within HIST_COALESCE ms of the last one
// merge into it, so fast clicking does not flood the history. Each step keeps its view
// (nav), orientation (o), place in the history (i), the page's scroll (y) and the view
// of the step before it (pn); an open details dialog (dlg) and an open panel (pnl:
// Display, Move to another device, Build my agenda) are steps of their own, so Back
// closes them.
const HIST_COALESCE = 400;
let histIdx = 0, lastPushAt = -1e9, shownHash = null, pageY = 0;
let dlgEntry = false, dlgPopping = false, dlgPopTimer = 0, hashPend = false, popHash = null, popHashTimer = 0;
let pnlEntry = '', histDropN = 0, dlgClosing = false;
function navKey(){
  if (state.scope === 'participants') return 'participants';
  const cal = state.layout === 'calendar';
  return [state.scope, state.day, state.layout, cal ? state.orient : '', cal && state.scope === 'program' && state.programTalks ? 1 : 0].join('|');
}
function writeHash(){
  if (!hashReady) return;
  if (dlgPopping){ hashPend = true; return; }   // after the details' step is gone
  const view = stateHash();
  saveLastView(view);
  if (pinned && pinnedFor !== null && view !== pinnedFor) pinned = '';
  const h = [view, pinned, pinnedAgenda].filter(Boolean).join('&');
  const url = location.pathname + location.search + (h ? '#' + h : '');
  const nav = navKey(), cur = history.state && history.state.nav !== undefined ? history.state : null;
  shownHash = h;
  try {
    // a details step whose dialog has closed is taken over by the new view
    const stale = cur && ((cur.dlg && !dlgEntry) || (cur.pnl && !pnlEntry));
    if (cur && cur.nav !== nav && !stale){
      const now = performance.now();
      const merge = now - lastPushAt < HIST_COALESCE && !cur.dlg && !cur.pnl;
      // a quick change and back again: drop the step it made, rather than keep two alike
      if (merge && cur.pn === nav){ histLeave(1); hashPend = true; return; }
      if (merge) history.replaceState({ nav, o: state.orient, i: cur.i, pn: cur.pn }, '', url);
      else {
        history.replaceState({ ...cur, y: pageY, ya: pageA }, '');
        histIdx = (cur.i || 0) + 1;
        history.pushState({ nav, o: state.orient, i: histIdx, pn: cur.dlg || cur.pnl ? undefined : cur.nav }, '', url);
      }
      lastPushAt = now;
    } else if (!cur || stale || cur.nav !== nav || cur.o !== state.orient || location.hash.slice(1) !== h){
      const keep = cur && !stale ? cur : { i: cur ? cur.i : histIdx };
      history.replaceState({ ...keep, nav, o: state.orient }, '', url);
    }
  } catch (e) {}
}
// A Home Screen app always launches at the manifest's start_url ("./"), without the hash
// that holds the view, and iOS cold-launches a frozen app often: the view part of the
// address is kept on the device for a launch with no hash to open on (and a bare address
// typed in a browser gets it too). Only what makes the view, not what was being done in
// it: no search (q, pq), followed talk or session (s, t), shared agenda or group filter.
const LAST_VIEW_KEY = 'aip2026-last-view';
const LAST_VIEW_PARAMS = ['view', 'layout', 'orient', 'talks', 'streams', 'full', 'day', 'psort', 'pcat'];
let lastViewSaved = null;
function viewOnly(h){
  const p = new URLSearchParams(h), out = new URLSearchParams();
  for (const k of LAST_VIEW_PARAMS) if (p.has(k)) out.set(k, p.get(k));
  return out.toString();
}
function saveLastView(view){
  if (!hashReady) return;
  const v = viewOnly(view === undefined ? stateHash() : view);
  if (v === lastViewSaved) return;   // (writeHash runs on every search keystroke)
  lastViewSaved = v;
  try { localStorage.setItem(LAST_VIEW_KEY, v); } catch (e) {}
}
// (pagehide too: a view changed while writeHash waited for Back to finish)
window.addEventListener('pagehide', () => saveLastView());
// start(), before readHash: a launch with no hash and no history step of its own (a
// reload has one, and an address already written) puts the saved view in the address, so
// it is read as any link is; an explicit hash wins whole. During the congress the day is
// left out, so the launch opens on today as a plain visit does; outside it, on the day
// (or the week) it was showing.
function restoreLastView(){
  if (location.hash.length > 1 || (history.state && history.state.nav !== undefined)) return;
  let h = '';
  try { h = localStorage.getItem(LAST_VIEW_KEY) || ''; } catch (e) { return; }
  const p = new URLSearchParams(viewOnly(h));
  if (todayIdx() >= 0) p.delete('day');
  if (!p.toString()) return;
  try { history.replaceState(history.state, '', location.pathname + location.search + '#' + p); } catch (e) {}
}
function dlgHistoryOpen(sid, tid){
  if (!hashReady || dlgEntry || dlgPopping || !history.state || history.state.nav === undefined) return;
  try {
    const cur = history.state;
    history.replaceState({ ...cur, y: pageY, ya: pageA }, '');
    histIdx = (cur.i || 0) + 1;
    history.pushState({ nav: cur.nav, o: cur.o, i: histIdx, y: pageY, pnl: pnlEntry || undefined, dlg: { s: sid, t: tid || '' } }, '');
    dlgEntry = true;
  } catch (e) {}
}
// The details closed by any other way than Back: drop their step.
function dlgHistoryClose(){
  if (!dlgEntry) return;
  dlgEntry = false;
  if (history.state && history.state.dlg) histLeave(1);
}
// The panels: their open/close functions and the close events call these.
const PANELS = { display: () => displayDialog, move: () => moveDialog, build: () => buildDialog };
function openPanelName(){ return Object.keys(PANELS).find(k => PANELS[k]().open && !PANELS[k]().__closing) || ''; }
function pnlHistoryOpen(name){
  if (!hashReady || pnlEntry || dlgEntry || dlgPopping || !history.state || history.state.nav === undefined) return;
  try {
    const cur = history.state;
    history.replaceState({ ...cur, y: pageY, ya: pageA }, '');
    histIdx = (cur.i || 0) + 1;
    history.pushState({ nav: cur.nav, o: cur.o, i: histIdx, y: pageY, pnl: name }, '');
    pnlEntry = name;
  } catch (e) {}
}
function pnlHistoryClose(){
  if (!pnlEntry) return;
  pnlEntry = '';
  if (history.state && history.state.pnl) histLeave(1);
}
function openPanel(name){
  if (name === 'display') openDisplay(true);
  else if (name === 'move') openMoveDialog(null, true);
  else if (name === 'build') openBuild(null, true);
}
// Go back past n steps that were ours (closed details or panels), in one move: closes
// made together (the details and the panel under them) leave together.
function histLeave(n){
  histDropN += n;
  if (dlgPopping) return;
  dlgPopping = true;
  hashPend = false;
  clearTimeout(dlgPopTimer);
  dlgPopTimer = setTimeout(dlgPopped, 1000);   // in case the browser never answers
  queueMicrotask(() => { const k = histDropN; histDropN = 0; if (k) history.go(-k); });
}
function dlgPopped(){
  if (!dlgPopping) return;
  dlgPopping = false;
  histDropN = 0;
  clearTimeout(dlgPopTimer);
  if (history.state && history.state.i !== undefined) histIdx = history.state.i;
  // opened again before Back had gone through (not the details shrinking away)
  const op = openPanelName();
  if (op && !pnlEntry) pnlHistoryOpen(op);
  if (eventDialog.open && !dlgClosing && !dlgEntry && eventDialog.dataset.sid) dlgHistoryOpen(eventDialog.dataset.sid, eventDialog.dataset.tid);
  if (hashPend){ hashPend = false; writeHash(); }
}
window.addEventListener('scroll', () => { pageY = Math.round(scrollY); }, { passive: true });
// the page's scroll, kept in the current step, for Back and for a reload; with it the
// list item at the top of the screen (ya: where it was, at scroll y)
let scrollSave = 0, pageA = null;
window.addEventListener('scroll', () => {
  clearTimeout(scrollSave);
  scrollSave = setTimeout(() => {
    const cur = history.state;
    pageA = pageAnchor();
    if (!hashReady || dlgPopping || !cur || cur.nav === undefined || cur.y === pageY) return;
    try { history.replaceState({ ...cur, y: pageY, ya: pageA }, ''); } catch (e) {}
  }, 300);
}, { passive: true });
// (and again as a click lands, before it changes the view: the page may have settled
// since the last save)
window.addEventListener('click', () => { if (hashReady) pageA = pageAnchor(); }, true);
function pageAnchor(){
  const top = stickyWrap.getBoundingClientRect().bottom + 24;
  if (top >= innerHeight) return null;
  if (state.scope === 'participants'){   // the people: the section heading in view (or the last one above)
    const hs = [...document.querySelectorAll('#peopleList .pp-aff[id]')];
    let h = null;
    for (const e of hs){ if (e.getBoundingClientRect().top > top) break; h = e; }
    return h ? { sel: '#' + h.id, d: Math.round(h.getBoundingClientRect().top), y: pageY } : null;
  }
  for (const x of [.5, .25, .75]){
    const it = document.elementFromPoint(innerWidth * x, top)?.closest('#agenda .card[data-sid], #builderList .ag-row');
    if (it) return { sel: it.matches('.card') ? `#agenda .card[data-sid="${it.dataset.sid}"]` : `#builderList .ag-row[data-${it.dataset.tid ? 'tid' : 'sid'}="${it.dataset.tid || it.dataset.sid}"]`,
      d: Math.round(it.getBoundingClientRect().top), y: pageY };
  }
  return null;
}
// Back to a step: the item that was at the top of the screen goes back where it was (a
// list's blocks far from the screen have estimated heights until drawn, so the same
// scroll position alone can show the list a little higher or lower).
function anchorBack(a, y){
  if (!a || a.y !== y) return;
  const go = () => {
    if (a.sel[0] === '#' && PP.rest.length && !document.querySelector(a.sel)) ppMore(Infinity);   // (a heading not drawn yet)
    let el = document.querySelector(a.sel);
    if (!el){ const m = /data-sid="([^"]+)"/.exec(a.sel); if (m){ listFill(m[1]); el = document.querySelector(a.sel); } }
    if (!el || !el.getClientRects().length) return;
    const d = el.getBoundingClientRect().top - a.d;
    if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
  };
  go();
  requestAnimationFrame(() => requestAnimationFrame(go));
}
let ownPop = false;
window.addEventListener('popstate', e => {
  ownPop = dlgPopping;   // (a step the app itself left: a press made meanwhile stays)
  if (!ownPop) viewTx?.drop?.();
  const st = e.state;
  lastPushAt = -1e9;
  if (!st || st.nav === undefined){ if (dlgPopping) dlgPopped(); return; }   // an address typed or followed: hashchange takes it
  popHash = location.hash;
  clearTimeout(popHashTimer);
  popHashTimer = setTimeout(() => { popHash = null; }, 500);
  if (dlgPopping){ dlgPopped(); return; }
  let dir = (st.i || 0) < histIdx ? 'back' : 'fwd';
  histIdx = st.i || 0;
  const fromNav = navKey(), same = st.nav === fromNav && location.hash.slice(1) === shownHash && (st.o || state.orient) === state.orient;
  // Back from the details' step closes them, shrinking into their block; Back from a
  // panel's step closes the panel
  const op = openPanelName(), shut = op && st.pnl !== op;
  if (eventDialog.open && !st.dlg){
    dlgEntry = false;
    if (same && !shut) closeEventDialog(); else { dlgNow(eventDialog); eventDialogDone(); }
  }
  if (shut){ pnlEntry = ''; PANELS[op]().close(); }
  dlgEntry = !!st.dlg;
  pnlEntry = st.pnl && PANELS[st.pnl] ? st.pnl : '';
  // Forward (or Back) onto an open panel or details step opens them again
  const reopenPnl = pnlEntry && !PANELS[pnlEntry]().open ? pnlEntry : '';
  const reopen = st.dlg && (!eventDialog.open || eventDialog.__closing) && (talkById(st.dlg.t) || slotById(st.dlg.s)) ? st.dlg : null;
  if (same){
    if (reopenPnl) openPanel(reopenPnl);
    if (reopen) openEventDialog(detailButton(reopen.s, reopen.t), reopen.s, reopen.t, true);
    return;
  }
  for (const d of [displayDialog, moveDialog, buildDialog]) if (d.open) dlgNow(d);
  clearTimeout(qTimer); qPending = null;
  const r = readHash();
  if (st.o === 'h' || st.o === 'v'){
    state.orient = st.o;
    paintOrient();
    try { localStorage.setItem('aip2026-orient', st.o); } catch (err) {}
  }
  pinned = ''; pinnedFor = null; pinnedAgenda = '';
  const toNav = navKey(), a = fromNav.split('|'), b = toNav.split('|');
  const apply = () => {
    showView(state.layout, state.scope);
    if (r.session || r.talk || r.agenda) followHashTargets(r);
    // (the focused item was redrawn: focus goes to the pressed day, not the top of the page)
    const fa = document.activeElement;
    if (!fa || fa === document.body || !fa.isConnected) document.querySelector('#daytabs [aria-pressed="true"]')?.focus({ preventScroll: true });
    if (typeof st.y === 'number'){ window.scrollTo({ top: st.y, behavior: 'instant' }); listFillView(); anchorBack(st.ya, st.y); }
    else if (window.scrollY > programTop()) scrollToProgramTop();
    if (reopenPnl) openPanel(reopenPnl);
    if (reopen) openEventDialog(detailButton(reopen.s, reopen.t), reopen.s, reopen.t, true, true);
  };
  // the side follows the order of the views and days, as it does for a click
  if (a[0] !== b[0]) dir = SCOPE_ORDER.indexOf(b[0]) > SCOPE_ORDER.indexOf(a[0]) ? 'fwd' : 'back';
  else if (a[1] !== b[1]) dir = b[1] === 'all' || (a[1] !== 'all' && +b[1] < +a[1]) ? 'back' : 'fwd';
  // (the same calendar, a day for All week or back: it grows or shrinks, as for a click;
  // Sessions for Talks or back: the blocks unfold or fold, as for a click)
  const cal = a[0] === b[0] && a[2] === 'calendar' && b[2] === 'calendar' && a[3] === b[3];
  const dayDay = d => d === 'all' ? 'all' : +d;
  if (toNav === fromNav){ settleTransition(); apply(); }
  else if (cal && a[1] !== b[1] && (a[1] === 'all') !== (b[1] === 'all')) withTransition(b[1] === 'all' ? 'dayout' : 'dayin', apply, null, txDayOpts(dayDay(b[1]), {}, dayDay(a[1])));
  else if (a[0] === b[0] && a[2] === 'list' && b[2] === 'list' && a[1] !== b[1] && (a[1] === 'all') !== (b[1] === 'all')) withTransition(b[1] === 'all' ? 'zoomout' : 'zoom', apply, null, { ...txListDayOpts(dayDay(b[1])), to: {} });
  // (Full program <-> My agenda, the same calendar: the saved items move, as for a click,
  // to the place the step kept)
  else if (a[0] !== b[0] && !a.concat(b).includes('participants') && a[1] === b[1] && a[2] === 'calendar' && b[2] === 'calendar' && a[3] === b[3])
    withTransition('fade', apply, null, { to: {}, pair: 'scope', dir: b[0] === 'agenda' ? 'in' : 'out', reshape: true, only: scopeKeys(), either: true, grow: true, cap: mxOrientCap(), tb: true });
  // a new view or day slides in from the side Back or Forward points to
  else withTransition(a[0] !== b[0] || a[1] !== b[1] ? dir
    : a[4] !== b[4] && cal && state.day !== 'all' ? 'mx' : 'fade', apply, null,
    a[0] === b[0] && a[1] === b[1] && a[4] !== b[4] && cal && state.day !== 'all' ? { to: {}, pair: 'level', dir: b[4] === '1' ? 'in' : 'out', nest: true, reshape: true } : { to: {}, tb: a[0] !== b[0] });
});
// A click outside a dialog's box closes it, if the press began outside it too (so a drag
// that selects text inside it and ends outside does not).
function lightDismiss(dialog, close){
  let downOutside = false;
  const off = e => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  const outside = e => e.target === dialog && off(e);
  dialog.addEventListener('pointerdown', e => { downOutside = outside(e); });
  // While the dialog grows open (a view transition), a press lands on the page root (the
  // transition's overlay), not on the dialog: one outside the dialog's box (already in
  // its final place) counts as outside, so the click that ends it closes the dialog.
  document.addEventListener('pointerdown', e => {
    if (dialog.open && e.target === document.documentElement) downOutside = off(e);
  }, true);
  dialog.addEventListener('click', e => {
    const was = downOutside;
    downOutside = false;
    if (was && outside(e)){ e.preventDefault(); close(); }
  });
}
function readHash(){
  const p = new URLSearchParams(location.hash.slice(1));
  state.scope = ['agenda', 'participants'].includes(p.get('view')) ? p.get('view') : 'program';
  // searches are capped at 200 characters, as the search box is
  state.pq = (p.get('pq') || '').trim().slice(0, 200);
  state.psort = ['first', 'last'].includes(p.get('psort')) ? p.get('psort') : 'aff';
  state.pcat = Object.hasOwn(DATA.cats, p.get('pcat') || '') ? p.get('pcat') : '';
  // the people's address carries no layout or day: the program keeps its own for the way back
  if (state.scope === 'participants') return { session: p.get('s'), talk: p.get('t'), agenda: p.get('agenda'), hasDay: false };
  // Horizontal | Vertical only applies to the calendar, so orient=v alone asks for it
  state.layout = p.get('layout') === 'calendar' || (!p.get('layout') && p.get('orient') === 'v') ? 'calendar' : 'list';
  const di = DATA.days.findIndex(d => d.date === p.get('day'));
  state.day = di >= 0 ? di : 'all';
  // q and streams belong to the view in the address (My agenda has its own); the other
  // view's are left as they are (showView puts the right one in the search box)
  const q = (p.get('q') || '').trim().slice(0, 200);
  // 'public' was the stream of the public lectures before Congress events took them
  const cats = (p.get('streams') || '').split(',').map(c => c === 'public' ? 'events' : c).filter(c => Object.hasOwn(DATA.cats, c));
  const catSet = new Set(cats.length || p.get('streams') === 'none' ? cats : Object.keys(DATA.cats));
  if (state.scope === 'agenda'){ state.aq = q; state.acats = catSet; }
  else { state.q = q; state.cats = catSet; }
  const g = p.get('group');
  state.group = g && DATA.days.some(d => d.slots.some(s => s.grp === g)) ? g : null;
  state.programTalks = p.get('talks') === '1';
  paintLevel();
  state.orient = ['h', 'v'].includes(p.get('orient')) ? p.get('orient') : savedOrient();
  paintOrient();
  if (state.scope === 'agenda') document.getElementById('includeParents').checked = p.get('full') === '1' || (p.get('layout') !== 'calendar' && savedFull());
  return { session: p.get('s'), talk: p.get('t'), agenda: p.get('agenda'), hasDay: di >= 0 || p.get('day') === 'all' };
}
function followHashTargets(r, pop){
  const hit = r.talk ? talkById(r.talk) : null;
  const s = hit ? hit.s : r.session ? slotById(r.session) : null;
  pinned = hit ? 't=' + hit.t.id : s ? 's=' + s.id : '';
  pinnedFor = null;
  if (s){
    const di = DATA.days.findIndex(d => d.slots.includes(s));
    jumpTo(String(di), s.id, hit ? hit.t.id : '', state.layout);
  }
  if (r.talk && !hit) toast('That talk wasn’t found');
  else if (r.session && !s) toast('That session wasn’t found');
  pinnedFor = stateHash();
  pinnedAgenda = '';
  if (r.agenda) showSharedAgenda(r.agenda.split(','));
  writeHash();
  // A link to a talk followed into the list (`pop`: the page opened on it, 'still', or
  // the address changed to it, 'grow') opens the talk's details over its row, as a press
  // on the row would. (Back and Forward onto such an address only go to the row: the
  // history's own steps say whether the details were open.)
  if (pop && hit && !r.agenda && state.layout === 'list' && state.scope === 'program'){
    const row = document.querySelector(`#agenda .talk[data-tid="${CSS.escape(hit.t.id)}"] > .t-open`);
    if (row) openEventDialog(row, hit.s.id, hit.t.id, false, pop === 'still');
  }
}
function linkTo(hash){
  // Share the real address: the short /AIP2026 alias answers through a 404 page,
  // which link previews in chat apps show as "Page not found".
  const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : location.href.split(/[?#]/)[0];
  return base + '#' + hash;
}
let toastTimer, toastTag = '', toastAt = 0;
// act ({ label, run, ms, tag }): an offer in the toast, a button that runs it and one that
// dismisses it; the toast then takes presses while shown and stays longer (ms, else 10 s).
// Without a label (a long note, nothing to offer): the dismiss button alone. tag: what it
// is, for toastShows (and when it showed), so another offer can make it give way.
function toast(msg, act){
  toastTag = act && act.tag || '';
  toastAt = performance.now();
  const el = document.getElementById('toast');
  // (moved only to another parent, over an open dialog: a move restyles it from nothing, so
  // its hidden style is taken then, before .show, for its fade and rise in to run)
  const to = document.querySelector('dialog[open]') || document.body;
  if (el.parentElement !== to){ to.appendChild(el); void getComputedStyle(el).opacity; }
  el.textContent = msg;
  el.classList.toggle('act', !!act);
  if (act){
    const go = document.createElement('button'), x = document.createElement('button');
    go.type = x.type = 'button';
    go.className = 'toggle toast-go';
    go.textContent = act.label;
    go.addEventListener('click', () => { hideToast(); act.run(); });
    x.className = 'toggle toast-x';
    x.setAttribute('aria-label', 'Dismiss');
    x.textContent = '\u2715';
    x.addEventListener('click', hideToast);
    const row = document.createElement('span');
    row.className = 'undo-actions';
    if (act.label) row.append(go);
    row.append(x);
    el.append(row);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), act ? act.ms || 10000 : 2600);
}
// A dialog that opens clears the toast first: it would sit over the dialog. (The Undo
// bar is kept, hidden by CSS while a dialog is open, so the offer survives the dialog.)
function hideToast(){
  clearTimeout(toastTimer);
  document.getElementById('toast').classList.remove('show');
}
// the toast shown now, if it is the one with this tag: how long it has shown, in ms, else -1
function toastShows(tag){
  return toastTag === tag && document.getElementById('toast').classList.contains('show') ? performance.now() - toastAt : -1;
}
// Resolves to what happened: 'shared', 'copied', 'box' (the link shown to copy) or ''.
async function shareUrl(url, title){
  if (navigator.share && matchMedia('(pointer: coarse)').matches){
    try { await navigator.share({ title, url }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return ''; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); return 'copied'; }
  catch (e) { showShareBox(url); return 'box'; }
}
// No clipboard (blocked, or an old browser): the link in a read-only, selected field with a
// Copy button, at the foot of the screen (or of the open dialog). Nothing blocks the page.
const shareBox = document.getElementById('shareBox');
let shareBoxBack = null;
function showShareBox(url){
  shareBoxBack = document.activeElement;
  (document.querySelector('dialog[open]') || document.body).appendChild(shareBox);
  const input = document.getElementById('shareBoxInput');
  input.value = url;
  document.getElementById('shareBoxNote').textContent = '';
  shareBox.hidden = false;
  input.focus();
  input.select();
}
function hideShareBox(){
  if (shareBox.hidden) return;
  const back = shareBoxBack;
  shareBox.hidden = true;
  shareBoxBack = null;
  if (shareBox.contains(document.activeElement) && back && back.isConnected && back.getClientRects().length) back.focus({ preventScroll: true });
}
document.getElementById('shareBoxCopy').addEventListener('click', async () => {
  const input = document.getElementById('shareBoxInput');
  let ok = false;
  try { await navigator.clipboard.writeText(input.value); ok = true; }
  catch (e) {
    input.focus(); input.select();
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
  }
  if (ok){ hideShareBox(); toast('Link copied'); return; }
  input.focus(); input.select();
  document.getElementById('shareBoxNote').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? 'The link is selected: press ⌘C to copy it.' : 'The link is selected: press Ctrl+C to copy it.';
});
document.getElementById('shareBoxClose').addEventListener('click', hideShareBox);
shareBox.addEventListener('keydown', e => {
  if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); hideShareBox(); }
});
for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => { if (d.contains(shareBox)) { shareBox.hidden = true; document.body.appendChild(shareBox); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-share]');
  if (!b) return;
  e.preventDefault();
  shareUrl(linkTo(b.dataset.share), b.dataset.shareTitle || document.title);
});

// Session and talk ids from a link, code or file, as agenda entries in time order.
const ID_RE = /^[a-z]\d{1,12}$/i;
function resolveAgendaIds(ids){
  const items = [];
  for (const id of new Set(ids.map(canonId))){
    if (!ID_RE.test(id)) continue;
    const hit = talkById(id), s = hit ? hit.s : slotById(id);
    if (!s) continue;
    const d = DATA.days.find(day => day.slots.includes(s));
    items.push({ id, d, s, t: hit ? hit.t : null, start: hit ? hit.t.s : s.start, end: hit ? hit.t.e : s.end });
  }
  return items.sort((a,b) => a.d.date.localeCompare(b.d.date) || a.start.localeCompare(b.start));
}
// The same items merged as My agenda shows them: a session with the talks starred in it
// is one entry, its talks listed under it (never a session and its talk side by side).
function previewMerged(items){
  return mergeSaved(items.map(it => ({ ...it, kind: it.t ? 'talk' : 'session' })));
}
// What a list of ids comes to in My agenda's own count (a saved session with the talks
// saved in it is one item): its merged items, how many of them are already in mine, and
// how many are new, so that new + already = the total. An item is already in mine when
// adding it would not add an item: a session I saved or hold a saved talk of (my talk
// moves into it), or a talk I saved or whose session I saved. `fresh` is the same count
// the Add button names and, but for my own items that the shared ones would merge, the
// number the agenda grows by (the toast after Add counts what really happened).
function agendaTally(items){
  const merged = previewMerged(items);
  const mineSess = new Set([...state.starred].map(id => { const h = talkById(id); return h ? h.s.id : id; }));
  const have = merged.filter(it => it.t ? state.starred.has(it.t.id) || state.starred.has(it.s.id) : mineSess.has(it.s.id)).length;
  return { merged, n: merged.length, have, fresh: merged.length - have, words: agendaCountText(merged, false, ', ') };
}
const addLabel = (fresh, nIds) => 'Add ' + (fresh > 0 ? countWord(fresh, 'item') : nIds === 1 ? 'it' : 'them');
function addedMessage(before){
  const added = agendaItems().length - before;
  return added > 0 ? `Added ${countWord(added, 'item')} to My agenda` : 'Added to My agenda';
}
function agendaPreviewList(items){
  const mine = id => state.starred.has(id) ? '<span class="pv-mine" title="Already in My agenda">★</span> ' : '';
  return `<ul class="pv-list">${previewMerged(items).map(it => {
    const [c, bg] = CAT_COLORS[it.s.cat];
    const inner = (it.inner || []).map(t => `<li data-tid="${t.id}"><span class="pv-when">${t.s}–${t.e}</span> ${mine(t.id)}${esc(t.t)}</li>`).join('');
    return `<li style="--c:${c};--cbg:${bg}" ${it.t ? `data-tid="${it.t.id}" data-in-sid="${it.s.id}"` : `data-sid="${it.s.id}"`}><span class="kind${it.t ? ' k-t' : ''}">${kindLabel(it)}</span> <span class="pv-when">${esc(it.d.label)}, ${it.start}–${it.end}</span> ${mine(it.id)}${esc(itemTitle(it))}${it.t ? ` <span class="pv-in">in ${esc(it.s.title)}</span>` : ''}${inner ? `<ul>${inner}</ul>` : ''}</li>`;
  }).join('')}</ul>`;
}
function mergeIntoAgenda(ids){
  ids.forEach(id => state.starred.add(id));
  saveStars();
  paintStarCount();
  rerender();
}

// A shared agenda arrives as #agenda=id,id,… and is only merged when asked.
function showSharedAgenda(ids){
  const items = resolveAgendaIds(ids);
  const el = document.getElementById('sharedBanner');
  if (!items.length){ el.hidden = true; return; }
  pinnedAgenda = 'agenda=' + items.map(it => it.id).join(',');
  const fresh = items.filter(it => !state.starred.has(it.id));
  el.dataset.ids = fresh.map(it => it.id).join(',');
  el.dataset.all = items.map(it => it.id).join(',');
  const differs = state.starred.size > 0 && (fresh.length > 0 || state.starred.size !== items.length);
  const t = agendaTally(items);
  el.innerHTML = `<div class="sb-row"><div><b>Shared agenda:</b> ${countWord(t.n, 'item')} (${t.words})${t.have ? `, ${t.have} already in yours` : ''}.</div>
    <div class="fb-actions">${fresh.length ? `<button type="button" data-sb-add>${addLabel(t.fresh, fresh.length)} to My agenda</button>` : `<button type="button" data-sb-open>Open My agenda</button>`}${differs ? `<button type="button" data-sb-replace>Replace mine with it</button>` : ''}<button type="button" data-sb-close>Dismiss</button></div></div>
    <details><summary>See what’s in it</summary>${agendaPreviewList(items)}</details>`;
  el.hidden = false;
}
document.getElementById('sharedBanner').addEventListener('click', e => {
  const el = e.currentTarget;
  if (e.target.closest('[data-sb-add]')){
    const ids = (el.dataset.ids || '').split(',').filter(Boolean);
    pinnedAgenda = '';
    const before = agendaItems().length;
    mergeIntoAgenda(ids);
    el.innerHTML = `<div class="sb-row"><div>${addedMessage(before)}; it now has ${countWord(agendaItems().length, 'item')}.</div><div class="fb-actions"><button type="button" data-sb-open>Open My agenda</button><button type="button" data-sb-close>Dismiss</button></div></div>`;
    el.querySelector('[data-sb-open]').focus();
  } else if (e.target.closest('[data-sb-replace]')){
    const ids = (el.dataset.all || '').split(',').filter(Boolean);
    pinnedAgenda = '';
    replaceStars(ids, 'Agenda replaced with the shared one');
    const n = agendaItems().length;
    el.innerHTML = `<div class="sb-row"><div>My agenda now holds the ${n === 1 ? 'shared item' : n + ' shared items'}. You can undo this in My agenda.</div><div class="fb-actions"><button type="button" data-sb-open>Open My agenda</button><button type="button" data-sb-close>Dismiss</button></div></div>`;
    el.querySelector('[data-sb-open]').focus();
  } else if (e.target.closest('[data-sb-open]')){
    el.hidden = true;
    pinnedAgenda = '';
    agendaLandOnSaved();
    showView(state.layout, 'agenda');
    scrollToProgramTop();
    document.getElementById('builderTitle').focus({ preventScroll: true });
  } else if (e.target.closest('[data-sb-close]')){
    el.hidden = true;
    pinnedAgenda = '';
    writeHash();
  }
});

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
 *  - The glue at the end (swarmEgg) goes to the top of the page on a press (the button is in
 *    the footer), so the swarm builds from the header down, picks the blocks on screen, sets the pace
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

  // The program (#main): the focus goes there at the end.
  const swarmMain = () => document.getElementById("main");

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
      (scrollY < 8 ? "You're at the top of the page. " : "") + "(The button that did it is in the footer, under Tips.)");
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
    // The press is the reader's go-ahead to move: to the very top of the page, so the swarm
    // builds it from the header down (the owner's wish; it went back to the reader's last
    // place in the program before). A hold of the reader's place from a resize just before
    // (92-resize.js, which a press's pointerdown or keydown also ends) is let go first, so
    // it cannot put the page back where it was.
    if (typeof rzRelease === "function" && RZ.busy) rzRelease();
    swarmNow = { finish() {} }; // (a second press while it moves does nothing)
    await swarmGo(0, reduced);
    swarmNow = null;
    const coarse = matchMedia("(pointer: coarse)").matches;
    const stop = coarse ? "Tap anywhere, or press any key, to stop." : "Press any key, or click anywhere, to stop.";
    swarmSay(reduced
      ? "Just for fun: the page fades out and back. Nothing on it changes."
      : "Just for fun: swarm mode is on. A swarm of cursors redraws the page from the top, and keeps redrawing what comes into view as you scroll. Nothing on it changes. " + stop);
    // (for tests/swarm.js: the page as it is here, at the top, is what comes back)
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
    // Enough cursors to keep up with a scroll, fewer on a phone's narrow screen. The crew stays
    // for the whole mode and builds the program as the reader scrolls, so it is sized for that,
    // not by the first screen: from the top that is the header, fewer blocks, and a crew sized
    // by them (8 at desktop width, 2 cards at once, not 12 and 3) built a scroll's cards a
    // third slower. (The first build's pace still comes from its own count, below.)
    const most = Math.min(SWARM_NAMES.length, SWARM_AT_ONCE, innerWidth < 600 ? 6 : 12);
    const nAgents = most;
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
// ---------- display options ----------
// Text size, font (System or Archivo), pop-up width, theme, colour (Quiet or Vivid), high-contrast text, reduced motion, animation speed and view changes (vx: Morph, Fade or Instant, 38-tx.js). Only choices that differ from
// the defaults are stored (localStorage 'aip2026-display'); the inline script in <head>
// applies them before the first paint, and applyDisplay() keeps <html> and theme-color in step.
const DISPLAY_KEY = 'aip2026-display';
const displayDialog = document.getElementById('displayDialog');
const displayBtn = document.getElementById('displayBtn');
// (the button that opened the dialog has the focus back when it closes: the toolbar's or the
// footer's; opened from history, the toolbar's)
let displayOpener = null;
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const DISPLAY_VALUES = { text:['sm','lg','xl'], font:['archivo'], theme:['light','dark'], contrast:['high'], colour:['vivid'], motion:['reduce','full'], speed:['fast','xslow'], popw:['narrow','full'], vx:VX_TIERS };
function readDisplay(){
  let d = {};
  try { d = JSON.parse(localStorage.getItem(DISPLAY_KEY) || '{}') || {}; } catch (e) { d = {}; }
  const clean = {};
  for (const [k, ok] of Object.entries(DISPLAY_VALUES)) if (ok.includes(d[k])) clean[k] = d[k];
  return clean;
}
let display = readDisplay();
function saveDisplay(){
  try {
    if (Object.keys(display).length) localStorage.setItem(DISPLAY_KEY, JSON.stringify(display));
    else localStorage.removeItem(DISPLAY_KEY);
  } catch (e) {}
}
function motionReduced(){ return display.motion ? display.motion === 'reduce' : motionQuery.matches; }
// Finish active JS motion through its normal cleanup, not by cancelling all
// document animations (which would strand ghosts or inline geometry).
function settleReducedMotion(){
  if (!motionReduced()) return;
  settleTransition();
  dxSettleAll();
  if (vtSlideEnd) vtSlideEnd();
  document.querySelectorAll('.hz-day').forEach(h => { hzMorphStop(h); hzGlideStop(h); });
  if (TB.shift) tbShiftEnd(TB.shift);
  if (TB.anim?.a) TB.anim.a.finish();
  const hero = document.getElementById('heroNow');
  if (hero) heroSwapEnd(hero);
  if (buildDialog.open){
    bdMoveEnd(); bdFlipEnd(); bdScFxEnd();
    bdThumbTo(bdFrac(bd.i));
    buildDialog.querySelectorAll('.bd-tlist.bd-run').forEach(el => el.__bd?.finish());
  }
}
function syncDisplayForm(){
  displayDialog.querySelectorAll('input[name="dsText"]').forEach(r => r.checked = r.value === (display.text || ''));
  displayDialog.querySelectorAll('input[name="dsFont"]').forEach(r => r.checked = r.value === (display.font || ''));
  displayDialog.querySelectorAll('input[name="dsTheme"]').forEach(r => r.checked = r.value === (display.theme || ''));
  displayDialog.querySelectorAll('input[name="dsColour"]').forEach(r => r.checked = r.value === (display.colour || ''));
  displayDialog.querySelectorAll('input[name="dsSpeed"]').forEach(r => r.checked = r.value === (display.speed || ''));
  displayDialog.querySelectorAll('input[name="dsPopw"]').forEach(r => r.checked = r.value === (display.popw || ''));
  // (phones: the pop-ups are sheets across the whole screen, whatever is chosen here)
  document.getElementById('dsPopwGroup').disabled = PHONE_MQ.matches;
  document.getElementById('dsPopwNote').textContent = PHONE_MQ.matches
    ? 'On a screen this narrow, pop-ups always fill the width.' : 'For the session and talk pop-ups.';
  // (no speed to choose while nothing moves)
  document.getElementById('dsSpeedGroup').disabled = motionReduced();
  document.getElementById('dsSpeedNote').hidden = !motionReduced();
  // (view changes: the tier chosen, or the one the page stepped down to, vxAuto; Morph stored
  // means chosen, so the page no longer steps down)
  displayDialog.querySelectorAll('input[name="dsVx"]').forEach(r => r.checked = r.value === vxChosen());
  document.getElementById('dsVxNote').textContent = vxNote();
  document.getElementById('dsSystemNote').textContent = 'Now ' + (darkQuery.matches ? 'dark' : 'light');
  document.getElementById('dsContrast').setAttribute('aria-pressed', display.contrast === 'high');
  document.getElementById('dsMotion').setAttribute('aria-pressed', motionReduced());
  displayDialog.querySelectorAll('.seg').forEach(g => segPlace(g));
  document.getElementById('dsMotionNote').textContent = display.motion
    ? 'Set here (your device setting is ' + (motionQuery.matches ? 'on' : 'off') + ')'
    : 'Follows your device setting (' + (motionQuery.matches ? 'on' : 'off') + ')';
}
// The line under View changes: reduced motion's, the page's own step down, or what it is for
function vxNote(){
  if (motionReduced()) return 'Reduce motion is on, so view changes are instant.';
  const a = !display.vx && vxAuto;
  if (a && a.tier === 'fade') return `This device paused for about ${a.ms}ms taking a morph's snapshots (besides redrawing the view), so view changes fade on it, for a week. Choose Morph to keep morphs.`;
  if (a) return `Redrawing a view took about ${a.ms}ms on this device, so view changes are instant on it, for a week. Choose Fade or Morph to keep them animated.`;
  return 'For new views, days and layouts. Fade and Instant never pause the screen.';
}
// (a new rem: the calendars fit again at once, as a reload would)
function refitCalendars(){
  const main = document.getElementById('agenda');
  if (main.querySelector('.hz-day')) hzDraw(main);
  weekFit();
  // (the list's blocks and rows remember their heights at the old size: forget them,
  // so the page is as tall as a reload would make it)
  document.querySelectorAll('#agenda .block, #builderList .ag-row').forEach(b => { b._drawn = false; b.style.removeProperty('--cih'); });
  blockHeightsSoon();
}
// Archivo's faces are decoded only once that font is chosen (the inline script in <head>
// starts them when it was chosen before); this resolves when they are ready.
function archivoReady(){
  const F = document.fonts;
  if (!F || !F.load) return Promise.resolve();
  return Promise.all(['420 16px Archivo', '700 16px Archivo', 'italic 480 16px Archivo'].map(f => F.load(f))).catch(() => {});
}
function setDisplay(key, value){
  if (value) display[key] = value; else delete display[key];
  const go = () => {
    viewGen++;
    window.applyDisplay(display);
    if (key === 'motion') settleReducedMotion();
    saveDisplay();
    syncDisplayForm();
    fitPlaceholder();
    // (a new rem or a new face: the calendars measure their text again)
    if (key === 'text' || key === 'font'){ refitCalendars(); platesRefit(); }
  };
  // a new look fades in; the motion settings themselves apply at once, as does the pop-up
  // width (nothing on the page changes with it). Archivo loads
  // first, so the fade lands on it (never on a stand-in face) and the calendars measure it.
  // (a view-changes tier chosen: the page's own step down is forgotten)
  if (key === 'vx') vxForget();
  if (key === 'motion' || key === 'speed' || key === 'popw' || key === 'vx') go();
  else if (key === 'font' && value) archivoReady().then(() => { if (display.font === value) displayFade(go); });
  else displayFade(go, key === 'text');
}
// A new theme, contrast or text size cross-fades the whole page (this dialog too) from
// the old look to the new one, so nothing flashes and a new text size never jumps. Not
// while motion is reduced, and never on load (the inline script in <head> applies the
// stored settings before the first paint).
function displayFade(fn, seq){
  settleTransition();
  const root = document.documentElement;
  if (motionReduced() || !document.startViewTransition){ fn(); return; }
  let ran = false;
  const run = () => { if (!ran){ ran = true; fn(); } };
  root.dataset.viewTx = 'disp';
  // (no colour transition of the page's own runs under the fade: an attribute of its own,
  // as one rule for every element would restyle the whole page for every other change too)
  root.dataset.viewTxDisp = '';
  // (a new text size: the old look fades out before the new one fades in)
  if (seq) root.dataset.viewTxSeq = ''; else delete root.dataset.viewTxSeq;
  let vt;
  try { vt = document.startViewTransition(run); }
  catch (e){ delete root.dataset.viewTx; delete root.dataset.viewTxSeq; delete root.dataset.viewTxDisp; run(); return; }
  const tx = viewTx = { vt, run };
  vt.ready.catch(() => {});   // (a skipped fade: a newer change took over)
  vt.updateCallbackDone.catch(e => console.error(e));
  vt.finished.catch(() => {}).then(() => {
    if (viewTx === tx) viewTx = null;
    if (!viewTx){ delete root.dataset.viewTx; delete root.dataset.viewTxSeq; }
    if (!viewTx || root.dataset.viewTx !== 'disp') delete root.dataset.viewTxDisp;
  });
}
// A new speed: the preview card slides in at it, to show how it feels.
function speedDemo(){
  const pv = displayDialog.querySelector('.dd-preview');
  if (motionReduced() || !pv.animate) return;
  pv.animate([{ opacity: 0, transform: 'translateX(-16px)' }, { opacity: 1, transform: 'none' }], { duration: MX_MS * motionK(), easing: MX_EASE });
}
function openDisplay(fromHistory, opener){
  displayOpener = opener || null;
  syncDisplayForm();
  hideToast();
  displayDialog.showModal();
  // (from the top each time, as the details)
  displayDialog.scrollTop = 0;
  if (!fromHistory) pnlHistoryOpen('display');
}
for (const b of [displayBtn, document.getElementById('displayBtnFoot')]) b.addEventListener('click', () => openDisplay(false, b));
displayDialog.addEventListener('change', e => {
  if (e.target.name === 'dsText') setDisplay('text', e.target.value);
  else if (e.target.name === 'dsFont') setDisplay('font', e.target.value);
  else if (e.target.name === 'dsTheme') setDisplay('theme', e.target.value);
  else if (e.target.name === 'dsColour') setDisplay('colour', e.target.value);
  else if (e.target.name === 'dsSpeed'){ setDisplay('speed', e.target.value); speedDemo(); }
  else if (e.target.name === 'dsPopw') setDisplay('popw', e.target.value);
  else if (e.target.name === 'dsVx') setDisplay('vx', e.target.value);
});
lightDismiss(displayDialog, () => displayDialog.close());
// ---------- GitHub issues (the footer's About) ----------
// "Request a data update" and "Report a problem" open a new issue on GitHub, filled in. The
// build writes each link whole (its title, its template and the data's date), so it works
// without the script; just before it is followed (pressed, focused, clicked or opened from
// its menu) the page adds what the reader is looking at. Nothing is sent from here: GitHub
// shows the issue to edit before it is submitted.
const ISSUE_SCOPE = { program: 'Full program', agenda: 'My agenda', participants: 'Participants' };
function issueView(){
  const day = state.day === 'all' ? 'All week' : DATA.days[state.day]?.label || String(state.day);
  let view = ISSUE_SCOPE[state.scope] || state.scope;
  if (state.scope !== 'participants'){
    view += ', ' + state.layout;
    if (state.layout === 'calendar' && state.scope === 'program' && state.day !== 'all')
      view += ` (${state.programTalks ? 'talks' : 'sessions'}, ${state.orient === 'v' ? 'vertical' : 'horizontal'})`;
  }
  const q = state.scope === 'participants' ? state.pq : state.scope === 'agenda' ? state.aq : state.q;
  const cats = state.scope === 'agenda' ? state.acats : state.cats, all = Object.keys(DATA.cats).length;
  // (the search as code, so the issue shows it as typed; cut by characters, so an emoji
  // at the cut never leaves half of itself, which the link could not encode)
  const qs = q && '`' + Array.from(q.replace(/`/g, "'")).slice(0, 80).join('') + '`';
  // (Participants has no day)
  return (state.scope === 'participants' ? view : `${day}; ${view}`) + (qs ? '; search ' + qs : '') + (cats.size < all ? `; streams: ${cats.size} of ${all}` : '');
}
function issueDisplay(){
  const r = document.documentElement, at = (n, d) => r.getAttribute('data-' + n) || d;
  const mq = q => matchMedia(q).matches;
  return [
    'theme ' + at('theme', `system (${mq('(prefers-color-scheme: dark)') ? 'dark' : 'light'})`),
    'text ' + at('text', 'default'), 'font ' + at('font', 'system'), 'colour ' + at('colour', 'quiet'),
    'contrast ' + at('contrast', mq('(prefers-contrast: more)') ? 'system (more)' : 'standard'),
    'motion ' + at('motion', mq('(prefers-reduced-motion: reduce)') ? 'system (reduced)' : 'system'),
    'speed ' + at('speed', 'default'), 'view changes ' + vxChosen() + (display.vx ? '' : vxAuto ? ` (stepped down, ${vxAuto.ms}ms)` : ' (default)'), 'pop-up width ' + ({ narrow: 'narrower', full: 'full width' }[at('popw', '')] || 'wide (default)'),
  ].join(', ') + (mq('(forced-colors: active)') ? ', forced colours' : '');
}
function issueContext(kind){
  // (a shared agenda's address can be long: the link keeps well within what GitHub takes)
  const href = location.href.length > 1500 ? location.href.slice(0, 1500) + '… (cut short)' : location.href;
  const lines = ['- Page: ' + href];
  if (kind === 'data') lines.push('- Day and view: ' + issueView());
  else lines.push(`- Viewport: ${innerWidth} × ${innerHeight} (pixel ratio ${+devicePixelRatio.toFixed(2)})`,
    '- Display: ' + issueDisplay(), '- Browser: ' + navigator.userAgent.slice(0, 300));
  return lines.join('\n');
}
for (const a of document.querySelectorAll('a[data-issue]')){
  const base = new URL(a.getAttribute('href')), title = base.searchParams.get('title') || '', body = base.searchParams.get('body') || '';
  const refresh = () => {
    try {
      a.href = base.origin + base.pathname + '?title=' + encodeURIComponent(title)
        + '&body=' + encodeURIComponent(body.replace(/\n*$/, '\n') + issueContext(a.dataset.issue) + '\n');
    } catch (e) {}
  };
  for (const ev of ['pointerdown', 'focus', 'click', 'contextmenu']) a.addEventListener(ev, refresh);
}

displayDialog.addEventListener('click', e => {
  if (e.target === displayDialog) return;
  // (the tier the page chose for itself, chosen again: now the reader's, so it stays; a
  // radio already checked sends no change)
  if (e.target.name === 'dsVx' && !display.vx && e.target.checked && e.target.value === vxChosen()) setDisplay('vx', e.target.value);
  else if (e.target.closest('#dsContrast')) setDisplay('contrast', display.contrast === 'high' ? '' : 'high');
  else if (e.target.closest('#dsMotion')){
    // Store an override only when it differs from the device setting.
    const want = !motionReduced();
    setDisplay('motion', want === motionQuery.matches ? '' : (want ? 'reduce' : 'full'));
  } else if (e.target.closest('#dsReset')){
    // (motion and speed go back too, so the fade is decided by the settings being left)
    const hadText = !!display.text, hadFont = !!display.font;
    const reset = () => {
      display = {};
      vxForget();
      window.applyDisplay(display);
      saveDisplay();
      syncDisplayForm();
      fitPlaceholder();
      if (hadText || hadFont) refitCalendars();
      settleReducedMotion();
    };
    if (motionQuery.matches) reset(); else displayFade(reset, hadText);
    toast('Display options reset');
  }
});
displayDialog.addEventListener('close', () => {
  pnlHistoryClose();
  const b = displayOpener && displayOpener.isConnected && displayOpener.getClientRects().length ? displayOpener : displayBtn;
  displayOpener = null;
  b.focus();
});
for (const q of [motionQuery, darkQuery, PHONE_MQ]){
  const sync = () => { if (q === motionQuery) settleReducedMotion(); if (displayDialog.open) syncDisplayForm(); };
  if (q.addEventListener) q.addEventListener('change', sync); else if (q.addListener) q.addListener(sync);
}
window.addEventListener('storage', e => {
  if (e.key !== DISPLAY_KEY && e.key !== null) return;
  const was = display;
  display = readDisplay();
  window.applyDisplay(display);
  settleReducedMotion();
  syncDisplayForm();
  // (another tab chose a new font: measure the calendars again once it is in)
  if (was.font !== display.font) (display.font ? archivoReady() : Promise.resolve()).then(() => { fitPlaceholder(); refitCalendars(); });
});

// ---------- move to another device ----------
const moveDialog = document.getElementById('moveDialog');
const APP_ID = 'aip2026-program';
let moveTrigger = null, pendingImport = null;
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
function agendaIds(){ return agendaSaved().map(it => it.t ? it.t.id : it.s.id); }
// QR code as SVG with a 4-module quiet zone, dark on light in both colour schemes;
// null when the text needs a code too dense to scan reliably.
function qrSvg(text){
  for (const level of ['L']){
    let qr;
    try { qr = qrcode(0, level); qr.addData(text, 'Byte'); qr.make(); }
    catch (e) { continue; }
    const n = qr.getModuleCount(), q = 4, size = n + 2 * q;
    if (n > 117) continue;  // past version 25 the modules get too small to scan from a screen
    let d = '';
    for (let r = 0; r < n; r++){
      for (let c = 0; c < n; c++){
        if (!qr.isDark(r, c)) continue;
        let w = 1;
        while (c + w < n && qr.isDark(r, c + w)) w++;
        d += `M${c + q} ${r + q}h${w}v1h-${w}z`;
        c += w - 1;
      }
    }
    return { modules: size, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code of your agenda link"><rect class="qr-bg" width="${size}" height="${size}"/><path class="qr-fg" d="${d}"/></svg>` };
  }
  return null;
}
function renderMoveSend(){
  const box = document.getElementById('moveSend');
  const ids = agendaIds();
  document.getElementById('moveCopyFallback').hidden = true;
  if (!ids.length){
    box.innerHTML = '<p class="md-note">Your agenda is empty on this device, so there is nothing to send yet. To bring an agenda here, use the options below.</p>';
    return;
  }
  const link = linkTo('agenda=' + ids.join(','));
  const qr = qrSvg(link);
  const local = !/^https?:$/.test(location.protocol);
  const n = countWord(agendaItems().length, 'item');
  // On a phone (touch or a narrow screen) the QR code would be scanned by... the same
  // phone: lead with Share, Copy and the file, and keep the QR code for another phone.
  const phone = matchMedia('(pointer: coarse)').matches || PHONE_MQ.matches;
  const canShare = typeof navigator.share === 'function';
  const qrHtml = cap => qr
    ? `<div class="qr-box" style="--qr-size:${Math.max(260, Math.min(360, qr.modules * 4))}px">${qr.svg}</div><p class="qr-cap">${cap}</p>`
    : `<p class="md-warn">Your agenda (${n}) is too long for a QR code that phones can read reliably. Use Copy link, the agenda code or the file instead.</p>`;
  const buttons = `<div class="md-row">
      ${phone && canShare ? '<button type="button" class="toggle primary" data-move-share>Share link&#8230;</button>' : ''}
      <button type="button" class="toggle" data-move-copy="link">Copy link</button>
      <button type="button" class="toggle" data-move-copy="code">Copy agenda code</button>
      <button type="button" class="toggle" id="moveDownload">Download file</button>
    </div>`;
  const warn = local ? `<p class="md-warn">This page is open from a file on this computer, so the ${phone ? 'link and QR code only work' : 'QR code and link only work'} here. The agenda code and the file work on any device.</p>` : '';
  const note = `<p class="md-note">On the other device, open the link; or open this page there, open <b>My agenda</b>, then <b>Export</b>, then <b>Move to another device</b>, and paste the code or import the file.</p>`;
  box.innerHTML = phone
    ? `<p class="md-lead">Send your agenda (${n}) to your other device: share or copy the link, or save the file.</p>` + buttons + warn + note +
      (qr ? `<details class="md-qr"><summary>Show QR code (to scan with another phone)</summary>${qrHtml('Scan this with the other phone’s camera to open your agenda there, then tap <b>Add</b>.')}</details>` : qrHtml(''))
    : qrHtml(`Scan with your phone’s camera to open your agenda (${n}) there, then tap <b>Add</b>.`) + warn + buttons + note;
}
function openMoveDialog(trigger, fromHistory){
  moveTrigger = trigger;
  pendingImport = null;
  renderMoveSend();
  // a pasted code stays until it is imported (a tap outside the box closes it)
  showImportResult('');
  hideToast();
  moveDialog.showModal();
  moveDialog.scrollTop = 0;
  if (!fromHistory) pnlHistoryOpen('move');
}
lightDismiss(moveDialog, () => moveDialog.close());
moveDialog.addEventListener('close', () => {
  pnlHistoryClose();
  pendingImport = null;
  const back = [moveTrigger, document.getElementById('moveAgenda'), document.getElementById('builderTitle')]
    .find(el => el && el.isConnected && el.getClientRects().length);
  back?.focus({ preventScroll: true });
});
document.getElementById('moveAgenda').addEventListener('click', () => { exportSay(''); openMoveDialog(exportBtn); });
document.getElementById('builder').addEventListener('click', e => {
  const b = e.target.closest('[data-open-move]');
  if (b) openMoveDialog(b);
});
async function copyFromDialog(text, what){
  const fallback = document.getElementById('moveCopyFallback');
  try {
    await navigator.clipboard.writeText(text);
    fallback.hidden = true;
    toast(what + ' copied');
  } catch (e) {
    const input = document.getElementById('moveCopyBox');
    fallback.hidden = false;
    input.value = text;
    input.focus();
    input.select();
  }
}
moveDialog.addEventListener('click', async e => {
  if (e.target.closest('[data-move-share]')){
    const url = linkTo('agenda=' + agendaIds().join(','));
    try { await navigator.share({ title: 'My AIP Congress 2026 agenda', url }); }
    catch (err) { if (!err || err.name !== 'AbortError') copyFromDialog(url, 'Link'); }
    return;
  }
  const copy = e.target.closest('[data-move-copy]');
  if (copy){
    const ids = agendaIds().join(',');
    if (copy.dataset.moveCopy === 'link') copyFromDialog(linkTo('agenda=' + ids), 'Link');
    else copyFromDialog(ids, 'Agenda code');
    return;
  }
  if (e.target.closest('#moveDownload')){
    const file = JSON.stringify({ app: APP_ID, version: 1, exported: new Date().toISOString(), items: agendaIds() }, null, 2) + '\n';
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
      a.download = 'aip-congress-2026-my-agenda.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Saved aip-congress-2026-my-agenda.json');
    } catch (err) {
      copyFromDialog(file, 'File contents');
    }
    return;
  }
  const act = e.target.closest('[data-import]');
  if (act && pendingImport){
    const { ids, fresh } = pendingImport;
    pendingImport = null;
    document.getElementById('importText').value = '';
    if (act.dataset.import === 'merge'){
      const before = agendaItems().length;
      mergeIntoAgenda(fresh);
      moveDialog.close();
      toast(addedMessage(before));
    } else {
      const n = mergeSaved(agendaSaved(new Set(ids))).length;
      replaceStars(ids, `Agenda replaced with ${countWord(n, 'imported item')}`);
      moveDialog.close();
      document.getElementById('undoBtn').focus();
    }
  }
});

// Reads a pasted link (…#agenda=…), an agenda code (id,id,…) or an exported file.
function parseAgendaInput(text){
  const raw = (text || '').trim();
  if (!raw) return { error: 'Paste a link, an agenda code or the contents of an agenda file first.' };
  let ids;
  if (/^[\[{]/.test(raw)){
    let obj;
    try { obj = JSON.parse(raw); }
    catch (e) { return { error: 'This looks like an agenda file, but it isn’t complete or valid. Download the file again, or copy the agenda code instead.' }; }
    const ours = obj && !Array.isArray(obj) && obj.app === APP_ID;
    const list = Array.isArray(obj) ? obj : obj && Array.isArray(obj.items) ? obj.items : null;
    if (ours && !list) return { error: 'This agenda file has no list of items. It may be damaged: download it again, or copy the agenda code instead.' };
    if (Array.isArray(obj) && !obj.every(x => typeof x === 'string')) return { error: 'This isn’t an AIP Congress 2026 agenda. Paste a link, an agenda code or the file from “Download file”.' };
    if (!list || (obj && obj.app && obj.app !== APP_ID)) return { error: 'This file isn’t an AIP Congress 2026 agenda. Use the file from “Download file”.' };
    ids = list.filter(x => typeof x === 'string').map(x => x.trim());
  } else {
    const m = /[#?&]agenda=([^&#\s]*)/.exec(raw);
    // A real URL (scheme://… or a known non-hierarchical scheme) without agenda= is a link without an agenda;
    // anything else with a "Label:" prefix (e.g. "Agenda: c1,c2") is read as a code after the label.
    if (!m && /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:file|mailto|data|blob|about|javascript):)|^www\./i.test(raw)) return { error: 'This link doesn’t carry an agenda. Use the link from “Copy link” or “Share link”.' };
    let code = m ? m[1] : raw.replace(/^[^:,;\n]{1,60}:\s*/, '');
    try { code = decodeURIComponent(code); } catch (e) {}
    ids = code.split(/[\s,;]+/).filter(Boolean);
  }
  const unique = [...new Set(ids)];
  const items = resolveAgendaIds(unique);
  if (!items.length) return { error: unique.length
    ? 'Nothing in it matches a session or talk in this program. Check that the whole link or code was copied.'
    : 'No sessions or talks found in it.' };
  return { items, unknown: unique.length - items.length };
}
function showImportResult(html, error){
  const el = document.getElementById('importResult');
  el.classList.toggle('error', !!error);
  el.innerHTML = html;
}
function previewImport(text){
  const r = parseAgendaInput(text);
  if (r.error){ pendingImport = null; showImportResult(esc(r.error), true); return; }
  const ids = r.items.map(it => it.id);
  const fresh = ids.filter(id => !state.starred.has(id));
  pendingImport = { ids, fresh };
  const t = agendaTally(r.items);
  const have = agendaItems().length;
  const same = !fresh.length && state.starred.size === ids.length;
  showImportResult(`<p><b>Found ${countWord(t.n, 'item')}</b> (${t.words}): ${t.fresh} new${t.have ? `, ${t.have} already in your agenda` : ''}.${r.unknown ? ` ${r.unknown} unknown code${r.unknown === 1 ? ' was' : 's were'} skipped.` : ''}</p>
    ${same ? '<p>Your agenda already matches it exactly.</p>'
      : have ? `<p>Add keeps your ${have} saved item${have === 1 ? '' : 's'}; Replace swaps ${have === 1 ? 'it' : 'them'} for this list (you can undo).</p>` : ''}
    <div class="md-row">${fresh.length ? `<button type="button" class="toggle primary" data-import="merge">${addLabel(t.fresh, fresh.length)} to my agenda</button>` : ''}${have && !same ? `<button type="button" class="toggle" data-import="replace">Replace my agenda</button>` : ''}</div>
    <details><summary>See what’s in it</summary>${agendaPreviewList(r.items)}</details>`);
  document.querySelector('#importResult [data-import]')?.focus();
}
document.getElementById('importTextBtn').addEventListener('click', () => previewImport(document.getElementById('importText').value));
document.getElementById('importFileBtn').addEventListener('click', () => document.getElementById('importFile').click());
document.getElementById('importFile').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 1e6){ showImportResult('That file is too large to be an agenda file.', true); return; }
  let text;
  try { text = await file.text(); }
  catch (err) { showImportResult('This file couldn’t be read. Try again, or paste its contents below.', true); return; }
  previewImport(text);
  if (!pendingImport) document.getElementById('importFileBtn').focus();
});

// ---------- start ----------
const stickyWrap = document.querySelector('.sticky-wrap');
// --toolbar-h is what the toolbar covers: sticky rulers and heads sit right under it.
// --toolbar-full is its unfolded height, for sizes that should not change as it folds.
// TB.h is that height as the page has it now (what scripts read: tbEdge). The root is
// told at once when the bar changes size of itself (a resize, the search box on a
// phone), but not when it folds or unfolds: a new value on the root restyles every
// element on the page, which held up the fold's first and last frames. Meanwhile the
// heads stuck under the bar have the edge as their own (tbCompact), and what reads it only
// when the page moves to something (the scroll margins that land a card, a bar or a
// heading under the bar; a panel's height) has it by then: the root is brought up to date
// (tbRootSync) on the reader's next click, press or key, a new address or a resize, ahead
// of anything that could move the page.
function syncToolbarHeight(){
  if (TB.anim || TB.shift) return;
  const px = Math.round(stickyWrap.getBoundingClientRect().height), root = document.documentElement.style;
  if (!TB.on && !stickyWrap.classList.contains('tb-anim') && TB.fullCss !== px){ TB.fullCss = px; root.setProperty('--toolbar-full', px + 'px'); }
  TB.h = px;
  // (the bar whole, as this view has it: kept for the next change to it, tbPredict)
  if (!TB.on && !stickyWrap.classList.contains('tb-anim')) TB.hBy.set(tbViewKey(), px);
  // (the height a fold has just ended at waits for tbRootSync; any other change is now)
  if (px === TB.foldPx) return;
  TB.foldPx = -1;
  tbRootSync();
}
function tbRootSync(){
  if (TB.anim){ TB.sync = true; return; }
  TB.sync = false;
  if (TB.rootH !== TB.h){ TB.rootH = TB.h; document.documentElement.style.setProperty('--toolbar-h', TB.h + 'px'); }
  if (TB.lv.length){ for (const el of TB.lv){ el.style.removeProperty('--toolbar-h'); if (el._tbTop) el.style.top = ''; el._tbE = el._tbTop = undefined; } TB.lv = []; }
}
// A change of view that changes the bar (List <-> Calendar: it takes or leaves the
// calendar's switches; Full program <-> My agenda in the list) set the root's new height
// after the new view was drawn (syncToolbarHeight, from its click), and so had every
// element restyled twice: once for the new view, at its first measure, and once more for
// the root's new value, at the next (layLand's first rect). The height the bar had when
// last measured in the view it goes to (by what decides its parts: layout, scope, orient,
// level, the week or a day, a search or a group in force, the text size and font; the
// width only through the resize that forgets them all) is set on the root here, after
// showView has hidden and shown its parts and before the new view is drawn, so the one
// restyle covers both. syncToolbarHeight still measures it after, as before, and sets it
// again only if this was wrong (a first visit, a bar that wraps otherwise), so the page
// ends as it did. Only from a bar at rest (not folded, folding, moving with a change, or
// owing a sync), and only by a caller that syncs right after (showView's tb), so a wrong
// guess never stands.
const tbViewKey = () => { const de = document.documentElement.dataset; return [state.layout, state.scope, state.orient, state.programTalks ? 1 : 0, state.day === 'all' ? 'w' : 'd', state[searchKey()] ? 'q' : '', state.group || '', de.text || '', de.font || ''].join('|'); };
window.addEventListener('resize', () => TB.hBy.clear(), true);
function tbPredict(){
  if (TB.anim || TB.shift || TB.on || TB.sync || TB.lv.length || TB.foldPx !== -1 || TB.rootH !== TB.h || TB.fullCss !== TB.h || stickyWrap.classList.contains('tb-anim')) return;
  const px = TB.hBy.get(tbViewKey());
  if (px === undefined || px === TB.rootH) return;
  const root = document.documentElement.style;
  TB.rootH = TB.fullCss = px;
  root.setProperty('--toolbar-h', px + 'px');
  root.setProperty('--toolbar-full', px + 'px');
}
// the bar's edge in px, as --toolbar-h has it (for scripts that place things under it)
const tbEdge = () => TB.h;
// Scrolled down past the toolbar, it folds to one slim row (tbCompact): the day tabs (the
// Program / My agenda / Participants switch in a view without them), a search button and
// Now. A quick upward scroll, focusing the toolbar, opening Streams or pressing / unfolds it. Only
// the reader's own scrolling (wheel, touch, keys, scrollbar) folds or unfolds it, so jumps
// made by the page (deep links, the A–Z rail, View in program) land under the bar as it is.
// While folded, a bottom margin makes up the height it lost, so nothing below it moves.
// (tbCompact: the fold and unfold move a clip, not the height, and the heads stuck under
// the bar move with its edge)
const TB = { on: false, full: 0, fullPx: 0, last: window.scrollY, acc: 0, raf: 0, input: -1e9, drag: false, anim: null,
  h: 0, rootH: -1, fullCss: -1, foldPx: -1, sync: false, lv: [], slim: 0, slimKey: '', fullKey: '', flipT: -1e9, later: 0, out: [], shift: null, hBy: new Map() };
for (const t of ['keydown', 'focusin', 'click']) window.addEventListener(t, tbRootSync, { capture: true, passive: true });
// (a touch on the page starts a scroll as often as a tap: a tap's click brings it)
window.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') tbRootSync(); }, { capture: true, passive: true });
for (const t of ['hashchange', 'popstate', 'resize', 'storage']) window.addEventListener(t, tbRootSync, true);
const searchMini = document.getElementById('searchMini');
function tbPaintMini(){
  const q = state[searchKey()] || '';
  document.getElementById('searchMiniQ').textContent = q;
  searchMini.setAttribute('aria-label', q ? `Search: ${q}` : (state.scope === 'participants' ? 'Search participants' : state.scope === 'agenda' ? 'Search my agenda' : 'Search the program'));
}
// What sticks under the toolbar (its top is var(--toolbar-h) plus or minus a constant). As
// the bar folds or unfolds, each of these in sight moves with its edge, frame by frame (a
// translate from where it was to where it will be, on the compositor), instead of jumping
// when the fold ends: each is given the edge the bar is moving to as its own --toolbar-h.
const TB_FOLLOW = '.hz-top, .vt-head, .vt-corner, .vt-hbar, .vt-picker, .vt-lh, .week-rul, .block-time, .pp-rail';
// Their places, from one pass of getBoundingClientRect: each one's offset from the edge
// (its top less the --toolbar-h it has) is read once and kept (per width, where a phone's
// layout differs, or a new text size). One in a list block the page has not laid out (content-visibility) is
// passed over unread: reading it would lay that block out.
function tbFollowers(){
  const out = [], all = document.querySelectorAll(TB_FOLLOW), key = innerWidth + 'x' + innerHeight + 'r' + remPx();
  out.all = all;
  for (const el of all){
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) continue;
    if (el._tbKey !== key){
      const cs = getComputedStyle(el);
      el._tbKey = key;
      el._tbOff = cs.position === 'sticky' ? parseFloat(cs.top) - tbEdgeOf(el) : NaN;
    }
    if (!Number.isFinite(el._tbOff)) continue;
    const r = el.getBoundingClientRect();
    if (!r.height || r.bottom < 0 || r.top > innerHeight) continue;
    // (where it shows: mid-fold, with the translate it is moving by)
    out.push({ el, h: r.height, y: r.top });
  }
  return out;
}
// the edge an element under the bar has: its own (mid-fold, or since), else the root's
const tbEdgeOf = el => el._tbE ?? TB.rootH;
// The view's own head (the day calendars' heads and the week's ruler: each the first thing
// in its box): the toolbar folds only once the head has scrolled up to where it sits under
// the slim bar, so the head rides up with it. When browsing slowly upward the
// head can leave its sticky position naturally, without forcing the toolbar open.
const TB_HEADS = '#agenda .hz-day > .hz-top, .week-sx > .week-rul, .vt-sx > .vt-hbar, .vt-grid > .vt-head';
function tbHeadState(slimH, fullH){
  let loose = false, any = false;
  for (const el of document.querySelectorAll(TB_HEADS)){
    const box = el.parentElement, r = box.getBoundingClientRect();
    if (!r.height || r.bottom < 0 || r.top > innerHeight) continue;
    // its place under the bar, relative to the bar's edge (a constant: read while still;
    // mid-fold, against the edge it has of its own)
    if (!el.getAnimations().length) el._tbHOff = parseFloat(getComputedStyle(el).top) - tbEdgeOf(el);
    const off = el._tbHOff;
    if (!Number.isFinite(off)) continue;
    const sFull = fullH + off, sSlim = slimH + off;
    // (near its box's end, the box pushes it out: that is not the bar's doing)
    if (r.bottom < sFull + el.offsetHeight + 2) continue;
    any = true;
    // stuck under the full bar now, it would come loose under the slim one
    if (r.top < sFull - 0.5 && r.top >= sSlim - 0.5) loose = true;
  }
  return any ? { loose } : null;
}
// The slim bar's height, kept from its last fold (a guess on the low side before that:
// the fold then waits a little longer, never less).
const tbSlimKey = () => innerWidth + (document.getElementById('daytabs').hidden ? 'n' : 't');
function tbSlimH(){ return TB.slimKey === tbSlimKey() ? TB.slim : 40; }
// A fold's animations stop, and the values they started from inline go (the heads keep
// the edge they were given: tbRootSync)
function tbAnimEnd(run){
  clearTimeout(run.tm); cancelAnimationFrame(run.raf);
  for (const x of [run.a, run.e, ...run.f, ...run.m]) if (x) x.cancel();
  stickyWrap.style.clipPath = '';
  stickyWrap.style.removeProperty('--tb-edge');
  for (const el of run.fe) el.style.translate = '';
  for (const el of run.me){
    el.style.translate = ''; el.style.opacity = ''; el.style.zIndex = '';
    if (!el.style.length) el.removeAttribute('style');
  }
  tbOutEnd();
  if (TB.anim === run) TB.anim = null;
}
// A change at once (tbCompact without motion: at the top of the page, which a slow scroll
// up reaches still folded, so now most unfolds) runs no animation of its own over the parts
// coming back, which an animated unfold's would have replaced. So each part, and what in it
// a fold moves (Display's word, the late day tabs), is first put at rest: the fold's own
// animations on it cancelled (WAAPI's of opacity and translate only: not the day tabs' CSS
// fades, nor their slide), its inline opacity, translate, z-index and clip-path taken off,
// tb-out gone. (Not what left the parts blank in Safari: that was the bar's backdrop-filter,
// see styles.css. A guarantee all the same, and cheap: one pass, at most a few writes.)
function tbPartsRest(){
  const ours = a => !(window.CSSAnimation && a instanceof CSSAnimation) && !(window.CSSTransition && a instanceof CSSTransition)
    && a.effect?.getKeyframes?.().every(k => Object.keys(k).every(p => ['opacity', 'translate', 'offset', 'easing', 'composite', 'computedOffset'].includes(p)));
  const els = [...TB_PARTS, displayBtn.querySelector('.db-l'), ...document.querySelectorAll('#daytabs > .daytab')].filter(Boolean);
  for (const el of els){
    for (const a of el.getAnimations()) if (ours(a)) a.cancel();
    if (el.style.opacity || el.style.translate || el.style.zIndex || el.style.clipPath){
      el.style.opacity = el.style.translate = el.style.zIndex = el.style.clipPath = '';
      if (!el.style.length) el.removeAttribute('style');
    }
  }
  tbOutEnd();
}
// The bar's own parts, which move from where they showed to where they come to rest as
// it folds and unfolds (tbCompact): the day tabs, the view switches, the search box or
// its button, Streams, Now, Display, the group pill and the result line. (The search box
// and its button stand in for each other.)
const TB_PARTS = ['#daytabs', '.toolbar>.schedule-nav', '.searchbox', '#searchMini', '#filterMenu', '#nowBtn', '#displayBtn', '.toolbar>.grpill', '.toolbar>.result-row'].map(s => stickyWrap.querySelector(s));
const TB_SEARCH = 2, TB_MINI = 3;
// Those the folded bar leaves out that fade as they go, and the one the unfolded bar
// leaves out. (Not the view switches, where the folded bar shows the day tabs: they go at
// once, as the tabs move up into their place. Kept drawn while they faded, they were the
// most of what the fold's first frame had to work out again.)
const tbLeaving = on => on ? [TB_SEARCH, 4, 7, 8] : [TB_MINI];
// Where each part shows (with what it is moving by, mid-fold), in one pass of reads; null
// for one not in sight (not shown, or the phone's one-pixel result line). Mid-fold, how
// solid each is too; and for those the new row leaves out, how they are laid out.
function tbPartsAt(mid, leaving){
  return TB_PARTS.map((el, i) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return null;
    const out = leaving.includes(i), cs = mid || out ? getComputedStyle(el) : null;
    return { r, o: mid ? +cs.opacity : 1, d: out ? cs.display : '', g: out ? cs.gap : '' };
  });
}
// A part the bar's new form leaves out stays where it showed, out of the row (tb-out: the
// row is laid out without it), while it fades on its way; it goes when the fold ends.
function tbOut(el, at, w){
  const s = el.style;
  // (it keeps no keyboard focus meanwhile, as it would not once gone)
  if (el.contains(document.activeElement)) document.activeElement.blur();
  s.setProperty('--tb-ox', at.r.left - w.left + 'px');
  s.setProperty('--tb-oy', at.r.top - w.top + 'px');
  s.setProperty('--tb-ow', at.r.width + 'px');
  s.setProperty('--tb-oh', at.r.height + 'px');
  s.setProperty('--tb-od', at.d);
  s.setProperty('--tb-og', at.g);
  el.classList.add('tb-out');
  TB.out.push(el);
}
function tbOutEnd(){
  for (const el of TB.out){
    el.classList.remove('tb-out');
    for (const p of ['--tb-ox', '--tb-oy', '--tb-ow', '--tb-oh', '--tb-od', '--tb-og']) el.style.removeProperty(p);
    if (!el.style.length) el.removeAttribute('style');
  }
  TB.out = [];
}
// How the bar's parts move as it folds or unfolds, over the fold's own time and easing,
// each by a translate (the compositor's: nothing is laid out per frame), from where it
// showed to where it comes to rest. One in both rows keeps its top left corner on the way
// (the day tabs and Display change size: the first tab, the tabs' names and Display's
// icon stay where they were). One in only one of the rows fades as it goes with the part
// nearest it in that row (the view switches come in with the day tabs, Streams and the
// result line with Now); the search box and its button, which stand in for each other, go
// together, their right ends level, the box fading out as the button fades in. What
// fades out starts over the new row, so the first frame shows what was there, and has gone
// by half way, before it can cross much of what moves past it; what fades in (but the
// search button) passes under what stays, the search box only once it is most of the way
// (it comes past Streams). The day tabs the narrower strip had out of sight (Fri, behind
// Now and Display) come in as those move off them (late). Mid-way through a fold, each
// starts from where it had got to and as solid as it was, so a quick turn back goes back
// from there.
function tbMorph(P0, P1, late){
  const out = [], cy = r => r.top + r.height / 2, xy = (x, y) => `${x}px ${y}px`;
  const shared = [], dy = [];
  P0.forEach((a, i) => { if (a && P1[i]){ shared.push(i); dy[i] = a.r.top - P1[i].top; } });
  const near = (at, rect) => {
    let j = -1, d = Infinity;
    for (const k of shared){ const dd = Math.abs(cy(rect(k)) - cy(at)); if (dd < d){ d = dd; j = k; } }
    return j;
  };
  const pair = i => i === TB_SEARCH ? TB_MINI : i === TB_MINI ? TB_SEARCH : -1;
  // (one animation each, on the fold's own easing: what fades in waits for the first part
  // of the way, what fades out has gone before the last)
  const fadeIn = (t0, o = 0.3) => [{ translate: t0, opacity: 0 }, { opacity: 0, offset: o }, { translate: '0px 0px', opacity: 1 }];
  TB_PARTS.forEach((el, i) => {
    const a = P0[i], b = P1[i], k = pair(i);
    if (a && b){
      const x = a.r.left - b.left, y = a.r.top - b.top, t0 = xy(x, y);
      if (a.o < 0.99) out.push({ el, kf: [{ translate: t0, opacity: a.o }, { translate: '0px 0px', opacity: 1 }] });
      else if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) out.push({ el, kf: [{ translate: t0 }, { translate: '0px 0px' }] });
      // (Display's word, which only the unfolded bar shows, comes in as the button widens)
      if (el === displayBtn && b.width - a.r.width > 2) out.push({ el: displayBtn.querySelector('.db-l'), kf: [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }] });
    } else if (b){
      let x = 0, y = 0;
      const c = k >= 0 ? P0[k] : null, j = c ? -1 : near(b, j => P1[j]);
      if (c){ x = c.r.right - b.right; y = cy(c.r) - cy(b); }
      else if (j >= 0) y = dy[j];
      out.push({ el, under: !c || i === TB_SEARCH, kf: fadeIn(xy(x, y), i === TB_SEARCH ? 0.6 : 0.3) });
    } else if (a && el.classList.contains('tb-out')){
      let x = 0, y = 0;
      const c = k >= 0 ? P1[k] : null, j = c ? -1 : near(a.r, j => P0[j].r);
      if (c){ x = c.right - a.r.right; y = cy(c) - cy(a.r); }
      else if (j >= 0) y = -dy[j];
      out.push({ el, kf: [{ translate: '0px 0px', opacity: a.o }, { opacity: 0, offset: 0.5 }, { translate: xy(x, y), opacity: 0 }] });
    }
  });
  for (const el of late) out.push({ el, kf: [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }] });
  return out;
}
// the bar's height in its own pixels, fractions kept (so holding it moves nothing below)
const tbBoxH = () => parseFloat(getComputedStyle(stickyWrap).height) || stickyWrap.offsetHeight;
function tbCompact(on, animate = true){
  if (on === TB.on) return;
  if (TB.shift) tbShiftEnd(TB.shift);
  // Mid-way through a fold or unfold: the edge it had reached (the new one starts there),
  // and the heads where they had got to.
  const run = TB.anim, follow = tbFollowers(), tabs = document.getElementById('daytabs');
  const notabs = on && (tabs.hidden || getComputedStyle(tabs).display === 'none');
  const motion = animate && !motionReduced() && !!stickyWrap.animate;
  // (the bar's parts where they show, in the same pass of reads: mid-fold, where they had
  // got to)
  const leaving = tbLeaving(on);
  const parts0 = motion ? tbPartsAt(!!run, leaving) : null, w0 = motion ? stickyWrap.getBoundingClientRect() : null;
  let vis = null;
  if (run){
    // (no progress yet: it was made this frame and has not started, so the bar still shows
    // where it started from, the value set inline; a finished one holds its end, at 1)
    const p = run.a.effect.getComputedTiming().progress;
    vis = p === null ? run.from : run.from + (run.to - run.from) * p;
    tbAnimEnd(run);
  }
  let h0, h1, h1px, parts1 = null;
  const late = [];
  if (motion){
    // The bar's box keeps the room it takes now (its height and the margin under it) while
    // the row in it changes, so nothing under it moves, not even for a moment: a page that
    // moved under the bar and back could be scrolled by the browser to keep in place what
    // the reader sees (scroll anchoring: an unfold near the top of a day's calendar jumped
    // the page by the fold's height). The new height is read where the bar's row now ends.
    // (Folding, the bar has its own height, the full one: it is still, or unfolding, which
    // leaves the height its own.)
    const cs = getComputedStyle(stickyWrap), box = parseFloat(cs.height) || stickyWrap.offsetHeight;
    const m0 = parseFloat(stickyWrap.style.marginBottom) || 0, below = parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
    h0 = vis ?? box;
    if (on){
      TB.full = box + m0;
      TB.fullPx = stickyWrap.getBoundingClientRect().height + m0;
    }
    stickyWrap.style.height = box + m0 + 'px';
    stickyWrap.style.marginBottom = '';
    stickyWrap.classList.add('tb-anim');
    TB.on = on;
    TB.flipT = performance.now();
    // (what the new row leaves out stays where it showed, out of the row, as it fades)
    for (const i of leaving) if (i >= 0 && parts0[i]) tbOut(TB_PARTS[i], parts0[i], w0);
    if (on){ stickyWrap.classList.toggle('tb-notabs', notabs); tbPaintMini(); }
    stickyWrap.classList.toggle('tb-compact', on);
    h1 = h1px = stickyWrap.querySelector('.toolbar').getBoundingClientRect().bottom - stickyWrap.getBoundingClientRect().top + below;
    // where the parts come to rest (the same layout: nothing has been written since)
    parts1 = TB_PARTS.map(el => {
      if (el.classList.contains('tb-out')) return null;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 ? r : null;
    });
    // (unfolding, the day tabs that were mostly out of the strip's sight)
    const t0 = parts0[0], t1 = parts1[0];
    if (!on && t0 && t1 && t1.width > t0.r.width + 2)
      for (const t of tabs.querySelectorAll('.daytab')){
        const r = t.getBoundingClientRect();
        if (r.width && r.left + r.width / 2 - t1.left > t0.r.width) late.push(t);
      }
  } else {
    // (at once, as at the top of the page: every part at rest first, tbPartsRest)
    tbPartsRest();
    stickyWrap.classList.remove('tb-anim');
    stickyWrap.style.height = '';
    if (run) stickyWrap.style.marginBottom = '';
    h0 = vis ?? tbBoxH();
    if (on){
      const m0 = parseFloat(stickyWrap.style.marginBottom) || 0;
      TB.full = tbBoxH() + m0;
      TB.fullPx = stickyWrap.getBoundingClientRect().height + m0;
    }
    TB.on = on;
    TB.flipT = performance.now();
    if (on){ stickyWrap.classList.toggle('tb-notabs', notabs); tbPaintMini(); }
    stickyWrap.classList.toggle('tb-compact', on);
    h1 = tbBoxH();
    h1px = stickyWrap.getBoundingClientRect().height;
  }
  const m1 = on ? Math.max(0, TB.full - h1) : 0;
  if (on){
    TB.slim = h1px;
    TB.slimKey = tbSlimKey();
    // the chosen day stays in view in the sideways-scrolling tabs
    const t = tabs.querySelector('[aria-pressed="true"]');
    if (t) tabs.scrollLeft = Math.max(0, dayTabLeft(tabs, t) - (tabs.clientWidth - t.offsetWidth) / 2);
  }
  // the edge it is moving to, as the page will have it: the heads under it take it now
  // (all of them, not only those in sight: one scrolled up to the edge meanwhile sticks at
  // the new edge, as it would have before). One whose place is known is given its top
  // (only it restyles); the rest the edge as their own --toolbar-h (with what is in them).
  const e1 = Math.round(h1px), placed = new Set(follow.map(f => f.el));
  for (const el of follow.all){
    if (placed.has(el) && !el.classList.contains('pp-rail')){ el.style.top = e1 + el._tbOff + 'px'; el._tbTop = true; }
    else { el.style.setProperty('--toolbar-h', e1 + 'px'); if (el._tbTop){ el.style.top = ''; el._tbTop = false; } }
    el._tbE = e1;
    if (!TB.lv.includes(el)) TB.lv.push(el);
  }
  const done = () => {
    if (TB.anim) tbAnimEnd(TB.anim);
    tbOutEnd();
    stickyWrap.classList.remove('tb-anim');
    stickyWrap.style.height = '';
    stickyWrap.style.marginBottom = m1 ? m1 + 'px' : '';
    TB.foldPx = e1;
    syncToolbarHeight();
    if (TB.sync) tbRootSync();
    hzStuck();
  };
  if (motion && Math.abs(h1 - h0) > 1){
    // While it moves, the bar keeps its full height in the page (folding, the slim row at
    // its top) and only the part of it that shows changes (a clip: no layout per frame);
    // the bottom margin takes over the height it lost when it has folded. The space it
    // takes in the page stays the same throughout.
    const full = on ? TB.full : h1, ms = MO_L * motionK();
    // (unfolding, it takes its own height: the full one)
    if (!on) stickyWrap.style.height = '';
    // Where each head in sight comes to rest with the new edge: the bar holds its full
    // height, so the page under it is where it was, and each one's place is read as it is
    // (stuck under the bar, in its own place lower down, or pushed up by the end of its
    // box), in one pass.
    const land = follow.map(f => f.el.getBoundingClientRect());
    // (each animated value is also set inline where it starts, held at its end until done:
    // the frame the animations are made in may be drawn before they apply)
    const opt = { duration: ms, easing: EASE, fill: 'forwards' };
    stickyWrap.style.clipPath = `inset(0 0 ${full - h0}px 0)`;
    const a = stickyWrap.animate([{ clipPath: `inset(0 0 ${full - h0}px 0)` }, { clipPath: `inset(0 0 ${full - h1}px 0)` }], opt);
    // the edge: the bar's own border sits at the bottom of its full box, under the clip
    stickyWrap.style.setProperty('--tb-edge', (h0 - 1) + 'px');
    let e = null;
    try { e = stickyWrap.animate([{ transform: `translateY(${h0 - 1}px)` }, { transform: `translateY(${h1 - 1}px)` }],
      { ...opt, pseudoElement: '::after' }); } catch (_) {}
    TB.anim = { a, e, f: [], fe: [], m: [], me: [], from: h0, to: h1, px: h1px };
    const morph = tbMorph(parts0, parts1, late);
    // the heads in sight: from where they showed to where they come to rest, by a translate
    // (the compositor's). One whose height follows the edge too (the A–Z rail, the
    // screen's height less the bar's, its letters centred in it) is laid out at its end and
    // moved by where its letters were. (All the starting values are written before any
    // animation is made: no style is worked out in between.)
    const moves = [];
    follow.forEach((f, i) => {
      const r = land[i];
      const dy = f.el.classList.contains('pp-rail') ? (f.y + f.h / 2) - (r.top + r.height / 2) : f.y - r.top;
      if (Math.abs(dy) > 0.5) moves.push([f.el, `0 ${dy}px`]);
    });
    for (const [el, tr] of moves) el.style.translate = tr;
    for (const { el, kf, under } of morph){
      if (kf[0].translate) el.style.translate = kf[0].translate;
      if (kf[0].opacity != null) el.style.opacity = kf[0].opacity;
      if (under) el.style.zIndex = '-1';
    }
    for (const [el, tr] of moves){
      TB.anim.fe.push(el);
      TB.anim.f.push(el.animate([{ translate: tr }, { translate: '0 0' }], opt));
    }
    for (const { el, kf } of morph){
      TB.anim.me.push(el);
      TB.anim.m.push(el.animate(kf, opt));
    }
    // It ends in the first frame within half a frame of the end, where the easing has all
    // but stopped, not a frame on: each frame drawn this near the end restyles every
    // moving part and works out the bar's layers afresh. (A timer to about a frame before,
    // then the frame's own time; the finish event if that never comes.)
    const run1 = TB.anim, end = () => { if (TB.anim === run1) done(); };
    const near = () => {
      if (TB.anim !== run1) return;
      // (held still, as a test may hold it, it waits)
      if (a.playState !== 'running'){ run1.tm = setTimeout(near, 50); return; }
      const left = ms - (a.currentTime ?? 0);
      if (left < 8) end();
      else if (left > 24) run1.tm = setTimeout(near, left - 12);
      else run1.raf = requestAnimationFrame(near);
    };
    run1.tm = setTimeout(near, ms - 12);
    a.onfinish = end;
  } else done();
}
// (?txprof=1: a fold or unfold, a record of its own: the scroll input that set it off, the
// call, the bar's new state worked out and its animations made, the next frame)
if (TXP){
  const f = tbCompact;
  tbCompact = function(on){
    if (on === TB.on) return f.apply(this, arguments);
    const t = performance.now(), R = txpBegin('fold', { on, wt: t, input: t - TB.input < 1000 ? TB.input : undefined }, false);
    try { return f.apply(this, arguments); }
    finally { txpAt('built', R); txpFrame(R, 'raf1', true); }
  };
}
// ---- The toolbar changing with the view ----
// Each view has its own toolbar: My agenda has no result line (and with nothing saved no
// search or Streams either, Display options joining the day tabs' row), Participants no
// day tabs. A change of view (withTransition, opts.tb) takes the bar from the one to the
// other: each part in both moves from where it showed to its new place, one in only one of
// them fades in or out with the part nearest it (tbMorph, as the bar folds), and the bar's
// edge moves from its old height to its new one, with what is below it: under a view
// transition the new view's picture (and the old one's as it goes, and the heads stuck
// over it), else the page itself. All by transforms, on the compositor, with the change's
// own items (MX_MS, MX_EASE), starting when the change itself starts: after the switch's
// slide has begun, as before. (The bar's face is a layer of its own that a scale takes
// from the one height to the other, under the line that rides its edge, so the two are
// one move; a clip animated beside transforms was drawn a frame behind them, the line lost
// under it as the edge went down. A part that goes, fading, is cut at the edge as it
// passes, tbShiftCut.)
// (tbShiftBegin, before the change: where the bar and its parts are; null, nothing to do)
function tbShiftBegin(){
  if (TB.shift) tbShiftEnd(TB.shift);
  if (TB.anim || !stickyWrap.animate) return null;
  return { p0: tbPartsAt(false, TB_PARTS.map((_, i) => i)), w0: stickyWrap.getBoundingClientRect(), h0: tbBoxH() };
}
// Once the new view is drawn (and, under a view transition, its items measured): the bar
// as it will be, then set back to how it showed, for the first frame. vt: under a view
// transition (the old bar's picture is not shown: the new one, live, moves). Returns the
// change, for tbShiftStart, or null when the bar is as it was.
function tbShiftGo(b, vt){
  // (the new edge, as the page has it, at once: the heads stuck under the bar take it now,
  // and move with the page under it)
  syncToolbarHeight();
  const h0 = b.h0, h1 = tbBoxH(), w1 = stickyWrap.getBoundingClientRect();
  const P1 = TB_PARTS.map(el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 ? r : null; });
  // (its parts' old places, in the bar as it is now: the bar itself may have moved, with the
  // page)
  const ox = w1.left - b.w0.left, oy = w1.top - b.w0.top;
  const P0 = b.p0.map(a => a && { ...a, r: new DOMRect(a.r.left + ox, a.r.top + oy, a.r.width, a.r.height) });
  const moved = P0.some((a, i) => !a !== !P1[i] || (a && (Math.abs(a.r.left - P1[i].left) > .5 || Math.abs(a.r.top - P1[i].top) > .5)));
  if (Math.abs(h1 - h0) <= .5 && !moved) return null;
  stickyWrap.classList.add('tb-anim', 'tb-shift');
  // (what the new bar leaves out stays where it showed, out of the row, as it fades)
  const gone = [];
  P0.forEach((a, i) => { if (a && !P1[i]){ tbOut(TB_PARTS[i], a, w1); gone.push(i); } });
  // The bar keeps the larger of its two heights while it changes, the page under it laid out
  // for the new one (a margin under it takes back what it holds over); its face shows the
  // old height to start with
  const hold = Math.max(h0, h1), m = stickyWrap.style.marginBottom, s = stickyWrap.style;
  if (hold > h1 + .5){ s.height = hold + 'px'; s.marginBottom = (parseFloat(m) || 0) - (hold - h1) + 'px'; }
  s.setProperty('--tb-hold', hold + 'px');
  s.setProperty('--tb-face', (h0 / hold).toFixed(5));
  s.setProperty('--tb-edge', (h0 - 1) + 'px');
  // (a part that goes fades where it showed, under the parts that stay, the edge cutting it
  // as it passes: moved with its neighbour, as in a fold, the day tabs leaving for
  // Participants rose over the view switches, dimming the pill)
  const morph = tbMorph(P0, P1, []).map(m => gone.some(i => TB_PARTS[i] === m.el) ? { el: m.el, under: true, kf: [{ opacity: 1 }, { opacity: 0, offset: .5 }, { opacity: 0 }] } : m);
  for (const { el, kf, under } of morph){
    if (kf[0].translate) el.style.translate = kf[0].translate;
    if (kf[0].opacity != null) el.style.opacity = kf[0].opacity;
    if (under) el.style.zIndex = '-1';
  }
  const cut = tbShiftCut(morph, gone.map(i => TB_PARTS[i]), w1.top, h0, h1);
  for (const { el, kf } of cut) el.style.clipPath = kf[0].clipPath;
  // (and what is below follows the edge: by its old height less its new one, at first; but
  // not a page holding something fixed to the screen, which a translate would take with it)
  const dy = Math.abs(h1 - h0) > .5 ? h0 - h1 : 0, main = document.getElementById('main');
  const below = !dy || vt || main.querySelector('.undo-bar:not([hidden]), .pp-bubble:not([hidden])') ? [] : [main, document.querySelector('body > footer')].filter(Boolean);
  for (const el of below) el.style.translate = `0 ${dy}px`;
  // (under a view transition, the bar's picture brings its own face: the group's, the bar's
  // whole box, is off meanwhile)
  if (vt) document.documentElement.dataset.viewTxTb = '';
  return TB.shift = { hold, h0, h1, m, dy, vt, morph, cut, below, a: [], heads: vt ? mxNamed.filter(el => /\bmx-head\b/.test(el.style.viewTransitionClass)).map(el => el.style.viewTransitionName) : [] };
}
// A part going (with tbMorph's keyframes, `morph`), cut at the bar's edge as that passes
// over it: its clip, in its own box, from the edge's line (top: the bar's top on the
// screen; h0, h1: the edge's two heights) as each moves on its straight line through the
// change (keyframes where the edge meets its bottom and its top, so the cut keeps to it).
function tbShiftCut(morph, gone, top, h0, h1){
  const out = [];
  for (const { el, kf } of morph){
    if (!gone.includes(el)) continue;
    const r = el.getBoundingClientRect(), t = (kf.at(-1).translate || '0px 0px').split(' ').map(parseFloat), ty = t[1] || 0;
    // (how much of it the edge leaves below, at q of the way: its box moves by ty, the edge
    // from h0 to h1)
    const under = q => Math.min(r.height, Math.max(0, r.bottom + ty * q - (top + h0 + (h1 - h0) * q)));
    const qs = new Set([0, 1]), lin = (y, a) => { const d = (ty - (h1 - h0)); if (Math.abs(d) > 1e-6){ const q = (top + h0 - r.bottom + y) / d; if (q > .002 && q < .998) qs.add(+q.toFixed(4)); } };
    lin(0); lin(r.height);
    const frames = [...qs].sort((x, y) => x - y).map(q => ({ offset: q, clipPath: `inset(0px 0px ${under(q).toFixed(1)}px 0px)` }));
    if (frames.every(f => f.clipPath === 'inset(0px 0px 0.0px 0px)')) continue;
    out.push({ el, kf: frames });
  }
  return out;
}
// The change moves (in the transition's first frame, ready, under one; at once, without);
// `bare`: the transition was skipped before it showed, so only the page moves
function tbShiftStart(sh, bare){
  if (!sh || TB.shift !== sh) return;
  const ms = MX_MS * motionK(), opt = { duration: ms, easing: MX_EASE, fill: 'forwards' }, root = document.documentElement;
  const go = (el, kf, o) => { try { sh.a.push(el.animate(kf, o ? { ...opt, ...o } : opt)); } catch (e) {} };
  go(stickyWrap, [{ transform: `scaleY(${(sh.h0 / sh.hold).toFixed(5)})` }, { transform: `scaleY(${(sh.h1 / sh.hold).toFixed(5)})` }], { pseudoElement: '::before' });
  go(stickyWrap, [{ transform: `translateY(${sh.h0 - 1}px)` }, { transform: `translateY(${sh.h1 - 1}px)` }], { pseudoElement: '::after' });
  for (const { el, kf } of sh.morph) go(el, kf);
  for (const { el, kf } of sh.cut) go(el, kf);
  for (const el of sh.below) go(el, [{ translate: `0 ${sh.dy}px` }, { translate: '0 0' }]);
  // (under a view transition: the new view's picture, and the stuck heads shown over it,
  // come from the old edge, and the old view's picture goes with it)
  if (sh.vt && !bare && sh.dy){
    const from = [{ translate: `0 ${sh.dy}px` }, { translate: '0 0' }];
    go(root, from, { pseudoElement: '::view-transition-new(root)' });
    go(root, [{ translate: '0 0' }, { translate: `0 ${-sh.dy}px` }], { pseudoElement: '::view-transition-old(root)' });
    for (const n of sh.heads) go(root, from, { pseudoElement: `::view-transition-new(${n})` });
  }
  // (the bar's old picture, kept under its new one (styles.css: Safari leaves the new one
  // undrawn), is cut at the face's edge as a bar that gets shorter moves up: else, where
  // the new face has gone, the old bar would show below it. One that gets taller is
  // covered by the face as it is. A pixel more than the edge: the picture is snapped to
  // whole pixels, and its last row (the result line's top) showed under the edge's line.)
  if (sh.vt && !bare && sh.h1 < sh.h0 - .5)
    go(root, [{ clipPath: 'inset(0px 0px 1px 0px)' }, { clipPath: `inset(0px 0px ${(sh.h0 - sh.h1 + 1).toFixed(1)}px 0px)` }], { pseudoElement: '::view-transition-old(toolbar)' });
  const end = () => { if (TB.shift === sh) tbShiftEnd(sh); };
  sh.tm = setTimeout(end, ms + 34);
  if (sh.a[0]) sh.a[0].onfinish = end;
}
// It ends (or is cut short by another change, a fold): the bar and its parts as the page
// has them
function tbShiftEnd(sh){
  clearTimeout(sh.tm);
  for (const x of sh.a.splice(0)) x.cancel();
  const s = stickyWrap.style;
  for (const p of ['--tb-edge', '--tb-hold', '--tb-face']) s.removeProperty(p);
  s.height = ''; s.marginBottom = sh.m;
  for (const el of [...sh.morph.map(x => x.el), ...sh.below]){
    el.style.translate = ''; el.style.opacity = ''; el.style.zIndex = ''; el.style.clipPath = '';
    if (!el.style.length) el.removeAttribute('style');
  }
  tbOutEnd();
  stickyWrap.classList.remove('tb-anim', 'tb-shift');
  if (!s.length) stickyWrap.removeAttribute('style');
  delete document.documentElement.dataset.viewTxTb;
  if (TB.shift === sh) TB.shift = null;
  syncToolbarHeight();
}
// The toolbar stays whole while a menu is open, while it holds the keyboard focus, and
// above the point where it has scrolled fully past its own place in the page. (Not for
// the Display button, as Esc on Display options leaves it the focus: the folded bar has it
// too.)
function tbMayFold(){
  return filterPanel.hidden && !document.querySelector('dialog[open]') && document.activeElement !== qEl
    && !stickyWrap.querySelector(':focus-visible:not(#displayBtn)');
}
// A qualified touch flick still belongs to the reader during a long coast.
const tbUserScroll = (at = performance.now()) => TB.drag || at - TB.input < 1200
  || (tbWaitsForCoast() && tbFastUp && at - tbScrollAt < 2 * TB_COAST_MS);
const TB_COAST_MS = 120;
let tbFingers = 0, tbScrollAt = 0, tbCoastTimer = 0;
// Qualify a continuous burst, not acceleration or total distance. A tight
// sample window keeps a long slow drag folded; minimum travel rejects jitter.
const TB_UP_WINDOW = 120, TB_UP_DISTANCE = 72, TB_UP_SPEED = 1.05; // CSS px/ms
let tbMoveAt = -Infinity, tbUp = [], tbFastUp = false;
let tbInputKind = '', tbWheelAt = -Infinity, tbWheelBurst = false;
const tbWaitsForCoast = () => tbInputKind === 'touch' || (TB.on && tbFastUp && tbInputKind === 'wheel');
function tbInput(kind){
  if (kind !== tbInputKind){
    tbResetScroll();
    tbWheelAt = -Infinity;
    tbWheelBurst = false;
    tbInputKind = kind;
  }
  return TB.input = performance.now();
}
function tbResetScroll(){
  TB.acc = 0;
  tbMoveAt = -Infinity;
  tbUp = [];
  tbFastUp = false;
}
function tbMeasureScroll(dy, at){
  if (at - tbMoveAt > TB_UP_WINDOW || (TB.acc && Math.sign(dy) !== Math.sign(TB.acc))) tbResetScroll();
  tbMoveAt = at;
  TB.acc += dy;
  if (!TB.on || dy > 0 || tbFastUp || (tbInputKind !== 'touch' && (tbInputKind !== 'wheel' || !tbWheelBurst))) return;
  tbUp.push({at, offset:TB.acc});
  while (tbUp.length > 1 && at - tbUp[0].at > TB_UP_WINDOW) tbUp.shift();
  const first = tbUp[0], travel = first.offset - TB.acc, dt = at - first.at;
  if (dt > 0 && travel >= TB_UP_DISTANCE && travel / dt >= TB_UP_SPEED) tbFastUp = true;
}
window.addEventListener('wheel', e => {
  if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const now = tbInput('wheel');
  if (e.deltaY < 0){
    // Two genuine inputs at a minimum. A single notch can produce several
    // fast scroll frames as the browser animates it, regardless of deltaMode.
    tbWheelBurst = now - tbWheelAt <= TB_UP_WINDOW;
    tbWheelAt = now;
  } else {
    tbWheelAt = -Infinity;
    tbWheelBurst = false;
  }
}, { passive:true });
for (const type of ['touchmove','touchstart','touchend','touchcancel']) window.addEventListener(type, e => {
  tbInput('touch');
  if (e.type === 'touchstart' && !tbFingers) tbResetScroll();
  tbFingers = e.touches.length;
  if (e.type === 'touchcancel') tbResetScroll();
  if (!tbFingers && TB.acc) tbCoast();
}, { passive:true });
function tbCoast(){
  clearTimeout(tbCoastTimer);
  if (tbFingers) return;
  const delay = Math.max(16, tbScrollAt + TB_COAST_MS - performance.now(), TB.anim ? tbLock()+16 : 0);
  tbCoastTimer = setTimeout(() => {
    tbCoastTimer = 0;
    if (tbWaitsForCoast() && tbUserScroll() && !document.hidden) tbScrolled();
  }, delay);
}
// (a tap's click: its touch was no scroll, and what the page scrolls as it answers it (a new
// view, which may also scroll a little before it settles) leaves the toolbar as it is)
window.addEventListener('click', () => { if (!TB.drag){ TB.input = -1e9; tbResetScroll(); } }, { capture: true, passive: true });
window.addEventListener('keydown', e => {
  if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key) && !e.target.closest('input, textarea, select, [contenteditable]'))
    tbInput('key');
});
// the page's own scrollbar
window.addEventListener('pointerdown', e => {
  const root = document.documentElement;
  if (e.target === root && (e.clientX >= root.clientWidth || e.clientY >= root.clientHeight)){ TB.drag = true; tbInput('scrollbar'); }
});
window.addEventListener('pointerup', () => { if (TB.drag){ TB.drag = false; TB.input = performance.now(); } });
// Keep the same fold trigger going down. Going up, only a fast sustained
// burst opens it, except where the toolbar belongs in normal page flow.
const tbLock = () => TB.flipT + MO_L * motionK() - performance.now();
function tbScrolled(){
  // On touch, wait for the finger and its inertial scroll to settle. Then
  // animate once, instead of reversing a clipped toolbar over a moving page.
  if (tbWaitsForCoast() && (tbFingers || TB.anim || performance.now()-tbScrollAt<TB_COAST_MS)){
    tbCoast();
    return;
  }
  if (TB.acc > 10 && !TB.on && tbMayFold()){
    if (tbLock() > 0){ tbRecheck(); return; }
    const hs = tbHeadState(tbSlimH(), stickyWrap.getBoundingClientRect().height);
    if (!hs || !hs.loose){ tbCompact(true); tbResetScroll(); }
  } else if (TB.on && tbFastUp){
    if (tbLock() > 0) tbRecheck();
    else { tbCompact(false); tbResetScroll(); }
  }
}
function tbRecheck(){
  if (!TB.later) TB.later = setTimeout(() => { TB.later = 0; if (tbUserScroll()) tbScrolled(); }, Math.max(16, tbLock() + 1));
}
window.addEventListener('scroll', () => {
  if (TB.raf) return;
  TB.raf = requestAnimationFrame(() => {
    TB.raf = 0;
    const y = window.scrollY, dy = y - TB.last, last = TB.last;
    TB.last = y;
    // (the page held still under the details, 62-details.js: the bar stays as it is)
    if (document.documentElement.classList.contains('scroll-lock')){ tbResetScroll(); return; }
    const at = performance.now(), top = programTop(), user = tbUserScroll(at);
    if (dy) tbScrollAt = at;
    if (y <= top + 8){
      clearTimeout(tbCoastTimer);
      tbResetScroll();
      tbCompact(false, false);
      return;
    }
    // Ignore both halves of a rubber band beyond the bottom; it is not a swipe.
    const end = document.documentElement.scrollHeight - innerHeight + 1;
    if (y > end || last > end || !user){ tbResetScroll(); return; }
    if (!dy) return;
    if (!TB.on && y < top + stickyWrap.getBoundingClientRect().height){ tbResetScroll(); return; }
    tbMeasureScroll(dy, at);
    tbScrolled();
  });
}, { passive:true });
stickyWrap.addEventListener('focusin', e => {
  // (not the focus Display options gives back to its button as it closes: the button is in
  // the folded bar too, and the bar stays as it was)
  if (e.relatedTarget && displayDialog.contains(e.relatedTarget) && e.target.closest('#displayBtn')) return;
  if (e.target === qEl || stickyWrap.querySelector(':focus-visible')) tbCompact(false);
});
// Phones: typing in the search box keeps the toolbar short (tb-typing). Leaving the box
// scrolled down into the results folds it to the slim bar, the same space kept so nothing
// under a finger moves; at the top of the page it unfolds a moment later.
let tbTypingTimer = 0;
qEl.addEventListener('focus', () => {
  clearTimeout(tbTypingTimer);
  if (PHONE_MQ.matches) stickyWrap.classList.add('tb-typing');
});
qEl.addEventListener('blur', e => {
  if (!stickyWrap.classList.contains('tb-typing')) return;
  const past = window.scrollY > programTop() + 2, inBar = e.relatedTarget && stickyWrap.contains(e.relatedTarget);
  if (past && !inBar && tbMayFold()){ tbCompact(true); stickyWrap.classList.remove('tb-typing'); return; }
  tbTypingTimer = setTimeout(() => {
    if (document.activeElement !== qEl) stickyWrap.classList.remove('tb-typing');
  }, 250);
});
PHONE_MQ.addEventListener('change', () => { if (!PHONE_MQ.matches) stickyWrap.classList.remove('tb-typing'); });
searchMini.addEventListener('click', () => {
  tbCompact(false);
  qEl.focus({ preventScroll:true });
});
PHONE_MQ.addEventListener('change', () => tbCompact(false));
if (window.ResizeObserver) new ResizeObserver(syncToolbarHeight).observe(stickyWrap);
// A resize (a foldable phone opened or closed, Split View, Slide Over, Stage Manager, the
// visual viewport) brings no click or key to bring the root up to date, and the unfold
// that crossing the phone width sets off (above) ends at its own new height, which the
// fold's end keeps back for tbRootSync (TB.foldPx): the root kept the slim bar's 49px
// over a 210px bar until the next press. So in the frame after (once, however many
// resize events it brings; after the media query's change, which runs before frames), the
// bar is measured again and the root told: mid-fold or mid-change, at its end (TB.sync,
// and foldPx forgotten, so tbShiftEnd's measure counts as a change).
let tbResizeRaf = 0;
function tbResized(){
  if (tbResizeRaf) return;
  tbResizeRaf = requestAnimationFrame(() => {
    tbResizeRaf = 0;
    TB.foldPx = -1;
    if (TB.anim) TB.sync = true;
    else syncToolbarHeight();
  });
}
window.addEventListener('resize', tbResized);
window.visualViewport?.addEventListener('resize', tbResized);
PHONE_MQ.addEventListener('change', tbResized);
syncToolbarHeight();

// ---- The reader's place across a resize ----
// A change of width (a foldable phone opened or closed, turning a phone or tablet, Split
// View, Slide Over, a Stage Manager window) reflows the whole program: cards wrap
// differently, a calendar is drawn again, the toolbar folds or unfolds. The scroll stays
// in pixels, so the page landed somewhere else, a session or a day away. Chromium keeps
// it still by itself (CSS scroll anchoring); Safari does not. So what was at the top of
// what you read (a card, a row of My agenda, a calendar's bar, a day, a person in
// Participants) is kept, with how far it was below the toolbar's edge, and put back there
// once the page has its new width: in the frame after each burst of resize events, and
// once more when the calendars' own redraws (120ms after the last one) have been done.
// Kept as the page settles (a scroll's end, a press's change of view), not at the resize:
// by the time the resize event comes, any read of the page lays it out at the new width.
// (Only the width: a height alone moves nothing above the reader, and Safari changes the
// height as its own bars come and go during a scroll, or as the keyboard opens, where the
// page must not be moved.)
// (the width is the layout's, clientWidth: Safari's innerWidth also changes with a pinch
// zoom, which reflows nothing)
const rzW = () => document.documentElement.clientWidth;
const RZ = { a: null, w: -1, y: 0, ly: 0, own: NaN, tm: 0, raf: 0, busy: 0, end: 0, cap: 0 };
// what can hold the place: items first, then what holds them (a list's time block, a day)
const RZ_ITEM = '#agenda .card[data-sid], #builderList .ag-row, #peopleList .pp-person[id], #agenda :is(.hz-bar, .vt-card, .week-blk):is([data-sid], [data-tid], [data-week-sid])';
const RZ_BOX = '#agenda .block[data-start], #agenda :is(.hz-day, .vt-day)[data-date], #peopleList .pp-aff[id]';
// a selector that finds the same item in a page drawn again
function rzSel(el){
  if (el.id) return '#' + CSS.escape(el.id);
  const root = el.closest('#agenda, #builderList, #peopleList');
  const at = ['data-sid', 'data-tid', 'data-week-sid', 'data-date', 'data-start'].filter(a => el.hasAttribute(a))
    .map(a => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join('');
  return root && at ? `#${root.id} .${CSS.escape(el.classList[0])}${at}` : null;
}
// The toolbar's edge as it will be: mid-fold, where the fold goes (its box holds the old
// height meanwhile)
const rzEdge = () => { const r = stickyWrap.getBoundingClientRect(); return TB.anim ? r.top + TB.anim.px : r.bottom; };
function rzCapture(){
  const was = RZ.a && RZ.a.el.isConnected ? RZ.a.el : null;
  RZ.w = rzW(); RZ.y = RZ.ly = window.scrollY; RZ.a = null;
  if (RZ.busy || document.hidden || window.scrollY <= programTop() + 8) return;
  const bar = rzEdge(), line = bar + 24;
  if (line >= innerHeight) return;
  let el = null;
  // (the one kept, while it is still at the top of what you read: a wide list sets a time's
  // sessions side by side, so what is under the middle of the screen there is another of
  // them, and a narrow-wide-narrow round trip came back a session or two away. Across
  // only: a calendar's stream may have scrolled out of sight sideways, its time still the
  // place)
  const r = was && was.getBoundingClientRect();
  if (r && r.height && r.top <= line && r.bottom > line) el = was;
  else {
    for (const x of [.5, .25, .75]){
      const all = document.elementsFromPoint(innerWidth * x, line);
      el = all.find(e => e.matches(RZ_ITEM)) || all.find(e => e.matches(RZ_BOX)) || null;
      if (el) break;
    }
  }
  const sel = el && rzSel(el);
  if (!sel) return;
  // where it is: one that starts above the line (a long session, a day) by how much of it
  // is above, as its height changes with the width (its top's offset alone put a long
  // card's line elsewhere, or the whole card under the bar); one below, by its offset
  const q = el.getBoundingClientRect(), d = q.top - bar;
  RZ.a = { el, sel, d, f: q.top < line && q.height ? (line - q.top) / q.height : -1 };
}
function rzRestore(){
  const a = RZ.a;
  if (!a) return;
  let el = a.el.isConnected ? a.el : document.querySelector(a.sel);
  if (!el){ const m = /data-sid="([^"]+)"/.exec(a.sel); if (m && a.sel.startsWith('#agenda .card')){ listFill(m[1]); el = document.querySelector(a.sel); } }
  if (!el || !el.getClientRects().length) return;
  a.el = el;
  const q = el.getBoundingClientRect(), bar = rzEdge();
  const d = q.top - (a.f >= 0 ? bar + 24 - a.f * q.height : bar + a.d);
  if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
}
// Kept as the page comes to rest: a scroll's end, and a little after a press or a new
// address (the view it changes to is drawn by then). Not from a scroll the page made in
// putting the place back (RZ.own: where that left it), and not while it is held below.
const rzSoon = ms => { if (RZ.busy) return; clearTimeout(RZ.tm); RZ.tm = setTimeout(rzCapture, ms); };
window.addEventListener('scroll', () => {
  if (RZ.busy || window.scrollY === RZ.own) return;
  RZ.own = NaN; RZ.ly = window.scrollY; rzSoon(120);
}, { passive: true });
for (const t of ['click', 'keyup', 'hashchange', 'popstate']) window.addEventListener(t, () => rzSoon(400), { passive: true });
const rzPut = () => { rzRestore(); RZ.own = window.scrollY; };
// After the resize the page goes on settling by itself for a while: a list's blocks away
// from the screen keep the height they had at the old width until drawn, the idle pass
// measures them again (blockHeightsSoon), a calendar is drawn again 120ms on; each moves
// what is above the reader. So once the resizes stop (RZ.busy 1) the place is held (2),
// not put back once: whenever the program's box changes size it is put back in the next
// frame, until the reader scrolls, touches, clicks or presses a key, or nothing has moved
// for a second (four at most). And the place is not kept again from the page as it
// settles: it stays the one the reader had. (Put back once and kept again from the
// scroll that made, 120ms on, a block that had grown meanwhile went into the place: on a
// slow CI runner a narrow-wide-narrow round trip came back 35px off, and stayed off.)
let rzRO = null;
function rzHold(){
  RZ.busy = 2;
  rzPut();
  if (!rzRO && window.ResizeObserver){
    rzRO = new ResizeObserver(() => {
      if (!RZ.raf) RZ.raf = requestAnimationFrame(() => { RZ.raf = 0; rzPut(); });
      clearTimeout(RZ.end); RZ.end = setTimeout(rzRelease, 1000);
    });
    rzRO.observe(document.getElementById('main'));
  }
  clearTimeout(RZ.end); RZ.end = setTimeout(rzRelease, 1000);
  clearTimeout(RZ.cap); RZ.cap = setTimeout(rzRelease, 4000);
}
// (keep: a resize again while it is held, which holds it afresh after)
function rzRelease(keep){
  clearTimeout(RZ.end); clearTimeout(RZ.cap);
  if (rzRO){ rzRO.disconnect(); rzRO = null; }
  if (keep || !RZ.busy) return;
  cancelAnimationFrame(RZ.raf); RZ.raf = 0;
  RZ.busy = 0; RZ.w = rzW(); RZ.y = RZ.ly = window.scrollY;
}
for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(t, () => { if (RZ.busy === 2) rzRelease(); }, { capture: true, passive: true });
function rzResized(){
  // (nothing kept: the page at its top, or not scrolled yet)
  if (!RZ.busy && (!RZ.a || rzW() === RZ.w)) return;
  if (!RZ.busy){
    // (a scroll since the place was kept, and not kept yet: the place moved up by as much)
    clearTimeout(RZ.tm);
    if (RZ.a && RZ.ly !== RZ.y){ RZ.a.d -= RZ.ly - RZ.y; RZ.a.f = -1; }
  }
  if (RZ.busy === 2) rzRelease(true);
  RZ.busy = 1;
  if (!RZ.raf) RZ.raf = requestAnimationFrame(() => { RZ.raf = 0; rzPut(); });
  clearTimeout(RZ.end);
  RZ.end = setTimeout(() => requestAnimationFrame(rzHold), 200);
}
window.addEventListener('resize', rzResized);
window.visualViewport?.addEventListener('resize', rzResized);

// ---------- segmented controls: the selection slides ----------
// Each group of options (the toolbar's view switches, the participants' sort, the Display
// dialog's choices, the Horizontal calendar's zoom) has one ink indicator, its ::before at
// --seg-x/-y/-w/-h, under the chosen option. A new choice moves it there (a CSS transition:
// at once with reduced motion); a group that has just come into sight or changed size
// places it at once (snap). The zoom is drawn with each day: segAdopt takes it on. The
// day tabs are one such group too: their buttons are redrawn in place (dayTabsDraw), and
// made anew only over the placeholders (segRedrawn).
const SEG_GROUPS = '.agenda-views, .seg, .hz-zoom, .hn-src, .daytabs';
// The toolbar's switches (.agenda-views) change their labels' colours on the compositor:
// while the indicator slides, every label lies under it in its plain colours, and a copy of
// the labels in the chosen colours (segInkCopy, aria-hidden and inert) lies over it, cut to
// the indicator's own shape, moving with it. So the page paints nothing in the frames of a
// slide, however long it is busy meanwhile. The other groups' labels change colour by CSS
// transitions, timed to the slide (segInk): the day tabs too, whose copy (some 60 elements
// laid out by the strip's container queries) cost a slow computer 15-20ms in the pressed
// frame. Not in forced colours, which have no sliding indicator. (Declared, not assigned:
// the calendar may be drawn before this point of the script has run.)
function segInkOn(g){ return !(segInkOn.fc ??= matchMedia('(forced-colors: active)')).matches && g.matches('.agenda-views'); }
// (and only while the page is still: a slide under a view that is redrawn at once, with no
// snapshot (Participants), keeps the colour changes. Measured there at 4x, the copy's moving
// layers left the indicator 3 frames behind in 8-9 of 40 presses, where colour changes did
// in 2-3: a busy page paints the colour changes anyway, and the copy saves it nothing.)
function segInkUse(g){ return segInkOn(g) && !(viewTx && viewTx.freeze === false); }
// (the options of a group, without its labels' copy)
function segOpts(g){ return [...g.children].filter(c => c !== g._segInkEl); }
// A switch whose option changes inside a view change it did not start (Back, Forward, a
// change made by the page) slides only once the new view shows: until then the page is busy
// redrawing (or frozen under a view transition's snapshot). Meanwhile (seg-hold) the
// indicator and the labels' colours stay as they were; then they move, alongside the view's
// own change. (A press slides at once, its slide held while the screen stands still,
// segFreeze. viewTx: a transition not yet showing.)
function segWait(g){
  if (TXP) txpAt('hold');
  g._segHold = true;
  g.classList.add('seg-hold');
  // (nothing moves while held: a slide's tail, the chosen fill stepped aside, ends here)
  clearTimeout(g._segT);
  g.classList.remove('seg-moving');
  g._segOn.classList.add('seg-was');
  let n = 0;
  // In the transition's first frame (ready), the slide starts at once, from the boxes
  // measured at the press (segPlace): reading them now would cost a pass over every
  // style the transition's start has just changed. Were the toolbar changing size (it
  // folds or unfolds, which may move the options), they are read in the next frame
  // instead, from where the option it was under is now.
  const go = ready => {
    if (!g._segHold) return;
    const c = g._segPre, on = segOnOf(g);
    g._segPre = null;
    if (ready && c && c.on === on && !TB.anim && stickyWrap.classList.contains('tb-compact') === c.compact && !g._segSlide){
      segUnhold(g);
      segMoving(g);
      segAt(g, on, false, false, c.box);
      return;
    }
    if (ready){ requestAnimationFrame(() => go()); return; }
    segUnhold(g);
    const was = g._segOn;
    // (placed under the option it was under, as it is now: no snap, so the labels'
    // colours go on to their new ones in the same style pass as the hold ends)
    if (was && was.isConnected && was.offsetWidth && !g._segSlide) segAt(g, was, true, true);
    segPlace(g, false, true);
  };
  const tick = () => {
    const t = viewTx;
    if (t && t.vt){ t.vt.ready.then(() => go(true), () => go()); return; }
    if (!t || ++n > 90){ go(); return; }
    requestAnimationFrame(tick);
  };
  tick();
}
function segUnhold(g){
  g._segHold = false;
  g.classList.remove('seg-hold');
  for (const b of g.querySelectorAll(':scope > .seg-was')) b.classList.remove('seg-was');
}
// (the chosen option: no style is read to find it)
function segOnOf(g){
  return g.classList.contains('seg') ? g.querySelector('input:checked')?.closest('label')
    : g.querySelector(':scope > button[aria-pressed="true"]:not([hidden])');
}
function segPlace(g, snap, now){
  // Inside a view change's redraw (inVT), a group drawn anew or changed in size is placed
  // in the first frame its new view shows: measured now, it would lay the whole new page
  // out ahead of the transition's own pass. Meanwhile the chosen option keeps its own
  // fill, as it does before any placing.
  if (snap && inVT && viewTx && viewTx.vt){ segLate(g, viewTx.vt); return; }
  g._segLate = false;
  const on = segOnOf(g);
  if (g._segSpec && (on === g._segSpec.on || snap)) segSpecClear(g, false);
  if (g._segHold){
    // (a Display option held until its new look applies, segDisp: placed then, as the look
    // has laid it out)
    if (on && g.classList.contains('seg')) return;
    if (!snap && on) return;
    // (resized while held, as the folded toolbar unfolds: the indicator stays with the
    // option it is under, and still slides once the new view shows)
    const was = g._segOn;
    if (on && was && was.isConnected && was.offsetWidth){ segAt(g, was, true); g._segPre = null; return; }
    segUnhold(g);
  }
  if (!on || !on.offsetWidth){ segStop(g); g.classList.remove('seg-ind', 'seg-moving'); g._segOn = null; return; }
  // (resized mid-slide: the slide goes on to the option's new place rather than jumping)
  const retarget = snap && g._segOn === on && g.classList.contains('seg-moving') && g.classList.contains('seg-ind');
  if (retarget) segMoving(g);
  else if (snap || !g._segOn || !g.classList.contains('seg-ind')) snap = true;
  // (held for the new view: never while a slide is on its way, which goes on to the new
  // choice instead; the new choice's box is read now, while the page is still)
  else if (g._segOn !== on && !now && !motionReduced() && viewTx && !viewTx.slide && viewTx.freeze !== false && !g.classList.contains('seg') && g._segOn.isConnected && !g._segSlide){
    g._segPre = { on, box: segBox(g, on), compact: stickyWrap.classList.contains('tb-compact') };
    if (segInkOn(g)) g._segInkM = segInkM(g);
    segWait(g);
    return;
  }
  // the slide: the chosen option's own fill waits until the indicator is under it
  else if (g._segOn !== on && !motionReduced()) segMoving(g);
  segAt(g, on, snap && !retarget);
}
// Highlight on pointerdown (mouse and pen only): the pill starts sliding at pointerdown
// without changing aria-pressed, state or the view. The view still commits on click, at once,
// the slide going on under it (segFreeze). Dragging off, cancelling, blur, Escape, or
// pointerup without a click slides the pill back.
function segSpecClear(g, revert){
  const sp = g && g._segSpec;
  if (!sp) return;
  g._segSpec = null;
  clearTimeout(sp.tm);
  window.removeEventListener('pointerup', sp.up, true);
  window.removeEventListener('pointercancel', sp.rev, true);
  window.removeEventListener('blur', sp.rev);
  window.removeEventListener('keydown', sp.key, true);
  sp.on.removeEventListener('lostpointercapture', sp.rev);
  if (revert && g.isConnected){
    const real = segOnOf(g);
    if (real && real !== g._segOn){ segMoving(g); segAt(g, real, false); }
  }
}
function segSpecStart(g, b){
  segSpecClear(g, false);
  segMoving(g);
  segAt(g, b, false);
  const t0 = g._segSlide ? segT0(g._segSlide) : performance.now();
  const rev = () => segSpecClear(g, true);
  const sp = g._segSpec = { on: b, t0, rev, tm: 0 };
  sp.up = e => {
    if (!b.contains(e.target)) rev();
    else { clearTimeout(sp.tm); sp.tm = setTimeout(rev, 250); }
  };
  sp.key = e => { if (e.key === 'Escape') rev(); };
  requestAnimationFrame(() => { if (g._segSpec === sp) sp.pillRaf = performance.now(); });
  window.addEventListener('pointerup', sp.up, true);
  window.addEventListener('pointercancel', rev, true);
  window.addEventListener('blur', rev);
  window.addEventListener('keydown', sp.key, true);
  b.addEventListener('lostpointercapture', rev);
}
document.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
  if (motionReduced() || document.querySelector('dialog[open]')) return;
  const b = e.target && e.target.closest && e.target.closest('.agenda-views > button, .daytabs > .daytab');
  if (!b || b.hidden || b.disabled || b.getAttribute('aria-pressed') === 'true') return;
  const g = b.parentElement;
  if (!g || g._segOn === undefined || g._segOn === b || g._segHold || !g.classList.contains('seg-ind')) return;
  segSpecStart(g, b);
}, true);
// (placed in the first frame after the transition's ready, unless placed before then)
function segLate(g, vt){
  if (g._segLate) return;
  g._segLate = true;
  const f = () => requestAnimationFrame(() => { if (g._segLate && g.isConnected) segPlace(g, true); });
  vt.ready.then(f, f);
}
function segMoving(g){
  g.classList.add('seg-moving');
  clearTimeout(g._segT);
  // (a slide held, segFreeze: until it has gone on and ended, segThawG)
  if (!g._segFrz) g._segT = setTimeout(() => g.classList.remove('seg-moving'), 200 * motionK() + 60);
}
// The option's box in the group: offsets from the group itself (it is the option's
// offset parent only once seg-ind makes it the indicator's containing block, so that goes
// on first; were the option still measured from elsewhere (a dialog), its box is taken
// from the two rects; the option's own press scale does not count)
function segBox(g, on){
  g.classList.add('seg-ind');
  let x = on.offsetLeft, y = on.offsetTop;
  if (on.offsetParent !== g){
    const a = on.getBoundingClientRect(), c = g.getBoundingClientRect();
    x = a.left - c.left - g.clientLeft; y = a.top - c.top - g.clientTop;
  }
  return { x, y, w: on.offsetWidth, h: on.offsetHeight, r: segRound(g, on) };
}
// The indicator under the option `on` (at once: snap; else it slides there from where it
// is now, segSlide). Its box is read from the options' offsets (or given: box), never
// from its own style, so a slide begun mid-slide (a held arrow key, a resize) starts
// where it shows. keep: placed at once, but as no snap (the labels' colours go on).
function segAt(g, on, snap, keep, box){
  const had = g.classList.contains('seg-ind');
  const to = box || segBox(g, on);
  // (the same place again, as the view's own redraw sets aria-pressed anew or a watcher
  // sees the same size: a slide on its way is left alone, an indicator at rest stays)
  const same = had && g._segOn === on && g._segBox && ['x', 'y', 'w', 'h'].every(k => Math.abs(g._segBox[k] - to[k]) <= .5);
  if (same && (!snap || (!g._segSlide && !g.classList.contains('seg-moving')))) return;
  // (the same option moved by a new layout, with no slide on its way: it goes with it at once)
  if (!snap && had && g._segOn === on && !g._segSlide) snap = true;
  const from = !snap && had ? segNow(g) : null, prev = from && g._segSlide;
  // (the labels' copy is laid out as the options are: measured now, while the page is
  // still, or with the box at the press, segPlace)
  if (from && !box && !motionReduced() && segInkOn(g)) g._segInkM = segInkM(g);
  segStop(g);
  if (snap && keep){ /* (under the option it was under: the colours are left to go on) */ }
  else if (snap){
    g.classList.add('seg-snap');
    // (the labels' colours change at once too: seg-snap holds their transitions off until
    // that style has been drawn, the next frame, rather than forcing it now)
    cancelAnimationFrame(g._segSnapF);
    g._segSnapF = requestAnimationFrame(() => { g._segSnapF = requestAnimationFrame(() => g.classList.remove('seg-snap')); });
    g.classList.remove('seg-moving');
  } else if (g.classList.contains('seg-snap')){ cancelAnimationFrame(g._segSnapF); g.classList.remove('seg-snap'); }
  g.classList.add('seg-ind');
  const s = g.style;
  s.setProperty('--seg-x', to.x + 'px');
  s.setProperty('--seg-y', to.y + 'px');
  s.setProperty('--seg-w', to.w + 'px');
  s.setProperty('--seg-h', to.h + 'px');
  // (a day tab at either end of the strip has its outer corners rounded)
  if (g.id === 'daytabs') s.setProperty('--seg-r', on === g.firstElementChild ? 'var(--r-ctl) 0 0 var(--r-ctl)' : on === g.lastElementChild ? '0 var(--r-ctl) var(--r-ctl) 0' : '0px');
  const was = g._segOn, wasBox = g._segBox;
  g._segOn = on;
  g._segBox = to;
  if (from && !motionReduced() && ['x', 'y', 'w', 'h'].some(k => Math.abs(from[k] - to[k]) > .5)) segSlide(g, from, to, was !== on && was, wasBox, !box, prev);
}
// The indicator's corners for the option `on`, as a clip's radii in px (never all four 0,
// which the compositor cannot animate to or from)
function segRound(g, on){
  const px = v => (segRound[v] ??= parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || 0);
  if (g.id !== 'daytabs'){ const r = px('--r-seg'); return [r, r, r, r]; }
  const r = px('--r-ctl'), a = on === g.firstElementChild, b = on === g.lastElementChild;
  return [a ? r : 0, b ? r : 0, b ? r : 0, a ? r : .01];
}
// EASE (cubic-bezier(.2,0,0,1)) as a function of time
const segEase = (() => {
  const B = (a, b, t) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  return u => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let lo = 0, hi = 1, t = u;
    for (let i = 0; i < 24; i++){ t = (lo + hi) / 2; if (B(.2, 0, t) < u) lo = t; else hi = t; }
    return B(0, 1, t);
  };
})();
// Where the indicator shows now: mid-slide, where the slide has it (segPos) by the clock
// (not the animation's own time, which reads 0 until the page has drawn a frame of it,
// while the compositor has been moving it for as long as the page was busy)
function segNow(g){
  const sl = g._segSlide, to = g._segBox;
  if (!sl || !to) return to;
  return segPos(sl, g._segFrz ? g._segFrz.now : performance.now());
}
// When a slide began: as the compositor began it once the page has heard (it may be later
// than the press, the page busy meanwhile), else when it was made.
const segT0 = sl => sl.s ?? (sl.a && sl.a.startTime !== null ? +sl.a.startTime : sl.t0);
const segMix = (a, b, p) => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p, r: a.r.map((u, i) => u + (b.r[i] - u) * p) });
// Where a slide has the indicator at time t: on its eased way from one end to the other;
// or, begun while another was on its way (a new choice mid-slide), on that one's own way
// with the change of end added in, eased, over its own length (so it starts at that one's
// pace, never back from where that one showed)
function segPos(sl, t){
  const e = segEase((t - segT0(sl)) / sl.dur);
  if (!sl.prev && !sl.base) return segMix(sl.from, sl.to, e);
  const o = sl.prev ? (t < segT0(sl.prev) + sl.prev.dur ? segPos(sl.prev, t) : sl.prev.to) : sl.base, d = sl.d;
  return { x: o.x + d.x * e, y: o.y + d.y * e, w: o.w + d.w * e, h: o.h + d.h * e, r: o.r.map((u, i) => u + d.r[i] * e) };
}
// The slide: a move (transform) and a clip (its size and corners) of the indicator, both
// of which the compositor runs, so it goes on while the page is busy redrawing; the box
// itself is the larger of the two ends meanwhile.
// One begun while another is on its way (prev) follows that one's way with the new end
// added in: as keyframes along it, from the time it is made. The page may be busy for a
// while before it is drawn (the new view), the one on its way going on meanwhile: it then
// takes over from where that one has got to by then, not from where it was at the press.
function segSlide(g, from, to, was, wasBox, live, prev){
  // (?txprof=1: the slide of the switch pressed, as it starts)
  if (TXP && txpLive(txpCur) && txpCur.pill === undefined && (!txpCur.g || txpCur.g === g)){ txpAt('pill'); txpFrame(txpCur, 'pillRaf'); }
  const dur = 200 * motionK(), t0 = performance.now();
  const sl = { from, to, dur, ink: [], t0 };
  if (prev && t0 < segT0(prev) + prev.dur){
    sl.d = { x: to.x - prev.to.x, y: to.y - prev.to.y, w: to.w - prev.to.w, h: to.h - prev.to.h, r: to.r.map((u, i) => u - prev.to.r[i]) };
    // (one whose own one on its way has ended goes on from that one's end)
    if (prev.prev && t0 >= segT0(prev.prev) + prev.prev.dur){ prev.base = prev.prev.to; prev.prev = null; }
    sl.prev = prev;
    sl.s = t0;
  }
  const n = sl.prev ? Math.max(6, Math.round(dur / 16)) : 1, pts = [];
  for (let k = 0; k <= n; k++) pts.push(n === 1 ? (k ? to : from) : segPos(sl, t0 + dur * k / n));
  const W = Math.max(...pts.map(b => b.w)), H = Math.max(...pts.map(b => b.h));
  const clip = b => `inset(0px ${W - b.w}px ${H - b.h}px 0px round ${b.r.map(v => v + 'px').join(' ')})`;
  g.style.setProperty('--seg-bw', W + 'px');
  g.style.setProperty('--seg-bh', H + 'px');
  g.classList.add('seg-slide');
  const ov = segInkUse(g) && segInkCopy(g, live, dur);
  if (ov) g.classList.add('seg-inked');
  // (a toolbar switch whose labels change colour instead, the page redrawn at once under it
  // (segInkUse): the copy still draws the indicator along one row, by moves, its labels
  // unseen and under the options' own. A clip that runs falls behind the moves when the
  // device is short of time to draw, its far edge then catching up against the way.)
  const bx = ov || (segInkOn(g) && segInkBox(g));
  // (the copy moves as the indicator does (.seg-ink-mv), and its labels back by as much
  // (.seg-ink-in): moves, which the compositor draws in the same frame as the indicator's
  // own, where a clip alone would be drawn a frame behind it. Its box (.seg-ink) clips what
  // moves in it, so a copy moved past the group's edge never widens the page. Each is set
  // at the slide's start too, for a frame drawn before any has begun.)
  const M = bx && g._segInkM, OW = bx && M.w + M.pad[1] + M.pad[3], OH = bx && M.h + M.pad[0] + M.pad[2];
  const ko = { duration: dur, easing: n === 1 ? EASE : 'linear', fill: 'both' };
  const run = (el, f) => { el.style.transform = f(pts[0]); return el.animate(pts.map(b => ({ transform: f(b) })), ko); };
  // (along one row, its height and corners the same all the way: the copy draws the
  // indicator too, and nothing in the slide but moves. Its left edge is the copy's own
  // (.seg-ink-mv, moved to the indicator's left), its right edge a box in it moved to the
  // indicator's right (.seg-ink-r, which is filled), each cut, still, to its rounded
  // corners; the indicator itself is unseen meanwhile, seg-fill. A clip that runs, as the
  // indicator's own would, has the page paint it again in every frame it draws while it
  // runs, and the page draws frames when it is busy.)
  const flat = bx && pts.every(b => b.y === pts[0].y && b.h === pts[0].h && b.r.every((v, i) => v === pts[0].r[i]));
  if (flat && !ov){
    if (was && wasBox) segInk(sl, was, wasBox, from, to, true, live);
    segInk(sl, g._segOn, to, from, to, false, live);
  }
  if (flat){
    const { y, h, r } = pts[0], B = OH - h, m = bx._mv, e = bx._r;
    m.style.clipPath = `inset(0px 0px ${B}px 0px round ${r[0]}px 0px 0px ${r[3]}px)`;
    e.style.clipPath = `inset(0px 0px ${B}px 0px round 0px ${r[1]}px ${r[2]}px 0px)`;
    g.classList.add('seg-fill');
    sl.a = run(m, b => `translate(${b.x}px,${y}px)`);
    sl.c = run(e, b => `translate(${b.w - OW}px,0px)`);
    sl.k = ov ? [run(ov._in, b => `translate(${OW - b.x - b.w}px,${-y}px)`)] : [];
  } else {
    if (ov){
      // (else its clip, at the copy's corner, sizes it, as the indicator's does)
      const cut = b => `inset(0px ${OW - b.w}px ${OH - b.h}px 0px round ${b.r.map(v => v + 'px').join(' ')})`, m = ov._mv;
      ov._r.style.transform = ov._r.style.clipPath = 'none';
      m.style.clipPath = cut(pts[0]);
      sl.k = [run(m, b => `translate(${b.x}px,${b.y}px)`), m.animate(pts.map(b => ({ clipPath: cut(b) })), ko), run(ov._in, b => `translate(${-b.x}px,${-b.y}px)`)];
    } else {
      // (the labels' timing first: animate() works out the page's style, and with it begins
      // their colour changes)
      if (was && wasBox) segInk(sl, was, wasBox, from, to, true, live);
      segInk(sl, g._segOn, to, from, to, false, live);
    }
    const o = { ...ko, pseudoElement: '::before' };
    sl.a = g.animate(pts.map(b => ({ transform: `translate(${b.x}px,${b.y}px)` })), o);
    sl.c = g.animate(pts.map(b => ({ clipPath: clip(b) })), o);
  }
  // (its time runs from when it was made, however late it is first drawn)
  if (sl.prev){ sl.a.startTime = sl.c.startTime = t0; for (const k of sl.k || []) k.startTime = t0; }
  g._segSlide = sl;
  segSliding.add(g);
  // (ended while a view transition still shows: done in the next frame, just before that
  // frame works out the page's style anyway. segStop reads the labels' animations
  // (getAnimations works out the page's pending style first), so with segInkDone no longer
  // forcing it, the forced pass Safari's timelines showed there (about 100ms after a List
  // redraw) would only have moved to segStop. The slide's animations hold their end
  // meanwhile (fill both): the frame looks the same)
  sl.a.onfinish = () => { const end = () => { if (g._segSlide === sl){ segInkDone(g); segStop(g); } }; if (viewTx && viewTx.vt) requestAnimationFrame(end); else end(); };
  // (the chosen option's fill stays aside for as long as this slide, however late it began)
  if (g.classList.contains('seg-moving')) segMoving(g);
  // (begun while the screen stands still for a view transition's snapshots: held from its
  // start until the first moving frame, segFreeze)
  if (segFrozen) segFreezeG(g);
}
// A view transition holds the screen still from its old picture until its first moving frame
// (ready, segThaw), while the page redraws and takes the new picture. A slide on its way
// meanwhile (the selection's, begun at the press, or at the pointer's press before it) would
// go on by the clock, unseen, and show further on, or ended, in that frame: a jump. So each
// is held (its animations paused, the labels' copy and colour changes with them) once the old
// picture is taken (its update callback), and goes on from there as the new picture moves:
// the change starts at once, and the selection never jumps.
// Where: the compositor runs the slide by the clock while the page is busy, and goes on drawing
// it for a frame or few after the old picture is taken (more on a slow device); the pause
// reaches it only with the new picture. So the slide is held `ahead` ms on from now, a little
// past where the screen stops: it goes on from there, never a step back.
const segSliding = new Set();
let segFrozen = null;
function segFreeze(ahead = 0){
  if (segFrozen || motionReduced()) return;
  segFrozen = { now: performance.now() + ahead };
  for (const g of segSliding) segFreezeG(g);
}
function segFreezeG(g){
  if (g._segFrz || !g._segSlide) return;
  const as = g.getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.timeline === document.timeline);
  // (held at once: a pause alone is made in the next frame, by its time. One the compositor
  // has begun but not yet told the page of has no start time yet: it began about as it was made)
  const t0 = g._segSlide.t0, now = Math.max(segFrozen.now, t0);
  for (const a of as){
    const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
    const c = Math.max(0, Math.min(end, (now - (a.startTime ?? t0)) * (a.playbackRate || 1)));
    a.pause();
    a.currentTime = c;
  }
  // (the chosen option's own fill stays aside until the slide, held, has ended)
  clearTimeout(g._segT);
  g._segFrz = { as, now };
}
function segThaw(){
  if (!segFrozen) return;
  segFrozen = null;
  // (from the next frame on, by its own time: the timeline's time now is still that of the
  // last frame drawn before the snapshots, and a start time given by it would have the slide
  // as far on as the snapshots took; this frame, the first moving one, shows it held)
  const gs = [...segSliding].filter(g => g._segFrz);
  if (gs.length) requestAnimationFrame(() => { for (const g of gs) segThawG(g); });
}
function segThawG(g){
  const z = g._segFrz;
  if (!z || segFrozen) return;
  g._segFrz = null;
  const t = document.timeline.currentTime, now = performance.now(), sl = g._segSlide;
  for (const a of z.as) if (a.playState === 'paused') a.startTime = t - (a.currentTime || 0);
  // (the slide's own clock, by which a new choice mid-slide goes on from where it shows)
  const dt = now - z.now;
  for (let s = sl; s; s = s.prev){ if (s.s !== undefined) s.s += dt; s.t0 += dt; }
  if (sl && sl.a.startTime !== null) sl.s = +sl.a.startTime;
  if (sl && g.classList.contains('seg-moving')){ clearTimeout(g._segT); g._segT = setTimeout(() => g.classList.remove('seg-moving'), Math.max(0, segT0(sl) + sl.dur - now) + 60); }
}
// The two options' labels change colour, with the slide's own ease and length, as the
// indicator passes the middle of each: half-way through the slide's move to a neighbour,
// as all their colour changes would; on a longer way, the one it leaves sooner (its
// colour change shorter) and the one it goes to later (its colour change delayed), so
// neither shows in its new colours while the indicator is not yet, or no longer, under it.
// (box: the option's own; p, how far through the move one of the indicator's edges
// passes its middle; that is at time u of the ease; SEG_INK_MID, where the ease is half-way.
// live: the options were measured just now, which worked out the new colours' style, and
// with it began their changes (or an earlier pass did): those are retimed as they run)
function segInk(sl, el, box, from, to, leaving, live){
  if (!el || !el.isConnected) return;
  const v = Math.abs(to.y - from.y) > Math.abs(to.x - from.x), X = v ? 'y' : 'x', W = v ? 'h' : 'w';
  const d = to[X] - from[X], c = box[X] + box[W] / 2, lo = (a, b) => Math.abs(b) < .5 ? .5 : a / b;
  const p = leaving
    ? (d > 0 ? lo(c - from[X], d) : lo(from[X] + from[W] - c, from[X] + from[W] - to[X] - to[W]))
    : (d > 0 ? lo(c - from[X] - from[W], to[X] + to[W] - from[X] - from[W]) : lo(from[X] - c, from[X] - to[X]));
  const u = segEaseAt(Math.min(1, Math.max(0, p)));
  const f = u < SEG_INK_MID ? Math.max(.25, u / SEG_INK_MID) : 1, del = u > SEG_INK_MID ? (u - SEG_INK_MID) * sl.dur : 0;
  if (f < .95 || del >= 8){
    el.style.setProperty('--seg-cf', f.toFixed(3));
    el.style.setProperty('--seg-cd', Math.round(del) + 'ms');
    sl.ink.push(el);
  }
  // (begun even before the slide, at its own speed: a new speed applies as it is chosen)
  if (live) for (const t of el.getAnimations({ subtree: true })) if (t.transitionProperty === 'color') t.effect.updateTiming({ duration: sl.dur * f, delay: del });
}
// (the time at which the ease reaches p)
function segEaseAt(p){
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++){ const m = (lo + hi) / 2; if (segEase(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const SEG_INK_MID = segEaseAt(.5);
// (the slide ends: its box and clip go, the indicator at rest where it ended)
function segStop(g){
  const sl = g._segSlide;
  if (!sl) return;
  g._segSlide = null;
  segSliding.delete(g);
  g._segFrz = null;
  // (its start kept: a slide that takes over from it goes on along its way)
  sl.s = segT0(sl);
  sl.a.cancel(); sl.c.cancel();
  if (sl.k){ for (const k of sl.k) k.cancel(); segInkOff(g); }
  for (const el of sl.ink){ el.style.removeProperty('--seg-cf'); el.style.removeProperty('--seg-cd'); }
  g.style.removeProperty('--seg-bw');
  g.style.removeProperty('--seg-bh');
  g.classList.remove('seg-slide', 'seg-fill');
  // (the labels take back their own colours at once, as the copy goes: not by their colour
  // changes, which would fade the chosen one in after the indicator has come to rest)
  if (g.classList.contains('seg-inked')){
    g.classList.remove('seg-inked');
    for (const b of segOpts(g)) for (const t of b.getAnimations({ subtree: true })) if (t.transitionProperty === 'color') t.finish();
  }
}
// The group's own layout, for its labels' copy (segInkCopy) to be laid out exactly as its
// options are: its padding and the flex settings that place the options (and its content
// box's size, for the copy's clip). Read while the page is still (at the press,
// with the options' boxes), never in a view transition's first frame. Also the press's
// own changes running on the options (a pressed option growing back from its press scale,
// its press filter fading), for the copy to run them too.
function segInkM(g){
  const cs = getComputedStyle(g), px = k => parseFloat(cs[k]) || 0;
  const pad = [px('paddingTop'), px('paddingRight'), px('paddingBottom'), px('paddingLeft')];
  const bb = cs.boxSizing === 'border-box';
  const w = px('width') - (bb ? pad[1] + pad[3] + px('borderLeftWidth') + px('borderRightWidth') : 0);
  const h = px('height') - (bb ? pad[0] + pad[2] + px('borderTopWidth') + px('borderBottomWidth') : 0);
  const lay = {};
  for (const k of ['flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignContent', 'rowGap', 'columnGap']) lay[k] = cs[k];
  const run = [];
  segOpts(g).forEach((b, i) => {
    for (const t of b.getAnimations()) if (t.transitionProperty === 'scale' || t.transitionProperty === 'filter')
      run.push({ i, t, kf: t.effect.getKeyframes().map(({ offset, easing, [t.transitionProperty]: v }) => ({ offset, easing, [t.transitionProperty]: v })), tm: t.effect.getTiming(), st: t.startTime });
  });
  return { w, h, pad, lay, run };
}
// The labels' copy (one per group, made with it and kept in it, laid out but unseen, and
// shown only while it slides: putting an element in the toolbar, or taking one out, has the
// page work out the style of some 1,500 elements again, 40ms on a slow phone, and laying it
// out at a press costs that press a few ms, where showing it changes one class): the
// options' own markup, with no ids, states or attributes a script or style would find (an
// id is kept as data-ink-id, for its style), so that every rule that lays an option out
// lays its copy out the same way; over the group's padding box, with the group's own
// padding and flex settings.
function segInkMake(g){
  if (!segInkOn(g)) return null;
  let ov = g._segInkEl;
  if (!ov){
    ov = g._segInkEl = document.createElement('div');
    ov.className = 'seg-ink';
    ov.setAttribute('aria-hidden', 'true');
    ov.inert = true;
    ov._mv = ov.appendChild(document.createElement('div'));
    ov._mv.className = 'seg-ink-mv';
    ov._r = ov._mv.appendChild(document.createElement('div'));
    ov._r.className = 'seg-ink-r';
    ov._in = ov._r.appendChild(document.createElement('div'));
    ov._in.className = 'seg-ink-in';
    ov._run = [];
  }
  if (ov.parentNode !== g){ g.append(ov); ov._src = null; }
  segInkSync(g);
  return ov;
}
// (the copy as the indicator's two moving edges alone, segSlide)
function segInkBox(g){
  g._segInkM ??= segInkM(g);
  return segInkMake(g);
}
// live: measured just now (segInkM); else at the press. dur: the slide's length.
function segInkCopy(g, live, dur){
  // (never measured: a slide begun from a box given before any press, so measured now)
  const M = g._segInkM ??= segInkM(g);
  const ov = segInkMake(g);
  // (its size is the group's padding box, inset 0: a size given as a style reads, cut to
  // six figures, could lay the options out a 64th of a pixel apart)
  const s = ov._in.style;
  s.padding = M.pad.map(v => v + 'px').join(' ');
  for (const k in M.lay) s[k] = M.lay[k];
  for (const a of ov._run) a.cancel();
  ov._run = [];
  // (the press's own changes are run alike only when measured in this same task: a change
  // held for its view (segWait) has stopped them, its options' transitions off while held)
  // (and they end with the slide, not before it: a change that ends has the page draw and
  // paint a frame in the middle of the slide, and with a clip running, every frame after it
  // until the slide ends. So a press growing back is made to last past the slide, a little
  // slower than it would alone, and the slide's end ends it, segInkDone.)
  const kids = ov._in.children, end = performance.now() + dur + 100;
  ov._ext = [];
  if (live) for (const r of M.run){
    const d = end - (r.st ?? performance.now()) - (r.tm.delay || 0);
    if (d > r.tm.duration && r.t.playState === 'running'){ r.t.effect.updateTiming({ duration: d }); r.tm = { ...r.tm, duration: d }; ov._ext.push(r.t); }
    const c = kids[r.i];
    if (!c) continue;
    const a = c.animate(r.kf, r.tm);
    // (begun with the press's style: in step with it, from the same frame)
    if (r.st !== null) a.startTime = r.st;
    ov._run.push(a);
  }
  return ov;
}
// (the copy's markup made anew only when the options' own has changed (a new count of saved
// items, a different option shown), not for a new choice: their states are not copied)
// (as a list: a class set by the script is written back with no spaces to spare)
function segInkSync(g){
  const ov = g._segInkEl;
  if (!ov || ov.parentNode !== g) return;
  const opts = segOpts(g);
  let key = '';
  for (const c of opts) key += (c.hidden ? 'h' : '') + [...c.classList].filter(k => k !== 'on' && k !== 'seg-was').join(' ') + '\u0001' + c.innerHTML + '\u0002';
  if (key === ov._src) return;
  ov._src = key;
  // (made apart, then put in at once: the group's own watcher sees no change of state)
  const t = document.createElement('template');
  t.innerHTML = opts.map(c => c.outerHTML).join('');
  for (const e of t.content.querySelectorAll('*')){
    for (const a of [...e.attributes]){
      if (a.name === 'class' || a.name === 'hidden' || a.name === 'type') continue;
      if (a.name === 'id') e.dataset.inkId = a.value;
      if (a.name !== 'data-ink-id') e.removeAttribute(a.name);
    }
    e.classList.remove('on', 'seg-was', 'na-resolve');
  }
  for (const a of ov._run) a.cancel();
  ov._run = [];
  ov._in.replaceChildren(t.content);
}
// (the slide has ended: the press it outlasted ends with it, in the same frame)
// (cancelled, not finished, and its state not read: a CSS transition's playState and
// finish() each work out the page's pending style first, and here, just after a redraw,
// that was the whole new view's: about 100ms in Safari after a List redraw. A transition
// of the option's own scale or filter, cancelled, shows the option as its style has it,
// which is where it was going, as finish() would have; one already ended or replaced is
// left as it is)
function segInkDone(g){
  const ov = g._segInkEl;
  if (!ov || !ov._ext) return;
  for (const t of ov._ext) t.cancel();
  ov._ext = null;
}
// (the slide is over: the copy, unseen again without seg-slide, stops running the press)
function segInkOff(g){
  const ov = g._segInkEl;
  if (!ov) return;
  for (const a of ov._run) a.cancel();
  ov._run = [];
}
// (the watchers are made on first use: the calendar may draw its zoom before this point
// of the script has run; an aria-pressed set again to what it was changes nothing)
function segObs(){
  return segObs.o || (segObs.o = {
    ro: window.ResizeObserver ? new ResizeObserver(es => {
      const seen = new Set();
      for (const e of es){ const g = e.target.closest(SEG_GROUPS); if (g && !seen.has(g)){ seen.add(g); segPlace(g, true); } }
    }) : null,
    mo: new MutationObserver(ms => {
      const seen = new Map();
      for (const m of ms){
        if (m.attributeName === 'aria-pressed' && m.oldValue === m.target.getAttribute('aria-pressed')) continue;
        if (m.target.closest('.seg-ink')) continue;
        const g = m.target.closest(SEG_GROUPS);
        if (g) seen.set(g, seen.get(g) || (m.target === g && m.attributeName === 'hidden'));
      }
      const go = () => { for (const [g, snap] of seen){
        if (g._segDefer){ if (snap) g._segDefer.snap = true; continue; }
        segPlace(g, snap);
      } };
      // (changes a view transition's redraw made (its old picture taken, segFrozen), told
      // just after its update ends, where inVT no longer sends them to segLate: placed in
      // the next frame, the transition's first moving one in Chromium, as segLate places a
      // group drawn anew, the chosen option showing its own fill until then. Placed here,
      // their first read worked out the style of the whole new view again, which the
      // update's last writes (mxName's, <html>'s data-view-tx-new) had just put out of date,
      // ahead of the transition's own pass: about 110ms in Safari timelines, 124 elements
      // in Chromium's)
      if (segFrozen) requestAnimationFrame(go); else go();
    }),
    drawn: [],
  });
}
// A press in a row whose earlier press still waits for its frame (settleTransition): that
// change gives way, its buttons go back as they were, and the new press then sets its
// own, each in a listener of its own. The indicator goes once, where the event leaves the
// row (not first back to the old option, then on: a step back on screen while the page
// is busy).
function segDefer(g, e){
  if (!g || g._segOn === undefined || g._segDefer) return;
  const d = g._segDefer = { snap: false };
  const fin = () => {
    if (g._segDefer !== d) return;
    g._segDefer = null;
    segPlace(g, d.snap);
  };
  if (e) window.addEventListener(e.type, fin, { once: true });
  setTimeout(fin, 0);
}
// (a group drawn anew lets go of the one it replaced, so the size watcher keeps no old ones)
function segAdopt(g, drawn = true){
  if (!g || g._segOn !== undefined) return;
  g._segOn = null;
  const o = segObs();
  if (drawn){
    o.drawn = o.drawn.filter(d => d.isConnected || (o.ro && [d, ...segOpts(d)].forEach(c => o.ro.unobserve(c))));
    o.drawn.push(g);
  }
  segPlace(g, true);
  if (o.ro){ o.ro.observe(g); for (const c of segOpts(g)) o.ro.observe(c); }
  g._segKids = segOpts(g);
  segInkMake(g);
  o.mo.observe(g, { attributes: true, subtree: true, attributeOldValue: true, attributeFilter: ['aria-pressed', 'hidden'] });
}
// (a group whose options were made anew: the size watcher follows the new ones)
function segRedrawn(g){
  if (g._segOn === undefined) return;
  const o = segObs();
  if (o.ro){
    for (const c of g._segKids || []) if (!c.isConnected) o.ro.unobserve(c);
    for (const c of segOpts(g)) o.ro.observe(c);
  }
  g._segKids = segOpts(g);
  segInkMake(g);
  segPlace(g, true);
}
for (const g of document.querySelectorAll(SEG_GROUPS)) segAdopt(g, false);
// (the header's Now and next switch, made from here on, is adopted as it is drawn)
paintHeroNow.segs = true;
// A Display option (the dialog's own handler, on the dialog, has already run): a choice
// whose new look fades in (displayFade: theme, colour, text size, font) is held, as a
// toolbar switch is (segWait), until that fade's first frame, after the look has been
// applied; the indicator then slides, or, where the new look (a text size, a face) has
// moved the option it is under, goes to the new choice at once, under the cross-fade.
// Anything else (the speed; no fade with reduced motion) moves at once.
document.addEventListener('change', e => {
  const g = e.target.closest && e.target.closest('.seg');
  if (g && g._segOn !== undefined) segDisp(g, e.target.name === 'dsFont' && e.target.value);
});
function segDisp(g, face){
  const was = g._segOn, on = segOnOf(g);
  const fades = (viewTx && viewTx.vt) || face;
  if (!fades || g._segSlide || !was || !was.isConnected || !g.classList.contains('seg-ind') || motionReduced() || (on === was && !g._segHold)){ segPlace(g); return; }
  const n = g._segHoldN = (g._segHoldN || 0) + 1;
  if (!g._segHold){
    g._segHold = true;
    g.classList.add('seg-hold');
    was.classList.add('seg-was');
  }
  const go = () => {
    if (g._segHoldN !== n || !g._segHold) return;
    segUnhold(g);
    const at = g._segBox, b = was.isConnected && was.offsetWidth ? segBox(g, was) : null;
    segPlace(g, !b || ['x', 'y', 'w', 'h'].some(k => Math.abs(b[k] - at[k]) > .5), true);
  };
  // (Archivo loads before its fade starts, setDisplay)
  let k = 0;
  const tick = () => {
    if (g._segHoldN !== n) return;
    const t = viewTx;
    if (t && t.vt){ t.vt.ready.then(go, go); return; }
    if (++k > 2){ go(); return; }
    requestAnimationFrame(tick);
  };
  if (face && !(viewTx && viewTx.vt)) archivoReady().then(tick); else tick();
}
// How fast this device runs script now, against a typical desktop's (1: as fast or
// faster): a fixed piece of work, timed once, when the page is first idle after it loads
// (or by the first change that asks before then), for txSlideFirst's first guess. (Not
// at a press: the work would delay the pressed button's frame.)
const SEG_CPU_MS = 4.5;
function segCpu(){
  if (segCpu.k !== undefined) return segCpu.k;
  // (the whole time of three runs: a slowed device runs in bursts, so the fastest run alone
  // can miss it)
  const t0 = performance.now();
  let a = 0;
  for (let r = 0; r < 3; r++){
    const o = [];
    for (let i = 0; i < 40000; i++){ a = (a + Math.sqrt(i + r) * 1.0001) % 1e6; if (!(i & 63)) o.push({ i, a }); }
    a += o.length;
  }
  segCpu.sink = a;
  return segCpu.k = Math.max(1, (performance.now() - t0) / SEG_CPU_MS);
}
(window.requestIdleCallback || (f => setTimeout(f, 400)))(() => segCpu(), { timeout: 3000 });

// "Skip to program" moves the focus past the header and toolbar to the main area (the
// address keeps its view: a #main hash would be read as a view).
document.getElementById('skipLink').addEventListener('click', e => {
  e.preventDefault();
  scrollToProgramTop();
  document.getElementById('main').focus({ preventScroll: true });
});

function start(){
  restoreLastView();
  const r = readHash();
  // a reload: the history step knows the view (and orientation, and scroll) it showed
  const st = history.state && history.state.nav !== undefined ? history.state : null;
  const reopen = st && st.dlg && (talkById(st.dlg.t) || slotById(st.dlg.s)) ? st.dlg : null;
  if (st){
    histIdx = st.i || 0;
    if (st.o === 'h' || st.o === 'v'){ state.orient = st.o; paintOrient(); }
    dlgEntry = !!reopen;
    pnlEntry = st.pnl && PANELS[st.pnl] ? st.pnl : '';
  }
  // During the congress a plain visit opens on today.
  if (!st && !r.hasDay && !r.session && !r.talk && todayIdx() >= 0) state.day = todayIdx();
  if (!st && !r.hasDay && state.scope === 'agenda') agendaLandOnSaved();
  hashReady = true;
  // the app puts the scroll back itself, after drawing the view
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const t0 = performance.now();
  showView(state.layout, state.scope);
  void document.body.offsetHeight;
  txCost.set(txKey(), txAvg = performance.now() - t0);   // (a first guess at this view's cost: txHeavy)
  followHashTargets(r, st ? '' : 'still');   // (a reload: the step says whether the details were open)
  if (st && typeof st.y === 'number' && !r.session && !r.talk){ window.scrollTo({ top: st.y, behavior: 'instant' }); anchorBack(st.ya, st.y); }
  // reloaded with a panel or the details open: open them again
  if (pnlEntry) openPanel(pnlEntry);
  if (reopen) openEventDialog(detailButton(reopen.s, reopen.t), reopen.s, reopen.t, true, true);
}
window.addEventListener('hashchange', e => {
  if (!ownPop) viewTx?.drop?.();
  ownPop = false;
  // Back or Forward did it (the step may have been rewritten since)
  if (popHash !== null && new URL(e.newURL).hash === popHash){ popHash = null; return; }
  if (!history.state) histIdx++;   // a new step
  // a new address closes the details and panels (their step stays behind it, for Back)
  dlgEntry = false; pnlEntry = '';
  if (eventDialog.open){ dlgNow(eventDialog); eventDialogDone(); }
  for (const d of [displayDialog, moveDialog, buildDialog]) if (d.open) dlgNow(d);
  clearTimeout(qTimer); qPending = null; // the address wins over a search still being typed
  const r = readHash();
  showView(state.layout, state.scope);
  followHashTargets(r, 'grow');
});
setInterval(paintNow, 30000);
// the web fonts can settle after the first paint and grow the vertical grid's rows: redraw the now line then
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => paintNow());
document.addEventListener('visibilitychange', () => { if (!document.hidden) paintNow(); });
// Updates. A Home Screen app has no reload button or pull-to-refresh, and one resumed
// from the background (rather than launched again) never checks sw.js: each return to the
// screen asks for it, at most every 30 minutes. A new worker taking over a page that
// already had one (skipWaiting, clients.claim) means a new release is cached, while the
// page still runs the old one: a toast offers the reload.
let swReg = null;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')){
  const hadWorker = !!navigator.serviceWorker.controller;
  let swAsked = Date.now(), swToast = false;
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !swReg || Date.now() - swAsked < 30 * 60e3) return;
    swAsked = Date.now();
    swReg.update().catch(() => {});
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker || swToast) return;
    swToast = true;
    toast('Timetable updated', { label: 'Reload', run: () => location.reload(), ms: 15000 });
  });
}
// Display options' Reload timetable (shown in a Home Screen app only): fetch sw.js first,
// so a new release starts installing, then load the page again (network first).
if (navigator.standalone === true) document.documentElement.classList.add('standalone');
document.getElementById('dsReload').addEventListener('click', async () => {
  try { await swReg?.update(); } catch (e) {}
  location.reload();
});
// DLG_JS: Escape and the Close buttons go through close() too, to be animated
if (DLG_JS) for (const d of document.querySelectorAll('dialog')){
  d.addEventListener('cancel', e => { if (e.cancelable && !e.defaultPrevented){ e.preventDefault(); d.close(); } });
  d.addEventListener('submit', e => {
    if (e.defaultPrevented || !e.target.matches('form[method="dialog"]')) return;
    e.preventDefault();
    d.close(e.submitter && e.submitter.value || undefined);
  });
}
// (the footer stays unseen until the first drawing, so it does not ride down the page as the program fills in)
try { start(); } finally { document.body.classList.add('ready'); }
if (standaloneApp() && state.starred.size) askPersist();
// A Home Screen app keeps its own storage, apart from Safari's: stars saved in Safari are
// not here. An app holding none says so once (APP_TIP_KEY), a little after the first
// drawing, with Move to another device (opened at its Bring section) one press away. Not
// over a shared agenda's banner or an open dialog: then it waits for another launch.
const APP_TIP_KEY = 'aip2026-app-stars-tip';
if (standaloneApp() && !state.starred.size){
  let seen = true;
  try { seen = localStorage.getItem(APP_TIP_KEY) === '1'; } catch (e) {}
  if (!seen) setTimeout(() => {
    if (state.starred.size || document.querySelector('dialog[open]') || !document.getElementById('sharedBanner').hidden) return;
    try { localStorage.setItem(APP_TIP_KEY, '1'); } catch (e) {}
    toast('Starred items in Safari? Use Move to bring them here.', { label: 'Move', ms: 12000, run: () => {
      openMoveDialog(null);
      document.getElementById('mdGetTitle').scrollIntoView({ block: 'start' });
    } });
  }, 1500);
}
// In Safari on iPhone or iPad (iosBrowser()), the Home Screen is worth a word: there the
// page opens full screen, works offline, and its storage is not dropped after 7 days
// unvisited as a tab's can be. Said once (aip2026-a2hs-tip, set as it shows): a moment
// after the first star is saved (persistStars; the star's own feedback first), or a little
// after the second page load (aip2026-visits, counted once a load, on such browsers only).
// Not once the congress is over; not over an open dialog (it waits for the dialog to
// close), the Undo bar or another offer (it tries again a little later), and not over a
// shared agenda's banner (then a later load or star). An app keeps storage of its own:
// with stars here, the tip says so, with Move (opened at Send from this device) a press away.
// The Tips list's own Home Screen line shows on the same browsers, always. On a narrow
// phone (under 400px: an iPhone SE, mini or the like) the words are fewer, two lines beside
// the buttons where the long ones took up to nine.
function a2hsTip(delay){
  if (a2hsTip.pending || !iosBrowser()) return;
  try { if (localStorage.getItem('aip2026-a2hs-tip') === '1') return; } catch (e) { return; }
  if ((NOW_OVERRIDE || new Date()) >= new Date('2026-12-12T00:00:00+11:00')) return;
  a2hsTip.pending = true;
  let tries = 0;
  const go = () => {
    const dlg = document.querySelector('dialog[open]');
    if (dlg){ dlg.addEventListener('close', () => setTimeout(go, 800), { once: true }); return; }
    if (!document.getElementById('sharedBanner').hidden){ a2hsTip.pending = false; return; }
    if (document.querySelector('#toast.show.act') || !undoBar.hidden){
      if (++tries < 20) setTimeout(go, 3000); else a2hsTip.pending = false;
      return;
    }
    a2hsTip.pending = false;
    try { if (localStorage.getItem('aip2026-a2hs-tip') === '1') return; localStorage.setItem('aip2026-a2hs-tip', '1'); } catch (e) { return; }
    const narrow = innerWidth < 400;
    const msg = narrow ? 'Share › Add to Home Screen: full screen, offline.'
      : 'Add this timetable to your Home Screen: tap Share, then Add to Home Screen. It opens full screen, works offline and keeps your stars safe.';
    if (!state.starred.size) toast(msg, { ms: 14000, tag: 'a2hs' });
    else toast(narrow ? 'Share › Add to Home Screen, then Move stars.' : msg + ' Stars don’t move across on their own; use Move to bring them.',
      { label: 'Move', ms: 16000, run: () => openMoveDialog(null), tag: 'a2hs' });
  };
  setTimeout(go, delay);
}
// The Undo bar comes (a removal) while the tip shows: the tip, over the bar's place and
// above it (z-index 200 to 150), would leave Undo out of reach, so it goes. Shown for less
// than 4s, hardly read: it is owed again, once the bar has gone (a2hsTip waits for that).
function a2hsYield(){
  const shown = toastShows('a2hs');
  if (shown < 0) return;
  hideToast();
  if (shown < 4000){
    try { localStorage.removeItem('aip2026-a2hs-tip'); } catch (e) { return; }
    a2hsTip(3000);
  }
}
if (iosBrowser()){
  document.getElementById('a2hsLine').hidden = false;
  let visits = 0;
  try { visits = (parseInt(localStorage.getItem('aip2026-visits'), 10) || 0) + 1; localStorage.setItem('aip2026-visits', String(visits)); } catch (e) {}
  if (visits >= 2) a2hsTip(2000);
}

window.aipHostedLoaded?.();
