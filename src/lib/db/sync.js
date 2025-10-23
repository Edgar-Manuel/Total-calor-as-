// @ts-check
import { db, getPendingSyncItems, markAsSynced, incrementSyncRetries } from './dexie-db.js';
import { pb } from '../api/pocketbase.js';

/**
 * Sync Manager
 *
 * Maneja la sincronización entre IndexedDB local y PocketBase backend
 * Implementa estrategia de reconciliación Last-Write-Wins
 */

let isSyncing = false;
let syncListeners = [];

/**
 * Estado de la conexión
 */
export const connectionState = {
  isOnline: navigator.onLine,
  lastSync: null,
  pendingItems: 0
};

/**
 * Inicializar el sync manager
 */
export function initSyncManager() {
  // Escuchar cambios en la conexión
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  // Intentar sincronizar cada 5 minutos si hay conexión
  setInterval(() => {
    if (connectionState.isOnline && !isSyncing) {
      syncToServer().catch(console.error);
    }
  }, 5 * 60 * 1000);

  console.log('[Sync] Sync manager initialized');

  // Registrar Background Sync si está disponible
  if ('serviceWorker' in navigator && 'sync' in ServiceWorkerRegistration.prototype) {
    registerBackgroundSync();
  } else {
    console.log('[Sync] Background Sync not supported, using fallback');
  }
}

/**
 * Handler cuando se recupera conexión
 */
async function handleOnline() {
  console.log('[Sync] Connection restored');
  connectionState.isOnline = true;
  notifyListeners('online');

  // Intentar sincronizar
  await syncToServer();
}

/**
 * Handler cuando se pierde conexión
 */
function handleOffline() {
  console.log('[Sync] Connection lost');
  connectionState.isOnline = false;
  notifyListeners('offline');
}

/**
 * Registrar Background Sync API
 */
async function registerBackgroundSync() {
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.sync.register('sync-meals');
    console.log('[Sync] Background sync registered');
  } catch (error) {
    console.error('[Sync] Background sync registration failed:', error);
  }
}

/**
 * Sincronizar datos locales con el servidor
 * @returns {Promise<Object>} Resultado de la sincronización
 */
export async function syncToServer() {
  if (!connectionState.isOnline) {
    console.log('[Sync] Offline, skipping sync');
    return { success: false, reason: 'offline' };
  }

  if (isSyncing) {
    console.log('[Sync] Sync already in progress');
    return { success: false, reason: 'already-syncing' };
  }

  isSyncing = true;
  notifyListeners('sync-start');

  const results = {
    success: true,
    uploaded: 0,
    downloaded: 0,
    errors: []
  };

  try {
    console.log('[Sync] Starting sync...');

    // 1. Subir cambios pendientes
    const pendingItems = await getPendingSyncItems();
    connectionState.pendingItems = pendingItems.length;

    console.log(`[Sync] Found ${pendingItems.length} pending items`);

    for (const item of pendingItems) {
      try {
        await processSyncItem(item);
        await markAsSynced(item.id);
        results.uploaded++;
      } catch (error) {
        console.error(`[Sync] Failed to sync item ${item.id}:`, error);
        await incrementSyncRetries(item.id);
        results.errors.push({
          itemId: item.id,
          error: error.message
        });
      }
    }

    // 2. Descargar cambios del servidor (si el usuario está autenticado)
    if (pb.authStore.isValid) {
      const downloaded = await downloadServerChanges();
      results.downloaded = downloaded;
    }

    connectionState.lastSync = new Date();
    connectionState.pendingItems = await getPendingSyncItems().then(items => items.length);

    console.log(`[Sync] Sync complete: ${results.uploaded} uploaded, ${results.downloaded} downloaded`);

    notifyListeners('sync-complete', results);
    return results;
  } catch (error) {
    console.error('[Sync] Sync failed:', error);
    results.success = false;
    results.errors.push({ error: error.message });
    notifyListeners('sync-error', error);
    return results;
  } finally {
    isSyncing = false;
  }
}

/**
 * Procesar un item de la cola de sincronización
 * @param {Object} item
 */
async function processSyncItem(item) {
  switch (item.operation) {
    case 'CREATE_MEAL':
      await uploadMeal(item.data.mealId);
      break;

    case 'UPDATE_MEAL':
      await updateMealOnServer(item.data.mealId);
      break;

    case 'DELETE_MEAL':
      await deleteMealOnServer(item.data.mealId);
      break;

    default:
      console.warn(`[Sync] Unknown operation: ${item.operation}`);
  }
}

/**
 * Subir una comida al servidor
 * @param {number} mealId
 */
async function uploadMeal(mealId) {
  const meal = await db.meals.get(mealId);
  if (!meal) {
    throw new Error(`Meal ${mealId} not found in local DB`);
  }

  // Obtener imagen si existe
  const images = await db.images.where('mealId').equals(mealId).toArray();
  let imageFile = null;

  if (images.length > 0) {
    const imageBlob = images[0].blob;
    imageFile = new File([imageBlob], `meal-${mealId}.jpg`, { type: 'image/jpeg' });
  }

  // Crear FormData para subir con imagen
  const formData = new FormData();
  formData.append('userId', meal.userId);
  formData.append('foodName', meal.foodName);
  formData.append('calories', meal.calories.toString());
  formData.append('protein', (meal.protein || 0).toString());
  formData.append('carbs', (meal.carbs || 0).toString());
  formData.append('fat', (meal.fat || 0).toString());
  formData.append('quantity', meal.quantity.toString());
  formData.append('timestamp', meal.timestamp.toISOString());

  if (meal.detectionConfidence) {
    formData.append('detectionConfidence', meal.detectionConfidence.toString());
  }

  if (meal.cookingMethod) {
    formData.append('cookingMethod', meal.cookingMethod);
  }

  if (imageFile) {
    formData.append('image', imageFile);
  }

  // Subir a PocketBase
  const record = await pb.collection('meals').create(formData);

  // Actualizar meal local con el ID del servidor
  await db.meals.update(mealId, {
    serverId: record.id,
    synced: true,
    imageUrl: record.image ? pb.getFileUrl(record, record.image) : null
  });

  console.log(`[Sync] Meal ${mealId} uploaded successfully`);
}

