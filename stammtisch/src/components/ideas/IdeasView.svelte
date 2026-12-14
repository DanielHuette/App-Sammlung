<script lang="ts">
  import { FileUp, List, Network, Plus } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t, tn } from '../../lib/i18n.svelte';
  import { visibleIdeas } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { collectTags } from '../../lib/tags';
  import PinnedQuestion from '../shared/PinnedQuestion.svelte';
  import TagFilter from '../shared/TagFilter.svelte';
  import DokumentForm from './DokumentForm.svelte';
  import IdeaForm from './IdeaForm.svelte';
  import IdeaList from './IdeaList.svelte';
  import IdeaNetwork from './IdeaNetwork.svelte';
  import IdeaSheet from './IdeaSheet.svelte';
  import LinkSheet from './LinkSheet.svelte';

  interface Props {
    focusIdeaId: string | null;
    onshowinchat: (messageId: string) => void;
  }
  let { focusIdeaId = $bindable(), onshowinchat }: Props = $props();
  const VIEW_KEY = 'stammtisch.ideenansicht';

  let mode = $state<'netz' | 'liste'>(readMode());
  let selectedId = $state<string | null>(null);
  let selectedLinkId = $state<string | null>(null);
  let creating = $state(false);
  let uploading = $state(false);
  let formNumber = $state(0);
  let selectedTags = $state<string[]>([]);
  const ideas = $derived(visibleIdeas(store.view.data.ideas));
  const tags = $derived(collectTags(store.view.data.ideas));

  function readMode(): 'netz' | 'liste' {
    try {
      return localStorage.getItem(VIEW_KEY) === 'liste' ? 'liste' : 'netz';
    } catch {
      return 'netz';
    }
  }

  function setMode(next: 'netz' | 'liste'): void {
    mode = next;
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch (error) {
      console.warn('Ansicht nicht speicherbar', error);
    }
  }

  $effect(() => {
    if (focusIdeaId) {
      selectedId = focusIdeaId;
      focusIdeaId = null;
    }
  });
</script>

<PinnedQuestion onopen={(id) => (selectedId = id)} />

<div class="toolbar">
  <div class="segmented" role="group" aria-label={t('iview.ansicht')}>
    <button type="button" use:hinweis={t('iview.netz.hinweis')} aria-pressed={mode === 'netz'} onclick={() => setMode('netz')}><Network size={16} /> {t('iview.netz')}</button>
    <button type="button" use:hinweis={t('iview.liste.hinweis')} aria-pressed={mode === 'liste'} onclick={() => setMode('liste')}><List size={16} /> {t('iview.liste')}</button>
  </div>
  <span class="faint">{tn('karten', ideas.length)}</span>
</div>
<TagFilter {tags} bind:selected={selectedTags} />

{#if ideas.length === 0}
  <div class="empty">
    <h2>{t('iview.leer')}</h2>
    <p>{t('iview.leerText')}</p>
  </div>
{:else if mode === 'netz'}
  <IdeaNetwork {selectedTags} onselect={(id) => (selectedId = id)} onselectlink={(id) => (selectedLinkId = id)} />
{:else}
  <IdeaList {selectedTags} onselect={(id) => (selectedId = id)} />
{/if}

<button class="btn fab fab-dokument" type="button" use:hinweis={t('iview.dok.hinweis')} onclick={() => (uploading = true)}><FileUp size={22} /></button>
<button class="btn btn-primary fab" type="button" use:hinweis={t('iview.karte.hinweis')} onclick={() => ((formNumber += 1), (creating = true))}><Plus size={20} /> {t('iview.karte')}</button>

{#if creating}
  {#key formNumber}<IdeaForm onclose={() => (creating = false)} oncreated={(id) => (selectedId = id)} />{/key}
{/if}
{#if uploading}
  <DokumentForm onclose={() => (uploading = false)} oncreated={(id) => (selectedId = id)} />
{/if}
{#if selectedId}
  {#key selectedId}
    <IdeaSheet ideaId={selectedId} onclose={() => (selectedId = null)} onopen={(id) => (selectedId = id)} {onshowinchat} />
  {/key}
{/if}
{#if selectedLinkId}
  <LinkSheet linkId={selectedLinkId} onclose={() => (selectedLinkId = null)} />
{/if}

<style>
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin: 0.9rem 0 0.6rem;
  }
  .empty { display: grid; gap: 0.5rem; margin-top: 2rem; }
  .fab-dokument {
    right: calc(max(16px, env(safe-area-inset-right)) + 128px);
    width: 56px;
    padding: 0;
    border-radius: 999px;
    color: var(--accent-strong);
  }
</style>
