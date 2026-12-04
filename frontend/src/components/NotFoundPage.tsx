import { SearchX } from "lucide-react";
import { Link } from "react-router";
import { Card } from "@/components/ui/Card";
import { PRIMARY_BUTTON } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/PageHeader";

// Unknown address, or a student page the viewer may not open (see studentRouteVerdict). The same text
// for both, so it does not tell whether the student exists. One large card fills the content area.
export function NotFoundPage() {
  return (
    <>
      <PageHeader eyebrow="404" title="Sayfa bulunamadı" />
      <Card className="mt-6 flex min-h-[460px] flex-col items-center justify-center px-6 py-16 text-center">
        <span className="grid size-24 place-items-center rounded-full bg-sub text-dim">
          <SearchX size={44} strokeWidth={1.5} aria-hidden="true" />
        </span>
        <h2 className="mt-6 text-[28px] leading-tight font-normal tracking-[-0.02em]">
          Bu sayfa açılamıyor
        </h2>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-dim">
          Aradığınız sayfa yok ya da görüntüleme izniniz yok. Adresi kontrol edin veya ana sayfaya
          dönün.
        </p>
        <Link to="/" className={`${PRIMARY_BUTTON} mt-8 h-11 px-6`}>
          Ana sayfaya dön
        </Link>
      </Card>
    </>
  );
}
