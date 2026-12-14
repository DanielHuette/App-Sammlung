<script lang="ts">
  import { t } from './lib/i18n.svelte';
  import { CalendarDays, Clock, Lightbulb, Menu, MessagesSquare, WifiOff } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import ChatView from './components/chat/ChatView.svelte';
  import IdeasView from './components/ideas/IdeasView.svelte';
  import Join from './components/Join.svelte';
  import Start from './components/Start.svelte';
  import LogoVote from './components/LogoVote.svelte';
  import MeetingView from './components/meeting/MeetingView.svelte';
  import MoreView from './components/more/MoreView.svelte';
  import Erklaerung from './components/hilfe/Erklaerung.svelte';
  import Atmosphaere from './components/shared/Atmosphaere.svelte';
  import Hintergrund from './components/shared/Hintergrund.svelte';
  import SyncNotice from './components/shared/SyncNotice.svelte';
  import Toast from './components/shared/Toast.svelte';
  import Watermark from './components/shared/Watermark.svelte';
  import { hinweis } from './lib/aktionen/hinweis';
  import { ripple } from './lib/aktionen/ripple';
  import { FALLBACK_ACCENT } from './lib/color';
  import { erklaerung } from './lib/erklaerung.svelte';
  import { ConfigError, loadConfig } from './lib/config';
  import { countNovel } from './lib/news';
  import { store } from './lib/store.svelte';
  import { needsToVote } from './lib/voting';

  type Tab = 'ideen' | 'stammtisch' | 'chat' | 'mehr';
  const TABS = $derived<{ id: Tab; label: string; name: string; hint: string }[]>([
    { id: 'ideen', label: t('tab.ideen'), name: t('tab.ideen'), hint: t('tab.ideen.hinweis') },
    { id: 'stammtisch', label: t('tab.stammtisch'), name: t('tab.stammtisch.name'), hint: t('tab.stammtisch.hinweis') },
    { id: 'chat', label: t('tab.chat'), name: t('tab.chat'), hint: t('tab.chat.hinweis') },
    { id: 'mehr', label: t('tab.mehr'), name: t('tab.mehr'), hint: t('tab.mehr.hinweis') },
  ]);

  let configError = $state<string | null>(null);
  let tab = $state<Tab>('ideen');
  let voteLater = $state(false);
  let startGesehen = $state(false);
  let focusIdeaId = $state<string | null>(null);
  let focusContributionId = $state<string | null>(null);
  let focusMessageId = $state<string | null>(null);

  const inBereichen = $derived(store.ready && store.session !== null && !configError);
  const showVote = $derived(
    store.me !== null && !voteLater && needsToVote(store.view.data.settings, store.view.data.candidates, store.view.data.myVotes),
  );
  const pendingCount = $derived(store.queueState.pending.length);
  const me = $derived(store.session?.memberId ?? null);
  const badges = $derived<Record<Tab, number>>({
    ideen: countNovel(store.view.data.ideas, store.since, me),
    stammtisch: countNovel(
      store.view.data.contributions.filter((item) => item.meeting_id === store.currentMeeting?.id),
      store.since, me,
    ) + countNovel(store.view.data.slots.filter((slot) => slot.meeting_id === store.currentMeeting?.id), store.since, me),
    chat: store.unreadChat,
    mehr: 0,
  });

  function applyHash(): void {
    const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const params = new URLSearchParams(query);
    tab = path === 'stammtisch' || path === 'chat' || path === 'mehr' ? path : 'ideen';
    focusIdeaId = params.get('karte');
    focusContributionId = params.get('beitrag');
    focusMessageId = params.get('nachricht');
    if (query) history.replaceState(history.state, '', `#/${tab}`);
  }

  function selectTab(next: Tab): void {
    tab = next;
    history.replaceState(history.state, '', `#/${next}`);
    window.scrollTo({ top: 0 });
  }

  function openIdea(ideaId: string): void {
    focusIdeaId = ideaId;
    selectTab('ideen');
  }

  function openContribution(contributionId: string): void {
    focusContributionId = contributionId;
    selectTab('stammtisch');
  }

  function showInChat(messageId: string): void {
    selectTab('chat');
    focusMessageId = messageId;
  }

  $effect(() => {
    if (inBereichen && !showVote) erklaerung.beimStart();
  });

  $effect(() => {
    document.documentElement.style.setProperty('--accent', store.winningLogo?.accent_color ?? FALLBACK_ACCENT);
  });

  $effect(() => {
    document.title = store.view.data.settings ? `${store.view.data.settings.project_title} · ${t('app.titel')}` : t('app.titel');
  });

  function onHashChange(): void {
    if (location.hash.includes('?')) applyHash();
  }

  onMount(() => {
    applyHash();
    window.addEventListener('hashchange', onHashChange);
    try {
      void store.start(loadConfig());
    } catch (error) {
      if (error instanceof ConfigError) configError = error.message;
      else throw error;
    }
    return () => window.removeEventListener('hashchange', onHashChange);
  });
</script>

