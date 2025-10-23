// @ts-check
/**
 * Service Worker Registration Helper
 *
 * Maneja el registro y actualización del Service Worker
 */

let registration = null;

/**
 * Registrar Service Worker
 * @returns {Promise<ServiceWorkerRegistration|null>}
 */
export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    console.warn('[SW] Service Workers not supported');
    return null;
  }

  try {
    console.log('[SW] Registering service worker...');

    registration = await navigator.serviceWorker.register('/service-worker.js');

    console.log('[SW] Service worker registered:', registration.scope);

    // Escuchar actualizaciones
    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing;

      newWorker?.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          // Nueva versión disponible
          console.log('[SW] New version available');

          // Notificar al usuario
          notifyUpdate();
        }
      });
    });

    // Escuchar mensajes del SW
    navigator.serviceWorker.addEventListener('message', handleSWMessage);

    return registration;
  } catch (error) {
    console.error('[SW] Registration failed:', error);
    return null;
  }
}

/**
 * Manejar mensajes del Service Worker
 */
function handleSWMessage(event) {
  const { type, data } = event.data;

  console.log('[SW] Message from SW:', type, data);

  switch (type) {
    case 'SYNC_START':
      // Iniciar sincronización desde el cliente
      handleSyncStart();
      break;

    case 'SYNC_COMPLETE':
      console.log('[SW] Sync completed successfully');
      break;

    case 'SYNC_ERROR':
      console.error('[SW] Sync error:', data);
      break;

    default:
      console.log('[SW] Unknown message type:', type);
  }
}

/**
 * Manejar inicio de sincronización
 */
async function handleSyncStart() {
  try {
    // Importar módulo de sync dinámicamente
    const { syncToServer } = await import('../db/sync.js');
    await syncToServer();
  } catch (error) {
    console.error('[SW] Sync failed:', error);
  }
}

/**
 * Notificar al usuario sobre actualización disponible
 */
function notifyUpdate() {
  // Dispatch custom event para que la UI pueda mostrarlo
  window.dispatchEvent(new CustomEvent('sw-update-available', {
    detail: { registration }
  }));
}

/**
 * Forzar actualización del Service Worker
 */
export function updateServiceWorker() {
  if (!registration || !registration.waiting) {
    return;
  }

  // Enviar mensaje al SW para que se active
  registration.waiting.postMessage({ type: 'SKIP_WAITING' });

  // Recargar la página cuando el nuevo SW se active
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });
}

/**
 * Verificar si hay actualización disponible
 * @returns {Promise<boolean>}
 */
export async function checkForUpdate() {
  if (!registration) {
    return false;
  }

  try {
    await registration.update();
    return !!registration.waiting;
  } catch (error) {
    console.error('[SW] Update check failed:', error);
    return false;
  }
}

/**
 * Limpiar todas las caches
 */
export async function clearAllCaches() {
  if (!navigator.serviceWorker.controller) {
    return;
  }

  navigator.serviceWorker.controller.postMessage({
    type: 'CLEAR_CACHE'
  });

  console.log('[SW] Cache clear requested');
}

/**
 * Pre-cachear modelo ML
 * @param {string} modelUrl
 */
export function cacheModel(modelUrl) {
  if (!navigator.serviceWorker.controller) {
    return;
  }

  navigator.serviceWorker.controller.postMessage({
    type: 'CACHE_MODEL',
    modelUrl
  });

  console.log('[SW] Model cache requested:', modelUrl);
}

/**
 * Obtener estado del Service Worker
 */
export function getServiceWorkerStatus() {
  return {
    supported: 'serviceWorker' in navigator,
    registered: !!registration,
    active: !!navigator.serviceWorker.controller,
    updateAvailable: !!(registration?.waiting)
  };
}

export default {
  registerServiceWorker,
  updateServiceWorker,
  checkForUpdate,
  clearAllCaches,
  cacheModel,
  getServiceWorkerStatus
};
