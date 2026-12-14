import type { RealtimeChannel } from '@supabase/supabase-js';
import { Api, ApiError } from './api';
import { checkAttachment, baseMimeType } from './attachments';
import { openMeeting } from './carryover';
import type { AppConfig } from './config';
import { t } from './i18n.svelte';
import { extractMentions } from './mentions';
import { unreadCount, visitBaseline } from './news';
import { applyPending } from './overlay';
import { OfflineQueue, emptyQueueState, type QueueState, type QueuedOp, type RpcName, type SendOutcome } from './queue';
import { currentSubscription, readPushEnvironment, pushSituation, subscribePush, subscriptionKeys, type PushSituation } from './push';
import { loadValue, readSession, readText, removeValue, saveValue, writeSession, writeText } from './storage';
import {
  emptySnapshot, type AppSettings, type Attachment, type Contribution, type ContributionKind, type DeletableKind, type Idea, type IdeaVersion,
  type LinkPreview, type LogoCandidate, type Member, type Message, type MessageVersion, type ReactionEmoji, type Session, type Snapshot,
} from './types';

const SNAPSHOT_KEY = 'datenstand';
const QUEUE_KEY = 'warteschlange';
const CANDIDATE_COLUMNS = 'id,name,image_url,accent_color,created_by,created_at,deleted_at,deleted_by';
const MEMBER_COLUMNS = 'id,display_name,role,created_at,last_seen_at,seen_until,chat_read_at,notify_chat_all';
const IDEA_COLUMNS = 'id,title,body,kind,attachment_id,preview_text,author_id,parent_id,tags,source_message_id,created_at,updated_at,version,deleted_at,deleted_by';
const PREVIEW_KEY = 'vorschaubilder';

type ListKey = Exclude<keyof Snapshot, 'settings' | 'myVotes'>;
type Row = Record<string, unknown>;

interface TableInfo {
  key: ListKey;
  idColumn: string;
  columns: string;
  rowKey?: (row: Row) => string;
}

const reactionKey = (row: Row) => `${String(row['message_id'])}|${String(row['member_id'])}|${String(row['emoji'])}`;

const TABLES: Record<string, TableInfo> = {
  members: { key: 'members', idColumn: 'id', columns: MEMBER_COLUMNS },
  logo_candidates: { key: 'candidates', idColumn: 'id', columns: CANDIDATE_COLUMNS },
  ideas: { key: 'ideas', idColumn: 'id', columns: IDEA_COLUMNS },
  idea_positions: { key: 'positions', idColumn: 'idea_id', columns: '*' },
  idea_links: { key: 'links', idColumn: 'id', columns: '*' },
  meetings: { key: 'meetings', idColumn: 'id', columns: '*' },
  meeting_changes: { key: 'meetingChanges', idColumn: 'id', columns: '*' },
  contributions: { key: 'contributions', idColumn: 'id', columns: '*' },
  comments: { key: 'comments', idColumn: 'id', columns: '*' },
  reactions: { key: 'reactions', idColumn: 'id', columns: '*' },
  talk_slots: { key: 'slots', idColumn: 'id', columns: '*' },
  messages: { key: 'messages', idColumn: 'id', columns: '*' },
  message_reactions: { key: 'messageReactions', idColumn: 'message_id', columns: '*', rowKey: reactionKey },
  attachments: { key: 'attachments', idColumn: 'id', columns: '*' },
  link_previews: { key: 'linkPreviews', idColumn: 'url', columns: '*' },
};

const RPC_TABLE: Partial<Record<RpcName, string>> = {
  create_idea: 'ideas',
  update_idea: 'ideas',
  move_idea: 'idea_positions',
  create_link: 'idea_links',
  rename_link: 'idea_links',
  set_reaction: 'reactions',
  change_meeting: 'meetings',
  add_contribution: 'contributions',
  update_contribution: 'contributions',
  set_contribution_status: 'contributions',
  send_message: 'messages',
  edit_message: 'messages',
  set_message_reaction: 'message_reactions',
  add_slot: 'talk_slots',
};

