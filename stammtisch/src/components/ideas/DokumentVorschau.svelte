<script lang="ts">
  import { FileImage, FileText, FileType } from '@lucide/svelte';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Idea } from '../../lib/types';

  interface Props {
    idea: Idea;
    groesse?: 'karte' | 'netz' | 'blatt';
  }
  let { idea, groesse = 'karte' }: Props = $props();

  const attachment = $derived(store.view.data.attachments.find((entry) => entry.id === idea.attachment_id));
  const bild = $derived(store.previewImages[idea.id] ?? null);
  const art = $derived(attachment?.kind === 'pdf' ? 'PDF' : attachment?.kind === 'bild' ? t('dok.art.bild') : 'Text');
</script>

<div class="vorschau {groesse}" class:mit-bild={bild}>
  {#if bild}
    <img src={bild} alt={t('dok.vorschauVon', { titel: idea.title })} loading="lazy" decoding="async" draggable="false" />
  {:else if idea.preview_text}
    <p class="textanfang">{idea.preview_text}</p>
  {:else}
    <span class="symbol" aria-hidden="true">
      {#if attachment?.kind === 'bild'}
        <FileImage size={groesse === 'netz' ? 22 : 30} />
      {:else if attachment?.kind === 'pdf'}
        <FileType size={groesse === 'netz' ? 22 : 30} />
      {:else}
        <FileText size={groesse === 'netz' ? 22 : 30} />
      {/if}
      <span>{art}</span>
    </span>
  {/if}
</div>

<style>
  .vorschau { border: 1px solid var(--line); background: #fffdf9; border-radius: 10px; display: grid; position: relative; overflow: hidden; }
  .vorschau.karte { max-height: 200px; }
  .vorschau.netz { border-radius: 8px; height: 86px; }
  .vorschau.blatt { max-height: 60vh; }
  img { object-fit: cover; object-position: top center; width: 100%; height: 100%; display: block; }
  .karte img { max-height: 200px; }
  .blatt img { object-fit: contain; background: #fff; max-height: 60vh; }
  .textanfang { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--ink-soft); -webkit-line-clamp: 6; line-clamp: 6; -webkit-box-orient: vertical; margin: 0; padding: 0.7rem 0.8rem; font-size: 0.86rem; line-height: 1.45; display: -webkit-box; overflow: hidden; }
  .netz .textanfang { -webkit-line-clamp: 4; line-clamp: 4; padding: 0.35rem 0.45rem; font-size: 0.68rem; }
  .blatt .textanfang { -webkit-line-clamp: unset; line-clamp: unset; font-size: 0.95rem; }
  .symbol { color: var(--accent-strong); letter-spacing: 0.08em; text-transform: uppercase; place-items: center; gap: 0.2rem; padding: 1rem; font-size: 0.78rem; font-weight: 700; display: grid; }
  .netz .symbol { padding: 0.4rem; }
</style>
