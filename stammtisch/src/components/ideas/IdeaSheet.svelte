<script lang="ts">
  import { ArrowRight, FileText, GitBranch, History, Link2, MessageSquare, Network, Pencil, Pin, PinOff, Trash2 } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatBytes } from '../../lib/attachments';
  import { formatDateTime, formatRelative, CONTRIBUTION_KIND_LABEL } from '../../lib/format';
  import { escapeHtml, linkLabel, t } from '../../lib/i18n.svelte';
  import { ancestors, countNodes, descendants } from '../../lib/lineage';
  import { novelty } from '../../lib/news';
  import { canBranch, canDelete, canEdit, canPinQuestion } from '../../lib/permissions';
  import { visibleIdeas, visibleLinks } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import type { IdeaVersion } from '../../lib/types';
  import Thread from '../chat/Thread.svelte';
  import LinkPreviewCard from '../chat/LinkPreviewCard.svelte';
  import Avatar from '../shared/Avatar.svelte';
  import NewBadge from '../shared/NewBadge.svelte';
  import RichText from '../shared/RichText.svelte';
  import Sheet from '../shared/Sheet.svelte';
  import TagChips from '../shared/TagChips.svelte';
  import ThumbButton from '../shared/ThumbButton.svelte';
  import DokumentOeffnen from './DokumentOeffnen.svelte';
  import DokumentVorschau from './DokumentVorschau.svelte';
  import IdeaForm from './IdeaForm.svelte';
  import IdeaTree from './IdeaTree.svelte';
  import LinkForm from './LinkForm.svelte';

  interface Props {
    ideaId: string;
    onclose: () => void;
    onopen: (ideaId: string) => void;
    onshowinchat?: (messageId: string) => void;
  }
  let { ideaId, onclose, onopen, onshowinchat }: Props = $props();
  let editing = $state(false);
  let linking = $state(false);
  let branching = $state(false);
  let showTree = $state(false);
  let versions = $state<IdeaVersion[] | null>(null);
  let versionsError = $state<string | null>(null);
  let pinError = $state<string | null>(null);

  const idea = $derived(store.view.data.ideas.find((item) => item.id === ideaId));
  const ideasById = $derived(new Map(visibleIdeas(store.view.data.ideas).map((item) => [item.id, item])));
  const links = $derived(visibleLinks(store.view.data.links, store.view.data.ideas));
  const outgoing = $derived(links.filter((link) => link.source_id === ideaId));
  const incoming = $derived(links.filter((link) => link.target_id === ideaId));
  const mentions = $derived(store.view.data.contributions.filter((item) => item.idea_id === ideaId && item.deleted_at === null));
  const lineageSize = $derived(ancestors(store.view.data.ideas, ideaId).length + countNodes(descendants(store.view.data.ideas, ideaId)));
  const parent = $derived(idea?.parent_id ? store.view.data.ideas.find((entry) => entry.id === idea.parent_id) : undefined);
  const source = $derived(idea?.source_message_id ? store.view.data.messages.find((entry) => entry.id === idea.source_message_id) : undefined);
  const pinned = $derived(store.view.data.settings?.pinned_idea_id === ideaId);
  const datei = $derived(idea?.kind === 'dokument' ? store.view.data.attachments.find((entry) => entry.id === idea.attachment_id) : undefined);

  async function loadVersions(): Promise<void> {
    versionsError = null;
    try {
      versions = await store.ideaVersions(ideaId);
    } catch (error) {
      versionsError = (error as Error).message;
    }
  }

  async function togglePin(): Promise<void> {
    pinError = null;
    try {
      await store.pinIdea(pinned ? null : ideaId);
      store.showToast(pinned ? t('isheet.frageGeloest') : t('isheet.frageAngeheftet'));
    } catch (error) {
      pinError = (error as Error).message;
    }
  }

  function remove(): void {
    if (!idea) return;
    store.deleteItem('idea', idea.id);
    onclose();
  }
</script>

