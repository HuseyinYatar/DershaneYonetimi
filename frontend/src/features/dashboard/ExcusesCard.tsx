import { FileCheck, Plus } from "lucide-react";
import { Link } from "react-router";
import { useGuardianExcuses } from "@/api/queries/attendance";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { PRIMARY_BUTTON } from "@/components/ui/form";
import { PillLink } from "@/components/ui/Pill";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatExcuseRange } from "@/lib/excuseForm";
import { excuseBadge } from "@/lib/status/attendance";
import { cn } from "@/lib/utils";

const RECENT = 3;

// Guardian's overview: the latest excuses reported for the child and the way to report one.
export function ExcusesCard({ studentId }: { studentId: string }) {
  const excuses = useGuardianExcuses(studentId);
  const path = `/students/${studentId}/excuses`;
  const recent = (excuses.data ?? []).slice(0, RECENT);

  return (
    <Card className="flex flex-col p-5">
      <CardHeader
        title="Mazeretler"
        icon={<FileCheck size={18} strokeWidth={1.5} aria-hidden="true" />}
        action={<PillLink to={path}>Tümü</PillLink>}
      />
      <div className="mt-4 flex-1">
        {excuses.isError ? (
          <QueryError error={excuses.error} />
        ) : excuses.isPending ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 2 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState text="Henüz mazeret bildirilmedi." />
        ) : (
          <ul>
            {recent.map((excuse) => {
              const badge = excuseBadge(excuse.status ?? "PENDING");
              return (
                <li
                  key={excuse.id}
                  className="anim-fade flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">
                      {formatExcuseRange(excuse.fromDate, excuse.toDate)}
                    </div>
                    <div className="truncate text-[13px] text-dim">{excuse.reason}</div>
                  </div>
                  <StatusBadge tone={badge.tone} label={badge.label} size="sm" />
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Link to={path} className={cn(PRIMARY_BUTTON, "mt-4 justify-center gap-2")}>
        <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
        Mazeret bildir
      </Link>
    </Card>
  );
}
