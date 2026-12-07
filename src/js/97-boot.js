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
    else toast(narrow ? 'Share › Add to Home Screen, then Move your stars.' : msg + ' Stars don’t move across on their own; use Move to bring them.',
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
