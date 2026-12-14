<script lang="ts">
  import { FileText } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { archivedMeetings } from '../../lib/carryover';
  import { CONTRIBUTION_KIND_LABEL, formatDateTime, formatMeetingDate } from '../../lib/format';
  import { t, tn } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import Sheet from '../shared/Sheet.svelte';
  import ContributionSheet from './ContributionSheet.svelte';
  import ProtocolView from './ProtocolView.svelte';

  interface Props {
    onclose: () => void;
    onopenidea?: (ideaId: string) => void;
  }
  let { onclose, onopenidea }: Props = $props();
  let selectedId = $state<string | null>(null);
  let protocolId = $state<string | null>(null);
  const meetings = $derived(archivedMeetings(store.view.data.meetings));
  const STATUS = $derived({ offen: t('status.offen'), erledigt: t('status.erledigt'), uebertragen: t('status.uebernommen') });
</script>

<Sheet title={t('arch.titel')} {onclose}>
  {#each meetings as meeting (meeting.id)}
    {@const items = store.view.data.contributions.filter((item) => item.meeting_id === meeting.id && item.deleted_at === null)}
    {@const changes = store.view.data.meetingChanges.filter((change) => change.meeting_id === meeting.id)}
    <details class="card meeting">
      <summary>
        <strong>{formatMeetingDate(meeting.starts_at)}</strong>
        <span class="faint">{meeting.location || t('arch.ohneOrt')} · {tn('beitraege', items.length)}</span>
      </summary>
      <button class="btn btn-small protocol" type="button" use:hinweis={t('arch.protokoll.hinweis')} onclick={() => (protocolId = meeting.id)}><FileText size={16} /> {t('arch.protokoll')}</button>
      <ul>
        {#each items as item (item.id)}
          <li>
            <button type="button" onclick={() => (selectedId = item.id)}>
              <span class="chip">{CONTRIBUTION_KIND_LABEL[item.kind]}</span>
              <span class="title">{item.title}</span>
              <span class="faint">{STATUS[item.status]}</span>
            </button>
          </li>
        {/each}
      </ul>
      {#if changes.length > 0}
        <p class="faint log">{t('arch.aenderungen', { liste: changes.map((change) => `${formatDateTime(change.changed_at)} ${t('proto.zitat', { text: change.reason })}`).join(' · ') })}</p>
      {/if}
    </details>
  {:else}
    <p class="muted">{t('arch.leer')}</p>
  {/each}
</Sheet>

{#if selectedId}
  <ContributionSheet contributionId={selectedId} onclose={() => (selectedId = null)} readonly />
{/if}
{#if protocolId}
  <ProtocolView meetingId={protocolId} onclose={() => (protocolId = null)} {onopenidea} />
{/if}

<style>
  .meeting { padding: 0.9rem 1rem; margin-bottom: 0.75rem; }
  summary { cursor: pointer; display: grid; gap: 0.15rem; }
  ul { list-style: none; margin: 0.75rem 0 0; padding: 0; display: grid; gap: 0.4rem; }
  li button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--card-raised);
    text-align: left;
  }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
  .log { margin-top: 0.6rem; }
  .protocol { margin-top: 0.75rem; }
</style>
