<script>
  import { searchFoods } from '$lib/db/dexie-db.js';

  export let onSelect = null;

  let query = '';
  let results = [];
  let isSearching = false;
  let debounceTimer;

  $: if (query.length >= 2) {
    debounceSearch();
  } else {
    results = [];
  }

  function debounceSearch() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(performSearch, 300);
  }

  async function performSearch() {
    isSearching = true;
    try {
      results = await searchFoods(query, 20);
    } catch (error) {
      console.error('Search failed:', error);
    } finally {
      isSearching = false;
    }
  }

  function handleSelect(food) {
    if (onSelect) {
      onSelect(food);
    }
    query = '';
    results = [];
  }
</script>

<div class="food-search">
  <div class="search-box">
    <input
      type="text"
      placeholder="Buscar alimento..."
      bind:value={query}
      class="search-input"
    />
    {#if isSearching}
      <span class="search-icon">⏳</span>
    {:else}
      <span class="search-icon">🔍</span>
    {/if}
  </div>

  {#if results.length > 0}
    <div class="search-results">
      {#each results as food (food.id)}
        <div
          class="result-item"
          on:click={() => handleSelect(food)}
          on:keypress={(e) => e.key === 'Enter' && handleSelect(food)}
          role="button"
          tabindex="0"
        >
          <div class="result-name">{food.description}</div>
          <div class="result-info">
            {food.nutrients.calories} kcal •
            P: {food.nutrients.protein}g •
            C: {food.nutrients.carbs}g •
            G: {food.nutrients.fat}g
          </div>
          <div class="result-category">{food.category}</div>
        </div>
      {/each}
    </div>
  {:else if query.length >= 2 && !isSearching}
    <div class="no-results">
      <p>No se encontraron alimentos</p>
    </div>
  {/if}
</div>

<style>
  .food-search {
    position: relative;
    width: 100%;
    max-width: 600px;
    margin: 0 auto;
  }

  .search-box {
    position: relative;
    margin-bottom: 1rem;
  }

  .search-input {
    width: 100%;
    padding: 1rem 3rem 1rem 1rem;
    font-size: 1rem;
    border: 2px solid #e0e0e0;
    border-radius: 12px;
    transition: border-color 0.2s;
  }

  .search-input:focus {
    outline: none;
    border-color: #4CAF50;
  }

  .search-icon {
    position: absolute;
    right: 1rem;
    top: 50%;
    transform: translateY(-50%);
    font-size: 1.2rem;
  }

  .search-results {
    background: white;
    border-radius: 12px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    max-height: 400px;
    overflow-y: auto;
  }

  .result-item {
    padding: 1rem;
    border-bottom: 1px solid #f0f0f0;
    cursor: pointer;
    transition: background 0.2s;
  }

  .result-item:hover {
    background: #f5f5f5;
  }

  .result-item:last-child {
    border-bottom: none;
  }

  .result-name {
    font-weight: 600;
    margin-bottom: 0.25rem;
  }

  .result-info {
    font-size: 0.9rem;
    color: #666;
    margin-bottom: 0.25rem;
  }

  .result-category {
    font-size: 0.8rem;
    color: #999;
  }

  .no-results {
    text-align: center;
    padding: 2rem;
    color: #999;
  }
</style>
