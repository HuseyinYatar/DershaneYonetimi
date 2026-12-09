import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat";

const photo = vi.hoisted(() => ({
  state: { data: undefined as Blob | undefined, isError: false },
  enabled: [] as boolean[],
  refetch: vi.fn(),
}));
vi.mock("@/api/queries/messaging", () => ({
  useMessagePhoto: (_conversationId: string, _messageId: string, enabled: boolean) => {
    photo.enabled.push(enabled);
    return { ...photo.state, refetch: photo.refetch };
  },
}));

import { MessageBubble } from "./MessageBubble";

beforeEach(() => {
  photo.state = { data: undefined, isError: false };
  photo.enabled = [];
  photo.refetch.mockClear();
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const message = (extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  conversationId: "c1",
  seq: 1,
  senderId: "me",
  type: "TEXT",
  content: "Merhaba",
  sentAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  deleted: false,
  ...extra,
});

function show(m: ChatMessage, read = false) {
  const handlers = {
    onStartEdit: vi.fn(),
    onSaveEdit: vi.fn(),
    onCancelEdit: vi.fn(),
    onDelete: vi.fn(),
    onReport: vi.fn(),
  };
  render(
    <MessageBubble
      message={m}
      myId="me"
      read={read}
      editing={false}
      saving={false}
      {...handlers}
    />,
  );
  return handlers;
}

describe("MessageBubble", () => {
  it("shows the text, the edited marker and the read state of an own message", () => {
    show(message({ editedAt: new Date().toISOString() }), true);
    expect(screen.getByText("Merhaba")).toBeTruthy();
    expect(screen.getByText(/düzenlendi/)).toBeTruthy();
    expect(screen.getByLabelText("Okundu")).toBeTruthy();
  });

  it("shows a single tick until the other side has read it", () => {
    show(message());
    expect(screen.getByLabelText("Gönderildi")).toBeTruthy();
    expect(screen.queryByLabelText("Okundu")).toBeNull();
  });

  it("offers edit and delete on a fresh own message", () => {
    const handlers = show(message());
    fireEvent.click(screen.getByLabelText("Mesaj işlemleri"));
    expect(screen.getByRole("menuitem", { name: "Düzenle" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Sil" }));
    expect(handlers.onDelete).toHaveBeenCalledOnce();
  });

  it("hides edit once the window is over and offers a report on the other's message", () => {
    show(message({ sentAt: new Date(Date.now() - 20 * 60_000).toISOString() }));
    fireEvent.click(screen.getByLabelText("Mesaj işlemleri"));
    expect(screen.queryByRole("menuitem", { name: "Düzenle" })).toBeNull();
    cleanup();

    const handlers = show(message({ senderId: "peer" }));
    fireEvent.click(screen.getByLabelText("Mesaj işlemleri"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Şikayet et" }));
    expect(handlers.onReport).toHaveBeenCalledOnce();
  });

  it("renders a deleted message without content or menu", () => {
    show(message({ deleted: true, content: undefined }));
    expect(screen.getByText("Bu mesaj silindi")).toBeTruthy();
    expect(screen.queryByLabelText("Mesaj işlemleri")).toBeNull();
  });
});

describe("MessageBubble photo", () => {
  const photoMessage = (extra: Partial<ChatMessage> = {}) =>
    message({ type: "PHOTO", content: "7. soru", fileId: "f1", ...extra });

  it("shows a placeholder of fixed size while the photo loads, with the caption", () => {
    show(photoMessage());
    expect(screen.getByLabelText("Fotoğraf yükleniyor")).toBeTruthy();
    expect(screen.getByText("7. soru")).toBeTruthy();
  });

  it("shows the loaded photo and opens it large", async () => {
    photo.state = { data: new Blob(["x"], { type: "image/png" }), isError: false };
    show(photoMessage());
    expect((await screen.findByAltText("Fotoğraf")).getAttribute("src")).toBe("blob:photo");
    fireEvent.click(screen.getByLabelText("Fotoğrafı büyüt"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getAllByAltText("Fotoğraf")).toHaveLength(2);
  });

  it("revokes the object URL when the bubble goes away", async () => {
    photo.state = { data: new Blob(["x"], { type: "image/png" }), isError: false };
    show(photoMessage());
    await screen.findByAltText("Fotoğraf");
    cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
  });

  it("says so when the photo cannot be fetched and offers another try", () => {
    photo.state = { data: undefined, isError: true };
    show(photoMessage());
    expect(screen.getByText("Fotoğraf alınamadı.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(photo.refetch).toHaveBeenCalledOnce();
  });

  it("shows a photo without a caption as the photo alone", async () => {
    photo.state = { data: new Blob(["x"], { type: "image/png" }), isError: false };
    show(photoMessage({ content: undefined }));
    expect(await screen.findByAltText("Fotoğraf")).toBeTruthy();
    expect(screen.queryByText("7. soru")).toBeNull();
  });

  it("requests nothing for a deleted photo", () => {
    show(photoMessage({ deleted: true, content: undefined }));
    expect(screen.getByText("Bu mesaj silindi")).toBeTruthy();
    expect(photo.enabled).toEqual([]);
  });

  it("waits until the photo is near the viewport before requesting it", () => {
    let report: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof report) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    show(photoMessage());
    expect(photo.enabled.every((enabled) => !enabled)).toBe(true);
    act(() => report([{ isIntersecting: true }]));
    expect(photo.enabled.at(-1)).toBe(true);
  });
});
