<script lang="ts">
  import { findUrls } from '../../lib/mentions';
  import { store } from '../../lib/store.svelte';

  interface Props {
    text: string;
  }
  let { text }: Props = $props();
  const url = $derived(findUrls(text)[0] ?? null);
  const preview = $derived(url ? (store.view.data.linkPreviews.find((entry) => entry.url === url || entry.url === `${url}/`) ?? null) : null);

  $effect(() => {
    if (url && !preview && store.online) void store.requestLinkPreview(url);
  });
</script>

{#if url && preview && preview.status === 'ok' && (preview.title || preview.description)}
  <a class="preview" href={url} target="_blank" rel="noopener noreferrer">
    {#if preview.image_url}<img src={preview.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" onerror={(event) => ((event.currentTarget as HTMLImageElement).style.display = 'none')} />{/if}
    <span class="text">
      {#if preview.site_name}<span class="site">{preview.site_name}</span>{/if}
      {#if preview.title}<strong>{preview.title}</strong>{/if}
      {#if preview.description}<span class="description">{preview.description}</span>{/if}
    </span>
  </a>
{/if}

<style>
  .preview {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.6rem;
    margin-top: 0.4rem;
    padding: 0.5rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--card-raised);
    color: var(--ink);
    text-decoration: none;
    max-width: 420px;
  }
  img { width: 64px; height: 64px; object-fit: cover; border-radius: 8px; background: var(--paper-deep); }
  .text { display: grid; gap: 0.1rem; min-width: 0; }
  .site { font-size: 0.72rem; color: var(--ink-faint); font-weight: 600; }
  strong { font-size: 0.9rem; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .description { font-size: 0.8rem; color: var(--ink-soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
