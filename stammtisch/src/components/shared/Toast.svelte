<script lang="ts">
  import { fly } from 'svelte/transition';
  import { store } from '../../lib/store.svelte';
</script>

{#if store.toast}
  <div class="toast" role="status" transition:fly={{ y: 20, duration: 180 }}>{store.toast}</div>
{/if}

<style>
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--tabbar-height) + var(--safe-bottom) + 84px);
    transform: translateX(-50%);
    z-index: 1000;
    width: min(92vw, 420px);
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: #4a3220;
    color: #fff4e2;
    font-size: 0.92rem;
    box-shadow: var(--shadow-lg);
  }
</style>
