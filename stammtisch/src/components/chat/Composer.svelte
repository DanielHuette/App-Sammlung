<script lang="ts">
  import { Mic, Paperclip, Send, Square, X } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { pickRecordingType } from '../../lib/attachments';
  import { t } from '../../lib/i18n.svelte';
  import { applyMention, mentionQuery, suggestMembers, type Named } from '../../lib/mentions';
  import { store } from '../../lib/store.svelte';
  import type { Message } from '../../lib/types';

  interface Props {
    ideaId?: string | null;
    contributionId?: string | null;
    replyTo: Message | null;
    editing: Message | null;
    placeholder?: string;
    inputId: string;
  }
  let { ideaId = null, contributionId = null, replyTo = $bindable(), editing = $bindable(), placeholder, inputId }: Props = $props();
  const platzhalter = $derived(placeholder ?? t('comp.nachricht'));

  const MAX_RECORDING_MS = 5 * 60_000;
  let draft = $state('');
  let caret = $state(0);
  let busy = $state<string | null>(null);
  let error = $state<string | null>(null);
  let textarea = $state<HTMLTextAreaElement>();
  let fileInput = $state<HTMLInputElement>();
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let recordingSince = $state<number | null>(null);
  let now = $state(Date.now());
  let ticker: ReturnType<typeof setInterval> | null = null;
  let discard = false;

  const query = $derived(mentionQuery(draft, caret));
  const suggestions = $derived<Named[]>(query ? suggestMembers(store.view.data.members, query.query, store.session?.memberId ?? null) : []);
  const recordingSeconds = $derived(recordingSince === null ? 0 : Math.floor((now - recordingSince) / 1000));

  $effect(() => {
    const message = editing;
    if (message) {
      untrack(() => {
        draft = message.body;
        textarea?.focus();
      });
    }
  });

  $effect(() => {
    if (replyTo) untrack(() => textarea?.focus());
  });

  function updateCaret(): void {
    caret = textarea?.selectionStart ?? draft.length;
  }

  function pickMention(member: Named): void {
    if (!query) return;
    const next = applyMention(draft, query.start, caret, member.display_name);
    draft = next.text;
    caret = next.caret;
    void tick().then(() => {
      textarea?.focus();
      textarea?.setSelectionRange(next.caret, next.caret);
    });
  }

  function reset(): void {
    draft = '';
    caret = 0;
    replyTo = null;
    editing = null;
  }

  function submit(event?: SubmitEvent): void {
    event?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (editing) {
      if (body !== editing.body) store.editMessage(editing, body);
    } else {
      store.sendMessage({ ideaId, contributionId, body, replyToId: replyTo?.id ?? null });
    }
    reset();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && window.matchMedia('(pointer: fine)').matches) {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape' && (editing || replyTo)) {
      reset();
    }
  }

  async function sendAttachment(file: Blob, fileName: string): Promise<void> {
    if (!store.online) {
      error = t('comp.offline');
      return;
    }
    busy = t('dok.wirdHochgeladen');
    error = null;
    try {
      const attachmentId = await store.uploadAttachment(file, fileName);
      store.sendMessage({ ideaId, contributionId, body: draft.trim(), replyToId: replyTo?.id ?? null, attachmentId });
      reset();
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = null;
    }
  }

  async function onFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await sendAttachment(file, file.name);
  }

  async function startRecording(): Promise<void> {
    error = null;
    const type = typeof MediaRecorder === 'undefined' ? null : pickRecordingType((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!type || !navigator.mediaDevices?.getUserMedia) {
      error = t('comp.keinAufnehmen');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      error = t('comp.keinMikro');
      return;
    }
    chunks = [];
    discard = false;
    recorder = new MediaRecorder(stream, { mimeType: type });
    recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (ticker) clearInterval(ticker);
      ticker = null;
      recordingSince = null;
      if (discard || chunks.length === 0) return;
      const blob = new Blob(chunks, { type: type.split(';')[0] });
      const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('aac') ? 'aac' : 'webm';
      void sendAttachment(blob, `${t('comp.dateiSprach')}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${extension}`);
    };
    recorder.start(1000);
    recordingSince = Date.now();
    now = Date.now();
    ticker = setInterval(() => {
      now = Date.now();
      if (recordingSince !== null && now - recordingSince > MAX_RECORDING_MS) stopRecording(false);
    }, 250);
  }

  function stopRecording(cancel: boolean): void {
    discard = cancel;
    if (recorder?.state === 'recording') recorder.stop();
    recorder = null;
  }
