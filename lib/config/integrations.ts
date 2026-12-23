// Integrations (#300): the admin edits the whole list at once.
import type { Integration } from "../schema";
import { keepIntegrationRefs } from "./media-feeds";
import { mutate } from "./store";
import { tilesOfAny } from "../board-widgets";

export { keepIntegrationRefs };

export async function replaceIntegrations(integrations: Integration[]): Promise<void> {
  await mutate((config) => {
    // A disconnected one's tiles go with it, off every board (#1138): they
    // stayed as cards with no name, that drew nothing.
    const there = new Set(integrations.map((i) => i.id));
    const gone = new Set(config.integrations.filter((i) => !there.has(i.id)).map((i) => i.id));
    const tiles = tilesOfAny(config.widgets, gone);
    if (tiles.size > 0) {
      config.widgets = config.widgets.filter((w) => !tiles.has(w.id));
      config.boards = config.boards.map((b) => ({ ...b, layout: { ...b.layout, sections: b.layout.sections.filter((r) => !tiles.has(r.widget)) } }));
    }
    config.integrations = integrations;
    keepIntegrationRefs(config);
  });
}
