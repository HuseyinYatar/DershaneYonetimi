import { CalendarCheck, ClipboardList, FileCheck, Target } from "lucide-react";
import { useAttendanceSummary, useGuardianExcuses } from "@/api/queries/attendance";
import { useStudentTytResults } from "@/api/queries/exam";
import { useAssignments } from "@/api/queries/task";
import { useMe, useMyChildren } from "@/api/queries/user";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatStrip } from "@/components/ui/StatStrip";
import { countByStatus } from "@/lib/assignments";
import { attendanceRate } from "@/lib/attendance";
import { formatDateLong, formatNet, formatPercent, greetingFor } from "@/lib/format";
import { childLabel } from "@/lib/guardian";
import { AttendanceCard } from "./AttendanceCard";
import { ExcusesCard } from "./ExcusesCard";
import { LastExamCard } from "./LastExamCard";
import { TasksCard } from "./TasksCard";

// What a guardian sees of a linked child: last exam, attendance, excuses and tasks. Each card asks its
// own service; the services check the guardian link, the page only picks the cards.
export function GuardianDashboard({ studentId }: { studentId: string }) {
  const me = useMe();
  const child = useMyChildren().data?.find((c) => c.studentId === studentId);
  const assignments = useAssignments(studentId);
  const results = useStudentTytResults(studentId);
  const summary = useAttendanceSummary(studentId);
  const excuses = useGuardianExcuses(studentId);

  const now = new Date();
  const greeting = greetingFor(now.getHours());
  const rate = attendanceRate(summary.data);
  const lastNet = results.data?.[0]?.net;
  const pendingExcuses = excuses.data?.filter((e) => e.status === "PENDING").length;

  return (
    <>
      <PageHeader
        eyebrow={child ? `${formatDateLong(now)} · ${childLabel(child)}` : formatDateLong(now)}
        title={me.data?.firstName ? `${greeting}, ${me.data.firstName}!` : `${greeting}!`}
      />
      <div className="mt-6">
        <StatStrip
          stats={[
            {
              icon: ClipboardList,
              value: assignments.data ? String(countByStatus(assignments.data).waiting) : "—",
              label: "bekleyen görev",
            },
            { icon: Target, value: lastNet ? formatNet(lastNet) : "—", label: "son net" },
            {
              icon: CalendarCheck,
              value: rate === null ? "—" : formatPercent(rate),
              label: "katılım",
            },
            {
              icon: FileCheck,
              value: pendingExcuses === undefined ? "—" : String(pendingExcuses),
              label: "bekleyen mazeret",
              to: `/students/${studentId}/excuses`,
            },
          ]}
        />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2 wide:grid-cols-3">
        <LastExamCard studentId={studentId} />
        <AttendanceCard studentId={studentId} />
        <ExcusesCard studentId={studentId} />
        <TasksCard studentId={studentId} className="wide:col-span-3" />
      </div>
    </>
  );
}
