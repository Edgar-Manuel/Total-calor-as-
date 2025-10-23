// @ts-check

/**
 * Nutrition Calculation Utilities
 *
 * Funciones para calcular valores nutricionales
 * Incluye ajustes por cantidad, método de cocción, etc.
 */

/**
 * Factores de retención nutricional por método de cocción
 * Basado en USDA Nutrient Retention Factors
 */
export const RETENTION_FACTORS = {
  // Método: { protein, vitamins, minerals }
  raw: { protein: 1.0, vitamins: 1.0, minerals: 1.0, calories: 1.0 },
  boiled: { protein: 0.95, vitamins: 0.70, minerals: 0.85, calories: 0.95 },
  steamed: { protein: 0.98, vitamins: 0.85, minerals: 0.95, calories: 0.98 },
  fried: { protein: 0.90, vitamins: 0.60, minerals: 0.80, calories: 1.15 }, // +15% calorías por aceite
  baked: { protein: 0.95, vitamins: 0.80, minerals: 0.90, calories: 1.0 },
  grilled: { protein: 0.92, vitamins: 0.75, minerals: 0.88, calories: 0.98 },
  microwaved: { protein: 0.97, vitamins: 0.88, minerals: 0.95, calories: 0.99 },
  roasted: { protein: 0.93, vitamins: 0.78, minerals: 0.87, calories: 1.02 }
};

/**
 * Calcular nutrientes ajustados por cantidad
 * @param {Object} baseNutrients - Nutrientes base (por 100g)
 * @param {number} quantity - Cantidad en gramos
 * @returns {Object}
 */
export function calculateByQuantity(baseNutrients, quantity) {
  const factor = quantity / 100;

  return {
    calories: Math.round(baseNutrients.calories * factor),
    protein: roundToDecimal(baseNutrients.protein * factor, 1),
    carbs: roundToDecimal(baseNutrients.carbs * factor, 1),
    fat: roundToDecimal(baseNutrients.fat * factor, 1),
    fiber: roundToDecimal((baseNutrients.fiber || 0) * factor, 1),
    sugar: roundToDecimal((baseNutrients.sugar || 0) * factor, 1),
    sodium: roundToDecimal((baseNutrients.sodium || 0) * factor, 1),
    cholesterol: roundToDecimal((baseNutrients.cholesterol || 0) * factor, 1)
  };
}

/**
 * Calcular nutrientes ajustados por método de cocción
 * @param {Object} baseNutrients
 * @param {string} cookingMethod
 * @returns {Object}
 */
export function calculateByCookingMethod(baseNutrients, cookingMethod = 'raw') {
  const factors = RETENTION_FACTORS[cookingMethod] || RETENTION_FACTORS.raw;

  return {
    calories: Math.round(baseNutrients.calories * factors.calories),
    protein: roundToDecimal(baseNutrients.protein * factors.protein, 1),
    carbs: roundToDecimal(baseNutrients.carbs, 1), // Carbos generalmente no cambian
    fat: roundToDecimal(baseNutrients.fat * factors.calories, 1), // Se ajusta con calorías
    fiber: roundToDecimal(baseNutrients.fiber || 0, 1),
    sugar: roundToDecimal(baseNutrients.sugar || 0, 1),
    sodium: roundToDecimal((baseNutrients.sodium || 0) * factors.minerals, 1),
    cholesterol: roundToDecimal(baseNutrients.cholesterol || 0, 1)
  };
}

/**
 * Calcular nutrientes completos (cantidad + cocción)
 * @param {Object} baseNutrients - Nutrientes base por 100g raw
 * @param {number} quantity - Gramos
 * @param {string} cookingMethod
 * @returns {Object}
 */
export function calculateNutrients(baseNutrients, quantity, cookingMethod = 'raw') {
  // Primero aplicar método de cocción
  const cookedNutrients = calculateByCookingMethod(baseNutrients, cookingMethod);

  // Luego ajustar por cantidad
  return calculateByQuantity(cookedNutrients, quantity);
}

/**
 * Calcular distribución de macronutrientes en porcentaje
 * @param {number} protein - gramos
 * @param {number} carbs - gramos
 * @param {number} fat - gramos
 * @returns {Object}
 */
export function calculateMacroDistribution(protein, carbs, fat) {
  // Calorías por macronutriente
  const proteinCals = protein * 4;
  const carbsCals = carbs * 4;
  const fatCals = fat * 9;

  const total = proteinCals + carbsCals + fatCals;

  if (total === 0) {
    return { protein: 0, carbs: 0, fat: 0 };
  }

  return {
    protein: Math.round((proteinCals / total) * 100),
    carbs: Math.round((carbsCals / total) * 100),
    fat: Math.round((fatCals / total) * 100)
  };
}

