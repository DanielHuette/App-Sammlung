<script lang="ts">
  import { ArrowDown, ArrowUpDown } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import { matchesSearch, visibleIdeas } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import type { Idea } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    from: Idea;
    onclose: () => void;
  }
  let { from, onclose }: Props = $props();
  let targetId = $state<string | null>(null);
  let label = $state('');
  let reversed = $state(false);
  let query = $state('');

  const options = $derived(visibleIdeas(store.view.data.ideas).filter((idea) => idea.id !== from.id && matchesSearch(idea, query)));
  const target = $derived(store.view.data.ideas.find((idea) => idea.id === targetId));

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!targetId) return;
    if (reversed) store.createLink(targetId, from.id, label.trim());
    else store.createLink(from.id, targetId, label.trim());
    onclose();
  }
</script>

<Sheet title={t('link.titel')} {onclose}>
  <form id="link-form" onsubmit={submit}>
    <div class="direction card">
      <span class="end">{reversed ? (target?.title ?? t('link.andere')) : from.title}</span>
      <span class="arrow"><ArrowDown size={18} /> {label.trim() || t('link.haengt')}</span>
      <span class="end">{reversed ? from.title : (target?.title ?? t('link.andere'))}</span>
      <button class="btn btn-small" type="button" use:hinweis={t('link.umkehren.hinweis')} onclick={() => (reversed = !reversed)}><ArrowUpDown size={16} /> {t('link.umkehren')}</button>
    </div>
    <label class="field">
      <span>{t('link.beschriftungOpt')}</span>
      <input class="input" name="beschriftung" maxlength="60" placeholder={t('link.platzhalter')} bind:value={label} />
    </label>
    <fieldset class="field">
      <legend>{t('link.welche')}</legend>
      <input class="input" type="search" placeholder={t('link.suchen')} aria-label={t('link.suchenLabel')} bind:value={query} />
      <div class="options">
        {#each options as option (option.id)}
          <label class="option" class:chosen={option.id === targetId}>
            <input type="radio" name="ziel" value={option.id} bind:group={targetId} />
            <span>{option.title}</span>
          </label>
        {:else}
          <p class="faint">{t('link.keine')}</p>
        {/each}
      </div>
    </fieldset>
  </form>
  {#snippet footer()}
    <button class="btn btn-primary btn-block" type="submit" form="link-form" disabled={!targetId}>{t('link.anlegen')}</button>
  {/snippet}
</Sheet>

<style>
  form { display: grid; gap: 1rem; }
  .direction { display: grid; gap: 0.4rem; justify-items: center; padding: 0.9rem; text-align: center; background: var(--accent-wash); }
  .end { font-family: var(--font-display); font-weight: 600; }
  .arrow { display: inline-flex; align-items: center; gap: 0.3rem; color: var(--accent-strong); font-size: 0.85rem; font-weight: 600; }
  fieldset { border: 0; padding: 0; margin: 0; }
  legend { font-size: 0.85rem; font-weight: 600; color: var(--ink-soft); margin-bottom: 0.35rem; }
  .options { display: grid; gap: 0.4rem; max-height: 38dvh; overflow-y: auto; margin-top: 0.5rem; }
  .option {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--card-raised);
  }
  .option.chosen { border-color: var(--accent); background: var(--accent-tint); }
  .option input { accent-color: var(--accent); width: 18px; height: 18px; }
</style>
