<script lang="ts">
  import { dayOf, formatDay } from '../../lib/format';
  import type { Message } from '../../lib/types';
  import MessageItem from './MessageItem.svelte';

  interface Props {
    messages: readonly Message[];
    showContext?: boolean;
    highlightId?: string | null;
    readonly?: boolean;
    onreply: (message: Message) => void;
    onedit: (message: Message) => void;
    onmakecard: (message: Message) => void;
    onopenidea?: (ideaId: string) => void;
    onopencontribution?: (contributionId: string) => void;
    onshowinchat?: (messageId: string) => void;
  }
  let { messages, showContext = false, highlightId = null, readonly = false, ...actions }: Props = $props();
</script>

<ol class="messages">
  {#each messages as message, index (message.id)}
    {#if index === 0 || dayOf(messages[index - 1]!.created_at) !== dayOf(message.created_at)}
      <li class="day" aria-hidden="true"><span class="flaeche">{formatDay(message.created_at)}</span></li>
    {/if}
    <li>
      <MessageItem {message} {showContext} {readonly} highlighted={message.id === highlightId} {...actions} />
    </li>
  {/each}
</ol>

<style>
  .messages { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.7rem; }
  .day { display: flex; justify-content: center; margin: 0.4rem 0 0.1rem; }
  .day span { padding: 0.15rem 0.7rem; border-radius: 999px; background: var(--paper-deep); color: var(--ink-soft); font-size: 0.75rem; font-weight: 700; }
</style>
