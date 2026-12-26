"use client";

import Link from "next/link";
import { ChipGroup } from "@/components/ChipGroup";
import StateWord from "@/components/StateWord";
import { TileMark } from "@/components/StatusProvider";
import { StateDot } from "@/components/StatusTimeline";
import { useLookPrefs } from "@/components/PrefsProvider";
import { SampleIcon, type SampleName } from "@/components/theme-builder/IconFields";
import type { AppStatus } from "@/lib/status";
import {
  BOARD_STATUS_STYLES,
  PAGE_STATUS_STYLES,
  STATE_WORDS,
  STATUS_STYLE_NAMES,
  stateCard,
  type BoardStatusStyle,
  type PageStatusStyle,
  type State,
} from "@/lib/status-style";
import { Card, Hint } from "../ui";
import type { SettingsDraft } from "./useSettingsDraft";

// One app in each state, to try a style on.
const SAMPLES: { state: State; name: string; icon: SampleName; status: AppStatus }[] = [
  { state: "up", name: "Photos", icon: "house", status: { up: true, status: 200, ms: 40 } },
  { state: "down", name: "Backups", icon: "play", status: { up: false, status: null, ms: 0 } },
  { state: "warning", name: "Mail", icon: "pale", status: { up: true, status: 200, ms: 40, warning: "Certificate expires in 5 days" } },
  { state: "maintenance", name: "Files", icon: "dark", status: { up: false, status: null, ms: 0, maintenance: true } },
];

const optionsOf = <T extends BoardStatusStyle>(styles: readonly T[]) => styles.map((value) => ({ value, label: STATUS_STYLE_NAMES[value].name }));

// The surface the samples are on, for an icon that hardly shows on it.
const useSurface = () => (useLookPrefs().surfaceIsLight ? "light" : "dark");

function Tiles({ style }: { style: BoardStatusStyle }) {
  const surface = useSurface();
  return (
    <div role="img" aria-label={`Four apps on a board: ${SAMPLES.map((s) => STATE_WORDS[s.state].toLowerCase()).join(", ")}`} className="@container">
      <div aria-hidden className="grid grid-cols-2 gap-3 py-1.5 @xl:grid-cols-4">
        {SAMPLES.map(({ state, name, icon }) => (
          <div key={state} className={`glass-card flex min-w-0 items-center gap-3 px-4 py-3 [--state-bar-at:0.3125rem] ${stateCard(style, state)}`}>
            <TileMark mark={{ style, state, label: "", title: "" }} />
            <SampleIcon name={icon} mode={surface} className={`[--glyph:20px] [--tile-radius:0.625rem] [--tile:2.125rem] ${style === "ring" ? `state-ring state-is-${state}` : ""}`} />
            <span className="truncate text-sm font-semibold text-ink-90">{name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Rows({ style }: { style: PageStatusStyle }) {
  const surface = useSurface();
  return (
    <div role="img" aria-label={`Four rows of the Status page: ${SAMPLES.map((s) => STATE_WORDS[s.state].toLowerCase()).join(", ")}`} className="@container">
      <div aria-hidden className="grid gap-2 @xl:grid-cols-2">
        {SAMPLES.map(({ state, name, icon, status }) => (
          <div key={state} className={`glass-card flex min-w-0 items-center gap-3 px-4 py-2.5 [--state-bar-at:0.3125rem] ${stateCard(style, state)}`}>
            {style === "dot" && <StateDot status={status} />}
            <SampleIcon name={icon} mode={surface} className="[--glyph:18px] [--tile-radius:0.5rem] [--tile:1.875rem]" />
            <span className="truncate text-sm font-semibold text-ink-90">{name}</span>
            {style === "pill" && <StateWord state={state} />}
          </div>
        ))}
      </div>
    </div>
  );
}

// How an app's status shows (#833), on Site look: the boards' way and the
// Status page's, each its own.
export default function StatusStyleCard({ d }: { d: SettingsDraft }) {
  const { settings, setSettings } = d;
  const { boards, page } = settings.statusStyle;
  const set = (patch: Partial<typeof settings.statusStyle>) => setSettings({ ...settings, statusStyle: { ...settings.statusStyle, ...patch } });
  return (
    <Card
      title="App status"
      intro="How it shows that an app is up or down. The boards and the Status page are set apart, and no theme changes either. The colors are the theme's: the theme builder has a color-blind safe set, under Colors."
    >
      {!settings.statusChecks && (
        <Hint>
          Status checks are off, so nothing shows yet. Turn them on in{" "}
          <Link href="/admin/checks" className="underline hover:text-ink-80">
            Monitors
          </Link>
          .
        </Hint>
      )}
      <div className="flex flex-col gap-2.5">
        <span className="text-sm text-ink-70">On the boards</span>
        <ChipGroup label="Status on the boards" fit options={optionsOf(BOARD_STATUS_STYLES)} value={boards} onChange={(v) => set({ boards: v })} />
        <Hint>{`${STATUS_STYLE_NAMES[boards].description}.`}{boards !== "dot" && boards !== "pill" && " An app that isn't simply up has its word too."}</Hint>
        <Tiles style={boards} />
      </div>
      <div className="flex flex-col gap-2.5">
        <span className="text-sm text-ink-70">On the Status page</span>
        <ChipGroup label="Status on the Status page" fit options={optionsOf(PAGE_STATUS_STYLES)} value={page} onChange={(v) => set({ page: v })} />
        <Rows style={page} />
      </div>
    </Card>
  );
}
