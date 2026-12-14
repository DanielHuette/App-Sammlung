<script lang="ts">
  import { untrack } from 'svelte';
  import { isoToLocalInput, localInputToIso } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import type { Meeting } from '../../lib/types';
  import Sheet from '../shared/Sheet.svelte';

  interface Props {
    meeting: Meeting;
    onclose: () => void;
  }
  let { meeting, onclose }: Props = $props();
  const initial = untrack(() => ({ ...isoToLocalInput(meeting.starts_at), location: meeting.location }));
  let date = $state(initial.date);
  let clock = $state(initial.clock);
  let location = $state(initial.location);
  let reason = $state('');
  let error = $state<string | null>(null);

  const startsAt = $derived(date ? localInputToIso(date, clock) : null);
  const changed = $derived(startsAt !== (meeting.starts_at ? new Date(meeting.starts_at).toISOString() : null) || location.trim() !== meeting.location);
  const valid = $derived(changed && reason.trim().length >= 3 && (date === '' || startsAt !== null));

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!changed) {
      error = t('mchange.nichts');
      return;
    }
    if (reason.trim().length < 3) {
      error = t('mchange.begruenden');
      return;
    }
    store.changeMeeting(meeting.id, startsAt, location.trim(), reason.trim(), meeting.version);
    onclose();
  }
</script>

<Sheet title={t('meet.aendern')} {onclose}>
  <form id="meeting-form" onsubmit={submit}>
    <div class="pair">
      <label class="field">
        <span>{t('mchange.datum')}</span>
        <input class="input" type="date" name="datum" bind:value={date} />
      </label>
      <label class="field">
        <span>{t('mchange.uhrzeit')}</span>
        <input class="input" type="time" name="uhrzeit" step="900" bind:value={clock} />
      </label>
    </div>
    <label class="field">
      <span>{t('mchange.ort')}</span>
      <input class="input" name="ort" maxlength="120" placeholder={t('mchange.ortPlatzhalter')} bind:value={location} />
    </label>
    <label class="field">
      <span>{t('mchange.begruendung')}</span>
      <textarea class="input" name="begruendung" rows="3" maxlength="300" required placeholder={t('mchange.begruendungPlatzhalter')} bind:value={reason}></textarea>
    </label>
    {#if error}<p class="error-text" role="alert">{error}</p>{/if}
  </form>
  {#snippet footer()}
    <button class="btn btn-primary btn-block" type="submit" form="meeting-form" disabled={!valid}>{t('mchange.eintragen')}</button>
  {/snippet}
</Sheet>

<style>
  form { display: grid; gap: 1rem; }
  .pair { display: grid; grid-template-columns: 1.3fr 1fr; gap: 0.75rem; }
</style>
