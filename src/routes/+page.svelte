<script>
  import { onMount } from 'svelte';
  import { getDailySummary } from '$lib/db/dexie-db.js';
  import MealLog from '$lib/components/MealLog.svelte';

  let summary = {};
  let today = new Date();

  onMount(async () => {
    summary = await getDailySummary(today);
  });
</script>

<div class="home">
  <h1>Dashboard</h1>

  <div class="hero-card">
    <h2>Resumen de Hoy</h2>
    <div class="hero-stats">
      <div class="stat-large">
        <div class="value">{summary.totalCalories || 0}</div>
        <div class="label">Calorías</div>
        <div class="goal">Meta: {summary.calorieGoal || 2000}</div>
      </div>

      <div class="progress-ring">
        <svg width="150" height="150">
          <circle
            cx="75"
            cy="75"
            r="65"
            fill="none"
            stroke="#e0e0e0"
            stroke-width="10"
          />
          <circle
            cx="75"
            cy="75"
            r="65"
            fill="none"
            stroke="#4CAF50"
            stroke-width="10"
            stroke-dasharray="{(summary.progress || 0) * 4.08} 408"
            transform="rotate(-90 75 75)"
          />
        </svg>
        <div class="progress-text">{summary.progress || 0}%</div>
      </div>
    </div>
  </div>

  <div class="quick-actions">
    <a href="/scan" class="action-card primary">
      <span class="icon">📸</span>
      <span class="text">Escanear Comida</span>
    </a>

    <a href="/history" class="action-card">
      <span class="icon">📊</span>
      <span class="text">Ver Historial</span>
    </a>
  </div>

  <MealLog {today} />
</div>

<style>
  .home {
    max-width: 900px;
    margin: 0 auto;
  }

  h1 {
    margin-bottom: 1.5rem;
    color: #333;
  }

  .hero-card {
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: white;
    padding: 2rem;
    border-radius: 16px;
    margin-bottom: 2rem;
    box-shadow: 0 8px 24px rgba(0,0,0,0.15);
  }

  .hero-card h2 {
    margin: 0 0 1.5rem 0;
  }

  .hero-stats {
    display: flex;
    justify-content: space-around;
    align-items: center;
    flex-wrap: wrap;
    gap: 2rem;
  }

  .stat-large .value {
    font-size: 3.5rem;
    font-weight: 700;
    line-height: 1;
  }

  .stat-large .label {
    font-size: 1.2rem;
    opacity: 0.9;
    margin-top: 0.5rem;
  }

  .stat-large .goal {
    font-size: 0.9rem;
    opacity: 0.8;
    margin-top: 0.5rem;
  }

  .progress-ring {
    position: relative;
  }

  .progress-text {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    font-size: 1.8rem;
    font-weight: 700;
  }

  .quick-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
    margin-bottom: 2rem;
  }

  .action-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    background: white;
    border-radius: 12px;
    text-decoration: none;
    color: #333;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    transition: all 0.2s;
  }

  .action-card:hover {
    transform: translateY(-4px);
    box-shadow: 0 4px 16px rgba(0,0,0,0.15);
  }

  .action-card.primary {
    background: linear-gradient(135deg, #4CAF50, #45a049);
    color: white;
  }

  .action-card .icon {
    font-size: 3rem;
    margin-bottom: 0.5rem;
  }

  .action-card .text {
    font-weight: 600;
    font-size: 1.1rem;
  }
</style>
