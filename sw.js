// Keeps the app's own files on the device, so it opens at once and works offline.
// It only ever handles the files listed here; entries never pass through it.
// The two lines below are written by dev/build.py.
const VERSION = 'f7d773eef5';
const FILES = ['./', 'icons/192.png', 'icons/512.png', 'icons/full-192.png', 'icons/full-512.png', 'icons/icon.svg', 'js/app.js', 'js/backup.js', 'js/check.js', 'js/dates.js', 'js/deep.js', 'js/flow.js', 'js/i18n.js', 'js/icons.js', 'js/plot.js', 'js/settings.js', 'js/store.js', 'js/summary.js', 'js/tags.js', 'js/ui.js', 'js/write.js', 'manifest.webmanifest', 'styles.css'];

const NAME = `journalme-${VERSION}`;

// The version in each address keeps the host's own cache from mixing old files into a new version.
addEventListener('install', (e) => {
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(`${f}?${VERSION}`, { cache: 'reload' })))));
});

addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('journalme-') && n !== NAME).map((n) => caches.delete(n))))
    .then(() => clients.claim()));
});

addEventListener('message', (e) => { if (e.data === 'go') skipWaiting(); });

addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
