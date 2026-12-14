export type Role = 'member' | 'moderator';

export interface Member {
  id: string;
  display_name: string;
  role: Role;
  created_at: string;
  last_seen_at: string;
  seen_until: string | null;
  chat_read_at: string | null;
  notify_chat_all: boolean;
}

export interface AppSettings {
  id: number;
  project_title: string;
  logo_results_released_at: string | null;
  winning_logo_id: string | null;
  pinned_idea_id: string | null;
  updated_at: string;
  updated_by: string | null;
}

export interface LogoCandidate {
  id: string;
  name: string;
  image_url: string | null;
  accent_color: string;
  created_by: string | null;
  created_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface LogoVote {
  member_id: string;
  candidate_id: string;
  created_at: string;
}

export type IdeaKind = 'text' | 'dokument';

export interface Idea {
  id: string;
  title: string;
  body: string;
  kind: IdeaKind;
  attachment_id: string | null;
  preview_text: string | null;
  preview_image_data?: string | null;
  author_id: string;
  parent_id: string | null;
  tags: string[];
  source_message_id: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface IdeaVersion {
  id: number;
  idea_id: string;
  version: number;
  title: string;
  body: string;
  changed_by: string | null;
  changed_at: string;
}

export interface IdeaPosition {
  idea_id: string;
  x: number;
  y: number;
  updated_by: string;
  updated_at: string;
}

export interface IdeaLink {
  id: string;
  source_id: string;
  target_id: string;
  label: string | null;
  author_id: string;
  created_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
}

export type MeetingStatus = 'open' | 'archived';

export interface Meeting {
  id: string;
  starts_at: string | null;
  location: string;
  status: MeetingStatus;
  version: number;
  created_at: string;
  archived_at: string | null;
  previous_meeting_id: string | null;
}

export interface MeetingChange {
  id: number;
  meeting_id: string;
  version: number;
  changed_by: string;
  reason: string;
  old_starts_at: string | null;
  new_starts_at: string | null;
  old_location: string | null;
  new_location: string | null;
  changed_at: string;
}

export type ContributionKind = 'idee' | 'anregung' | 'anliegen' | 'vorschlag';
export type ContributionStatus = 'offen' | 'erledigt' | 'uebertragen';

export interface Contribution {
  id: string;
  meeting_id: string;
  kind: ContributionKind;
  title: string;
  body: string;
  idea_id: string | null;
  author_id: string;
  tags: string[];
  status: ContributionStatus;
  carried_from_id: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface Comment {
  id: string;
  idea_id: string | null;
  contribution_id: string | null;
  author_id: string;
  body: string;
  created_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface Reaction {
  id: string;
  member_id: string;
  idea_id: string | null;
  contribution_id: string | null;
  slot_id: string | null;
  active: boolean;
  updated_at: string;
}

export interface TalkSlot {
  id: string;
  meeting_id: string;
  title: string;
  duration_minutes: number;
  author_id: string;
  position: number | null;
  created_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface Message {
  id: string;
  idea_id: string | null;
  contribution_id: string | null;
  author_id: string;
  body: string;
  reply_to_id: string | null;
  mentions: string[];
  attachment_id: string | null;
  created_at: string;
  edited_at: string | null;
  version: number;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface MessageVersion {
  id: number;
  message_id: string;
  version: number;
  body: string;
  changed_at: string;
}

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🤔', '🎉', '🍻'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface MessageReaction {
  message_id: string;
  member_id: string;
  emoji: ReactionEmoji;
  active: boolean;
  updated_at: string;
}

export type AttachmentKind = 'bild' | 'pdf' | 'audio' | 'text';
export type DokumentArt = 'pdf' | 'bild' | 'text';

export interface Attachment {
  id: string;
  author_id: string;
  kind: AttachmentKind;
  mime_type: string;
  size_bytes: number;
  file_name: string;
  storage_path: string;
  uploaded_at: string | null;
  created_at: string;
}

export interface LinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  image_url: string | null;
  site_name: string | null;
  status: 'ok' | 'fehler';
  fetched_at: string;
}

export interface Snapshot {
  members: Member[];
  settings: AppSettings | null;
  candidates: LogoCandidate[];
  myVotes: string[];
  ideas: Idea[];
  positions: IdeaPosition[];
  links: IdeaLink[];
  meetings: Meeting[];
  meetingChanges: MeetingChange[];
  contributions: Contribution[];
  comments: Comment[];
  reactions: Reaction[];
  slots: TalkSlot[];
  messages: Message[];
  messageReactions: MessageReaction[];
  attachments: Attachment[];
  linkPreviews: LinkPreview[];
}

export type DeletableKind = 'idea' | 'link' | 'comment' | 'contribution' | 'logo' | 'message' | 'slot';

export interface Session {
  token: string;
  memberId: string;
}

export function emptySnapshot(): Snapshot {
  return {
    members: [],
    settings: null,
    candidates: [],
    myVotes: [],
    ideas: [],
    positions: [],
    links: [],
    meetings: [],
    meetingChanges: [],
    contributions: [],
    comments: [],
    reactions: [],
    slots: [],
    messages: [],
    messageReactions: [],
    attachments: [],
    linkPreviews: [],
  };
}
