"use client";

import { useEffect, useRef, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";
import { focusWhereLost } from "./focusWhereLost";

// The pencil that swaps a label for an inline rename field. Callers position it
// (absolute over a card, inline beside a heading) via `className`; sharing the
// icon and aria wiring keeps the theme-builder saved-theme cards and the
// bookmark group headings from drifting apart (#144).
export function RenameButton({
  id,
  label,
  onClick,
  className,
}: {
  id?: string;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      data-rename
      onClick={onClick}
      aria-label={label}
      className={`inline-flex min-h-6 min-w-6 items-center justify-center ${className ?? ""}`}
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
      </svg>
    </button>
  );
}

// The inline rename input. Enter (or blur) commits the trimmed value; Escape
// cancels, leaving the name untouched. It owns the cancel bookkeeping — the
// blur that follows an Escape-driven unmount must not fire a commit — so callers
// only say what commit and cancel do. Ended from the keyboard, it hands focus
// back (#1197): to `back`'s element, or else to the pencil that takes its
// place; it was left on nothing. One that stays up while it saves is told it
// ended that way (`keyed`), and hands focus back itself once it's done. No preventDefault dance is needed even
// when a commit opens a confirm dialog (a group merge): the dialog ignores
// the keystroke that opened it (#146).
export function RenameField({
  initialValue,
  onCommit,
  onCancel,
  label,
  className,
  maxLength,
  placeholder,
  back,
  wraps = false,
  onType,
}: {
  initialValue: string;
  onCommit: (value: string, keyed: boolean) => void;
  onCancel: () => void;
  label: string;
  className?: string;
  maxLength?: number;
  placeholder?: string;
  back?: () => HTMLElement | null | undefined;
  // On as many lines as what's in it takes, where that can be long: a
  // browser that can't size it so scrolls it, as one line does.
  wraps?: boolean;
  // What's in it as it's typed, for what's wrong with a name to be said
  // before it's entered.
  onType?: (value: string) => void;
}) {
  const cancelled = useRef(false);
  const keyed = useRef(false);
  const Field = wraps ? "textarea" : "input";
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // At the end of the name, where a field of one line starts: one of several
  // starts before it.
  useEffect(() => {
    const el = field.current;
    if (wraps && el) el.setSelectionRange(el.value.length, el.value.length);
  }, [wraps]);
  const handBack = (field: HTMLElement) => {
    const place = field.parentElement;
    focusWhereLost(() => back?.() ?? place?.querySelector<HTMLElement>("[data-rename]"));
  };
  return (
    <Field
      ref={field}
      {...(wraps ? { rows: 1 } : {})}
      autoFocus
      defaultValue={initialValue}
      maxLength={maxLength}
      placeholder={placeholder}
      aria-label={label}
      onChange={onType && ((e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onType(e.target.value))}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          // Not a line of its own, in one that wraps.
          e.preventDefault();
          handBack(e.currentTarget);
          keyed.current = true;
          e.currentTarget.blur();
          keyed.current = false;
        } else if (e.key === "Escape") {
          // Its own, not also the editor's it's in, which would close.
          e.preventDefault();
          cancelled.current = true;
          handBack(e.currentTarget);
          onCancel();
        }
      }}
      onBlur={(e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (cancelled.current) {
          cancelled.current = false;
          return;
        }
        onCommit(e.target.value.trim(), keyed.current);
      }}
      className={wraps ? `field-sizing-content resize-none ${className ?? ""}` : className}
    />
  );
}
