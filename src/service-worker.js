/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * CalorieScan Service Worker
 *
 * Implementa estrategias de caché offline-first para PWA
 * Maneja Background Sync para sincronización de datos
 */

import { build, files, version } from '$service-worker';

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

// Cache names
const CACHE_NAME = `calorie-scan-${version}`;
const STATIC_CACHE = `static-${version}`;
const RUNTIME_CACHE = `runtime-${version}`;
const MODELS_CACHE = `models-${version}`;
const IMAGES_CACHE = `images-${version}`;

// Assets to cache on install
const STATIC_ASSETS = [
  '/',
  ...build, // App build files
  ...files  // Static files
];

/**
 * Install Event
 * Pre-cache static assets
 */
sw.addEventListener('install', (event) => {
  console.log('[SW] Installing service worker...');

  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_ASSETS);
    }).then(() => {
      console.log('[SW] Service worker installed');
      return sw.skipWaiting();
    })
  );
});

/**
 * Activate Event
 * Clean up old caches
 */
sw.addEventListener('activate', (event) => {
  console.log('[SW] Activating service worker...');

  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => {
            // Eliminar caches antiguos
            return name.startsWith('calorie-scan-') && name !== CACHE_NAME &&
                   name !== STATIC_CACHE && name !== RUNTIME_CACHE &&
                   name !== MODELS_CACHE && name !== IMAGES_CACHE;
          })
          .map((name) => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    }).then(() => {
      console.log('[SW] Service worker activated');
      return sw.clients.claim();
    })
  );
});

/**
 * Fetch Event
 * Implementar estrategias de caché según el tipo de recurso
 */
sw.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignorar requests que no sean GET
  if (request.method !== 'GET') return;

  // Ignorar Chrome extensions y otros protocolos
  if (!url.protocol.startsWith('http')) return;

  // Determinar estrategia según el tipo de recurso
  if (url.pathname.startsWith('/models/')) {
    // Modelos ML: Cache First (son grandes y no cambian)
    event.respondWith(cacheFirst(request, MODELS_CACHE));
  } else if (url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg)$/)) {
    // Imágenes: Cache First con límite de tamaño
    event.respondWith(cacheFirstWithLimit(request, IMAGES_CACHE, 50)); // Max 50 imágenes
  } else if (url.pathname.match(/\.(js|css|woff|woff2|ttf|eot)$/)) {
    // Assets estáticos: Stale While Revalidate
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
  } else if (url.pathname.startsWith('/api/') || url.pathname.includes('pocketbase')) {
    // API calls: Network First
    event.respondWith(networkFirst(request, RUNTIME_CACHE));
  } else {
    // Páginas HTML: Network First con fallback a cache
    event.respondWith(networkFirst(request, RUNTIME_CACHE));
  }
});

/**
 * Estrategia: Cache First
 * Buscar en cache primero, si no existe hacer fetch
 */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  if (cached) {
    console.log('[SW] Cache hit:', request.url);
    return cached;
  }

  console.log('[SW] Cache miss, fetching:', request.url);
  const response = await fetch(request);

  if (response.ok) {
    cache.put(request, response.clone());
  }

  return response;
}

/**
 * Estrategia: Cache First con límite de tamaño
 */
async function cacheFirstWithLimit(request, cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  if (cached) {
    return cached;
  }

  const response = await fetch(request);

  if (response.ok) {
    // Obtener items en cache
    const keys = await cache.keys();

    // Si excedemos el límite, eliminar el más antiguo
    if (keys.length >= maxItems) {
      await cache.delete(keys[0]);
    }

    cache.put(request, response.clone());
  }

  return response;
}

/**
 * Estrategia: Stale While Revalidate
 * Devolver cache inmediatamente, actualizar en background
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request).then((response) => {
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  });

  return cached || fetchPromise;
}

/**
 * Estrategia: Network First
 * Intentar red primero, fallback a cache si falla
 */
async function networkFirst(request, cacheName, timeout = 3000) {
  const cache = await caches.open(cacheName);

  try {
    // Intentar fetch con timeout
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), timeout)
      )
    ]);

    if (response.ok) {
      cache.put(request, response.clone());
    }

    return response;
  } catch (error) {
    console.log('[SW] Network failed, trying cache:', request.url);

    const cached = await cache.match(request);

    if (cached) {
      return cached;
    }

    // Si no hay cache, devolver página offline
    if (request.destination === 'document') {
      const offlinePage = await cache.match('/offline.html');
      if (offlinePage) return offlinePage;
    }

    // Última opción: error
    return new Response('Network error', {
      status: 408,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

/**
 * Background Sync Event
 * Sincronizar datos cuando se recupera la conexión
 */
sw.addEventListener('sync', (event) => {
  console.log('[SW] Background sync triggered:', event.tag);

  if (event.tag === 'sync-meals') {
    event.waitUntil(syncMeals());
  }
});

/**
 * Sincronizar comidas pendientes
 */
async function syncMeals() {
  try {
    console.log('[SW] Syncing meals...');

    // Notificar a los clientes que la sincronización está en progreso
    const clients = await sw.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_START'
      });
    });

    // Importar módulo de sync (dinámicamente)
    // En el cliente se manejará la sincronización real
    // Aquí solo notificamos que hay conectividad

    console.log('[SW] Sync complete');

    // Notificar éxito
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_COMPLETE'
      });
    });
  } catch (error) {
    console.error('[SW] Sync failed:', error);

    const clients = await sw.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_ERROR',
        error: error.message
      });
    });
  }
}

/**
 * Message Event
 * Manejar mensajes desde el cliente
 */
sw.addEventListener('message', (event) => {
  console.log('[SW] Message received:', event.data);

  if (event.data.type === 'SKIP_WAITING') {
    sw.skipWaiting();
  }

  if (event.data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => caches.delete(name))
        );
      })
    );
  }

  if (event.data.type === 'CACHE_MODEL') {
    const { modelUrl } = event.data;
    event.waitUntil(
      caches.open(MODELS_CACHE).then((cache) => {
        return cache.add(modelUrl);
      })
    );
  }
});

/**
 * Push Event (para notificaciones futuras)
 */
sw.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();

  const options = {
    body: data.body || 'Nueva actualización disponible',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-96x96.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    }
  };

  event.waitUntil(
    sw.registration.showNotification(data.title || 'CalorieScan', options)
  );
});

/**
 * Notification Click Event
 */
sw.addEventListener('notificationclick', (event) => {
  event.notification.close();

  event.waitUntil(
    sw.clients.matchAll({ type: 'window' }).then((clientList) => {
      // Si ya hay una ventana abierta, enfocarla
      for (let client of clientList) {
        if (client.url === '/' && 'focus' in client) {
          return client.focus();
        }
      }

      // Si no, abrir nueva ventana
      if (sw.clients.openWindow) {
        return sw.clients.openWindow('/');
      }
    })
  );
});

console.log('[SW] Service Worker loaded');
