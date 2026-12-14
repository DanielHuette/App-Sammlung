<script lang="ts">
  import { Download, FileText } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { downloadFile, fileStamp } from '../../lib/export';
  import { CONTRIBUTION_KIND_LABEL, formatDateTime, formatMeetingDate, formatMeetingTime } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { buildProtocol, protocolLines, protocolMarkdown, statusLabel } from '../../lib/protocol';
  import { store } from '../../lib/store.svelte';
  import Sheet from '../shared/Sheet.svelte';
  import TagChips from '../shared/TagChips.svelte';

  interface Props {
    meetingId: string;
    onclose: () => void;
    onopenidea?: (ideaId: string) => void;
  }
  let { meetingId, onclose, onopenidea }: Props = $props();
  let busy = $state(false);
  let error = $state<string | null>(null);

  const model = $derived(buildProtocol(store.view.data, meetingId));
  const projectTitle = $derived(store.view.data.settings?.project_title ?? t('app.unserProjekt'));

  function lines() {
    if (!model) return [];
    return protocolLines(model, {
      name: (id) => store.memberName(id),
      date: (iso) => (iso ? formatDateTime(iso) : t('proto.datumOffen')),
      projectTitle,
    });
  }

  function fileName(extension: string): string {
    return `${t('proto.dateiname')}-${model?.meeting.starts_at ? fileStamp(new Date(model.meeting.starts_at)) : fileStamp(new Date())}.${extension}`;
  }

  async function downloadPdf(): Promise<void> {
    busy = true;
    error = null;
    try {
      const { protocolPdf } = await import('../../lib/protocol-pdf');
      const bytes = await protocolPdf(lines(), t('proto.erstellt', { zeit: formatDateTime(new Date().toISOString()) }));
      downloadFile(fileName('pdf'), bytes as BlobPart, 'application/pdf');
    } catch (failure) {
      error = t('proto.pdfFehler', { fehler: (failure as Error).message });
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title={t('arch.protokoll')} {onclose} wide>
  {#if model}
    <header class="head">
      <p class="overline">{projectTitle}</p>
      <h2>{formatMeetingDate(model.meeting.starts_at)}</h2>
      <p class="faint">
        {model.meeting.starts_at ? formatMeetingTime(model.meeting.starts_at) : ''}{model.meeting.location ? ` · ${model.meeting.location}` : ''}
        {model.meeting.status === 'open' ? t('proto.laeuftNoch') : ''}
      </p>
    </header>

    <section>
      <h3>{t('proto.beitraegeKurz')} <span class="faint">{model.contributions.length}</span></h3>
      <ul>
        {#each model.contributions as entry (entry.item.id)}
          <li class="row">
            <span class="status status-{entry.status === 'übertragen' ? 'uebertragen' : entry.status}">{statusLabel(entry.status)}</span>
            <div>
              <strong>{entry.item.title}</strong>
              <span class="faint">{CONTRIBUTION_KIND_LABEL[entry.item.kind]} · {t('proto.daumenNachrichten', { name: store.memberName(entry.item.author_id), daumen: entry.thumbs, nachrichten: entry.comments })}</span>
              <TagChips tags={entry.item.tags} small />
            </div>
          </li>
        {:else}<li class="faint">{t('proto.keineBeitraege')}</li>{/each}
      </ul>
    </section>

    <section>
      <h3>{t('proto.vortraegeKurz')} <span class="faint">{model.slots.length}</span></h3>
      <ol>
        {#each model.slots as entry, index (entry.slot.id)}
          <li class="row"><span class="number">{index + 1}</span><div><strong>{entry.slot.title}</strong><span class="faint">{t('slot.min', { n: entry.slot.duration_minutes })} · {t('proto.daumen', { name: store.memberName(entry.slot.author_id), daumen: entry.thumbs })}</span></div></li>
        {:else}<li class="faint">{t('proto.keineSlots')}</li>{/each}
      </ol>
    </section>

    <section>
      <h3>{t('proto.neueKartenKurz')} <span class="faint">{model.newIdeas.length}</span></h3>
      <ul>
        {#each model.newIdeas as idea (idea.id)}
          <li><button class="link" type="button" disabled={!onopenidea} onclick={() => onopenidea?.(idea.id)}>{idea.title}</button> <span class="faint">· {store.memberName(idea.author_id)}</span></li>
        {:else}<li class="faint">{t('proto.keineNeuenKarten')}</li>{/each}
      </ul>
    </section>

    <section>
      <h3>{t('proto.highlights')}</h3>
      <ul>
        {#each model.highlights as entry (entry.message.id)}
          <li class="quote">{t('proto.zitat', { text: entry.message.body || t('allg.anhang') })} <span class="faint">{t('proto.zitatVon', { name: store.memberName(entry.message.author_id), n: entry.reactions })}</span></li>
        {:else}<li class="faint">{t('proto.keineHighlights')}</li>{/each}
      </ul>
    </section>

    {#if model.changes.length > 0}
      <section>
        <h3>{t('proto.terminaenderungen')}</h3>
        <ul>
          {#each model.changes as change (change.id)}
            <li>{t('proto.zitat', { text: change.reason })} <span class="faint">– {store.memberName(change.changed_by)}, {formatDateTime(change.changed_at)}</span></li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if error}<p class="error-text" role="alert">{error}</p>{/if}
  {:else}
    <p class="muted">{t('proto.weg')}</p>
  {/if}
  {#snippet footer()}
    <div class="downloads">
      <button class="btn btn-primary" type="button" use:hinweis={t('proto.pdf.hinweis')} disabled={!model || busy} onclick={downloadPdf}><Download size={18} /> {busy ? t('proto.wirdErzeugt') : t('proto.alsPdf')}</button>
      <button class="btn" type="button" use:hinweis={t('proto.md.hinweis')} disabled={!model} onclick={() => downloadFile(fileName('md'), protocolMarkdown(lines()), 'text/markdown;charset=utf-8')}><FileText size={18} /> {t('proto.alsMd')}</button>
    </div>
  {/snippet}
</Sheet>

<style>
  .head { display: grid; gap: 0.25rem; margin-bottom: 0.5rem; }
  .overline { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent-strong); }
  section { margin-top: 1.25rem; }
  h3 { display: flex; gap: 0.5rem; align-items: baseline; margin-bottom: 0.5rem; }
  ul, ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
  .row { display: grid; grid-template-columns: auto 1fr; gap: 0.6rem; align-items: start; }
  .row div { display: grid; gap: 0.15rem; min-width: 0; }
  .status { padding: 0.1rem 0.5rem; border-radius: 6px; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
  .status-besprochen { background: var(--moss-tint); color: var(--moss); }
  .status-offen { background: var(--gold-soft); color: #6b4a12; }
  .status-uebertragen { background: var(--accent-tint); color: var(--accent-strong); }
  .number { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--accent); color: #fffaf1; font-weight: 700; font-size: 0.85rem; }
  .link { border: 0; background: none; padding: 0; font-weight: 600; color: var(--accent-strong); text-align: left; }
  .quote { font-style: italic; }
  .downloads { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .downloads .btn { flex: 1; }
</style>
