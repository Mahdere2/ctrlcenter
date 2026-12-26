"use client";

import { useCallback, useState } from "react";
import type { AppStatus, StatusResponse } from "@/lib/status";
import { answerWithin } from "@/components/StatusProvider";
import { usePolling } from "@/components/usePolling";
import type { Loaded } from "./appDraft";

// As often as the status checks themselves can run.
const STATUS_POLL_MS = 60_000;
export const PUSH_POLL_MS = 15_000;

export type AppStatuses = {
  statuses: Map<string, AppStatus>;
  // Whether /api/status has answered yet: until it has, an app without a
  // state is being checked, not waiting for its first check (#1074), which
  // claimed a months-old check had never run while the page loaded. "failing"
  // once it's been asked and nothing has ever come.
  loaded: Loaded;
};

// Each app's live state, by id: for the Apps list and an app's editor (#585),
// and the Checks table (#589). Polls only while the status checks are on.
export function useAppStatuses(enabled: boolean, pushes = false): AppStatuses {
  const { statuses, loaded } = useLiveAppStatuses(enabled, pushes);
  return { statuses, loaded };
}

// The same, with `recheck`, for an editor that has just saved a change to
// how an app is checked (#895): the result it holds was the old check's, so
// it's dropped (the app reads as waiting for its first check) and asked for
// again at once, which /api/status answers with a check of the app as saved.
// `pushes`: a push check is among them, whose state changes with a ping, not
// a round of checks: asked as often as its times are (usePushReadings), so
// the two agree (#1192).
export function useLiveAppStatuses(enabled: boolean, pushes = false): AppStatuses & { recheck: (id: string) => void } {
  const [statuses, setStatuses] = useState<Map<string, AppStatus>>(new Map());
  // Set by the first answer, and left so: a recheck forgets one app's state,
  // not that the rest have been checked.
  const [loaded, setLoaded] = useState<Loaded>(false);
  const every = pushes ? PUSH_POLL_MS : STATUS_POLL_MS;
  const load = useCallback(async (signal: AbortSignal) => {
    const { own, done } = answerWithin(signal, every);
    const failed = () => {
      if (!signal.aborted) setLoaded((was) => was === true || "failing");
    };
    try {
      const res = await fetch("/api/status", { cache: "no-store", signal: own });
      if (!res.ok) return failed();
      const data = (await res.json()) as StatusResponse;
      if (!own.aborted && Array.isArray(data?.results)) {
        setStatuses(new Map(data.results.map((r) => [r.id, r])));
        setLoaded(true);
      }
    } catch {
      // The next poll tries again.
      failed();
    } finally {
      done();
    }
  }, [every]);
  const refresh = usePolling(load, every, { enabled });
  const recheck = useCallback(
    (id: string) => {
      setStatuses((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
      // Starting over aborts a poll already on its way, whose answer may
      // be the old check's.
      if (enabled) void refresh();
    },
    [enabled, refresh]
  );
  return { statuses, loaded, recheck };
}
