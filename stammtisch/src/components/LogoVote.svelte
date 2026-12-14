<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { hinweis } from '../lib/aktionen/hinweis';
  import { t } from '../lib/i18n.svelte';
  import { store } from '../lib/store.svelte';
  import { activeCandidates, isCompletePick, PICKS_PER_MEMBER, togglePick } from '../lib/voting';
  import CandidateImage from './more/CandidateImage.svelte';

  interface Props {
    onlater: () => void;
  }
  let { onlater }: Props = $props();
  let picks = $state<string[]>([]);
  let busy = $state(false);
  let error = $state<string | null>(null);
  const candidates = $derived(activeCandidates(store.view.data.candidates));

  async function submit(): Promise<void> {
    busy = true;
    error = null;
    try {
      await store.castVotes(picks);
      store.showToast(t('vote.danke'));
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="vote">
  <header>
    <p class="overline">{t('vote.willkommen', { name: store.me?.display_name ?? '' })}</p>
    <h1>{t('vote.titel')}</h1>
    <p class="muted">{t('vote.text', { n: PICKS_PER_MEMBER })}</p>
  </header>
  <ul class="grid">
    {#each candidates as candidate (candidate.id)}
      {@const rank = picks.indexOf(candidate.id)}
      <li>
        <button
          type="button"
          class="candidate card"
          class:picked={rank !== -1}
          aria-pressed={rank !== -1}
          onclick={() => (picks = togglePick(picks, candidate.id))}
        >
          <CandidateImage {candidate} />
          <span class="name">{candidate.name}</span>
          {#if rank !== -1}<span class="badge" aria-label={t('vote.wahl', { n: rank + 1 })}><Check size={14} /> {rank + 1}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
  <footer>
    {#if error}<p class="error-text" role="alert">{error}</p>{/if}
    <button class="btn btn-primary btn-block" type="button" disabled={!isCompletePick(picks) || busy} onclick={submit}>
      {picks.length < PICKS_PER_MEMBER ? t('vote.nochWaehlen', { n: PICKS_PER_MEMBER - picks.length }) : busy ? t('allg.wirdGesendet') : t('vote.abgeben')}
    </button>
    <button class="btn btn-quiet btn-small" type="button" use:hinweis={t('vote.spaeter.hinweis')} onclick={onlater}>{t('vote.spaeter')}</button>
  </footer>
</main>

<style>
  .vote {
    max-width: 720px;
    margin: 0 auto;
    padding: calc(1.5rem + var(--safe-top)) 1rem calc(8rem + var(--safe-bottom));
  }
  header { display: grid; gap: 0.6rem; margin-bottom: 1.25rem; }
  .overline { font-size: 0.78rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent-strong); }
  .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr)); gap: 0.75rem; }
  .candidate {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem 0.5rem 0.75rem;
    text-align: left;
    transition: transform 140ms ease, box-shadow 160ms ease, border-color 160ms ease;
  }
  .candidate:active { transform: scale(0.98); }
  .candidate.picked { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 30%, transparent), var(--shadow); }
  .name { font-weight: 600; padding: 0 0.25rem; }
  .badge {
    position: absolute;
    top: 0.9rem;
    right: 0.9rem;
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    background: var(--accent);
    color: #fffaf1;
    font-weight: 700;
    font-size: 0.85rem;
  }
  footer {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    gap: 0.25rem;
    justify-items: center;
    padding: 0.9rem 1rem calc(0.9rem + var(--safe-bottom));
    background: linear-gradient(180deg, transparent, var(--paper) 30%);
  }
  footer .btn-block { max-width: 520px; }
</style>
