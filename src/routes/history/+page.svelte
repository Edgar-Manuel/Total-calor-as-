<script>
  import MealLog from '$lib/components/MealLog.svelte';

  let selectedDate = new Date();

  function changeDate(days) {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + days);
    selectedDate = newDate;
  }
</script>

<div class="history-page">
  <h1>Historial de Comidas</h1>

  <div class="date-selector">
    <button on:click={() => changeDate(-1)}>← Día Anterior</button>

    <input
      type="date"
      bind:value={selectedDate}
      on:change={() => selectedDate = new Date(selectedDate)}
    />

    <button on:click={() => changeDate(1)}>Día Siguiente →</button>
  </div>

  <MealLog date={selectedDate} />
</div>

<style>
  .history-page {
    max-width: 900px;
    margin: 0 auto;
  }

  h1 {
    margin-bottom: 1.5rem;
  }

  .date-selector {
    display: flex;
    gap: 1rem;
    margin-bottom: 2rem;
    align-items: center;
    justify-content: center;
  }

  .date-selector button {
    padding: 0.75rem 1.5rem;
    background: white;
    border: 2px solid #ddd;
    border-radius: 8px;
    cursor: pointer;
    font-weight: 600;
  }

  .date-selector button:hover {
    background: #f5f5f5;
    border-color: #4CAF50;
  }

  .date-selector input {
    padding: 0.75rem;
    border: 2px solid #ddd;
    border-radius: 8px;
    font-size: 1rem;
  }
</style>
