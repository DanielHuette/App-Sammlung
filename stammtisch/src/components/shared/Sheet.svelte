<script lang="ts">
  import { X } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import { nextSheetLayer, pushSheet } from './sheet-history';

  interface Props {
    title: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
    wide?: boolean;
  }
  let { title, onclose, children, footer, wide = false }: Props = $props();
  let panel: HTMLDivElement;
  const id = crypto.randomUUID();
  const layer = nextSheetLayer();

  $effect(() => {
    const release = pushSheet(id, () => onclose());
    panel.focus();
    return release;
  });

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="backdrop" style="z-index:{layer}" transition:fade={{ duration: 160 }} onclick={onclose} role="presentation"></div>
<div
  class="panel"
  style="z-index:{layer + 1}"
  class:wide
  bind:this={panel}
  role="dialog"
  aria-modal="true"
  aria-label={title}
  tabindex="-1"
  transition:fly={{ y: 40, duration: 220 }}
>
  <header>
    <h2>{title}</h2>
    <button class="icon-btn" type="button" use:hinweis={t('sheet.schliessen.hinweis')} onclick={onclose} aria-label={t('allg.schliessen')}><X size={22} /></button>
  </header>
  <div class="content">
    {@render children()}
  </div>
  {#if footer}
    <footer>{@render footer()}</footer>
  {/if}
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgb(74 46 22 / 0.32);
  }
  .panel {
    position: fixed;
    z-index: 41;
    left: 0;
    right: 0;
    bottom: 0;
    max-height: calc(100dvh - var(--safe-top) - 24px);
    display: flex;
    flex-direction: column;
    background: var(--card);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    box-shadow: var(--shadow-lg);
    outline: none;
  }
  @media (min-width: 720px) {
    .panel {
      left: 50%;
      right: auto;
      bottom: auto;
      top: 50%;
      width: min(560px, calc(100vw - 48px));
      transform: translate(-50%, -50%);
      border-radius: var(--radius-lg);
    }
    .panel.wide { width: min(760px, calc(100vw - 48px)); }
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 1rem 0.75rem 0.5rem 1.25rem;
    border-bottom: 1px solid var(--line);
  }
  header h2 { font-size: 1.2rem; }
  .content {
    overflow-y: auto;
    padding: 1rem 1.25rem 1.25rem;
    overscroll-behavior: contain;
  }
  footer {
    padding: 0.75rem 1.25rem calc(0.75rem + var(--safe-bottom));
    border-top: 1px solid var(--line);
    background: var(--card-raised);
  }
  @media (max-width: 719px) {
    .content:last-child { padding-bottom: calc(1.25rem + var(--safe-bottom)); }
  }
</style>
