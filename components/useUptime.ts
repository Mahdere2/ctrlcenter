"use client";

import { useCallback, useState } from "react";
import type { CardRangeKey, StatusUptime } from "@/lib/status";
import { usePolling } from "./usePolling";
import { POLL_MS, answerWithin } from "./StatusProvider";

// The uptime a status card lists (#1227), asked for as often as the statuses
// beside it. `uptime` is null until there's an answer for this window, and
// `failed` says the last asking got none: what's there stays, as the
// statuses do.
export function useUptime(range: CardRangeKey): { uptime: StatusUptime | null; failed: boolean } {
  const [got, setGot] = useState<StatusUptime | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const { own, done } = answerWithin(signal);
      try {
        const res = await fetch(`/api/status/uptime?range=${range}`, { cache: "no-store", signal: own });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setGot((await res.json()) as StatusUptime);
        setFailed(false);
      } catch {
        // One that doesn't come in time is no answer; one let go by the
        // next asking says nothing.
        if (!signal.aborted) setFailed(true);
      } finally {
        done();
      }
    },
    [range]
  );
  usePolling(load, POLL_MS);
  return { uptime: got?.range === range ? got : null, failed };
}
