import { ArrowRight, UserX } from "lucide-react";
import { Link, Navigate } from "react-router";
import { useMe, useMyChildren } from "@/api/queries/user";
import { Card } from "@/components/ui/Card";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDateLong, greetingFor, initialsOf } from "@/lib/format";
import { childLabel } from "@/lib/guardian";

// A guardian's start page: one child opens that child's overview, several are listed to pick from,
// none gets a message (the branch admin links guardians to students).
export function GuardianHome() {
  const me = useMe();
  const children = useMyChildren();
  const list = children.data ?? [];

  if (list.length === 1) return <Navigate to={`/students/${list[0].studentId}`} replace />;

  const now = new Date();
  const greeting = greetingFor(now.getHours());
  return (
    <>
      <PageHeader
        eyebrow={formatDateLong(now)}
        title={me.data?.firstName ? `${greeting}, ${me.data.firstName}!` : `${greeting}!`}
      />
      {children.isError ? (
        <QueryError error={children.error} className="py-16" />
      ) : children.isPending ? (
        <div
          role="status"
          aria-label="Yükleniyor"
          className="mt-8 grid max-w-[980px] gap-4 md:grid-cols-2"
        >
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : list.length === 0 ? (
        <Card className="mt-8 max-w-2xl">
          <EmptyState
            icon={UserX}
            title="Size bağlı öğrenci yok"
            text="Öğrencinin bilgilerini görmek için dershane yönetiminden hesabınızın öğrenciye bağlanmasını isteyin."
          />
        </Card>
      ) : (
        <>
          <h2 className="mt-8 text-lg font-medium tracking-[-0.01em]">Öğrencileriniz</h2>
          <ul className="mt-4 grid max-w-[980px] gap-4 md:grid-cols-2">
            {list.map((child) => (
              <li key={child.studentId} className="anim-fade">
                <Card as="div" className="hover:border-[#cfd2d9]">
                  <Link to={`/students/${child.studentId}`} className="flex items-center gap-4 p-5">
                    <span
                      aria-hidden="true"
                      className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-tint text-[15px] font-medium text-brand-ink"
                    >
                      {initialsOf(child.firstName, child.lastName)}
                    </span>
                    <span className="min-w-0 flex-1 text-base font-medium">
                      {childLabel(child)}
                    </span>
                    <ArrowRight
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="text-dim"
                    />
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
