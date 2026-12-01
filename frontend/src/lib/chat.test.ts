import { describe, expect, it } from "vitest";
import {
  canEditMessage,
  filterConversations,
  groupByDay,
  hasSeqGap,
  listTime,
  parseFrame,
  previewOf,
  totalUnread,
  upsertMessages,
  type ChatConversation,
  type ChatMessage,
} from "./chat";

const msg = (seq: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${seq}`,
  conversationId: "c1",
  seq,
  senderId: "u1",
  type: "TEXT",
  content: `text ${seq}`,
  sentAt: "2026-11-20T10:00:00",
  updatedAt: "2026-11-20T10:00:00",
  deleted: false,
  ...extra,
});

const conversation = (
  name: string,
  unreadCount: number,
  extra: Partial<ChatConversation> = {},
): ChatConversation => ({
  id: name,
  otherParticipant: {
    id: `p-${name}`,
    firstName: name,
    lastName: "Yılmaz",
    role: "TEACHER",
    active: true,
  },
  lastSeq: 3,
  lastReadSeq: 0,
  otherLastReadSeq: 0,
  unreadCount,
  lastMessageAt: "2026-11-20T10:00:00",
  ...extra,
});

describe("parseFrame", () => {
  it("reads message, read and pong frames", () => {
    const message = { ...msg(1), updatedAt: "2026-11-20T10:00:01" };
    expect(parseFrame(JSON.stringify({ type: "MESSAGE", message }))).toEqual({
      type: "MESSAGE",
      message,
    });
    expect(
      parseFrame('{"type":"READ","conversationId":"c1","userId":"u2","lastReadSeq":4}'),
    ).toEqual({ type: "READ", conversationId: "c1", userId: "u2", lastReadSeq: 4 });
    expect(parseFrame('{"type":"PONG"}')).toEqual({ type: "PONG" });
  });

  it("fills deleted and updatedAt when the server leaves them out", () => {
    const { deleted, updatedAt } = (
      parseFrame(
        JSON.stringify({
          type: "MESSAGE",
          message: {
            id: "a",
            conversationId: "c",
            seq: 1,
            senderId: "u",
            sentAt: "2026-11-20T10:00:00",
          },
        }),
      ) as { message: ChatMessage }
    ).message;
    expect(deleted).toBe(false);
    expect(updatedAt).toBe("2026-11-20T10:00:00");
  });

  it("drops anything malformed", () => {
    expect(parseFrame("not json")).toBeNull();
    expect(parseFrame('{"type":"MESSAGE","message":{"id":"a"}}')).toBeNull();
    expect(parseFrame('{"type":"READ","conversationId":"c"}')).toBeNull();
    expect(parseFrame('{"type":"WHAT"}')).toBeNull();
    expect(parseFrame(42)).toBeNull();
  });
});

describe("upsertMessages", () => {
  it("replaces by id and orders by seq", () => {
    const merged = upsertMessages(
      [msg(1), msg(3)],
      [msg(2), msg(3, { content: "new", updatedAt: "2026-11-20T11:00:00" })],
    );
    expect(merged.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(merged[2].content).toBe("new");
  });

  it("keeps the newer copy when an older one arrives late", () => {
    const edited = msg(1, { content: "edited", updatedAt: "2026-11-20T11:00:00" });
    expect(upsertMessages([edited], [msg(1)])[0].content).toBe("edited");
  });
});

describe("hasSeqGap", () => {
  it("is true only for a new message that skips numbers", () => {
    expect(hasSeqGap([msg(1), msg(2)], msg(4))).toBe(true);
    expect(hasSeqGap([msg(1), msg(2)], msg(3))).toBe(false);
    expect(hasSeqGap([msg(1), msg(2)], msg(2, { content: "edited" }))).toBe(false);
    expect(hasSeqGap([], msg(9))).toBe(false);
  });
});

describe("canEditMessage", () => {
  const sent = Date.parse("2026-11-20T10:00:00");
  it("allows the sender inside the window", () => {
    expect(canEditMessage(msg(1), "u1", sent + 14 * 60_000)).toBe(true);
  });
  it("refuses other senders, late edits, deleted and photo messages", () => {
    expect(canEditMessage(msg(1), "u2", sent)).toBe(false);
    expect(canEditMessage(msg(1), "u1", sent + 16 * 60_000)).toBe(false);
    expect(canEditMessage(msg(1, { deleted: true }), "u1", sent)).toBe(false);
    expect(canEditMessage(msg(1, { type: "PHOTO" }), "u1", sent)).toBe(false);
  });
});

describe("day labels", () => {
  const now = new Date(2026, 10, 20, 15, 0);
  it("groups messages under one separator per day", () => {
    const items = groupByDay(
      [
        msg(1, { sentAt: "2026-11-19T22:00:00" }),
        msg(2, { sentAt: "2026-11-20T09:00:00" }),
        msg(3, { sentAt: "2026-11-20T09:05:00" }),
        msg(4, { sentAt: "2026-11-10T09:05:00" }),
      ].sort((a, b) => a.seq - b.seq),
      now,
    );
    expect(items.map((i) => (i.kind === "day" ? i.label : i.key))).toEqual([
      "Dün",
      "m1",
      "Bugün",
      "m2",
      "m3",
      "10 Kasım 2026",
      "m4",
    ]);
  });

  it("formats the list time by distance", () => {
    expect(listTime("2026-11-20T09:05:00", now)).toBe("09:05");
    expect(listTime("2026-11-19T23:59:00", now)).toBe("Dün");
    expect(listTime("2026-11-10T09:05:00", now)).toBe("10 Kas");
    expect(listTime("2025-11-10T09:05:00", now)).toBe("10 Kasım 2025");
  });
});

describe("conversation list helpers", () => {
  const list = [conversation("Ayşe", 2), conversation("Burak", 0), conversation("İlker", 1)];

  it("filters by name (Turkish case rules) and unread", () => {
    expect(filterConversations(list, "ilker", false)).toHaveLength(1);
    expect(filterConversations(list, "İLKER", false)).toHaveLength(1);
    expect(filterConversations(list, "", true).map((c) => c.id)).toEqual(["Ayşe", "İlker"]);
    expect(filterConversations(list, " burak ", false)).toHaveLength(1);
  });

  it("sums the unread count", () => {
    expect(totalUnread(list)).toBe(3);
  });

  it("describes the last message", () => {
    const last = { seq: 3, senderId: "me", type: "TEXT" as const, preview: "Merhaba" };
    expect(previewOf(conversation("A", 0), "me")).toBe("Henüz mesaj yok");
    expect(previewOf(conversation("A", 0, { lastMessage: last }), "me")).toBe("Sen: Merhaba");
    expect(previewOf(conversation("A", 0, { lastMessage: last }), "other")).toBe("Merhaba");
    expect(
      previewOf(conversation("A", 0, { lastMessage: { ...last, deleted: true } }), "other"),
    ).toBe("Bu mesaj silindi");
    expect(
      previewOf(conversation("A", 0, { lastMessage: { ...last, type: "PHOTO" } }), "other"),
    ).toBe("Fotoğraf");
  });
});
