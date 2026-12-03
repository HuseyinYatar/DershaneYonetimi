import { useMe, useMyChildren } from "@/api/queries/user";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDateLong, greetingFor } from "@/lib/format";
import { childLabel } from "@/lib/guardian";
import { AttendanceCard } from "./AttendanceCard";
import { ExcusesCard } from "./ExcusesCard";

// What a guardian sees of a linked child on the overview: attendance and excuses. Exams have their own
// page; tasks are not shown to guardians. Each card asks its own service, which checks the guardian link.
export function GuardianDashboard({ studentId }: { studentId: string }) {
  const me = useMe();
  const child = useMyChildren().data?.find((c) => c.studentId === studentId);

  const now = new Date();
  const greeting = greetingFor(now.getHours());

  return (
    <>
      <PageHeader
        eyebrow={child ? `${formatDateLong(now)} · ${childLabel(child)}` : formatDateLong(now)}
        title={me.data?.firstName ? `${greeting}, ${me.data.firstName}!` : `${greeting}!`}
      />
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <AttendanceCard studentId={studentId} />
        <ExcusesCard studentId={studentId} />
      </div>
    </>
  );
}
