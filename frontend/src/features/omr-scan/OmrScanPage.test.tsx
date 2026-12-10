import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OmrScanPage } from "./OmrScanPage";

const exam = vi.hoisted(() => ({ useScannableExams: vi.fn() }));
const omr = vi.hoisted(() => ({ useUploadScan: vi.fn() }));
vi.mock("@/api/queries/exam", () => exam);
vi.mock("@/api/queries/omr", () => omr);
// The header's bell and avatar load their own data; they are not under test here.
vi.mock("@/components/layout/HeaderActions", () => ({ HeaderActions: () => null }));

const tyt = { id: "e-1", name: "TYT Deneme 3", scanDeadline: "2026-12-12T15:00:00Z" };
const mutate = vi.fn();
const idle = { data: undefined, isPending: false, mutate, reset: vi.fn() };

describe("OmrScanPage", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:photo");
    URL.revokeObjectURL = vi.fn();
    omr.useUploadScan.mockReturnValue(idle);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sends the chosen exam and photo", () => {
    exam.useScannableExams.mockReturnValue({ data: [tyt], isError: false });
    render(<OmrScanPage />);
    const send = screen.getByRole("button", { name: "Gönder" });
    expect(send.hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("combobox", { name: "Deneme" }));
    fireEvent.click(screen.getByRole("option", { name: /TYT Deneme 3/ }));
    const photo = new File(["x"], "optik.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText(/Fotoğraf çek veya seç/), {
      target: { files: [photo] },
    });
    expect(screen.getByAltText("Seçilen optik fotoğrafı")).toBeTruthy();
    fireEvent.click(send);

    expect(mutate).toHaveBeenCalledWith({ image: photo, mockExamId: "e-1" });
  });

  it("says so when no exam can be scanned", () => {
    exam.useScannableExams.mockReturnValue({ data: [], isError: false });
    render(<OmrScanPage />);
    expect(screen.getByText("Okutulabilecek deneme yok")).toBeTruthy();
  });

  it("shows what was read", () => {
    exam.useScannableExams.mockReturnValue({ data: [tyt], isError: false });
    omr.useUploadScan.mockReturnValue({
      ...idle,
      data: {
        studentNo: "1234567",
        booklet: "A",
        session: "1",
        examType: "TYT",
        classSection: "12A",
        markedCount: 118,
        questionCount: 120,
        multipleCount: 2,
      },
    });
    render(<OmrScanPage />);
    expect(screen.getByText("Okundu")).toBeTruthy();
    expect(screen.getByText("1 (TYT)")).toBeTruthy();
    expect(screen.getByText("118 / 120")).toBeTruthy();
    expect(screen.getByText("2 soruda birden çok işaret var, yanlış sayılır.")).toBeTruthy();
  });
});
