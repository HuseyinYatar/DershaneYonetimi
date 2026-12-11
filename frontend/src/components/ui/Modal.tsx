import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { type ReactNode, useEffect, useId, useRef } from "react";

// Centered dialog in the look of ConfirmProvider. Escape or a click outside closes it; focus moves
// to the first field (or the close button) and returns to the opener on close.
// shortcut: Tab is not trapped inside the dialog; add it if a modal ever holds long forms.
export function Modal({
  title,
  onClose,
  children,
  className,
  fade = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Overrides the panel's width and padding (e.g. for a photo). */
  className?: string;
  /** False opens the panel at once, without the fade-in. */
  fade?: boolean;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    const first = panel.current?.querySelector<HTMLElement>("[data-autofocus]");
    (first ?? panel.current?.querySelector<HTMLElement>("button"))?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        className={cn(
          "flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl border border-line bg-white p-6",
          fade && "anim-fade",
          className,
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-medium">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Kapat" className="close-roll">
            {/* Button from Uiverse.io by doniaskima (MIT), styles in index.css (.close-roll). */}
            <span className="close-roll-label">
              <X size={16} strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="close-roll-letters">
              <X size={16} strokeWidth={2.5} aria-hidden="true" />
            </span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
