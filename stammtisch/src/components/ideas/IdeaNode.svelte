<script lang="ts" module>
  import type { Idea } from '../../lib/types';

  export interface IdeaNodeData extends Record<string, unknown> {
    title: string;
    author: string;
    thumbs: number;
    comments: number;
    pending: boolean;
    color: string;
    isNew: boolean;
    pinned: boolean;
    tags: string[];
    dokument: Idea | null;
  }
</script>

<script lang="ts">
  import { Clock, FileText, MessageCircle, ThumbsUp } from '@lucide/svelte';
  import { Handle, Position, type NodeProps, type Node } from '@xyflow/svelte';
  import Avatar from '../shared/Avatar.svelte';
  import DokumentVorschau from './DokumentVorschau.svelte';
  import { t } from '../../lib/i18n.svelte';

  let { data }: NodeProps<Node<IdeaNodeData>> = $props();
</script>

<div class="node tippbar" class:pending={data.pending} class:pinned={data.pinned} style="--stripe:{data.color}">
  <Handle type="target" position={Position.Top} />
  {#if data.isNew}<span class="new" title={t('karte.neuSeit')}>{t('neu.neu')}</span>{/if}
  {#if data.dokument}
    <span class="kennzeichen"><FileText size={11} /> {t('karte.dokument')}</span>
    <DokumentVorschau idea={data.dokument} groesse="netz" />
  {/if}
  <strong>{data.title}</strong>
  {#if data.tags.length > 0}<span class="tags">{data.tags.map((tag) => `#${tag}`).join(' ')}</span>{/if}
  <div class="meta">
    <Avatar name={data.author} size={20} />
    <span class="author">{data.author}</span>
    {#if data.thumbs > 0}<span class="count"><ThumbsUp size={12} /> {data.thumbs}</span>{/if}
    {#if data.comments > 0}<span class="count"><MessageCircle size={12} /> {data.comments}</span>{/if}
    {#if data.pending}<Clock size={12} aria-label={t('allg.wirdGesendetKurz')} />{/if}
  </div>
  <Handle type="source" position={Position.Bottom} />
</div>

<style>
  .node {
    width: 190px;
    padding: 0.7rem 0.8rem 0.6rem;
    border-radius: 14px;
    background: var(--card-raised);
    border: 1px solid var(--line-strong);
    border-top: 4px solid var(--stripe);
    position: relative;
    box-shadow: var(--shadow);
    display: grid;
    gap: 0.45rem;
    font-family: var(--font-body);
    color: var(--ink);
  }
  .node.pending { border-style: dashed; opacity: 0.8; }
  .node.pinned { box-shadow: 0 0 0 3px var(--gold-soft), var(--shadow); }
  .kennzeichen { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.64rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #6b4a12; }
  .new { position: absolute; top: -10px; right: 10px; padding: 0 0.4rem; border-radius: 999px; background: var(--brick); color: #fffaf1; font-size: 0.65rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; }
  .tags { font-size: 0.72rem; font-weight: 700; color: var(--stripe); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  strong {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 0.98rem;
    line-height: 1.2;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .meta { display: flex; align-items: center; gap: 0.35rem; font-size: 0.75rem; color: var(--ink-soft); }
  .author { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { display: inline-flex; align-items: center; gap: 0.15rem; font-weight: 700; }
  .node :global(.svelte-flow__handle) { width: 14px; height: 14px; border-width: 2px; }
  .node :global(.svelte-flow__handle-top) { top: -8px; }
  .node :global(.svelte-flow__handle-bottom) { bottom: -8px; }
</style>
