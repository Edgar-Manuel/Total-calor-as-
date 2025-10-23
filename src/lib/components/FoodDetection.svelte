<script>
  import { onMount } from 'svelte';
  import { detectFoodWithNutrition, drawDetections, getStatus } from '$lib/ml/inference.js';

  /** @type {Blob} */
  export let imageBlob;

  /** @type {(detections: Array) => void} */
  export let onDetectionsComplete = () => {};

  /** @type {boolean} */
  export let autoDetect = true;

  let imageUrl = null;
  let imageElement;
  let canvasElement;
  let isDetecting = false;
  let detections = [];
  let selectedDetections = [];
  let error = null;
  let inferenceTime = 0;

  $: if (imageBlob) {
    loadImage();
  }

  onMount(() => {
    if (autoDetect && imageBlob) {
      detectFoods();
    }
  });

  /**
   * Cargar imagen desde blob
   */
  function loadImage() {
    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
    }
    imageUrl = URL.createObjectURL(imageBlob);
  }

  /**
   * Ejecutar detección de alimentos
   */
  async function detectFoods() {
    if (!imageElement || isDetecting) return;

    try {
      isDetecting = true;
      error = null;
      detections = [];

      const startTime = performance.now();

      // Ejecutar detección con ML
      detections = await detectFoodWithNutrition(imageElement);

      inferenceTime = Math.round(performance.now() - startTime);

      // Seleccionar todas las detecciones por defecto
      selectedDetections = detections.map((_, idx) => idx);

      // Dibujar bounding boxes
      drawDetectionsOnCanvas();

      console.log(`Detected ${detections.length} foods in ${inferenceTime}ms`);
    } catch (err) {
      console.error('Detection failed:', err);
      error = 'Error al detectar alimentos. Puedes buscar manualmente.';
    } finally {
      isDetecting = false;
    }
  }

  /**
   * Dibujar detecciones en canvas
   */
  function drawDetectionsOnCanvas() {
    if (!canvasElement || !imageElement) return;

    // Configurar canvas con el tamaño de la imagen
    canvasElement.width = imageElement.naturalWidth;
    canvasElement.height = imageElement.naturalHeight;

    const ctx = canvasElement.getContext('2d');

    // Dibujar imagen original
    ctx.drawImage(imageElement, 0, 0);

    // Dibujar solo las detecciones seleccionadas
    const selectedDets = detections.filter((_, idx) =>
      selectedDetections.includes(idx)
    );

    drawDetections(canvasElement, selectedDets, {
      boxColor: '#4CAF50',
      textColor: '#FFFFFF',
      textBackground: '#4CAF50',
      lineWidth: 3,
      fontSize: 16,
      showConfidence: true
    });
  }

  /**
   * Toggle selección de detección
   */
  function toggleDetection(index) {
    if (selectedDetections.includes(index)) {
      selectedDetections = selectedDetections.filter(i => i !== index);
    } else {
      selectedDetections = [...selectedDetections, index];
    }

    drawDetectionsOnCanvas();
  }

  /**
   * Confirmar detecciones seleccionadas
   */
  function confirmDetections() {
    const confirmed = detections.filter((_, idx) =>
      selectedDetections.includes(idx)
    );

    onDetectionsComplete(confirmed);
  }

  /**
   * Búsqueda manual (sin ML)
   */
  function skipDetection() {
    onDetectionsComplete([]);
  }
</script>

