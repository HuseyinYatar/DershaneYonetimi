import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  hasSeqGap,
  maxSeq,
  minSeq,
  totalUnread,
  upsertMessages,
  type ChatConversation,
  type ChatMessage,
  type Frame,
} from "@/lib/chat";
import { useChatStatus } from "../chatSocket";
import { messagingApi, unwrap } from "../client";
import { ApiError } from "../problem";

const CONVERSATIONS_KEY = ["messaging", "conversations"] as const;
const MESSAGES_KEY = ["messaging", "messages"] as const;
const PEER_READ_KEY = ["messaging", "peer-read"] as const;
const messagesKey = (conversationId: string) => [...MESSAGES_KEY, conversationId] as const;

const PAGE_SIZE = 50;
const SYNC_PAGE_SIZE = 200;
const MAX_SYNC_PAGES = 10;
// Without a live socket the lists are polled instead.
const POLL_MS = 20_000;
// How long a chat photo stays in memory after its bubble is gone (KVKK: memory only, see below).
const PHOTO_CACHE_MS = 5 * 60_000;

// What the cache holds per conversation: the messages we have, whether older ones exist on the
// server, and the server time of the last sync (sent back as `updatedSince`).
export interface MessageCache {
  messages: ChatMessage[];
  hasMore: boolean;
  syncedAt?: string;
}

// Newest message first, 100 at most (the service's page cap); the list is not paged in the UI.
export function useConversations(enabled = true) {
  const live = useChatStatus() === "open";
  return useQuery({
    queryKey: CONVERSATIONS_KEY,
    enabled,
    refetchInterval: live ? false : POLL_MS,
    queryFn: async () => {
      const page = await unwrap(
        messagingApi.GET("/api/v1/conversations", {
          params: { query: { pageable: { size: 100 } } },
        }),
      );
      return (page.content ?? []) as ChatConversation[];
    },
  });
}

export function useUnreadMessages(enabled: boolean): number {
  const { data } = useConversations(enabled);
  return data ? totalUnread(data) : 0;
}

async function syncMessages(
  queryClient: QueryClient,
  conversationId: string,
): Promise<MessageCache> {
  const key = messagesKey(conversationId);
  const previous = queryClient.getQueryData<MessageCache>(key);
  const current = () => queryClient.getQueryData<MessageCache>(key)?.messages ?? [];

  if (!previous) {
    const page = await unwrap(
      messagingApi.GET("/api/v1/conversations/{conversationId}/messages", {
        params: { path: { conversationId }, query: { limit: PAGE_SIZE } },
      }),
    );
    return {
      messages: upsertMessages(current(), (page.messages ?? []) as ChatMessage[]),
      hasMore: page.hasMore ?? false,
      syncedAt: page.syncedAt,
    };
  }

  // Newer messages plus older ones edited or deleted since the last sync.
  let afterSeq = maxSeq(previous.messages);
  let syncedAt = previous.syncedAt;
  let fetched: ChatMessage[] = [];
  for (let i = 0; i < MAX_SYNC_PAGES; i++) {
    const page = await unwrap(
      messagingApi.GET("/api/v1/conversations/{conversationId}/messages", {
        params: {
          path: { conversationId },
          query: { afterSeq, updatedSince: previous.syncedAt, limit: SYNC_PAGE_SIZE },
        },
      }),
    );
    const messages = (page.messages ?? []) as ChatMessage[];
    // The first answer's syncedAt is the safe watermark: later pages are newer.
    if (i === 0) syncedAt = page.syncedAt ?? previous.syncedAt;
    fetched = fetched.concat(messages);
    const next = Math.max(afterSeq, maxSeq(messages));
    if (!page.hasMore || next === afterSeq) break;
    afterSeq = next;
  }
  // Frames that arrived while we were fetching are already in the cache; merge, do not replace.
  return { messages: upsertMessages(current(), fetched), hasMore: previous.hasMore, syncedAt };
}

export function useMessages(conversationId: string | undefined) {
  const queryClient = useQueryClient();
  const live = useChatStatus() === "open";
  return useQuery({
    queryKey: messagesKey(conversationId ?? ""),
    enabled: !!conversationId,
    refetchInterval: live ? false : POLL_MS / 2,
    queryFn: () => syncMessages(queryClient, conversationId ?? ""),
  });
}

export function useLoadOlder(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const key = messagesKey(conversationId);
      const cached = queryClient.getQueryData<MessageCache>(key);
      if (!cached || cached.messages.length === 0) return;
      const page = await unwrap(
        messagingApi.GET("/api/v1/conversations/{conversationId}/messages", {
          params: {
            path: { conversationId },
            query: { beforeSeq: minSeq(cached.messages), limit: PAGE_SIZE },
          },
        }),
      );
      queryClient.setQueryData<MessageCache>(
        key,
        (held) =>
          held && {
            ...held,
            messages: upsertMessages(held.messages, (page.messages ?? []) as ChatMessage[]),
            hasMore: page.hasMore ?? false,
          },
      );
    },
  });
}

// Puts one message (REST answer or socket frame) into its conversation's cache.
function putMessage(queryClient: QueryClient, message: ChatMessage) {
  queryClient.setQueryData<MessageCache>(
    messagesKey(message.conversationId),
    (held) => held && { ...held, messages: upsertMessages(held.messages, [message]) },
  );
}

