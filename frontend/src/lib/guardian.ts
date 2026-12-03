import type { components } from "@/api/schema/user";

type Child = components["schemas"]["GuardianChildResponse"];

// "Ayşe Yılmaz · 12. sınıf": the children list carries the grade, not the classroom name.
export function childLabel(child: Child): string {
  const name = [child.firstName, child.lastName].filter(Boolean).join(" ") || "Öğrenci";
  return child.gradeLevel ? `${name} · ${child.gradeLevel}. sınıf` : name;
}

// A student opens their own task and attendance pages at /tasks and /attendance; a guardian opens the
// child's pages under /students/{id}, so the child stays in the address.
export function studentPagePath(
  page: "tasks" | "attendance" | "excuses",
  studentId: string,
  viewerId: string | undefined,
): string {
  return studentId === viewerId ? `/${page}` : `/students/${studentId}/${page}`;
}

// The same page for another child. Keeps the section (results, tasks …) and drops what is below it,
// which belonged to the previous child (an exam, an assignment). Outside /students (notifications) the
// path stays and the choice moves to ?student=.
export function childPath(pathname: string, nextId: string): string {
  const match = /^\/students\/[^/]+(\/[^/]+)?/.exec(pathname);
  if (match) return `/students/${nextId}${match[1] ?? ""}`;
  return `${pathname}?student=${nextId}`;
}
