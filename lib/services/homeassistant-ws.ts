// A session on Home Assistant's WebSocket API (#651), for what its REST API
// doesn't have: the Repairs page's issues, the notifications it shows, and
// its integrations' setup state. Home Assistant's own protocol, not
// JSON-RPC: it asks for the token, says whether it took it, then answers
// each command by its id with a `result` that succeeded or names its error.
//
// Bounded as lib/services/jsonrpc-ws.ts's session is: one deadline from the
// handshake to the last answer, and a cap on any one message, enforced as it
// arrives. A WebSocket handshake follows no redirect, so the token goes
// nowhere but the address given. Server-side only.

import { SERVICE_MAX_BYTES, SERVICE_TIMEOUT_MS, ServiceError } from "./http";
import { payloadLimit } from "./jsonrpc-ws";
import { CONNECTION_CLOSED, CONNECTION_LOST, SESSION_CLOSED, TIMED_OUT } from "../service-errors";

// A command Home Assistant answered with an error: its code
// ("unauthorized", "unknown_command") and its message.
export class HaCommandError extends ServiceError {
  constructor(
    message: string,
    readonly code: string,
    readonly command: string
  ) {
    super(message);
  }
}

// The socket never got as far as asking for the token: nothing answered as
// a WebSocket at the address (a proxy that doesn't pass the upgrade on).
// `reason` is the client's own account, for the log only.
export class HaSocketUnavailable extends ServiceError {
  constructor(
    message: string,
    readonly reason = ""
  ) {
    super(message);
  }
}

// Home Assistant turned the token down.
export class HaTokenRefused extends ServiceError {}

export type HaSession = {
  // The version Home Assistant said it is as the session opened.
  version: string;
  call<T>(type: string, fields?: Record<string, unknown>): Promise<T>;
  close(): void;
};

type Message = {
  type?: unknown;
  id?: unknown;
  success?: unknown;
  result?: unknown;
  ha_version?: unknown;
  error?: { code?: unknown; message?: unknown } | null;
};

function failure(ev: Event): string {
  const e = (ev as ErrorEvent).error as { message?: unknown; cause?: { message?: unknown } } | undefined;
  const cause = typeof e?.cause?.message === "string" ? e.cause.message : "";
  const own = typeof e?.message === "string" ? e.message : "";
  return (cause || own || "no reason given").slice(0, 200);
}

// Open a session at `url` (ws: or wss:, ending /api/websocket) and sign it
// in with `token`. Resolves once Home Assistant took the token.
export function openHaSession(url: string, token: string, o: { timeoutMs?: number; maxBytes?: number } = {}): Promise<HaSession> {
  const timeoutMs = o.timeoutMs ?? SERVICE_TIMEOUT_MS;
  const maxBytes = o.maxBytes ?? SERVICE_MAX_BYTES;
  return new Promise((resolveOpen, rejectOpen) => {
    let ws: WebSocket;
    let capped = false;
    try {
      const dispatcher = payloadLimit(maxBytes);
      capped = dispatcher !== null;
      ws = dispatcher ? new WebSocket(url, { dispatcher } as unknown as string[]) : new WebSocket(url);
    } catch {
      rejectOpen(new HaSocketUnavailable("Set a valid http(s) URL"));
      return;
    }
    const pending = new Map<number, { type: string; resolve: (v: unknown) => void; reject: (e: Error) => void }>();
    let nextId = 1;
    // Whether the socket opened, and whether Home Assistant took the token.
    let opened = false;
    let signedIn = false;
    let ended: Error | null = null;

    const end = (e: Error) => {
      if (ended) return;
      ended = e;
      clearTimeout(deadline);
      for (const p of pending.values()) p.reject(e);
      pending.clear();
      if (!signedIn) rejectOpen(e);
      try {
        ws.close();
      } catch {
        // Already closing.
      }
    };
    const deadline = setTimeout(() => end(new ServiceError(TIMED_OUT)), timeoutMs);
    deadline.unref?.();

    const session = (version: string): HaSession => ({
      version,
      call<T>(type: string, fields: Record<string, unknown> = {}): Promise<T> {
        if (ended) return Promise.reject(ended);
        const id = nextId++;
        return new Promise<T>((resolve, reject) => {
          pending.set(id, { type, resolve: resolve as (v: unknown) => void, reject });
          ws.send(JSON.stringify({ ...fields, id, type }));
        });
      },
      close: () => end(new ServiceError(SESSION_CLOSED)),
    });

    ws.addEventListener("open", () => {
      opened = true;
    });
    ws.addEventListener("message", (ev: MessageEvent) => {
      const data = typeof ev.data === "string" ? ev.data : "";
      if (Buffer.byteLength(data) > maxBytes) return end(new ServiceError("Response too large"));
      let m: Message;
      try {
        m = JSON.parse(data) as Message;
      } catch {
        return end(new ServiceError("Not a JSON response"));
      }
      if (!m || typeof m !== "object") return;
      if (m.type === "auth_required") {
        ws.send(JSON.stringify({ type: "auth", access_token: token }));
        return;
      }
      if (m.type === "auth_ok") {
        signedIn = true;
        resolveOpen(session(typeof m.ha_version === "string" ? m.ha_version.slice(0, 40) : ""));
        return;
      }
      if (m.type === "auth_invalid") return end(new HaTokenRefused("Home Assistant refused the access token"));
      if (m.type !== "result" || typeof m.id !== "number") return;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.success === true) p.resolve(m.result);
      else {
        const code = typeof m.error?.code === "string" ? m.error.code : "";
        const message = typeof m.error?.message === "string" ? m.error.message : "";
        p.reject(new HaCommandError((message || code || "Home Assistant refused the command").split("\n")[0].slice(0, 200), code, p.type));
      }
    });
    ws.addEventListener("error", (ev: Event) => {
      const lost = capped ? `${CONNECTION_LOST}, or the response was too large` : CONNECTION_LOST;
      end(opened ? new ServiceError(lost) : new HaSocketUnavailable("No WebSocket API at this address", failure(ev)));
    });
    ws.addEventListener("close", () => {
      end(opened ? new ServiceError(CONNECTION_CLOSED) : new HaSocketUnavailable("No WebSocket API at this address"));
    });
  });
}
