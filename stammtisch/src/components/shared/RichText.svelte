<script lang="ts">
  import { segmentText } from '../../lib/mentions';
  import { store } from '../../lib/store.svelte';

  interface Props {
    text: string;
  }
  let { text }: Props = $props();
  const segments = $derived(segmentText(text, store.view.data.members));
</script>

<p class="rich">{#each segments as segment, index (index)}{#if segment.kind === 'link'}<a href={segment.href} target="_blank" rel="noopener noreferrer">{segment.text}</a>{:else if segment.kind === 'mention'}<span class="mention" class:me={segment.memberId === store.session?.memberId}>{segment.text}</span>{:else}{segment.text}{/if}{/each}</p>

<style>
  .rich { white-space: pre-wrap; overflow-wrap: anywhere; }
  a { color: var(--accent-strong); text-decoration-thickness: 1px; text-underline-offset: 2px; }
  .mention { font-weight: 700; color: var(--accent-strong); }
  .mention.me { background: var(--gold-soft); border-radius: 4px; padding: 0 0.15rem; }
</style>
