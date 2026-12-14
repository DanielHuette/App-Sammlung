<script lang="ts">
  import { CornerUpLeft, History, Lightbulb, MessageSquare, MoreHorizontal, Pencil, SmilePlus, Trash2 } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { formatRelative } from '../../lib/format';
  import { t } from '../../lib/i18n.svelte';
  import { novelty } from '../../lib/news';
  import { canDelete, canEdit } from '../../lib/permissions';
  import { store } from '../../lib/store.svelte';
  import { REACTION_EMOJIS, type Message, type ReactionEmoji } from '../../lib/types';
  import Avatar from '../shared/Avatar.svelte';
  import NewBadge from '../shared/NewBadge.svelte';
  import RichText from '../shared/RichText.svelte';
  import AttachmentView from './AttachmentView.svelte';
  import LinkPreviewCard from './LinkPreviewCard.svelte';
  import VersionsSheet from './VersionsSheet.svelte';

  interface Props {
    message: Message;
    showContext?: boolean;
    highlighted?: boolean;
    readonly?: boolean;
    onreply: (message: Message) => void;
    onedit: (message: Message) => void;
    onmakecard: (message: Message) => void;
    onopenidea?: (ideaId: string) => void;
    onopencontribution?: (contributionId: string) => void;
    onshowinchat?: (messageId: string) => void;
  }
  let {
    message, showContext = false, highlighted = false, readonly = false,
    onreply, onedit, onmakecard, onopenidea, onopencontribution, onshowinchat,
  }: Props = $props();
  let menuOpen = $state(false);
  let picker = $state(false);
  let showVersions = $state(false);

  const data = $derived(store.view.data);
  const mine = $derived(message.author_id === store.session?.memberId);
  const replyTo = $derived(message.reply_to_id ? data.messages.find((entry) => entry.id === message.reply_to_id) : undefined);
  const attachment = $derived(message.attachment_id ? data.attachments.find((entry) => entry.id === message.attachment_id) : undefined);
  const idea = $derived(message.idea_id ? data.ideas.find((entry) => entry.id === message.idea_id) : undefined);
  const contribution = $derived(message.contribution_id ? data.contributions.find((entry) => entry.id === message.contribution_id) : undefined);
  const cards = $derived(data.ideas.filter((entry) => entry.source_message_id === message.id && entry.deleted_at === null));
  const reactions = $derived.by(() => {
    const groups = new Map<ReactionEmoji, { count: number; mine: boolean; names: string[] }>();
    for (const reaction of data.messageReactions) {
      if (reaction.message_id !== message.id || !reaction.active) continue;
      const group = groups.get(reaction.emoji) ?? { count: 0, mine: false, names: [] };
      group.count += 1;
      group.names.push(store.memberName(reaction.member_id));
      if (reaction.member_id === store.session?.memberId) group.mine = true;
      groups.set(reaction.emoji, group);
    }
    return [...groups.entries()];
  });

  function react(emoji: ReactionEmoji): void {
    const existing = reactions.find(([entry]) => entry === emoji);
    store.reactToMessage(message.id, emoji, !existing?.[1].mine);
    picker = false;
    menuOpen = false;
  }

  function act(action: () => void): void {
    menuOpen = false;
    action();
  }
</script>