/**
 * Calcular calorías a partir de macronutrientes
 * @param {number} protein
 * @param {number} carbs
 * @param {number} fat
 * @returns {number}
 */
export function calculateCaloriesFromMacros(protein, carbs, fat) {
  return Math.round((protein * 4) + (carbs * 4) + (fat * 9));
}

/**
 * Sumar nutrientes de múltiples comidas
 * @param {Array<Object>} meals
 * @returns {Object}
 */
export function sumNutrients(meals) {
  return meals.reduce((total, meal) => {
    return {
      calories: total.calories + (meal.calories || 0),
      protein: total.protein + (meal.protein || 0),
      carbs: total.carbs + (meal.carbs || 0),
      fat: total.fat + (meal.fat || 0),
      fiber: total.fiber + (meal.fiber || 0),
      sugar: total.sugar + (meal.sugar || 0),
      sodium: total.sodium + (meal.sodium || 0),
      cholesterol: total.cholesterol + (meal.cholesterol || 0)
    };
  }, {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    sugar: 0,
    sodium: 0,
    cholesterol: 0
  });
}

/**
 * Calcular progreso hacia meta diaria
 * @param {number} current
 * @param {number} goal
 * @returns {Object}
 */
export function calculateProgress(current, goal) {
  const percentage = goal > 0 ? Math.round((current / goal) * 100) : 0;
  const remaining = Math.max(0, goal - current);

  return {
    current,
    goal,
    percentage,
    remaining,
    exceeded: current > goal,
    exceedAmount: Math.max(0, current - goal)
  };
}

/**
 * Obtener recomendación de macronutrientes basada en calorías
 * @param {number} totalCalories
 * @param {string} profile - 'balanced', 'low-carb', 'high-protein', 'low-fat'
 * @returns {Object}
 */
export function getMacroRecommendations(totalCalories, profile = 'balanced') {
  const profiles = {
    balanced: { protein: 0.30, carbs: 0.40, fat: 0.30 },
    'low-carb': { protein: 0.35, carbs: 0.20, fat: 0.45 },
    'high-protein': { protein: 0.40, carbs: 0.30, fat: 0.30 },
    'low-fat': { protein: 0.30, carbs: 0.50, fat: 0.20 }
  };

  const ratios = profiles[profile] || profiles.balanced;

  return {
    protein: Math.round((totalCalories * ratios.protein) / 4), // gramos
    carbs: Math.round((totalCalories * ratios.carbs) / 4), // gramos
    fat: Math.round((totalCalories * ratios.fat) / 9), // gramos
    profile
  };
}

/**
 * Convertir unidades comunes a gramos
 * @param {number} amount
 * @param {string} unit
 * @param {number} density - densidad del alimento (g/ml) para líquidos
 * @returns {number}
 */
export function convertToGrams(amount, unit, density = 1.0) {
  const conversions = {
    g: 1,
    kg: 1000,
    mg: 0.001,
    oz: 28.35,
    lb: 453.592,
    ml: density,
    l: density * 1000,
    cup: 240 * density,
    tbsp: 15 * density,
    tsp: 5 * density
  };

  return amount * (conversions[unit.toLowerCase()] || 1);
}

/**
 * Redondear a N decimales
 * @param {number} value
 * @param {number} decimals
 * @returns {number}
 */
function roundToDecimal(value, decimals = 1) {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Validar que los nutrientes sean valores razonables
 * @param {Object} nutrients
 * @returns {boolean}
 */
export function validateNutrients(nutrients) {
  // Verificar que las calorías coincidan aproximadamente con los macros
  const calculatedCals = calculateCaloriesFromMacros(
    nutrients.protein || 0,
    nutrients.carbs || 0,
    nutrients.fat || 0
  );

  const difference = Math.abs(calculatedCals - nutrients.calories);
  const tolerance = nutrients.calories * 0.15; // 15% de tolerancia

  return difference <= tolerance;
}

/**
 * Formatear nutrientes para visualización
 * @param {Object} nutrients
 * @returns {Object}
 */
export function formatNutrients(nutrients) {
  return {
    calories: `${nutrients.calories} kcal`,
    protein: `${nutrients.protein}g`,
    carbs: `${nutrients.carbs}g`,
    fat: `${nutrients.fat}g`,
    fiber: nutrients.fiber ? `${nutrients.fiber}g` : '-',
    sugar: nutrients.sugar ? `${nutrients.sugar}g` : '-',
    sodium: nutrients.sodium ? `${nutrients.sodium}mg` : '-',
    cholesterol: nutrients.cholesterol ? `${nutrients.cholesterol}mg` : '-'
  };
}
