import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat";
// The API client reads window.__CONFIG__ when it is created; these tests never call it.
vi.mock("../client", () => ({ messagingApi: {}, unwrap: vi.fn() }));

import { applyFrame, type MessageCache } from "./messaging";

const msg = (seq: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${seq}`,
  conversationId: "c1",
  seq,
  senderId: "peer",
  type: "TEXT",
  content: `text ${seq}`,
  sentAt: "2026-11-20T10:00:00Z",
  updatedAt: "2026-11-20T10:00:00Z",
  deleted: false,
  ...extra,
});

const messagesKey = ["messaging", "messages", "c1"];

function clientWith(messages: ChatMessage[]) {
  const client = new QueryClient();
  client.setQueryData<MessageCache>(messagesKey, { messages, hasMore: false, syncedAt: "t0" });
  return client;
}

describe("applyFrame", () => {
  it("upserts a pushed message into a cached conversation", () => {
    const client = clientWith([msg(1)]);
    applyFrame(client, { type: "MESSAGE", message: msg(2) }, "me");
    applyFrame(
      client,
      {
        type: "MESSAGE",
        message: msg(2, { content: "edited", updatedAt: "2026-11-20T10:05:00Z" }),
      },
      "me",
    );
    const cache = client.getQueryData<MessageCache>(messagesKey);
    expect(cache?.messages.map((m) => [m.seq, m.content])).toEqual([
      [1, "text 1"],
      [2, "edited"],
    ]);
    expect(cache?.syncedAt).toBe("t0");
  });

  it("does not insert past a seq gap but marks the conversation for a re-sync", () => {
    const client = clientWith([msg(1)]);
    applyFrame(client, { type: "MESSAGE", message: msg(5) }, "me");
    expect(client.getQueryData<MessageCache>(messagesKey)?.messages).toHaveLength(1);
    expect(client.getQueryState(messagesKey)?.isInvalidated).toBe(true);
  });

  it("ignores messages of conversations that are not cached", () => {
    const client = new QueryClient();
    applyFrame(client, { type: "MESSAGE", message: msg(1) }, "me");
    expect(client.getQueryData(messagesKey)).toBeUndefined();
  });

  it("keeps the peer's read position forward-only and ignores nothing of ours", () => {
    const client = new QueryClient();
    const read = (userId: string, lastReadSeq: number) =>
      applyFrame(client, { type: "READ", conversationId: "c1", userId, lastReadSeq }, "me");
    read("peer", 5);
    read("peer", 3);
    read("me", 9);
    expect(client.getQueryData(["messaging", "peer-read"])).toEqual({ c1: 5 });
  });
});
