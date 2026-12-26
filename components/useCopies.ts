"use client";

import { useCallback, useEffect, useRef } from "react";
import type { LayoutWidget } from "@/lib/layout";
import { deleteWidget } from "./admin/settingsApi";

// The copies Duplicate made in the layout editor (#830), for as long as they
// may be taken back. One that Undo or Revert takes off the board is deleted
// there and then, rather than wait in every board's tray, and Redo hasn't got
// it (#1295): kept until the editor was left, another board's was already
// offering a card that was about to go. One that's been hidden is in the tray,
// and stays; one with settings of its own goes there, as an added card does.
export function useCopies({
  layout,
  editing,
  forgetWidget,
  adoptWidget,
}: {
  layout: { sections: LayoutWidget[] };
  editing: boolean;
  forgetWidget: (id: string) => void;
  // Into the tray of this layout, and of every step back and forward.
  adoptWidget: (row: LayoutWidget) => void;
}) {
  const copies = useRef(new Map<string, LayoutWidget>());
  const add = useCallback((row: LayoutWidget) => void copies.current.set(row.id, row), []);
  // It's a card like any other now, in the tray of the steps before it.
  const keep = useCallback(
    (id: string) => {
      const row = copies.current.get(id);
      if (row && copies.current.delete(id)) adoptWidget(row);
    },
    [adoptWidget]
  );
  const keepAll = useCallback(() => [...copies.current.keys()].forEach(keep), [keep]);

  const { sections } = layout;
  useEffect(() => {
    for (const row of [...copies.current.values()]) {
      if (sections.some((w) => w.id === row.id)) continue;
      copies.current.delete(row.id);
      forgetWidget(row.id);
      // One that can't be deleted is in the tray.
      deleteWidget(row.id, { keepalive: true }).catch(() => adoptWidget(row));
    }
  }, [sections, forgetWidget, adoptWidget]);
  // What was made in an editing that's over stays.
  useEffect(() => {
    if (!editing) copies.current.clear();
  }, [editing]);

  return { add, keep, keepAll };
}
