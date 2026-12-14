<script lang="ts">
  import { ImagePlus, Trash2, Trophy } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t, tn } from '../../lib/i18n.svelte';
  import { prepareLogoImage } from '../../lib/image';
  import { store } from '../../lib/store.svelte';
  import { activeCandidates } from '../../lib/voting';
  import Sheet from '../shared/Sheet.svelte';
  import CandidateImage from './CandidateImage.svelte';

  interface Props {
    onclose: () => void;
  }
  let { onclose }: Props = $props();
  let name = $state('');
  let file = $state<File | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let tally = $state<Map<string, number>>(new Map());
  let voters = $state(0);
  let tie = $state<string[] | null>(null);

  const candidates = $derived(activeCandidates(store.view.data.candidates));
  const released = $derived(store.view.data.settings?.logo_results_released_at != null);

  async function loadTally(): Promise<void> {
    try {
      const result = await store.logoResults();
      voters = result.voters;
      tally = new Map(result.tally.map((entry) => [entry.candidate_id, entry.votes]));
    } catch (failure) {
      error = (failure as Error).message;
    }
  }

  $effect(() => {
    void candidates.length;
    void loadTally();
  });

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!file || !name.trim()) return;
    busy = true;
    error = null;
    try {
      const prepared = await prepareLogoImage(file);
      await store.addCandidate(name.trim(), prepared.dataUrl, prepared.accent);
      name = '';
      file = null;
      (event.target as HTMLFormElement).reset();
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }

  async function release(winnerId: string | null): Promise<void> {
    error = null;
    try {
      const result = await store.releaseResults(winnerId);
      if (result.status === 'tie') tie = result.candidates ?? [];
      else {
        tie = null;
        store.showToast(t('logo.freigegebenToast'));
      }
    } catch (failure) {
      error = (failure as Error).message;
    }
  }
</script>

<Sheet title={t('logo.titel')} {onclose} wide>
  <p class="muted">
    {released ? t('logo.freigegeben') : tn('logo.abgestimmt', voters)}
  </p>
  <ul class="grid">
    {#each candidates as candidate (candidate.id)}
      <li class="card candidate" class:winner={store.view.data.settings?.winning_logo_id === candidate.id} class:tied={tie?.includes(candidate.id)}>
        <CandidateImage {candidate} />
        <div class="line">
          <strong>{candidate.name}</strong>
          <span class="chip">{tn('stimmen', tally.get(candidate.id) ?? 0)}</span>
        </div>
        <div class="line">
          <span class="swatch" style="background:{candidate.accent_color}" title={t('logo.akzent', { farbe: candidate.accent_color })}></span>
          {#if tie?.includes(candidate.id)}
            <button class="btn btn-primary btn-small" type="button" use:hinweis={t('logo.gewinner.hinweis')} onclick={() => release(candidate.id)}><Trophy size={16} /> {t('logo.gewinner')}</button>
          {:else if !released && store.view.data.settings?.winning_logo_id !== candidate.id}
            <button class="icon-btn" type="button" use:hinweis={t('logo.entfernen.hinweis')} aria-label={t('logo.entfernen', { name: candidate.name })} onclick={() => store.deleteItem('logo', candidate.id)}><Trash2 size={18} /></button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>

  {#if tie}
    <p class="tie">{t('logo.gleichstand', { stimmen: tn('stimmen', tally.get(tie[0] ?? '') ?? 0) })}</p>
  {/if}

  {#if !released}
    <form class="add" onsubmit={add}>
      <h3>{t('logo.hinzufuegenTitel')}</h3>
      <label class="field">
        <span>{t('logo.name')}</span>
        <input class="input" maxlength="60" required bind:value={name} />
      </label>
      <label class="field">
        <span>{t('logo.bild')}</span>
        <input class="input" type="file" accept="image/*" required onchange={(event) => (file = (event.currentTarget as HTMLInputElement).files?.[0] ?? null)} />
      </label>
      <button class="btn btn-small" type="submit" use:hinweis={t('logo.hinzufuegen.hinweis')} disabled={busy || !file || !name.trim()}><ImagePlus size={16} /> {busy ? t('logo.wirdVorbereitet') : t('logo.hinzufuegen')}</button>
    </form>
  {/if}
  {#if error}<p class="error-text" role="alert">{error}</p>{/if}

  {#snippet footer()}
    {#if !released}
      <button class="btn btn-primary btn-block" type="button" disabled={voters === 0} onclick={() => release(null)}>{t('logo.freigeben')}</button>
    {:else}
      <button class="btn btn-block" type="button" onclick={onclose}>{t('allg.schliessen')}</button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .grid { list-style: none; margin: 1rem 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr)); gap: 0.75rem; }
  .candidate { padding: 0.5rem; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.5rem; min-width: 0; }
  .candidate.winner { border-color: var(--gold); box-shadow: 0 0 0 3px var(--gold-soft); }
  .candidate.tied { border-color: var(--accent); }
  .line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem; min-height: 36px; min-width: 0; }
  .line strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .swatch { width: 22px; height: 22px; border-radius: 6px; border: 1px solid var(--line-strong); }
  .tie { font-weight: 600; color: var(--accent-strong); }
  .add { display: grid; gap: 0.75rem; justify-items: start; padding-top: 1rem; border-top: 1px solid var(--line); }
  .add .field { width: 100%; }
</style>
