"use client";

import { ChipGroup } from "../ChipGroup";
import { useLookPrefs } from "../PrefsProvider";
import {
  HEADING_CASES,
  HEADING_SPACINGS,
  HEADING_WEIGHTS,
  TEXT_SIZES,
  type Typography,
} from "@/lib/typography";

// The type settings that are a choice among a few (#824), shared by the
// theme builder's Font tab and the admin's font fields, as the fine-tune's
// sliders are. `onChange` is given the one part that changed; what that
// makes of the whole is the caller's (lib/typography.ts withTypography).

// A choice's name on one line: equal chips share out their row, and "As
// written" was given less than it needs while "Capitals" had room.
const whole = (name: string) => <span className="whitespace-nowrap">{name}</span>;

// A row: what's being set, then its choices. The choices fill the row on a
// phone, where four of them side by side need all of it.
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 @[26rem]:flex-row @[26rem]:items-center @[26rem]:gap-3">
      <span className="shrink-0 text-xs text-ink-60 @[26rem]:w-28">{label}</span>
      {children}
    </div>
  );
}

// The text's size.
export function TextSizeField({ value, onChange, label = "Text size" }: { value: Typography; onChange: (patch: Typography) => void; label?: string }) {
  return (
    <ChipGroup
      label={label}
      equal
      options={TEXT_SIZES.map((x) => ({ value: x.id, label: whole(x.name) }))}
      value={value.textSize ?? "standard"}
      onChange={(textSize) => onChange({ textSize })}
    />
  );
}

// Under a theme's text size, where the person setting it has their own
// (#824): theirs is used in its place on the pages they see, so the choice
// above changes nothing around them. In the admin a preview shows the
// theme's, and theirs is set elsewhere. `account` is My account's theme
// builder, where theirs is a row further up the same page, and a phone
// shows no preview to point at.
export function OwnTextSizeNote({ account = false }: { account?: boolean }) {
  const { textSize } = useLookPrefs();
  const mine = TEXT_SIZES.find((x) => x.id === textSize);
  if (!mine) return null;
  return (
    <p className="text-xs text-ink-60">
      {account ? (
        <>Your own text size ({mine.name}), set above, is used in its place on the pages you see.</>
      ) : (
        <>
          Your own text size ({mine.name}) is used in its place on the pages you see, and the preview shows the theme&rsquo;s. Yours is set in My account,
          under Look.
        </>
      )}
    </p>
  );
}

// The headings' weight, letter spacing and case. `prefix` tells one mode's
// rows from another's where a page has both: "Light mode".
export function HeadingFields({ value, onChange, prefix = "" }: { value: Typography; onChange: (patch: Typography) => void; prefix?: string }) {
  const named = (name: string) => (prefix ? `${prefix} ${name.toLowerCase()}` : name);
  return (
    <div className="@container flex flex-col gap-2.5">
      <Row label="Weight">
        <ChipGroup
          label={named("Heading weight")}
          equal
          options={HEADING_WEIGHTS.map((x) => ({ value: x.id, label: whole(x.name) }))}
          value={value.headingWeight ?? "standard"}
          onChange={(headingWeight) => onChange({ headingWeight })}
        />
      </Row>
      <Row label="Letter spacing">
        <ChipGroup
          label={named("Heading letter spacing")}
          equal
          options={HEADING_SPACINGS.map((x) => ({ value: x.id, label: whole(x.name) }))}
          value={value.headingSpacing ?? "standard"}
          onChange={(headingSpacing) => onChange({ headingSpacing })}
        />
      </Row>
      <Row label="Section labels">
        <ChipGroup
          label={named("Case of section labels")}
          equal
          options={HEADING_CASES.map((x) => ({ value: x.id, label: whole(x.name) }))}
          value={value.headingCase ?? "uppercase"}
          onChange={(headingCase) => onChange({ headingCase })}
        />
      </Row>
    </div>
  );
}
