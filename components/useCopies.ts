"use client";

import { useCallback, useEffect, useRef } from "react";
import type { LayoutWidget } from "@/lib/layout";
import { deleteWidget } from "./admin/settingsApi";

// The copies Duplicate made in the layout editor (#830), for as long as they
// may be taken back. One that Undo or Revert takes off the board is in none
// of its rows, so it isn't in the tray, and Redo has it again (#1295). It's
// deleted once nothing here can bring it back, or as the editor's left,
// rather than wait in every board's tray. One with settings of its own by
// then goes to the tray instead, as an added card does.
export function useCopies({
  layout,
  editing,
  canReach,
  forgetWidget,
  adoptWidget,
}: {
  layout: { sections: LayoutWidget[] };
  editing: boolean;
  // Whether a card is on the board, or in a step back or forward.
  canReach: (id: string) => boolean;
  forgetWidget: (id: string) => void;
  // Into the tray of this layout, and of every step back and forward.
  adoptWidget: (row: LayoutWidget) => void;
}) {
  const copies = useRef(new Map<string, LayoutWidget>());
  const onBoard = useRef(layout.sections);
  useEffect(() => {
    onBoard.current = layout.sections;
  }, [layout]);

  const drop = useCallback(
    (row: LayoutWidget, leaving = false) => {
      copies.current.delete(row.id);
      forgetWidget(row.id);
      // One that can't be deleted is in the tray.
      deleteWidget(row.id, { keepalive: leaving }).catch(() => adoptWidget(row));
    },
    [forgetWidget, adoptWidget]
  );
  const keep = useCallback(
    (id: string) => {
      const row = copies.current.get(id);
      if (row && copies.current.delete(id)) adoptWidget(row);
    },
    [adoptWidget]
  );
  // The editor is left: those on the board stay, and the others go.
  const settle = useCallback(
    (leaving = false) => {
      for (const row of [...copies.current.values()]) {
        if (onBoard.current.some((w) => w.id === row.id)) keep(row.id);
        else drop(row, leaving);
      }
    },
    [drop, keep]
  );

  useEffect(() => {
    for (const row of [...copies.current.values()]) if (!canReach(row.id)) drop(row);
  }, [layout, canReach, drop]);
  useEffect(() => {
    if (!editing) return;
    // Another page: before it's taken away.
    const away = () => settle(true);
    window.addEventListener("pagehide", away);
    return () => {
      window.removeEventListener("pagehide", away);
      settle();
    };
  }, [editing, settle]);

  const add = useCallback((row: LayoutWidget) => void copies.current.set(row.id, row), []);
  return { add, keep, settle };
}
