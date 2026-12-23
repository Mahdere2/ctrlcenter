"use client";

import { useRef, useState } from "react";
import { DEFAULT_FONT, asTextNote, fontById, fontVar, type FontId } from "@/lib/fonts";
import { DENSITIES } from "@/lib/theme";
import { buttonClasses } from "@/lib/buttons";
import { useRovingFocus } from "@/components/useRovingFocus";
import { ChipGroup } from "../ChipGroup";
import { FontPicker } from "./FontPicker";
import { SectionHeading } from "./SectionHeading";
import type { Mode } from "../prefs/themeApply";
import type { ThemeDraft } from "./useThemeDraft";

// The Font tab (#823): the two typefaces of a theme, its text's and its
// headings', then the fonts to pick from, then the density. One picker
// serves both: the pair at the top says which it's setting. Two grids of 36
// made the tab some 60 tiles long, and whatever else comes to take a font
// (numbers, #824) is one more of the pair, not one more grid.

// What a typeface is for, as the pair names it.
type Part = "text" | "headings";

const PARTS: { id: Part; name: string; what: string }[] = [
  { id: "text", name: "Text", what: "Everything but the headings" },
  { id: "headings", name: "Headings", what: "Titles and section names" },
];

export default function FontTab({ d }: { d: ThemeDraft }) {
  const { fontFor, setFont, defaultFontFor, headingFontFor, setHeadingFont, densityFor, setDensity, editMode } = d;
  const [part, setPart] = useState<Part>("text");
  const rove = useRovingFocus();
  const text = fontFor(editMode);
  const heading = headingFontFor(editMode);
  const density = densityFor(editMode);
  const display = fontById(text).group === "display";
  // What the text of each look was in before a display face: a theme's own
  // font, or one picked here.
  const [before, setBefore] = useState<Partial<Record<Mode, FontId>>>({});
  const pickText = (font: FontId) => {
    if (!display) setBefore({ ...before, [editMode]: text });
    setFont(font, editMode);
  };
  // A display face as the text can go where it's made for: the headings,
  // with the text back in what it was, or else in the site's font, or the
  // app's when the site's is a display face too.
  const site = defaultFontFor(editMode);
  const back = before[editMode] ?? (fontById(site).group === "display" ? DEFAULT_FONT : site);
  const headingsButton = useRef<HTMLButtonElement>(null);
  const toHeadings = () => {
    setHeadingFont(text, editMode);
    setFont(back, editMode);
    setPart("headings");
    // The button pressed goes with the text's picker.
    headingsButton.current?.focus();
  };
  const said = asTextNote(text);
  const note = said && (
    <div className="space-y-2 pt-1">
      <p className="text-xs text-ink-60">
        {said}
        {display && ` Used for the headings instead, it leaves the text in ${fontById(back).name}.`}
      </p>
      {display && (
        <button type="button" onClick={toHeadings} className={`${buttonClasses("ghost", "sm")} w-fit`}>
          Use it for the headings instead
        </button>
      )}
    </div>
  );
  return (
    <div role="tabpanel" id="tb-panel-font" aria-labelledby="tb-tab-font" className="space-y-6">
      <section aria-labelledby="tb-font-pair" className="@container space-y-3">
        <SectionHeading id="tb-font-pair" eyebrow="Typefaces">
          The text of your {editMode} theme and its headings. Choose which to set, then a font.
        </SectionHeading>
        {/* Which of the two the picker sets, each showing its font in use.
            One Tab stop, on the one being set (#795). Side by side where a
            font's name fits beside the other; one under the other on a
            phone. */}
        <div role="group" aria-label="Which font to set" {...rove.props} className="grid grid-cols-1 gap-2 @[22rem]:grid-cols-2">
          {rove.hint}
          {PARTS.map((p) => {
            const font = p.id === "text" ? text : (heading ?? text);
            const on = part === p.id;
            return (
              <button
                key={p.id}
                ref={p.id === "headings" ? headingsButton : undefined}
                type="button"
                data-rove-item
                aria-pressed={on}
                onClick={() => setPart(p.id)}
                title={p.what}
                className={`flex min-h-11 min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  on ? "border-[color:var(--accent-from)] bg-fg/5" : "border-fg/10 hover:border-fg/30"
                }`}
              >
                <span className={`text-[10px] font-semibold tracking-[0.15em] uppercase ${on ? "text-ink-70" : "text-ink-50"}`}>{p.name}</span>
                <span className="block text-base leading-snug [overflow-wrap:anywhere] text-ink-90" style={{ fontFamily: `${fontVar(font)}, system-ui, sans-serif` }}>
                  {fontById(font).name}
                </span>
                {p.id === "headings" && heading === null && <span className="text-[10px] text-ink-50">Same as the text</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="tb-font-pick" className="space-y-3">
        <SectionHeading id="tb-font-pick" eyebrow={part === "text" ? "Choose the text's font" : "Choose the headings' font"}>
          Each is shown in its own face. Picking one applies it at once.
        </SectionHeading>
        {part === "text" ? (
          <FontPicker key="text" label="Fonts for the text" value={text} onPick={pickText} note={note} />
        ) : (
          <FontPicker
            key="headings"
            label="Fonts for the headings"
            value={heading}
            onPick={(f) => setHeadingFont(f, editMode)}
            lead={{ name: "Same as the text", hint: `Headings in ${fontById(text).name} too`, onPick: () => setHeadingFont("body", editMode) }}
          />
        )}
      </section>

      {/* Density (#330): every padding and gap scales, text doesn't. */}
      <section aria-labelledby="tb-font-density" className="space-y-2 border-t border-fg/10 pt-5">
        <SectionHeading id="tb-font-density" eyebrow="Density">
          {DENSITIES.find((x) => x.id === density)?.description}. Paddings and gaps scale; text keeps its size.
        </SectionHeading>
        <ChipGroup
          label="Density"
          fit
          options={DENSITIES.map((x) => ({ value: x.id, label: x.name }))}
          value={density}
          onChange={(v) => setDensity(v, editMode)}
        />
      </section>
    </div>
  );
}
