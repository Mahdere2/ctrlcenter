"use client";

import { useId, type CSSProperties } from "react";
import { ChipGroup } from "../ChipGroup";
import IconTones, { toneFilter } from "../IconTones";
import { useLookPrefs } from "../PrefsProvider";
import { stretch } from "@/lib/icon-range";
import { iconScope, themePaint } from "@/lib/theme-paint";
import { MODE_DEFAULTS } from "./constants";
import { ICON_COLORS, ICON_SHAPES, ICON_SIZES, normalizeIcons, type IconShape, type IconStyle } from "@/lib/icon-style";

// How a theme draws its icons (#832): their color, what's behind them and
// their size, shared by the theme builder's Icons tab, the admin's Themes
// page and Site look, as the type settings are (TypeFields). `onChange` is
// given the one part that changed (lib/icon-style.ts withIcons).

const whole = (name: string) => <span className="whitespace-nowrap">{name}</span>;

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-ink-60">{label}</span>
      {children}
      {hint && <p className="text-xs text-ink-60">{hint}</p>}
    </div>
  );
}

// Left as the app draws them, which isn't one of the shapes: a gray tile in
// some places and nothing in others.
const AS_DRAWN = "standard";

export function IconFields({ value, onChange }: { value: IconStyle | null | undefined; onChange: (patch: IconStyle) => void }) {
  const icons = normalizeIcons(value);
  const color = icons.color ?? "original";
  const shape: IconShape | typeof AS_DRAWN = icons.shape ?? AS_DRAWN;
  const said = ICON_SHAPES.find((x) => x.id === shape)?.description ?? "A gray tile on apps' cards and in search, nothing beside a bookmark";
  return (
    <div className="flex flex-col gap-4">
      <Row label="Color" hint={`${ICON_COLORS.find((x) => x.id === color)!.description}.`}>
        <ChipGroup
          label="Icon color"
          fit
          options={ICON_COLORS.map((x) => ({ value: x.id, label: whole(x.name) }))}
          value={color}
          onChange={(id) => onChange({ color: id })}
        />
      </Row>
      <Row label="Behind them" hint={`${said}.`}>
        <ChipGroup
          label="Shape behind icons"
          size="snug"
          fit
          options={[{ value: AS_DRAWN as IconShape | typeof AS_DRAWN, label: whole("Standard") }, ...ICON_SHAPES.map((x) => ({ value: x.id, label: whole(x.name) }))]}
          value={shape}
          onChange={(id) => onChange({ shape: id === AS_DRAWN ? undefined : id })}
        />
      </Row>
      <Row label="Size">
        <ChipGroup
          label="Icon size"
          fit
          options={ICON_SIZES.map((x) => ({ value: x.id, label: whole(x.name) }))}
          value={icons.size ?? "standard"}
          onChange={(size) => onChange({ size })}
        />
      </Row>
    </div>
  );
}