const KIND_TABLE: Record<DeletableKind, string> = {
  idea: 'ideas', link: 'idea_links', comment: 'comments', contribution: 'contributions', logo: 'logo_candidates',
  message: 'messages', slot: 'talk_slots',
};

interface JoinResult {
  ok: boolean;
  reason?: string;
  member_id?: string;
  token?: string;
}

const JOIN_REASONS: Record<string, string> = {
  invite_code: 'join.fehler.einladung',
  moderator_code: 'join.fehler.moderator',
  name: 'join.fehler.name',
  rate_limited: 'join.fehler.zuViele',
  not_configured: 'join.fehler.nichtEingerichtet',
};

function joinFehler(reason: string | undefined, fallback: string): string {
  const key = JOIN_REASONS[reason ?? ''];
  return t(key ?? fallback);
}

function keyOf(info: TableInfo): (row: Row) => string {
  return info.rowKey ?? ((row) => String(row[info.idColumn]));
}

function mergeRows<T>(rows: T[], incoming: T[], key: (row: Row) => string): T[] {
  const byKey = new Map(incoming.map((row) => [key(row as Row), row]));
  const merged = rows.map((row) => {
    const rowKey = key(row as Row);
    const next = byKey.get(rowKey);
    if (next) byKey.delete(rowKey);
    return next ?? row;
  });
  return [...merged, ...byKey.values()];
}

const byId = (row: Row) => String(row['id']);

export interface NewIdeaOptions {
  position?: { x: number; y: number };
  parentId?: string | null;
  tags?: string[];
  sourceMessageId?: string | null;
}

export interface DocumentIdeaOptions {
  mimeType: string;
  title: string;
  tags: string[];
  previewText: string | null;
  previewImage: string | null;
  position: { x: number; y: number };
}

export interface MessageDraft {
  ideaId?: string | null;
  contributionId?: string | null;
  body: string;
  replyToId?: string | null;
  attachmentId?: string | null;
}

class AppStore {
  config: AppConfig | null = null;
  session = $state<Session | null>(null);
  data = $state<Snapshot>(emptySnapshot());
  queueState = $state<QueueState>(emptyQueueState());
  online = $state(true);
  live = $state(false);
  ready = $state(false);
  toast = $state<string | null>(null);
  signedOutReason = $state<string | null>(null);
  previewImages = $state<Record<string, string | null>>({});
  since = $state<string | null>(null);

  view = $derived(applyPending(this.data, this.queueState.pending, this.session?.memberId ?? null));
  me = $derived<Member | null>(this.view.data.members.find((member) => member.id === this.session?.memberId) ?? null);
  actor = $derived(this.me ? { memberId: this.me.id, role: this.me.role } : null);
  currentMeeting = $derived(openMeeting(this.view.data.meetings));
  winningLogo = $derived<LogoCandidate | null>(
    this.view.data.candidates.find((candidate) => candidate.id === this.view.data.settings?.winning_logo_id) ?? null,
  );
  unreadChat = $derived(unreadCount(this.view.data.messages, this.me?.chat_read_at ?? null, this.me?.id ?? null));

  private api: Api | null = null;
  private queue: OfflineQueue | null = null;
  private channel: RealtimeChannel | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private refetchIds = new Map<string, Set<string>>();
  private refetchTimer: ReturnType<typeof setTimeout> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private readTimer: ReturnType<typeof setTimeout> | null = null;
  private visitMarked = false;
  private previewRequests = new Set<string>();
  private signedUrls = new Map<string, { url: string; expires: number }>();

