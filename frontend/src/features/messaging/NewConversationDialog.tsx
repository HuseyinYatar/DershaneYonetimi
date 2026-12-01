import { useState } from "react";
import { useNavigate } from "react-router";
import { useOpenConversation } from "@/api/queries/messaging";
import { useClassroomsStudents, useClassroomsTeachers, useMyClassrooms } from "@/api/queries/user";
import { useActor } from "@/auth/useActor";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "./Avatar";

interface Person {
  id: string;
  firstName: string;
  lastName: string;
  detail: string;
}

// Students reach their classroom's teachers, teachers the students of their classrooms
// (the messaging service has no directory of its own).
function useReachablePeople(asStudent: boolean) {
  const classrooms = useMyClassrooms();
  const ids = (classrooms.data ?? []).map((c) => c.id ?? "");
  const teachers = useClassroomsTeachers(asStudent ? ids : []);
  const students = useClassroomsStudents(asStudent ? [] : ids);
  const people = new Map<string, Person>();

  if (asStudent) {
    for (const list of teachers.byClassroom.values()) {
      for (const t of list) {
        const held = people.get(t.teacherId ?? "");
        const subject = t.subjectName ?? "";
        if (held) {
          if (subject && !held.detail.split(", ").includes(subject)) {
            held.detail = held.detail ? `${held.detail}, ${subject}` : subject;
          }
        } else {
          people.set(t.teacherId ?? "", {
            id: t.teacherId ?? "",
            firstName: t.firstName ?? "",
            lastName: t.lastName ?? "",
            detail: subject,
          });
        }
      }
    }
  } else {
    const classroomNames = new Map((classrooms.data ?? []).map((c) => [c.id ?? "", c.name ?? ""]));
    for (const [classroomId, list] of students.byClassroom) {
      for (const s of list) {
        people.set(s.studentId ?? "", {
          id: s.studentId ?? "",
          firstName: s.firstName ?? "",
          lastName: s.lastName ?? "",
          detail: classroomNames.get(classroomId) ?? "",
        });
      }
    }
  }

  const sorted = [...people.values()].sort((a, b) =>
    `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr-TR"),
  );
  return {
    people: sorted,
    pending: classrooms.isPending || teachers.pending || students.pending,
    error: classrooms.error,
  };
}

export function NewConversationDialog({ onClose }: { onClose: () => void }) {
  const asStudent = !!useActor()?.roles.includes("student");
  const navigate = useNavigate();
  const open = useOpenConversation();
  const { people, pending, error } = useReachablePeople(asStudent);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase("tr-TR");
  const visible = people.filter((p) =>
    `${p.firstName} ${p.lastName}`.toLocaleLowerCase("tr-TR").includes(needle),
  );

  const choose = (person: Person) =>
    open.mutate(person.id, {
      onSuccess: (conversation) => {
        onClose();
        void navigate(`/messages/${conversation.id}`);
      },
    });

  return (
    <Modal title="Yeni sohbet" onClose={onClose}>
      <input
        type="search"
        data-autofocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={asStudent ? "Öğretmen ara" : "Öğrenci ara"}
        placeholder="Ara"
        className="h-11 w-full rounded-full bg-sub px-4 text-sm placeholder:text-dim"
      />
      <div className="mt-3 -mr-2 min-h-24 overflow-y-auto pr-2">
        {error ? (
          <QueryError error={error} />
        ) : pending ? (
          <div role="status" aria-label="Yükleniyor" className="flex flex-col gap-3 py-1">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : people.length === 0 ? (
          <EmptyState
            text={
              asStudent
                ? "Sınıfına atanmış öğretmen yok."
                : "Sınıflarında yazışabileceğin öğrenci yok."
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState text="Eşleşen kişi yok." />
        ) : (
          <ul>
            {visible.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  disabled={open.isPending}
                  onClick={() => choose(person)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-surface disabled:opacity-50"
                >
                  <Avatar firstName={person.firstName} lastName={person.lastName} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {person.firstName} {person.lastName}
                    </span>
                    {person.detail && (
                      <span className="block truncate text-[13px] text-dim">{person.detail}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
