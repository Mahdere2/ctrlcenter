// What My account calls the cards on a person's boards (#1220). `cards` are
// the ones those boards show them, and no others: an integration's tile goes
// by its integration, whose name comes from the stored config, since a
// member's own copy (readPublicConfig) has no integrations in it. Asked of
// that copy, "Plex" was named for an admin alone, and members still read
// "Integration".
import { getSiteConfig } from "../config";
import { knownFeedTitle } from "../feed";
import { feedUrls, type WidgetInstance } from "../schema";
import { integrationLabels } from "../services/ids";
import { cardNames } from "./labels";

export async function namesOfShown(cards: readonly WidgetInstance[]): Promise<Record<string, string>> {
  const { integrations, settings } = await getSiteConfig();
  const tiles = integrationLabels(integrations);
  return cardNames(cards, {
    weather: settings.weather.enabled,
    holidays: settings.calendarPage.holidays !== "",
    tile: (w) => tiles[w.integration],
    feed: (w) => knownFeedTitle(feedUrls(w)),
  });
}