  async start(config: AppConfig): Promise<void> {
    this.config = config;
    this.online = navigator.onLine;
    window.addEventListener('online', () => this.handleOnline(true));
    window.addEventListener('offline', () => this.handleOnline(false));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.session) void this.catchUp();
    });
    const session = readSession();
    if (session) await this.openSession(session);
    this.ready = true;
  }

  async join(inviteCode: string, displayName: string, moderatorCode: string): Promise<string | null> {
    if (!this.config) return t('store.appNichtEingerichtet');
    const api = new Api(this.config, null);
    try {
      const result = await api.rpc<JoinResult>('join_stammtisch', {
        p_invite_code: inviteCode, p_display_name: displayName, p_moderator_code: moderatorCode || null,
      });
      if (!result.ok || !result.token || !result.member_id) return joinFehler(result.reason, 'store.beitrittNicht');
      const session = { token: result.token, memberId: result.member_id };
      writeSession(session);
      this.signedOutReason = null;
      await this.openSession(session);
      return null;
    } catch (error) {
      return error instanceof ApiError && error.kind === 'network' ? t('store.keineVerbindungSpaeter') : String((error as Error).message);
    }
  }

  async signOut(): Promise<void> {
    try {
      const subscription = await currentSubscription();
      if (subscription) await this.api?.rpc('remove_push_subscription', { p_endpoint: subscription.endpoint });
      await this.api?.rpc('sign_out');
    } catch (error) {
      console.warn('Abmelden am Server nicht möglich', error);
    }
    await this.closeSession(null);
  }

  private async openSession(session: Session): Promise<void> {
    if (!this.config) return;
    this.session = session;
    this.api = new Api(this.config, session.token);
    this.visitMarked = false;
    const cached = await loadValue<Snapshot>(SNAPSHOT_KEY);
    if (cached) this.data = { ...emptySnapshot(), ...cached };
    this.previewImages = (await loadValue<Record<string, string | null>>(PREVIEW_KEY)) ?? {};
    this.queue = new OfflineQueue(
      { load: () => loadValue<QueueState>(QUEUE_KEY), save: (state) => saveValue(QUEUE_KEY, state) },
      {
        send: (op) => this.sendOp(op),
        onChange: (state) => {
          this.queueState = { pending: [...state.pending], conflicts: [...state.conflicts], failed: [...state.failed] };
        },
        onSent: (op, row) => this.applySent(op, row),
        schedule: (callback, delayMs) => setTimeout(callback, delayMs),
      },
    );
    await this.queue.init();
    this.connectLive();
    await this.catchUp();
  }

  private async closeSession(reason: string | null): Promise<void> {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    await this.api?.close();
    this.api = null;
    this.queue = null;
    this.channel = null;
    this.live = false;
    writeSession(null);
    await Promise.all([removeValue(SNAPSHOT_KEY), removeValue(QUEUE_KEY), removeValue(PREVIEW_KEY)]);
    this.data = emptySnapshot();
    this.previewImages = {};
    this.queueState = emptyQueueState();
    this.session = null;
    this.since = null;
    this.signedOutReason = reason;
  }

  private async markVisit(api: Api, memberId: string): Promise<void> {
    if (this.visitMarked) return;
    this.visitMarked = true;
    const localKey = `stammtisch.besuch.${memberId}`;
    const local = readText(localKey);
    const server = await api.rpc<string | null>('mark_visit').catch(() => null);
    this.since = visitBaseline(local, server);
    writeText(localKey, new Date().toISOString());
  }

  private connectLive(): void {
    if (!this.api || !this.config) return;
    this.channel = this.api.subscribe(
      (table, id) => this.scheduleRefetch(table, id),
      (live) => {
        const reconnected = live && !this.live;
        this.live = live;
        if (reconnected) void this.refreshAll();
      },
    );
    this.pollTimer = setInterval(() => {
      if (!this.live && this.online && document.visibilityState === 'visible') void this.refreshAll();
    }, this.config.pollMs);
  }

  private handleOnline(online: boolean): void {
    this.online = online;
    if (online && this.session) void this.catchUp();
  }

  private async catchUp(): Promise<void> {
    await this.queue?.flush();
    await this.refreshAll();
  }

  async refreshAll(): Promise<void> {
    const api = this.api;
    const memberId = this.session?.memberId;
    if (!api || !memberId) return;
    try {
      const info = await api.rpc<Member | null>('session_info');
      if (!info) {
        await this.closeSession(t('store.anmeldungUngueltig'));
        return;
      }
      await this.markVisit(api, memberId);
      await api.rpc('ensure_meeting');
      const [members, settings, candidates, votes, ideas, positions, links, meetings, meetingChanges, contributions, comments, reactions,
        slots, messages, messageReactions, attachments, linkPreviews] = await Promise.all([
        api.select<Member>('members', MEMBER_COLUMNS),
        api.select<AppSettings>('app_settings'),
        api.select<LogoCandidate>('logo_candidates', CANDIDATE_COLUMNS),
        api.select<{ candidate_id: string }>('logo_votes', 'candidate_id', { member_id: memberId }),
        api.select<Idea>('ideas', IDEA_COLUMNS),
        api.select<Snapshot['positions'][number]>('idea_positions'),
        api.select<Snapshot['links'][number]>('idea_links'),
        api.select<Snapshot['meetings'][number]>('meetings'),
        api.select<Snapshot['meetingChanges'][number]>('meeting_changes'),
        api.select<Contribution>('contributions'),
        api.select<Snapshot['comments'][number]>('comments'),
        api.select<Snapshot['reactions'][number]>('reactions'),
        api.select<Snapshot['slots'][number]>('talk_slots'),
        api.select<Message>('messages'),
        api.select<Snapshot['messageReactions'][number]>('message_reactions'),
        api.select<Attachment>('attachments'),
        api.select<LinkPreview>('link_previews'),
      ]);
      if (this.api !== api) return;
      this.data = {
        members, settings: settings[0] ?? null, candidates, myVotes: votes.map((vote) => vote.candidate_id),
        ideas, positions, links, meetings, meetingChanges, contributions, comments, reactions,
        slots, messages, messageReactions, attachments, linkPreviews,
      };
      this.persistSoon();
      void this.loadPreviewImages();
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'unauthorized') {
        await this.closeSession(error.message);
      } else if (!(error instanceof ApiError && error.kind === 'network')) {
        console.error('Laden fehlgeschlagen', error);
      }
    }
  }

  private scheduleRefetch(table: string, id: string): void {
    const ids = this.refetchIds.get(table) ?? new Set<string>();
    ids.add(id);
    this.refetchIds.set(table, ids);
    this.refetchTimer ??= setTimeout(() => {
      this.refetchTimer = null;
      const batch = this.refetchIds;
      this.refetchIds = new Map();
      void this.refetch(batch);
    }, 150);
  }

  private async refetch(batch: Map<string, Set<string>>): Promise<void> {
    const api = this.api;
    if (!api) return;
    for (const [table, ids] of batch) {
      try {
        if (table === 'app_settings') {
          const rows = await api.select<AppSettings>('app_settings');
          this.data.settings = rows[0] ?? null;
          continue;
        }
        const info = TABLES[table];
        if (!info) continue;
        const rows = await api.select<Row>(table, info.columns, { [info.idColumn]: [...ids] });
        this.replaceRows(info, rows, ids);
        if (table === 'ideas') void this.loadPreviewImages();
      } catch (error) {
        console.warn('Nachladen fehlgeschlagen', table, error);
      }
    }
    this.persistSoon();
  }

  private replaceRows(info: TableInfo, rows: Row[], requested: Set<string>): void {
    const key = keyOf(info);
    const returned = new Set(rows.map(key));
    const current = this.data[info.key] as unknown as Row[];
    const kept = current.filter((row) => !requested.has(String(row[info.idColumn])) || returned.has(key(row)));
    (this.data[info.key] as unknown) = mergeRows(kept, rows, key);
  }

  private mergeIn(info: TableInfo, rows: Row[]): void {
    (this.data[info.key] as unknown) = mergeRows(this.data[info.key] as unknown as Row[], rows, keyOf(info));
  }

  private persistSoon(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => void saveValue(SNAPSHOT_KEY, $state.snapshot(this.data)), 500);
  }

  private async sendOp(op: QueuedOp): Promise<SendOutcome> {
    const api = this.api;
    if (!api || !navigator.onLine) return { kind: 'retry', message: 'offline' };
    try {
      const result = await api.rpc<{ status?: string; row?: Row } | null>(op.rpc, op.args);
      if (result?.status === 'conflict' && result.row) return { kind: 'conflict', current: result.row };
      return { kind: 'done', row: result?.row };
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.kind === 'network') return { kind: 'retry', message: error.message };
        if (error.kind === 'unauthorized') {
          await this.closeSession(error.message);
          return { kind: 'retry', message: error.message };
        }
        return { kind: 'rejected', message: error.message };
      }
      return { kind: 'rejected', message: String(error) };
    }
  }

  private applySent(op: QueuedOp, row: unknown): void {
    if (!row || typeof row !== 'object') return;
    const table = op.rpc === 'delete_item' || op.rpc === 'restore_item'
      ? KIND_TABLE[op.args['p_kind'] as DeletableKind]
      : RPC_TABLE[op.rpc];
    const info = table ? TABLES[table] : undefined;
    if (!info) return;
    this.mergeIn(info, [row as Row]);
    if (op.rpc === 'change_meeting') void this.reloadMeetingChanges(String(op.args['p_meeting_id']));
    if (op.rpc === 'create_idea' && op.args['p_parent_id']) void this.reloadLinksOf(String(op.args['p_id']));
    this.persistSoon();
  }

  private async reloadLinksOf(ideaId: string): Promise<void> {
    const rows = await this.api?.select<Row>('idea_links', '*', { source_id: ideaId });
    if (rows) this.data.links = mergeRows(this.data.links, rows as unknown as Snapshot['links'], byId);
  }

  private async reloadMeetingChanges(meetingId: string): Promise<void> {
    const rows = await this.api?.select<Snapshot['meetingChanges'][number]>('meeting_changes', '*', { meeting_id: meetingId });
    if (rows) this.data.meetingChanges = mergeRows(this.data.meetingChanges, rows, byId);
  }

  private enqueue(rpc: RpcName, args: Record<string, unknown>, summary: string): void {
    if (!this.queue) return;
    const op: QueuedOp = { id: crypto.randomUUID(), rpc, args: $state.snapshot(args), createdAt: new Date().toISOString(), attempts: 0, summary };
    void this.queue.enqueue(op);
    if (!this.online) this.showToast(t('store.offlineGespeichert'));
  }

  resolveConflict(opId: string, choice: 'mine' | 'theirs'): void {
    void this.queue?.resolveConflict(opId, choice);
  }

  dismissFailed(opId: string): void {
    void this.queue?.dismissFailed(opId);
  }

  createIdea(title: string, body: string, options: NewIdeaOptions = {}): string {
    const id = crypto.randomUUID();
    this.enqueue('create_idea', {
      p_id: id, p_title: title, p_body: body, p_x: options.position?.x ?? null, p_y: options.position?.y ?? null,
      p_parent_id: options.parentId ?? null, p_tags: options.tags ?? [], p_source_message_id: options.sourceMessageId ?? null,
    }, t('op.karteAnlegen', { titel: title }));
    return id;
  }

  updateIdea(id: string, title: string, body: string, expectedVersion: number, tags: string[]): void {
    this.enqueue('update_idea', { p_id: id, p_title: title, p_body: body, p_expected_version: expectedVersion, p_tags: tags }, t('op.karteAendern', { titel: title }));
  }

  moveIdea(id: string, x: number, y: number): void {
    this.enqueue('move_idea', { p_id: id, p_x: Math.round(x), p_y: Math.round(y) }, t('op.karteVerschieben'));
  }

  createLink(sourceId: string, targetId: string, label: string): void {
    this.enqueue('create_link', { p_id: crypto.randomUUID(), p_source_id: sourceId, p_target_id: targetId, p_label: label || null }, t('op.verknuepfen'));
  }

  renameLink(id: string, label: string): void {
    this.enqueue('rename_link', { p_id: id, p_label: label || null }, t('op.beschriften'));
  }

  setReaction(target: { ideaId?: string; contributionId?: string; slotId?: string }, active: boolean): void {
    this.enqueue('set_reaction', {
      p_idea_id: target.ideaId ?? null, p_contribution_id: target.contributionId ?? null, p_slot_id: target.slotId ?? null, p_active: active,
    }, t('op.daumen'));
  }

  changeMeeting(meetingId: string, startsAt: string | null, location: string, reason: string, expectedVersion: number): void {
    this.enqueue('change_meeting', {
      p_meeting_id: meetingId, p_starts_at: startsAt, p_location: location, p_reason: reason, p_expected_version: expectedVersion,
    }, t('op.terminAendern'));
  }

  addContribution(meetingId: string, kind: ContributionKind, title: string, body: string, ideaId: string | null, tags: string[]): void {
    this.enqueue('add_contribution', {
      p_id: crypto.randomUUID(), p_meeting_id: meetingId, p_kind: kind, p_title: title, p_body: body, p_idea_id: ideaId, p_tags: tags,
    }, t('op.beitragAnlegen', { titel: title }));
  }

  updateContribution(item: Contribution, kind: ContributionKind, title: string, body: string, ideaId: string | null, tags: string[]): void {
    this.enqueue('update_contribution', {
      p_id: item.id, p_kind: kind, p_title: title, p_body: body, p_idea_id: ideaId, p_expected_version: item.version, p_tags: tags,
    }, t('op.beitragAendern', { titel: title }));
  }

  setContributionStatus(id: string, status: 'offen' | 'erledigt'): void {
    this.enqueue('set_contribution_status', { p_id: id, p_status: status }, t(status === 'erledigt' ? 'op.abhaken' : 'op.oeffnen'));
  }

  addSlot(meetingId: string, title: string, durationMinutes: number): void {
    this.enqueue('add_slot', { p_id: crypto.randomUUID(), p_meeting_id: meetingId, p_title: title, p_duration_minutes: durationMinutes }, t('op.slot', { titel: title }));
  }

  sendMessage(draft: MessageDraft): string {
    const id = crypto.randomUUID();
    this.enqueue('send_message', {
      p_id: id, p_idea_id: draft.ideaId ?? null, p_contribution_id: draft.contributionId ?? null, p_body: draft.body,
      p_reply_to_id: draft.replyToId ?? null, p_mentions: extractMentions(draft.body, this.view.data.members),
      p_attachment_id: draft.attachmentId ?? null,
    }, t('op.nachricht', { text: draft.body.slice(0, 40) || t('allg.anhang') }));
    return id;
  }

  editMessage(message: Message, body: string): void {
    this.enqueue('edit_message', {
      p_id: message.id, p_body: body, p_mentions: extractMentions(body, this.view.data.members), p_expected_version: message.version,
    }, t('op.nachrichtAendern', { text: body.slice(0, 40) }));
  }

  reactToMessage(messageId: string, emoji: ReactionEmoji, active: boolean): void {
    this.enqueue('set_message_reaction', { p_message_id: messageId, p_emoji: emoji, p_active: active }, t('op.reaktion', { emoji }));
  }

  deleteItem(kind: DeletableKind, id: string): void {
    this.enqueue('delete_item', { p_kind: kind, p_id: id }, t('op.papierkorb'));
    this.showToast(t('store.papierkorbToast'));
  }

  restoreItem(kind: DeletableKind, id: string): void {
    this.enqueue('restore_item', { p_kind: kind, p_id: id }, t('op.wiederherstellen'));
  }

  markChatRead(): void {
    if (this.readTimer || this.unreadChat === 0) return;
    this.readTimer = setTimeout(async () => {
      this.readTimer = null;
      try {
        const result = await this.api?.rpc<{ row: Member }>('mark_chat_read');
        if (result?.row) this.data.members = mergeRows(this.data.members, [result.row], byId);
      } catch (error) {
        console.warn('Gelesen-Marke nicht gesetzt', error);
      }
    }, 800);
  }

  private async callOnline<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    if (!this.api) throw new ApiError(t('store.nichtAngemeldet'), 'unauthorized', '');
    return this.api.rpc<T>(fn, args);
  }

  async castVotes(candidateIds: string[]): Promise<void> {
    await this.callOnline('cast_logo_votes', { p_candidate_ids: candidateIds });
    this.data.myVotes = [...candidateIds];
    this.persistSoon();
  }

  logoResults(): Promise<{ voters: number; tally: { candidate_id: string; votes: number }[] }> {
    return this.callOnline('logo_results');
  }

  async releaseResults(winnerId: string | null): Promise<{ status: 'ok' | 'tie'; candidates?: string[]; winner?: string }> {
    const result = await this.callOnline<{ status: 'ok' | 'tie'; candidates?: string[]; winner?: string }>('release_logo_results', { p_winner_id: winnerId });
    if (result.status === 'ok') await this.refreshAll();
    return result;
  }

  async addCandidate(name: string, imageData: string, accent: string): Promise<void> {
    const row = await this.callOnline<LogoCandidate>('add_logo_candidate', { p_id: crypto.randomUUID(), p_name: name, p_image_data: imageData, p_accent_color: accent });
    this.data.candidates = mergeRows(this.data.candidates, [row], byId);
  }

  async candidateImage(id: string): Promise<string | null> {
    const rows = await this.api?.select<{ image_data: string | null }>('logo_candidates', 'image_data', { id });
    return rows?.[0]?.image_data ?? null;
  }

  async setProjectTitle(title: string): Promise<void> {
    this.data.settings = await this.callOnline<AppSettings>('set_project_title', { p_title: title });
  }

  async pinIdea(ideaId: string | null): Promise<void> {
    this.data.settings = await this.callOnline<AppSettings>('set_pinned_idea', { p_idea_id: ideaId });
  }

  async setSlotOrder(meetingId: string, ids: string[]): Promise<void> {
    await this.callOnline('set_slot_order', { p_meeting_id: meetingId, p_ids: ids });
    const rows = await this.api?.select<Snapshot['slots'][number]>('talk_slots', '*', { meeting_id: meetingId });
    if (rows) this.data.slots = mergeRows(this.data.slots, rows, byId);
  }

  async setInviteCode(code: string): Promise<void> {
    await this.callOnline('set_invite_code', { p_new_code: code });
  }

  async claimModerator(code: string): Promise<string | null> {
    const result = await this.callOnline<JoinResult>('claim_moderator', { p_moderator_code: code });
    if (!result.ok) return joinFehler(result.reason, 'store.nichtMoeglich');
    await this.refreshAll();
    return null;
  }

  async rename(displayName: string): Promise<void> {
    const member = await this.callOnline<Member>('rename_me', { p_display_name: displayName });
    this.data.members = mergeRows(this.data.members, [member], byId);
  }

  async setNotifyChatAll(enabled: boolean): Promise<void> {
    const member = await this.callOnline<Member>('set_notify_chat_all', { p_enabled: enabled });
    this.data.members = mergeRows(this.data.members, [member], byId);
  }

  async archiveMeeting(meetingId: string): Promise<{ carried: number }> {
    const result = await this.callOnline<{ carried: number }>('archive_meeting', { p_meeting_id: meetingId });
    await this.refreshAll();
    return result;
  }

  async ideaVersions(ideaId: string): Promise<IdeaVersion[]> {
    const rows = (await this.api?.select<IdeaVersion>('idea_versions', '*', { idea_id: ideaId })) ?? [];
    return rows.sort((a, b) => b.version - a.version);
  }

  async messageVersions(messageId: string): Promise<MessageVersion[]> {
    const rows = (await this.api?.select<MessageVersion>('message_versions', '*', { message_id: messageId })) ?? [];
    return rows.sort((a, b) => b.version - a.version);
  }

  async uploadAttachment(file: Blob, fileName: string, type?: string): Promise<string> {
    const api = this.api;
    if (!api) throw new ApiError(t('store.nichtAngemeldet'), 'unauthorized', '');
    const mimeType = baseMimeType(type ?? file.type);
    const kind = checkAttachment({ size: file.size, type: mimeType });
    const id = crypto.randomUUID();
    const registered = await api.rpc<{ row: Attachment }>('register_attachment', {
      p_id: id, p_kind: kind, p_mime_type: mimeType, p_size_bytes: file.size, p_file_name: fileName,
    });
    const { url } = await api.callFunction<{ url: string }>('anhang', { action: 'hochladen', id });
    await api.uploadSigned(url, file, mimeType);
    await api.rpc('confirm_attachment', { p_id: id });
    this.data.attachments = mergeRows(this.data.attachments, [{ ...registered.row, uploaded_at: new Date().toISOString() }], byId);
    return id;
  }

  async createDocumentIdea(file: File, options: DocumentIdeaOptions): Promise<string> {
    const attachmentId = await this.uploadAttachment(file, file.name, options.mimeType);
    const id = crypto.randomUUID();
    const result = await this.callOnline<{ row: Idea }>('create_document_idea', {
      p_id: id,
      p_title: options.title,
      p_attachment_id: attachmentId,
      p_preview_text: options.previewText,
      p_preview_image_data: options.previewImage,
      p_x: Math.round(options.position.x),
      p_y: Math.round(options.position.y),
      p_tags: options.tags,
    });
    this.previewImages = { ...this.previewImages, [id]: options.previewImage };
    void saveValue(PREVIEW_KEY, $state.snapshot(this.previewImages));
    this.data.ideas = mergeRows(this.data.ideas, [result.row], byId);
    this.data.positions = mergeRows(
      this.data.positions,
      [{
        idea_id: id,
        x: Math.round(options.position.x),
        y: Math.round(options.position.y),
        updated_by: this.session?.memberId ?? '',
        updated_at: new Date().toISOString(),
      }],
      (row) => String(row['idea_id']),
    );
    this.persistSoon();
    return id;
  }

  async loadPreviewImages(): Promise<void> {
    const api = this.api;
    const ids = this.data.ideas.filter((idea) => idea.kind === 'dokument' && !(idea.id in this.previewImages)).map((idea) => idea.id);
    if (!api || ids.length === 0) return;
    try {
      const rows = await api.select<{ id: string; preview_image_data: string | null }>('ideas', 'id,preview_image_data', { id: ids });
      if (this.api !== api) return;
      const next = { ...this.previewImages };
      for (const row of rows) next[row.id] = row.preview_image_data;
      this.previewImages = next;
      void saveValue(PREVIEW_KEY, $state.snapshot(next));
    } catch (error) {
      console.warn('Vorschaubilder nicht geladen', error);
    }
  }

  async attachmentText(attachmentId: string): Promise<string> {
    const response = await fetch(await this.attachmentUrl(attachmentId));
    if (!response.ok) throw new Error(t('store.dateiNichtLadbar'));
    return response.text();
  }

  async attachmentUrl(attachmentId: string): Promise<string> {
    const cached = this.signedUrls.get(attachmentId);
    if (cached && cached.expires > Date.now()) return cached.url;
    if (!this.api) throw new ApiError(t('store.nichtAngemeldet'), 'unauthorized', '');
    const { url } = await this.api.callFunction<{ url: string }>('anhang', { action: 'laden', id: attachmentId });
    this.signedUrls.set(attachmentId, { url, expires: Date.now() + 50 * 60_000 });
    return url;
  }

  async requestLinkPreview(url: string): Promise<void> {
    if (!this.api || this.previewRequests.has(url) || this.data.linkPreviews.some((preview) => preview.url === url)) return;
    this.previewRequests.add(url);
    try {
      const row = await this.api.callFunction<LinkPreview>('linkvorschau', { url });
      if (row?.url) this.data.linkPreviews = mergeRows(this.data.linkPreviews, [row], (entry) => String(entry['url']));
    } catch (error) {
      console.warn('Linkvorschau nicht verfügbar', error);
    }
  }

  async pushState(): Promise<{ situation: PushSituation; devices: number }> {
    const vapid = this.config?.vapidPublicKey ?? '';
    const subscription = await currentSubscription().catch(() => null);
    const situation = pushSituation(readPushEnvironment(vapid, subscription !== null));
    const status = await this.api?.rpc<{ devices: number }>('push_status').catch(() => null);
    return { situation, devices: status?.devices ?? 0 };
  }

  async enablePush(): Promise<void> {
    const vapid = this.config?.vapidPublicKey ?? '';
    if (!vapid) throw new Error(t('store.pushNicht'));
    const keys = subscriptionKeys(await subscribePush(vapid));
    await this.callOnline('save_push_subscription', { p_endpoint: keys.endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_user_agent: navigator.userAgent });
  }

  async disablePush(): Promise<void> {
    const subscription = await currentSubscription();
    if (!subscription) return;
    await this.callOnline('remove_push_subscription', { p_endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }

  showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), 4000);
  }

  memberName(id: string | null | undefined): string {
    return this.view.data.members.find((member) => member.id === id)?.display_name ?? t('store.unbekannt');
  }
}

export const store = new AppStore();
