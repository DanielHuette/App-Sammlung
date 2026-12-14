<script lang="ts">
  import { RotateCcw } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatDateTime } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { DeletableKind } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    onclose: () => void;
  }
  let { onclose }: Props = $props();

  interface TrashEntry {
    kind: DeletableKind;
    id: string;
    label: string;
    text: string;
    deletedAt: string;
    deletedBy: string | null;
  }

  const KIND_LABEL: Record<DeletableKind, string> = $derived({
    idea: t('trash.karte'), link: t('trash.link'), comment: t('trash.kommentar'), contribution: t('trash.beitrag'), logo: t('trash.logo'), message: t('trash.nachricht'), slot: t('trash.slot'),
  });

  const entries = $derived.by(() => {
    const data = store.view.data;
    const title = (id: string) => data.ideas.find((idea) => idea.id === id)?.title ?? '…';
    const list: TrashEntry[] = [
      ...data.ideas.map((item) => ({ kind: 'idea' as const, id: item.id, text: item.title, deleted: item.deleted_at, by: item.deleted_by })),
      ...data.links.map((item) => ({ kind: 'link' as const, id: item.id, text: `${title(item.source_id)} → ${title(item.target_id)}`, deleted: item.deleted_at, by: item.deleted_by })),
      ...data.comments.map((item) => ({ kind: 'comment' as const, id: item.id, text: item.body, deleted: item.deleted_at, by: item.deleted_by })),
      ...data.contributions.map((item) => ({ kind: 'contribution' as const, id: item.id, text: item.title, deleted: item.deleted_at, by: item.deleted_by })),
      ...data.candidates.map((item) => ({ kind: 'logo' as const, id: item.id, text: item.name, deleted: item.deleted_at, by: item.deleted_by })),
      ...data.messages.map((item) => ({ kind: 'message' as const, id: item.id, text: item.body || t('allg.anhang'), deleted: item.deleted_at, by: item.deleted_by })),
      ...data.slots.map((item) => ({ kind: 'slot' as const, id: item.id, text: item.title, deleted: item.deleted_at, by: item.deleted_by })),
    ]
      .filter((entry) => entry.deleted !== null)
      .map((entry) => ({ kind: entry.kind, id: entry.id, label: KIND_LABEL[entry.kind], text: entry.text, deletedAt: entry.deleted!, deletedBy: entry.by }));
    return list.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  });
</script>

<Sheet title={t('trash.titel')} {onclose}>
  <ul>
    {#each entries as entry (entry.kind + entry.id)}
      <li class="card">
        <div>
          <span class="chip">{entry.label}</span>
          <p class="text">{entry.text}</p>
          <p class="faint">{t('trash.geloescht', { zeit: formatDateTime(entry.deletedAt), name: store.memberName(entry.deletedBy) })}</p>
        </div>
        <button class="btn btn-small" type="button" use:hinweis={t('trash.wiederherstellen.hinweis')} onclick={() => store.restoreItem(entry.kind, entry.id)}><RotateCcw size={16} /> {t('trash.wiederherstellen')}</button>
      </li>
    {:else}
      <li class="muted">{t('trash.leer')}</li>
    {/each}
  </ul>
</Sheet>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
  li.card { padding: 0.8rem 0.9rem; display: grid; gap: 0.6rem; }
  .text { font-weight: 600; margin-top: 0.3rem; white-space: pre-wrap; overflow-wrap: anywhere; }
  li .btn { justify-self: start; }
</style>
