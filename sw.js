/* Petro Space Program — service worker: offline-first app shell (stale-while-revalidate).
 * Registered by js/app.js only when served over http(s) (npm start) and never by the single-file
 * build; service workers cannot run on file://, which is how the desktop launcher opens the app.
 * Bump CACHE_VERSION whenever the list of shell files changes (`npm run check` verifies the list).
 */
'use strict';

var CACHE_VERSION = 'v4';
var CACHE_PREFIX = 'psp-techtree-';
var CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

var APP_SHELL = [
  './',
  './index.html',
  './css/base.css',
  './css/graph.css',
  './css/panel.css',
  './css/editor.css',
  './css/timeline.css',
  './css/portfolio.css',
  './js/core.js',
  './data/seed.js',
  './data/seed-history.js',
  './data/library.js',
  './js/store.js',
  './js/attachments.js',
  './js/graph.js',
  './js/panel.js',
  './js/editor.js',
  './js/files.js',
  './js/timeline.js',
  './js/portfolio.js',
  './js/app.js',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-maskable.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // Cache each file individually so one missing optional asset can't abort the install.
      return Promise.all(APP_SHELL.map(function (url) {
        return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
          if (res && res.ok) return cache.put(url, res);
          console.warn('[PSP sw] skipped (HTTP ' + (res && res.status) + '):', url);
        }).catch(function (err) {
          console.warn('[PSP sw] skipped (network):', url, err);
        });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) return caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isCacheable(response) {
  return response && response.ok && (response.type === 'basic' || response.type === 'default');
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range')) return;

  var isNavigation = req.mode === 'navigate';

  event.respondWith(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(req, { ignoreSearch: isNavigation }).then(function (cached) {
        var network = fetch(req).then(function (res) {
          if (isCacheable(res)) cache.put(req, res.clone()).catch(function () {});
          return res;
        });

        if (cached) {
          // Stale-while-revalidate: answer from cache now, refresh in the background.
          event.waitUntil(network.catch(function () {}));
          return cached;
        }

        return network.catch(function () {
          if (isNavigation) {
            // The shell uses relative URLs (css/…, js/…), so it only works when served from the
            // scope directory itself. For deeper paths, redirect to the scope root instead of
            // serving index.html at a URL where none of its assets would resolve.
            var scopePath = new URL(self.registration.scope).pathname;
            var rest = url.pathname.indexOf(scopePath) === 0 ? url.pathname.slice(scopePath.length) : '/';
            if (rest.indexOf('/') !== -1) return Response.redirect(self.registration.scope, 302);
            return cache.match('./index.html').then(function (shell) {
              return shell || new Response('Petro Space Program is offline and has not been cached yet. ' +
                'Open it once while online (or double-click index.html).', {
                status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
              });
            });
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        });
      });
    })
  );
});
