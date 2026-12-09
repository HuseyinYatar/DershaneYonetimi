import type { ReactNode } from "react";
import { useMatch } from "react-router";
import { useMyChildren } from "@/api/queries/user";
import { useActor } from "@/auth/useActor";
import { NotFoundPage } from "@/components/NotFoundPage";
import { QueryError } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { studentRouteVerdict } from "@/lib/studentRoute";

// Wraps the page content (AppShell). On /students/{id}/… it shows the 404 page instead of the page when
// the id cannot be opened, so no card loads and no request is sent. Other paths pass through.
export function StudentRouteGuard({ children }: { children: ReactNode }) {
  const actor = useActor();
  const match = useMatch({ path: "/students/:studentId", end: false });
  const roles = actor?.roles ?? [];
  const asksChildren = !!match && roles.includes("guardian");
  const myChildren = useMyChildren(asksChildren);

  if (!match || !actor) return children;
  const childIds = myChildren.data?.map((child) => child.studentId ?? "");
  const verdict = studentRouteVerdict(match.params.studentId ?? "", roles, actor.id, childIds);

  if (verdict === "allowed") return children;
  if (verdict === "notFound") return <NotFoundPage />;
  if (myChildren.isError) return <QueryError error={myChildren.error} className="py-16" />;
  return (
    <div role="status" aria-label="Yükleniyor" className="flex flex-col gap-4">
      <Skeleton className="h-10 w-72 max-w-full rounded-full" />
      <Skeleton className="h-64" />
    </div>
  );
}
