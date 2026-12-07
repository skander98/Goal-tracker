// Goal Tracker — service worker (makes the app work offline)
//
// IMPORTANT: every time you change any file of the app, increase VERSION
// (e.g. 'v2', 'v3' …). That is how phones notice there is an update.

const VERSION = 'v1';
const CACHE = `goal-tracker-${VERSION}`;

// The app's own files, cached on install.
const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './auth.js',
  './firebase-config.js',
  './manifest.json',
  './images/picture.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

// Firebase login code (only downloaded if login is turned on). Keep the version in sync with auth.js.
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/12.10.0/';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  // Delete caches from older versions
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('goal-tracker-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;                       // never touch sign-in requests
  const url = new URL(req.url);
  const ownFile = url.origin === self.location.origin;
  const firebaseCode = req.url.startsWith(FIREBASE_SDK);
  if (!ownFile && !firebaseCode) return;                  // everything else goes straight to the network

  event.respondWith(
    caches.match(req, { ignoreSearch: ownFile }).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        // Keep a copy for next time (own files and the Firebase SDK)
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => {
        // Offline and not cached: for page loads, fall back to the app itself
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
