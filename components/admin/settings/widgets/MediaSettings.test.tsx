import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MediaSettings from "./MediaSettings";
import { integrationSchema, settingsSchema, type Integration } from "@/lib/schema";
import type { SettingsDraft } from "../useSettingsDraft";

// The Media page's card on Admin → General (#840), as its try-out found it:
// an integration with a name of its own didn't say whether it was a Plex
// or a Jellyfin, and the switches were in the config's order.
afterEach(cleanup);

const integration = (id: string, type: string, name = "") => integrationSchema.parse({ id, type, name, url: "http://media.lan", apiKey: "k" }) as Integration;

describe("what feeds the Media page", () => {
  it("names each one's kind beside a name that doesn't say it, the kinds together", () => {
    const integrations = [
      integration("radarr", "radarr"),
      integration("box", "jellyfin", "Living room"),
      integration("sonarr-4k", "sonarr", "Sonarr 4K"),
      integration("plex", "plex"),
      integration("qb", "qbittorrent"),
      integration("den", "plex", "Den"),
      // The kind's letters in a word of its own aren't the kind.
      integration("complex", "plex", "Complex"),
      integration("hd", "plex", "plex-hd"),
      integration("sonarr", "sonarr"),
    ];
    const d = { settings: settingsSchema.parse({ media: { enabled: true } }), setSettings: () => {}, integrations } as unknown as SettingsDraft;
    render(<MediaSettings d={d} />);
    const switches = screen.getAllByRole("switch").slice(1).map((s) => s.getAttribute("aria-label"));
    expect(switches).toEqual(["Plex", "Den (Plex)", "Complex (Plex)", "plex-hd", "Living room (Jellyfin)", "Sonarr 4K", "Sonarr", "Radarr"]);
  });
});
