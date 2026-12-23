"use client";

import Link from "next/link";
import type { ThemePack } from "@/lib/theme";
import { TIME_FORMATS, TIME_FORMAT_NAMES } from "@/lib/datetime";
import { DENSITIES, VISITOR_THEMING, packByRef, packKey, type Density } from "@/lib/theme";
import { Card, ControlRow, SelectField, TextField, controlClasses, fieldLabelClasses } from "../ui";
import { ChipGroup } from "@/components/ChipGroup";
import IconField from "../IconField";
import { FontField } from "../FontField";
import { fontVar, type FontId } from "@/lib/fonts";
import { WallpaperFields } from "@/components/theme-builder/WallpaperFields";
import { WallpaperLibrary } from "./WallpaperLibrary";
import type { SettingsDraft } from "./useSettingsDraft";

// The site's fonts as they go together: the page around the fields keeps the
// ones it was drawn with until it's loaded again. Two samples only where
// light mode's differ.
function FontSample({ theme }: { theme: SettingsDraft["theme"] }) {
  const faces = {
    dark: { text: theme.font, heading: theme.headingFont ?? theme.font },
    light: { text: theme.fontLight ?? theme.font, heading: theme.headingFontLight ?? theme.headingFont ?? theme.fontLight ?? theme.font },
  };
  const one = faces.dark.text === faces.light.text && faces.dark.heading === faces.light.heading;
  const family = (id: FontId) => ({ fontFamily: `${fontVar(id)}, system-ui, sans-serif` });
  return (
    // For the eye: each field says its font's name.
    <div aria-hidden data-font-sample className={`grid gap-2 ${one ? "" : "sm:grid-cols-2"}`}>
      {(one ? (["dark"] as const) : (["dark", "light"] as const)).map((m) => (
        <div key={m} className="min-w-0 rounded-lg border border-fg/10 bg-fg/5 px-3 py-2.5 [overflow-wrap:anywhere]">
          {!one && <p className="mb-1 text-xs text-ink-60">{m === "dark" ? "Dark mode" : "Light mode"}</p>}
          <p className="text-lg font-semibold text-ink-90" style={family(faces[m].heading)}>
            Good evening
          </p>
          <p className="text-sm text-ink-70" style={family(faces[m].text)}>
            Clear, 24° until 7:45 PM. 16 of 17 apps are up.
          </p>
        </div>
      ))}
    </div>
  );
}

