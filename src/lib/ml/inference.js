// @ts-check
/**
 * ML Inference Wrapper
 *
 * Interfaz simplificada para usar el modelo ML desde componentes
 * Maneja el Web Worker internamente
 */

import ModelWorker from './model.worker.js?worker';

let worker = null;
let isWorkerReady = false;
let isModelLoaded = false;

const pendingCallbacks = new Map();
let callbackId = 0;

/**
 * Eventos del worker
 */
const eventHandlers = {
  onModelLoaded: null,
  onInferenceComplete: null,
  onError: null,
  onProgress: null
};

/**
 * Inicializar el worker de ML
 * @param {Object} config
 * @returns {Promise<boolean>}
 */
export async function initMLWorker(config = {}) {
  if (worker) {
    console.log('[Inference] Worker already initialized');
    return true;
  }

  return new Promise((resolve, reject) => {
    try {
      console.log('[Inference] Initializing ML worker...');

      worker = new ModelWorker();

      worker.onmessage = handleWorkerMessage;
      worker.onerror = (error) => {
        console.error('[Inference] Worker error:', error);
        if (eventHandlers.onError) {
          eventHandlers.onError(error);
        }
        reject(error);
      };

      // Inicializar worker
      const initCallback = callbackId++;
      pendingCallbacks.set(initCallback, { resolve, reject });

      worker.postMessage({
        type: 'INIT',
        data: {
          wasmPaths: config.wasmPaths || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.16.0/dist/'
        },
        callbackId: initCallback
      });
    } catch (error) {
      console.error('[Inference] Failed to create worker:', error);
      reject(error);
    }
  });
}

/**
 * Manejar mensajes del worker
 */
function handleWorkerMessage(event) {
  const { type, callbackId, ...data } = event.data;

  // Resolver callback pendiente si existe
  if (callbackId !== undefined && pendingCallbacks.has(callbackId)) {
    const { resolve, reject } = pendingCallbacks.get(callbackId);
    pendingCallbacks.delete(callbackId);

    if (data.error) {
      reject(new Error(data.error));
    } else {
      resolve(data);
    }
  }

  // Manejar eventos
  switch (type) {
    case 'INIT_COMPLETE':
      isWorkerReady = data.success;
      console.log('[Inference] Worker ready:', isWorkerReady);
      break;

    case 'MODEL_LOADED':
      isModelLoaded = data.success;
      console.log('[Inference] Model loaded:', isModelLoaded);
      if (eventHandlers.onModelLoaded) {
        eventHandlers.onModelLoaded(data);
      }
      break;

    case 'INFERENCE_COMPLETE':
      if (eventHandlers.onInferenceComplete) {
        eventHandlers.onInferenceComplete(data.detections, data.inferenceTime);
      }
      break;

    case 'ERROR':
      console.error('[Inference] Worker error:', data.error);
      if (eventHandlers.onError) {
        eventHandlers.onError(new Error(data.error));
      }
      break;

    case 'PROGRESS':
      if (eventHandlers.onProgress) {
        eventHandlers.onProgress(data.progress);
      }
      break;

    default:
      console.warn('[Inference] Unknown message type:', type);
  }
}

/**
 * Cargar modelo ML
 * @param {string} modelPath
 * @param {string} labelsPath
 * @returns {Promise<Object>}
 */
export async function loadModel(modelPath = '/models/yolov8n.onnx', labelsPath = '/models/labels.json') {
  if (!isWorkerReady) {
    throw new Error('Worker not initialized. Call initMLWorker() first.');
  }

  return new Promise((resolve, reject) => {
    const id = callbackId++;
    pendingCallbacks.set(id, { resolve, reject });

    worker.postMessage({
      type: 'LOAD_MODEL',
      data: { modelPath, labelsPath },
      callbackId: id
    });
  });
}

/**
 * Detectar alimentos en una imagen
 * @param {HTMLImageElement|HTMLCanvasElement|Blob|File} image
 * @returns {Promise<Array>} Detecciones
 */
export async function detectFood(image) {
  if (!isWorkerReady || !isModelLoaded) {
    throw new Error('Model not ready. Call loadModel() first.');
  }

  return new Promise(async (resolve, reject) => {
    try {
      // Convertir imagen a ImageData
      const { imageData, width, height } = await imageToImageData(image);

      const id = callbackId++;
      pendingCallbacks.set(id, { resolve: (data) => resolve(data.detections), reject });

      // Enviar al worker
      worker.postMessage({
        type: 'RUN_INFERENCE',
        data: {
          imageData: imageData.data,
          width,
          height
        },
        callbackId: id
      }, [imageData.data.buffer]); // Transfer ownership para mejor performance
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Convertir imagen a ImageData
 * @param {HTMLImageElement|HTMLCanvasElement|Blob|File} image
 * @returns {Promise<Object>}
 */
async function imageToImageData(image) {
  let canvas;
  let ctx;

  if (image instanceof HTMLImageElement) {
    canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
  } else if (image instanceof HTMLCanvasElement) {
    canvas = image;
    ctx = canvas.getContext('2d');
  } else if (image instanceof Blob || image instanceof File) {
    // Convertir Blob/File a Image primero
    const img = await blobToImage(image);
    return imageToImageData(img);
  } else {
    throw new Error('Unsupported image type');
  }

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  return {
    imageData,
    width: canvas.width,
    height: canvas.height
  };
}

/**
 * Convertir Blob a Image
 */
function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image from blob'));
    };

    img.src = url;
  });
}

