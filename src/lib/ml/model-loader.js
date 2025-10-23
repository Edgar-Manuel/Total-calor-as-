// @ts-check
import * as ort from 'onnxruntime-web';

/**
 * ML Model Loader
 *
 * Carga y gestiona el modelo ONNX para detección de alimentos
 * Soporta YOLOv8 y otros modelos compatibles con ONNX Runtime
 */

let modelSession = null;
let modelLabels = null;
let isModelLoaded = false;

/**
 * Configuración del modelo
 */
const MODEL_CONFIG = {
  modelPath: '/models/yolov8n.onnx',
  labelsPath: '/models/labels.json',
  inputSize: 640, // YOLOv8 usa 640x640
  confidenceThreshold: 0.25,
  iouThreshold: 0.45,
  maxDetections: 10
};

/**
 * Inicializar ONNX Runtime
 */
export async function initONNXRuntime() {
  try {
    // Configurar ONNX Runtime para Web
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;

    // Usar WASM backend (más compatible que WebGL)
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.16.0/dist/';

    console.log('[ML] ONNX Runtime initialized');
    return true;
  } catch (error) {
    console.error('[ML] Failed to initialize ONNX Runtime:', error);
    return false;
  }
}

/**
 * Cargar el modelo ONNX
 * @param {string} modelPath - Ruta al archivo .onnx
 * @returns {Promise<boolean>}
 */
export async function loadModel(modelPath = MODEL_CONFIG.modelPath) {
  if (isModelLoaded) {
    console.log('[ML] Model already loaded');
    return true;
  }

  try {
    console.log('[ML] Loading model from:', modelPath);

    const startTime = performance.now();

    // Cargar el modelo
    modelSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });

    const loadTime = performance.now() - startTime;
    console.log(`[ML] Model loaded in ${loadTime.toFixed(2)}ms`);

    // Cargar etiquetas
    await loadLabels();

    isModelLoaded = true;
    return true;
  } catch (error) {
    console.error('[ML] Failed to load model:', error);
    isModelLoaded = false;
    return false;
  }
}

/**
 * Cargar etiquetas de clases
 */
async function loadLabels() {
  try {
    const response = await fetch(MODEL_CONFIG.labelsPath);
    const data = await response.json();
    modelLabels = data.classes;
    console.log(`[ML] Loaded ${modelLabels.length} class labels`);
  } catch (error) {
    console.error('[ML] Failed to load labels:', error);
    // Fallback a etiquetas básicas
    modelLabels = ['food', 'unknown'];
  }
}

/**
 * Preprocesar imagen para el modelo
 * @param {HTMLImageElement|HTMLCanvasElement} image
 * @returns {Object} Tensor de entrada
 */
function preprocessImage(image) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  const size = MODEL_CONFIG.inputSize;
  canvas.width = size;
  canvas.height = size;

  // Redimensionar imagen manteniendo aspecto (letterbox)
  const scale = Math.min(size / image.width, size / image.height);
  const scaledWidth = image.width * scale;
  const scaledHeight = image.height * scale;
  const x = (size - scaledWidth) / 2;
  const y = (size - scaledHeight) / 2;

  // Fondo gris (114, 114, 114) como YOLOv8
  ctx.fillStyle = '#727272';
  ctx.fillRect(0, 0, size, size);

  // Dibujar imagen
  ctx.drawImage(image, x, y, scaledWidth, scaledHeight);

  // Obtener datos de píxeles
  const imageData = ctx.getImageData(0, 0, size, size);
  const pixels = imageData.data;

  // Convertir a formato NCHW y normalizar [0-1]
  const float32Data = new Float32Array(3 * size * size);

  for (let i = 0; i < pixels.length; i += 4) {
    const pixelIndex = i / 4;
    const r = pixels[i] / 255.0;
    const g = pixels[i + 1] / 255.0;
    const b = pixels[i + 2] / 255.0;

    // NCHW format: [batch, channel, height, width]
    float32Data[pixelIndex] = r; // R channel
    float32Data[size * size + pixelIndex] = g; // G channel
    float32Data[size * size * 2 + pixelIndex] = b; // B channel
  }

  return {
    data: float32Data,
    dims: [1, 3, size, size],
    scale,
    offsetX: x,
    offsetY: y
  };
}

/**
 * Ejecutar inferencia en el modelo
 * @param {HTMLImageElement|HTMLCanvasElement} image
 * @returns {Promise<Array>} Detecciones
 */
export async function runInference(image) {
  if (!isModelLoaded || !modelSession) {
    throw new Error('Model not loaded. Call loadModel() first.');
  }

  try {
    const startTime = performance.now();

    // Preprocesar imagen
    const preprocessed = preprocessImage(image);

    // Crear tensor de entrada
    const inputTensor = new ort.Tensor('float32', preprocessed.data, preprocessed.dims);

    // Ejecutar inferencia
    const feeds = { images: inputTensor };
    const results = await modelSession.run(feeds);

    // Procesar salida (formato YOLOv8)
    const output = results.output0.data;
    const outputShape = results.output0.dims; // [1, 84, 8400] para YOLOv8

    const detections = postprocessYOLO(
      output,
      outputShape,
      preprocessed.scale,
      preprocessed.offsetX,
      preprocessed.offsetY,
      image.width,
      image.height
    );

    const inferenceTime = performance.now() - startTime;
    console.log(`[ML] Inference completed in ${inferenceTime.toFixed(2)}ms`);
    console.log(`[ML] Found ${detections.length} detections`);

    return detections;
  } catch (error) {
    console.error('[ML] Inference failed:', error);
    throw error;
  }
}

