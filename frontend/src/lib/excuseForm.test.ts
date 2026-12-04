import { describe, expect, it } from "vitest";
import {
  excuseFormSchema,
  formatExcuseRange,
  toExcuseRequest,
  type ExcuseFormValues,
} from "./excuseForm";

const valid: ExcuseFormValues = {
  fromDate: "2026-12-03",
  toDate: "2026-12-04",
  reason: "Hastalık",
};

const errorsOf = (values: ExcuseFormValues) => {
  const result = excuseFormSchema.safeParse(values);
  return result.success ? {} : result.error.flatten().fieldErrors;
};

describe("excuseFormSchema", () => {
  it("accepts a range and a reason", () => {
    expect(errorsOf(valid)).toEqual({});
    expect(errorsOf({ ...valid, toDate: valid.fromDate })).toEqual({});
  });

  it("rejects an end before the start, as the attendance service does", () => {
    expect(errorsOf({ ...valid, toDate: "2026-12-02" }).toDate).toEqual([
      "Bitiş tarihi başlangıçtan önce olamaz.",
    ]);
  });

  it("requires both dates and a reason of at most 500 characters", () => {
    const errors = errorsOf({ fromDate: "", toDate: "", reason: "   " });
    expect(errors.fromDate).toEqual(["Başlangıç tarihi gerekli."]);
    expect(errors.toDate).toEqual(["Bitiş tarihi gerekli."]);
    expect(errors.reason).toEqual(["Neden gerekli."]);
    expect(errorsOf({ ...valid, reason: "x".repeat(501) }).reason).toEqual([
      "Neden en çok 500 karakter olabilir.",
    ]);
  });
});

describe("toExcuseRequest", () => {
  it("adds the student and trims the reason", () => {
    expect(toExcuseRequest("c-1", { ...valid, reason: "  Hastalık  " })).toEqual({
      studentId: "c-1",
      fromDate: "2026-12-03",
      toDate: "2026-12-04",
      reason: "Hastalık",
    });
  });
});

describe("formatExcuseRange", () => {
  it("writes one day once and a range with both ends", () => {
    expect(formatExcuseRange("2026-12-03", "2026-12-03")).toBe("3 Ara");
    expect(formatExcuseRange("2026-12-03", "2026-12-04")).toBe("3 Ara – 4 Ara");
  });
});
