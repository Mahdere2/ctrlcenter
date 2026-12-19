// Board tiles for integrations (#301): the same tile the Monitor shows,
// built on the server so a board page never receives a service's snapshot,
// only the finished tile. A tile set to "Everyone" is built from the type's
// public view (counts and states, components/monitor/glances.ts); one set to
// "Members" (#1165) from the members' view, and never reaches a
// signed-out visitor; one left at "Admins only" reaches neither.
import { integrationPath } from "@/lib/admin-nav";
import type { InstanceOf, Integration } from "../schema";
import { getMonitorSnapshot } from "../monitor";
import { integrationLabels } from "../services/ids";
import { tileContent, type TileContent } from "@/components/monitor/glances";
import { amberCounts, worthALook } from "@/components/monitor/trouble";

export type IntegrationTile = TileContent & {
  // The integration's name, as the Monitor and admin call it.
  label: string;
  // Its Monitor detail page, for the admin only.
  href?: string;
};

// Who's looking: an admin, someone else signed in, or a signed-out
// visitor (a kiosk is one).
export type Who = "admin" | "member" | "visitor";

// The view a tile is built from: for whom it's set, the admin seeing what
// they see (#1165). A members' tile names no one, no server and no error.
// A tile for everyone stays the public view for those signed in too, as it
// was before Members: showing them more is the maintainer's call (#1178).
export const viewOf = (w: InstanceOf<"integration">): "admin" | "member" | "public" =>
  w.visibility === "admin" ? "admin" : w.visibility === "members" ? "member" : "public";

// Whether a signed-out visitor may receive this widget at all.
export const shownToGuests = (w: InstanceOf<"integration">): boolean => w.visibility === "public";

// Whether this viewer may receive it.
export const tileShownTo = (w: InstanceOf<"integration">, who: Who): boolean =>
  who === "admin" || w.visibility === "public" || (who === "member" && w.visibility === "members");

export async function integrationTiles(
  widgets: InstanceOf<"integration">[],
  integrations: Integration[],
  { who, now, timeZone }: { who: Who; now: number; timeZone?: string }
): Promise<Record<string, IntegrationTile>> {
  const isAdmin = who === "admin";
  const visible = widgets.filter((w) => tileShownTo(w, who));
  const wanted = new Set(visible.map((w) => w.integration));
  const targets = integrations.filter((i) => wanted.has(i.id));
  if (targets.length === 0) return {};
  // Through the Monitor's shared cache, so a board and the Monitor cost the
  // service one fetch per window between them. Labels come from the whole
  // list, so "Sonarr 2" reads the same here as on the Monitor.
  // Home-grid tiles are read-only: no action controls, whatever the opt-in.
  const entries = await getMonitorSnapshot(targets, false);
  const labels = integrationLabels(integrations);
  const out: Record<string, IntegrationTile> = {};
  for (const w of visible) {
    const entry = entries.find((e) => e.id === w.integration);
    if (!entry) continue;
    const view = viewOf(w);
    const content = tileContent(entry, now, view, timeZone);
    // Amber as the admin's card is (#804), on a members' tile too, so a
    // line that something's wrong doesn't sit beside a green dot there
    // (#1165's try-out). Not on a tile for everyone: what the public
    // learns of a service's health is the maintainer's call (#935, #1176).
    const warn = view !== "public" && worthALook(entry, now);
    // On a members' tile, with why by count first: its lines are the
    // public's, which don't say (its second try-out).
    const why = warn && view === "member" ? amberCounts(entry, now) : null;
    out[w.id] = {
      ...content,
      ...(why ? { lines: [why, ...content.lines].slice(0, 3) } : {}),
      ...(warn ? { warn: true } : {}),
      label: labels[entry.id],
      ...(isAdmin ? { href: integrationPath(entry.id) } : {}),
    };
  }
  return out;
}
