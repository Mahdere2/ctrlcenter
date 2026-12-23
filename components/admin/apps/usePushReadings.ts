"use client";

import { useCallback, useState } from "react";
import type { PushReading } from "@/lib/push";
import { PUSH_POLL_MS } from "./useAppStatuses";
import { usePolling } from "@/components/usePolling";

// When each push check was last pinged and is next due (#1192), by the app's
// id. Asks only while `enabled`: where a push check is on show.
export function usePushReadings(enabled: boolean): Record<string, PushReading> {
  const [readings, setReadings] = useState<Record<string, PushReading>>({});
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const res = await fetch("/api/apps/pushes", { cache: "no-store", signal });
      if (!res.ok) return;
      const body = await res.json();
      if (!signal.aborted) setReadings(body);
    } catch {
      // The next poll tries again.
    }
  }, []);
  // Read from memory, so asked often: someone who has just run their job is
  // watching for it.
  usePolling(load, PUSH_POLL_MS, { enabled });
  return readings;
}
