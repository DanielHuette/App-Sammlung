<script lang="ts">
  import { t } from '../../lib/i18n.svelte';
  import { tagColor } from '../../lib/tags';

  interface Props {
    tags: readonly string[];
    small?: boolean;
  }
  let { tags, small = false }: Props = $props();
</script>

{#if tags.length > 0}
  <ul class="tags" class:small aria-label={t('tags.label')}>
    {#each tags as tag (tag)}
      <li style="--tag:{tagColor(tag)}">#{tag}</li>
    {/each}
  </ul>
{/if}

<style>
  .tags { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.3rem; }
  li {
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--tag);
    background: color-mix(in oklab, var(--tag) 12%, var(--card));
    border: 1px solid color-mix(in oklab, var(--tag) 30%, var(--card));
  }
  .small li { font-size: 0.7rem; padding: 0 0.4rem; }
</style>
