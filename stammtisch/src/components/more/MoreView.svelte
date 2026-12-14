<script lang="ts">
  import { CircleQuestionMark, Crown, LogOut, Share2, Trash2, Vote } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { erklaerung } from '../../lib/erklaerung.svelte';
  import { t } from '../../lib/i18n.svelte';
  import { isModerator } from '../../lib/permissions';
  import { store } from '../../lib/store.svelte';
  import { needsToVote } from '../../lib/voting';
  import SprachWahl from '../shared/SprachWahl.svelte';
  import CandidateImage from './CandidateImage.svelte';
  import ExportSection from './ExportSection.svelte';
  import LogoAdmin from './LogoAdmin.svelte';
  import NotificationSettings from './NotificationSettings.svelte';
  import Trash from './Trash.svelte';

  interface Props {
    onvote: () => void;
  }
  let { onvote }: Props = $props();

  let name = $state(store.me?.display_name ?? '');
  let title = $state(store.view.data.settings?.project_title ?? t('app.unserProjekt'));
  let inviteCode = $state('');
  let moderatorCode = $state('');
  let message = $state<{ text: string; error: boolean } | null>(null);
  let showTrash = $state(false);
  let showLogoAdmin = $state(false);

  const mod = $derived(isModerator(store.actor));
  const settings = $derived(store.view.data.settings);
  const mustVote = $derived(needsToVote(settings, store.view.data.candidates, store.view.data.myVotes));
  const inviteLink = $derived(`${location.origin}${location.pathname}${inviteCode.trim() ? `?einladung=${encodeURIComponent(inviteCode.trim())}` : ''}`);

  async function run(action: () => Promise<unknown>, success: string): Promise<void> {
    message = null;
    try {
      await action();
      message = { text: success, error: false };
    } catch (error) {
      message = { text: (error as Error).message, error: true };
    }
  }

  async function share(): Promise<void> {
    const text = inviteCode.trim()
      ? t('more.einladungMitCode', { code: inviteCode.trim() })
      : t('more.einladungOhneCode');
    try {
      if (navigator.share) await navigator.share({ title: t('app.titel'), text, url: inviteLink });
      else {
        await navigator.clipboard.writeText(`${text}\n${inviteLink}`);
        store.showToast(t('more.kopiert'));
      }
    } catch (error) {
      if ((error as DOMException).name !== 'AbortError') store.showToast(t('more.teilenNicht'));
    }
  }
</script>

