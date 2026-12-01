import { SendHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useSendMessage } from "@/api/queries/messaging";
import { MAX_MESSAGE_LENGTH } from "@/lib/chat";
import { useIdempotencyKey } from "@/lib/useIdempotencyKey";

const MAX_HEIGHT_PX = 144;

// Rounded input pill and a round send button. Enter sends, Shift+Enter breaks the line.
// The Idempotency-Key stays the same until the text changes, so a retry or double click cannot
// create a second message.
export function Composer({
  conversationId,
  onSent,
}: {
  conversationId: string;
  onSent: () => void;
}) {
  const send = useSendMessage(conversationId);
  const key = useIdempotencyKey();
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const trimmed = text.trim();

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [text]);

  const submit = () => {
    if (!trimmed || send.isPending) return;
    send.mutate(
      { content: trimmed, idempotencyKey: key.key },
      {
        onSuccess: () => {
          setText("");
          key.renew();
          onSent();
          field.current?.focus();
        },
        onError: key.renewOnClientError,
      },
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-end gap-2 border-t border-line bg-white p-3"
    >
      <div className="min-w-0 flex-1">
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          aria-label="Mesaj yaz"
          placeholder="Mesaj yaz"
          onChange={(e) => {
            setText(e.target.value);
            key.renew();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="block max-h-36 w-full resize-none rounded-[22px] bg-sub px-4 py-[11px] text-sm leading-snug placeholder:text-dim"
        />
        {text.length >= MAX_MESSAGE_LENGTH - 500 && (
          <p className="mt-1 px-4 text-right text-[11px] text-dim">
            {text.length} / {MAX_MESSAGE_LENGTH}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={!trimmed || send.isPending}
        aria-label="Gönder"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:opacity-40"
      >
        <SendHorizontal size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </form>
  );
}
