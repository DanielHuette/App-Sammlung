<script lang="ts">
  import { t, tn } from '../../lib/i18n.svelte';
  import { ancestors, countNodes, descendants, type LineageNode } from '../../lib/lineage';
  import { store } from '../../lib/store.svelte';
  import type { Idea } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    ideaId: string;
    onopen: (ideaId: string) => void;
    onclose: () => void;
  }
  let { ideaId, onopen, onclose }: Props = $props();
  const idea = $derived(store.view.data.ideas.find((entry) => entry.id === ideaId));
  const above = $derived([...ancestors(store.view.data.ideas, ideaId)].reverse());
  const below = $derived(descendants(store.view.data.ideas, ideaId));
</script>

{#snippet card(entry: Idea, current: boolean)}
  <button type="button" class="node" class:current class:gone={entry.deleted_at !== null} disabled={current} onclick={() => onopen(entry.id)}>
    <strong>{entry.title}</strong>
    <span class="faint">{store.memberName(entry.author_id)}{entry.deleted_at ? t('tree.imPapierkorb') : ''}</span>
  </button>
{/snippet}

{#snippet branch(nodes: LineageNode[])}
  <ul class="children">
    {#each nodes as node (node.idea.id)}
      <li>
        {@render card(node.idea, false)}
        {#if node.children.length > 0}{@render branch(node.children)}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

<Sheet title={t('tree.titel')} {onclose}>
  {#if idea}
    <p class="faint intro">{tn('tree.vorgaenger', above.length)} · {tn('tree.weiter', countNodes(below))}</p>
    <ol class="ancestry">
      {#each above as entry (entry.id)}
        <li>{@render card(entry, false)}</li>
      {/each}
      <li>{@render card(idea, true)}</li>
    </ol>
    {#if below.length > 0}
      {@render branch(below)}
    {:else}
      <p class="faint">{t('tree.keine')}</p>
    {/if}
  {/if}
</Sheet>

<style>
  .intro { margin-bottom: 0.75rem; }
  .ancestry, .children { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
  .ancestry li + li { position: relative; }
  .ancestry li + li::before { content: '↓'; display: block; text-align: center; color: var(--accent-strong); font-weight: 700; margin: -0.25rem 0 0.25rem; }
  .children { margin: 0.5rem 0 0 1rem; padding-left: 0.85rem; border-left: 2px solid var(--line-strong); }
  .node {
    display: grid;
    gap: 0.1rem;
    width: 100%;
    padding: 0.6rem 0.8rem;
    text-align: left;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--card-raised);
    color: var(--ink);
  }
  .node.current { border-color: var(--accent); background: var(--accent-tint); cursor: default; opacity: 1; }
  .node.gone { opacity: 0.6; }
  strong { font-family: var(--font-display); font-weight: 600; }
</style>