<div class="food-detection">
  {#if error}
    <div class="error-message">
      <p>⚠️ {error}</p>
      <button on:click={skipDetection} class="btn-secondary">
        Buscar Manualmente
      </button>
    </div>
  {/if}

  <div class="detection-container">
    <!-- Imagen original (oculta) -->
    <img
      bind:this={imageElement}
      src={imageUrl}
      alt="Food to analyze"
      on:load={() => autoDetect && detectFoods()}
      style="display: none;"
    />

    <!-- Canvas con detecciones -->
    <div class="canvas-wrapper">
      <canvas bind:this={canvasElement}></canvas>

      {#if isDetecting}
        <div class="loading-overlay">
          <div class="spinner"></div>
          <p>Analizando alimentos...</p>
        </div>
      {/if}
    </div>

    {#if !isDetecting && detections.length > 0}
      <div class="detection-info">
        <p class="inference-time">
          ⚡ Detección completada en {inferenceTime}ms
        </p>
        <p class="detection-count">
          Se encontraron {detections.length} alimento(s)
        </p>
      </div>
    {/if}
  </div>

  {#if !isDetecting}
    {#if detections.length > 0}
      <!-- Lista de detecciones -->
      <div class="detections-list">
        <h3>Alimentos Detectados</h3>

        {#each detections as detection, index}
          <div
            class="detection-item"
            class:selected={selectedDetections.includes(index)}
            on:click={() => toggleDetection(index)}
            on:keypress={(e) => e.key === 'Enter' && toggleDetection(index)}
            role="button"
            tabindex="0"
          >
            <div class="detection-header">
              <input
                type="checkbox"
                checked={selectedDetections.includes(index)}
                on:change={() => toggleDetection(index)}
              />
              <span class="food-name">{detection.className}</span>
              <span class="confidence">
                {(detection.confidence * 100).toFixed(0)}%
              </span>
            </div>

            {#if detection.hasNutritionInfo && detection.foodData}
              <div class="nutrition-preview">
                <span>
                  {detection.foodData.nutrients.calories} kcal
                </span>
                <span>
                  P: {detection.foodData.nutrients.protein}g
                </span>
                <span>
                  C: {detection.foodData.nutrients.carbs}g
                </span>
                <span>
                  G: {detection.foodData.nutrients.fat}g
                </span>
              </div>
            {:else}
              <div class="nutrition-preview missing">
                <span>ℹ️ Info nutricional no disponible</span>
              </div>
            {/if}
          </div>
        {/each}
      </div>

      <!-- Acciones -->
      <div class="actions">
        <button
          class="btn-primary"
          on:click={confirmDetections}
          disabled={selectedDetections.length === 0}
        >
          ✓ Confirmar ({selectedDetections.length})
        </button>

        <button class="btn-secondary" on:click={detectFoods}>
          🔄 Redetectar
        </button>

        <button class="btn-text" on:click={skipDetection}>
          Buscar Manualmente
        </button>
      </div>
    {:else if !error}
      <!-- No se detectó nada -->
      <div class="no-detections">
        <p>😕 No se detectaron alimentos en la imagen</p>
        <div class="actions">
          <button class="btn-primary" on:click={detectFoods}>
            🔄 Reintentar
          </button>
          <button class="btn-secondary" on:click={skipDetection}>
            Buscar Manualmente
          </button>
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .food-detection {
    width: 100%;
    max-width: 800px;
    margin: 0 auto;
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

  .detection-container {
    position: relative;
    margin-bottom: 1.5rem;
  }

  .canvas-wrapper {
    position: relative;
    background: #000;
    border-radius: 12px;
    overflow: hidden;
  }

  canvas {
    width: 100%;
    height: auto;
    display: block;
  }

  .loading-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.7);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: white;
  }

  .spinner {
    width: 50px;
    height: 50px;
    border: 4px solid rgba(255, 255, 255, 0.3);
    border-top-color: #4CAF50;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .loading-overlay p {
    margin-top: 1rem;
    font-size: 1.1rem;
  }

  .detection-info {
    padding: 0.5rem;
    background: #f5f5f5;
    border-radius: 8px;
    margin-top: 0.5rem;
    text-align: center;
  }

  .detection-info p {
    margin: 0.25rem 0;
    font-size: 0.9rem;
    color: #666;
  }

  .inference-time {
    font-weight: 600;
    color: #4CAF50;
  }

  .detections-list {
    margin-bottom: 1.5rem;
  }

  .detections-list h3 {
    margin-bottom: 1rem;
    color: #333;
  }

  .detection-item {
    background: white;
    border: 2px solid #e0e0e0;
    border-radius: 8px;
    padding: 1rem;
    margin-bottom: 0.75rem;
    cursor: pointer;
    transition: all 0.2s;
  }

  .detection-item:hover {
    border-color: #4CAF50;
    box-shadow: 0 2px 8px rgba(76, 175, 80, 0.2);
  }

  .detection-item.selected {
    border-color: #4CAF50;
    background: #f1f8f4;
  }

  .detection-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.5rem;
  }

  .food-name {
    flex: 1;
    font-weight: 600;
    font-size: 1.1rem;
    text-transform: capitalize;
  }

  .confidence {
    background: #4CAF50;
    color: white;
    padding: 0.25rem 0.5rem;
    border-radius: 4px;
    font-size: 0.9rem;
    font-weight: 600;
  }

  .nutrition-preview {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    font-size: 0.9rem;
    color: #666;
  }

  .nutrition-preview.missing {
    color: #999;
    font-style: italic;
  }

  .no-detections {
    text-align: center;
    padding: 2rem;
    background: #f5f5f5;
    border-radius: 8px;
  }

  .no-detections p {
    font-size: 1.2rem;
    margin-bottom: 1.5rem;
  }

  .actions {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  .btn-primary, .btn-secondary, .btn-text {
    padding: 0.75rem 1.5rem;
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

  .btn-primary:hover:not(:disabled) {
    background: #45a049;
    transform: translateY(-2px);
  }

  .btn-primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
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

  .btn-text {
    background: transparent;
    color: #666;
    text-decoration: underline;
  }

  .btn-text:hover {
    color: #333;
  }

  @media (max-width: 600px) {
    .actions {
      flex-direction: column;
    }

    .btn-primary, .btn-secondary {
      width: 100%;
    }
  }
</style>
