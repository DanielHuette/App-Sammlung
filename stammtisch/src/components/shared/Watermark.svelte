<script lang="ts">
  import { store } from '../../lib/store.svelte';
  import { candidateImageSource } from '../more/candidate-images';

  let source = $state<string | null>(null);
  $effect(() => {
    const winner = store.winningLogo;
    let active = true;
    source = null;
    if (winner) void candidateImageSource(winner).then((value) => active && (source = value));
    return () => {
      active = false;
    };
  });
</script>

{#if source}
  <div class="watermark" style="background-image:url('{source}')" aria-hidden="true"></div>
{/if}

<style>
  .watermark {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background-size: cover;
    background-position: center 30%;
    opacity: 0.075;
    filter: sepia(0.55) saturate(0.9) brightness(1.15);
    mask-image: radial-gradient(120% 80% at 50% 35%, #000 30%, transparent 85%);
    -webkit-mask-image: radial-gradient(120% 80% at 50% 35%, #000 30%, transparent 85%);
  }
</style>
