"use client";

import { useId, useRef, useState } from "react";
import { asNumbersNote, asTextNote, fontName, fontVar, goneFontNote, type FontId } from "@/lib/fonts";
import { useUploadedFonts } from "@/components/UploadedFonts";
import { FontPicker } from "@/components/theme-builder/FontPicker";
import { Hint, controlClasses, fieldLabelClasses, subCardClasses } from "./ui";

// A font as a field of an admin form (#823): the one chosen, in its own
// face, and the theme builder's picker opening under it. A plain list of 36
// names said nothing of how any of them looks, and one that drew each
// option in its face had the browser fetch them all. `none` is the choice
// that's no font: a theme that leaves it to the visitor, headings that
// follow the text. `text` is for one that sets the text, to say what a face
// made for headings lacks there, with the font the numbers are in beside it
// where they have one (#824): its figures aren't the text's to worry about
// then. `numbers` is for the one that sets theirs. A pick leaves the list
// open, to try the next one; the field's button or Escape closes it.
export function FontField({
  label,
  value,
  onChange,
  none,
  text = false,
  numbers = false,
  numberFont,
}: {
  label: string;
  value: FontId | undefined;
  onChange: (font: FontId | undefined) => void;
  none?: { name: string; hint: string };
  text?: boolean;
  numbers?: boolean;
  numberFont?: FontId;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const labelId = useId();
  const panelId = useId();
  const uploaded = useUploadedFonts();
  const said = !value ? null : goneFontNote(value, uploaded) ?? (text ? asTextNote(value, numberFont) : numbers ? asNumbersNote(value) : null);
  return (
    <div
      className="flex flex-col gap-1.5 text-sm"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <span id={labelId} className={fieldLabelClasses}>
        {label}
      </span>
      <button
        ref={button}
        type="button"
        aria-labelledby={`${labelId} ${labelId}-value`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className={`${controlClasses} relative w-full pr-9 text-left max-md:min-h-11 pointer-coarse:min-h-11`}
      >
        <span id={`${labelId}-value`} className="block truncate" style={value ? { fontFamily: `${fontVar(value)}, system-ui, sans-serif` } : undefined}>
          {value ? fontName(value, uploaded) : (none?.name ?? "")}
        </span>
        <svg aria-hidden viewBox="0 0 16 16" fill="none" className={`pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-ink-40 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div id={panelId} className={`${subCardClasses} p-3`}>
          <FontPicker
            label={`Fonts: ${label}`}
            value={value ?? null}
            onPick={onChange}
            lead={none ? { ...none, onPick: () => onChange(undefined) } : undefined}
            boxed
          />
        </div>
      )}
      {/* Under the list, not in it, where it could be scrolled out of view. */}
      {said && <Hint>{said}</Hint>}
    </div>
  );
}
