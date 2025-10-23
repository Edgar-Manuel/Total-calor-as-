<script>
  import { onMount } from 'svelte';
  import { getMealsByDateRange, deleteMeal, getDailySummary } from '$lib/db/dexie-db.js';

  export let date = new Date();
  export let onMealClick = null;

  let meals = [];
  let dailySummary = {};
  let loading = true;

  $: loadMeals(date);

  async function loadMeals(selectedDate) {
    loading = true;
    try {
      const start = new Date(selectedDate);
      start.setHours(0, 0, 0, 0);

      const end = new Date(selectedDate);
      end.setHours(23, 59, 59, 999);

      meals = await getMealsByDateRange(start, end);
      dailySummary = await getDailySummary(selectedDate);
    } catch (error) {
      console.error('Error loading meals:', error);
    } finally {
      loading = false;
    }
  }

  async function handleDelete(mealId) {
    if (confirm('¿Eliminar esta comida?')) {
      await deleteMeal(mealId);
      loadMeals(date);
    }
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString('es', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }
</script>

<div class="meal-log">
  <div class="summary-card">
    <div class="summary-header">
      <h3>Resumen del Día</h3>
      <div class="date">{date.toLocaleDateString('es')}</div>
    </div>

    <div class="progress-bar">
      <div
        class="progress-fill"
        style="width: {Math.min(dailySummary.progress || 0, 100)}%"
      ></div>
    </div>

    <div class="summary-stats">
      <div class="stat">
        <span class="stat-value">{dailySummary.totalCalories || 0}</span>
        <span class="stat-label">de {dailySummary.calorieGoal || 2000} kcal</span>
      </div>
      <div class="stat">
        <span class="stat-value">{dailySummary.totalProtein || 0}g</span>
        <span class="stat-label">Proteína</span>
      </div>
      <div class="stat">
        <span class="stat-value">{dailySummary.totalCarbs || 0}g</span>
        <span class="stat-label">Carbohidratos</span>
      </div>
      <div class="stat">
        <span class="stat-value">{dailySummary.totalFat || 0}g</span>
        <span class="stat-label">Grasas</span>
      </div>
    </div>
  </div>

  {#if loading}
    <p class="loading">Cargando...</p>
  {:else if meals.length === 0}
    <p class="no-meals">No hay comidas registradas hoy</p>
  {:else}
    <div class="meals-list">
      {#each meals as meal (meal.id)}
        <div class="meal-item" on:click={() => onMealClick?.(meal)}>
          <div class="meal-time">{formatTime(meal.timestamp)}</div>
          <div class="meal-info">
            <div class="meal-name">{meal.foodName}</div>
            <div class="meal-details">
              {meal.quantity}g • {meal.calories} kcal
            </div>
          </div>
          <button
            class="btn-delete"
            on:click|stopPropagation={() => handleDelete(meal.id)}
          >
            🗑️
          </button>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .meal-log {
    max-width: 800px;
    margin: 0 auto;
  }

  .summary-card {
    background: white;
    border-radius: 12px;
    padding: 1.5rem;
    margin-bottom: 1.5rem;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  }

  .summary-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;
  }

  .summary-header h3 {
    margin: 0;
  }

  .date {
    color: #666;
    font-size: 0.9rem;
  }

  .progress-bar {
    height: 8px;
    background: #e0e0e0;
    border-radius: 4px;
    overflow: hidden;
    margin-bottom: 1rem;
  }

  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #4CAF50, #66BB6A);
    transition: width 0.3s;
  }

  .summary-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
    gap: 1rem;
  }

  .stat {
    text-align: center;
  }

  .stat-value {
    display: block;
    font-size: 1.5rem;
    font-weight: 700;
    color: #333;
  }

  .stat-label {
    display: block;
    font-size: 0.8rem;
    color: #666;
  }

  .meals-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .meal-item {
    background: white;
    border-radius: 8px;
    padding: 1rem;
    display: flex;
    align-items: center;
    gap: 1rem;
    box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    cursor: pointer;
    transition: all 0.2s;
  }

  .meal-item:hover {
    box-shadow: 0 4px 8px rgba(0,0,0,0.15);
    transform: translateY(-2px);
  }

  .meal-time {
    font-weight: 600;
    color: #4CAF50;
    min-width: 60px;
  }

  .meal-info {
    flex: 1;
  }

  .meal-name {
    font-weight: 600;
    margin-bottom: 0.25rem;
  }

  .meal-details {
    font-size: 0.9rem;
    color: #666;
  }

  .btn-delete {
    background: none;
    border: none;
    font-size: 1.5rem;
    cursor: pointer;
    opacity: 0.6;
    transition: opacity 0.2s;
  }

  .btn-delete:hover {
    opacity: 1;
  }

  .loading, .no-meals {
    text-align: center;
    padding: 2rem;
    color: #999;
  }
</style>
