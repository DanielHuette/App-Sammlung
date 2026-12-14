<script lang="ts">
  import { FileText, Mic } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatBytes } from '../../lib/attachments';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Attachment } from '../../lib/types';

  interface Props {
    attachment: Attachment;
  }
  let { attachment }: Props = $props();
  let url = $state<string | null>(null);
  let error = $state<string | null>(null);

  async function load(): Promise<void> {
    error = null;
    try {
      url = await store.attachmentUrl(attachment.id);
    } catch (failure) {
      error = (failure as Error).message;
    }
  }

  $effect(() => {
    if (attachment.kind !== 'pdf' && attachment.uploaded_at && !url) void load();
  });

  async function openPdf(): Promise<void> {
    await load();
    if (url) window.open(url, '_blank', 'noopener');
  }
</script>

<div class="attachment">
  {#if !attachment.uploaded_at}
    <p class="faint">{t('att.hochladen')}</p>
  {:else if attachment.kind === 'bild'}
    {#if url}<a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={attachment.file_name} loading="lazy" /></a>{:else}<div class="placeholder"></div>{/if}
  {:else if attachment.kind === 'audio'}
    <div class="audio">
      <Mic size={16} />
      {#if url}<audio controls preload="metadata" src={url}></audio>{:else}<span class="faint">{t('allg.laedt')}</span>{/if}
    </div>
  {:else}
    <button class="btn btn-small" type="button" use:hinweis={t('att.pdf.hinweis')} onclick={openPdf}><FileText size={16} /> {attachment.file_name} · {formatBytes(attachment.size_bytes)}</button>
  {/if}
  {#if error}<p class="error-text">{error}</p>{/if}
</div>

<style>
  .attachment { margin-top: 0.4rem; }
  img { display: block; max-width: min(100%, 320px); max-height: 320px; border-radius: var(--radius-sm); border: 1px solid var(--line); }
  .placeholder { width: 220px; height: 140px; border-radius: var(--radius-sm); background: var(--paper-deep); }
  .audio { display: flex; align-items: center; gap: 0.4rem; color: var(--accent-strong); }
  audio { height: 40px; max-width: 260px; border-radius: 999px; }
  audio::-webkit-media-controls-panel { background: var(--accent-tint); }
</style>
