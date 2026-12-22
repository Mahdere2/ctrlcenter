"use client";

import { useEffect, useState } from "react";

// The clock's minute: the server's at first, so the first render matches
// it; then this device's own, on the minute.
export function useMinute(initial: number): number {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return now;
}
