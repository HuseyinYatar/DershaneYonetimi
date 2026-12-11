import { useState } from "react";
import { toast } from "sonner";
import { useReportMessage } from "@/api/queries/messaging";
import { Modal } from "@/components/ui/Modal";
import { Field, PRIMARY_BUTTON, TEXTAREA } from "@/components/ui/form";
import { useIdempotencyKey } from "@/lib/useIdempotencyKey";

const MAX_REASON = 1000;

// Reports one message of the other participant; a branch admin reviews it later (not in this UI yet).
export function ReportDialog({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const report = useReportMessage();
  const key = useIdempotencyKey();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();

  const submit = () =>
    report.mutate(
      { messageId, reason: trimmed, idempotencyKey: key.key },
      {
        onSuccess: () => {
          toast.success("Şikayetin iletildi.");
          onClose();
        },
        onError: key.renewOnClientError,
      },
    );

  return (
    <Modal title="Mesajı şikayet et" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && !report.isPending) submit();
        }}
      >
        <p className="mb-3 text-[13px] text-dim">
          Şikayet yalnızca şube yöneticisine gider. Yönetici bu sohbeti inceleyebilir.
        </p>
        <Field label="Şikayet nedeni" htmlFor="report-reason">
          <textarea
            id="report-reason"
            data-autofocus
            rows={4}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={TEXTAREA}
          />
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-full border border-line bg-white px-5 text-sm font-medium hover:border-[#cfd2d9]"
          >
            Vazgeç
          </button>
          <button type="submit" disabled={!trimmed || report.isPending} className={PRIMARY_BUTTON}>
            Şikayet et
          </button>
        </div>
      </form>
    </Modal>
  );
}
