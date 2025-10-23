<script>
  import { calculateNutrients, calculateMacroDistribution } from '$lib/utils/nutrition-calc.js';

  export let foodData = null;
  export let quantity = 100; // gramos
  export let cookingMethod = 'raw';
  export let onSave = null;

  let adjustedNutrients = {};
  let macroDistribution = {};

  $: if (foodData) {
    updateNutrients();
  }

  function updateNutrients() {
    const baseNutrients = foodData.nutrients || foodData;
    adjustedNutrients = calculateNutrients(baseNutrients, quantity, cookingMethod);
    macroDistribution = calculateMacroDistribution(
      adjustedNutrients.protein,
      adjustedNutrients.carbs,
      adjustedNutrients.fat
    );
  }

  function handleSave() {
    if (onSave) {
      onSave({
        ...foodData,
        quantity,
        cookingMethod,
        nutrients: adjustedNutrients
      });
    }
  }
</script>

<div class="nutrition-display">
  {#if foodData}
    <div class="food-header">
      <h2>{foodData.description || foodData.foodName}</h2>
      <p class="food-category">{foodData.category || ''}</p>
    </div>

    <div class="controls">
      <div class="control-group">
        <label for="quantity">Cantidad (gramos)</label>
        <input
          id="quantity"
          type="number"
          bind:value={quantity}
          min="1"
          max="2000"
          step="10"
        />
      </div>

      <div class="control-group">
        <label for="cooking">Método de cocción</label>
        <select id="cooking" bind:value={cookingMethod}>
          <option value="raw">Crudo</option>
          <option value="boiled">Hervido</option>
          <option value="steamed">Al vapor</option>
          <option value="fried">Frito</option>
          <option value="baked">Horneado</option>
          <option value="grilled">A la parrilla</option>
        </select>
      </div>
    </div>

    <div class="macro-cards">
      <div class="macro-card calories">
        <div class="macro-value">{adjustedNutrients.calories}</div>
        <div class="macro-label">Calorías</div>
      </div>

      <div class="macro-card protein">
        <div class="macro-value">{adjustedNutrients.protein}g</div>
        <div class="macro-label">Proteína</div>
        <div class="macro-percent">{macroDistribution.protein}%</div>
      </div>

      <div class="macro-card carbs">
        <div class="macro-value">{adjustedNutrients.carbs}g</div>
        <div class="macro-label">Carbohidratos</div>
        <div class="macro-percent">{macroDistribution.carbs}%</div>
      </div>

      <div class="macro-card fat">
        <div class="macro-value">{adjustedNutrients.fat}g</div>
        <div class="macro-label">Grasas</div>
        <div class="macro-percent">{macroDistribution.fat}%</div>
      </div>
    </div>

    {#if onSave}
      <button class="btn-save" on:click={handleSave}>
        ✓ Guardar Comida
      </button>
    {/if}
  {:else}
    <p class="no-data">No hay información nutricional disponible</p>
  {/if}
</div>

<style>
  .nutrition-display {
    background: white;
    border-radius: 12px;
    padding: 1.5rem;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  }

  .food-header h2 {
    margin: 0 0 0.5rem 0;
    color: #333;
  }

  .food-category {
    color: #666;
    margin: 0;
  }

  .controls {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
    margin: 1.5rem 0;
  }

  .control-group label {
    display: block;
    margin-bottom: 0.5rem;
    font-weight: 600;
    color: #555;
  }

  .control-group input,
  .control-group select {
    width: 100%;
    padding: 0.75rem;
    border: 2px solid #e0e0e0;
    border-radius: 8px;
    font-size: 1rem;
  }

  .macro-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 1rem;
    margin: 1.5rem 0;
  }

  .macro-card {
    background: #f5f5f5;
    border-radius: 8px;
    padding: 1rem;
    text-align: center;
  }

  .macro-card.calories {
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: white;
  }

  .macro-card.protein {
    background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
    color: white;
  }

  .macro-card.carbs {
    background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);
    color: white;
  }

  .macro-card.fat {
    background: linear-gradient(135deg, #fa709a 0%, #fee140 100%);
    color: white;
  }

  .macro-value {
    font-size: 1.8rem;
    font-weight: 700;
    margin-bottom: 0.25rem;
  }

  .macro-label {
    font-size: 0.9rem;
    opacity: 0.9;
  }

  .macro-percent {
    font-size: 0.8rem;
    opacity: 0.8;
    margin-top: 0.25rem;
  }

  .btn-save {
    width: 100%;
    padding: 1rem;
    background: #4CAF50;
    color: white;
    border: none;
    border-radius: 8px;
    font-size: 1.1rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
  }

  .btn-save:hover {
    background: #45a049;
    transform: translateY(-2px);
  }

  .no-data {
    text-align: center;
    color: #999;
    padding: 2rem;
  }
</style>
