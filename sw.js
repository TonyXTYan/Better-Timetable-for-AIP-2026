// Generated as sw.js. A cache is a complete offline snapshot, not a network
// mirror: a new HTML response must never replace an older working snapshot
// before its matching program data and app code have been downloaded.
const PREFIX = 'aip2026-bundle-';
const VERSION = '1d2cc801be85a38f';
const CACHE = PREFIX + VERSION;
const STAMP = '<meta name="aip-program-build" content="' + VERSION + '">';
const ASSETS = ["./program-assets/data-23b8e685b78cc649.js", "./program-assets/app-fc7a88802c912834.js"];
const CORE = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const here = path => new URL(path, self.registration.scope).href;
const hashed = /^data-[0-9a-f]{16}\.js$|^app-[0-9a-f]{16}\.js$/;

async function bundled(url){
  for (const key of (await caches.keys()).filter(key => key.startsWith(PREFIX)).reverse()){
    const found = await (await caches.open(key)).match(url);
    if (found) return found;
  }
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await fetch(here('./'), { cache:'reload' });
    // An edge cache can briefly have the old HTML with a new worker. Leave
    // the working offline snapshot alone until the entire new release agrees.
    if (!shell.ok || !(await shell.clone().text()).includes(STAMP)) throw new Error('Timetable shell is not current yet');
    const cache = await caches.open(CACHE);
    const written = await Promise.allSettled([
      cache.put(here('./'), shell),
      cache.addAll(CORE.slice(1).map(path => new Request(here(path), { cache:'reload' }))),
      ...ASSETS.map(async path => {
        const url = here(path);
        // Same hash = same contents, even across releases; do not transfer it again.
        const response = await bundled(url) || await fetch(url);
        if (!response.ok) throw new Error('Could not install ' + path);
        await cache.put(url, response);
      })
    ]);
    const failed = written.find(result => result.status === 'rejected');
    if (failed){
      await caches.delete(CACHE);
      throw failed.reason;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Keep the previous snapshot for an older tab still starting up. Never
    // delete caches owned by other projects sharing this GitHub Pages origin.
    const old = keys.filter(key => key.startsWith(PREFIX) && key !== CACHE);
    await Promise.all([...old.slice(0, -1), ...keys.filter(key => key === 'aip2026-v2')].map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function page(request, hosted){
  const snapshot = await (await caches.open(CACHE)).match(here('./'));
  const network = fetch(request).then(async response => {
    if (!snapshot) return response;
    if (response.status >= 500) return snapshot;
    // This worker owns one complete bundle. A new shell can reference hashed assets
    // that have not been installed yet, so retain this snapshot until activation.
    // The standalone edition is self-contained and deliberately has no build stamp.
    if (hosted && response.ok && !(await response.clone().text()).includes(STAMP)) return snapshot;
    return response;
  }).catch(() => snapshot || Response.error());
  if (!snapshot) return network;
  let timer;
  try { return await Promise.race([network, new Promise(resolve => { timer = setTimeout(() => resolve(snapshot), 4000); })]); }
  finally { clearTimeout(timer); }
}
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url), scope = self.registration.scope;
  if (request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const path = url.pathname.slice(new URL(scope).pathname.length);
  if (request.mode === 'navigate' && ['', 'index.html', 'aip-2026-program.html'].includes(path)){
    event.respondWith(page(request, path !== 'aip-2026-program.html'));
  } else if (path.startsWith('program-assets/') && hashed.test(path.slice('program-assets/'.length))){
    event.respondWith(bundled(request.url).then(response => response || fetch(request)));
  } else if (CORE.includes('./' + path)){
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(response => response || fetch(request)));
  }
});
