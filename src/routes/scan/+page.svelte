<script>
  import CameraCapture from '$lib/components/CameraCapture.svelte';
  import FoodDetection from '$lib/components/FoodDetection.svelte';
  import NutritionDisplay from '$lib/components/NutritionDisplay.svelte';
  import FoodSearch from '$lib/components/FoodSearch.svelte';
  import { addMeal } from '$lib/db/dexie-db.js';
  import { goto } from '$app/navigation';

  let step = 'capture'; // 'capture' | 'detect' | 'nutrition' | 'search'
  let imageBlob = null;
  let selectedFood = null;

  function handleImageCapture(blob) {
    imageBlob = blob;
    step = 'detect';
  }

  function handleDetections(detections) {
    if (detections.length > 0 && detections[0].hasNutritionInfo) {
      selectedFood = detections[0].foodData;
      step = 'nutrition';
    } else {
      step = 'search';
    }
  }

  function handleFoodSelect(food) {
    selectedFood = food;
    step = 'nutrition';
  }

  async function handleSave(mealData) {
    await addMeal({
      ...mealData,
      foodName: selectedFood.description || selectedFood.foodName,
      imageBlob: imageBlob
    });

    alert('Comida guardada!');
    goto('/');
  }

  function reset() {
    step = 'capture';
    imageBlob = null;
    selectedFood = null;
  }
</script>

<div class="scan-page">
  <div class="header">
    <h1>Escanear Comida</h1>
    {#if step !== 'capture'}
      <button class="btn-reset" on:click={reset}>← Volver</button>
    {/if}
  </div>

  {#if step === 'capture'}
    <CameraCapture onCapture={handleImageCapture} />
  {:else if step === 'detect'}
    <FoodDetection
      {imageBlob}
      onDetectionsComplete={handleDetections}
    />
  {:else if step === 'search'}
    <div>
      <p class="info">Busca manualmente el alimento:</p>
      <FoodSearch onSelect={handleFoodSelect} />
    </div>
  {:else if step === 'nutrition'}
    <NutritionDisplay
      foodData={selectedFood}
      onSave={handleSave}
    />
  {/if}
</div>

<style>
  .scan-page {
    max-width: 800px;
    margin: 0 auto;
  }

  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.5rem;
  }

  .header h1 {
    margin: 0;
  }

  .btn-reset {
    background: #f5f5f5;
    border: none;
    padding: 0.75rem 1.5rem;
    border-radius: 8px;
    cursor: pointer;
    font-weight: 600;
  }

  .info {
    text-align: center;
    color: #666;
    margin-bottom: 1rem;
  }
</style>
