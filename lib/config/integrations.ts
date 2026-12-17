// Integrations (#300): the admin edits the whole list at once.
import type { Config, Integration } from "../schema";
import { mutate } from "./store";

// The Media page's feeds (#840) that are still there. An id names the
// integration the admin chose; once that one is gone, a new one can be
// given the same id (a second Plex is `plex` again once the first is
// removed), and it mustn't start feeding a page others see unchosen. So a
// removed integration leaves the list at once, before anything can take
// its id.
export function keepMediaFeeds(config: Pick<Config, "settings" | "integrations">): void {
  const there = new Set(config.integrations.map((i) => i.id));
  const media = config.settings.media;
  if (media.integrations.some((id) => !there.has(id))) {
    config.settings.media = { ...media, integrations: media.integrations.filter((id) => there.has(id)) };
  }
}

export async function replaceIntegrations(integrations: Integration[]): Promise<void> {
  await mutate((config) => {
    config.integrations = integrations;
    keepMediaFeeds(config);
  });
}