/**
 * Post-procesar salida de YOLOv8
 * @param {Float32Array} output
 * @param {Array} shape
 * @param {number} scale
 * @param {number} offsetX
 * @param {number} offsetY
 * @param {number} originalWidth
 * @param {number} originalHeight
 * @returns {Array}
 */
function postprocessYOLO(output, shape, scale, offsetX, offsetY, originalWidth, originalHeight) {
  const numDetections = shape[2]; // 8400 para YOLOv8
  const numClasses = shape[1] - 4; // 80 clases típicamente

  const detections = [];

  // Iterar sobre todas las detecciones
  for (let i = 0; i < numDetections; i++) {
    // Obtener bbox (cx, cy, w, h)
    const cx = output[i];
    const cy = output[numDetections + i];
    const w = output[2 * numDetections + i];
    const h = output[3 * numDetections + i];

    // Obtener scores de clases
    let maxScore = 0;
    let maxClass = 0;

    for (let c = 0; c < numClasses; c++) {
      const score = output[(4 + c) * numDetections + i];
      if (score > maxScore) {
        maxScore = score;
        maxClass = c;
      }
    }

    // Filtrar por confianza
    if (maxScore < MODEL_CONFIG.confidenceThreshold) continue;

    // Convertir de centro a esquinas
    const x1 = cx - w / 2;
    const y1 = cy - h / 2;
    const x2 = cx + w / 2;
    const y2 = cy + h / 2;

    // Ajustar coordenadas al tamaño original
    const adjustedX1 = ((x1 - offsetX) / scale);
    const adjustedY1 = ((y1 - offsetY) / scale);
    const adjustedX2 = ((x2 - offsetX) / scale);
    const adjustedY2 = ((y2 - offsetY) / scale);

    detections.push({
      bbox: [
        Math.max(0, adjustedX1),
        Math.max(0, adjustedY1),
        Math.min(originalWidth, adjustedX2),
        Math.min(originalHeight, adjustedY2)
      ],
      class: maxClass,
      className: modelLabels?.[maxClass] || `class_${maxClass}`,
      confidence: maxScore
    });
  }

  // Aplicar Non-Maximum Suppression (NMS)
  const filteredDetections = applyNMS(detections, MODEL_CONFIG.iouThreshold);

  // Limitar número de detecciones
  return filteredDetections.slice(0, MODEL_CONFIG.maxDetections);
}

/**
 * Non-Maximum Suppression
 * @param {Array} detections
 * @param {number} iouThreshold
 * @returns {Array}
 */
function applyNMS(detections, iouThreshold) {
  // Ordenar por confianza descendente
  detections.sort((a, b) => b.confidence - a.confidence);

  const keep = [];

  while (detections.length > 0) {
    const current = detections.shift();
    keep.push(current);

    detections = detections.filter(det => {
      const iou = calculateIoU(current.bbox, det.bbox);
      return iou < iouThreshold;
    });
  }

  return keep;
}

/**
 * Calcular Intersection over Union
 * @param {Array} bbox1 - [x1, y1, x2, y2]
 * @param {Array} bbox2 - [x1, y1, x2, y2]
 * @returns {number}
 */
function calculateIoU(bbox1, bbox2) {
  const x1 = Math.max(bbox1[0], bbox2[0]);
  const y1 = Math.max(bbox1[1], bbox2[1]);
  const x2 = Math.min(bbox1[2], bbox2[2]);
  const y2 = Math.min(bbox1[3], bbox2[3]);

  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);

  const area1 = (bbox1[2] - bbox1[0]) * (bbox1[3] - bbox1[1]);
  const area2 = (bbox2[2] - bbox2[0]) * (bbox2[3] - bbox2[1]);

  const union = area1 + area2 - intersection;

  return union > 0 ? intersection / union : 0;
}

/**
 * Verificar si el modelo está cargado
 * @returns {boolean}
 */
export function isModelReady() {
  return isModelLoaded;
}

/**
 * Descargar modelo (liberar recursos)
 */
export async function unloadModel() {
  if (modelSession) {
    // ONNX Runtime no tiene método dispose directo
    modelSession = null;
    isModelLoaded = false;
    console.log('[ML] Model unloaded');
  }
}

/**
 * Obtener configuración del modelo
 */
export function getModelConfig() {
  return { ...MODEL_CONFIG };
}

/**
 * Actualizar configuración del modelo
 * @param {Object} config
 */
export function updateModelConfig(config) {
  Object.assign(MODEL_CONFIG, config);
  console.log('[ML] Model config updated:', MODEL_CONFIG);
}
