const VERSION = 'v1';
const SHELL = `loopgate-shell-${VERSION}`;
const ASSETS = `loopgate-assets-${VERSION}`;
const OFFLINE_URL = '/index.html';
const PRECACHE = ['/index.html', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest'];
const IMMUTABLE = /\.(?:js|css|woff2?|png|jpe?g|webp|svg|ico)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL && key !== ASSETS).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

function bypass(url, request) {
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/api/')) return true;
  if (url.pathname.startsWith('/_render/')) return true;
  if (url.pathname.startsWith('/boot/')) return true;
  if (url.pathname === '/sw.js') return true;
  return request.headers.has('range');
}

async function shellFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && request.mode === 'navigate') cache.put(OFFLINE_URL, fresh.clone());
    return fresh;
  } catch (error) {
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
    throw error;
  }
}

async function assetFirst(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh && fresh.ok && fresh.type === 'basic') cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (bypass(url, request)) return;

  if (request.mode === 'navigate') {
    event.respondWith(shellFirst(request));
    return;
  }

  if (IMMUTABLE.test(url.pathname)) {
    event.respondWith(assetFirst(request).catch(() => caches.match(request).then((hit) => hit || Response.error())));
  }
});