// Its two cards are two pages now (#584): General (the site's identity)
// and Site look (the default appearance). `only` says which this one is.
export default function GeneralSection({
  d,
  themePacks,
  only,
}: {
  d: SettingsDraft;
  themePacks: ThemePack[];
  only: "site" | "look";
}) {
  const {
    settings,
    setSettings,
    theme,
    updateTheme,
    applyDefaultTheme,
    applyLightDefault,
  } = d;
  const schedule = settings.themeSchedule;
  const updateSchedule = (patch: Partial<typeof schedule>) =>
    setSettings({ ...settings, themeSchedule: { ...schedule, ...patch } });
  // A pack is stored by its gallery key (#395 for the schedule's phases,
  // #446 for the default theme), so a rename keeps it; one saved before keys
  // were stored names it, and still selects it here.
  const phasePackKey = (ref: string) => {
    const pack = packByRef(themePacks, ref);
    return pack ? packKey(pack) : "";
  };
  const modeOptions = (["system", "light", "dark"] as const).map((m) => ({ value: m, label: m }));
  return (
    <>
      {only === "site" && (
      <Card
        title="Site"
        intro="The name and icon in the browser tab, the address CtrlCenter is opened at, the time zone its clocks and schedules keep, and how times are written."
      >
        <TextField
          label="Page title"
          value={settings.title}
          onChange={(e) => setSettings({ ...settings, title: e.target.value })}
        />
        <IconField
          label="Favicon (slug or image URL)"
          name={settings.title || "favicon"}
          value={settings.favicon}
          onChange={(favicon) => setSettings({ ...settings, favicon })}
        />
        <TextField
          label="Site address"
          type="url"
          placeholder="https://home.example.com"
          value={settings.siteUrl}
          onChange={(e) => setSettings({ ...settings, siteUrl: e.target.value })}
          hint="Where you open CtrlCenter. An alert about a widget links to its board here; leave blank for no link."
        />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className={fieldLabelClasses}>Default time zone</span>
          <input
            list="settings-tz"
            value={settings.timezone}
            onChange={(e) =>
              setSettings({ ...settings, timezone: e.target.value })
            }
            placeholder="Search a time zone…"
            className={controlClasses}
          />
        </label>
        <ControlRow label="Clock" hint="9:00 PM or 21:00, on the pages and in what CtrlCenter sends. Each person can choose their own under Preferences. A field you type a time into follows your browser.">
          <ChipGroup
            label="Clock"
            options={TIME_FORMATS.map((f) => ({ value: f, label: TIME_FORMAT_NAMES[f] }))}
            value={settings.timeFormat}
            onChange={(timeFormat) => setSettings({ ...settings, timeFormat })}
          />
        </ControlRow>
      </Card>
      )}

      {only === "look" && (
      <>
      {/* Four cards, not one long one (#670): the theme, its fonts, the
          wallpaper and the day-and-night schedule. */}
      <Card
        title="Theme"
        intro={
          <>
            The look visitors see before they choose their own. Edit the
            themes themselves on the{" "}
            <Link href="/admin/themes" className="underline underline-offset-2 hover:text-ink-80">
              Themes
            </Link>{" "}
            page.
          </>
        }
      >
        <SelectField
          label="Default theme"
          value={phasePackKey(theme.preset ?? "")}
          onChange={(e) => applyDefaultTheme(e.target.value)}
        >
          {!packByRef(themePacks, theme.preset) && (
            <option value="" disabled>
              Custom
            </option>
          )}
          {themePacks.map((p) => (
            <option key={packKey(p)} value={packKey(p)}>
              {p.name}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Light mode look"
          value={phasePackKey(theme.presetLight ?? "")}
          onChange={(e) => applyLightDefault(e.target.value)}
          hint={
            <>
              Give light mode its own design, scene &amp; colors — leave on{" "}
              <span className="text-ink-60">Same as default</span> to mirror
              the theme above.
            </>
          }
        >
          <option value="">Same as default</option>
          {themePacks.map((p) => (
            <option key={packKey(p)} value={packKey(p)}>
              {p.name}
            </option>
          ))}
        </SelectField>

        <ControlRow label="Default mode">
          <ChipGroup
            label="Default mode"
            capitalize
            shrink
            options={(["system", "light", "dark"] as const).map((m) => ({
              value: m,
              label: m,
            }))}
            value={theme.mode}
            onChange={(mode) => updateTheme({ mode })}
          />
        </ControlRow>

        {/* What visitors may change (#335); signed-in admins always may. */}
        <ControlRow
          label="Visitors can change"
          hint={VISITOR_THEMING.find((v) => v.id === settings.visitorTheming)?.description}
        >
          <ChipGroup
            label="What visitors can change about the theme"
            shrink
            options={VISITOR_THEMING.map((v) => ({ value: v.id, label: v.name }))}
            value={settings.visitorTheming}
            onChange={(visitorTheming) => setSettings({ ...settings, visitorTheming })}
          />
        </ControlRow>

        <ControlRow label="Density">
          <ChipGroup
            label="Density"
            shrink
            options={DENSITIES.map((d) => ({ value: d.id, label: d.name }))}
            value={(theme.density ?? "comfortable") as Density}
            onChange={(density) =>
              updateTheme({ density: density === "comfortable" ? undefined : density })
            }
          />
        </ControlRow>

        {/* Preview of the default look's dark + light surfaces with the accent. */}
        <div className="grid grid-cols-2 gap-2">
          {(["dark", "light"] as const).map((m) => {
            const bg =
              m === "light"
                ? theme.backgroundLight ?? "#eceef3"
                : theme.background ?? "#06070d";
            return (
              <div
                key={m}
                className="flex h-12 items-end justify-start overflow-hidden rounded-lg p-1.5 ring-1 ring-fg/10"
                style={{
                  background: `radial-gradient(120% 100% at 50% -10%, ${theme.accentFrom}, transparent 60%), ${bg}`,
                }}
              >
                <span className="rounded bg-black/60 px-1 text-[9px] text-white capitalize">
                  {m}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card
        title="Fonts"
        intro="The site's typefaces until a visitor picks their own. Open one to see them all, each in its own face."
      >
        <FontSample theme={theme} />
        {/* A pack may carry fonts (#330) but most don't, so the default font
            is its own control beside the pack selects above. */}
        <FontField text label="Default font" value={theme.font} onChange={(font) => font && updateTheme({ font })} />

        <FontField
          text
          label="Light mode font"
          value={theme.fontLight}
          onChange={(fontLight) => updateTheme({ fontLight })}
          none={{ name: "Same as default", hint: "Light mode in the default font" }}
        />

        {/* The heading face (#330): titles and section headings in their own
            font, or the body's. */}
        <FontField
          label="Heading font"
          value={theme.headingFont}
          onChange={(headingFont) => updateTheme({ headingFont })}
          none={{ name: "Same as the body font", hint: "Headings in the body font too" }}
        />
        {/* A theme of someone's own set as the site's can bring one, which
            nothing here showed or changed. */}
        <FontField
          label="Light mode heading font"
          value={theme.headingFontLight}
          onChange={(headingFontLight) => updateTheme({ headingFontLight })}
          none={{ name: "Same as the heading font", hint: "Light mode follows the heading font above" }}
        />
      </Card>

      {/* The site wallpaper (#333): behind every visitor's scene, for both
          modes unless the light look has one of its own. */}
      <Card
        title="Wallpaper"
        intro="An image behind every visitor's scene: one of the patterns CtrlCenter ships with, or your own."
      >
        <div className="flex flex-col gap-2">
          <span className={fieldLabelClasses}>Both modes</span>
          <WallpaperFields
            value={theme.wallpaper ?? null}
            onChange={(wp) => updateTheme({ wallpaper: wp ?? undefined })}
            idPrefix="site-wallpaper"
            canUpload
            compact
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className={fieldLabelClasses}>
            Light mode
            <span className="block text-xs font-normal text-ink-45">
              None here keeps the wallpaper above in light mode too.
            </span>
          </span>
          <WallpaperFields
            value={theme.wallpaperLight ?? null}
            onChange={(wp) => updateTheme({ wallpaperLight: wp ?? undefined })}
            idPrefix="site-wallpaper-light"
            canUpload
            compact
          />
        </div>
        {/* Every wallpaper uploaded to the site, and what uses it (#339). */}
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-60">Uploaded wallpapers</summary>
          <div className="mt-3">
            <WallpaperLibrary
              used={[theme.wallpaper?.src, theme.wallpaperLight?.src]}
              themePacks={themePacks}
            />
          </div>
        </details>
      </Card>

      {/* A day theme and a night theme by time of day (#336). */}
      <Card
        title="Day and night"
        intro="Switch the site between a day theme and a night theme from the gallery. Visitors' own choices still win, and they can turn it off."
        toggle={{
          checked: schedule.enabled,
          onChange: (enabled) => updateSchedule({ enabled }),
          label: "Switch the site theme by time of day",
        }}
      >
        {schedule.enabled && (
          <>
            <ControlRow label="Switch at">
              <ChipGroup
                label="When the theme switches"
                shrink
                options={[
                  { value: "sun", label: "Sunrise & sunset" },
                  { value: "fixed", label: "Fixed times" },
                ]}
                value={schedule.mode}
                onChange={(mode) => updateSchedule({ mode })}
              />
            </ControlRow>
            {schedule.mode === "sun" ? (
              <p className="text-xs text-ink-40">
                At the weather location ({settings.weather.latitude.toFixed(2)},{" "}
                {settings.weather.longitude.toFixed(2)}), set under General → Weather.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <TextField
                  label="Day from"
                  type="time"
                  value={schedule.dayStart}
                  onChange={(e) => updateSchedule({ dayStart: e.target.value })}
                />
                <TextField
                  label="Night from"
                  type="time"
                  value={schedule.nightStart}
                  onChange={(e) => updateSchedule({ nightStart: e.target.value })}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <SelectField
                label="Day theme"
                value={phasePackKey(schedule.day)}
                onChange={(e) => updateSchedule({ day: e.target.value })}
              >
                <option value="">The default theme</option>
                {themePacks.map((p) => (
                  <option key={packKey(p)} value={packKey(p)}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Night theme"
                value={phasePackKey(schedule.night)}
                onChange={(e) => updateSchedule({ night: e.target.value })}
              >
                <option value="">The default theme</option>
                {themePacks.map((p) => (
                  <option key={packKey(p)} value={packKey(p)}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <SelectField
                label="Day mode"
                value={schedule.dayMode ?? ""}
                onChange={(e) =>
                  updateSchedule({ dayMode: (e.target.value || undefined) as typeof schedule.dayMode })
                }
              >
                <option value="">The default mode</option>
                {modeOptions.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Night mode"
                value={schedule.nightMode ?? ""}
                onChange={(e) =>
                  updateSchedule({ nightMode: (e.target.value || undefined) as typeof schedule.nightMode })
                }
              >
                <option value="">The default mode</option>
                {modeOptions.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </SelectField>
            </div>
          </>
        )}
      </Card>
      </>
      )}
    </>
  );
}
