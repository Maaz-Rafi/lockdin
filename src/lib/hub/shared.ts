export const reactions = ['👍', '❤️', '😂', '🔥', '👏', '🤔'] as const;
export const reasons = ['harassment','unwanted-contact','spam','inappropriate','copyright','other'] as const;

export type Space = {
  id: string; kind: 'channel' | 'room'; slug: string | null; name: string; description: string;
  category: string; subject_id: string | null; chapter_id: string | null; visibility: 'students' | 'subscribers' | 'private';
  posting: 'members' | 'staff'; capacity: number | null; owner_id: string | null; own: boolean; joined: boolean; members: number; unread: number; muted: boolean;
};
export type Person = {
  id: string;
  name: string;
  handle: string | null;
  avatar: string | null;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarStatus?: 'preset' | 'approved' | 'rejected' | null;
};
export type Settings = {
  enabled: boolean; access: string; room_creation: string; eligible_roles: string[]; posts_per_minute: number;
  file_kinds: string[]; image_mb: number; pdf_mb: number; voice_mb: number; voice_seconds: number; retention_days: number;
};
export type Media = { id: string; filename: string; kind: 'image' | 'pdf' | 'voice'; state: string; page_count: number; bytes: number; expires_at: string };
export type Message = {
  request_id?: string;
  id: string; body: string; parent_id: string | null; created_at: string; edited_at: string | null;
  deleted_at: string | null; pinned: boolean; official: boolean; own: boolean; author: Person | null;
  vault_resource_id: string | null; media: Media[]; reactions: { emoji: string; count: number; mine: boolean }[];
  poll: { options: string[]; votes: number[]; mine: number | null } | null;
};
export type Preference = { handle: string | null; presence: string; notifications: boolean };
export type Overview = {
  spaces: Space[]; settings: Settings; mayCreate: boolean; staff: boolean; preference: Preference;
  notifications: { message_id: string; space_id: string; kind: string; created_at: string }[];
};
export type Discussion = {
  messages: Message[]; pins: { id: string; body: string }[]; cursor: string | null; topic: string;
  people: (Person & { status: string; typing: boolean })[];
  members: Person[]; goal: { goal: string | null; goal_completed: boolean } | null;
  roomTimer: {state:'idle'|'running'|'paused'|'completed';durationSeconds:number;remainingSeconds:number;startedAt:string|null;endsAt:string|null;serverNow:string}|null;
  roomTimerStatus: 'ready'|'migration-required'|'unavailable';
};
