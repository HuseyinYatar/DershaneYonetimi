import { MessageCirclePlus, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useConversations } from "@/api/queries/messaging";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { PillButton, SegButton } from "@/components/ui/Pill";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  filterConversations,
  fullName,
  listTime,
  previewOf,
  type ChatConversation,
} from "@/lib/chat";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";

export function ConversationListSkeleton() {
  return (
    <div role="status" aria-label="Yükleniyor" className="flex flex-col">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Row({
  conversation,
  myId,
  selected,
  now,
}: {
  conversation: ChatConversation;
  myId: string;
  selected: boolean;
  now: Date;
}) {
  const { otherParticipant: other, unreadCount } = conversation;
  const unread = unreadCount > 0;
  return (
    <li>
      <Link
        to={`/messages/${conversation.id}`}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 px-4 py-3 hover:bg-surface",
          selected && "bg-brand-tint hover:bg-brand-tint",
        )}
      >
        <Avatar firstName={other.firstName} lastName={other.lastName} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm", unread ? "font-semibold" : "font-medium")}>
              {fullName(other)}
            </span>
            <span className={cn("shrink-0 text-xs", unread ? "text-brand-ink" : "text-dim")}>
              {listTime(conversation.lastMessage?.sentAt ?? conversation.lastMessageAt, now)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={cn("truncate text-[13px]", unread ? "text-ink" : "text-dim")}>
              {previewOf(conversation, myId)}
            </span>
            {unread && (
              <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand px-1.5 text-xs font-medium text-white">
                {unreadCount}
                <span className="sr-only"> okunmamış mesaj</span>
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

// Search, "Tümü / Okunmamış" chips and the rows. Filtering is client-side over the loaded list.
export function ConversationList({
  myId,
  selectedId,
  onNewChat,
}: {
  myId: string;
  selectedId?: string;
  onNewChat: () => void;
}) {
  const conversations = useConversations();
  const [query, setQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const all = conversations.data ?? [];
  const visible = filterConversations(all, query, onlyUnread);
  const now = new Date();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 px-4 pt-4">
        <div className="relative flex-1">
          <Search
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-dim"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Sohbetlerde ara"
            placeholder="Ara"
            className="h-11 w-full rounded-full bg-sub pr-4 pl-10 text-sm placeholder:text-dim"
          />
        </div>
        <button
          type="button"
          onClick={onNewChat}
          aria-label="Yeni sohbet"
          title="Yeni sohbet"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-ink text-white"
        >
          <MessageCirclePlus size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-2 px-4 pt-3 pb-2">
        <SegButton active={!onlyUnread} onClick={() => setOnlyUnread(false)}>
          Tümü
        </SegButton>
        <SegButton active={onlyUnread} onClick={() => setOnlyUnread(true)}>
          Okunmamış
        </SegButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {conversations.isError ? (
          <QueryError error={conversations.error} />
        ) : conversations.isPending ? (
          <ConversationListSkeleton />
        ) : all.length === 0 ? (
          <EmptyState
            icon={MessageCirclePlus}
            title="Henüz sohbetin yok"
            text="Öğretmenin veya öğrencinle yazışmak için yeni bir sohbet başlat."
            action={
              <PillButton onClick={onNewChat}>
                <MessageCirclePlus size={14} strokeWidth={1.5} aria-hidden="true" />
                Yeni sohbet
              </PillButton>
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState
            text={onlyUnread && !query ? "Okunmamış mesajın yok." : "Eşleşen sohbet yok."}
          />
        ) : (
          <ul className="anim-fade">
            {visible.map((c) => (
              <Row
                key={c.id}
                conversation={c}
                myId={myId}
                selected={c.id === selectedId}
                now={now}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
