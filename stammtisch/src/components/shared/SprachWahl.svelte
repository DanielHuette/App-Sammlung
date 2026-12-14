<script lang="ts">
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { SPRACHEN, sprache, t, type Sprache } from '../../lib/i18n.svelte';

  let { kompakt = false }: { kompakt?: boolean } = $props();

  const KURZ: Record<Sprache, string> = { de: 'DE', en: 'EN' };
</script>

<div class="segmented sprachwahl" class:kompakt role="group" aria-label={t('sprache.titel')}>
  {#each SPRACHEN as s (s)}
    <button
      type="button"
      use:hinweis={t('sprache.hinweis')}
      lang={s}
      aria-pressed={sprache.sprache === s}
      aria-label={t(`sprache.${s}`)}
      onclick={() => sprache.setze(s)}
    >{kompakt ? KURZ[s] : t(`sprache.${s}`)}</button>
  {/each}
</div>

<style>
  .kompakt button {
    min-height: 32px;
    padding: 0.2rem 0.7rem;
    font-size: 0.82rem;
    letter-spacing: 0.06em;
  }
</style>
