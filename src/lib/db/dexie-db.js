// @ts-check
import Dexie from 'dexie';

/**
 * CalorieScan Database Schema
 * Offline-first database using IndexedDB via Dexie.js
 */
export class CalorieScanDB extends Dexie {
  /** @type {Dexie.Table} */
  foods;

  /** @type {Dexie.Table} */
  meals;

  /** @type {Dexie.Table} */
  images;

  /** @type {Dexie.Table} */
  syncQueue;

  /** @type {Dexie.Table} */
  settings;

  constructor() {
    super('CalorieScanDB');

    // Database version 1
    this.version(1).stores({
      // USDA Food Database (~10,000 alimentos)
      foods: '++id, fdcId, description, *searchTerms, category, dataType',

      // Meals registradas por el usuario
      meals: '++id, userId, timestamp, foodName, synced, [userId+timestamp]',

      // Imágenes de comidas (comprimidas)
      images: '++id, mealId, blob, timestamp',

      // Cola de sincronización para Background Sync
      syncQueue: '++id, operation, timestamp, retries, [synced+timestamp]',

      // Settings del usuario
      settings: 'key'
    });

    // Hooks para agregar timestamps automáticamente
    this.meals.hook('creating', (primKey, obj) => {
      if (!obj.createdAt) obj.createdAt = new Date();
      if (!obj.updatedAt) obj.updatedAt = new Date();
      if (obj.synced === undefined) obj.synced = false;
    });

    this.meals.hook('updating', (mods, primKey, obj) => {
      mods.updatedAt = new Date();
      return mods;
    });
  }
}

// Singleton instance
export const db = new CalorieScanDB();

/**
 * Inicializar la base de datos y poblar datos iniciales si es necesario
 */
export async function initializeDatabase() {
  try {
    await db.open();
    console.log('[DB] Database opened successfully');

    // Verificar si necesitamos cargar los datos de USDA
    const foodCount = await db.foods.count();
    if (foodCount === 0) {
      console.log('[DB] No food data found. Load USDA dataset.');
      // El dataset se cargará por separado en usda-importer.js
    } else {
      console.log(`[DB] Food database loaded: ${foodCount} items`);
    }

    // Inicializar settings por defecto
    const settings = await db.settings.get('dailyCalorieGoal');
    if (!settings) {
      await db.settings.put({
        key: 'dailyCalorieGoal',
        value: 2000
      });
      await db.settings.put({
        key: 'userPreferences',
        value: {
          dietaryRestrictions: [],
          measurementSystem: 'metric'
        }
      });
    }

    return true;
  } catch (error) {
    console.error('[DB] Failed to initialize database:', error);
    throw error;
  }
}

/**
 * Agregar una comida al registro
 * @param {Object} mealData
 * @returns {Promise<number>} ID de la comida creada
 */
export async function addMeal(mealData) {
  try {
    const mealId = await db.meals.add({
      userId: mealData.userId || 'local-user',
      foodName: mealData.foodName,
      calories: mealData.calories,
      protein: mealData.protein || 0,
      carbs: mealData.carbs || 0,
      fat: mealData.fat || 0,
      quantity: mealData.quantity || 100, // gramos
      imageUrl: mealData.imageUrl || null,
      detectionConfidence: mealData.detectionConfidence || null,
      cookingMethod: mealData.cookingMethod || 'raw',
      timestamp: mealData.timestamp || new Date(),
      synced: false
    });

    // Si hay imagen, guardarla
    if (mealData.imageBlob) {
      await db.images.add({
        mealId: mealId,
        blob: mealData.imageBlob,
        timestamp: new Date()
      });
    }

    // Agregar a la cola de sincronización
    await db.syncQueue.add({
      operation: 'CREATE_MEAL',
      data: { mealId },
      timestamp: new Date(),
      synced: false,
      retries: 0
    });

    console.log(`[DB] Meal added: ${mealId}`);
    return mealId;
  } catch (error) {
    console.error('[DB] Error adding meal:', error);
    throw error;
  }
}

/**
 * Obtener comidas por rango de fechas
 * @param {Date} startDate
 * @param {Date} endDate
 * @returns {Promise<Array>}
 */
