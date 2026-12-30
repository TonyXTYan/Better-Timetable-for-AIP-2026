const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = 'https://example.invalid/Timetable/';
const source = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
const version = source.match(/const VERSION = '([^']+)'/)[1];
const html = (id, text) => '<meta name="aip-program-build" content="' + id + '">' + text;

function worker(network, cached = html(version, 'offline snapshot')) {
  const handlers = {};
  const seen = [];
  const context = vm.createContext({
    self: { registration: { scope }, addEventListener: (kind, fn) => { handlers[kind] = fn; } },
    URL, Request, Response, setTimeout, clearTimeout,
    caches: {
      keys: async () => ['aip2026-bundle-' + version],
      open: async () => ({ match: async url => url === scope && cached != null ? new Response(cached) : undefined }),
    },
    fetch: async request => { seen.push(request.url); return network(request); },
  });
  vm.runInContext(source, context);
  return {
    seen,
    navigate: async suffix => {
      let reply;
      handlers.fetch({ request: { method: 'GET', url: scope + suffix, mode: 'navigate' }, respondWith: p => { reply = p; } });
      return reply;
    },
  };
}

test('navigation keeps complete snapshot if network serves a different release', async () => {
  const next = html('new-release', '<script src="program-assets/app-0123456789abcdef.js"></script>');
  let online = true;
  const w = worker(async () => {
    if (!online) throw new Error('offline');
    online = false; // connection drops after navigation, before any new asset request
    return new Response(next);
  });
  const response = await w.navigate('?now=2026-12-08T11:40');
  assert.equal(await response.text(), html(version, 'offline snapshot'));
  assert.equal(w.seen[0], scope + '?now=2026-12-08T11:40');
});

test('same-release network shell wins and original query is preserved', async () => {
  const w = worker(async () => new Response(html(version, 'fresh HTML')));
  const response = await w.navigate('index.html?view=saved');
  assert.equal(await response.text(), html(version, 'fresh HTML'));
  assert.equal(w.seen[0], scope + 'index.html?view=saved');
});

test('network failure and server errors fall back; non-server status is preserved', async () => {
  const offline = await worker(async () => { throw new Error('offline'); }).navigate('');
  assert.equal(await offline.text(), html(version, 'offline snapshot'));
  const unavailable = await worker(async () => new Response('error', { status: 503 })).navigate('');
  assert.equal(await unavailable.text(), html(version, 'offline snapshot'));
  const missing = await worker(async () => new Response('missing', { status: 404 })).navigate('');
  assert.equal(missing.status, 404);
});

test('without a cached snapshot network still works', async () => {
  const w = worker(async () => new Response(html('new-release', 'fresh')), null);
  assert.equal(await (await w.navigate('')).text(), html('new-release', 'fresh'));
});

test('standalone edition stays self-contained online and falls back offline', async () => {
  const standalone = '<html><script>const DATA = [];</script></html>';
  const w = worker(async () => new Response(standalone));
  assert.equal(await (await w.navigate('aip-2026-program.html?view=saved')).text(), standalone);
  const offline = await worker(async () => { throw new Error('offline'); }).navigate('aip-2026-program.html');
  assert.equal(await offline.text(), html(version, 'offline snapshot'));
});