<div class="more">
  <section class="card block">
    <h2>Du</h2>
    <form onsubmit={(event) => { event.preventDefault(); void run(() => store.rename(name.trim()), t('more.nameGespeichert')); }}>
      <label class="field">
        <span>{t('more.nameAmTisch')}</span>
        <input class="input" minlength="2" maxlength="40" bind:value={name} />
      </label>
      <button class="btn btn-small" type="submit" use:hinweis={t('more.name.hinweis')} disabled={name.trim() === store.me?.display_name}>{t('allg.speichern')}</button>
    </form>
    <p class="faint">{mod ? t('more.duModerierst') : t('more.teilnehmer')} · {t('more.amTisch', { n: store.view.data.members.length })}</p>
  </section>

  <button class="card block hilfe tippbar" type="button" use:hinweis={t('more.hilfe.hinweis')} onclick={() => erklaerung.oeffnen()}>
    <CircleQuestionMark size={22} />
    <span><strong>{t('more.soGehts')}</strong><small>{t('more.soGehtsText')}</small></span>
  </button>

  <section class="card block" aria-labelledby="sprache-titel">
    <h2 id="sprache-titel">{t('sprache.titel')}</h2>
    <SprachWahl />
    <p class="faint">{t('sprache.text')}</p>
  </section>

  <NotificationSettings />

  <section class="card block">
    <h2>{t('more.logo')}</h2>
    {#if store.winningLogo}
      <div class="winner">
        <CandidateImage candidate={store.winningLogo} />
        <p>{t('more.gewaehlt')} <strong>{store.winningLogo.name}</strong></p>
      </div>
    {:else if mustVote}
      <p>{t('more.abstimmungLaeuft')}</p>
      <button class="btn btn-primary btn-small" type="button" use:hinweis={t('more.abstimmen.hinweis')} onclick={onvote}><Vote size={16} /> {t('more.abstimmen')}</button>
    {:else if store.view.data.myVotes.length > 0}
      <p class="muted">{t('more.abgegeben')}</p>
    {:else}
      <p class="muted">{t('more.abstimmungBeginnt')}</p>
    {/if}
    {#if mod}
      <button class="btn btn-small" type="button" onclick={() => (showLogoAdmin = true)}>{t('more.verwalten')}</button>
    {/if}
  </section>

  <section class="card block">
    <h2>{t('more.einladen')}</h2>
    {#if mod}
      <label class="field">
        <span>{t('more.codeLink')}</span>
        <input class="input code" autocomplete="off" placeholder={t('more.codePlatzhalter')} bind:value={inviteCode} />
        <small>{t('more.codeVerschluesselt')}</small>
      </label>
      <div class="row">
        <button class="btn btn-small" type="button" use:hinweis={t('more.neuerCode.hinweis')} disabled={inviteCode.trim().length < 6}
          onclick={() => run(() => store.setInviteCode(inviteCode.trim()), t('more.neuerCodeToast'))}>{t('more.neuerCode')}</button>
        <button class="btn btn-primary btn-small" type="button" use:hinweis={t('more.teilen.hinweis')} onclick={share}><Share2 size={16} /> {t('more.teilen')}</button>
      </div>
    {:else}
      <p class="muted">{t('more.teileLink')}</p>
      <button class="btn btn-primary btn-small" type="button" use:hinweis={t('more.link.hinweis')} onclick={share}><Share2 size={16} /> {t('more.link')}</button>
    {/if}
  </section>

  <ExportSection />

  {#if mod}
    <section class="card block">
      <h2>{t('more.projekt')}</h2>
      <form onsubmit={(event) => { event.preventDefault(); void run(() => store.setProjectTitle(title.trim()), t('more.projektGespeichert')); }}>
        <label class="field">
          <span>{t('more.projekttitel')}</span>
          <input class="input" maxlength="80" required bind:value={title} />
        </label>
        <button class="btn btn-small" type="submit" use:hinweis={t('more.projekt.hinweis')} disabled={!title.trim() || title.trim() === settings?.project_title}>{t('allg.speichern')}</button>
      </form>
      <button class="btn btn-small" type="button" use:hinweis={t('more.papierkorb.hinweis')} onclick={() => (showTrash = true)}><Trash2 size={16} /> {t('more.papierkorb')}</button>
    </section>
  {:else}
    <details class="card block">
      <summary><Crown size={16} /> {t('more.moderation')}</summary>
      <form onsubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const problem = await store.claimModerator(moderatorCode.trim());
          if (problem) throw new Error(problem);
        }, t('more.moderierstJetzt'));
      }}>
        <label class="field">
          <span>{t('join.moderatorCode')}</span>
          <input class="input code" autocomplete="off" bind:value={moderatorCode} />
        </label>
        <button class="btn btn-small" type="submit" use:hinweis={t('more.bestaetigen.hinweis')} disabled={!moderatorCode.trim()}>{t('more.bestaetigen')}</button>
      </form>
    </details>
  {/if}

  {#if message}<p class:error-text={message.error} class:muted={!message.error} role="status">{message.text}</p>{/if}

  <button class="btn btn-quiet signout" type="button" use:hinweis={t('more.abmelden.hinweis')} onclick={() => store.signOut()}><LogOut size={18} /> {t('more.abmelden')}</button>
</div>

{#if showTrash}<Trash onclose={() => (showTrash = false)} />{/if}
{#if showLogoAdmin}<LogoAdmin onclose={() => (showLogoAdmin = false)} />{/if}

<style>
  .more { display: grid; gap: 0.9rem; margin-top: 1rem; }
  .block { padding: 1.1rem; display: grid; gap: 0.75rem; }
  .block h2 { font-size: 1.15rem; }
  form { display: grid; gap: 0.6rem; justify-items: start; }
  form .field { width: 100%; }
  .row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .code { letter-spacing: 0.1em; text-transform: uppercase; font-weight: 600; }
  .winner { display: grid; gap: 0.5rem; max-width: 320px; }
  summary { cursor: pointer; font-weight: 600; display: inline-flex; gap: 0.4rem; align-items: center; }
  details[open] summary { margin-bottom: 0.5rem; }
  .hilfe { display: flex; align-items: center; gap: 0.8rem; width: 100%; text-align: left; color: var(--accent-strong); }
  .hilfe span { display: grid; gap: 0.1rem; }
  .hilfe strong { font-size: 1.05rem; color: var(--ink); }
  .hilfe small { font-size: 0.86rem; color: var(--ink-soft); }
  .signout { justify-self: center; margin-top: 0.5rem; }
</style>
