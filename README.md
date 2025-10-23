# 🥗 CalorieScan - PWA de Conteo de Calorías con IA

Aplicación web progresiva (PWA) offline-first para conteo de calorías con detección de alimentos mediante inteligencia artificial.

## ✨ Características

- 📸 **Detección de Alimentos con IA**: Detecta automáticamente alimentos usando YOLOv8/MobileNet
- 📴 **100% Offline**: Funciona completamente sin conexión después de la primera carga
- 🔄 **Sincronización Automática**: Background Sync cuando hay conexión
- 📊 **Base de Datos Nutricional**: USDA FoodData Central con >10,000 alimentos
- 📱 **PWA Instalable**: Instala como app nativa en móviles
- ⚡ **Inferencia Rápida**: <300ms en dispositivos medios
- 💾 **IndexedDB**: Almacenamiento local persistente

## 🏗️ Stack Tecnológico

- **Frontend**: SvelteKit + TypeScript
- **Backend**: PocketBase (opcional, para sincronización cloud)
- **Base de Datos**: IndexedDB (Dexie.js) + SQLite (PocketBase)
- **ML**: ONNX Runtime Web + YOLOv8
- **PWA**: Workbox + Service Workers
- **Datos Nutricionales**: USDA FoodData Central

## 🚀 Instalación Rápida

### Requisitos Previos

- Node.js 18+ y npm
- Git

### 1. Clonar e Instalar Dependencias

```bash
git clone <repository-url>
cd Total-calor-as-
npm install
```

### 2. Configurar Variables de Entorno

```bash
cp .env.example .env
# Editar .env según tus necesidades
```

### 3. Ejecutar en Modo Desarrollo

```bash
npm run dev
```

La app estará disponible en `http://localhost:5173`

### 4. Build para Producción

```bash
npm run build
npm run preview
```

## 📦 Estructura del Proyecto

```
calorie-app/
├── src/
│   ├── lib/
│   │   ├── ml/                      # Modelo ML e inferencia
│   │   ├── db/                      # Base de datos
│   │   ├── api/                     # Cliente PocketBase
│   │   ├── utils/                   # Utilidades
│   │   └── components/              # Componentes Svelte
│   ├── routes/                      # Rutas SvelteKit
│   └── service-worker.js            # Service Worker
├── static/
│   ├── models/                      # Modelos ML
│   ├── data/                        # Dataset USDA
│   ├── icons/                       # Iconos PWA
│   └── manifest.webmanifest
└── pocketbase/                      # Backend (opcional)
```

## 🤖 Configurar Modelo ML

### Opción 1: Modelo de Muestra

La app incluye detección con datos de muestra para desarrollo.

### Opción 2: YOLOv8 ONNX

```bash
cd static/models
wget https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx
```

Ver `static/models/README.md` para más opciones.

## 🗄️ Backend con PocketBase (Opcional)

```bash
cd pocketbase
wget https://github.com/pocketbase/pocketbase/releases/latest/download/pocketbase_linux_amd64.zip
unzip pocketbase_linux_amd64.zip
./pocketbase serve
```

Accede al Admin UI en: `http://localhost:8090/_/`

Configurar colecciones según `src/lib/api/pocketbase.js`

## 📱 Instalar como PWA

1. Abre la app en Chrome/Safari
2. Menú → "Agregar a pantalla de inicio"
3. ¡Funciona offline!

## 🧪 Testing

```bash
# Build
npm run build

# Lighthouse PWA Score (target >90)
npx lighthouse http://localhost:4173 --view
```

## 🚢 Deploy

### Vercel

```bash
npm install -g vercel
vercel
```

### Netlify

```bash
npm run build
netlify deploy --prod --dir=build
```

## 🐛 Troubleshooting

- **Cámara no funciona**: Requiere HTTPS en producción (localhost OK)
- **Modelo ML no carga**: Verifica archivo en `static/models/`
- **Service Worker**: Requiere HTTPS, limpia cache si hay problemas
- **IndexedDB**: No funciona en modo privado de algunos navegadores

## 📚 Documentación

- [SvelteKit](https://kit.svelte.dev/docs)
- [Dexie.js](https://dexie.org/docs/)
- [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/)
- [PocketBase](https://pocketbase.io/docs/)
- [Workbox](https://developer.chrome.com/docs/workbox/)

## 🤝 Contribuir

1. Fork el proyecto
2. Crea una rama: `git checkout -b feature/nueva-funcionalidad`
3. Commit: `git commit -m 'Agregar nueva funcionalidad'`
4. Push y abre un Pull Request

## 📄 Licencia

MIT License

---

**Desarrollado con ❤️ usando SvelteKit y IA**
