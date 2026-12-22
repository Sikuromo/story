// Offline support for the author's editor.
// Page and story: always fetched fresh when online; the cached copy is only used offline.
// Media (assets/): file names never change, so a saved copy is reused, also offline.
const SHELL = 'shell-v2', MEDIA = 'media-v1', SENT = 'story-sent';
const SCOPE = new URL(self.registration.scope);
const k = p => new URL(p, SCOPE).href;
// Converters for HEIC/TIFF images and non-MP3 audio, so offline uploads can still be converted.
const VENDOR = ['vendor/heic2any.min.js', 'vendor/UTIF.js', 'vendor/pako_inflate.min.js', 'vendor/lame.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', ...VENDOR].map(k)))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(x => ![SHELL, MEDIA, SENT].includes(x)).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// The editor's tab was closed before its last changes went online. A closing page can't finish sending them, so it hands
// them over here. GitHub refuses them if the story was changed somewhere else in the meantime. They also stay on the
// device; the note left here tells the editor, the next time it opens, that they did arrive.
self.addEventListener('message', e => {
  const { key, repo, url, init } = e.data || {};
  if (!key || !url) return;
  e.waitUntil(fetch(url, init).then(async res => {
    if (!res.ok) return;
    const { content, commit } = await res.json();
    await (await caches.open(SENT)).put(k('sent/' + key), new Response(content.sha));
    new BroadcastChannel('story-writer').postMessage({ repo, saved: content.sha, ref: commit.sha });
  }).catch(() => {}));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== SCOPE.origin || !u.pathname.startsWith(SCOPE.pathname)) return;
  const rel = u.pathname.slice(SCOPE.pathname.length);
  if (rel.startsWith('assets/')) return e.respondWith(media(e, u));
  if (VENDOR.includes(rel)) return e.respondWith(caches.match(k(rel)).then(h => h || fresh(k(rel))));
  if (r.mode === 'navigate' || rel === '' || rel === 'index.html') return e.respondWith(fresh(k('./')));
  if (['story.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].includes(rel)) return e.respondWith(fresh(k(rel)));
});
async function fresh(key) {
  const c = await caches.open(SHELL);
  try {
    const res = await fetch(key, { cache: 'no-store' });
    if (res.ok) c.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  }
}
async function media(e, u) {
  const key = u.origin + u.pathname, c = await caches.open(MEDIA);
  const hit = await c.match(key), range = e.request.headers.get('range');
  if (hit) return range ? sliced(hit, range) : hit;
  // Not saved yet: keep a full copy for later, and answer this request from the network.
  e.waitUntil(fetch(key).then(res => { if (res.status === 200) return c.put(key, res); }).catch(() => {}));
  return fetch(e.request);
}
async function sliced(res, range) {
  const buf = await res.arrayBuffer(), n = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let s = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : n - 1;
  if (!m[1] && m[2]) { s = Math.max(0, n - +m[2]); end = n - 1; }
  end = Math.min(end, n - 1);
  return new Response(buf.slice(s, end + 1), { status: 206, headers: {
    'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream',
    'Content-Range': `bytes ${s}-${end}/${n}`, 'Content-Length': String(end - s + 1), 'Accept-Ranges': 'bytes' } });
}
