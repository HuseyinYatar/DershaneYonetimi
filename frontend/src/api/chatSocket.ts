import { useSyncExternalStore } from "react";
import { parseFrame, type Frame } from "@/lib/chat";

// open: frames arrive live. Anything else: callers fall back to polling, REST keeps working.
export type ChatStatus = "connecting" | "open" | "down";

let status: ChatStatus = "connecting";
const listeners = new Set<() => void>();

function setStatus(next: ChatStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export function useChatStatus(): ChatStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

// http(s) gateway origin -> ws(s) endpoint. The ticket is the only credential (single use, 30 s).
export function chatSocketUrl(apiBaseUrl: string, ticket: string): string {
  const url = new URL("/api/v1/chat/ws", apiBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("ticket", ticket);
  return url.toString();
}

const PING_MS = 30_000;
const REAUTHENTICATE = 4401;
const TOO_MANY_SOCKETS = 4429;
const MAX_BACKOFF_MS = 30_000;
// 4429 means this user already has 5 sockets; hammering would only close another tab's.
const TOO_MANY_RETRY_MS = 5 * 60_000;

export interface ChatSocketOptions {
  getTicket: () => Promise<string>;
  url: (ticket: string) => string;
  onFrame: (frame: Frame) => void;
  /** After every (re)connect: the caller refetches what it may have missed. */
  onOpen: () => void;
  createSocket?: (url: string) => WebSocket;
}

// Plain WebSocket with ping, backoff and a fresh ticket per attempt. Returns the stop function.
export function startChatSocket(options: ChatSocketOptions): () => void {
  const { getTicket, url, onFrame, onOpen, createSocket = (u) => new WebSocket(u) } = options;
  let stopped = false;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;
  let attempt = 0;
  let waitingForCap = false;

  const scheduleRetry = (delay: number) => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, delay);
  };

  const backoff = () => {
    const base = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
    attempt += 1;
    return base / 2 + Math.random() * (base / 2);
  };

  async function connect() {
    if (stopped) return;
    waitingForCap = false;
    setStatus("connecting");
    let ticket: string;
    try {
      ticket = await getTicket();
    } catch {
      // 503 REALTIME_UNAVAILABLE (Redis down) and network errors alike: poll meanwhile, retry later.
      if (stopped) return;
      setStatus("down");
      scheduleRetry(backoff());
      return;
    }
    if (stopped) return;
    const ws = createSocket(url(ticket));
    socket = ws;
    ws.onopen = () => {
      attempt = 0;
      setStatus("open");
      pingTimer = setInterval(() => ws.send('{"type":"PING"}'), PING_MS);
      onOpen();
    };
    ws.onmessage = (event) => {
      const frame = parseFrame(event.data);
      if (frame) onFrame(frame);
    };
    ws.onclose = (event) => {
      clearInterval(pingTimer);
      if (socket !== ws || stopped) return;
      socket = null;
      setStatus("down");
      if (event.code === TOO_MANY_SOCKETS) {
        waitingForCap = true;
        scheduleRetry(TOO_MANY_RETRY_MS);
      } else {
        scheduleRetry(event.code === REAUTHENTICATE ? 0 : backoff());
      }
    };
  }

  // Back online or tab visible again: do not wait for the backoff timer (but never against a 4429).
  const wake = () => {
    if (!stopped && status === "down" && !waitingForCap) {
      attempt = 0;
      scheduleRetry(0);
    }
  };
  const onVisible = () => document.visibilityState === "visible" && wake();
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", onVisible);

  void connect();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    clearInterval(pingTimer);
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", onVisible);
    const ws = socket;
    socket = null;
    ws?.close();
    setStatus("connecting");
  };
}
