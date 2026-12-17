// Kept apart from the config edits that use it, so the store's own read can
// apply it too without importing them.
import type { Config } from "../schema";

// The Media page's feeds (#840) that are still there. An id names the
// integration the admin chose; once that one is gone, a new one can be
// given the same id (a second Plex is `plex` again once the first is
// removed), and it mustn't start feeding a page others see unchosen. So a
// removed integration leaves the list at once, before anything can take
// its id. It runs on every write and on every read (lib/config/store.ts),
// so an id that names nothing is never stored or used: an admin tab opened
// before the removal can't send it back.
export function keepMediaFeeds(config: Pick<Config, "settings" | "integrations">): void {
  const there = new Set(config.integrations.map((i) => i.id));
  const media = config.settings.media;
  if (media.integrations.some((id) => !there.has(id))) {
    config.settings.media = { ...media, integrations: media.integrations.filter((id) => there.has(id)) };
  }
}
