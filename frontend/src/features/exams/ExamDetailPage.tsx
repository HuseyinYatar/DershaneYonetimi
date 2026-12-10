import { ChartNoAxesColumn } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "@/lib/useConfirm";
import { Link, useParams, useSearchParams } from "react-router";
import {
  useExamResults,
  useExamSubjectNames,
  useMockExam,
  usePublishExam,
  useTopicAnalysis,
} from "@/api/queries/exam";
import { useActor } from "@/auth/useActor";
import { ScoreInline } from "@/components/ScoreInline";
import { StatusBadge } from "@/components/StatusBadge";
import { Bar } from "@/components/ui/Bar";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { Breadcrumb, PageHeader } from "@/components/ui/PageHeader";
import { PRIMARY_BUTTON } from "@/components/ui/form";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { TableHead, TableRow, Td, Th } from "@/components/ui/Table";
import {
  formatDeadline,
  formatFullDateWithWeekday,
  formatInt,
  formatNet,
  formatPercent,
  parseDateOnly,
  ratioToPercent,
} from "@/lib/format";
import { examBadge } from "@/lib/status/exams";
import { AnswerKeyCard } from "./AnswerKeyCard";
import { ImportCard } from "./ImportCard";
import { NationalStatisticsCard } from "./NationalStatisticsCard";
import { UnmatchedRowsCard } from "./UnmatchedRowsCard";

const BACK = { label: "Denemeler", to: "/exams" };
const RESULT_COLS =
  "grid-cols-[minmax(0,1fr)_64px] md:grid-cols-[minmax(0,1.2fr)_50px_50px_50px_70px_minmax(0,1.4fr)_60px]";
const TOPIC_COLS = "grid-cols-[minmax(0,1fr)_64px] md:grid-cols-[minmax(0,1fr)_90px_190px]";

function ResultsCard({ mockExamId, locked }: { mockExamId: string; locked: boolean }) {
  const ask = useConfirm();
  const results = useExamResults(mockExamId);
  const list = results.data ?? [];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        className="px-5 pt-5 pb-4"
        title={
          <>
            Sonuçlar <span className="font-normal text-dim">{list.length}</span>
          </>
        }
      />
      <TableHead cols={RESULT_COLS}>
        <Th>Öğrenci</Th>
        <Th className="hidden md:flex">D</Th>
        <Th className="hidden md:flex">Y</Th>
        <Th className="hidden md:flex">B</Th>
        <Th>Net</Th>
        <Th className="hidden md:flex">Puan</Th>
        <Th className="hidden md:flex">Sıra</Th>
      </TableHead>
      {results.isError ? (
        <QueryError error={results.error} />
      ) : results.isPending ? (
        <div className="pt-4">
          <SkeletonRows rows={5} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState text="Bu deneme için henüz sonuç yok." />
      ) : (
        list.map((row) => (
          <TableRow key={row.studentId} cols={RESULT_COLS} className="anim-fade">
            <Td>
              <Link
                to={`/students/${row.studentId}/results/${mockExamId}`}
                // The detail page serves published exams only; say so instead of opening it.
                onClick={(event) => {
                  if (!locked) return;
                  event.preventDefault();
                  void ask({
                    title: "Sonuçlar henüz açıklanmadı",
                    text: "Sonuçlar açıklanmadan öğrencinin detaylarını göremezsiniz.",
                    confirmLabel: "Tamam",
                    notice: true,
                  });
                }}
                className="text-sm font-medium hover:underline"
              >
                {row.fullName ?? "Öğrenci"}
              </Link>
              <div className="text-[13px] text-dim md:hidden">
                {row.branchRank === null ? "—" : `${formatInt(row.branchRank)}. sıra`}
              </div>
            </Td>
            <Td className="hidden text-sm md:block">{row.correct}</Td>
            <Td className="hidden text-sm md:block">{row.wrong}</Td>
            <Td className="hidden text-sm md:block">{row.blank}</Td>
            <Td className="text-[15px] font-medium">{formatNet(row.net)}</Td>
            <Td className="hidden flex-col gap-1 md:flex">
              {row.scores.length === 0 ? (
                <span className="text-dim">—</span>
              ) : (
                row.scores.map((score) => <ScoreInline key={score.scoreTypeId} score={score} />)
              )}
            </Td>
            <Td className="hidden text-sm md:block">
              {row.branchRank === null ? "—" : formatInt(row.branchRank)}
            </Td>
          </TableRow>
        ))
      )}
    </Card>
  );
}

