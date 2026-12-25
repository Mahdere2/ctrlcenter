"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

// What answers Escape itself: a field, a menu, a list to pick from, a dialog.
const OWN_ESCAPE = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"]';

// Escape for an editor open in the page, with the keyboard outside it: on the
// button that opened it (#1159), or nowhere, after a press on plain text
// (#1353). Not from what answers Escape itself, nor over a question that's
// open, nor one something has already answered; and from the page's content
// alone, as the site's menus and header answer Escape their own way. What's
// pressed inside the editor is the editor's own to hear. One in a section
// that's out of sight, as My account's are but for the one open, isn't
// closed from there.
export function useEscapeAround(editor: { current: HTMLElement | null }, onEscape: () => void) {
  const latest = useRef(onEscape);
  useLayoutEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target && target !== document.body && !target.closest("main")) return;
      if (target && (editor.current?.contains(target) || target.closest(OWN_ESCAPE))) return;
      if (editor.current?.closest("[hidden]") || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editor]);
}