export function useOpenConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (participantId: string) =>
      unwrap(messagingApi.POST("/api/v1/conversations", { body: { participantId } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY }),
  });
}

export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ content, idempotencyKey }: { content: string; idempotencyKey: string }) =>
      unwrap(
        messagingApi.POST("/api/v1/conversations/{conversationId}/messages", {
          params: { path: { conversationId }, header: { "Idempotency-Key": idempotencyKey } },
          body: { content },
        }),
      ),
    onSuccess: (message) => {
      putMessage(queryClient, message as ChatMessage);
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    },
  });
}

export function useSendPhoto(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      caption,
      idempotencyKey,
    }: {
      file: File;
      caption?: string;
      idempotencyKey: string;
    }) =>
      unwrap(
        messagingApi.POST("/api/v1/conversations/{conversationId}/messages/photo", {
          params: { path: { conversationId }, header: { "Idempotency-Key": idempotencyKey } },
          // The typed body only satisfies the schema; the serializer builds the real multipart body.
          body: { file: "" },
          bodySerializer: () => {
            const form = new FormData();
            form.append("file", file);
            if (caption) form.append("content", caption);
            return form;
          },
        }),
      ),
    onSuccess: (message) => {
      putMessage(queryClient, message as ChatMessage);
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    },
  });
}

// The photo bytes through the authorised client (an <img src> cannot send the token). The blob
// stays in memory only for 5 minutes after its last bubble unmounts, so going back to a chat does
// not download every photo again; it never reaches disk (no-store, no persistent store) and logout
// clears the whole query cache.
export function useMessagePhoto(conversationId: string, messageId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["messaging", "photo", conversationId, messageId],
    enabled,
    gcTime: PHOTO_CACHE_MS,
    staleTime: Infinity,
    // The bubble shows "Fotoğraf alınamadı." itself, so no toast per failed photo.
    meta: { silent: true },
    queryFn: async () => {
      const { data, response, error } = await messagingApi.GET(
        "/api/v1/conversations/{conversationId}/messages/{messageId}/photo",
        { params: { path: { conversationId, messageId } }, parseAs: "blob" },
      );
      if (!response.ok) throw new ApiError(response.status, error);
      return data as unknown as Blob;
    },
  });
}

export function useEditMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, content }: { messageId: string; content: string }) =>
      unwrap(
        messagingApi.PATCH("/api/v1/conversations/{conversationId}/messages/{messageId}", {
          params: { path: { conversationId, messageId } },
          body: { content },
        }),
      ),
    onSuccess: (message) => {
      putMessage(queryClient, message as ChatMessage);
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    },
  });
}

export function useDeleteMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      unwrap(
        messagingApi.DELETE("/api/v1/conversations/{conversationId}/messages/{messageId}", {
          params: { path: { conversationId, messageId } },
        }),
      ),
    // The sync query returns the deleted copy (updatedSince), so refetching is enough.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: messagesKey(conversationId) }),
        queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY }),
      ]),
  });
}

export function useMarkConversationRead(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (seq: number) =>
      unwrap(
        messagingApi.PUT("/api/v1/conversations/{conversationId}/read", {
          params: { path: { conversationId } },
          body: { seq },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY }),
  });
}

export function useReportMessage() {
  return useMutation({
    mutationFn: ({
      messageId,
      reason,
      idempotencyKey,
    }: {
      messageId: string;
      reason: string;
      idempotencyKey: string;
    }) =>
      unwrap(
        messagingApi.POST("/api/v1/message-reports", {
          params: { header: { "Idempotency-Key": idempotencyKey } },
          body: { messageId, reason },
        }),
      ),
  });
}

// The other participant's lastReadSeq: the value the service reported with the conversation, or a
// newer one pushed by a READ frame since (frames only move it forward).
export function usePeerReadSeq(conversationId: string, reported: number): number {
  const pushed =
    useQuery({
      queryKey: PEER_READ_KEY,
      queryFn: () => ({}) as Record<string, number>,
      staleTime: Infinity,
      gcTime: Infinity,
      select: (seqs) => seqs[conversationId] ?? 0,
    }).data ?? 0;
  return Math.max(reported, pushed);
}

// Socket frames -> query cache. `myId` tells our own READ (another device) from the peer's.
export function applyFrame(queryClient: QueryClient, frame: Frame, myId: string) {
  if (frame.type === "MESSAGE") {
    const { message } = frame;
    const cached = queryClient.getQueryData<MessageCache>(messagesKey(message.conversationId));
    if (cached && hasSeqGap(cached.messages, message)) {
      // A frame was missed: re-sync from the last message we have instead of inserting past the hole.
      void queryClient.invalidateQueries({ queryKey: messagesKey(message.conversationId) });
    } else {
      putMessage(queryClient, message);
    }
    void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  } else if (frame.type === "READ") {
    if (frame.userId === myId) {
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    } else {
      queryClient.setQueryData<Record<string, number>>(PEER_READ_KEY, (held = {}) => ({
        ...held,
        [frame.conversationId]: Math.max(held[frame.conversationId] ?? 0, frame.lastReadSeq),
      }));
    }
  }
}

// After a (re)connect: whatever was pushed while we were away is fetched by the active queries.
export function resyncAll(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  void queryClient.invalidateQueries({ queryKey: MESSAGES_KEY });
}
