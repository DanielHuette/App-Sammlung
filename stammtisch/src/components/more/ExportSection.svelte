<script lang="ts">
  import { Download, Image } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { chatJson, chatMarkdown, downloadFile, fileStamp, ideasJson, ideasMarkdown, type ExportContext } from '../../lib/export';
  import { formatDateTime } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { buildNetworkSvg, svgToPng } from '../../lib/network-svg';
  import { positionOf, visibleIdeas, visibleLinks } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { tagColor } from '../../lib/tags';

  let error = $state<string | null>(null);
  let busy = $state(false);

  function context(): ExportContext {
    return { name: (id) => store.memberName(id), projectTitle: store.view.data.settings?.project_title ?? t('app.unserProjekt'), now: new Date() };
  }

  function save(name: string, content: string, type: string): void {
    error = null;
    downloadFile(`${name}-${fileStamp(new Date())}.${type === 'application/json' ? 'json' : 'md'}`, content, `${type};charset=utf-8`);
  }

  async function savePng(): Promise<void> {
    busy = true;
    error = null;
    try {
      const data = store.view.data;
      const ideas = visibleIdeas(data.ideas);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#98623b';
      const { svg, width, height } = buildNetworkSvg({
        ideas, links: visibleLinks(data.links, data.ideas), position: (idea) => positionOf(data.positions, data.ideas, idea),
        author: (id) => store.memberName(id), color: (idea) => (idea.tags[0] ? tagColor(idea.tags[0]) : accent), accent,
        title: `${context().projectTitle} · ${t('app.titel')}`,
      });
      downloadFile(`${t('exp.dateiIdeen')}-${fileStamp(new Date())}.png`, await svgToPng(svg, width, height), 'image/png');
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<section class="card block" aria-labelledby="export-titel">
  <h2 id="export-titel">{t('exp.titel')}</h2>
  <p class="muted">{t('exp.text')}</p>
  <div class="group">
    <h3>{t('exp.ideennetz')}</h3>
    <div class="row">
      <button class="btn btn-small" type="button" use:hinweis={t('exp.json.hinweis')} onclick={() => save(t('exp.dateiIdeen'), ideasJson(store.view.data, context()), 'application/json')}><Download size={16} /> JSON</button>
      <button class="btn btn-small" type="button" use:hinweis={t('exp.md.hinweis')} onclick={() => save(t('exp.dateiIdeen'), ideasMarkdown(store.view.data, context()), 'text/markdown')}><Download size={16} /> Markdown</button>
      <button class="btn btn-small" type="button" use:hinweis={t('exp.png.hinweis')} disabled={busy} onclick={savePng}><Image size={16} /> {busy ? t('exp.wirdGezeichnet') : t('exp.bild')}</button>
    </div>
  </div>
  <div class="group">
    <h3>Chat</h3>
    <div class="row">
      <button class="btn btn-small" type="button" use:hinweis={t('exp.chatJson.hinweis')} onclick={() => save(t('exp.dateiChat'), chatJson(store.view.data, context()), 'application/json')}><Download size={16} /> JSON</button>
      <button class="btn btn-small" type="button" use:hinweis={t('exp.chatMd.hinweis')} onclick={() => save(t('exp.dateiChat'), chatMarkdown(store.view.data, context(), formatDateTime), 'text/markdown')}><Download size={16} /> Markdown</button>
    </div>
  </div>
  {#if error}<p class="error-text" role="alert">{error}</p>{/if}
</section>

<style>
  .block { padding: 1.1rem; display: grid; gap: 0.75rem; }
  .block h2 { font-size: 1.15rem; }
  .group { display: grid; gap: 0.4rem; }
  .group h3 { font-size: 0.95rem; color: var(--ink-soft); }
  .row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
