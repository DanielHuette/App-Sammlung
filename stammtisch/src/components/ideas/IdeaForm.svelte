<script lang="ts">
  import { GitBranch, MessageSquare } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { escapeHtml, t } from '../../lib/i18n.svelte';
  import { spiralPosition, positionOf, visibleIdeas } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { collectTags } from '../../lib/tags';
  import type { Idea, Message } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';
  import TagInput from '../shared/TagInput.svelte';

  interface Props {
    idea?: Idea;
    parent?: Idea;
    sourceMessage?: Message;
    onclose: () => void;
    oncreated?: (ideaId: string) => void;
  }
  let { idea, parent, sourceMessage, onclose, oncreated }: Props = $props();
  const initial = untrack(() => {
    const fromMessage = sourceMessage?.body.trim() ?? '';
    const firstLine = fromMessage.split('\n')[0] ?? '';
    return {
      title: idea?.title ?? (sourceMessage ? firstLine.slice(0, 120) : ''),
      body: idea?.body ?? (sourceMessage && fromMessage !== firstLine ? fromMessage : ''),
      tags: idea?.tags ?? parent?.tags ?? [],
    };
  });
  let title = $state(initial.title);
  let body = $state(initial.body);
  let tags = $state<string[]>([...initial.tags]);
  const suggestions = $derived(collectTags([...store.view.data.ideas, ...store.view.data.contributions]).map((entry) => entry.tag));

  function placeFor(parentIdea: Idea | undefined): { x: number; y: number } {
    const data = store.view.data;
    if (!parentIdea) return spiralPosition(data.ideas.length);
    const base = positionOf(data.positions, data.ideas, parentIdea);
    const siblings = data.ideas.filter((entry) => entry.parent_id === parentIdea.id).length;
    return { x: Math.round(base.x + (siblings - 0.5) * 230), y: Math.round(base.y + 190) };
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    if (idea) {
      store.updateIdea(idea.id, cleanTitle, idea.kind === 'dokument' ? idea.body : body.trim(), idea.version, tags);
    } else {
      const id = store.createIdea(cleanTitle, body.trim(), {
        position: placeFor(parent), parentId: parent?.id ?? null, tags, sourceMessageId: sourceMessage?.id ?? null,
      });
      oncreated?.(id);
    }
    onclose();
  }
  const isNew = $derived(!idea);
  const used = $derived(visibleIdeas(store.view.data.ideas).length);
  const isDocument = $derived(idea?.kind === 'dokument');
  const sheetTitle = $derived(
    isDocument
      ? t('iform.titelAendern')
      : idea
        ? t('iform.bearbeiten')
        : parent
          ? t('iform.weiterentwickeln')
          : sourceMessage
            ? t('iform.ausChat')
            : t('iform.neu'),
  );
</script>

<Sheet title={sheetTitle} {onclose}>
  <form id="idea-form" onsubmit={submit}>
    {#if parent}
      <p class="origin"><GitBranch size={16} /> <span>{@html t('iform.bautAuf', { titel: escapeHtml(parent.title) })}</span></p>
    {/if}
    {#if sourceMessage}
      <p class="origin"><MessageSquare size={16} /> <span>{@html t('iform.ausNachricht', { name: escapeHtml(store.memberName(sourceMessage.author_id)) })}</span></p>
    {/if}
    <label class="field">
      <span>{t('allg.titel')}</span>
      <input class="input" name="titel" maxlength="120" required placeholder={t('iform.titelPlatzhalter')} bind:value={title} />
    </label>
    {#if isDocument}
      <p class="faint">{t('iform.dateiBleibt')}</p>
    {:else}
      <label class="field">
        <span>{t('iform.gedanke')}</span>
        <textarea class="input" name="text" maxlength="4000" rows="6" placeholder={t('iform.gedankePlatzhalter')} bind:value={body}></textarea>
        <small>{body.length} / 4000</small>
      </label>
    {/if}
    <TagInput bind:tags {suggestions} id="karte-schlagwoerter" />
    {#if isNew && used > 0 && !parent}<p class="faint">{t('iform.erscheint')}</p>{/if}
  </form>
  {#snippet footer()}
    <button class="btn btn-primary btn-block" type="submit" form="idea-form" use:hinweis={t('iform.hinlegen.hinweis')} disabled={!title.trim()}>
      {isNew ? t('iform.hinlegen') : t('allg.aenderungSpeichern')}
    </button>
  {/snippet}
</Sheet>

<style>
  form { display: grid; gap: 1rem; }
  .origin { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.6rem 0.75rem; border-radius: var(--radius-sm); background: var(--accent-wash); color: var(--ink-soft); font-size: 0.9rem; }
  .origin :global(svg) { flex: none; margin-top: 0.15rem; color: var(--accent-strong); }
</style>