/**
 * Actualizar una comida en el servidor
 * @param {number} mealId
 */
async function updateMealOnServer(mealId) {
  const meal = await db.meals.get(mealId);
  if (!meal || !meal.serverId) {
    throw new Error(`Meal ${mealId} not found or no server ID`);
  }

  const data = {
    foodName: meal.foodName,
    calories: meal.calories,
    protein: meal.protein || 0,
    carbs: meal.carbs || 0,
    fat: meal.fat || 0,
    quantity: meal.quantity,
    timestamp: meal.timestamp.toISOString()
  };

  await pb.collection('meals').update(meal.serverId, data);

  await db.meals.update(mealId, { synced: true });

  console.log(`[Sync] Meal ${mealId} updated on server`);
}

/**
 * Eliminar una comida del servidor
 * @param {number} mealId
 */
async function deleteMealOnServer(mealId) {
  const meal = await db.meals.get(mealId);

  // Si la comida no existe localmente pero tiene serverId en el sync item
  // intentar eliminarla del servidor de todas formas
  if (meal?.serverId) {
    try {
      await pb.collection('meals').delete(meal.serverId);
      console.log(`[Sync] Meal ${mealId} deleted from server`);
    } catch (error) {
      // Ignorar error 404 (ya fue eliminada)
      if (!error.status || error.status !== 404) {
        throw error;
      }
    }
  }
}

/**
 * Descargar cambios del servidor
 * @returns {Promise<number>} Número de registros descargados
 */
async function downloadServerChanges() {
  try {
    // Obtener última fecha de sincronización
    const lastSyncDate = connectionState.lastSync || new Date(0);

    // Obtener comidas actualizadas desde la última sincronización
    const records = await pb.collection('meals').getFullList({
      filter: `updated >= "${lastSyncDate.toISOString()}"`,
      sort: '-updated'
    });

    let downloaded = 0;

    for (const record of records) {
      // Verificar si ya existe localmente
      const existingMeal = await db.meals
        .where('serverId')
        .equals(record.id)
        .first();

      const mealData = {
        serverId: record.id,
        userId: record.userId,
        foodName: record.foodName,
        calories: record.calories,
        protein: record.protein || 0,
        carbs: record.carbs || 0,
        fat: record.fat || 0,
        quantity: record.quantity,
        timestamp: new Date(record.timestamp),
        imageUrl: record.image ? pb.getFileUrl(record, record.image) : null,
        detectionConfidence: record.detectionConfidence,
        cookingMethod: record.cookingMethod,
        synced: true,
        updatedAt: new Date(record.updated)
      };

      if (existingMeal) {
        // Actualizar solo si el servidor es más reciente (Last-Write-Wins)
        const serverDate = new Date(record.updated);
        const localDate = existingMeal.updatedAt || new Date(0);

        if (serverDate > localDate) {
          await db.meals.update(existingMeal.id, mealData);
          downloaded++;
        }
      } else {
        // Crear nuevo registro local
        await db.meals.add(mealData);
        downloaded++;
      }
    }

    console.log(`[Sync] Downloaded ${downloaded} records from server`);
    return downloaded;
  } catch (error) {
    console.error('[Sync] Failed to download server changes:', error);
    throw error;
  }
}

/**
 * Forzar sincronización inmediata
 */
export async function forceSyncNow() {
  console.log('[Sync] Force sync requested');
  return await syncToServer();
}

/**
 * Agregar listener para eventos de sincronización
 * @param {Function} callback
 */
export function addSyncListener(callback) {
  syncListeners.push(callback);
}

/**
 * Remover listener
 * @param {Function} callback
 */
export function removeSyncListener(callback) {
  syncListeners = syncListeners.filter(cb => cb !== callback);
}

/**
 * Notificar a los listeners
 * @param {string} event
 * @param {*} data
 */
function notifyListeners(event, data = null) {
  syncListeners.forEach(callback => {
    try {
      callback(event, data);
    } catch (error) {
      console.error('[Sync] Listener error:', error);
    }
  });
}

/**
 * Obtener estadísticas de sincronización
 */
export async function getSyncStats() {
  const pendingItems = await getPendingSyncItems();

  return {
    isOnline: connectionState.isOnline,
    lastSync: connectionState.lastSync,
    pendingItems: pendingItems.length,
    isSyncing
  };
}

/**
 * Reintentar items fallidos manualmente
 */
export async function retryFailedSyncs() {
  const pendingItems = await getPendingSyncItems();

  // Resetear contador de reintentos para items con muchos fallos
  for (const item of pendingItems) {
    if (item.retries >= 5) {
      await db.syncQueue.update(item.id, { retries: 0 });
    }
  }

  // Intentar sincronizar de nuevo
  return await syncToServer();
}
