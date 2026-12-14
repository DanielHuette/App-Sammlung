<script lang="ts">
  import { FileUp } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { AttachmentError, checkDokument, DOKUMENT_ACCEPT, formatBytes, type DokumentInfo } from '../../lib/attachments';
  import { t } from '../../lib/i18n.svelte';
  import { spiralPosition } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { collectTags } from '../../lib/tags';
  import { erzeugeVorschau, type Vorschau } from '../../lib/vorschau';
  import Sheet from '../shared/Sheet.svelte';
  import TagInput from '../shared/TagInput.svelte';

  interface Props {
    onclose: () => void;
    oncreated?: (ideaId: string) => void;
  }
  let { onclose, oncreated }: Props = $props();

  let input = $state<HTMLInputElement>();
  let datei = $state<File | null>(null);
  let info = $state<DokumentInfo | null>(null);
  let vorschau = $state<Vorschau | null>(null);
  let titel = $state('');
  let tags = $state<string[]>([]);
  let phase = $state<'waehlen' | 'vorschau' | 'bereit' | 'hochladen'>('waehlen');
  let fehler = $state<string | null>(null);
  const suggestions = $derived(collectTags([...store.view.data.ideas, ...store.view.data.contributions]).map((entry) => entry.tag));

  async function waehle(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const feld = event.currentTarget;
    const gewaehlt = feld.files?.[0];
    feld.value = '';
    if (!gewaehlt) return;
    fehler = null;
    try {
      info = checkDokument(gewaehlt);
    } catch (error) {
      fehler = error instanceof AttachmentError ? error.message : String(error);
      return;
    }
    datei = gewaehlt;
    titel = info.title;
    phase = 'vorschau';
    vorschau = await erzeugeVorschau(gewaehlt, info.kind);
    phase = 'bereit';
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!datei || !info || !titel.trim()) return;
    if (!store.online) {
      fehler = t('dok.offline');
      return;
    }
    fehler = null;
    phase = 'hochladen';
    try {
      const id = await store.createDocumentIdea(datei, {
        mimeType: info.mimeType,
        title: titel.trim(),
        tags,
        previewText: vorschau?.text ?? null,
        previewImage: vorschau?.image ?? null,
        position: spiralPosition(store.view.data.ideas.length),
      });
      store.showToast(t('dok.liegt'));
      oncreated?.(id);
      onclose();
    } catch (error) {
      fehler = (error as Error).message;
      phase = 'bereit';
    }
  }
</script>

<Sheet title={t('dok.titel')} {onclose}>
  <form id="dokument-form" onsubmit={submit}>
    <input class="visually-hidden" type="file" accept={DOKUMENT_ACCEPT} tabindex="-1" bind:this={input} onchange={waehle} />
    <button class="waehlen tippbar" type="button" disabled={phase === 'hochladen'} onclick={() => input?.click()} use:hinweis={t('dok.waehlen.hinweis')}>
      <FileUp size={26} />
      <span>
        <strong>{datei ? datei.name : t('dok.waehlen')}</strong>
        <small>{datei ? formatBytes(datei.size) : t('dok.erlaubt')}</small>
      </span>
    </button>
    {#if phase === 'vorschau'}
      <p class="faint">{t('dok.vorschauEntsteht')}</p>
    {:else if vorschau && (vorschau.image || vorschau.text)}
      <div class="vorschau">
        {#if vorschau.image}
          <img src={vorschau.image} alt={t('dok.vorschauAlt')} />
        {:else}
          <p>{vorschau.text}</p>
        {/if}
      </div>
    {:else if phase === 'bereit'}
      <p class="faint">{t('dok.keineVorschau')}</p>
    {/if}
    {#if datei}
      <label class="field">
        <span>{t('allg.titel')}</span>
        <input class="input" name="titel" maxlength="120" required bind:value={titel} />
      </label>
      <TagInput {suggestions} id="dokument-schlagwoerter" bind:tags />
      <p class="faint">{t('dok.inhaltBleibt')}</p>
    {/if}
    {#if fehler}
      <p class="error-text" role="alert">{fehler}</p>
    {/if}
  </form>
  {#snippet footer()}
    <button class="btn btn-primary btn-block" type="submit" form="dokument-form" disabled={phase !== 'bereit' || !titel.trim()}>
      {phase === 'hochladen' ? t('dok.wirdHochgeladen') : t('dok.hochladen')}
    </button>
  {/snippet}
</Sheet>

<style>
  form { gap: 1rem; display: grid; }
  .waehlen { border-radius: var(--radius); border: 1.5px dashed var(--line-strong); background: var(--accent-wash); width: 100%; color: var(--accent-strong); text-align: left; align-items: center; gap: 0.8rem; padding: 0.9rem 1rem; display: flex; }
  .waehlen span { gap: 0.1rem; min-width: 0; display: grid; }
  .waehlen strong { color: var(--ink); text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
  .waehlen small { color: var(--ink-soft); font-size: 0.82rem; }
  .vorschau { border-radius: var(--radius-sm); border: 1px solid var(--line); background: #fff; max-height: 300px; overflow: hidden; }
  .vorschau img { object-fit: contain; width: 100%; max-height: 300px; display: block; }
  .vorschau p { white-space: pre-wrap; color: var(--ink-soft); max-height: 300px; margin: 0; padding: 0.8rem; font-size: 0.9rem; overflow: hidden; }
</style>