// Icons to try a style on, drawn here so none has to be fetched or belongs to
// anyone: one on a background of its own, one in two colors, one nearly black
// and one nearly white, which are the kinds a style treats differently.
export type SampleName = "play" | "house" | "dark" | "pale";
const SAMPLES: Record<SampleName, React.ReactNode> = {
  play: (
    <>
      <rect width="24" height="24" rx="5" fill="#12a594" />
      <path d="M9.5 7.2v9.6L17 12z" fill="#ffffff" />
    </>
  ),
  house: (
    <>
      <path d="M12 2 1.5 11.5H5V21h14v-9.5h3.5z" fill="#1ea7e0" />
      <path d="M9.5 21v-6.5h5V21z" fill="#ffd34d" />
    </>
  ),
  dark: (
    <>
      <path d="M12 1.5 21 6.6v10.8L12 22.5 3 17.4V6.6z" fill="#20242e" />
      <path d="M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" fill="#5b6579" />
    </>
  ),
  pale: (
    <>
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z" fill="#eef1f6" />
      <path d="M7 12.5l3.5 3.5L17.5 8.5" fill="none" stroke="#22a06b" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
};

// The surface each hardly shows on, where the app draws an icon a thin edge
// (#1328, lib/icons.ts isFaintIcon).
const FAINT_ON: Partial<Record<SampleName, "dark" | "light">> = { dark: "dark", pale: "light" };

// How light each is at its darkest and lightest, as an icon's is read
// (components/Icon.tsx).
const RANGES: Record<SampleName, string | undefined> = { play: stretch([0.52, 1]), house: stretch([0.56, 0.83]), dark: stretch([0.14, 0.39]), pale: stretch([0.51, 0.94]) };

// One of them in its tile. Drawn in the page's style unless it's given one
// (`icons`, null for as the app draws them) and the id of the filters that
// go with it. `mode` is the surface it's on, for the edge.
export function SampleIcon({
  name,
  icons,
  tones,
  mode,
  className,
}: {
  name: SampleName;
  icons?: IconStyle | null;
  tones?: string;
  mode?: "dark" | "light";
  className: string;
}) {
  const own = icons !== undefined && tones !== undefined;
  const faint = mode !== undefined && FAINT_ON[name] === mode;
  const drawn = toneFilter(icons?.color, tones ?? "");
  return (
    <span className={`icon-tile ${className}`} style={own ? (iconScope(icons) as CSSProperties) : undefined} aria-hidden>
      <svg
        viewBox="0 0 24 24"
        className="app-icon"
        data-faint={faint || undefined}
        // Said here, a filter wins over the stylesheet's, the edge's too.
        style={
          {
            "--icon-range": RANGES[name],
            filter: !own ? undefined : drawn !== "none" ? `var(--icon-range) ${drawn}` : faint ? "var(--edge-line) var(--edge-line)" : drawn,
          } as CSSProperties
        }
      >
        {SAMPLES[name]}
      </svg>
    </span>
  );
}

const ROW: SampleName[] = ["play", "house", "dark", "pale"];

// The four side by side. With `icons` they're in that style, in the colors
// of what they're in and its `mode`; without, in the page's own.
export function IconSamples({ icons, mode, label }: { icons?: IconStyle | null; mode?: "dark" | "light"; label: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const { surfaceIsLight } = useLookPrefs();
  return (
    <div role="img" aria-label={label} className="flex min-h-14 flex-wrap items-center gap-3">
      {icons !== undefined && <IconTones id={id} mode={mode} />}
      {ROW.map((name) => (
        <SampleIcon key={name} name={name} icons={icons} tones={icons === undefined ? undefined : id} mode={mode ?? (surfaceIsLight ? "light" : "dark")} className="[--glyph:26px] [--tile-radius:0.75rem] [--tile:2.75rem]" />
      ))}
    </div>
  );
}

// They in each mode of a look that isn't the page's: a site theme, or the
// site's own. The resolver works out each mode's colors as it does for a
// page. A mode without a surface of its own has the app's.
type LookColors = { background?: string; foreground?: string; accentFrom: string; accentTo: string };
export function LookIcons({ icons, dark, light }: { icons?: IconStyle; dark: LookColors; light: LookColors }) {
  return (
    <div className="@container">
      {/* Side by side only where four large ones fit in each. */}
      <div className="grid grid-cols-1 gap-2 @[35rem]:grid-cols-2">
        {(["dark", "light"] as const).map((mode) => {
          const c = mode === "dark" ? dark : light;
          const surface = MODE_DEFAULTS[mode];
          const { vars } = themePaint.computePaint({ dark: mode === "dark", ...surface, ...definedOf(c), icons });
          const style = Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== null));
          return (
            <div key={mode} className={`rounded-lg bg-[var(--background)] px-3 py-2 ring-1 ring-fg/10 ${mode === "dark" ? "" : "theme-light"}`} style={style as CSSProperties}>
              <IconSamples icons={icons ?? null} mode={mode} label={`Four icons as the ${mode} look draws them`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const definedOf = ({ background, foreground, accentFrom, accentTo }: LookColors) => ({
  accentFrom,
  accentTo,
  ...(background && foreground ? { background, foreground } : {}),
});