// Weakest topic first (the service sorts by success rate); its bar is the accent one.
function TopicsCard({ mockExamId }: { mockExamId: string }) {
  const analysis = useTopicAnalysis(mockExamId);
  const subjectNames = useExamSubjectNames();
  const list = analysis.data ?? [];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="px-5 pt-5 pb-4" title="Konu analizi" />
      <TableHead cols={TOPIC_COLS}>
        <Th>Konu</Th>
        <Th className="hidden md:flex">Soru</Th>
        <Th icon={ChartNoAxesColumn} divider>
          Başarı
        </Th>
      </TableHead>
      {analysis.isError ? (
        <QueryError error={analysis.error} />
      ) : analysis.isPending ? (
        <div className="pt-4">
          <SkeletonRows rows={5} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState text="Bu deneme için konu verisi yok." />
      ) : (
        list.map((topic, i) => {
          const percent = ratioToPercent(topic.successRate);
          return (
            <TableRow key={topic.topicId} cols={TOPIC_COLS}>
              <Td>
                <div className="text-sm font-medium">{topic.topicName}</div>
                <div className="text-[13px] text-dim">
                  {subjectNames.get(topic.subjectId) ?? "Ders"} · {topic.studentCount} öğrenci
                </div>
              </Td>
              <Td className="hidden text-sm md:block">
                {topic.correct} / {topic.questionCount}
              </Td>
              <Td divider className="flex items-center gap-3">
                <span className="hidden flex-1 md:flex">
                  <Bar percent={percent} accent={i === 0} delay={Math.min(i, 12) * 50} />
                </span>
                <span className="w-10 text-right text-[13px] text-dim">
                  {formatPercent(percent)}
                </span>
              </Td>
            </TableRow>
          );
        })
      )}
    </Card>
  );
}

export function ExamDetailPage() {
  const { mockExamId = "" } = useParams();
  const exam = useMockExam(mockExamId);
  const ask = useConfirm();
  const publish = usePublishExam(mockExamId);
  const roles = useActor()?.roles ?? [];
  const isAdmin = roles.includes("admin");
  const isSuperAdmin = roles.includes("super-admin");
  const [params, setParams] = useSearchParams();
  const jobId = params.get("job");
  const data = exam.data;
  const badge = data ? examBadge(data.status) : undefined;
  // Students may still upload sheets until the scan deadline; only a super-admin may publish earlier.
  const scanDeadline = data?.scanDeadline ? new Date(data.scanDeadline) : undefined;
  const [openedAt] = useState(() => Date.now());
  const scanning = !!scanDeadline && scanDeadline.getTime() > openedAt;

  const onPublish = async () => {
    // Decided at click time: the page may have been open since before the deadline.
    if (!scanDeadline || scanDeadline.getTime() <= Date.now()) {
      const ok = await ask({
        title: "Sonuçlar açıklansın mı?",
        text: "Öğrenciler ve veliler bilgilendirilir, geri alınamaz.",
        confirmLabel: "Açıkla",
      });
      if (ok) publish.mutate({});
      return;
    }
    const ok = await ask({
      title: "Son okutma tarihi henüz gelmedi",
      text:
        `Bu denemenin son okutma tarihi ${formatDeadline(scanDeadline)}. Şimdi açıklarsanız öğrenciler ` +
        "bu deneme için optik yükleyemez; sonuçlar öğrencilere ve velilere bildirilir, geri alınamaz. " +
        "Yine de açıklamak istiyor musunuz?",
      confirmLabel: "Yine de açıkla",
      danger: true,
    });
    if (ok) publish.mutate({ beforeDeadline: true });
  };

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumb parent={BACK} current={data?.name ?? "Deneme"} />}
        eyebrow={data ? formatFullDateWithWeekday(parseDateOnly(data.examDate)) : undefined}
        title={data?.name ?? "Deneme"}
      />
      {badge && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <StatusBadge tone={badge.tone} label={badge.label} />
          {isAdmin && data?.status === "PROCESSED" && (
            <button
              type="button"
              disabled={publish.isPending || (scanning && !isSuperAdmin)}
              onClick={onPublish}
              className={PRIMARY_BUTTON}
            >
              {publish.isPending ? "Açıklanıyor…" : "Sonuçları açıkla"}
            </button>
          )}
          {isAdmin && data?.status === "PROCESSED" && scanning && (
            <span className="text-[13px] text-dim">
              Son okutma {formatDeadline(scanDeadline!)}
              {isSuperAdmin ? "" : "; bu tarihten sonra açıklanabilir."}
            </span>
          )}
        </div>
      )}
      {exam.isError ? (
        <QueryError error={exam.error} className="py-16" />
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          {isAdmin && data && (
            <>
              <AnswerKeyCard
                mockExamId={mockExamId}
                examTypeId={data.examTypeId}
                status={data.status}
              />
              <ImportCard
                mockExamId={mockExamId}
                status={data.status}
                jobId={jobId}
                onJob={(id) => setParams({ job: id }, { replace: true })}
              />
              {jobId && <UnmatchedRowsCard jobId={jobId} />}
              <NationalStatisticsCard mockExamId={mockExamId} examTypeId={data.examTypeId} />
            </>
          )}
          <ResultsCard mockExamId={mockExamId} locked={data?.status !== "PUBLISHED"} />
          <TopicsCard mockExamId={mockExamId} />
        </div>
      )}
    </>
  );
}
