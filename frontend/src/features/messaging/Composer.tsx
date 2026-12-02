import { ImagePlus, SendHorizontal, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSendMessage, useSendPhoto } from "@/api/queries/messaging";
import { MAX_MESSAGE_LENGTH, MAX_PHOTO_BYTES, PHOTO_TYPES } from "@/lib/chat";
import { useIdempotencyKey } from "@/lib/useIdempotencyKey";
import { useObjectUrl } from "@/lib/useObjectUrl";

const MAX_HEIGHT_PX = 144;

// Rounded input pill and a round send button. Enter sends, Shift+Enter breaks the line.
// A chosen photo shows above the field and is sent with the text as its caption.
// The Idempotency-Key stays the same until the text or the photo changes, so a retry or double
// click cannot create a second message.
export function Composer({
  conversationId,
  onSent,
}: {
  conversationId: string;
  onSent: () => void;
}) {
  const sendText = useSendMessage(conversationId);
  const sendPhoto = useSendPhoto(conversationId);
  const key = useIdempotencyKey();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const trimmed = text.trim();
  const pending = sendText.isPending || sendPhoto.isPending;

  const preview = useObjectUrl(photo);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [text]);

  const choose = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error("Yalnızca JPEG, PNG veya WebP fotoğraf gönderilebilir.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error("Fotoğraf en çok 10 MB olabilir.");
      return;
    }
    setPhoto(file);
    key.renew();
  };

  const submit = () => {
    if ((!trimmed && !photo) || pending) return;
    const options = {
      onSuccess: () => {
        setText("");
        setPhoto(null);
        key.renew();
        onSent();
        field.current?.focus();
      },
      onError: key.renewOnClientError,
    };
    if (photo) {
      sendPhoto.mutate(
        { file: photo, caption: trimmed || undefined, idempotencyKey: key.key },
        options,
      );
    } else {
      sendText.mutate({ content: trimmed, idempotencyKey: key.key }, options);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-end gap-2 border-t border-line bg-white p-3"
    >
      <input
        ref={picker}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        hidden
        data-testid="photo-input"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          // The same file can be chosen again after it was removed.
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => picker.current?.click()}
        disabled={pending}
        aria-label="Fotoğraf ekle"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-dim hover:bg-sub disabled:opacity-40"
      >
        <ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        {photo && (
          <div className="relative mb-2 size-16">
            {preview && (
              <img
                src={preview}
                alt="Seçilen fotoğraf"
                className="size-16 rounded-xl object-cover"
              />
            )}
            <button
              type="button"
              onClick={() => {
                setPhoto(null);
                key.renew();
              }}
              disabled={pending}
              aria-label="Fotoğrafı kaldır"
              className="absolute -top-1.5 -right-1.5 inline-flex size-6 items-center justify-center rounded-full bg-ink text-white disabled:opacity-40"
            >
              <X size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        )}
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          // An upload takes seconds; text typed meanwhile would be cleared when it succeeds.
          readOnly={sendPhoto.isPending}
          aria-label={photo ? "Fotoğraf açıklaması" : "Mesaj yaz"}
          placeholder={photo ? "Açıklama ekle (isteğe bağlı)" : "Mesaj yaz"}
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
        disabled={(!trimmed && !photo) || pending}
        aria-label="Gönder"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:opacity-40"
      >
        <SendHorizontal size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </form>
  );
}
