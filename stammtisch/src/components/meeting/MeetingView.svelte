<script lang="ts">
  import { Archive, Check, ChevronDown, Clock, FileText, MapPin, MessageCircle, Pencil, Plus, Repeat } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { archivedMeetings, isMeetingDue } from '../../lib/carryover';
  import { CONTRIBUTION_KIND_LABEL, formatDateTime, formatMeetingDate, formatMeetingTime } from '../../lib/format';
  import { sprache, t, tn } from '../../lib/i18n.svelte';
  import { canChangeMeeting, isModerator } from '../../lib/permissions';
  import { novelty } from '../../lib/news';
  import { store } from '../../lib/store.svelte';
  import { collectTags, matchesTags } from '../../lib/tags';
  import type { ContributionKind } from '../../lib/types';
  import Avatar from '../shared/Avatar.svelte';
  import NewBadge from '../shared/NewBadge.svelte';
  import PinnedQuestion from '../shared/PinnedQuestion.svelte';
  import Sheet from '../shared/Sheet.svelte';
  import TagChips from '../shared/TagChips.svelte';
  import TagFilter from '../shared/TagFilter.svelte';
  import ThumbButton from '../shared/ThumbButton.svelte';
  import ArchiveView from './ArchiveView.svelte';
  import ContributionForm from './ContributionForm.svelte';
  import ContributionSheet from './ContributionSheet.svelte';
  import MeetingChangeForm from './MeetingChangeForm.svelte';
  import ProtocolView from './ProtocolView.svelte';
  import SlotSection from './SlotSection.svelte';

  interface Props {
    focusContributionId: string | null;
    onopenidea: (ideaId: string) => void;
    onshowinchat: (messageId: string) => void;
  }
  let { focusContributionId = $bindable(), onopenidea, onshowinchat }: Props = $props();

  let changing = $state(false);
  let adding = $state(false);
  let formNumber = $state(0);
  let showLog = $state(false);
  let showArchive = $state(false);
  let confirmArchive = $state(false);
  let archiveError = $state<string | null>(null);
  let selectedId = $state<string | null>(null);
  let filter = $state<ContributionKind | 'alle'>('alle');
  let selectedTags = $state<string[]>([]);
  let showProtocol = $state(false);

  const meeting = $derived(store.currentMeeting);
  const changes = $derived(
    store.view.data.meetingChanges.filter((change) => change.meeting_id === meeting?.id).sort((a, b) => b.version - a.version),
  );
  const items = $derived(
    store.view.data.contributions.filter((item) => item.meeting_id === meeting?.id && item.deleted_at === null),
  );
  const open = $derived(items.filter((item) => item.status === 'offen' && (filter === 'alle' || item.kind === filter) && matchesTags(item, selectedTags)));
  const tags = $derived(collectTags(items));
  const threadCount = (contributionId: string) =>
    store.view.data.messages.filter((message) => message.contribution_id === contributionId && message.deleted_at === null).length
    + store.view.data.comments.filter((comment) => comment.contribution_id === contributionId && comment.deleted_at === null).length;

  $effect(() => {
    if (focusContributionId) {
      selectedId = focusContributionId;
      focusContributionId = null;
    }
  });
  const done = $derived(items.filter((item) => item.status === 'erledigt'));
  const archiveCount = $derived(archivedMeetings(store.view.data.meetings).length);
  const contributionsById = $derived(new Map(store.view.data.contributions.map((item) => [item.id, item])));
  const meetingsById = $derived(new Map(store.view.data.meetings.map((item) => [item.id, item])));
  const KINDS: (ContributionKind | 'alle')[] = ['alle', 'idee', 'anregung', 'anliegen', 'vorschlag'];

  function carriedFromDate(carriedFromId: string | null): string | null {
    if (!carriedFromId) return null;
    const origin = contributionsById.get(carriedFromId);
    const originMeeting = origin ? meetingsById.get(origin.meeting_id) : undefined;
    return originMeeting?.starts_at ? t('meet.vomDatum', { datum: new Date(originMeeting.starts_at).toLocaleDateString(sprache.locale) }) : t('meet.vorigerTermin');
  }

  async function archiveNow(): Promise<void> {
    if (!meeting) return;
    archiveError = null;
    try {
      const result = await store.archiveMeeting(meeting.id);
      store.showToast(t('meet.archiviert', { n: result.carried }));
      confirmArchive = false;
    } catch (error) {
      archiveError = (error as Error).message;
    }
  }
</script>

<PinnedQuestion onopen={onopenidea} />

