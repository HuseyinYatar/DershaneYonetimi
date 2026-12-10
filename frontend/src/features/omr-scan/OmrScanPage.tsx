import { ImagePlus, ScanLine } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useScannableExams } from "@/api/queries/exam";
import { useUploadScan } from "@/api/queries/omr";
import type { components } from "@/api/schema/omr";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState, QueryError } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { PRIMARY_BUTTON } from "@/components/ui/form";
import { formatDeadline, formatInt } from "@/lib/format";

type ScanView = components["schemas"]["ScanView"];

function ScanFormSkeleton() {
  return (
    <Card className="p-5">
      <CardTitle>Deneme</CardTitle>
      <Skeleton className="mt-4 h-10" />
      <div className="mt-6 border-t border-line pt-5">
        <CardTitle>Optik fotoğrafı</CardTitle>
        <Skeleton className="mt-4 h-40" />
      </div>
    </Card>
  );
}

// The chosen photo and its object URL; the URL is revoked when the photo changes or the page closes.
function usePhoto() {
  const [photo, setPhoto] = useState<{ file: File; url: string }>();
  const current = useRef(photo);
  useEffect(() => () => current.current && URL.revokeObjectURL(current.current.url), []);
  const choose = (file: File | undefined) => {
    if (current.current) URL.revokeObjectURL(current.current.url);
    const next = file && { file, url: URL.createObjectURL(file) };
    current.current = next;
    setPhoto(next);
  };
  return [photo, choose] as const;
}

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[13px] text-dim">{label}</dt>
      <dd className="mt-0.5 text-base">{value}</dd>
    </div>
  );
}

function ScanResult({
  scan,
  examName,
  onNext,
}: {
  scan: ScanView;
  examName: string;
  onNext: () => void;
}) {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge tone="success" label="Okundu" />
        <span className="text-base font-medium">{examName}</span>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        <Reading label="Numara" value={scan.studentNo} />
        <Reading label="Kitapçık" value={scan.booklet} />
        <Reading label="Oturum" value={`${scan.session} (${scan.examType})`} />
        <Reading label="Sınıf-şube" value={scan.classSection} />
        <Reading
          label="Dolu cevap"
          value={`${formatInt(scan.markedCount)} / ${formatInt(scan.questionCount)}`}
        />
      </dl>
      {scan.multipleCount > 0 && (
        <p className="mt-4 text-[13px] text-(--status-warning-fg)">
          {formatInt(scan.multipleCount)} soruda birden çok işaret var, yanlış sayılır.
        </p>
      )}
      <p className="mt-4 text-[13px] text-dim">
        Sonucunuz deneme açıklanınca Denemeler sayfasında görünür.
      </p>
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onNext} className={PRIMARY_BUTTON}>
          Başka optik yükle
        </button>
      </div>
    </Card>
  );
}

export function OmrScanPage() {
  const exams = useScannableExams();
  const upload = useUploadScan();
  const [examId, setExamId] = useState("");
  const [photo, setPhoto] = usePhoto();
  const file = photo?.file;

  const header = <PageHeader eyebrow="Deneme optiğinizin fotoğrafı" title="Optik yükle" />;
  if (exams.isError) {
    return (
      <>
        {header}
        <QueryError error={exams.error} className="py-16" />
      </>
    );
  }
  if (!exams.data) {
    return (
      <>
        {header}
        <div role="status" aria-label="Yükleniyor" className="mt-5 max-w-2xl">
          <ScanFormSkeleton />
        </div>
      </>
    );
  }

  const options = exams.data.map((exam) => ({
    value: exam.id,
    label: `${exam.name} · son okutma ${formatDeadline(new Date(exam.scanDeadline))}`,
  }));
  const examName = exams.data.find((exam) => exam.id === examId)?.name ?? "";

  if (upload.data) {
    const next = () => {
      upload.reset();
      setPhoto(undefined);
    };
    return (
      <>
        {header}
        <div className="mt-5 max-w-2xl">
          <ScanResult scan={upload.data} examName={examName} onNext={next} />
        </div>
      </>
    );
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // A rejected sheet is toasted globally; the exam and photo stay so the student can retake it.
    if (file && examId) upload.mutate({ image: file, mockExamId: examId });
  };

  return (
    <>
      {header}
      <div className="mt-5 max-w-2xl">
        {options.length === 0 ? (
          <Card>
            <EmptyState
              icon={ScanLine}
              title="Okutulabilecek deneme yok"
              text="Cevap anahtarı yüklenmiş ve son okutma tarihi geçmemiş denemeler burada görünür."
            />
          </Card>
        ) : (
          <Card as="div" className="p-5">
            <form onSubmit={onSubmit}>
              <CardTitle>Deneme</CardTitle>
              <Select
                aria-label="Deneme"
                placeholder="Deneme seçin"
                value={examId}
                onChange={setExamId}
                options={options}
                disabled={upload.isPending}
                className="mt-4 w-full"
              />
              <div className="mt-6 border-t border-line pt-5">
                <CardTitle>Optik fotoğrafı</CardTitle>
                <label
                  className={
                    photo
                      ? "mt-4 flex items-center gap-4 rounded-2xl border border-line p-3"
                      : "mt-4 flex cursor-pointer flex-col items-center rounded-2xl border border-dashed border-line px-5 py-10 text-center hover:border-[#cfd2d9]"
                  }
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    className="sr-only"
                    disabled={upload.isPending}
                    onChange={(e) => setPhoto(e.target.files?.[0])}
                  />
                  {photo ? (
                    <>
                      <img
                        src={photo.url}
                        alt="Seçilen optik fotoğrafı"
                        className="h-24 w-[68px] rounded-lg object-cover"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm">{photo.file.name}</span>
                      <span className="cursor-pointer text-[13px] font-medium text-dim hover:text-ink">
                        Değiştir
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="grid size-12 place-items-center rounded-full bg-sub text-dim">
                        <ImagePlus size={22} strokeWidth={1.5} aria-hidden="true" />
                      </span>
                      <span className="mt-3 text-sm font-medium">Fotoğraf çek veya seç</span>
                      <span className="mt-1 text-[13px] text-dim">JPEG, PNG · en çok 15 MB</span>
                    </>
                  )}
                </label>
                <p className="mt-3 text-[13px] text-dim">
                  Kâğıdın tamamı ve dört köşesi görünsün; düz bir yüzeyde, gölgesiz çekin.
                </p>
              </div>
              <div className="mt-5 flex justify-end">
                <button
                  type="submit"
                  disabled={!examId || !file || upload.isPending}
                  className={PRIMARY_BUTTON}
                >
                  {upload.isPending ? "Okunuyor…" : "Gönder"}
                </button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
