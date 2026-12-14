<script lang="ts">
  import {
    Background, BackgroundVariant, Controls, MarkerType, SvelteFlow, type Connection, type Edge, type Node, type NodeTypes,
  } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';
  import { linkLabel, t } from '../../lib/i18n.svelte';
  import { novelty } from '../../lib/news';
  import { positionOf, thumbsCount, visibleIdeas, visibleLinks } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';
  import { matchesTags, tagColor } from '../../lib/tags';
  import IdeaNode, { type IdeaNodeData } from './IdeaNode.svelte';

  interface Props {
    selectedTags: string[];
    onselect: (ideaId: string) => void;
    onselectlink: (linkId: string) => void;
  }
  let { selectedTags, onselect, onselectlink }: Props = $props();

  const nodeTypes: NodeTypes = { idea: IdeaNode };
  let nodes = $state.raw<Node<IdeaNodeData>[]>([]);
  let edges = $state.raw<Edge[]>([]);

  $effect(() => {
    const data = store.view.data;
    const shown = visibleIdeas(data.ideas).filter((idea) => matchesTags(idea, selectedTags));
    const shownIds = new Set(shown.map((idea) => idea.id));
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#98623b';
    nodes = shown.map((idea) => ({
      id: idea.id,
      type: 'idea',
      position: positionOf(data.positions, data.ideas, idea),
      data: {
        title: idea.title,
        author: store.memberName(idea.author_id),
        thumbs: thumbsCount(data.reactions, { ideaId: idea.id }),
        comments: data.messages.filter((message) => message.idea_id === idea.id && message.deleted_at === null).length
          + data.comments.filter((comment) => comment.idea_id === idea.id && comment.deleted_at === null).length,
        pending: store.view.pendingIds.has(idea.id),
        color: idea.tags[0] ? tagColor(idea.tags[0]) : accent,
        isNew: novelty(idea, store.since, store.session?.memberId ?? null) === 'neu',
        pinned: data.settings?.pinned_idea_id === idea.id,
        tags: idea.tags,
        dokument: idea.kind === 'dokument' ? idea : null,
      },
    }));
    edges = visibleLinks(data.links, data.ideas).filter((link) => shownIds.has(link.source_id) && shownIds.has(link.target_id)).map((link) => ({
      id: link.id,
      source: link.source_id,
      target: link.target_id,
      label: link.label ? linkLabel(link.label) : undefined,
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: accent },
      class: store.view.pendingIds.has(link.id) ? 'pending' : undefined,
    }));
  });

  function connect(connection: Connection): void {
    if (connection.source === connection.target) return;
    store.createLink(connection.source, connection.target, '');
    store.showToast(t('inet.verknuepft'));
  }
</script>

<div class="network">
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    fitView
    fitViewOptions={{ padding: 0.25, maxZoom: 1.1 }}
    minZoom={0.15}
    maxZoom={2}
    deleteKey={null}
    selectionKey={null}
    multiSelectionKey={null}
    connectionRadius={36}
    nodeDragThreshold={4}
    proOptions={{ hideAttribution: true }}
    onconnect={connect}
    onnodeclick={({ node }) => onselect(node.id)}
    onedgeclick={({ edge }) => onselectlink(edge.id)}
    onnodedragstop={({ nodes: moved }) => moved.forEach((node) => store.moveIdea(node.id, node.position.x, node.position.y))}
  >
    <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} />
    <Controls showLock={false} position="top-right" />
  </SvelteFlow>
</div>
<p class="faint hint">{t('inet.hilfe')}</p>

<style>
  .network {
    height: calc(100dvh - var(--safe-top) - var(--safe-bottom) - var(--tabbar-height) - 205px);
    min-height: 340px;
    margin: 0 -1rem;
    background: rgba(255, 214, 160, 0.06);
    border-top: 1px solid rgba(255, 220, 170, 0.16);
    border-bottom: 1px solid rgba(255, 220, 170, 0.16);
  }
  .network :global(.svelte-flow) {
    --xy-background-color-default: transparent;
    --xy-background-pattern-dots-color-default: rgba(255, 220, 170, 0.22);
    --xy-edge-stroke-default: color-mix(in oklab, var(--accent) 55%, #f3dcb8);
    --xy-edge-stroke-width-default: 1.8;
    --xy-edge-label-background-color-default: var(--card-raised);
    --xy-edge-label-color-default: var(--ink-paper);
    --xy-connectionline-stroke-default: var(--accent);
    --xy-connectionline-stroke-width-default: 2;
    --xy-handle-background-color-default: var(--accent);
    --xy-handle-border-color-default: var(--card);
    --xy-controls-button-background-color-default: var(--card-raised);
    --xy-controls-button-color-default: var(--ink-soft-paper);
    --xy-controls-button-border-color-default: var(--line);
    --xy-node-boxshadow-selected-default: none;
    --xy-edge-stroke-selected-default: var(--accent-strong);
    --xy-controls-button-background-color-hover-default: var(--accent-tint);
    --xy-controls-button-color-hover-default: var(--ink-paper);
    --xy-selection-background-color-default: color-mix(in oklab, var(--accent) 10%, transparent);
    --xy-selection-border-default: 1px dashed var(--accent);
  }
  .network :global(.svelte-flow__edge-textbg) { rx: 8; }
  .network :global(.svelte-flow__edge-text) { font-family: var(--font-body); font-size: 12px; font-weight: 600; }
  .network :global(.svelte-flow__edge.pending path) { stroke-dasharray: 5 4; }
  .network :global(.svelte-flow__controls) { box-shadow: var(--shadow); border-radius: 12px; overflow: hidden; }
  .hint { margin-top: 0.6rem; }
</style>
