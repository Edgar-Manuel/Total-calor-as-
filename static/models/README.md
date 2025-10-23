# ML Models for Food Detection

## Modelo Recomendado: YOLOv8n Food Detection

### Opción 1: YOLOv8n ONNX (Recomendado)

Modelo ligero optimizado para detección de alimentos en navegador.

**Descargar modelo:**

```bash
# Opción A: Modelo pre-entrenado de Ultralytics (general)
wget https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx

# Opción B: Modelo específico para alimentos (si está disponible)
# Buscar en Hugging Face: https://huggingface.co/models?other=yolo&search=food
```

**Convertir modelo PyTorch a ONNX (si tienes el modelo .pt):**

```python
from ultralytics import YOLO

# Cargar modelo
model = YOLO('yolov8n-food.pt')

# Exportar a ONNX
model.export(format='onnx', simplify=True, dynamic=False, imgsz=640)
```

### Opción 2: MobileNetV2 + TensorFlow.js

Modelo más ligero, ideal para dispositivos de baja potencia.

**Descargar:**

```bash
# Modelo pre-entrenado de TensorFlow
wget https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224/model.json
wget https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224/group1-shard1of1.bin
```

### Opción 3: CLIP + Food101 (Experimental)

Para detección más precisa usando embeddings.

```bash
# Requiere convertir modelo CLIP a ONNX
# Ver: https://github.com/openai/CLIP
```

## Estructura de Archivos

Coloca los modelos descargados en esta carpeta:

```
static/models/
├── yolov8n.onnx           # Modelo YOLO ONNX
├── labels.json            # Etiquetas de clases (ver abajo)
└── README.md             # Este archivo
```

## Labels File (labels.json)

Crea un archivo `labels.json` con las clases de alimentos:

```json
{
  "classes": [
    "apple", "banana", "orange", "strawberry",
    "chicken", "beef", "fish", "pork",
    "rice", "bread", "pasta", "potato",
    "broccoli", "carrot", "tomato", "lettuce",
    "egg", "cheese", "milk", "yogurt",
    "pizza", "burger", "sandwich", "salad"
  ]
}
```

## Modelos Alternativos

### Food-101 Dataset
- **URL:** https://www.kaggle.com/dansbecker/food-101
- **Clases:** 101 tipos de alimentos
- **Formato:** Requiere entrenamiento/fine-tuning

### Nutrition5k
- **URL:** https://github.com/google-research-datasets/Nutrition5k
- **Info:** Dataset de Google con estimaciones nutricionales

## Performance Esperado

| Modelo | Tamaño | Inferencia | Precisión |
|--------|--------|------------|-----------|
| YOLOv8n | ~6MB | ~200ms | ~85% |
| MobileNetV2 | ~14MB | ~150ms | ~80% |
| YOLOv8s | ~22MB | ~350ms | ~90% |

*Tiempos en dispositivo móvil medio (2021)*

## Cacheo del Modelo

El modelo se cachea automáticamente en el Service Worker después de la primera carga.

## Fallback

Si el modelo no se carga o falla la detección, la app permite búsqueda manual de alimentos.
