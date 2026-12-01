import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatSocketUrl, startChatSocket } from "./chatSocket";

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function start(overrides: Partial<Parameters<typeof startChatSocket>[0]> = {}) {
  const onFrame = vi.fn();
  const onOpen = vi.fn();
  const getTicket = vi.fn(async () => "t-1");
  const stop = startChatSocket({
    getTicket,
    url: (ticket) => `ws://x/ws?ticket=${ticket}`,
    onFrame,
    onOpen,
    createSocket: (url) => new FakeSocket(url) as unknown as WebSocket,
    ...overrides,
  });
  return { stop, onFrame, onOpen, getTicket };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
});
afterEach(() => vi.useRealTimers());

describe("chatSocketUrl", () => {
  it("maps http(s) to ws(s) and carries the ticket", () => {
    expect(chatSocketUrl("http://localhost:8000", "abc")).toBe(
      "ws://localhost:8000/api/v1/chat/ws?ticket=abc",
    );
    expect(chatSocketUrl("https://api.example.org", "a b")).toBe(
      "wss://api.example.org/api/v1/chat/ws?ticket=a+b",
    );
  });
});

describe("startChatSocket", () => {
  it("connects with a ticket, reports open, pings and forwards valid frames only", async () => {
    const { stop, onFrame, onOpen } = start();
    await flush();
    const socket = FakeSocket.all[0];
    expect(socket.url).toBe("ws://x/ws?ticket=t-1");
    socket.onopen?.();
    expect(onOpen).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(socket.sent).toEqual(['{"type":"PING"}']);
    socket.onmessage?.({ data: '{"type":"PONG"}' });
    socket.onmessage?.({ data: "garbage" });
    expect(onFrame).toHaveBeenCalledTimes(1);
    stop();
    expect(socket.closed).toBe(true);
  });

  it("reconnects at once with a fresh ticket after 4401", async () => {
    const { stop, getTicket } = start();
    await flush();
    FakeSocket.all[0].onopen?.();
    FakeSocket.all[0].onclose?.({ code: 4401 });
    await flush();
    expect(getTicket).toHaveBeenCalledTimes(2);
    expect(FakeSocket.all).toHaveLength(2);
    stop();
  });

  it("backs off after an abnormal close and does not hammer after 4429", async () => {
    const { stop, getTicket } = start();
    await flush();
    FakeSocket.all[0].onclose?.({ code: 1006 });
    await flush();
    expect(getTicket).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(getTicket).toHaveBeenCalledTimes(2);

    FakeSocket.all[1].onclose?.({ code: 4429 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getTicket).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(getTicket).toHaveBeenCalledTimes(3);
    stop();
  });

  it("keeps retrying quietly when the ticket call fails (Redis down)", async () => {
    const getTicket = vi.fn().mockRejectedValue(new Error("503"));
    const { stop } = start({ getTicket });
    await flush();
    expect(getTicket).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(getTicket).toHaveBeenCalledTimes(2);
    expect(FakeSocket.all).toHaveLength(0);
    stop();
  });
});