/**
 * Obtener alimento de la base de datos basado en detección
 * @param {string} className - Nombre de la clase detectada
 * @returns {Promise<Object|null>}
 */
export async function getFoodFromDetection(className) {
  try {
    const { searchFoods } = await import('../db/dexie-db.js');

    // Buscar el alimento en la base de datos
    const results = await searchFoods(className, 1);

    if (results.length > 0) {
      return results[0];
    }

    // Intentar con nombre simplificado
    const simplifiedName = className.replace(/[_-]/g, ' ');
    const simplifiedResults = await searchFoods(simplifiedName, 1);

    return simplifiedResults.length > 0 ? simplifiedResults[0] : null;
  } catch (error) {
    console.error('[Inference] Failed to get food from detection:', error);
    return null;
  }
}

/**
 * Detectar y obtener información nutricional completa
 * @param {HTMLImageElement|HTMLCanvasElement|Blob} image
 * @returns {Promise<Array>} Detecciones con info nutricional
 */
export async function detectFoodWithNutrition(image) {
  const detections = await detectFood(image);

  // Enriquecer cada detección con información nutricional
  const enrichedDetections = await Promise.all(
    detections.map(async (detection) => {
      const foodData = await getFoodFromDetection(detection.className);

      return {
        ...detection,
        foodData,
        nutrients: foodData?.nutrients || null,
        hasNutritionInfo: !!foodData
      };
    })
  );

  return enrichedDetections;
}

/**
 * Actualizar configuración del modelo
 * @param {Object} config
 */
export function updateModelConfig(config) {
  if (!worker) {
    throw new Error('Worker not initialized');
  }

  worker.postMessage({
    type: 'UPDATE_CONFIG',
    data: { config }
  });
}

/**
 * Descargar modelo (liberar recursos)
 */
export function unloadModel() {
  if (!worker) return;

  worker.postMessage({
    type: 'UNLOAD_MODEL'
  });

  isModelLoaded = false;
}

/**
 * Terminar worker completamente
 */
export function terminateWorker() {
  if (worker) {
    worker.terminate();
    worker = null;
    isWorkerReady = false;
    isModelLoaded = false;
    console.log('[Inference] Worker terminated');
  }
}

/**
 * Registrar event handlers
 */
export function on(event, callback) {
  if (event in eventHandlers) {
    eventHandlers[event] = callback;
  } else {
    console.warn(`[Inference] Unknown event: ${event}`);
  }
}

/**
 * Remover event handler
 */
export function off(event) {
  if (event in eventHandlers) {
    eventHandlers[event] = null;
  }
}

/**
 * Verificar estado
 */
export function getStatus() {
  return {
    workerReady: isWorkerReady,
    modelLoaded: isModelLoaded
  };
}

/**
 * Dibujar bounding boxes sobre imagen
 * @param {HTMLCanvasElement} canvas
 * @param {Array} detections
 * @param {Object} options
 */
export function drawDetections(canvas, detections, options = {}) {
  const ctx = canvas.getContext('2d');

  const {
    boxColor = '#4CAF50',
    textColor = '#FFFFFF',
    textBackground = '#4CAF50',
    lineWidth = 3,
    fontSize = 16,
    showConfidence = true
  } = options;

  detections.forEach(det => {
    const [x1, y1, x2, y2] = det.bbox;
    const width = x2 - x1;
    const height = y2 - y1;

    // Dibujar box
    ctx.strokeStyle = boxColor;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(x1, y1, width, height);

    // Preparar texto
    const label = showConfidence
      ? `${det.className} ${(det.confidence * 100).toFixed(1)}%`
      : det.className;

    ctx.font = `${fontSize}px Arial`;
    const textWidth = ctx.measureText(label).width;
    const textHeight = fontSize;

    // Fondo del texto
    ctx.fillStyle = textBackground;
    ctx.fillRect(x1, y1 - textHeight - 4, textWidth + 8, textHeight + 4);

    // Texto
    ctx.fillStyle = textColor;
    ctx.fillText(label, x1 + 4, y1 - 4);
  });
}

export default {
  initMLWorker,
  loadModel,
  detectFood,
  detectFoodWithNutrition,
  getFoodFromDetection,
  updateModelConfig,
  unloadModel,
  terminateWorker,
  on,
  off,
  getStatus,
  drawDetections
};
