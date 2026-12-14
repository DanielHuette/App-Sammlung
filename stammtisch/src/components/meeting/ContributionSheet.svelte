<script lang="ts">
  import { Check, Lightbulb, Pencil, RotateCcw, Trash2 } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { contributionChain } from '../../lib/carryover';
  import { CONTRIBUTION_KIND_LABEL, formatRelative } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { canChangeContributionStatus, canDelete, canEditContribution } from '../../lib/permissions';
  import { store } from '../../lib/store.svelte';
  import { novelty } from '../../lib/news';
  import Thread from '../chat/Thread.svelte';
  import Avatar from '../shared/Avatar.svelte';
  import NewBadge from '../shared/NewBadge.svelte';
  import RichText from '../shared/RichText.svelte';
  import Sheet from '../shared/Sheet.svelte';
  import TagChips from '../shared/TagChips.svelte';
  import ThumbButton from '../shared/ThumbButton.svelte';
  import ContributionForm from './ContributionForm.svelte';

  interface Props {
    contributionId: string;
    onclose: () => void;
    onopenidea?: (ideaId: string) => void;
    onshowinchat?: (messageId: string) => void;
    readonly?: boolean;
  }
  let { contributionId, onclose, onopenidea, onshowinchat, readonly = false }: Props = $props();
  let editing = $state(false);

  const item = $derived(store.view.data.contributions.find((entry) => entry.id === contributionId));
  const meeting = $derived(store.view.data.meetings.find((entry) => entry.id === item?.meeting_id));
  const chainIds = $derived(contributionChain(store.view.data.contributions, contributionId).map((entry) => entry.id));
  const idea = $derived(store.view.data.ideas.find((entry) => entry.id === item?.idea_id && entry.deleted_at === null));
  const isReadonly = $derived(readonly || meeting?.status !== 'open');

  function remove(): void {
    if (!item) return;
    store.deleteItem('contribution', item.id);
    onclose();
  }
</script>

<Sheet title={CONTRIBUTION_KIND_LABEL[item?.kind ?? 'idee']} {onclose}>
  {#if item && item.deleted_at === null}
    <article class="contribution">
      <h2 class:done={item.status === 'erledigt'}>{item.title}</h2>
      <div class="meta">
        <Avatar name={store.memberName(item.author_id)} size={26} />
        <span><strong>{store.memberName(item.author_id)}</strong> · {formatRelative(item.created_at)}</span>
        {#if item.status === 'erledigt'}<span class="chip">{t('status.erledigt')}</span>{/if}
        {#if item.status === 'uebertragen'}<span class="chip">{t('csheet.uebernommen')}</span>{/if}
        <NewBadge value={novelty(item, store.since, store.session?.memberId ?? null)} />
      </div>
      <TagChips tags={item.tags} />
      {#if item.body}<RichText text={item.body} />{/if}
      {#if idea}
        <button class="idea-ref" type="button" use:hinweis={t('csheet.ref.hinweis')} onclick={() => onopenidea?.(idea.id)} disabled={!onopenidea}>
          <Lightbulb size={18} /> <span>{t('csheet.bezug')} <strong>{idea.title}</strong></span>
        </button>
      {/if}
      <div class="actions">
        {#if !isReadonly}<ThumbButton target={{ contributionId: item.id }} />{/if}
        {#if !isReadonly && canChangeContributionStatus(item, meeting, store.actor)}
          {#if item.status === 'offen'}
            <button class="btn btn-small" type="button" use:hinweis={t('csheet.erledigt.hinweis')} onclick={() => store.setContributionStatus(item.id, 'erledigt')}><Check size={16} /> {t('csheet.erledigt')}</button>
          {:else}
            <button class="btn btn-small" type="button" use:hinweis={t('csheet.oeffnen.hinweis')} onclick={() => store.setContributionStatus(item.id, 'offen')}><RotateCcw size={16} /> {t('csheet.oeffnen')}</button>
          {/if}
        {/if}
        {#if !isReadonly && canEditContribution(item, meeting, store.actor)}
          <button class="btn btn-small" type="button" use:hinweis={t('csheet.bearbeiten.hinweis')} onclick={() => (editing = true)}><Pencil size={16} /> {t('allg.bearbeiten')}</button>
        {/if}
        {#if !isReadonly && canDelete(item, store.actor)}
          <button class="btn btn-small btn-danger" type="button" use:hinweis={t('csheet.loeschen.hinweis')} onclick={remove}><Trash2 size={16} /> {t('allg.loeschen')}</button>
        {/if}
      </div>
      <Thread contributionIds={chainIds} readonly={isReadonly} {onopenidea} {onshowinchat} />
    </article>
  {:else}
    <p class="muted">{t('csheet.weg')}</p>
  {/if}
</Sheet>

{#if editing && item}
  <ContributionForm meetingId={item.meeting_id} contribution={item} onclose={() => (editing = false)} />
{/if}

<style>
  .contribution { display: grid; gap: 0.9rem; }
  h2 { font-size: 1.4rem; overflow-wrap: anywhere; }
  h2.done { text-decoration: line-through; text-decoration-color: var(--line-strong); }
  .meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; color: var(--ink-soft); font-size: 0.9rem; }
  .idea-ref {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--accent-wash);
    text-align: left;
    color: var(--ink);
  }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
