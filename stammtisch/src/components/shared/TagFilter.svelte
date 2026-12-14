<script lang="ts">
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import type { TagCount } from '../../lib/tags';
  import { tagColor } from '../../lib/tags';

  interface Props {
    tags: readonly TagCount[];
    selected: string[];
  }
  let { tags, selected = $bindable() }: Props = $props();

  function toggle(tag: string): void {
    selected = selected.includes(tag) ? selected.filter((entry) => entry !== tag) : [...selected, tag];
  }
</script>

{#if tags.length > 0}
  <div class="filter" role="group" aria-label={t('tags.filter')}>
    {#each tags as entry (entry.tag)}
      <button type="button" use:hinweis={t('tags.filter.hinweis')} style="--tag:{tagColor(entry.tag)}" aria-pressed={selected.includes(entry.tag)} onclick={() => toggle(entry.tag)}>
        #{entry.tag} <span>{entry.count}</span>
      </button>
    {/each}
    {#if selected.length > 0}
      <button type="button" class="reset" use:hinweis={t('tags.alle.hinweis')} onclick={() => (selected = [])}>{t('tags.alle')}</button>
    {/if}
  </div>
{/if}

<style>
  .filter { display: flex; gap: 0.4rem; overflow-x: auto; padding-bottom: 0.25rem; scrollbar-width: none; }
  button {
    flex: none;
    min-height: 34px;
    padding: 0.2rem 0.7rem;
    border-radius: 999px;
    border: 1px solid color-mix(in oklab, var(--tag) 35%, var(--card));
    background: var(--card-raised);
    color: var(--tag);
    font-weight: 700;
    font-size: 0.85rem;
  }
  button span { font-weight: 600; opacity: 0.7; }
  button[aria-pressed='true'] { background: var(--tag); color: #fffaf1; border-color: var(--tag); }
  .reset { --tag: var(--ink-soft); border-style: dashed; }
</style>
