"use client";

import Link from "next/link";
import { Hint, ToggleRow } from "../../ui";
import type { InstanceEditorProps } from "./index";

const link = "underline underline-offset-2 hover:text-fg";

export function Seconds({ checked, onChange }: { checked: boolean; onChange: (seconds: boolean) => void }) {
  return <ToggleRow label="Seconds" hint="Off, the clock is the hour and the minute." checked={checked} onChange={onChange} />;
}

// How it's written is no card's (#1225): the site's, or each visitor's own.
const Written = () => (
  <>
    A clock follows each visitor&apos;s own time zone, and 12 or 24 hours as they chose in Preferences, else as the site has it, under{" "}
    <Link href="/admin/general#settings-card-site" className={link}>
      Site
    </Link>{" "}
    on General.
  </>
);

// The clock card's one switch, in its editor (Admin → Boards & widgets).
export function ClockSettings({ w, onChange }: InstanceEditorProps<"clock">) {
  return (
    <>
      <Seconds checked={w.seconds} onChange={(seconds) => onChange({ seconds })} />
      <Hint>
        <Written />
      </Hint>
    </>
  );
}

// The header card's: the clock beside its weather and status, and the
// clock's seconds.
export function HeaderCardSettings({ w, onChange }: InstanceEditorProps<"headerCard">) {
  return (
    <>
      <ToggleRow
        label="Date & clock"
        hint="Beside the weather and the status summary in this card."
        checked={w.showClock}
        onChange={(showClock) => onChange({ showClock })}
      />
      {w.showClock && <Seconds checked={w.seconds} onChange={(seconds) => onChange({ seconds })} />}
      <Hint>
        {w.showClock && (
          <>
            <Written />{" "}
          </>
        )}
        The weather follows the site&apos;s location, on General; the status summary follows the status checks.
      </Hint>
    </>
  );
}
