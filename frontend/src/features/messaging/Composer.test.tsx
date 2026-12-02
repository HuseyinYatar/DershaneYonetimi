import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendText = vi.fn();
const sendPhoto = vi.fn();
const toastError = vi.fn();
vi.mock("@/api/queries/messaging", () => ({
  useSendMessage: () => ({ mutate: sendText, isPending: false }),
  useSendPhoto: () => ({ mutate: sendPhoto, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { error: (message: string) => toastError(message) } }));

import { Composer } from "./Composer";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type });

function choose(f: File) {
  fireEvent.change(screen.getByTestId("photo-input"), { target: { files: [f] } });
}

describe("Composer", () => {
  it("sends plain text without a photo", () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Mesaj yaz"), { target: { value: " merhaba " } });
    fireEvent.click(screen.getByLabelText("Gönder"));
    expect(sendText).toHaveBeenCalledWith(
      { content: "merhaba", idempotencyKey: expect.any(String) },
      expect.anything(),
    );
    expect(sendPhoto).not.toHaveBeenCalled();
  });

  it("cannot send nothing", () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    expect((screen.getByLabelText("Gönder") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the chosen photo and sends it without text", async () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    const photo = file("soru.png", "image/png");
    choose(photo);
    expect(await screen.findByAltText("Seçilen fotoğraf")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Gönder"));
    expect(sendPhoto).toHaveBeenCalledWith(
      { file: photo, caption: undefined, idempotencyKey: expect.any(String) },
      expect.anything(),
    );
    expect(sendText).not.toHaveBeenCalled();
  });

  it("sends the text as the caption of the photo", () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    const photo = file("soru.jpg", "image/jpeg");
    choose(photo);
    fireEvent.change(screen.getByLabelText("Fotoğraf açıklaması"), {
      target: { value: "7. soru" },
    });
    fireEvent.click(screen.getByLabelText("Gönder"));
    expect(sendPhoto.mock.calls[0][0]).toMatchObject({ file: photo, caption: "7. soru" });
  });

  it("removes the photo again", async () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    choose(file("soru.webp", "image/webp"));
    await screen.findByAltText("Seçilen fotoğraf");
    fireEvent.click(screen.getByLabelText("Fotoğrafı kaldır"));
    expect(screen.queryByAltText("Seçilen fotoğraf")).toBeNull();
    expect((screen.getByLabelText("Gönder") as HTMLButtonElement).disabled).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("refuses a wrong type and a file over 10 MB with a message", () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    choose(file("belge.pdf", "application/pdf"));
    expect(toastError).toHaveBeenLastCalledWith(
      "Yalnızca JPEG, PNG veya WebP fotoğraf gönderilebilir.",
    );
    choose(file("buyuk.png", "image/png", 10 * 1024 * 1024 + 1));
    expect(toastError).toHaveBeenLastCalledWith("Fotoğraf en çok 10 MB olabilir.");
    expect(screen.queryByAltText("Seçilen fotoğraf")).toBeNull();
  });

  it("keeps the same key for a retry of the same photo and renews it when the text changes", async () => {
    render(<Composer conversationId="c1" onSent={vi.fn()} />);
    choose(file("soru.png", "image/png"));
    fireEvent.click(screen.getByLabelText("Gönder"));
    fireEvent.click(screen.getByLabelText("Gönder"));
    const [first, second] = sendPhoto.mock.calls.map((call) => call[0].idempotencyKey);
    expect(second).toBe(first);

    fireEvent.change(screen.getByLabelText("Fotoğraf açıklaması"), { target: { value: "x" } });
    fireEvent.click(screen.getByLabelText("Gönder"));
    await waitFor(() => expect(sendPhoto).toHaveBeenCalledTimes(3));
    expect(sendPhoto.mock.calls[2][0].idempotencyKey).not.toBe(first);
  });
});