<article id="nachricht-{message.id}" class="message" class:mine class:highlighted class:pending={store.view.pendingIds.has(message.id)}>
  <Avatar name={store.memberName(message.author_id)} size={32} />
  <div class="bubble flaeche">
    <header>
      <strong>{store.memberName(message.author_id)}</strong>
      <span class="faint">{formatRelative(message.created_at)}</span>
      {#if message.edited_at}<button class="edited" type="button" use:hinweis={t('msg.versionen.hinweis')} onclick={() => (showVersions = true)}>{t('allg.bearbeitet')}</button>{/if}
      <NewBadge value={novelty(message, store.since, store.session?.memberId ?? null)} />
    </header>
    {#if showContext && (idea || contribution)}
      <button class="context" type="button" use:hinweis={t('msg.kontext.hinweis')} onclick={() => (idea ? onopenidea?.(idea.id) : contribution && onopencontribution?.(contribution.id))}>
        <MessageSquare size={13} /> {idea ? t('msg.antwortZuKarte', { titel: idea.title }) : t('msg.antwortZuBeitrag', { titel: contribution?.title ?? '' })}
      </button>
    {/if}
    {#if replyTo}
      <button class="quote" type="button" use:hinweis={t('msg.zitat.hinweis')} onclick={() => document.getElementById(`nachricht-${replyTo.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
        <CornerUpLeft size={13} /> <strong>{store.memberName(replyTo.author_id)}:</strong> {replyTo.deleted_at ? t('msg.geloescht') : replyTo.body.slice(0, 120) || t('allg.anhang')}
      </button>
    {/if}
    {#if message.body}<RichText text={message.body} />{/if}
    {#if attachment}<AttachmentView {attachment} />{/if}
    {#if message.body}<LinkPreviewCard text={message.body} />{/if}
    {#each cards as card (card.id)}
      <button class="context" type="button" use:hinweis={t('msg.karte.hinweis')} onclick={() => onopenidea?.(card.id)}><Lightbulb size={13} /> {t('msg.darausWurde', { titel: card.title })}</button>
    {/each}
    {#if reactions.length > 0}
      <div class="reactions">
        {#each reactions as [emoji, group] (emoji)}
          <button type="button" class:mine={group.mine} title={group.names.join(', ')} aria-pressed={group.mine} disabled={readonly} onclick={() => react(emoji)}>
            {emoji} {group.count}
          </button>
        {/each}
      </div>
    {/if}
    {#if picker}
      <div class="picker" role="group" aria-label={t('msg.reaktionWaehlen')}>
        {#each REACTION_EMOJIS as emoji (emoji)}
          <button type="button" aria-label={t('msg.reaktion', { emoji })} onclick={() => react(emoji)}>{emoji}</button>
        {/each}
      </div>
    {/if}
  </div>
  {#if !readonly}
    <div class="tools">
      <button class="icon-btn" type="button" use:hinweis={t('msg.reagieren.hinweis')} aria-label={t('msg.reagieren')} onclick={() => (picker = !picker)}><SmilePlus size={18} /></button>
      <button class="icon-btn" type="button" use:hinweis={t('msg.mehr.hinweis')} aria-label={t('msg.mehr')} aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><MoreHorizontal size={18} /></button>
    </div>
  {/if}
  {#if menuOpen}
    <div class="menu card" role="menu">
      <button type="button" role="menuitem" use:hinweis={t('msg.antworten.hinweis')} onclick={() => act(() => onreply(message))}><CornerUpLeft size={16} /> {t('msg.antworten')}</button>
      {#if canEdit(message, store.actor) && message.body}
        <button type="button" role="menuitem" use:hinweis={t('msg.bearbeiten.hinweis')} onclick={() => act(() => onedit(message))}><Pencil size={16} /> {t('allg.bearbeiten')}</button>
      {/if}
      {#if message.edited_at}
        <button type="button" role="menuitem" use:hinweis={t('msg.versionen.hinweis')} onclick={() => act(() => (showVersions = true))}><History size={16} /> {t('allg.verlauf')}</button>
      {/if}
      {#if message.body}
        <button type="button" role="menuitem" use:hinweis={t('msg.karteMachen.hinweis')} onclick={() => act(() => onmakecard(message))}><Lightbulb size={16} /> {t('msg.karteMachen')}</button>
      {/if}
      {#if onshowinchat && (message.idea_id || message.contribution_id)}
        <button type="button" role="menuitem" use:hinweis={t('msg.imChat.hinweis')} onclick={() => act(() => onshowinchat(message.id))}><MessageSquare size={16} /> {t('msg.imChat')}</button>
      {/if}
      {#if canDelete(message, store.actor)}
        <button type="button" role="menuitem" class="danger" use:hinweis={t('msg.loeschen.hinweis')} onclick={() => act(() => store.deleteItem('message', message.id))}><Trash2 size={16} /> {t('allg.loeschen')}</button>
      {/if}
    </div>
  {/if}
</article>

{#if showVersions}<VersionsSheet {message} onclose={() => (showVersions = false)} />{/if}

<style>
  .message { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.55rem; align-items: start; scroll-margin: 120px; }
  .message.pending { opacity: 0.7; }
  .bubble {
    min-width: 0;
    padding: 0.5rem 0.75rem 0.55rem;
    border-radius: 4px var(--radius) var(--radius) var(--radius);
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-sm);
  }
  .mine .bubble { background: color-mix(in oklab, var(--accent) 8%, var(--card)); border-color: color-mix(in oklab, var(--accent) 22%, var(--line)); }
  .highlighted .bubble { box-shadow: 0 0 0 3px var(--gold-soft), var(--shadow-sm); border-color: var(--gold); }
  header { display: flex; align-items: baseline; gap: 0.45rem; flex-wrap: wrap; font-size: 0.85rem; margin-bottom: 0.15rem; }
  .edited { border: 0; background: none; padding: 0; color: var(--ink-faint); font-size: 0.78rem; text-decoration: underline dotted; }
  .context, .quote {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    width: 100%;
    margin: 0.15rem 0 0.35rem;
    padding: 0.3rem 0.5rem;
    border: 0;
    border-left: 3px solid var(--accent);
    border-radius: 6px;
    background: var(--accent-wash);
    color: var(--ink-soft);
    font-size: 0.8rem;
    text-align: left;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .quote { border-left-color: var(--line-strong); background: var(--paper); }
  .reactions, .picker { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-top: 0.4rem; }
  .reactions button, .picker button {
    min-height: 30px;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--card-raised);
    font-size: 0.85rem;
  }
  .reactions button.mine { border-color: var(--gold); background: var(--gold-soft); }
  .picker button { font-size: 1.15rem; min-width: 40px; min-height: 40px; }
  .tools { display: flex; flex-direction: column; }
  .tools .icon-btn { width: 36px; height: 36px; color: var(--ink-faint); }
  .menu { position: absolute; right: 0; top: 2.4rem; z-index: 15; display: grid; min-width: 230px; padding: 0.3rem; }
  .menu button { display: flex; align-items: center; gap: 0.55rem; min-height: 44px; padding: 0 0.75rem; border: 0; border-radius: 10px; background: transparent; text-align: left; font-weight: 600; }
  .menu button:active { background: var(--accent-tint); }
  .menu .danger { color: var(--brick); }
</style>
