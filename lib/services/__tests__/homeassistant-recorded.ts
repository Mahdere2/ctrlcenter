// What scripts/real-service.mjs's Home Assistant recipe (#651) gives a
// real Home Assistant to say, as the client reads it back: the same
// readings for a run against the real one (../homeassistant.real.test.ts)
// and for its recording, read back in `npm test`
// (../homeassistant.checked.test.ts).
import type { HaReplies, HomeAssistantSnapshot } from "../homeassistant";

export const RECORDING = "lib/services/checked/homeassistant.json";

// Each reading, or null where it read nothing. A reading that had a value
// in the recording and has none against a newer Home Assistant is how a new
// version shows it moved something.
export function readings(s: HomeAssistantSnapshot): Record<string, string | number | null> {
  const update = s.updates.find((u) => u.installed && u.latest);
  const repair = s.repairs.find((r) => r.id.startsWith("automation/"));
  return {
    version: s.version || null,
    location: s.location || null,
    entities: s.entities.total || null,
    domains: s.domains.length || null,
    // The template sensor the recipe made unavailable.
    unavailable: s.unavailable.find((e) => e.id === "sensor.garage_door_sensor")?.name ?? null,
    // The automation whose trigger doesn't exist: unavailable, and a repair
    // at error, titled in Home Assistant's own words.
    "broken automation": s.automations.unavailable || null,
    repair: repair && repair.title.includes("Broken automation") ? `${repair.severity}: ${repair.title}` : null,
    // The template battery at 12%.
    battery: s.batteries.find((b) => b.id === "sensor.hallway_sensor_battery")?.level ?? null,
    // The demo integration's updates.
    update: update ? `${update.name}: ${update.installed}, ${update.latest} available` : null,
    // The notification the recipe raised, its Markdown taken out.
    notification: s.notifications.find((n) => n.id === "ctrlcenter_leak")?.message ?? null,
    integrations: s.integrations.total || null,
  };
}

// The attributes the client reads; the rest of each entity's is left out
// of the recording, which would otherwise run to hundreds of kilobytes.
const KEPT = ["friendly_name", "device_class", "unit_of_measurement", "installed_version", "latest_version", "in_progress", "title"];

// What's recorded of what Home Assistant answered: every entity, with the
// attributes read, and the translations the repairs and integrations used.
export function trimmed(r: HaReplies): HaReplies {
  const states = (Array.isArray(r.states) ? r.states : []).map((raw) => {
    const e = raw as Record<string, unknown>;
    const a = (e.attributes ?? {}) as Record<string, unknown>;
    return {
      entity_id: e.entity_id,
      state: e.state,
      attributes: Object.fromEntries(KEPT.filter((k) => k in a).map((k) => [k, a[k]])),
      last_changed: e.last_changed,
    };
  });
  const used = (texts: Record<string, string> | undefined, keep: (k: string) => boolean) =>
    Object.fromEntries(Object.entries(texts ?? {}).filter(([k]) => keep(k)));
  // Every loaded integration's title is asked for: kept are the ones read,
  // of the entities' domains, the integrations' and the repairs'.
  const list = (x: unknown, key: string) => (Array.isArray(x) ? x : []).map((v) => String((v as Record<string, unknown>)?.[key] ?? ""));
  const domains = new Set([
    ...states.map((e) => String(e.entity_id).split(".")[0]),
    ...list(r.entries, "domain"),
    ...list((r.repairs as { issues?: unknown } | undefined)?.issues, "domain"),
  ]);
  const config = r.config as Record<string, unknown>;
  return {
    // Its configuration less where it is: only its name is read.
    config: Object.fromEntries(["version", "location_name", "state", "recovery_mode", "safe_mode"].map((k) => [k, config?.[k]])),
    states,
    repairs: r.repairs,
    notifications: r.notifications,
    entries: r.entries,
    issueTexts: used(r.issueTexts, (k) => k.endsWith(".title")),
    titles: used(r.titles, (k) => domains.has(k.split(".")[1])),
    ...(r.unreadWhy ? { unreadWhy: r.unreadWhy } : {}),
  };
}
