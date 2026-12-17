"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { CALENDAR_MEMORY_KEY, readCalendarMemory, type CalendarMemory } from "@/lib/calendar-page";

// What the calendar page remembers on this device (#839): the view last
// picked and the sources hidden, in localStorage, so the page opens as it
// was left here. Read after the page is up (the server can't know it), and
// kept in step across the page's parts and the browser's other tabs.

const listeners = new Set<() => void>();

function read(): string {
  try {
    return window.localStorage.getItem(CALENDAR_MEMORY_KEY) ?? "";
  } catch {
    // Storage that's off (a private window) remembers nothing.
    return "";
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// What's kept only while the page is open, where storage is off.
let unsaved: string | null = null;
const current = () => unsaved ?? read();

export function useCalendarMemory(): [CalendarMemory, (next: CalendarMemory) => void] {
  const raw = useSyncExternalStore(subscribe, current, () => "");
  const memory = useMemo(() => readCalendarMemory(raw), [raw]);
  const save = useCallback((next: CalendarMemory) => {
    const text = JSON.stringify(next);
    try {
      window.localStorage.setItem(CALENDAR_MEMORY_KEY, text);
      unsaved = null;
    } catch {
      unsaved = text;
    }
    for (const listener of listeners) listener();
  }, []);
  return [memory, save];
}

// Whether the screen is a phone's width, once the page is up; null before
// (on the server, and as the page first draws), when the page lays both of
// its opening views out and lets the stylesheet show one.
const PHONE = "(width < 40rem)";
function subscribePhone(listener: () => void): () => void {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
export function usePhone(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => null
  );
}
