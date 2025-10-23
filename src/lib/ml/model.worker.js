// @ts-check
/**
 * ML Model Web Worker
 *
 * Ejecuta inferencia de ML en un hilo separado para no bloquear la UI
 * Recibe imágenes, ejecuta detección y devuelve resultados
 */

import * as ort from 'onnxruntime-web';

let modelSession = null;
let modelLabels = null;
let isInitialized = false;

const MODEL_CONFIG = {
  inputSize: 640,
  confidenceThreshold: 0.25,
  iouThreshold: 0.45,
  maxDetections: 10
};

/**
 * Mensajes del worker
 */
self.onmessage = async (event) => {
  const { type, data } = event.data;

  try {
    switch (type) {
      case 'INIT':
        await initializeWorker(data);
        break;

      case 'LOAD_MODEL':
        await loadModelInWorker(data.modelPath, data.labelsPath);
        break;

      case 'RUN_INFERENCE':
        await runInferenceInWorker(data.imageData, data.width, data.height);
        break;

      case 'UPDATE_CONFIG':
        updateConfig(data.config);
        break;

      case 'UNLOAD_MODEL':
        unloadModelInWorker();
        break;

      default:
        self.postMessage({
          type: 'ERROR',
          error: `Unknown message type: ${type}`
        });
    }
  } catch (error) {
    self.postMessage({
      type: 'ERROR',
      error: error.message,
      stack: error.stack
    });
  }
};

/**
 * Inicializar ONNX Runtime en el worker
 */
async function initializeWorker(config = {}) {
  try {
    console.log('[Worker] Initializing ONNX Runtime...');

    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = config.wasmPaths || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.16.0/dist/';

    isInitialized = true;

    self.postMessage({
      type: 'INIT_COMPLETE',
      success: true
    });

    console.log('[Worker] ONNX Runtime initialized');
  } catch (error) {
    console.error('[Worker] Initialization failed:', error);
    self.postMessage({
      type: 'INIT_COMPLETE',
      success: false,
      error: error.message
    });
  }
}

/**
 * Cargar modelo en el worker
 */
async function loadModelInWorker(modelPath, labelsPath) {
  try {
    console.log('[Worker] Loading model from:', modelPath);

    const startTime = performance.now();

    // Cargar modelo
    modelSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });

    const loadTime = performance.now() - startTime;

    // Cargar etiquetas
    if (labelsPath) {
      const response = await fetch(labelsPath);
      const data = await response.json();
      modelLabels = data.classes;
      console.log(`[Worker] Loaded ${modelLabels.length} labels`);
    }

    self.postMessage({
      type: 'MODEL_LOADED',
      success: true,
      loadTime
    });

    console.log(`[Worker] Model loaded in ${loadTime.toFixed(2)}ms`);
  } catch (error) {
    console.error('[Worker] Model loading failed:', error);
    self.postMessage({
      type: 'MODEL_LOADED',
      success: false,
      error: error.message
    });
  }
}

/**
 * Ejecutar inferencia en el worker
 */
async function runInferenceInWorker(imageData, width, height) {
  if (!modelSession) {
    throw new Error('Model not loaded');
  }

  try {
    const startTime = performance.now();

    // Preprocesar imagen
    const preprocessed = preprocessImageData(imageData, width, height);

    // Crear tensor
    const inputTensor = new ort.Tensor('float32', preprocessed.data, preprocessed.dims);

    // Ejecutar inferencia
    const feeds = { images: inputTensor };
    const results = await modelSession.run(feeds);

    // Post-procesar
    const output = results.output0.data;
    const outputShape = results.output0.dims;

    const detections = postprocessYOLO(
      output,
      outputShape,
      preprocessed.scale,
      preprocessed.offsetX,
      preprocessed.offsetY,
      width,
      height
    );

    const inferenceTime = performance.now() - startTime;

    self.postMessage({
      type: 'INFERENCE_COMPLETE',
      detections,
      inferenceTime
    });

    console.log(`[Worker] Inference: ${inferenceTime.toFixed(2)}ms, ${detections.length} detections`);
  } catch (error) {
    console.error('[Worker] Inference failed:', error);
    self.postMessage({
      type: 'INFERENCE_COMPLETE',
      detections: [],
      error: error.message
    });
  }
}