export async function getMealsByDateRange(startDate, endDate) {
  try {
    const meals = await db.meals
      .where('timestamp')
      .between(startDate, endDate, true, true)
      .reverse()
      .toArray();

    return meals;
  } catch (error) {
    console.error('[DB] Error fetching meals:', error);
    throw error;
  }
}

/**
 * Obtener resumen de calorías para un día
 * @param {Date} date
 * @returns {Promise<Object>}
 */
export async function getDailySummary(date) {
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);

  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  const meals = await getMealsByDateRange(startOfDay, endOfDay);

  const summary = meals.reduce((acc, meal) => {
    acc.totalCalories += meal.calories || 0;
    acc.totalProtein += meal.protein || 0;
    acc.totalCarbs += meal.carbs || 0;
    acc.totalFat += meal.fat || 0;
    acc.mealCount += 1;
    return acc;
  }, {
    totalCalories: 0,
    totalProtein: 0,
    totalCarbs: 0,
    totalFat: 0,
    mealCount: 0
  });

  // Obtener meta de calorías
  const goalSetting = await db.settings.get('dailyCalorieGoal');
  summary.calorieGoal = goalSetting?.value || 2000;
  summary.progress = Math.round((summary.totalCalories / summary.calorieGoal) * 100);

  return summary;
}

/**
 * Buscar alimentos en la base de datos
 * @param {string} query
 * @param {number} limit
 * @returns {Promise<Array>}
 */
export async function searchFoods(query, limit = 20) {
  try {
    const lowerQuery = query.toLowerCase();

    // Buscar en description primero
    const results = await db.foods
      .where('description')
      .startsWithIgnoreCase(query)
      .limit(limit)
      .toArray();

    // Si no hay suficientes resultados, buscar en searchTerms
    if (results.length < limit) {
      const additionalResults = await db.foods
        .where('searchTerms')
        .equals(lowerQuery)
        .limit(limit - results.length)
        .toArray();

      results.push(...additionalResults);
    }

    return results;
  } catch (error) {
    console.error('[DB] Error searching foods:', error);
    throw error;
  }
}

/**
 * Eliminar una comida
 * @param {number} mealId
 */
export async function deleteMeal(mealId) {
  try {
    await db.transaction('rw', [db.meals, db.images, db.syncQueue], async () => {
      // Eliminar meal
      await db.meals.delete(mealId);

      // Eliminar imagen asociada
      await db.images.where('mealId').equals(mealId).delete();

      // Agregar operación de eliminación a la cola de sync
      await db.syncQueue.add({
        operation: 'DELETE_MEAL',
        data: { mealId },
        timestamp: new Date(),
        synced: false,
        retries: 0
      });
    });

    console.log(`[DB] Meal deleted: ${mealId}`);
  } catch (error) {
    console.error('[DB] Error deleting meal:', error);
    throw error;
  }
}

/**
 * Obtener items pendientes de sincronización
 * @returns {Promise<Array>}
 */
export async function getPendingSyncItems() {
  try {
    return await db.syncQueue
      .where('synced')
      .equals(false)
      .and(item => item.retries < 5) // Máximo 5 reintentos
      .sortBy('timestamp');
  } catch (error) {
    console.error('[DB] Error fetching pending sync items:', error);
    throw error;
  }
}

/**
 * Marcar item como sincronizado
 * @param {number} syncId
 */
export async function markAsSynced(syncId) {
  try {
    await db.syncQueue.update(syncId, { synced: true });
  } catch (error) {
    console.error('[DB] Error marking sync item:', error);
    throw error;
  }
}

/**
 * Incrementar contador de reintentos
 * @param {number} syncId
 */
export async function incrementSyncRetries(syncId) {
  try {
    const item = await db.syncQueue.get(syncId);
    if (item) {
      await db.syncQueue.update(syncId, {
        retries: (item.retries || 0) + 1,
        lastRetry: new Date()
      });
    }
  } catch (error) {
    console.error('[DB] Error incrementing retries:', error);
    throw error;
  }
}

export default db;
