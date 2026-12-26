import type { Settings, ThemeEntryConfig } from "@/lib/schema";
import { packByRef, resolveThemeGallery, resolveThemePacks, type ThemePack } from "@/lib/theme";
import { scheduleState, themeWithPack, withOwnType } from "@/lib/theme-schedule";
import type { ScheduleProps } from "./useScheduledTheme";

// The day/night schedule (#336) resolved for this moment: the site theme for
// each phase, and the phase now. It may name a pack hidden from visitors (a
// kiosk's night look), so it resolves against the whole gallery.
function resolveSchedule(settings: Settings, gallery: ThemePack[]): ScheduleProps | null {
  const sched = settings.themeSchedule;
  if (!sched.enabled) return null;
  const timeZone = settings.timezone || "UTC";
  const location = { latitude: settings.weather.latitude, longitude: settings.weather.longitude };
  // Each phase names its pack by gallery key (#395), or by name for a
  // schedule saved before keys were stored.
  // The site's own fonts and type settings ride along (#1289): a phase's
  // theme without its own is worn in them, not in the default theme's.
  const base = withOwnType(settings.theme, gallery);
  return {
    config: sched,
    base,
    day: themeWithPack(base, packByRef(gallery, sched.day), sched.dayMode),
    night: themeWithPack(base, packByRef(gallery, sched.night), sched.nightMode),
    phase: scheduleState(sched, location, timeZone, Date.now()).phase,
    location,
    timeZone,
  };
}

// What the site looks like, from what's stored: the layout draws a page in
// it, and Admin hands it to the open page once it has stored a change (#937).
export function siteLookOf(settings: Settings, themes: readonly ThemeEntryConfig[]) {
  const gallery = resolveThemeGallery([...themes]).map((r) => r.pack);
  const schedule = resolveSchedule(settings, gallery);
  return {
    // The phase's, under a schedule, so the first paint is right;
    // PrefsProvider flips it live.
    defaultTheme: schedule ? (schedule.phase === "day" ? schedule.day : schedule.night) : withOwnType(settings.theme, gallery),
    schedule,
    // The themes visitors are offered.
    packs: resolveThemePacks([...themes]),
  };
}

export type SiteLook = ReturnType<typeof siteLookOf>;
