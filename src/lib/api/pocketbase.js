// @ts-check
import PocketBase from 'pocketbase';
import { writable } from 'svelte/store';

/**
 * PocketBase Client
 *
 * Cliente singleton para conexión con PocketBase backend
 */

// URL del servidor PocketBase (cambiar según el entorno)
const PB_URL = import.meta.env.VITE_POCKETBASE_URL || 'http://localhost:8090';

// Instancia singleton de PocketBase
export const pb = new PocketBase(PB_URL);

// Stores de Svelte para reactividad
export const currentUser = writable(pb.authStore.model);
export const isAuthenticated = writable(pb.authStore.isValid);

// Escuchar cambios en el auth store
pb.authStore.onChange((token, model) => {
  currentUser.set(model);
  isAuthenticated.set(pb.authStore.isValid);
  console.log('[PocketBase] Auth state changed:', pb.authStore.isValid ? 'authenticated' : 'logged out');
});

/**
 * Inicializar PocketBase
 */
export async function initPocketBase() {
  try {
    // Verificar conexión con el servidor
    await pb.health.check();
    console.log('[PocketBase] Connected to server:', PB_URL);

    // Intentar auto-refrescar auth si existe token guardado
    if (pb.authStore.isValid) {
      try {
        await pb.collection('users').authRefresh();
        console.log('[PocketBase] Session restored');
      } catch (error) {
        console.warn('[PocketBase] Session expired, clearing auth');
        pb.authStore.clear();
      }
    }

    return true;
  } catch (error) {
    console.warn('[PocketBase] Server not reachable:', error.message);
    console.log('[PocketBase] Running in offline mode');
    return false;
  }
}

/**
 * Registrar un nuevo usuario
 * @param {Object} userData
 * @returns {Promise<Object>}
 */
export async function registerUser(userData) {
  try {
    const user = await pb.collection('users').create({
      email: userData.email,
      password: userData.password,
      passwordConfirm: userData.passwordConfirm,
      name: userData.name || '',
      emailVisibility: true,
      dailyCalorieGoal: userData.dailyCalorieGoal || 2000,
      preferences: userData.preferences || {
        dietaryRestrictions: [],
        measurementSystem: 'metric'
      }
    });

    console.log('[PocketBase] User registered:', user.id);

    // Auto-login después del registro
    await loginUser(userData.email, userData.password);

    return user;
  } catch (error) {
    console.error('[PocketBase] Registration failed:', error);
    throw error;
  }
}

/**
 * Iniciar sesión
 * @param {string} email
 * @param {string} password
 * @returns {Promise<Object>}
 */
export async function loginUser(email, password) {
  try {
    const authData = await pb.collection('users').authWithPassword(email, password);

    console.log('[PocketBase] Login successful:', authData.record.id);

    return authData.record;
  } catch (error) {
    console.error('[PocketBase] Login failed:', error);
    throw error;
  }
}

/**
 * Cerrar sesión
 */
export function logoutUser() {
  pb.authStore.clear();
  console.log('[PocketBase] User logged out');
}

/**
 * Obtener usuario actual
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return pb.authStore.model;
}

/**
 * Actualizar perfil de usuario
 * @param {string} userId
 * @param {Object} updates
 * @returns {Promise<Object>}
 */
export async function updateUserProfile(userId, updates) {
  try {
    const user = await pb.collection('users').update(userId, updates);
    console.log('[PocketBase] Profile updated');
    return user;
  } catch (error) {
    console.error('[PocketBase] Profile update failed:', error);
    throw error;
  }
}

/**
 * Crear colecciones en PocketBase (llamar en setup inicial)
 * Este código es de referencia - las colecciones se crean desde PocketBase Admin UI
 */
export const COLLECTION_SCHEMAS = {
  users: {
    name: 'users',
    type: 'auth',
    schema: [
      { name: 'name', type: 'text', required: false },
      { name: 'dailyCalorieGoal', type: 'number', required: false },
      { name: 'preferences', type: 'json', required: false }
    ]
  },

  meals: {
    name: 'meals',
    type: 'base',
    schema: [
      { name: 'userId', type: 'relation', required: true, options: { collectionId: 'users' } },
      { name: 'foodName', type: 'text', required: true },
      { name: 'calories', type: 'number', required: true },
      { name: 'protein', type: 'number', required: false },
      { name: 'carbs', type: 'number', required: false },
      { name: 'fat', type: 'number', required: false },
      { name: 'quantity', type: 'number', required: true },
      { name: 'image', type: 'file', required: false, options: { maxSelect: 1, maxSize: 5242880 } },
      { name: 'detectionConfidence', type: 'number', required: false },
      { name: 'cookingMethod', type: 'text', required: false },
      { name: 'timestamp', type: 'date', required: true }
    ],
    indexes: [
      'CREATE INDEX idx_meals_user ON meals(userId)',
      'CREATE INDEX idx_meals_timestamp ON meals(timestamp)'
    ]
  }
};

/**
 * Script de inicialización de PocketBase
 * Ejecutar manualmente desde PocketBase Admin Dashboard
 */
export const POCKETBASE_SETUP_INSTRUCTIONS = `
# PocketBase Setup Instructions

## 1. Descargar e Iniciar PocketBase

wget https://github.com/pocketbase/pocketbase/releases/latest/download/pocketbase_linux_amd64.zip
unzip pocketbase_linux_amd64.zip
./pocketbase serve

## 2. Acceder al Admin UI

http://localhost:8090/_/

## 3. Crear Colecciones

### Collection: users (Auth)
- Tipo: Auth collection
- Campos adicionales:
  - name (Text)
  - dailyCalorieGoal (Number, default: 2000)
  - preferences (JSON)

### Collection: meals
- Tipo: Base collection
- Campos:
  - userId (Relation → users)
  - foodName (Text, required)
  - calories (Number, required)
  - protein (Number)
  - carbs (Number)
  - fat (Number)
  - quantity (Number, required)
  - image (File, max: 1, maxSize: 5MB)
  - detectionConfidence (Number)
  - cookingMethod (Text)
  - timestamp (Date, required)

### API Rules (meals)
- List: @request.auth.id != "" && userId = @request.auth.id
- View: @request.auth.id != "" && userId = @request.auth.id
- Create: @request.auth.id != "" && @request.data.userId = @request.auth.id
- Update: @request.auth.id != "" && userId = @request.auth.id
- Delete: @request.auth.id != "" && userId = @request.auth.id

## 4. Variables de Entorno

Crear archivo .env en la raíz del proyecto:

VITE_POCKETBASE_URL=http://localhost:8090
`;

export default pb;
