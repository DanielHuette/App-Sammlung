<script lang="ts">
  import { Trash2 } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatRelative } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { canDelete } from '../../lib/permissions';
  import { store } from '../../lib/store.svelte';
  import type { Message } from '../../lib/types';
  import IdeaForm from '../ideas/IdeaForm.svelte';
  import Avatar from '../shared/Avatar.svelte';
  import Composer from './Composer.svelte';
  import MessageList from './MessageList.svelte';

  interface Props {
    ideaId?: string;
    contributionIds?: string[];
    readonly?: boolean;
    onopenidea?: (ideaId: string) => void;
    onshowinchat?: (messageId: string) => void;
  }
  let { ideaId, contributionIds = [], readonly = false, onopenidea, onshowinchat }: Props = $props();
  let replyTo = $state<Message | null>(null);
  let editing = $state<Message | null>(null);
  let cardFrom = $state<Message | null>(null);

  const belongs = (item: { idea_id: string | null; contribution_id: string | null }) =>
    ideaId ? item.idea_id === ideaId : item.contribution_id !== null && contributionIds.includes(item.contribution_id);
  const messages = $derived(
    store.view.data.messages.filter((message) => message.deleted_at === null && belongs(message)).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  );
  const legacy = $derived(
    store.view.data.comments.filter((comment) => comment.deleted_at === null && belongs(comment)).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  );
  const total = $derived(messages.length + legacy.length);
</script>

<section class="thread" aria-label={t('thread.gespraech')}>
  <h3>{t('thread.gespraech')} <span class="faint">{total}</span></h3>
  {#if legacy.length > 0}
    <ul class="legacy">
      {#each legacy as comment (comment.id)}
        <li>
          <Avatar name={store.memberName(comment.author_id)} size={28} />
          <div class="bubble">
            <div class="meta"><strong>{store.memberName(comment.author_id)}</strong> <span class="faint">{formatRelative(comment.created_at)}</span></div>
            <p>{comment.body}</p>
          </div>
          {#if !readonly && canDelete(comment, store.actor)}
            <button class="icon-btn" type="button" use:hinweis={t('thread.loeschen.hinweis')} aria-label={t('thread.loeschen')} onclick={() => store.deleteItem('comment', comment.id)}><Trash2 size={16} /></button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if total === 0}<p class="faint">{t('thread.leer')}</p>{/if}
  <MessageList
    {messages}
    {readonly}
    onreply={(message) => ((replyTo = message), (editing = null))}
    onedit={(message) => ((editing = message), (replyTo = null))}
    onmakecard={(message) => (cardFrom = message)}
    {onopenidea}
    {onshowinchat}
  />
  {#if !readonly}
    <Composer
      ideaId={ideaId ?? null}
      contributionId={ideaId ? null : (contributionIds[0] ?? null)}
      bind:replyTo
      bind:editing
      inputId="faden-{ideaId ?? contributionIds[0]}"
      placeholder={t('thread.platzhalter')}
    />
  {/if}
</section>

{#if cardFrom}
  {#key cardFrom.id}<IdeaForm sourceMessage={cardFrom} onclose={() => (cardFrom = null)} oncreated={(id) => onopenidea?.(id)} />{/key}
{/if}

<style>
  .thread { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.75rem; margin-top: 1.5rem; min-width: 0; }
  h3 { display: flex; gap: 0.5rem; align-items: baseline; }
  .legacy { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
  .legacy li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.55rem; align-items: start; }
  .bubble { background: var(--paper); border: 1px solid var(--line); border-radius: 4px var(--radius) var(--radius) var(--radius); padding: 0.45rem 0.7rem; min-width: 0; }
  .bubble p { white-space: pre-wrap; overflow-wrap: anywhere; }
  .meta { display: flex; gap: 0.5rem; align-items: baseline; font-size: 0.85rem; }
</style>
