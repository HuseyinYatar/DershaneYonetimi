import { CalendarCheck, ClipboardList, Target } from "lucide-react";
import { useParams } from "react-router";
import { useAttendanceSummary } from "@/api/queries/attendance";
import { useStudentTytResults } from "@/api/queries/exam";
import { useAssignments } from "@/api/queries/task";
import { useMe, useMyClassrooms } from "@/api/queries/user";
import type { Role } from "@/auth/actor";
import { useActor } from "@/auth/useActor";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatStrip } from "@/components/ui/StatStrip";
import { attendanceRate } from "@/lib/attendance";
import { countByStatus } from "@/lib/assignments";
import { formatDateLong, formatNet, formatPercent, greetingFor } from "@/lib/format";
import { AttendanceCard } from "./AttendanceCard";
import { GuardianDashboard } from "./GuardianDashboard";
import { LastExamCard } from "./LastExamCard";
import { ProgressCard } from "./ProgressCard";
import { TasksCard } from "./TasksCard";
import { WeakTopicsCard } from "./WeakTopicsCard";
import { StudentExamView } from "./StudentExamView";
import { WeekCard } from "./WeekCard";

// A teacher opening a student sees the exam side only: the task and attendance services may refuse them.
// A guardian (without a staff role) sees the child's overview.
export function DashboardPage() {
  const { studentId = "" } = useParams();
  const actor = useActor();
  if (actor?.id === studentId) return <OwnDashboard studentId={studentId} />;
  if (isGuardianOnly(actor?.roles ?? [])) return <GuardianDashboard studentId={studentId} />;
  return <StudentExamView studentId={studentId} />;
}

// A teacher or admin who is also a guardian opens students as staff; their own child's data still loads
// there, the services allow it.
function isGuardianOnly(roles: Role[]): boolean {
  return roles.includes("guardian") && !roles.includes("teacher") && !roles.includes("admin");
}

function OwnDashboard({ studentId }: { studentId: string }) {
  const me = useMe();
  const assignments = useAssignments(studentId);
  const results = useStudentTytResults(studentId);
  const summary = useAttendanceSummary(studentId);
  const classroom = useMyClassrooms().data?.[0]?.name;

  const now = new Date();
  const greeting = greetingFor(now.getHours());
  const rate = attendanceRate(summary.data);
  const lastNet = results.data?.[0]?.net;

  return (
    <>
      <PageHeader
        eyebrow={classroom ? `${formatDateLong(now)} · ${classroom}` : formatDateLong(now)}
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
          ]}
        />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2 wide:grid-cols-3">
        <LastExamCard studentId={studentId} />
        <AttendanceCard studentId={studentId} />
        <WeakTopicsCard studentId={studentId} />
        <ProgressCard studentId={studentId} />
        <TasksCard studentId={studentId} />
        <WeekCard studentId={studentId} />
      </div>
    </>
  );
}
