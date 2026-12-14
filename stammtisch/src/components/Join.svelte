<script lang="ts">
  import { ChevronDown } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { hinweis } from '../lib/aktionen/hinweis';
  import { t } from '../lib/i18n.svelte';
  import { store } from '../lib/store.svelte';
  import Stage from './stage/Stage.svelte';

  let inviteCode = $state('');
  let displayName = $state('');
  let moderatorCode = $state('');
  let showModerator = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  onMount(() => {
    const params = new URLSearchParams(location.search);
    const fromLink = params.get('einladung');
    if (fromLink) {
      inviteCode = fromLink;
      params.delete('einladung');
      const query = params.toString();
      history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
    }
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    error = await store.join(inviteCode.trim(), displayName.trim(), showModerator ? moderatorCode.trim() : '');
    busy = false;
  }
</script>

<main class="join">
  <div class="hero">
    <Stage focusY={0.42} />
    <div class="hero-fade"></div>
  </div>
  <section class="panel">
    <p class="overline">{t('app.titel')}</p>
    <h1>{t('join.titel')}</h1>
    {#if store.signedOutReason}
      <p class="error-text">{store.signedOutReason}</p>
    {/if}
    <form onsubmit={submit}>
      <label class="field">
        <span>{t('join.einladungscode')}</span>
        <input
          class="input code"
          name="einladungscode"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          required
          bind:value={inviteCode}
        />
      </label>
      <label class="field">
        <span>{t('join.name')}</span>
        <input class="input" name="name" autocomplete="nickname" minlength="2" maxlength="40" required bind:value={displayName} />
      </label>
      {#if showModerator}
        <label class="field">
          <span>{t('join.moderatorCode')}</span>
          <input class="input code" name="moderatorcode" autocomplete="off" spellcheck="false" bind:value={moderatorCode} />
        </label>
      {/if}
      <p class="hinweis-privat">{t('join.privat')}</p>
      {#if error}<p class="error-text" role="alert">{error}</p>{/if}
      <button class="btn btn-primary btn-block" type="submit" use:hinweis={t('join.platz.hinweis')} disabled={busy}>
        {busy ? t('join.momentBitte') : t('join.platz')}
      </button>
      {#if !showModerator}
        <button class="btn btn-quiet btn-small" type="button" use:hinweis={t('join.moderiere.hinweis')} onclick={() => (showModerator = true)}>
          {t('join.moderiere')} <ChevronDown size={16} />
        </button>
      {/if}
    </form>
  </section>
</main>

<style>
  .join {
    min-height: 100dvh;
    display: grid;
    grid-template-rows: minmax(46dvh, 1fr) auto;
  }
  .hero {
    position: relative;
    min-height: 46dvh;
  }
  .hero-fade {
    position: absolute;
    inset: auto 0 0 0;
    height: 72px;
    background: linear-gradient(180deg, transparent, var(--paper));
    pointer-events: none;
  }
  .panel {
    position: relative;
    margin-top: -40px;
    padding: 1.5rem 1.25rem calc(1.5rem + var(--safe-bottom));
    background: var(--paper);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    display: grid;
    gap: 0.9rem;
    max-width: 520px;
    width: 100%;
    justify-self: center;
  }
  .overline {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--accent-strong);
  }
  h1 { font-size: 1.6rem; }
  form { display: grid; gap: 0.9rem; margin-top: 0.25rem; }
  .hinweis-privat { margin-top: -0.2rem; font-size: 0.82rem; line-height: 1.4; color: var(--ink-soft); }
  .code { letter-spacing: 0.12em; font-weight: 600; text-transform: uppercase; }
  .btn-quiet { justify-self: center; }
  @media (min-width: 900px) {
    .join { grid-template-rows: none; grid-template-columns: 1.4fr 1fr; }
    .hero { min-height: 100dvh; }
    .hero-fade { inset: 0 0 0 auto; width: 90px; height: auto; background: linear-gradient(90deg, transparent, var(--paper)); }
    .panel { margin: 0; align-content: center; border-radius: 0; }
  }
</style>
