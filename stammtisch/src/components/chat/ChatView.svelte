<script lang="ts">
  import { tick } from 'svelte';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Message } from '../../lib/types';
  import IdeaForm from '../ideas/IdeaForm.svelte';
  import Composer from './Composer.svelte';
  import MessageList from './MessageList.svelte';

  interface Props {
    focusMessageId: string | null;
    onopenidea: (ideaId: string) => void;
    onopencontribution: (contributionId: string) => void;
  }
  let { focusMessageId = $bindable(), onopenidea, onopencontribution }: Props = $props();
  let replyTo = $state<Message | null>(null);
  let editing = $state<Message | null>(null);
  let cardFrom = $state<Message | null>(null);
  let highlightId = $state<string | null>(null);
  let lastCount = 0;

  const messages = $derived(
    store.view.data.messages.filter((message) => message.deleted_at === null).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  );

  $effect(() => {
    const count = messages.length;
    if (document.visibilityState === 'visible') store.markChatRead();
    if (count === lastCount) return;
    const nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 240;
    const first = lastCount === 0;
    lastCount = count;
    if ((first || nearBottom) && !focusMessageId) void tick().then(() => window.scrollTo({ top: document.body.scrollHeight }));
  });

  $effect(() => {
    const id = focusMessageId;
    if (!id) return;
    void tick().then(() => {
      const element = document.getElementById(`nachricht-${id}`);
      if (!element) return;
      element.scrollIntoView({ block: 'center' });
      highlightId = id;
      focusMessageId = null;
      setTimeout(() => (highlightId = null), 2500);
    });
  });
</script>

<section class="chat" aria-label={t('chat.gruppenchat')}>
  {#if messages.length === 0}
    <div class="empty">
      <h2>{t('chat.leer')}</h2>
      <p>{t('chat.leerText')}</p>
    </div>
  {:else}
    <MessageList
      {messages}
      showContext
      {highlightId}
      onreply={(message) => ((replyTo = message), (editing = null))}
      onedit={(message) => ((editing = message), (replyTo = null))}
      onmakecard={(message) => (cardFrom = message)}
      {onopenidea}
      {onopencontribution}
    />
  {/if}
</section>

<div class="dock flaeche">
  <Composer bind:replyTo bind:editing inputId="gruppenchat-eingabe" placeholder={t('chat.anAlle')} />
</div>

{#if cardFrom}
  {#key cardFrom.id}<IdeaForm sourceMessage={cardFrom} onclose={() => (cardFrom = null)} oncreated={(id) => onopenidea(id)} />{/key}
{/if}

<style>
  .chat { padding: 1rem 0 1.5rem; min-height: calc(100dvh - var(--safe-top) - var(--tabbar-height) - var(--safe-bottom) - 170px); }
  .empty { display: grid; gap: 0.5rem; margin-top: 1rem; }
  .dock {
    position: sticky;
    bottom: calc(var(--tabbar-height) + var(--safe-bottom));
    z-index: 12;
    margin: 0 -1rem;
    padding: 0.6rem 1rem 0.7rem;
    background: var(--paper);
    border-top: 1px solid var(--line);
  }
</style>
