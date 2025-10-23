<script>
  import { onMount, onDestroy } from 'svelte';
  import { compressImage, capturePhotoFromStream } from '$lib/utils/image-compression.js';

  /** @type {(blob: Blob) => void} */
  export let onCapture = () => {};

  /** @type {boolean} */
  export let autoStart = false;

  let videoElement;
  let canvasElement;
  let stream = null;
  let isCameraActive = false;
  let isCapturing = false;
  let error = null;
  let facingMode = 'environment'; // 'user' para frontal, 'environment' para trasera
  let capturedImage = null;

  onMount(() => {
    if (autoStart) {
      startCamera();
    }
  });

  onDestroy(() => {
    stopCamera();
  });

  /**
   * Iniciar cámara
   */
  async function startCamera() {
    try {
      error = null;
      isCameraActive = false;

      const constraints = {
        video: {
          facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      };

      stream = await navigator.mediaDevices.getUserMedia(constraints);
      videoElement.srcObject = stream;
      videoElement.play();

      isCameraActive = true;
      capturedImage = null;
    } catch (err) {
      console.error('Error accessing camera:', err);
      error = 'No se pudo acceder a la cámara. Verifica los permisos.';
    }
  }

  /**
   * Detener cámara
   */
  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }
    isCameraActive = false;
  }

  /**
   * Cambiar entre cámara frontal y trasera
   */
  async function switchCamera() {
    facingMode = facingMode === 'user' ? 'environment' : 'user';
    stopCamera();
    await startCamera();
  }

  /**
   * Capturar foto
   */
  async function capturePhoto() {
    if (!isCameraActive || isCapturing) return;

    try {
      isCapturing = true;

      // Capturar desde video stream
      const blob = await capturePhotoFromStream(stream, videoElement);

      // Comprimir imagen
      const compressedBlob = await compressImage(blob, {
        maxSizeMB: 0.5,
        maxWidthOrHeight: 800,
        useWebWorker: true
      });

      // Crear preview
      capturedImage = URL.createObjectURL(compressedBlob);

      // Detener cámara
      stopCamera();

      // Callback con la imagen
      onCapture(compressedBlob);
    } catch (err) {
      console.error('Error capturing photo:', err);
      error = 'Error al capturar la foto';
    } finally {
      isCapturing = false;
    }
  }

  /**
   * Retomar otra foto
   */
  function retakePhoto() {
    if (capturedImage) {
      URL.revokeObjectURL(capturedImage);
      capturedImage = null;
    }
    startCamera();
  }

  /**
   * Manejar upload de archivo
   */
  async function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      isCapturing = true;
      error = null;

      // Comprimir imagen
      const compressedBlob = await compressImage(file, {
        maxSizeMB: 0.5,
        maxWidthOrHeight: 800
      });

      // Preview
      capturedImage = URL.createObjectURL(compressedBlob);

      // Callback
      onCapture(compressedBlob);
    } catch (err) {
      console.error('Error uploading file:', err);
      error = 'Error al procesar la imagen';
    } finally {
      isCapturing = false;
    }
  }
</script>

<div class="camera-capture">
  {#if error}
    <div class="error-message">
      <p>⚠️ {error}</p>
      <button on:click={() => (error = null)}>Reintentar</button>
    </div>
  {/if}

  {#if capturedImage}
    <!-- Preview de imagen capturada -->
    <div class="image-preview">
      <img src={capturedImage} alt="Captured food" />
      <div class="preview-actions">
        <button class="btn-secondary" on:click={retakePhoto}>
          📷 Tomar otra
        </button>
      </div>
    </div>
  {:else if isCameraActive}
    <!-- Vista de cámara activa -->
    <div class="camera-view">
      <video bind:this={videoElement} autoplay playsinline muted></video>

      <div class="camera-overlay">
        <div class="capture-frame"></div>
      </div>

      <div class="camera-controls">
        <button class="btn-icon" on:click={switchCamera} title="Cambiar cámara">
          🔄
        </button>

        <button
          class="btn-capture"
          on:click={capturePhoto}
          disabled={isCapturing}
        >
          {isCapturing ? '⏳' : '📸'}
        </button>

        <button class="btn-icon" on:click={stopCamera} title="Cerrar cámara">
          ❌
        </button>
      </div>
    </div>
  {:else}
    <!-- Opciones iniciales -->
    <div class="camera-options">
      <button class="btn-primary" on:click={startCamera}>
        📷 Abrir Cámara
      </button>

      <div class="or-divider">o</div>

      <label class="btn-secondary file-upload-btn">
        📁 Subir Foto
        <input
          type="file"
          accept="image/*"
          on:change={handleFileUpload}
          hidden
        />
      </label>
    </div>
  {/if}

  <canvas bind:this={canvasElement} hidden></canvas>
</div>

<style>
  .camera-capture {
    width: 100%;
    max-width: 600px;
    margin: 0 auto;
    position: relative;
  }

  .error-message {
    background: #ffebee;
    border: 2px solid #ef5350;
    border-radius: 8px;
    padding: 1rem;
    margin-bottom: 1rem;
    text-align: center;
  }

  .error-message p {
    margin: 0 0 0.5rem 0;
    color: #c62828;
  }

  .camera-view {
    position: relative;
    background: #000;
    border-radius: 12px;
    overflow: hidden;
    aspect-ratio: 4/3;
  }

  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .camera-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .capture-frame {
    width: 80%;
    height: 60%;
    border: 3px solid rgba(76, 175, 80, 0.8);
    border-radius: 12px;
    box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.3);
  }

  .camera-controls {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    display: flex;
    justify-content: space-around;
    align-items: center;
    padding: 1.5rem;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
  }

  .btn-capture {
    width: 70px;
    height: 70px;
    border-radius: 50%;
    border: 4px solid white;
    background: #4CAF50;
    font-size: 2rem;
    cursor: pointer;
    transition: transform 0.2s;
  }

  .btn-capture:hover {
    transform: scale(1.1);
  }

  .btn-capture:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .btn-icon {
    width: 50px;
    height: 50px;
    border-radius: 50%;
    border: 2px solid white;
    background: rgba(0, 0, 0, 0.5);
    font-size: 1.5rem;
    cursor: pointer;
    transition: background 0.2s;
  }

  .btn-icon:hover {
    background: rgba(0, 0, 0, 0.7);
  }

  .image-preview {
    position: relative;
    border-radius: 12px;
    overflow: hidden;
  }

  .image-preview img {
    width: 100%;
    height: auto;
    display: block;
  }

  .preview-actions {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 1rem;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
    display: flex;
    justify-content: center;
  }

  .camera-options {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 2rem;
  }

  .or-divider {
    text-align: center;
    color: #666;
    font-weight: bold;
  }

  .btn-primary, .btn-secondary {
    padding: 1rem 2rem;
    border: none;
    border-radius: 8px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
  }

  .btn-primary {
    background: #4CAF50;
    color: white;
  }

  .btn-primary:hover {
    background: #45a049;
    transform: translateY(-2px);
  }

  .btn-secondary {
    background: white;
    color: #333;
    border: 2px solid #ddd;
  }

  .btn-secondary:hover {
    background: #f5f5f5;
    border-color: #bbb;
  }

  .file-upload-btn {
    display: inline-block;
    text-align: center;
  }

  @media (max-width: 600px) {
    .camera-capture {
      max-width: 100%;
    }

    .camera-view {
      border-radius: 0;
    }
  }
</style>
