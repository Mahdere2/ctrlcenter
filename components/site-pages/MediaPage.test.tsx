import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MediaPage from "./MediaPage";
import type { MediaPage as MediaRows, MediaRow } from "@/lib/media";

// The Media page with nothing feeding it, as an admin finds it (#840's
// review): with integrations chosen but each switched off, "Choose one in
// Admin → General" sent them where every one was chosen already.
afterEach(cleanup);

const unfed: MediaRow = { cards: [], more: 0, fed: false, unread: false, notes: [] };
const rows: MediaRows = { recent: unfed, episodes: unfed, movies: unfed };

describe("an admin's page with nothing feeding it", () => {
  it("says to choose one on General when none is chosen", () => {
    render(<MediaPage rows={rows} isAdmin chosen={false} bar={null} />);
    expect(screen.getByText(/Choose a Plex, Jellyfin, Sonarr or Radarr for it in/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Admin → General" }).getAttribute("href")).toBe("/admin/general#settings-card-media-page");
  });
  it("sends them to Integrations when the chosen ones are switched off or not set up", () => {
    render(<MediaPage rows={rows} isAdmin chosen bar={null} />);
    expect(screen.getByText(/The integrations chosen for it are switched off or not set up/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Admin → Integrations" }).getAttribute("href")).toBe("/admin/integrations");
    expect(screen.queryByText(/Choose a Plex/)).toBeNull();
  });
});
