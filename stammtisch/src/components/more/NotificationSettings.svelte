<script lang="ts">
  import { Bell, BellOff, Share } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t, tn } from '../../lib/i18n.svelte';
  import type { PushSituation } from '../../lib/push';
  import { store } from '../../lib/store.svelte';

  let situation = $state<PushSituation | null>(null);
  let devices = $state(0);
  let busy = $state(false);
  let message = $state<{ text: string; error: boolean } | null>(null);

  async function refresh(): Promise<void> {
    const state = await store.pushState();
    situation = state.situation;
    devices = state.devices;
  }

  $effect(() => {
    void refresh();
  });

  async function run(action: () => Promise<void>, success: string): Promise<void> {
    busy = true;
    message = null;
    try {
      await action();
      message = { text: success, error: false };
    } catch (error) {
      message = { text: (error as Error).message, error: true };
    } finally {
      busy = false;
      await refresh();
    }
  }
</script>

<section class="card block" aria-labelledby="push-titel">
  <h2 id="push-titel">{t('push.titel')}</h2>
  {#if situation === null}
    <p class="faint">{t('push.pruefen')}</p>
  {:else if situation === 'nicht-eingerichtet'}
    <p class="muted">{t('push.nichtEingerichtet')}</p>
  {:else if situation === 'iphone-installieren'}
    <p>{t('push.iphone')}</p>
    <ol class="steps">
      <li>{t('push.schritt1.vor')} <Share size={15} aria-label={t('push.teilen')} /> {@html t('push.schritt1.nach')}</li>
      <li>{@html t('push.schritt2')}</li>
      <li>{t('push.schritt3')}</li>
    </ol>
    <p class="faint">{t('push.ios')}</p>
  {:else if situation === 'nicht-unterstuetzt'}
    <p class="muted">{t('push.nichtUnterstuetzt')}</p>
  {:else if situation === 'abgelehnt'}
    <p class="muted">{t('push.abgelehnt')}</p>
  {:else}
    <p class="muted">{situation === 'aktiv' ? t('push.aktivText') : t('push.inaktivText')}</p>
    {#if situation === 'aktiv'}
      <button class="btn btn-small" type="button" use:hinweis={t('push.aus.hinweis')} disabled={busy} onclick={() => run(() => store.disablePush(), t('push.ausToast'))}><BellOff size={16} /> {t('push.aus')}</button>
    {:else}
      <button class="btn btn-primary btn-small" type="button" use:hinweis={t('push.an.hinweis')} disabled={busy} onclick={() => run(() => store.enablePush(), t('push.anToast'))}><Bell size={16} /> {t('push.an')}</button>
    {/if}
    <label class="toggle">
      <input type="checkbox" checked={store.me?.notify_chat_all ?? false} disabled={busy}
        onchange={(event) => run(() => store.setNotifyChatAll((event.currentTarget as HTMLInputElement).checked), t('allg.gespeichert'))} />
      <span>{t('push.jedeNachricht')}</span>
    </label>
    {#if devices > 0}<p class="faint">{tn('push.geraete', devices)}</p>{/if}
  {/if}
  {#if message}<p class:error-text={message.error} class:muted={!message.error} role="status">{message.text}</p>{/if}
</section>

<style>
  .block { padding: 1.1rem; display: grid; gap: 0.75rem; }
  .block h2 { font-size: 1.15rem; }
  .steps { margin: 0; padding-left: 1.2rem; display: grid; gap: 0.35rem; }
  .steps :global(svg) { vertical-align: -2px; }
  .btn { justify-self: start; }
  .toggle { display: flex; gap: 0.6rem; align-items: center; min-height: 44px; font-weight: 600; }
  .toggle input { width: 22px; height: 22px; accent-color: var(--accent); }
</style>
