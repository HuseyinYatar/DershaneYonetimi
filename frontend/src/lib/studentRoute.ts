import type { Role } from "@/auth/actor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StudentRouteVerdict = "allowed" | "notFound" | "pending";

// Whether a /students/{id}/… page may open, decided before it sends any request. A broken id, a
// student opening someone else, a guardian opening a child not linked to them: all "notFound", one
// answer that does not reveal whether the student exists. Teachers and admins see many students; the
// services decide for them. Only for screens: the services still authorize every request.
export function studentRouteVerdict(
  studentId: string,
  roles: Role[],
  viewerId: string | undefined,
  childIds: string[] | undefined,
): StudentRouteVerdict {
  if (!UUID.test(studentId)) return "notFound";
  if (roles.includes("teacher") || roles.includes("admin")) return "allowed";
  if (roles.includes("student") && studentId === viewerId) return "allowed";
  if (roles.includes("guardian")) {
    if (!childIds) return "pending";
    return childIds.includes(studentId) ? "allowed" : "notFound";
  }
  return "notFound";
}
