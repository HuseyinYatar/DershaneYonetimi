import { ArrowLeft, MessageCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  useConversations,
  useDeleteMessage,
  useEditMessage,
  useLoadOlder,
  useMarkConversationRead,
  useMessages,
  usePeerReadSeq,
} from "@/api/queries/messaging";
import { EmptyState, QueryError, UnavailableState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { fullName, groupByDay, maxSeq, type ChatConversation } from "@/lib/chat";
import { useConfirm } from "@/lib/useConfirm";
import { Avatar } from "./Avatar";
import { Composer } from "./Composer";
import { MessageBubble } from "./MessageBubble";
import { ReportDialog } from "./ReportDialog";
import { useDocumentVisible } from "./useDocumentVisible";

const NEAR_BOTTOM_PX = 80;
const NEAR_TOP_PX = 60;
const READ_DEBOUNCE_MS = 400;

export function ChatSkeleton() {
  return (
    <div role="status" aria-label="Yükleniyor" className="flex flex-1 flex-col gap-3 p-4">
      <Skeleton className="h-10 w-2/3 rounded-[20px]" />
      <Skeleton className="ml-auto h-10 w-1/2 rounded-[20px]" />
      <Skeleton className="h-16 w-3/5 rounded-[20px]" />
      <Skeleton className="ml-auto h-10 w-2/5 rounded-[20px]" />
    </div>
  );
}

function Header({ conversation }: { conversation: ChatConversation }) {
  const other = conversation.otherParticipant;
  return (
    <header className="flex items-center gap-3 border-b border-line bg-white px-3 py-3 md:px-4">
      <Link
        to="/messages"
        aria-label="Sohbet listesine dön"
        className="inline-flex size-10 items-center justify-center rounded-full hover:bg-sub lg:hidden"
      >
        <ArrowLeft size={20} strokeWidth={1.5} aria-hidden="true" />
      </Link>
      <Avatar firstName={other.firstName} lastName={other.lastName} />
      <div className="min-w-0">
        <h2 className="truncate text-[15px] leading-tight font-medium">{fullName(other)}</h2>
        {/* The service exposes no presence; the line only says who this is. */}
        <p className="text-[13px] text-dim">
          {other.role === "TEACHER" ? "Öğretmen" : "Öğrenci"}
          {!other.active && " · hesap pasif"}
        </p>
      </div>
    </header>
  );
}

export function ChatHeaderSkeleton() {
  return (
    <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-3">
      <Skeleton className="size-11 rounded-full" />
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  );
}

function ChatBody({ conversation, myId }: { conversation: ChatConversation; myId: string }) {
  const conversationId = conversation.id;
  const messages = useMessages(conversationId);
  const peerReadSeq = usePeerReadSeq(conversationId, conversation.otherLastReadSeq);
  const loadOlder = useLoadOlder(conversationId);
  const editMessage = useEditMessage(conversationId);
  const deleteMessage = useDeleteMessage(conversationId);
  const { mutate: markRead } = useMarkConversationRead(conversationId);
  const visible = useDocumentVisible();
  const ask = useConfirm();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const heightBeforeOlder = useRef<number | null>(null);
  const markedSeq = useRef(0);

  const list = messages.data?.messages;
  const hasMore = messages.data?.hasMore ?? false;
  const newestSeq = list ? maxSeq(list) : 0;
  const oldestId = list?.[0]?.id;
  const newestId = list?.[list.length - 1]?.id;

  // Opening a chat or a new message while we are at the bottom: stay at the bottom.
  useLayoutEffect(() => {
    const el = log.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [newestId]);

  // Older messages were prepended: keep what the user was looking at in place.
  useLayoutEffect(() => {
    const el = log.current;
    if (el && heightBeforeOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    }
  }, [oldestId]);

  // Mark as read while the chat is open and the tab is in front (forward only, debounced).
  useEffect(() => {
    if (!visible || !list) return;
    if (newestSeq <= conversation.lastReadSeq || newestSeq <= markedSeq.current) return;
    const timer = setTimeout(() => {
      markedSeq.current = newestSeq;
      markRead(newestSeq, { onError: () => (markedSeq.current = 0) });
    }, READ_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [visible, list, newestSeq, conversation.lastReadSeq, markRead]);

  const fetchOlder = () => {
    if (!hasMore || loadOlder.isPending || !log.current) return;
    heightBeforeOlder.current = log.current.scrollHeight;
    loadOlder.mutate(undefined, { onError: () => (heightBeforeOlder.current = null) });
  };

  const onScroll = () => {
    const el = log.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (el.scrollTop < NEAR_TOP_PX) fetchOlder();
  };

  const remove = async (messageId: string) => {
    const ok = await ask({
      title: "Mesaj silinsin mi?",
      text: "Mesaj iki tarafta da “Bu mesaj silindi” olarak görünür.",
      confirmLabel: "Sil",
      danger: true,
    });
    if (ok) deleteMessage.mutate(messageId);
  };

  return (
    <>
      <div
        ref={log}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Mesajlar"
        className="min-h-0 flex-1 overflow-y-auto bg-surface px-3 py-4 md:px-5"
      >
        {messages.isError ? (
          <QueryError error={messages.error} />
        ) : !list ? (
          <ChatSkeleton />
        ) : list.length === 0 ? (
          <EmptyState
            icon={MessageCircle}
            title="Henüz mesaj yok"
            text="İlk mesajı aşağıdan yazabilirsin."
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            {hasMore && (
              <button
                type="button"
                onClick={fetchOlder}
                disabled={loadOlder.isPending}
                className="mx-auto mb-2 h-8 rounded-full border border-line bg-white px-3 text-[13px] font-medium disabled:opacity-50"
              >
                {loadOlder.isPending ? "Yükleniyor…" : "Eski mesajları göster"}
              </button>
            )}
            {groupByDay(list, new Date()).map((item) =>
              item.kind === "day" ? (
                <div key={item.key} className="my-2 flex justify-center">
                  <span className="rounded-full bg-white px-3 py-1 text-xs text-dim">
                    {item.label}
                  </span>
                </div>
              ) : (
                <MessageBubble
                  key={item.key}
                  message={item.message}
                  myId={myId}
                  read={item.message.seq <= peerReadSeq}
                  editing={editingId === item.message.id}
                  saving={editMessage.isPending}
                  onStartEdit={() => setEditingId(item.message.id)}
                  onCancelEdit={() => setEditingId(null)}
                  onSaveEdit={(content) =>
                    editMessage.mutate(
                      { messageId: item.message.id, content },
                      { onSuccess: () => setEditingId(null) },
                    )
                  }
                  onDelete={() => void remove(item.message.id)}
                  onReport={() => setReportId(item.message.id)}
                />
              ),
            )}
          </div>
        )}
      </div>
      {conversation.otherParticipant.active ? (
        <Composer
          conversationId={conversationId}
          onSent={() => {
            stickToBottom.current = true;
          }}
        />
      ) : (
        <p className="border-t border-line bg-white px-4 py-4 text-center text-[13px] text-dim">
          Karşı tarafın hesabı pasif; bu sohbet salt okunur.
        </p>
      )}
      {reportId && <ReportDialog messageId={reportId} onClose={() => setReportId(null)} />}
    </>
  );
}

// Header, message log and composer of one conversation (keyed by id by the page).
export function ChatPanel({ conversationId, myId }: { conversationId: string; myId: string }) {
  const conversations = useConversations();
  const conversation = conversations.data?.find((c) => c.id === conversationId);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {conversations.isError ? (
        <QueryError error={conversations.error} className="m-auto" />
      ) : conversations.isPending ? (
        <>
          <ChatHeaderSkeleton />
          <ChatSkeleton />
        </>
      ) : !conversation ? (
        <UnavailableState className="m-auto" />
      ) : (
        <>
          <Header conversation={conversation} />
          <ChatBody conversation={conversation} myId={myId} />
        </>
      )}
    </div>
  );
}
