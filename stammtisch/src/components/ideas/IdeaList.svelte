<script lang="ts">
  import { Clock, FileText, Link2, MessageCircle, Search } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatRelative } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { novelty } from '../../lib/news';
  import { linkCount, matchesSearch, sortIdeas, visibleIdeas, visibleLinks, type IdeaSort } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { matchesTags } from '../../lib/tags';
  import Avatar from '../shared/Avatar.svelte';
  import NewBadge from '../shared/NewBadge.svelte';
  import TagChips from '../shared/TagChips.svelte';
  import ThumbButton from '../shared/ThumbButton.svelte';
  import DokumentOeffnen from './DokumentOeffnen.svelte';
  import DokumentVorschau from './DokumentVorschau.svelte';

  interface Props {
    selectedTags: string[];
    onselect: (ideaId: string) => void;
  }
  let { selectedTags, onselect }: Props = $props();
  let query = $state('');
  let sort = $state<IdeaSort>('neu');

  const links = $derived(visibleLinks(store.view.data.links, store.view.data.ideas));
  const list = $derived(
    sortIdeas(
      visibleIdeas(store.view.data.ideas).filter((idea) => matchesSearch(idea, query) && matchesTags(idea, selectedTags)),
      sort, store.view.data.reactions, links,
    ),
  );
  const threadCount = (ideaId: string) =>
    store.view.data.messages.filter((message) => message.idea_id === ideaId && message.deleted_at === null).length
    + store.view.data.comments.filter((comment) => comment.idea_id === ideaId && comment.deleted_at === null).length;
</script>

<div class="filters">
  <label class="search">
    <Search size={18} />
    <span class="visually-hidden">{t('ilist.durchsuchen')}</span>
    <input class="input" type="search" placeholder={t('allg.suchen')} bind:value={query} />
  </label>
  <div class="segmented" role="group" aria-label={t('ilist.sortierung')}>
    <button type="button" use:hinweis={t('ilist.neu.hinweis')} aria-pressed={sort === 'neu'} onclick={() => (sort = 'neu')}>{t('ilist.neu')}</button>
    <button type="button" use:hinweis={t('ilist.beliebt.hinweis')} aria-pressed={sort === 'beliebt'} onclick={() => (sort = 'beliebt')}>{t('ilist.beliebt')}</button>
    <button type="button" use:hinweis={t('ilist.vernetzt.hinweis')} aria-pressed={sort === 'vernetzt'} onclick={() => (sort = 'vernetzt')}>{t('ilist.vernetzt')}</button>
  </div>
</div>

<ul class="list">
  {#each list as idea (idea.id)}
    <li>
      <article class="card item tippbar" class:pending={store.view.pendingIds.has(idea.id)} class:dokument={idea.kind === 'dokument'}>
        <button class="open tippbar-flaeche" type="button" onclick={() => onselect(idea.id)}>
          {#if idea.kind === 'dokument'}
            <span class="kennzeichen"><FileText size={13} /> {t('karte.dokument')}</span>
            <DokumentVorschau {idea} />
          {/if}
          <span class="head"><h3>{idea.title}</h3><NewBadge value={novelty(idea, store.since, store.session?.memberId ?? null)} /></span>
          {#if idea.body}<p class="body">{idea.body}</p>{/if}
        </button>
        <TagChips tags={idea.tags} small />
        <footer>
          <Avatar name={store.memberName(idea.author_id)} size={24} />
          <span class="faint who">{store.memberName(idea.author_id)} · {formatRelative(idea.created_at)}</span>
          {#if store.view.pendingIds.has(idea.id)}<Clock size={14} aria-label={t('allg.wirdGesendetKurz')} />{/if}
          <span class="count" title={t('karte.verknuepfungen')}><Link2 size={15} /> {linkCount(links, idea.id)}</span>
          <span class="count" title={t('karte.nachrichten')}><MessageCircle size={15} /> {threadCount(idea.id)}</span>
          <ThumbButton target={{ ideaId: idea.id }} compact />
        </footer>
        {#if idea.kind === 'dokument'}
          <div class="oeffnen"><DokumentOeffnen {idea} klein /></div>
        {/if}
      </article>
    </li>
  {:else}
    <li class="empty">{t('ilist.leer')}</li>
  {/each}
</ul>

<style>
  .filters { display: grid; gap: 0.6rem; margin-bottom: 0.9rem; }
  .search { position: relative; display: block; }
  .search :global(svg) { position: absolute; left: 0.8rem; top: 50%; transform: translateY(-50%); color: var(--ink-faint); }
  .search .input { padding-left: 2.4rem; }
  .segmented { justify-self: start; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.75rem; }
  .item { padding: 0.95rem 1rem 0.75rem; display: grid; gap: 0.6rem; }
  .item.pending { border-style: dashed; }
  .open { all: unset; cursor: pointer; display: grid; gap: 0.45rem; }
  .kennzeichen {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.55rem;
    border-radius: 999px;
    background: var(--gold-soft);
    color: #5e3f10;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .oeffnen { display: flex; justify-content: flex-end; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; }
  .open:focus-visible { outline: 3px solid color-mix(in oklab, var(--accent) 55%, transparent); border-radius: 8px; }
  .body {
    color: var(--ink-soft);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-wrap;
  }
  footer { display: flex; align-items: center; gap: 0.5rem; }
  .who { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { display: inline-flex; align-items: center; gap: 0.2rem; color: var(--ink-soft); font-size: 0.85rem; font-weight: 600; }
</style>
