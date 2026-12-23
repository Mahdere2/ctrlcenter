"use client";

import { useSyncExternalStore } from "react";
import type { Area } from "@/lib/areas";

// Which sections of the boards (#829) are open on this device: `<board>/<id>`
// to true or false, once someone has folded or opened one there. Until then a
// section is as the board starts it. In localStorage, and none of it reaches
// the server; a browser that keeps no site data remembers for as long as the
// page is open.
export const FOLDS_KEY = "ctrlcenter:sections";
// As many as every board could have, and no more: the oldest go.
const MOST = 500;

type Folds = Record<string, boolean>;

function parse(raw: string | null): Folds {
  try {
    const kept: unknown = JSON.parse(raw ?? "{}");
    if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return {};
    return Object.fromEntries(Object.entries(kept).filter(([, open]) => typeof open === "boolean"));
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
let unsaved: string | null = null;

function read(): string | null {
  if (unsaved !== null) return unsaved;
  try {
    return window.localStorage.getItem(FOLDS_KEY);
  } catch {
    return null;
  }
}

// `null` forgets it: the section is as the board starts it again.
export function setFold(key: string, open: boolean | null): void {
  // Last of them, as the newest.
  const { [key]: _was, ...rest } = parse(read());
  void _was;
  const raw = JSON.stringify(Object.fromEntries([...Object.entries(rest), ...(open === null ? [] : [[key, open] as const])].slice(-MOST)));
  try {
    window.localStorage.setItem(FOLDS_KEY, raw);
    unsaved = null;
  } catch {
    unsaved = raw;
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === FOLDS_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const NONE: Folds = {};
let cached: { raw: string | null; folds: Folds } = { raw: null, folds: NONE };
function current(): Folds {
  const raw = read();
  if (raw !== cached.raw) cached = { raw, folds: parse(raw) };
  return cached.folds;
}

export const foldKey = (boardId: string, areaId: string): string => `${boardId}/${areaId}`;

// Whether each of a board's sections is open here: what this device last did
// with it, else how it starts. The server's page has the latter, put right
// before it's painted.
export function useFolds(boardId: string): (area: Area) => boolean {
  const folds = useSyncExternalStore(subscribe, current, () => NONE);
  return (area) => folds[foldKey(boardId, area.id)] ?? !area.collapsed;
}

// The same, done to the server's page before React has it: the first-paint
// script's (packGrid.ts), which runs it as text, so nothing here is from
// outside it. A section's `data-fold` is its key.
export function applyFolds(grid: Element, raw: string | null): void {
  const kept = JSON.parse(raw || "{}") as Record<string, unknown> | null;
  if (!kept) return;
  Array.from(grid.querySelectorAll("[data-fold]")).forEach((el) => {
    const open = kept[el.getAttribute("data-fold") || ""];
    if (typeof open !== "boolean") return;
    el.setAttribute("data-open", String(open));
    const button = el.querySelector("[aria-expanded]");
    if (button) button.setAttribute("aria-expanded", String(open));
  });
}
