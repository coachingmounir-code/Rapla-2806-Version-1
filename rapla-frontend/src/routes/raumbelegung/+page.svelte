<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { appPath } from '$lib/paths';
  import { getStoredUserRole } from '$lib/authRole';

  let destination = $state(appPath('/schedule?tab=occupancy'));

  onMount(() => {
    const role = getStoredUserRole();
    if (role === 'team') {
      destination = appPath('/wochenplan?tab=raumbelegung');
    } else {
      destination = appPath('/schedule?tab=occupancy');
    }
    goto(destination, { replaceState: true });
  });
</script>

<svelte:head>
  <title>Raum-Orga & Raumbelegung | Yoga Vidya Nordsee</title>
</svelte:head>

<div class="redirect-container">
  <div class="redirect-card animate-fade-in">
    <div class="redirect-icon">🏛️</div>
    <h2>Raum-Orga & Raumbelegung (8-Tage-Zyklus)</h2>
    <p>Die Raumbelegungsübersicht wird geladen und geöffnet...</p>
    <div class="redirect-actions">
      <a href={destination} class="btn-redirect">
        Hier klicken, falls keine automatische Weiterleitung erfolgt &rarr;
      </a>
    </div>
  </div>
</div>

<style>
  .redirect-container {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
    padding: 2rem;
  }

  .redirect-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 2.5rem 2rem;
    text-align: center;
    max-width: 520px;
    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.02);
  }

  .redirect-icon {
    font-size: 3rem;
    margin-bottom: 1rem;
    display: inline-block;
    animation: bounce 2s infinite;
  }

  @keyframes bounce {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }

  h2 {
    font-size: 1.3rem;
    font-weight: 800;
    color: #0f172a;
    margin-bottom: 0.5rem;
  }

  p {
    color: #64748b;
    font-size: 0.95rem;
    margin-bottom: 1.5rem;
  }

  .btn-redirect {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    background: #0284c7;
    color: white;
    padding: 0.75rem 1.4rem;
    border-radius: 9999px;
    text-decoration: none;
    font-weight: 700;
    font-size: 0.92rem;
    box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
    transition: all 0.2s ease;
  }

  .btn-redirect:hover {
    background: #0369a1;
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(2, 132, 199, 0.35);
  }
</style>
