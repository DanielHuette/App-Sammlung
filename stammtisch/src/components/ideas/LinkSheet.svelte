<script lang="ts">
  import { ArrowDown } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { linkLabel, t } from '../../lib/i18n.svelte';
  import { canDelete, canEdit } from '../../lib/permissions';
  import { store } from '../../lib/store.svelte';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    linkId: string;
    onclose: () => void;
  }
  let { linkId, onclose }: Props = $props();
  const link = $derived(store.view.data.links.find((item) => item.id === linkId));
  const title = (id: string | undefined) => store.view.data.ideas.find((idea) => idea.id === id)?.title ?? '…';
  let label = $state('');
  $effect(() => {
    label = link?.label ?? '';
  });

  function save(event: SubmitEvent): void {
    event.preventDefault();
    if (link) store.renameLink(link.id, label.trim());
    onclose();
  }

  function remove(): void {
    if (link) store.deleteItem('link', link.id);
    onclose();
  }
</script>

<Sheet title={t('lsheet.titel')} {onclose}>
  {#if link}
    <div class="direction card">
      <span class="end">{title(link.source_id)}</span>
      <span class="arrow"><ArrowDown size={18} /> {linkLabel(link.label) || t('link.haengt')}</span>
      <span class="end">{title(link.target_id)}</span>
    </div>
    <p class="faint by">{t('lsheet.angelegt', { name: store.memberName(link.author_id) })}</p>
    {#if canEdit(link, store.actor)}
      <form onsubmit={save}>
        <label class="field">
          <span>{t('lsheet.beschriftung')}</span>
          <input class="input" maxlength="60" bind:value={label} />
        </label>
        <button class="btn btn-primary" type="submit" use:hinweis={t('lsheet.speichern.hinweis')}>{t('allg.speichern')}</button>
      </form>
    {/if}
    {#if canDelete(link, store.actor)}
      <button class="btn btn-danger btn-small remove" type="button" use:hinweis={t('lsheet.entfernen.hinweis')} onclick={remove}>{t('lsheet.entfernen')}</button>
    {/if}
  {:else}
    <p class="muted">{t('lsheet.weg')}</p>
  {/if}
</Sheet>

<style>
  .direction { display: grid; gap: 0.4rem; justify-items: center; padding: 0.9rem; text-align: center; background: var(--accent-wash); }
  .end { font-family: var(--font-display); font-weight: 600; }
  .arrow { display: inline-flex; align-items: center; gap: 0.3rem; color: var(--accent-strong); font-size: 0.85rem; font-weight: 600; }
  .by { margin: 0.6rem 0 1rem; }
  form { display: grid; gap: 0.75rem; margin-bottom: 1rem; }
  .remove { margin-top: 0.5rem; }
</style>
