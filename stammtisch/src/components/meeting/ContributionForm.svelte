<script lang="ts">
  import { untrack } from 'svelte';
  import { CONTRIBUTION_KIND_LABEL } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { visibleIdeas } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { collectTags } from '../../lib/tags';
  import type { Contribution, ContributionKind } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';
  import TagInput from '../shared/TagInput.svelte';

  interface Props {
    meetingId: string;
    contribution?: Contribution;
    onclose: () => void;
  }
  let { meetingId, contribution, onclose }: Props = $props();
  const KINDS: ContributionKind[] = ['idee', 'anregung', 'anliegen', 'vorschlag'];
  const initial = untrack(() => ({
    kind: contribution?.kind ?? ('idee' as ContributionKind),
    title: contribution?.title ?? '',
    body: contribution?.body ?? '',
    ideaId: contribution?.idea_id ?? '',
    tags: contribution?.tags ?? [],
  }));
  let kind = $state<ContributionKind>(initial.kind);
  let title = $state(initial.title);
  let body = $state(initial.body);
  let ideaId = $state<string>(initial.ideaId);
  let tags = $state<string[]>([...initial.tags]);
  const suggestions = $derived(collectTags([...store.view.data.ideas, ...store.view.data.contributions]).map((entry) => entry.tag));
  const ideas = $derived(visibleIdeas(store.view.data.ideas).sort((a, b) => a.title.localeCompare(b.title, 'de')));

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!title.trim()) return;
    if (contribution) store.updateContribution(contribution, kind, title.trim(), body.trim(), ideaId || null, tags);
    else store.addContribution(meetingId, kind, title.trim(), body.trim(), ideaId || null, tags);
    onclose();
  }
</script>

<Sheet title={contribution ? t('cform.bearbeiten') : t('cform.neu')} {onclose}>
  <form id="contribution-form" onsubmit={submit}>
    <fieldset>
      <legend>{t('cform.art')}</legend>
      <div class="kinds">
        {#each KINDS as option (option)}
          <label class="kind" class:chosen={kind === option}>
            <input type="radio" name="art" value={option} bind:group={kind} />
            {CONTRIBUTION_KIND_LABEL[option]}
          </label>
        {/each}
      </div>
    </fieldset>
    <label class="field">
      <span>{t('allg.titel')}</span>
      <input class="input" name="titel" maxlength="120" required bind:value={title} />
    </label>
    <label class="field">
      <span>{t('cform.beschreibung')}</span>
      <textarea class="input" name="beschreibung" rows="4" maxlength="2000" bind:value={body}></textarea>
    </label>
    <label class="field">
      <span>{t('cform.bezug')}</span>
      <select class="input" name="karte" bind:value={ideaId}>
        <option value="">{t('cform.keine')}</option>
        {#each ideas as idea (idea.id)}<option value={idea.id}>{idea.title}</option>{/each}
      </select>
    </label>
    <TagInput bind:tags {suggestions} id="beitrag-schlagwoerter" />
  </form>
  {#snippet footer()}
    <button class="btn btn-primary btn-block" type="submit" form="contribution-form" disabled={!title.trim()}>
      {contribution ? t('allg.aenderungSpeichern') : t('cform.einreichen')}
    </button>
  {/snippet}
</Sheet>

<style>
  form { display: grid; gap: 1rem; }
  fieldset { border: 0; margin: 0; padding: 0; }
  legend { font-size: 0.85rem; font-weight: 600; color: var(--ink-soft); margin-bottom: 0.4rem; }
  .kinds { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; }
  .kind {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--card-raised);
    font-weight: 600;
    cursor: pointer;
  }
  .kind input { position: absolute; opacity: 0; pointer-events: none; }
  .kind.chosen { background: var(--accent); border-color: var(--accent-strong); color: #fffaf1; }
  .kind:has(input:focus-visible) { outline: 3px solid color-mix(in oklab, var(--accent) 55%, transparent); }
</style>