<Sheet title={t('isheet.titel')} {onclose} wide>
  {#if idea && idea.deleted_at === null}
    <article class="idea">
      {#if pinned}<p class="pin-label"><Pin size={14} /> {t('frage.titel')}</p>{/if}
      {#if idea.kind === 'dokument'}<p class="dokument-label"><FileText size={14} /> {t('karte.dokument')}</p>{/if}
      <h2>{idea.title}</h2>
      <div class="meta">
        <Avatar name={store.memberName(idea.author_id)} size={28} />
        <span><strong>{store.memberName(idea.author_id)}</strong> · {formatRelative(idea.created_at)}</span>
        {#if idea.version > 1}<span class="chip">{t('allg.bearbeitet')}</span>{/if}
        <NewBadge value={novelty(idea, store.since, store.session?.memberId ?? null)} />
        {#if store.view.pendingIds.has(idea.id)}<span class="chip">{t('allg.wirdGesendetKurz')}</span>{/if}
      </div>
      <TagChips tags={idea.tags} />
      {#if parent}
        <button class="origin" type="button" onclick={() => onopen(parent.id)}><GitBranch size={16} /> <span>{@html t('isheet.bautAuf', { titel: escapeHtml(parent.title) })}</span></button>
      {/if}
      {#if source}
        <button class="origin" type="button" disabled={!onshowinchat} onclick={() => onshowinchat?.(source.id)}>
          <MessageSquare size={16} /> {t('isheet.ausChat', { name: store.memberName(source.author_id), text: source.body.slice(0, 60) })}
        </button>
      {/if}
      {#if idea.kind === 'dokument'}
        <DokumentVorschau {idea} groesse="blatt" />
        <div class="datei">
          <span class="faint">{datei ? `${datei.file_name} · ${formatBytes(datei.size_bytes)}` : t('isheet.datei')}</span>
          <DokumentOeffnen {idea} />
        </div>
      {/if}
      {#if idea.body}<RichText text={idea.body} /><LinkPreviewCard text={idea.body} />{/if}

      <div class="actions">
        <ThumbButton target={{ ideaId: idea.id }} />
        {#if canBranch(idea, store.actor)}
          <button class="btn btn-small btn-primary" type="button" use:hinweis={t('isheet.weiter.hinweis')} onclick={() => (branching = true)}><GitBranch size={16} /> {t('iform.weiterentwickeln')}</button>
        {/if}
        <button class="btn btn-small" type="button" use:hinweis={t('isheet.verknuepfen.hinweis')} onclick={() => (linking = true)}><Link2 size={16} /> {t('isheet.verknuepfen')}</button>
        {#if lineageSize > 0}
          <button class="btn btn-small" type="button" use:hinweis={t('isheet.stammbaum.hinweis')} onclick={() => (showTree = true)}><Network size={16} /> {t('isheet.stammbaum', { n: lineageSize })}</button>
        {/if}
        {#if canEdit(idea, store.actor)}
          <button class="btn btn-small" type="button" use:hinweis={idea.kind === 'dokument' ? t('isheet.titelAendern.hinweis') : t('isheet.bearbeiten.hinweis')} onclick={() => (editing = true)}><Pencil size={16} /> {idea.kind === 'dokument' ? t('iform.titelAendern') : t('allg.bearbeiten')}</button>
        {/if}
        {#if idea.version > 1}
          <button class="btn btn-small" type="button" use:hinweis={t('isheet.verlauf.hinweis')} onclick={loadVersions}><History size={16} /> {t('allg.verlauf')}</button>
        {/if}
        {#if canPinQuestion(store.actor)}
          <button class="btn btn-small" type="button" use:hinweis={pinned ? t('isheet.frageLoesen.hinweis') : t('isheet.frageAnheften.hinweis')} onclick={togglePin}>
            {#if pinned}<PinOff size={16} /> {t('isheet.frageLoesen')}{:else}<Pin size={16} /> {t('frage.titel')}{/if}
          </button>
        {/if}
        {#if canDelete(idea, store.actor)}
          <button class="btn btn-small btn-danger" type="button" use:hinweis={t('isheet.loeschen.hinweis')} onclick={remove}><Trash2 size={16} /> {t('allg.loeschen')}</button>
        {/if}
      </div>
      {#if pinError}<p class="error-text">{pinError}</p>{/if}

      {#if versions}
        <section class="versions">
          <h3>{t('allg.fruehereFassungen')}</h3>
          {#each versions as version (version.id)}
            <div class="version card">
              <span class="faint">{t('allg.fassung', { n: version.version, zeit: formatDateTime(version.changed_at) })}</span>
              <strong>{version.title}</strong>
              {#if version.body}<p>{version.body}</p>{/if}
            </div>
          {:else}
            <p class="faint">{t('allg.keineFassungen')}</p>
          {/each}
        </section>
      {/if}
      {#if versionsError}<p class="error-text">{versionsError}</p>{/if}

      {#if outgoing.length + incoming.length > 0}
        <section class="links">
          <h3>{t('isheet.verknuepftMit')}</h3>
          <ul>
            {#each outgoing as link (link.id)}
              <li>
                <button type="button" onclick={() => onopen(link.target_id)}>
                  <span class="label">{linkLabel(link.label) || t('isheet.fuehrtZu')}</span>
                  <ArrowRight size={16} />
                  <span class="target">{ideasById.get(link.target_id)?.title}</span>
                </button>
              </li>
            {/each}
            {#each incoming as link (link.id)}
              <li>
                <button type="button" onclick={() => onopen(link.source_id)}>
                  <span class="target">{ideasById.get(link.source_id)?.title}</span>
                  <ArrowRight size={16} />
                  <span class="label">{linkLabel(link.label) || t('isheet.fuehrtHierher')}</span>
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if mentions.length > 0}
        <section class="links">
          <h3>{t('isheet.erwaehnt')}</h3>
          <ul>
            {#each mentions as item (item.id)}
              <li class="mention"><span class="chip">{CONTRIBUTION_KIND_LABEL[item.kind]}</span> {item.title}</li>
            {/each}
          </ul>
        </section>
      {/if}

      <Thread ideaId={idea.id} onopenidea={onopen} {onshowinchat} />
    </article>
  {:else}
    <p class="muted">{t('isheet.weg')}</p>
  {/if}
</Sheet>

{#if editing && idea}
  <IdeaForm {idea} onclose={() => (editing = false)} />
{/if}
{#if branching && idea}
  <IdeaForm parent={idea} onclose={() => (branching = false)} oncreated={(id) => onopen(id)} />
{/if}
{#if linking && idea}
  <LinkForm from={idea} onclose={() => (linking = false)} />
{/if}
{#if showTree}
  <IdeaTree {ideaId} onclose={() => (showTree = false)} onopen={(id) => ((showTree = false), onopen(id))} />
{/if}

<style>
  .idea { display: grid; gap: 0.9rem; }
  .idea h2 { font-size: 1.5rem; overflow-wrap: anywhere; }
  .pin-label, .dokument-label { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #6b4a12; margin-bottom: -0.5rem; }
  .datei { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
  .datei .faint { min-width: 0; overflow-wrap: anywhere; }
  .meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; color: var(--ink-soft); font-size: 0.9rem; }
  .idea :global(.rich) { font-size: 1.02rem; }
  .origin {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.55rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--accent-wash);
    color: var(--ink-soft);
    text-align: left;
    font-size: 0.9rem;
  }
  .origin :global(svg) { flex: none; color: var(--accent-strong); }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .versions { display: grid; gap: 0.5rem; }
  .version { padding: 0.75rem; display: grid; gap: 0.25rem; background: var(--paper); }
  .version p { white-space: pre-wrap; color: var(--ink-soft); }
  .links ul { list-style: none; margin: 0.5rem 0 0; padding: 0; display: grid; gap: 0.4rem; }
  .links button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.6rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--card-raised);
    text-align: left;
  }
  .label { color: var(--accent-strong); font-weight: 600; font-size: 0.85rem; flex: none; }
  .target { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mention { display: flex; gap: 0.5rem; align-items: center; }
</style>
