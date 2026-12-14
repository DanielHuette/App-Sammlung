<script lang="ts">
  import { X } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { sprache, t } from '../../lib/i18n.svelte';
  import { MAX_TAGS, normalizeTags, tagColor } from '../../lib/tags';

  interface Props {
    tags: string[];
    suggestions: readonly string[];
    id: string;
  }
  let { tags = $bindable(), suggestions, id }: Props = $props();
  let draft = $state('');
  let focused = $state(false);
  const open = $derived(suggestions.filter((tag) => !tags.includes(tag) && tag.startsWith(draft.trim().replace(/^#/, '').toLocaleLowerCase(sprache.locale))).slice(0, 8));

  function add(raw: string): void {
    tags = normalizeTags([...tags, ...raw.split(/[,;]/)]);
    draft = '';
  }

  function onKeydown(event: KeyboardEvent): void {
    if ((event.key === 'Enter' || event.key === ',') && draft.trim()) {
      event.preventDefault();
      add(draft);
    } else if (event.key === 'Backspace' && !draft && tags.length > 0) {
      tags = tags.slice(0, -1);
    }
  }
</script>

<div class="field">
  <label for={id}><span>{t('tags.eingabe', { n: MAX_TAGS })}</span></label>
  <div class="box">
    {#each tags as tag (tag)}
      <span class="chip-tag" style="--tag:{tagColor(tag)}">
        #{tag}
        <button type="button" use:hinweis={t('tags.entfernen.hinweis')} aria-label={t('tags.entfernen', { tag })} onclick={() => (tags = tags.filter((entry) => entry !== tag))}><X size={14} /></button>
      </span>
    {/each}
    {#if tags.length < MAX_TAGS}
      <input
        {id}
        class="raw"
        placeholder={tags.length ? '' : t('tags.platzhalter')}
        autocomplete="off"
        autocapitalize="off"
        bind:value={draft}
        onkeydown={onKeydown}
        onfocus={() => (focused = true)}
        onblur={() => {
          focused = false;
          if (draft.trim()) add(draft);
        }}
      />
    {/if}
  </div>
  {#if focused && open.length > 0 && tags.length < MAX_TAGS}
    <div class="suggest" role="group" aria-label={t('tags.vorhanden')}>
      {#each open as tag (tag)}
        <button type="button" use:hinweis={t('tags.uebernehmen.hinweis')} style="--tag:{tagColor(tag)}" onmousedown={(event) => event.preventDefault()} onclick={() => add(tag)}>#{tag}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .field { display: grid; gap: 0.35rem; }
  label span { font-size: 0.85rem; font-weight: 600; color: var(--ink-soft); }
  .box {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    min-height: 46px;
    padding: 0.4rem 0.6rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--card-raised);
  }
  .box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 22%, transparent); }
  .raw { flex: 1; min-width: 8rem; border: 0; outline: none; background: transparent; font-size: 1rem; padding: 0.25rem 0; }
  .chip-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
    padding: 0.1rem 0.2rem 0.1rem 0.55rem;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.85rem;
    color: var(--tag);
    background: color-mix(in oklab, var(--tag) 12%, var(--card));
  }
  .chip-tag button { display: inline-grid; place-items: center; width: 28px; height: 28px; border: 0; background: transparent; color: inherit; border-radius: 999px; }
  .suggest { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .suggest button {
    min-height: 32px;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    border: 1px dashed color-mix(in oklab, var(--tag) 45%, var(--card));
    background: var(--card);
    color: var(--tag);
    font-weight: 600;
    font-size: 0.85rem;
  }
</style>
