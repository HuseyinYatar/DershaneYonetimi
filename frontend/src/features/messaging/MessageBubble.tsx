import { Check, CheckCheck, Ellipsis } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_MESSAGE_LENGTH, canEditMessage, type ChatMessage } from "@/lib/chat";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MessagePhoto } from "./MessagePhoto";

const MENU_ITEM = "flex h-10 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-sub";

function MessageMenu({
  message,
  myId,
  onEdit,
  onDelete,
  onReport,
}: {
  message: ChatMessage;
  myId: string;
  onEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const [openAt, setOpenAt] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const mine = message.senderId === myId;

  useEffect(() => {
    if (openAt === null) return;
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenAt(null);
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [openAt]);

  if (message.deleted) return null;
  const choose = (action: () => void) => () => {
    setOpenAt(null);
    action();
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label="Mesaj işlemleri"
        aria-haspopup="menu"
        aria-expanded={openAt !== null}
        // Touch screens have no hover; there the button stays visible.
        onClick={() => setOpenAt(openAt === null ? Date.now() : null)}
        className="inline-flex size-8 items-center justify-center rounded-full text-dim hover:bg-white focus-visible:opacity-100 aria-expanded:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
      >
        <Ellipsis size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {openAt !== null && (
        <div
          role="menu"
          className={cn(
            "absolute bottom-9 z-20 w-44 rounded-2xl border border-line bg-white p-1",
            mine ? "right-0" : "left-0",
          )}
        >
          {mine && canEditMessage(message, myId, openAt) && (
            <button type="button" role="menuitem" onClick={choose(onEdit)} className={MENU_ITEM}>
              Düzenle
            </button>
          )}
          {mine ? (
            <button
              type="button"
              role="menuitem"
              onClick={choose(onDelete)}
              className={cn(MENU_ITEM, "text-(--status-danger-fg)")}
            >
              Sil
            </button>
          ) : (
            <button type="button" role="menuitem" onClick={choose(onReport)} className={MENU_ITEM}>
              Şikayet et
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function EditBox({
  initial,
  saving,
  onSave,
  onCancel,
}: {
  initial: string;
  saving: boolean;
  onSave: (content: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();
  const save = () => trimmed && trimmed !== initial && !saving && onSave(trimmed);

  return (
    <div className="w-full min-w-[min(18rem,70vw)] rounded-2xl border border-brand bg-white p-2">
      <textarea
        autoFocus
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Mesajı düzenle"
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
        }}
        className="w-full resize-none bg-transparent px-1 text-sm focus-visible:outline-none"
      />
      <div className="mt-1 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-8 rounded-full px-3 text-[13px] font-medium hover:bg-sub"
        >
          Vazgeç
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!trimmed || trimmed === initial || saving}
          className="h-8 rounded-full bg-ink px-3 text-[13px] font-medium text-white disabled:opacity-50"
        >
          Kaydet
        </button>
      </div>
    </div>
  );
}

function Body({ message }: { message: ChatMessage }) {
  if (message.deleted) return <span className="italic opacity-80">Bu mesaj silindi</span>;
  return <>{message.content}</>;
}

export function MessageBubble({
  message,
  myId,
  read,
  editing,
  saving,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onReport,
}: {
  message: ChatMessage;
  myId: string;
  /** The other participant has read this (own messages only). */
  read: boolean;
  editing: boolean;
  saving: boolean;
  onStartEdit: () => void;
  onSaveEdit: (content: string) => void;
  onCancelEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const mine = message.senderId === myId;
  const photo = message.type === "PHOTO" && !message.deleted;
  const menu = (
    <MessageMenu
      message={message}
      myId={myId}
      onEdit={onStartEdit}
      onDelete={onDelete}
      onReport={onReport}
    />
  );

  return (
    <div className={cn("group flex items-end gap-1", mine ? "justify-end" : "justify-start")}>
      {mine && !editing && menu}
      <div className={cn("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
        {editing ? (
          <EditBox
            initial={message.content ?? ""}
            saving={saving}
            onSave={onSaveEdit}
            onCancel={onCancelEdit}
          />
        ) : (
          <div
            className={cn(
              "rounded-[20px] text-sm leading-snug break-words whitespace-pre-wrap",
              photo ? "p-1.5" : "px-3.5 py-2",
              mine
                ? "rounded-br-md bg-brand text-white"
                : "rounded-bl-md border border-line bg-white",
              message.deleted && !mine && "text-dim",
            )}
          >
            {photo && (
              <MessagePhoto conversationId={message.conversationId} messageId={message.id} />
            )}
            {(!photo || message.content) && (
              <p className={cn(photo && "px-2 pt-1.5 pb-0.5")}>
                <Body message={message} />
              </p>
            )}
          </div>
        )}
        <span className="mt-1 px-1 text-[11px] text-dim">
          {formatTime(new Date(message.sentAt))}
          {message.editedAt && !message.deleted && " · düzenlendi"}
          {mine &&
            !message.deleted &&
            // One grey tick = saved on the server, two blue ticks = the other side has read it.
            // There is no "delivered" step: the service does not track delivery.
            (read ? (
              <CheckCheck aria-label="Okundu" className="ml-1 inline size-3.5 text-sky-500" />
            ) : (
              <Check aria-label="Gönderildi" className="ml-1 inline size-3.5 text-dim" />
            ))}
        </span>
      </div>
      {!mine && !editing && menu}
    </div>
  );
}
