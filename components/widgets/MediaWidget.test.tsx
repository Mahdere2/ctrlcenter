import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { MediaCard } from "@/lib/media";
import { ViewAsAccount } from "../SiteHref";
import MediaWidget, { MediaWidgetOff } from "./MediaWidget";

vi.mock("../PrefsProvider", async (original) => ({
  ...(await original<typeof import("../PrefsProvider")>()),
  useViewerZone: () => ({ timezone: "UTC", zoneTag: "" }),
}));

// The Media page's rows as cards on a board (#1202).
const film = (n: number, over: Partial<MediaCard> = {}): MediaCard => ({
  key: `k${n}`,
  kind: "movie",
  name: `Film ${n}`,
  year: 2026,
  detail: "",
  at: Date.now() - 86_400_000,
  poster: `/api/media/poster/${n}`,
  ...over,
});

afterEach(cleanup);

describe("a card of the Media page's", () => {
  it("lists its titles with when, and where to watch them", () => {
    render(<MediaWidget type="mediaAdded" title="Added lately" cards={[film(1, { on: ["Plex", "Jellyfin"] }), film(2)]} />);
    const [first, ...rest] = screen.getAllByRole("listitem");
    expect(rest).toHaveLength(1);
    expect(within(first).getByText("Film 1")).toBeTruthy();
    // Only the card's own title is a heading: a tall card is named by it.
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Added lately"]);
    expect(first.textContent).toContain("Added yesterday");
    expect(first.textContent).toContain("On Plex and Jellyfin");
  });

  it("leads to the page from its heading, staying under View as, and not without the heading", () => {
    const href = () => screen.queryByRole("link", { name: "View all: Films coming" })?.getAttribute("href");
    const card = (showTitle?: boolean) => <MediaWidget type="mediaFilms" title="Films coming" cards={[film(1)]} showTitle={showTitle} />;
    const { rerender } = render(card());
    expect(href()).toBe("/media");
    rerender(card(false));
    expect(href()).toBeUndefined();
    rerender(<ViewAsAccount account="sam">{card()}</ViewAsAccount>);
    expect(href()).toBe("/admin/view-as/sam/media");
  });

  it("says when there's nothing in it, when it can't be read, and what's slow", () => {
    const { rerender } = render(<MediaWidget type="mediaEpisodes" title="This week’s episodes" cards={[]} />);
    expect(screen.getByText("No episodes this week.")).toBeTruthy();
    rerender(<MediaWidget type="mediaEpisodes" title="This week’s episodes" cards={[]} unread />);
    expect(screen.getByText(/Can't be read just now/)).toBeTruthy();
    rerender(<MediaWidget type="mediaEpisodes" title="This week’s episodes" cards={[]} notes={["Slow to answer just now."]} />);
    expect(screen.getByText("Slow to answer just now.")).toBeTruthy();
    expect(screen.queryByText("No episodes this week.")).toBeNull();
  });

  it("tells an admin why it's for nobody, and where to change it", () => {
    const { rerender } = render(<MediaWidgetOff type="mediaFilms" title="Films coming" reason="off" />);
    expect(screen.getByText(/The Media page is off/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Admin → General" }).getAttribute("href")).toBe("/admin/general#settings-card-media-page");
    rerender(<MediaWidgetOff type="mediaFilms" title="Films coming" reason="unfed" />);
    expect(screen.getByText(/Choose a Radarr/)).toBeTruthy();
  });
});
