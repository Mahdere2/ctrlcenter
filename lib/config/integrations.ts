// Integrations (#300): the admin edits the whole list at once.
import type { Integration } from "../schema";
import { keepMediaFeeds } from "./media-feeds";
import { mutate } from "./store";

export { keepMediaFeeds };

export async function replaceIntegrations(integrations: Integration[]): Promise<void> {
  await mutate((config) => {
    config.integrations = integrations;
    keepMediaFeeds(config);
  });
}
