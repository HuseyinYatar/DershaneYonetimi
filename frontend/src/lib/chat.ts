import type { components } from "@/api/schema/messaging";
import { formatDayMonth, formatFullDate, formatTime } from "./format";

// The generated types mark every field optional; the service always sends these ones.
type Schemas = components["schemas"];
export type ChatMessage = Required<
  Pick<
    Schemas["MessageResponse"],
    "id" | "conversationId" | "seq" | "senderId" | "type" | "sentAt" | "deleted" | "updatedAt"
  >
> &
  Pick<Schemas["MessageResponse"], "content" | "fileId" | "editedAt">;

export type ChatConversation = Required<
  Pick<
    Schemas["ConversationResponse"],
    "id" | "lastSeq" | "lastReadSeq" | "otherLastReadSeq" | "unreadCount" | "lastMessageAt"
  >
> & {
  otherParticipant: Required<Schemas["ParticipantResponse"]>;
  lastMessage?: Schemas["LastMessageResponse"];
};

// Mirrors messaging.message.edit-window; the server has the final say.
export const EDIT_WINDOW_MS = 15 * 60_000;
export const MAX_MESSAGE_LENGTH = 4000;
// Mirrors the file service: JPEG, PNG or WebP, 10 MiB at most; the server has the final say.
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export type Frame =
  | { type: "MESSAGE"; message: ChatMessage }
  | { type: "READ"; conversationId: string; userId: string; lastReadSeq: number }
  | { type: "PONG" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// Socket frames are untrusted JSON: anything that does not have the expected shape is dropped.
export function parseFrame(raw: unknown): Frame | null {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(value)) return null;
  if (value.type === "PONG") return { type: "PONG" };
  if (value.type === "READ") {
    const { conversationId, userId, lastReadSeq } = value;
    return typeof conversationId === "string" &&
      typeof userId === "string" &&
      typeof lastReadSeq === "number"
      ? { type: "READ", conversationId, userId, lastReadSeq }
      : null;
  }
  if (value.type === "MESSAGE" && isRecord(value.message)) {
    const m = value.message;
    return typeof m.id === "string" &&
      typeof m.conversationId === "string" &&
      typeof m.seq === "number" &&
      typeof m.senderId === "string" &&
      typeof m.sentAt === "string"
      ? { type: "MESSAGE", message: { deleted: false, updatedAt: m.sentAt, ...m } as ChatMessage }
      : null;
  }
  return null;
}

export const maxSeq = (messages: ChatMessage[]): number =>
  messages.reduce((max, m) => Math.max(max, m.seq), 0);

export const minSeq = (messages: ChatMessage[]): number =>
  messages.reduce((min, m) => Math.min(min, m.seq), Infinity);

// Upsert by id, ordered by seq. A copy older than the one we hold (late REST answer vs. socket frame)
// never overwrites it.
export function upsertMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) {
    const held = byId.get(m.id);
    if (!held || Date.parse(held.updatedAt) <= Date.parse(m.updatedAt)) byId.set(m.id, m);
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

// A new message that skips seq numbers means a frame was missed: the caller re-syncs instead of
// inserting it, so the sync (afterSeq) still starts from the last message we really have.
export function hasSeqGap(existing: ChatMessage[], incoming: ChatMessage): boolean {
  if (existing.length === 0 || existing.some((m) => m.id === incoming.id)) return false;
  return incoming.seq > maxSeq(existing) + 1;
}

export function canEditMessage(
  message: ChatMessage,
  myId: string,
  now: number,
  windowMs = EDIT_WINDOW_MS,
): boolean {
  return (
    message.senderId === myId &&
    message.type === "TEXT" &&
    !message.deleted &&
    now - Date.parse(message.sentAt) <= windowMs
  );
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const MS_PER_DAY = 86_400_000;
const dayDiff = (date: Date, now: Date) =>
  Math.round((dayStart(now) - dayStart(date)) / MS_PER_DAY);

// Separator above a day's messages: "Bugün", "Dün" or "8 Kasım 2026".
export function dayLabel(date: Date, now: Date): string {
  const diff = dayDiff(date, now);
  return diff === 0 ? "Bugün" : diff === 1 ? "Dün" : formatFullDate(date);
}

// Conversation list time: "14:05" today, "Dün", "12 Kas" this year, "8 Kasım 2025" before that.
export function listTime(iso: string, now: Date): string {
  const date = new Date(iso);
  const diff = dayDiff(date, now);
  if (diff === 0) return formatTime(date);
  if (diff === 1) return "Dün";
  return date.getFullYear() === now.getFullYear() ? formatDayMonth(date) : formatFullDate(date);
}

export type ChatItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "message"; key: string; message: ChatMessage };

// Messages (already ordered by seq) with a separator before the first one of each local day.
export function groupByDay(messages: ChatMessage[], now: Date): ChatItem[] {
  const items: ChatItem[] = [];
  let currentDay = "";
  for (const message of messages) {
    const date = new Date(message.sentAt);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    if (key !== currentDay) {
      currentDay = key;
      items.push({ kind: "day", key: `day-${key}`, label: dayLabel(date, now) });
    }
    items.push({ kind: "message", key: message.id, message });
  }
  return items;
}

export const fullName = (p: { firstName: string; lastName: string }): string =>
  `${p.firstName} ${p.lastName}`.trim();

// What the list row shows under the name. Deleted messages have no preview.
export function previewOf(conversation: ChatConversation, myId: string): string {
  const last = conversation.lastMessage;
  if (!last) return "Henüz mesaj yok";
  const text = last.deleted
    ? "Bu mesaj silindi"
    : last.type === "PHOTO"
      ? "Fotoğraf"
      : (last.preview ?? "");
  return last.senderId === myId ? `Sen: ${text}` : text;
}

export function filterConversations(
  list: ChatConversation[],
  query: string,
  onlyUnread: boolean,
): ChatConversation[] {
  const needle = query.trim().toLocaleLowerCase("tr-TR");
  return list.filter(
    (c) =>
      (!onlyUnread || c.unreadCount > 0) &&
      fullName(c.otherParticipant).toLocaleLowerCase("tr-TR").includes(needle),
  );
}

export const totalUnread = (list: ChatConversation[]): number =>
  list.reduce((sum, c) => sum + c.unreadCount, 0);
