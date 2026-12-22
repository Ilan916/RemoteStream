// Service worker minimal : met en cache l'interface pour un démarrage instantané.
const CACHE = 'stream-remote-v22';
const ASSETS = ['./', 'index.html', 'style.css', 'vendor/supabase.js', 'auth.js', 'cloud.js', 'library-view.js', 'i18n.js', 'i18n/index.json', 'i18n/fr.json', 'i18n/en.json', 'app.js', 'manifest.webmanifest', 'logo.svg', 'favicon.ico', 'apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png',
  'logos/netflix-icon.svg', 'logos/prime-video.svg', 'logos/disneyplus.svg', 'logos/crunchyroll.svg',
  'logos/youtube.svg', 'logos/apple.svg', 'logos/hulu.svg', 'logos/twitch.svg',
  'logos/hbo-max.svg', 'logos/paramount-plus.svg', 'logos/canal-plus.svg', 'logos/france-tv.svg', 'logos/arte.svg',
  'logos/tf1-plus.svg', 'logos/m6-plus.svg', 'logos/adn.svg', 'logos/pluto-tv.svg', 'logos/rakuten-tv.svg',
  'logos/mubi.svg', 'logos/dazn.svg', 'logos/peacock.svg', 'logos/molotov.svg', 'services.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// Réseau d'abord, cache en secours
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // API du catalogue : toujours en direct, jamais mise en cache
  const url = new URL(e.request.url);
  // Seuls les fichiers de l'appli sont mis en cache : jamais l'API locale ni Supabase (données de compte)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