{#if meeting}
  <section class="meeting card">
    <p class="overline">{t('tab.stammtisch.name')}</p>
    <h2 class="date">{formatMeetingDate(meeting.starts_at)}</h2>
    <div class="facts">
      {#if meeting.starts_at}<span><Clock size={18} /> {formatMeetingTime(meeting.starts_at)}</span>{/if}
      <span><MapPin size={18} /> {meeting.location || t('meet.ortOffen')}</span>
    </div>
    {#if isMeetingDue(meeting, new Date())}
      <p class="faint">{t('meet.liegtZurueck')}</p>
    {/if}
    <div class="row">
      {#if canChangeMeeting(meeting, store.actor)}
        <button class="btn btn-small" type="button" use:hinweis={t('meet.aendern.hinweis')} onclick={() => (changing = true)}><Pencil size={16} /> {t('meet.aendern')}</button>
      {/if}
      {#if changes.length > 0}
        <button class="btn btn-quiet btn-small" type="button" use:hinweis={t('meet.log.hinweis')} aria-expanded={showLog} onclick={() => (showLog = !showLog)}>
          {tn('aenderungen', changes.length)} <ChevronDown size={16} />
        </button>
      {/if}
    </div>
    {#if showLog}
      <ol class="log">
        {#each changes as change (change.id)}
          <li>
            <div class="who"><Avatar name={store.memberName(change.changed_by)} size={22} /> <strong>{store.memberName(change.changed_by)}</strong> <span class="faint">{formatDateTime(change.changed_at)}</span></div>
            <p class="reason">„{change.reason}“</p>
            <p class="faint">
              {#if change.old_starts_at !== change.new_starts_at}{formatDateTime(change.old_starts_at)} → {formatDateTime(change.new_starts_at)}{/if}
              {#if change.old_location !== change.new_location}<br />{change.old_location || t('meet.keinOrt')} → {change.new_location || t('meet.keinOrt')}{/if}
            </p>
          </li>
        {/each}
      </ol>
    {/if}
  </section>

  <div class="section-title">
    <h2>{t('meet.beitraegeAbend')}</h2>
    <span class="faint">{items.length}</span>
  </div>
  <div class="kinds" role="group" aria-label={t('meet.nachArt')}>
    {#each KINDS as kind (kind)}
      <button type="button" class="chip-btn flaeche" use:hinweis={t('meet.art.hinweis')} aria-pressed={filter === kind} onclick={() => (filter = kind)}>
        {kind === 'alle' ? t('meet.alle') : CONTRIBUTION_KIND_LABEL[kind]}
      </button>
    {/each}
  </div>
  <TagFilter {tags} bind:selected={selectedTags} />

  <ul class="items">
    {#each open as item (item.id)}
      <li>
        <article class="card item" class:pending={store.view.pendingIds.has(item.id)}>
          <button class="open" type="button" onclick={() => (selectedId = item.id)}>
            <span class="head"><span class="kind kind-{item.kind}">{CONTRIBUTION_KIND_LABEL[item.kind]}</span><NewBadge value={novelty(item, store.since, store.session?.memberId ?? null)} /></span>
            <h3>{item.title}</h3>
            {#if item.carried_from_id}<span class="carried"><Repeat size={13} /> {t('meet.uebernommenVom', { von: carriedFromDate(item.carried_from_id) ?? '' })}</span>{/if}
          </button>
          <TagChips tags={item.tags} small />
          <footer>
            <Avatar name={store.memberName(item.author_id)} size={22} />
            <span class="faint who">{store.memberName(item.author_id)}</span>
            <span class="count"><MessageCircle size={15} /> {threadCount(item.id)}</span>
            <ThumbButton target={{ contributionId: item.id }} compact />
          </footer>
        </article>
      </li>
    {:else}
      <li class="empty">{t('meet.leer')}</li>
    {/each}
  </ul>

  <SlotSection {meeting} />

  {#if done.length > 0}
    <details class="done">
      <summary><Check size={16} /> {t('meet.erledigt', { n: done.length })}</summary>
      <ul class="items">
        {#each done as item (item.id)}
          <li><button class="done-item" type="button" onclick={() => (selectedId = item.id)}>{item.title}</button></li>
        {/each}
      </ul>
    </details>
  {/if}

  <div class="footer-actions">
    <button class="btn btn-small" type="button" use:hinweis={t('meet.archiv.hinweis')} onclick={() => (showArchive = true)}><Archive size={16} /> {t('meet.archiv', { n: archiveCount })}</button>
    <button class="btn btn-small" type="button" use:hinweis={t('meet.vorschau.hinweis')} onclick={() => (showProtocol = true)}><FileText size={16} /> {t('meet.vorschau')}</button>
    {#if isModerator(store.actor)}
      <button class="btn btn-small" type="button" use:hinweis={t('meet.abschliessen.hinweis')} onclick={() => (confirmArchive = true)}>{t('meet.abschliessen')}</button>
    {/if}
  </div>

  <button class="btn btn-primary fab" type="button" use:hinweis={t('meet.beitrag.hinweis')} onclick={() => ((formNumber += 1), (adding = true))}><Plus size={20} /> {t('meet.beitrag')}</button>

  {#if changing}<MeetingChangeForm {meeting} onclose={() => (changing = false)} />{/if}
  {#if adding}{#key formNumber}<ContributionForm meetingId={meeting.id} onclose={() => (adding = false)} />{/key}{/if}
{:else}
  <p class="empty">{t('meet.laedt')}</p>
{/if}

{#if selectedId}
  <ContributionSheet contributionId={selectedId} onclose={() => (selectedId = null)} {onopenidea} {onshowinchat} />
{/if}
{#if showArchive}<ArchiveView onclose={() => (showArchive = false)} {onopenidea} />{/if}
{#if showProtocol && meeting}<ProtocolView meetingId={meeting.id} onclose={() => (showProtocol = false)} {onopenidea} />{/if}
{#if confirmArchive && meeting}
  <Sheet title={t('meet.abschliessenFrage')} onclose={() => (confirmArchive = false)}>
    <p>{t('meet.abschliessenText', { n: items.filter((item) => item.status === 'offen').length })}</p>
    {#if archiveError}<p class="error-text">{archiveError}</p>{/if}
    {#snippet footer()}
      <button class="btn btn-primary btn-block" type="button" onclick={archiveNow}>{t('meet.abschliessenKnopf')}</button>
    {/snippet}
  </Sheet>
{/if}

<style>
  .meeting {
    margin-top: 1rem;
    padding: 1.25rem;
    display: grid;
    gap: 0.6rem;
    background:
      radial-gradient(120% 120% at 100% 0%, var(--gold-soft) 0%, transparent 55%),
      var(--card);
  }
  .overline { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent-strong); }
  .date { font-size: 1.6rem; }
  .facts { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; color: var(--ink-soft); font-weight: 600; }
  .facts span { display: inline-flex; align-items: center; gap: 0.35rem; }
  .row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.25rem; }
  .log { list-style: none; margin: 0.25rem 0 0; padding: 0; display: grid; gap: 0.75rem; border-top: 1px solid var(--line); padding-top: 0.75rem; }
  .who { display: flex; align-items: center; gap: 0.4rem; font-size: 0.9rem; flex-wrap: wrap; }
  .reason { font-style: italic; margin: 0.2rem 0; }
  .kinds { display: flex; gap: 0.4rem; overflow-x: auto; padding-bottom: 0.25rem; margin-bottom: 0.75rem; scrollbar-width: none; }
  .chip-btn {
    flex: none;
    min-height: 36px;
    padding: 0.3rem 0.85rem;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    background: var(--card-raised);
    color: var(--ink-soft);
    font-weight: 600;
    font-size: 0.88rem;
  }
  .chip-btn[aria-pressed='true'] { background: var(--accent); border-color: var(--accent-strong); color: #fffaf1; }
  .items { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.7rem; }
  .item { padding: 0.9rem 1rem 0.7rem; display: grid; gap: 0.55rem; }
  .item.pending { border-style: dashed; }
  .open { all: unset; cursor: pointer; display: grid; gap: 0.35rem; }
  .head { display: flex; align-items: center; gap: 0.4rem; }
  .kind { justify-self: start; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; padding: 0.15rem 0.5rem; border-radius: 6px; }
  .kind-idee { background: var(--gold-soft); color: #6b4a12; }
  .kind-anregung { background: var(--moss-tint); color: var(--moss); }
  .kind-anliegen { background: var(--brick-tint); color: var(--brick); }
  .kind-vorschlag { background: var(--accent-tint); color: var(--accent-strong); }
  .carried { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; color: var(--ink-soft); }
  footer { display: flex; align-items: center; gap: 0.5rem; }
  .who { min-width: 0; }
  footer .who { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { display: inline-flex; align-items: center; gap: 0.2rem; color: var(--ink-soft); font-size: 0.85rem; font-weight: 600; }
  .done { margin-top: 1rem; }
  .done summary { display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer; font-weight: 600; color: var(--ink-soft); padding: 0.4rem 0; }
  .done-item { all: unset; cursor: pointer; display: block; padding: 0.6rem 0.9rem; border-radius: var(--radius-sm); background: var(--card); border: 1px solid var(--line); text-decoration: line-through; color: var(--ink-soft); }
  .footer-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1.5rem; }
</style>
