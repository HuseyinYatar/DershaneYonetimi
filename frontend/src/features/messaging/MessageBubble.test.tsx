import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat";
import { MessageBubble } from "./MessageBubble";

afterEach(cleanup);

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

  it("renders deleted and photo messages without content or file", () => {
    show(message({ deleted: true, content: undefined }));
    expect(screen.getByText("Bu mesaj silindi")).toBeTruthy();
    expect(screen.queryByLabelText("Mesaj işlemleri")).toBeNull();
    cleanup();
    show(message({ type: "PHOTO", content: undefined, fileId: "f1" }));
    expect(screen.getByText("Fotoğraf")).toBeTruthy();
  });
});
