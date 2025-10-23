// @ts-check
import { db } from './dexie-db.js';

/**
 * USDA FoodData Central Importer
 *
 * Este módulo importa datos del USDA FoodData Central a IndexedDB.
 * Usa Foundation Foods dataset para datos nutricionales precisos.
 *
 * Dataset: https://fdc.nal.usda.gov/download-datasets.html
 * Foundation Foods (~1,200 alimentos base) + SR Legacy Foods (~7,700)
 */

/**
 * Procesar y normalizar un alimento del USDA
 * @param {Object} rawFood
 * @returns {Object}
 */
function normalizeFood(rawFood) {
  // Extraer términos de búsqueda del nombre
  const description = rawFood.description || rawFood.name || '';
  const searchTerms = description
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(term => term.length > 2);

  return {
    fdcId: rawFood.fdcId || rawFood.fdc_id,
    description: description,
    searchTerms: [...new Set(searchTerms)], // Únicos
    category: rawFood.foodCategory || rawFood.food_category || 'Unknown',
    dataType: rawFood.dataType || rawFood.data_type || 'foundation_food',

    // Nutrientes básicos (por 100g)
    nutrients: {
      calories: findNutrient(rawFood.foodNutrients, 'Energy', 'kcal') || 0,
      protein: findNutrient(rawFood.foodNutrients, 'Protein') || 0,
      carbs: findNutrient(rawFood.foodNutrients, 'Carbohydrate, by difference') || 0,
      fat: findNutrient(rawFood.foodNutrients, 'Total lipid (fat)') || 0,
      fiber: findNutrient(rawFood.foodNutrients, 'Fiber, total dietary') || 0,
      sugar: findNutrient(rawFood.foodNutrients, 'Sugars, total including NLEA') || 0,
      sodium: findNutrient(rawFood.foodNutrients, 'Sodium, Na') || 0,
      cholesterol: findNutrient(rawFood.foodNutrients, 'Cholesterol') || 0,

      // Micronutrientes importantes
      calcium: findNutrient(rawFood.foodNutrients, 'Calcium, Ca') || 0,
      iron: findNutrient(rawFood.foodNutrients, 'Iron, Fe') || 0,
      vitaminC: findNutrient(rawFood.foodNutrients, 'Vitamin C, total ascorbic acid') || 0,
      vitaminA: findNutrient(rawFood.foodNutrients, 'Vitamin A, IU') || 0
    },

    // Variantes de cocción (si disponibles)
    cookingMethods: rawFood.cookingMethods || ['raw'],

    // Factores de retención nutricional por método
    retentionFactors: rawFood.retentionFactors || {
      raw: 1.0,
      boiled: 0.85,
      steamed: 0.90,
      fried: 0.80,
      baked: 0.88,
      grilled: 0.85
    },

    // Metadata
    source: 'USDA FoodData Central',
    lastUpdated: new Date()
  };
}

/**
 * Encontrar un nutriente específico en el array de nutrientes
 * @param {Array} nutrients
 * @param {string} name
 * @param {string} unit
 * @returns {number}
 */
function findNutrient(nutrients, name, unit = 'g') {
  if (!nutrients || !Array.isArray(nutrients)) return 0;

  const nutrient = nutrients.find(n => {
    const nutrientName = n.nutrient?.name || n.name || '';
    const nutrientUnit = n.nutrient?.unitName || n.unit_name || '';
    return nutrientName.includes(name) && (unit ? nutrientUnit.toLowerCase() === unit.toLowerCase() : true);
  });

  return nutrient ? (nutrient.amount || nutrient.value || 0) : 0;
}

/**
 * Importar datos desde un archivo JSON
 * @param {string} jsonUrl - URL del archivo JSON con datos USDA
 * @param {Function} progressCallback - Callback para reportar progreso (opcional)
 */
export async function importFromJSON(jsonUrl, progressCallback = null) {
  try {
    console.log('[USDA] Starting import from:', jsonUrl);

    const response = await fetch(jsonUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.statusText}`);
    }

    const data = await response.json();
    const foods = data.FoundationFoods || data.SRLegacyFoods || data.foods || [];

    console.log(`[USDA] Found ${foods.length} foods to import`);

    // Importar en batches de 100 para mejor performance
    const batchSize = 100;
    let imported = 0;

    for (let i = 0; i < foods.length; i += batchSize) {
      const batch = foods.slice(i, i + batchSize);
      const normalizedFoods = batch.map(normalizeFood);

      await db.foods.bulkAdd(normalizedFoods);
      imported += normalizedFoods.length;

      if (progressCallback) {
        progressCallback(imported, foods.length);
      }

      console.log(`[USDA] Imported ${imported}/${foods.length}`);
    }

    console.log(`[USDA] Import complete: ${imported} foods`);
    return imported;
  } catch (error) {
    console.error('[USDA] Import failed:', error);
    throw error;
  }
}

/**
 * Importar datos desde CSV (alternativa más ligera)
 * @param {string} csvUrl
 * @param {Function} progressCallback
 */
export async function importFromCSV(csvUrl, progressCallback = null) {
  try {
    console.log('[USDA] Starting CSV import from:', csvUrl);

    const response = await fetch(csvUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.statusText}`);
    }

    const csvText = await response.text();
    const lines = csvText.split('\n');
    const headers = lines[0].split(',').map(h => h.trim());

    console.log(`[USDA] Found ${lines.length - 1} foods in CSV`);

    const foods = [];
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',');

      if (values.length < headers.length) continue; // Skip invalid lines

      const food = {
        fdcId: parseInt(values[0]) || 0,
        description: values[1]?.replace(/"/g, '') || '',
        searchTerms: (values[1]?.toLowerCase() || '')
          .split(/[\s,]+/)
          .filter(t => t.length > 2),
        category: values[2]?.replace(/"/g, '') || 'Unknown',

        nutrients: {
          calories: parseFloat(values[3]) || 0,
          protein: parseFloat(values[4]) || 0,
          carbs: parseFloat(values[5]) || 0,
          fat: parseFloat(values[6]) || 0,
          fiber: parseFloat(values[7]) || 0
        },

        source: 'USDA FoodData Central',
        lastUpdated: new Date()
      };

      foods.push(food);

      // Import in batches
      if (foods.length >= 100) {
        await db.foods.bulkAdd([...foods]);
        if (progressCallback) {
          progressCallback(i, lines.length);
        }
        foods.length = 0; // Clear array
      }
    }

    // Import remaining
    if (foods.length > 0) {
      await db.foods.bulkAdd(foods);
    }

    console.log('[USDA] CSV import complete');
    return lines.length - 1;
  } catch (error) {
    console.error('[USDA] CSV import failed:', error);
    throw error;
  }
}

