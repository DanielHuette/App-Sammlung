import type {
  AppSettings, Contribution, Idea, LogoCandidate, Meeting, Member, Message, MessageReaction, Reaction, TalkSlot,
} from '../src/lib/types';

export const ALICE = '00000000-0000-4000-8000-00000000000a';
export const BOB = '00000000-0000-4000-8000-00000000000b';
export const MOD = '00000000-0000-4000-8000-0000000000ff';

export function member(id: string, displayName: string, overrides: Partial<Member> = {}): Member {
  return {
    id, display_name: displayName, role: 'member', created_at: '2026-10-01T10:00:00Z', last_seen_at: '2026-10-01T10:00:00Z',
    seen_until: null, chat_read_at: null, notify_chat_all: false, ...overrides,
  };
}

export function idea(overrides: Partial<Idea> = {}): Idea {
  return {
    id: 'idea-1', title: 'Radweg', body: '', kind: 'text', attachment_id: null, preview_text: null, author_id: ALICE, parent_id: null, tags: [], source_message_id: null,
    created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z', version: 1, deleted_at: null, deleted_by: null,
    ...overrides,
  };
}

export function meeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: 'meeting-1', starts_at: '2026-11-05T18:00:00Z', location: 'Hafen', status: 'open', version: 1,
    created_at: '2026-10-01T10:00:00Z', archived_at: null, previous_meeting_id: null, ...overrides,
  };
}

export function contribution(overrides: Partial<Contribution> = {}): Contribution {
  return {
    id: 'c-1', meeting_id: 'meeting-1', kind: 'idee', title: 'Thema', body: '', idea_id: null, author_id: ALICE, tags: [],
    status: 'offen', carried_from_id: null, created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z',
    version: 1, deleted_at: null, deleted_by: null, ...overrides,
  };
}

export function reaction(overrides: Partial<Reaction> = {}): Reaction {
  return {
    id: 'r-1', member_id: ALICE, idea_id: null, contribution_id: null, slot_id: null, active: true,
    updated_at: '2026-10-01T10:00:00Z', ...overrides,
  };
}

export function slot(overrides: Partial<TalkSlot> = {}): TalkSlot {
  return {
    id: 's-1', meeting_id: 'meeting-1', title: 'Kurzvortrag', duration_minutes: 10, author_id: ALICE, position: null,
    created_at: '2026-10-01T10:00:00Z', deleted_at: null, deleted_by: null, ...overrides,
  };
}

export function message(overrides: Partial<Message> = {}): Message {
  return {
    id: 'm-1', idea_id: null, contribution_id: null, author_id: ALICE, body: 'Hallo', reply_to_id: null, mentions: [],
    attachment_id: null, created_at: '2026-10-01T10:00:00Z', edited_at: null, version: 1, deleted_at: null, deleted_by: null,
    ...overrides,
  };
}

export function messageReaction(overrides: Partial<MessageReaction> = {}): MessageReaction {
  return { message_id: 'm-1', member_id: ALICE, emoji: '👍', active: true, updated_at: '2026-10-01T10:00:00Z', ...overrides };
}

export function candidate(id: string, overrides: Partial<LogoCandidate> = {}): LogoCandidate {
  return {
    id, name: id, image_url: '/logos/hologramm.webp', accent_color: '#9a6a2c', created_by: null,
    created_at: '2026-10-01T10:00:00Z', deleted_at: null, deleted_by: null, ...overrides,
  };
}

export function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 1, project_title: 'Unser Projekt', logo_results_released_at: null, winning_logo_id: null, pinned_idea_id: null,
    updated_at: '2026-10-01T10:00:00Z', updated_by: null, ...overrides,
  };
}
