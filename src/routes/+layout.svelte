<script>
  import { onMount } from 'svelte';
  import { registerServiceWorker } from '$lib/utils/sw-register.js';
  import { initializeDatabase } from '$lib/db/dexie-db.js';
  import { initSyncManager } from '$lib/db/sync.js';
  import { initPocketBase } from '$lib/api/pocketbase.js';
  import { initMLWorker } from '$lib/ml/inference.js';
  import { loadSampleDataset, isFoodDatabasePopulated } from '$lib/db/usda-importer.js';

  let isOnline = true;
  let updateAvailable = false;
  let appReady = false;

  onMount(async () => {
    await initializeApp();
    window.addEventListener('online', () => (isOnline = true));
    window.addEventListener('offline', () => (isOnline = false));
    window.addEventListener('sw-update-available', () => {
      updateAvailable = true;
    });
  });

  async function initializeApp() {
    try {
      console.log('[App] Initializing...');
      await initializeDatabase();
      const populated = await isFoodDatabasePopulated();
      if (!populated) {
        await loadSampleDataset();
      }
      if ('serviceWorker' in navigator) {
        await registerServiceWorker();
      }
      await initPocketBase().catch(() => console.log('[App] Offline mode'));
      initSyncManager();
      await initMLWorker();
      appReady = true;
      console.log('[App] Ready!');
    } catch (error) {
      console.error('[App] Init failed:', error);
      appReady = true;
    }
  }

  function reloadApp() {
    window.location.reload();
  }
</script>

<svelte:head>
  <title>CalorieScan - Contador IA</title>
  <link rel="manifest" href="/manifest.webmanifest" />
  <meta name="theme-color" content="#4CAF50" />
</svelte:head>

<div class="app">
  {#if !isOnline}
    <div class="offline-banner">📵 Sin conexión - Trabajando offline</div>
  {/if}

  {#if updateAvailable}
    <div class="update-banner">
      <span>Nueva versión disponible</span>
      <button on:click={reloadApp}>Actualizar</button>
    </div>
  {/if}

  <header class="app-header">
    <h1>🥗 CalorieScan</h1>
    <nav>
      <a href="/">Inicio</a>
      <a href="/scan">Escanear</a>
      <a href="/history">Historial</a>
    </nav>
  </header>

  <main class="app-main">
    {#if appReady}
      <slot />
    {:else}
      <div class="loading-screen">
        <div class="spinner"></div>
        <p>Inicializando...</p>
      </div>
    {/if}
  </main>
</div>

<style>
  :global(body) {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #f5f5f5;
  }
  .app {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .offline-banner, .update-banner {
    background: #ff9800;
    color: white;
    padding: 0.75rem;
    text-align: center;
    font-weight: 600;
  }
  .update-banner {
    background: #2196F3;
    display: flex;
    justify-content: center;
    gap: 1rem;
  }
  .update-banner button {
    background: white;
    color: #2196F3;
    border: none;
    padding: 0.5rem 1rem;
    border-radius: 4px;
    cursor: pointer;
  }
  .app-header {
    background: linear-gradient(135deg, #4CAF50, #45a049);
    color: white;
    padding: 1rem 2rem;
  }
  .app-header h1 {
    margin: 0 0 1rem 0;
  }
  nav {
    display: flex;
    gap: 1.5rem;
  }
  nav a {
    color: white;
    text-decoration: none;
    font-weight: 600;
    padding: 0.5rem 1rem;
    border-radius: 8px;
    transition: background 0.2s;
  }
  nav a:hover {
    background: rgba(255,255,255,0.2);
  }
  .app-main {
    flex: 1;
    padding: 2rem;
    max-width: 1200px;
    width: 100%;
    margin: 0 auto;
  }
  .loading-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 400px;
  }
  .spinner {
    width: 60px;
    height: 60px;
    border: 6px solid #e0e0e0;
    border-top-color: #4CAF50;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
</style>