/**
 * Cargar dataset de muestra para testing (datos embebidos)
 * Incluye ~50 alimentos comunes para desarrollo
 */
export async function loadSampleDataset() {
  const sampleFoods = [
    {
      fdcId: 1001,
      description: 'Chicken breast, raw',
      searchTerms: ['chicken', 'breast', 'pollo', 'pechuga'],
      category: 'Poultry Products',
      dataType: 'foundation_food',
      nutrients: {
        calories: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
        fiber: 0,
        sugar: 0,
        sodium: 74,
        cholesterol: 85
      },
      cookingMethods: ['raw', 'grilled', 'baked', 'fried'],
      retentionFactors: {
        raw: 1.0,
        grilled: 0.85,
        baked: 0.88,
        fried: 0.75
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1002,
      description: 'Rice, white, long-grain, cooked',
      searchTerms: ['rice', 'arroz', 'white', 'blanco'],
      category: 'Cereal Grains and Pasta',
      nutrients: {
        calories: 130,
        protein: 2.7,
        carbs: 28.2,
        fat: 0.3,
        fiber: 0.4,
        sugar: 0.1,
        sodium: 1
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1003,
      description: 'Broccoli, raw',
      searchTerms: ['broccoli', 'brócoli', 'vegetable'],
      category: 'Vegetables and Vegetable Products',
      nutrients: {
        calories: 34,
        protein: 2.8,
        carbs: 6.6,
        fat: 0.4,
        fiber: 2.6,
        sugar: 1.7,
        sodium: 33,
        vitaminC: 89.2,
        calcium: 47
      },
      cookingMethods: ['raw', 'steamed', 'boiled'],
      retentionFactors: {
        raw: 1.0,
        steamed: 0.90,
        boiled: 0.75
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1004,
      description: 'Banana, raw',
      searchTerms: ['banana', 'plátano', 'fruit'],
      category: 'Fruits and Fruit Juices',
      nutrients: {
        calories: 89,
        protein: 1.1,
        carbs: 22.8,
        fat: 0.3,
        fiber: 2.6,
        sugar: 12.2,
        sodium: 1
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1005,
      description: 'Eggs, whole, raw',
      searchTerms: ['egg', 'huevo', 'eggs'],
      category: 'Dairy and Egg Products',
      nutrients: {
        calories: 143,
        protein: 12.6,
        carbs: 0.7,
        fat: 9.5,
        fiber: 0,
        cholesterol: 373,
        sodium: 142
      },
      cookingMethods: ['raw', 'boiled', 'fried', 'scrambled'],
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1006,
      description: 'Salmon, Atlantic, raw',
      searchTerms: ['salmon', 'salmón', 'fish', 'pescado'],
      category: 'Finfish and Shellfish Products',
      nutrients: {
        calories: 208,
        protein: 20,
        carbs: 0,
        fat: 13,
        cholesterol: 55,
        sodium: 59
      },
      cookingMethods: ['raw', 'grilled', 'baked'],
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1007,
      description: 'Bread, white, commercially prepared',
      searchTerms: ['bread', 'pan', 'white', 'blanco'],
      category: 'Baked Products',
      nutrients: {
        calories: 265,
        protein: 9,
        carbs: 49,
        fat: 3.2,
        fiber: 2.7,
        sugar: 5,
        sodium: 681
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    },
    {
      fdcId: 1008,
      description: 'Apple, raw, with skin',
      searchTerms: ['apple', 'manzana', 'fruit'],
      category: 'Fruits and Fruit Juices',
      nutrients: {
        calories: 52,
        protein: 0.3,
        carbs: 13.8,
        fat: 0.2,
        fiber: 2.4,
        sugar: 10.4
      },
      source: 'USDA FoodData Central',
      lastUpdated: new Date()
    }
  ];

  try {
    console.log('[USDA] Loading sample dataset...');
    await db.foods.bulkAdd(sampleFoods);
    console.log(`[USDA] Sample dataset loaded: ${sampleFoods.length} foods`);
    return sampleFoods.length;
  } catch (error) {
    console.error('[USDA] Failed to load sample dataset:', error);
    throw error;
  }
}

/**
 * Verificar si la base de datos de alimentos está poblada
 */
export async function isFoodDatabasePopulated() {
  const count = await db.foods.count();
  return count > 0;
}

/**
 * Limpiar base de datos de alimentos (usar con cuidado)
 */
export async function clearFoodDatabase() {
  try {
    await db.foods.clear();
    console.log('[USDA] Food database cleared');
  } catch (error) {
    console.error('[USDA] Failed to clear food database:', error);
    throw error;
  }
}
