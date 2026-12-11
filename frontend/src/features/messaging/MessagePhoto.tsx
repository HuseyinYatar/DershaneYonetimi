import { useEffect, useRef, useState } from "react";
import { useMessagePhoto } from "@/api/queries/messaging";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useObjectUrl } from "@/lib/useObjectUrl";

// Same box while loading, failed and loaded, so the list does not jump when a photo arrives.
const BOX = "size-56 rounded-2xl";

// True once the element is near the viewport and stays true after: 50 photos opened at once would
// run into the gateway rate limit.
function useNearViewport(ref: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setNear(true),
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

export function MessagePhoto({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const near = useNearViewport(holder);
  const photo = useMessagePhoto(conversationId, messageId, near);
  const url = useObjectUrl(photo.data);
  const [enlarged, setEnlarged] = useState(false);

  return (
    <div ref={holder}>
      {photo.isError ? (
        <div
          className={`${BOX} flex flex-col items-center justify-center gap-2 bg-sub px-3 text-center text-[13px] text-dim`}
        >
          Fotoğraf alınamadı.
          <button
            type="button"
            onClick={() => void photo.refetch()}
            className="h-8 rounded-full border border-line bg-white px-3 font-medium text-ink"
          >
            Tekrar dene
          </button>
        </div>
      ) : url ? (
        <button
          type="button"
          onClick={() => setEnlarged(true)}
          aria-label="Fotoğrafı büyüt"
          className={`${BOX} block overflow-hidden`}
        >
          <img src={url} alt="Fotoğraf" className="size-full object-cover" />
        </button>
      ) : (
        <div role="status" aria-label="Fotoğraf yükleniyor">
          <Skeleton className={BOX} />
        </div>
      )}
      {enlarged && url && (
        <Modal
          title="Fotoğraf"
          onClose={() => setEnlarged(false)}
          fade={false}
          // The panel takes the photo's own width: no white bands beside a portrait photo.
          className="w-fit max-w-[min(92vw,64rem)] p-3"
        >
          <img
            src={url}
            alt="Fotoğraf"
            className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full rounded-2xl"
          />
        </Modal>
      )}
    </div>
  );
}
