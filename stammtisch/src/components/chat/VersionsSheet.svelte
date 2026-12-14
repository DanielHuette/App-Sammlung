<script lang="ts">
  import { formatDateTime } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Message, MessageVersion } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    message: Message;
    onclose: () => void;
  }
  let { message, onclose }: Props = $props();
  let versions = $state<MessageVersion[] | null>(null);
  let error = $state<string | null>(null);

  $effect(() => {
    store.messageVersions(message.id).then((rows) => (versions = rows), (failure: Error) => (error = failure.message));
  });
</script>

<Sheet title={t('vers.titel')} {onclose}>
  <article class="version card current">
    <span class="faint">{t('vers.aktuell', { zeit: formatDateTime(message.edited_at ?? message.created_at) })}</span>
    <p>{message.body}</p>
  </article>
  {#each versions ?? [] as version (version.id)}
    <article class="version card">
      <span class="faint">{t('allg.fassung', { n: version.version, zeit: formatDateTime(version.changed_at) })}</span>
      <p>{version.body}</p>
    </article>
  {/each}
  {#if error}<p class="error-text">{error}</p>{/if}
</Sheet>

<style>
  .version { padding: 0.75rem; display: grid; gap: 0.3rem; margin-bottom: 0.6rem; background: var(--paper); }
  .version.current { background: var(--accent-wash); }
  p { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
