<script lang="ts">
  import { Pin } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';

  interface Props {
    onopen: (ideaId: string) => void;
  }
  let { onopen }: Props = $props();
  const idea = $derived(
    store.view.data.ideas.find((entry) => entry.id === store.view.data.settings?.pinned_idea_id && entry.deleted_at === null) ?? null,
  );
</script>

{#if idea}
  <button class="pinned flaeche" type="button" use:hinweis={t('frage.hinweis')} onclick={() => onopen(idea.id)}>
    <span class="label"><Pin size={14} /> {t('frage.titel')}</span>
    <strong>{idea.title}</strong>
    {#if idea.body}<span class="body">{idea.body}</span>{/if}
  </button>
{/if}

<style>
  .pinned {
    display: grid;
    gap: 0.2rem;
    width: 100%;
    margin-top: 0.9rem;
    padding: 0.85rem 1rem;
    text-align: left;
    border-radius: var(--radius);
    border: 1px solid var(--gold);
    background:
      radial-gradient(140% 120% at 0% 0%, var(--gold-soft) 0%, transparent 70%),
      var(--card-raised);
    box-shadow: var(--shadow-sm);
    color: var(--ink);
  }
  .label { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #6b4a12; }
  strong { font-family: var(--font-display); font-size: 1.12rem; line-height: 1.2; }
  .body { color: var(--ink-soft); font-size: 0.9rem; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
