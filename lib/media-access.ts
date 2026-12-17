// Who may see the integrations' media data outside the admin (#840): the
// Media page, and any other page that shows it (#839). Kept apart from
// lib/media.ts, which reads the services, so the public config and the
// navigation can ask without loading them.
import { isMediaSource, type MediaSettings } from "./schema/media";
import type { Integration } from "./schema/integrations";
import type { Viewing } from "./visibility";

// An admin once it's on, and the audience the admin chose: every signed-in
// account, or everyone. Off is off for everyone else, whatever else says.
export function canSeeMedia(media: Pick<MediaSettings, "enabled" | "who">, viewer: Pick<Viewing, "isAdmin"> | null): boolean {
  if (!media.enabled) return false;
  if (viewer?.isAdmin) return true;
  return media.who === "everyone" || viewer !== null;
}

// Whether an integration feeds the page: one the admin chose, of a kind
// that can, switched on and set up (as lib/services/registry's
// isServiceConfigured has it).
export function feedsMedia(media: Pick<MediaSettings, "integrations">, i: Pick<Integration, "id" | "type" | "enabled" | "url">): boolean {
  return media.integrations.includes(i.id) && isMediaSource(i.type) && i.enabled && i.url.trim() !== "";
}

// Whether anyone but an admin may open the page: it's on for them, and
// something feeds it. With nothing, "Nothing feeds this page yet" was all
// a visitor found behind the menu's Media (#840's try-out), so it isn't
// offered, nor there; an admin is still told what to do about it.
export function mediaOpenTo(media: MediaSettings, viewer: Pick<Viewing, "isAdmin"> | null, integrations: readonly Pick<Integration, "id" | "type" | "enabled" | "url">[]): boolean {
  return canSeeMedia(media, viewer) && integrations.some((i) => feedsMedia(media, i));
}

// The settings as a viewer's public config carries them: whether the page
// is theirs to open, which the menu offers it by, and nothing of who else
// may or what feeds it.
export function mediaForViewer(media: MediaSettings, viewer: Pick<Viewing, "isAdmin"> | null, integrations: readonly Pick<Integration, "id" | "type" | "enabled" | "url">[]): MediaSettings {
  return mediaOpenTo(media, viewer, integrations) ? { enabled: true, who: media.who, integrations: [] } : { enabled: false, who: "members", integrations: [] };
}
