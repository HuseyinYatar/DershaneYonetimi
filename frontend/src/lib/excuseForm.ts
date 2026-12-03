import { z } from "zod";
import type { components } from "@/api/schema/attendance";
import { formatDayMonth, parseDateOnly } from "./format";

type RequestExcuseRequest = components["schemas"]["RequestExcuseRequest"];

// "3 Ara" for one day, "3 Ara – 4 Ara" for a range.
export function formatExcuseRange(from?: string, to?: string): string {
  const start = formatDayMonth(parseDateOnly(from ?? ""));
  return from === to ? start : `${start} – ${formatDayMonth(parseDateOnly(to ?? ""))}`;
}

// The same rules the attendance service enforces (Excuse.request, RequestExcuseRequest).
export const excuseFormSchema = z
  .object({
    fromDate: z.string().min(1, "Başlangıç tarihi gerekli."),
    toDate: z.string().min(1, "Bitiş tarihi gerekli."),
    reason: z
      .string()
      .trim()
      .min(1, "Neden gerekli.")
      .max(500, "Neden en çok 500 karakter olabilir."),
  })
  .superRefine((v, ctx) => {
    if (v.fromDate && v.toDate && v.toDate < v.fromDate) {
      ctx.addIssue({
        code: "custom",
        path: ["toDate"],
        message: "Bitiş tarihi başlangıçtan önce olamaz.",
      });
    }
  });

export type ExcuseFormValues = z.infer<typeof excuseFormSchema>;

export function toExcuseRequest(studentId: string, v: ExcuseFormValues): RequestExcuseRequest {
  return { studentId, fromDate: v.fromDate, toDate: v.toDate, reason: v.reason.trim() };
}