</script>

<form class="composer" onsubmit={submit}>
  {#if replyTo || editing}
    <div class="context">
      <span>{editing ? t('comp.bearbeiten') : t('comp.antwortAn', { name: store.memberName(replyTo?.author_id), text: replyTo?.body.slice(0, 60) || t('allg.anhang') })}</span>
      <button class="icon-btn" type="button" use:hinweis={t('comp.abbrechen.hinweis')} aria-label={t('allg.abbrechen')} onclick={reset}><X size={16} /></button>
    </div>
  {/if}
  {#if suggestions.length > 0}
    <ul class="suggestions card" role="listbox" aria-label={t('comp.erwaehnen')}>
      {#each suggestions as member (member.id)}
        <li><button type="button" role="option" aria-selected="false" onmousedown={(event) => event.preventDefault()} onclick={() => pickMention(member)}>@{member.display_name}</button></li>
      {/each}
    </ul>
  {/if}
  {#if recordingSince !== null}
    <div class="recording" role="status">
      <span class="dot"></span> {t('comp.aufnahme', { zeit: `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, '0')}` })}
      <button class="btn btn-small" type="button" use:hinweis={t('comp.verwerfen.hinweis')} onclick={() => stopRecording(true)}>{t('comp.verwerfen')}</button>
      <button class="btn btn-primary btn-small" type="button" use:hinweis={t('comp.senden.hinweis')} onclick={() => stopRecording(false)}><Square size={14} /> {t('comp.senden')}</button>
    </div>
  {:else}
    <div class="row">
      {#if !editing}
        <button class="icon-btn" type="button" use:hinweis={t('comp.anhang.hinweis')} aria-label={t('comp.anhang')} disabled={busy !== null || !store.online} onclick={() => fileInput?.click()}><Paperclip size={20} /></button>
        <input bind:this={fileInput} class="visually-hidden" type="file" accept="image/*,application/pdf,audio/*" tabindex="-1" aria-hidden="true" onchange={onFile} />
      {/if}
      <label class="visually-hidden" for={inputId}>{platzhalter}</label>
      <textarea
        id={inputId}
        bind:this={textarea}
        class="input"
        rows="1"
        maxlength="4000"
        placeholder={platzhalter}
        bind:value={draft}
        oninput={updateCaret}
        onclick={updateCaret}
        onkeyup={updateCaret}
        onkeydown={onKeydown}
      ></textarea>
      {#if draft.trim() || editing}
        <button class="btn btn-primary send" type="submit" use:hinweis={t('comp.schicken.hinweis')} aria-label={editing ? t('allg.aenderungSpeichern') : t('comp.senden')} disabled={!draft.trim() || busy !== null}><Send size={18} /></button>
      {:else}
        <button class="btn btn-primary send" type="button" use:hinweis={t('comp.sprach.hinweis')} aria-label={t('comp.sprach')} disabled={busy !== null || !store.online} onclick={startRecording}><Mic size={18} /></button>
      {/if}
    </div>
  {/if}
  {#if busy}<p class="faint">{busy}</p>{/if}
  {#if error}<p class="error-text" role="alert">{error}</p>{/if}
</form>

<style>
  .composer { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.4rem; min-width: 0; }
  .row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.4rem; align-items: end; }
  .row textarea.input { min-height: 46px; max-height: 160px; resize: none; field-sizing: content; }
  .send { min-width: 48px; padding: 0.6rem; }
  .context {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.2rem 0.2rem 0.2rem 0.7rem;
    border-left: 3px solid var(--accent);
    border-radius: 6px;
    background: var(--accent-wash);
    font-size: 0.85rem;
    color: var(--ink-soft);
  }
  .context span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .suggestions { position: absolute; bottom: calc(100% + 6px); left: 0; right: 0; z-index: 25; list-style: none; margin: 0; padding: 0.3rem; display: grid; }
  .suggestions button { width: 100%; min-height: 44px; padding: 0 0.75rem; border: 0; border-radius: 10px; background: transparent; text-align: left; font-weight: 700; color: var(--accent-strong); }
  .suggestions button:active { background: var(--accent-tint); }
  .recording { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.6rem; border-radius: var(--radius); background: var(--brick-tint); color: var(--brick); font-weight: 700; }
  .recording .btn:first-of-type { margin-left: auto; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--brick); animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.3; } }
</style>
