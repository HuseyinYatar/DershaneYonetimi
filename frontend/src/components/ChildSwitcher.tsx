import { useLocation, useMatch, useNavigate, useSearchParams } from "react-router";
import { useMyChildren } from "@/api/queries/user";
import { useActor } from "@/auth/useActor";
import { SegButton } from "@/components/ui/Pill";
import { childLabel, childPath } from "@/lib/guardian";

// Pages of one student keep that student in the address, so the choice survives a reload and needs no
// global state: /students/{id}/… or, outside those pages (notifications), ?student={id}. An id that is
// not one of the guardian's children (typed by hand) is never used; then the first child.
export function useSelectedChildId(): string | undefined {
  const isGuardian = !!useActor()?.roles.includes("guardian");
  const match = useMatch({ path: "/students/:studentId", end: false });
  const [params] = useSearchParams();
  const children = useMyChildren(isGuardian);
  if (!isGuardian) return undefined;
  const ids = (children.data ?? []).map((child) => child.studentId);
  const wanted = match?.params.studentId ?? params.get("student");
  if (wanted && ids.includes(wanted)) return wanted;
  return ids[0] ?? undefined;
}

// Guardians with more than one child switch between them here; the page stays the same.
export function ChildSwitcher() {
  const isGuardian = !!useActor()?.roles.includes("guardian");
  const children = useMyChildren(isGuardian);
  const selected = useSelectedChildId();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const list = children.data ?? [];
  if (!isGuardian || list.length < 2) return null;

  return (
    <div role="group" aria-label="Öğrenci" className="mb-5 flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[13px] text-dim">Öğrenci</span>
      {list.map((child) => (
        <SegButton
          key={child.studentId}
          active={child.studentId === selected}
          onClick={() => void navigate(childPath(pathname, child.studentId ?? ""))}
        >
          {childLabel(child)}
        </SegButton>
      ))}
    </div>
  );
}