{#if configError}
  <main class="setup">
    <h1>{t('app.nichtEingerichtet')}</h1>
    <p>{configError}</p>
  </main>
{:else if !store.ready}
  <div class="boot" aria-label={t('app.laedt')}></div>
{:else if !startGesehen}
  <Start onweiter={() => (startGesehen = true)} />
{:else if !store.session}
  <Join />
{:else if showVote}
  <LogoVote onlater={() => (voteLater = true)} />
{:else}
  <Hintergrund />
  <Watermark />
  <div class="shell buehne-text">
    <header class="topbar">
      <div class="titles">
        <p class="overline">{t('app.titel')}</p>
        <h1>{store.view.data.settings?.project_title ?? t('app.unserProjekt')}</h1>
      </div>
      <div class="status">
        {#if !store.online}
          <span class="chip offline"><WifiOff size={14} /> {t('app.offline')}</span>
        {:else if pendingCount > 0}
          <span class="chip"><Clock size={14} /> {t('app.wirdGesendet', { n: pendingCount })}</span>
        {/if}
        <Atmosphaere />
      </div>
    </header>
    <div class="notices"><SyncNotice /></div>
    <main class="content" class:chat={tab === 'chat'}>
      {#if tab === 'ideen'}
        <IdeasView bind:focusIdeaId onshowinchat={showInChat} />
      {:else if tab === 'stammtisch'}
        <MeetingView bind:focusContributionId onopenidea={openIdea} onshowinchat={showInChat} />
      {:else if tab === 'chat'}
        <ChatView bind:focusMessageId onopenidea={openIdea} onopencontribution={openContribution} />
      {:else}
        <MoreView onvote={() => (voteLater = false)} />
      {/if}
    </main>
  </div>
  <nav class="tabbar buehne-text" aria-label={t('tab.leiste')}>
    {#each TABS as item (item.id)}
      <button
        type="button"
        class:active={tab === item.id}
        aria-current={tab === item.id ? 'page' : undefined}
        aria-label={badges[item.id] > 0 ? t('tab.neu', { name: item.name, n: badges[item.id] }) : item.name}
        use:hinweis={item.hint}
        onclick={() => selectTab(item.id)}
      >
        <span class="icon">
          {#if item.id === 'ideen'}<Lightbulb size={22} />{:else if item.id === 'stammtisch'}<CalendarDays size={22} />{:else if item.id === 'chat'}<MessagesSquare size={22} />{:else}<Menu size={22} />{/if}
          {#if badges[item.id] > 0}<span class="badge" aria-hidden="true">{badges[item.id] > 99 ? '99+' : badges[item.id]}</span>{/if}
        </span>
        <span>{item.label}</span>
      </button>
    {/each}
  </nav>
{/if}
{#if inBereichen && erklaerung.offen}<Erklaerung />{/if}
<Toast />
<svelte:body use:ripple={{ bereich: 'button, .tippbar' }} />

<style>
  .setup { max-width: 520px; margin: 20vh auto; padding: 0 1.25rem; display: grid; gap: 0.75rem; }
  .boot { min-height: 100dvh; background: #0d0806; }
  .shell {
    position: relative;
    min-height: 100dvh;
    padding-bottom: calc(var(--tabbar-height) + var(--safe-bottom) + 88px);
  }
  .shell:has(.content.chat) { padding-bottom: calc(var(--tabbar-height) + var(--safe-bottom)); }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.75rem;
    padding: calc(0.8rem + var(--safe-top)) 0.75rem 0.7rem 1rem;
    background: rgb(22 13 7 / 0.97);
    border-bottom: 1px solid rgb(255 220 170 / 0.14);
  }
  .titles { min-width: 0; }
  .overline { font-size: 0.7rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent-strong); }
  .topbar h1 { font-size: 1.35rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .status { flex: none; display: flex; align-items: center; gap: 0.25rem; }
  .offline { background: var(--brick-tint); color: var(--brick); }
  .notices { padding: 0 1rem; margin-top: 0.75rem; }
  .notices:empty { display: none; }
  .content { max-width: 960px; margin: 0 auto; padding: 0 1rem; }
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    height: calc(var(--tabbar-height) + var(--safe-bottom));
    padding-bottom: var(--safe-bottom);
    background: rgb(22 13 7 / 0.985);
    border-top: 1px solid rgb(255 220 170 / 0.14);
  }
  .tabbar button {
    display: grid;
    place-items: center;
    align-content: center;
    gap: 0.15rem;
    border: 0;
    background: transparent;
    color: var(--ink-faint);
    font-size: 0.72rem;
    font-weight: 600;
    transition: color 120ms ease, transform 120ms ease;
  }
  .tabbar button:active { transform: translateY(1px) scale(0.985); }
  .icon { position: relative; display: inline-grid; }
  .badge {
    position: absolute;
    top: -6px;
    left: 14px;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--brick);
    color: #fffaf1;
    font-size: 0.68rem;
    font-weight: 800;
    line-height: 18px;
    text-align: center;
  }
  .tabbar button.active { color: var(--accent-strong); }
  .tabbar button.active :global(svg) { stroke-width: 2.4; }
</style>
