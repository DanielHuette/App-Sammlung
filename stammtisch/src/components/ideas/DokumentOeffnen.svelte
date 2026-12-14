<script lang="ts">
  import { ExternalLink } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatBytes } from '../../lib/attachments';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Idea } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    idea: Idea;
    klein?: boolean;
  }
  let { idea, klein = false }: Props = $props();

  let laedt = $state(false);
  let fehler = $state<string | null>(null);
  let text = $state<string | null>(null);

  function portal(node: HTMLElement) {
    document.body.append(node);
    return { destroy: () => node.remove() };
  }

  const attachment = $derived(store.view.data.attachments.find((entry) => entry.id === idea.attachment_id));

  async function oeffnen(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (!attachment) return;
    fehler = null;
    laedt = true;
    let fenster: Window | null = null;
    try {
      if (attachment.kind === 'text') {
        text = await store.attachmentText(attachment.id);
      } else {
        fenster = window.open('', '_blank');
        const url = await store.attachmentUrl(attachment.id);
        if (fenster) {
          fenster.opener = null;
          fenster.location.href = url;
        } else {
          window.location.assign(url);
        }
      }
    } catch (error) {
      fenster?.close();
      fehler = (error as Error).message;
    } finally {
      laedt = false;
    }
  }
</script>

<button type="button" class="btn {klein ? 'btn-small' : ''}" disabled={laedt || !attachment?.uploaded_at} onclick={oeffnen} use:hinweis={t('dok.oeffnen.hinweis')}>
  <ExternalLink size={16} />
  {laedt ? t('allg.laedt') : t('dok.oeffnen')}
</button>
{#if fehler}
  <p class="error-text">{fehler}</p>
{/if}
{#if text !== null && attachment}
  <div use:portal>
    <Sheet title={attachment.file_name} onclose={() => (text = null)} wide>
      <p class="faint">{formatBytes(attachment.size_bytes)} · {t('allg.von', { name: store.memberName(attachment.author_id) })}</p>
      <pre class="inhalt">{text}</pre>
    </Sheet>
  </div>
{/if}

<style>
  .inhalt { white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-body); color: var(--ink); margin: 0.75rem 0 0; font-size: 0.98rem; line-height: 1.55; }
</style>
