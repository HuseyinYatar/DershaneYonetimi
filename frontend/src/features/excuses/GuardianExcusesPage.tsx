import { zodResolver } from "@hookform/resolvers/zod";
import { FileCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import { useParams } from "react-router";
import { useGuardianExcuses, useRequestExcuse } from "@/api/queries/attendance";
import { useMyChildren } from "@/api/queries/user";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { Field, PRIMARY_BUTTON, TEXTAREA } from "@/components/ui/form";
import { FormDatePicker } from "@/components/ui/FormPickers";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { TableHead, TableRow, Td, Th } from "@/components/ui/Table";
import {
  excuseFormSchema,
  formatExcuseRange,
  toExcuseRequest,
  type ExcuseFormValues,
} from "@/lib/excuseForm";
import { formatDayMonth } from "@/lib/format";
import { childLabel } from "@/lib/guardian";
import { excuseBadge } from "@/lib/status/attendance";
import { useConfirm } from "@/lib/useConfirm";
import { useIdempotencyKey } from "@/lib/useIdempotencyKey";
import { dateKey } from "@/lib/week";

const COLS = "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[150px_minmax(0,1fr)_130px_110px]";

// Guardian: report an absence excuse for the child and follow the decisions. The branch admin approves
// or rejects it (ExcusesPage); a decided excuse cannot change.
export function GuardianExcusesPage() {
  const { studentId = "" } = useParams();
  const child = useMyChildren().data?.find((c) => c.studentId === studentId);

  return (
    <>
      <PageHeader eyebrow={child ? childLabel(child) : undefined} title="Mazeretler" />
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
        <ExcuseForm studentId={studentId} />
        <ExcuseList studentId={studentId} />
      </div>
    </>
  );
}

function ExcuseForm({ studentId }: { studentId: string }) {
  const request = useRequestExcuse();
  const idempotency = useIdempotencyKey();
  const ask = useConfirm();
  const today = dateKey(new Date());
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ExcuseFormValues>({
    resolver: zodResolver(excuseFormSchema),
    defaultValues: { fromDate: today, toDate: today, reason: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    const confirmed = await ask({
      title: "Mazeret bildirilsin mi?",
      text: "Gönderdikten sonra değiştirilemez. Şube yöneticisi onaylar veya reddeder.",
      confirmLabel: "Bildir",
    });
    if (!confirmed) return;
    request.mutate(
      { body: toExcuseRequest(studentId, values), idempotencyKey: idempotency.key },
      {
        onSuccess: () => {
          reset();
          idempotency.renew();
        },
        onError: idempotency.renewOnClientError,
      },
    );
  });

  return (
    <Card className="p-5">
      <CardTitle>Mazeret bildir</CardTitle>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Başlangıç" htmlFor="excuse-from" error={errors.fromDate?.message}>
            <FormDatePicker id="excuse-from" control={control} name="fromDate" />
          </Field>
          <Field label="Bitiş" htmlFor="excuse-to" error={errors.toDate?.message}>
            <FormDatePicker id="excuse-to" control={control} name="toDate" />
          </Field>
        </div>
        <Field label="Neden" htmlFor="excuse-reason" error={errors.reason?.message}>
          <textarea
            id="excuse-reason"
            rows={4}
            maxLength={500}
            className={TEXTAREA}
            {...register("reason")}
          />
        </Field>
        <div>
          <button type="submit" disabled={request.isPending} className={PRIMARY_BUTTON}>
            {request.isPending ? "Gönderiliyor…" : "Gönder"}
          </button>
        </div>
      </form>
    </Card>
  );
}

function ExcuseList({ studentId }: { studentId: string }) {
  const excuses = useGuardianExcuses(studentId);
  const list = excuses.data ?? [];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        className="px-5 pt-5 pb-4"
        title={
          <>
            Bildirilen mazeretler{" "}
            <span className="font-normal text-dim">{excuses.data ? list.length : ""}</span>
          </>
        }
      />
      <TableHead cols={COLS}>
        <Th>Tarih</Th>
        <Th className="hidden md:flex">Neden</Th>
        <Th>Durum</Th>
        <Th className="hidden md:flex">Bildirildi</Th>
      </TableHead>
      {excuses.isError ? (
        <QueryError error={excuses.error} />
      ) : excuses.isPending ? (
        <div className="pt-4">
          <SkeletonRows rows={3} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={FileCheck}
          title="Mazeret yok"
          text="Bu öğrenci için henüz mazeret bildirilmedi."
        />
      ) : (
        list.map((excuse) => {
          const badge = excuseBadge(excuse.status ?? "PENDING");
          return (
            <TableRow key={excuse.id} cols={COLS} className="anim-fade">
              <Td>
                <div className="text-sm font-medium">
                  {formatExcuseRange(excuse.fromDate, excuse.toDate)}
                </div>
                <div className="truncate text-[13px] text-dim md:hidden">{excuse.reason}</div>
              </Td>
              <Td className="hidden text-sm md:block">{excuse.reason}</Td>
              <Td>
                <StatusBadge tone={badge.tone} label={badge.label} size="sm" />
              </Td>
              <Td className="hidden text-sm text-dim md:block">
                {excuse.createdAt ? formatDayMonth(new Date(excuse.createdAt)) : "—"}
              </Td>
            </TableRow>
          );
        })
      )}
    </Card>
  );
}
