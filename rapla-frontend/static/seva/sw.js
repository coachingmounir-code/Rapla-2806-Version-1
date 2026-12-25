const CACHE = 'zeitflow-seva-v37';
const SCOPE_PATH = new URL('./', self.location.href).pathname;
const REL_ASSETS = ['ideas.js', 'ideas.css', 'seminars-data.js', 'seminars.js', 'seminars.css', '', 'index.html', 'model.js', 'text.js', 'store.js', 'config.js', 'ui.js', 'workspace-tabs.js', 'shiva-landing.js', 'shiva-landing-v2.css', 'workspace.css', 'workspace.js', 'assets/shiva-landing.jpg', 'dictation.js', 'style.css', 'assets/ornament-band.svg', 'assets/ornament-ambient.svg', 'vendor/supabase.js', 'manifest.webmanifest', 'app-updates.js'];
const ASSETS = REL_ASSETS.map(file => SCOPE_PATH + file);
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('zeitflow-seva-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  // All app assets come from the same installed version. API/auth is never cached.
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match(SCOPE_PATH + 'index.html')));
    return;
  }
  event.respondWith(caches.match(event.request, { ignoreSearch: true }).then(hit => hit || fetch(event.request)));
});