/**
 * Preprocesar ImageData
 */
function preprocessImageData(imageData, width, height) {
  const size = MODEL_CONFIG.inputSize;

  // Calcular escala y offsets para letterbox
  const scale = Math.min(size / width, size / height);
  const scaledWidth = width * scale;
  const scaledHeight = height * scale;
  const offsetX = (size - scaledWidth) / 2;
  const offsetY = (size - scaledHeight) / 2;

  // Crear canvas para redimensionar
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Fondo gris
  ctx.fillStyle = '#727272';
  ctx.fillRect(0, 0, size, size);

  // Crear ImageBitmap desde ImageData
  const tempCanvas = new OffscreenCanvas(width, height);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.putImageData(new ImageData(imageData, width, height), 0, 0);

  // Redimensionar
  ctx.drawImage(tempCanvas, 0, 0, width, height, offsetX, offsetY, scaledWidth, scaledHeight);

  // Obtener píxeles
  const resizedImageData = ctx.getImageData(0, 0, size, size);
  const pixels = resizedImageData.data;

  // Convertir a tensor NCHW
  const float32Data = new Float32Array(3 * size * size);

  for (let i = 0; i < pixels.length; i += 4) {
    const pixelIndex = i / 4;
    const r = pixels[i] / 255.0;
    const g = pixels[i + 1] / 255.0;
    const b = pixels[i + 2] / 255.0;

    float32Data[pixelIndex] = r;
    float32Data[size * size + pixelIndex] = g;
    float32Data[size * size * 2 + pixelIndex] = b;
  }

  return {
    data: float32Data,
    dims: [1, 3, size, size],
    scale,
    offsetX,
    offsetY
  };
}

/**
 * Post-procesar salida YOLO
 */
function postprocessYOLO(output, shape, scale, offsetX, offsetY, originalWidth, originalHeight) {
  const numDetections = shape[2];
  const numClasses = shape[1] - 4;

  const detections = [];

  for (let i = 0; i < numDetections; i++) {
    const cx = output[i];
    const cy = output[numDetections + i];
    const w = output[2 * numDetections + i];
    const h = output[3 * numDetections + i];

    let maxScore = 0;
    let maxClass = 0;

    for (let c = 0; c < numClasses; c++) {
      const score = output[(4 + c) * numDetections + i];
      if (score > maxScore) {
        maxScore = score;
        maxClass = c;
      }
    }

    if (maxScore < MODEL_CONFIG.confidenceThreshold) continue;

    const x1 = cx - w / 2;
    const y1 = cy - h / 2;
    const x2 = cx + w / 2;
    const y2 = cy + h / 2;

    const adjustedX1 = (x1 - offsetX) / scale;
    const adjustedY1 = (y1 - offsetY) / scale;
    const adjustedX2 = (x2 - offsetX) / scale;
    const adjustedY2 = (y2 - offsetY) / scale;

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

  const filteredDetections = applyNMS(detections, MODEL_CONFIG.iouThreshold);
  return filteredDetections.slice(0, MODEL_CONFIG.maxDetections);
}

/**
 * Non-Maximum Suppression
 */
function applyNMS(detections, iouThreshold) {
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
 * Calcular IoU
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
 * Actualizar configuración
 */
function updateConfig(config) {
  Object.assign(MODEL_CONFIG, config);
  self.postMessage({
    type: 'CONFIG_UPDATED',
    config: MODEL_CONFIG
  });
}

/**
 * Descargar modelo
 */
function unloadModelInWorker() {
  modelSession = null;
  modelLabels = null;
  self.postMessage({
    type: 'MODEL_UNLOADED'
  });
  console.log('[Worker] Model unloaded');
}
