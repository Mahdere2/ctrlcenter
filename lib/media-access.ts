// Who may see the integrations' media data outside the admin (#840): the
// Media page, and any other page that shows it (#839). Kept apart from
// lib/media.ts, which reads the services, so the public config and the
// navigation can ask without loading them.
import type { MediaSettings } from "./schema/media";
import type { Viewing } from "./visibility";

// An admin once it's on, and the audience the admin chose: every signed-in
// account, or everyone. Off is off for everyone else, whatever else says.
export function canSeeMedia(media: Pick<MediaSettings, "enabled" | "who">, viewer: Pick<Viewing, "isAdmin"> | null): boolean {
  if (!media.enabled) return false;
  if (viewer?.isAdmin) return true;
  return media.who === "everyone" || viewer !== null;
}

// The settings as a viewer's public config carries them: whether the page
// is theirs to open, and nothing of who else may or what feeds it.
export function mediaForViewer(media: MediaSettings, viewer: Pick<Viewing, "isAdmin"> | null): MediaSettings {
  return canSeeMedia(media, viewer) ? { enabled: true, who: media.who, integrations: [] } : { enabled: false, who: "members", integrations: [] };
}
