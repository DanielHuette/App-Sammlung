<script lang="ts">
  import { t } from '../../lib/i18n.svelte';
  import type { Novelty } from '../../lib/news';

  interface Props {
    value: Novelty;
  }
  let { value }: Props = $props();
</script>

{#if value}
  <span class="badge" class:changed={value === 'geaendert'}>{value === 'neu' ? t('neu.neu') : t('neu.geaendert')}</span>
{/if}

<style>
  .badge {
    flex: none;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    background: var(--brick);
    color: #fffaf1;
  }
  .badge.changed { background: var(--gold-soft); color: #6b4a12; }
</style>
