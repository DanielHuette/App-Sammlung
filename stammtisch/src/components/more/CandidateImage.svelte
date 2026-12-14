<script lang="ts">
  import type { LogoCandidate } from '../../lib/types';
  import { candidateImageSource } from './candidate-images';

  interface Props {
    candidate: LogoCandidate;
  }
  let { candidate }: Props = $props();
  let source = $state<string | null>(null);

  $effect(() => {
    let active = true;
    void candidateImageSource(candidate).then((value) => {
      if (active) source = value;
    });
    return () => {
      active = false;
    };
  });
</script>

<div class="frame">
  {#if source}<img src={source} alt={candidate.name} loading="lazy" />{/if}
</div>

<style>
  .frame {
    aspect-ratio: 3 / 2;
    border-radius: var(--radius-sm);
    overflow: hidden;
    background: var(--paper-deep);
  }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
