<script lang="ts">
  import { ArrowDown, ArrowUp, Mic2, Plus, Trash2 } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatMeetingTime } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { canDelete, canOfferSlot, canReorderSlots } from '../../lib/permissions';
  import { moveSlot, orderSlots, schedule } from '../../lib/slots';
  import { store } from '../../lib/store.svelte';
  import type { Meeting } from '../../lib/types';
  import Avatar from '../shared/Avatar.svelte';
  import ThumbButton from '../shared/ThumbButton.svelte';

  interface Props {
    meeting: Meeting;
  }
  let { meeting }: Props = $props();
  const DURATIONS = [5, 10, 15, 20, 30, 45];
  let offering = $state(false);
  let title = $state('');
  let minutes = $state(10);
  let error = $state<string | null>(null);

  const slots = $derived(orderSlots(store.view.data.slots.filter((slot) => slot.meeting_id === meeting.id), store.view.data.reactions));
  const plan = $derived(schedule(slots));
  const reorder = $derived(canReorderSlots(meeting, store.actor));

  function startTime(offset: number): string {
    if (!meeting.starts_at) return '';
    return formatMeetingTime(new Date(new Date(meeting.starts_at).getTime() + offset * 60_000).toISOString());
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!title.trim()) return;
    store.addSlot(meeting.id, title.trim(), minutes);
    title = '';
    offering = false;
  }

  async function move(slotId: string, direction: -1 | 1): Promise<void> {
    error = null;
    try {
      await store.setSlotOrder(meeting.id, moveSlot(slots.map((slot) => slot.id), slotId, direction));
    } catch (failure) {
      error = (failure as Error).message;
    }
  }
</script>

<div class="section-title">
  <h2>{t('slot.vortraege')}</h2>
  <span class="faint">{slots.length ? t('slot.min', { n: plan.totalMinutes }) : ''}</span>
</div>
<ol class="slots">
  {#each slots as slot, index (slot.id)}
    <li class="card slot" class:pending={store.view.pendingIds.has(slot.id)}>
      <div class="when">
        <span class="number">{index + 1}</span>
        {#if meeting.starts_at}<span class="faint">{startTime(plan.offsets.get(slot.id) ?? 0)}</span>{/if}
      </div>
      <div class="what">
        <strong>{slot.title}</strong>
        <span class="faint"><Avatar name={store.memberName(slot.author_id)} size={18} /> {store.memberName(slot.author_id)} · {t('slot.min', { n: slot.duration_minutes })}</span>
      </div>
      <div class="tools">
        <ThumbButton target={{ slotId: slot.id }} compact />
        {#if reorder}
          <button class="icon-btn" type="button" use:hinweis={t('slot.frueher.hinweis')} aria-label={t('slot.nachOben', { titel: slot.title })} disabled={index === 0} onclick={() => move(slot.id, -1)}><ArrowUp size={18} /></button>
          <button class="icon-btn" type="button" use:hinweis={t('slot.spaeter.hinweis')} aria-label={t('slot.nachUnten', { titel: slot.title })} disabled={index === slots.length - 1} onclick={() => move(slot.id, 1)}><ArrowDown size={18} /></button>
        {/if}
        {#if canDelete(slot, store.actor)}
          <button class="icon-btn" type="button" use:hinweis={t('slot.zurueck.hinweis')} aria-label={t('slot.zurueck', { titel: slot.title })} onclick={() => store.deleteItem('slot', slot.id)}><Trash2 size={16} /></button>
        {/if}
      </div>
    </li>
  {:else}
    <li class="empty slim"><Mic2 size={18} /> {t('slot.leer')}</li>
  {/each}
</ol>
{#if error}<p class="error-text">{error}</p>{/if}
{#if reorder && slots.length > 1}<p class="faint hint">{t('slot.reihenfolge')}</p>{/if}

{#if canOfferSlot(meeting, store.actor)}
  {#if offering}
    <form class="offer card" onsubmit={submit}>
      <label class="field">
        <span>{t('slot.thema')}</span>
        <input class="input" name="slot-titel" maxlength="120" required placeholder={t('slot.platzhalter')} bind:value={title} />
      </label>
      <fieldset>
        <legend>{t('slot.dauer')}</legend>
        <div class="durations">
          {#each DURATIONS as option (option)}
            <label class:chosen={minutes === option}><input type="radio" name="dauer" value={option} bind:group={minutes} /> {t('slot.min', { n: option })}</label>
          {/each}
        </div>
      </fieldset>
      <div class="row">
        <button class="btn btn-quiet btn-small" type="button" use:hinweis={t('slot.abbrechen.hinweis')} onclick={() => (offering = false)}>{t('allg.abbrechen')}</button>
        <button class="btn btn-primary btn-small" type="submit" use:hinweis={t('slot.anbieten.hinweis')} disabled={!title.trim()}>{t('slot.anbieten')}</button>
      </div>
    </form>
  {:else}
    <button class="btn btn-small offer-btn" type="button" use:hinweis={t('slot.anbietenOffen.hinweis')} onclick={() => (offering = true)}><Plus size={16} /> {t('slot.anbieten')}</button>
  {/if}
{/if}

<style>
  .slots { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
  .slot { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 0.7rem; padding: 0.7rem 0.8rem; }
  .slot.pending { border-style: dashed; }
  .when { display: grid; justify-items: center; gap: 0.15rem; font-size: 0.75rem; }
  .number { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--accent); color: #fffaf1; font-weight: 700; }
  .what { display: grid; gap: 0.15rem; min-width: 0; }
  .what strong { overflow-wrap: anywhere; }
  .what .faint { display: inline-flex; align-items: center; gap: 0.3rem; }
  .tools { grid-column: 1 / -1; display: flex; align-items: center; gap: 0.25rem; justify-content: flex-end; }
  .slim { display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 1rem; }
  .hint { margin-top: 0.4rem; }
  .offer-btn { margin-top: 0.6rem; }
  .offer { margin-top: 0.6rem; padding: 0.9rem; display: grid; gap: 0.8rem; }
  fieldset { border: 0; margin: 0; padding: 0; }
  legend { font-size: 0.85rem; font-weight: 600; color: var(--ink-soft); margin-bottom: 0.35rem; }
  .durations { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .durations label { min-height: 40px; padding: 0 0.8rem; display: inline-flex; align-items: center; border-radius: 999px; border: 1px solid var(--line-strong); background: var(--card-raised); font-weight: 600; cursor: pointer; }
  .durations label.chosen { background: var(--accent); color: #fffaf1; border-color: var(--accent-strong); }
  .durations input { position: absolute; opacity: 0; pointer-events: none; }
  .row { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
