importScripts('/src/js/idb.js');
importScripts('/src/js/utility.js');

var CACHE_STATIC_NAME = 'static-v17';
var CACHE_DYNAMIC_NAME = 'dynamic-v17';
var DYNAMIC_CACHE_LIMIT = 40;

// App Shell: todo lo necesario para que la app abra sin internet.
var STATIC_FILES = [
  '/',
  '/index.html',
  '/help/',
  '/help/index.html',
  '/offline.html',
  '/manifest.json',
  '/src/js/app.js',
  '/src/js/feed.js',
  '/src/js/idb.js',
  '/src/js/utility.js',
  '/src/js/material.min.js',
  '/src/css/app.css',
  '/src/css/feed.css',
  '/src/css/help.css',
  '/src/vendor/material.indigo-pink.min.css',
  '/src/vendor/material-icons.css',
  '/src/vendor/material-icons.ttf',
  '/src/images/main-image.jpg',
  '/src/images/sf-boat.jpg',
  '/src/images/icons/app-icon.svg',
  '/src/images/icons/app-icon-192x192.png',
  '/src/images/icons/app-icon-512x512.png'
];

if (typeof module !== 'undefined') {
  module.exports = { STATIC_FILES: STATIC_FILES };
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME)
      .then(function (cache) {
        // cache: 'reload' evita copiar versiones viejas de la caché HTTP del navegador.
        return cache.addAll(STATIC_FILES.map(function (url) {
          return new Request(url, { cache: 'reload' });
        }));
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keyList) {
      return Promise.all(keyList.map(function (key) {
        if (key !== CACHE_STATIC_NAME && key !== CACHE_DYNAMIC_NAME) {
          return caches.delete(key);
        }
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isStaticFile(url) {
  var path = url.indexOf(self.origin) === 0 ? url.substring(self.origin.length) : url;
  return STATIC_FILES.indexOf(path) > -1;
}

function trimCache(cacheName, maxItems) {
  return caches.open(cacheName).then(function (cache) {
    return cache.keys().then(function (keys) {
      if (keys.length > maxItems) {
        return cache.delete(keys[0]).then(function () {
          return trimCache(cacheName, maxItems);
        });
      }
    });
  });
}

// Datos remotos: red primero; la respuesta se copia a IndexedDB.
// Sin red: se responde con lo guardado en IndexedDB (mismo formato que Firebase).
function firebaseNetworkFirst(request) {
  return fetch(request)
    .then(function (res) {
      var clonedRes = res.clone();
      clearAllData('posts')
        .then(function () { return clonedRes.json(); })
        .then(function (data) {
          return Promise.all(postsToArray(data).map(function (post) {
            return writeData('posts', post);
          }));
        });
      return res;
    })
    .catch(function () {
      return readAllData('posts').then(function (posts) {
        var body = {};
        posts.forEach(function (p) { body[p.id] = p; });
        return new Response(JSON.stringify(body), {
          headers: { 'Content-Type': 'application/json', 'X-From-Cache': 'indexeddb' }
        });
      });
    });
}

self.addEventListener('fetch', function (event) {
  // POST/PUT a Firebase no se cachean: van directo a la red.
  if (event.request.method !== 'GET') {
    return;
  }

  if (event.request.url.indexOf(POSTS_URL) === 0) {
    event.respondWith(firebaseNetworkFirst(event.request));
  } else if (isStaticFile(event.request.url)) {
    // App Shell: cache only (con red de respaldo).
    event.respondWith(
      caches.match(event.request).then(function (response) {
        return response || fetch(event.request);
      })
    );
  } else {
    // Resto: cache, luego red (y se guarda en caché dinámica); sin red, página offline.
    event.respondWith(
      caches.match(event.request).then(function (response) {
        if (response) {
          return response;
        }
        return fetch(event.request)
          .then(function (res) {
            if (res.ok && event.request.url.indexOf('http') === 0) {
              var copy = res.clone();
              caches.open(CACHE_DYNAMIC_NAME).then(function (cache) {
                cache.put(event.request.url, copy).then(function () {
                  trimCache(CACHE_DYNAMIC_NAME, DYNAMIC_CACHE_LIMIT);
                });
              });
            }
            return res;
          })
          .catch(function () {
            var accept = event.request.headers.get('accept') || '';
            if (accept.indexOf('text/html') > -1) {
              return caches.match('/offline.html');
            }
            return Response.error();
          });
      })
    );
  }
});

// Background Sync (Chrome/Edge/Android): envía las publicaciones pendientes
// cuando vuelve la conexión, aunque la pestaña esté cerrada.
self.addEventListener('sync', function (event) {
  if (event.tag === 'sync-new-posts') {
    event.waitUntil(
      readAllData('sync-posts').then(function (data) {
        return Promise.all(data.map(function (dt) {
          return sendPostToServer(dt).then(function (res) {
            if (!res.ok) {
              throw new Error('Firebase respondió ' + res.status);
            }
            return deleteItemFromData('sync-posts', dt.id);
          });
        }));
      }).then(function () {
        return self.clients.matchAll().then(function (clients) {
          clients.forEach(function (client) {
            client.postMessage({ type: 'posts-synced' });
          });
        });
      })
      // Si falla (sigue sin red) la promesa se rechaza y el navegador reintenta.
    );
  }
});
