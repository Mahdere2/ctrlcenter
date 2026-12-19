import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { newInstance, type InstanceOf } from "@/lib/schema";
import IntegrationTileSettings from "./IntegrationTileSettings";

const tile = (integration: string, visibility: InstanceOf<"integration">["visibility"]): InstanceOf<"integration"> => ({
  ...newInstance("integration", "tile-1"),
  integration,
  visibility,
});
const show = (integration: string, visibility: InstanceOf<"integration">["visibility"] = "admin") =>
  render(
    <IntegrationTileSettings
      w={tile(integration, visibility)}
      label="Tile"
      onChange={() => {}}
      groups={[]}
      tags={[]}
      integrations={[
        { id: "sonarr", label: "Sonarr" },
        { id: "immich", label: "Immich", lite: true },
        { id: "plex", label: "Plex", plays: true },
      ]}
    />
  );

// #916: a lighter integration's tile was said to open its page, which it
// hasn't.
describe("an integration tile's editor", () => {
  it("says a lighter one's tile opens the service itself", () => {
    show("immich");
    expect(screen.getByText("Only admins, signed in, see this tile; it opens Immich itself.")).toBeTruthy();
  });
  it("says a full one's opens its page", () => {
    show("sonarr");
    expect(screen.getByText("Only admins, signed in, see this tile; it opens the integration's page.")).toBeTruthy();
  });

  // #1165: "Only me" read as the admin alone, though every admin sees it.
  it("offers admins, members or everyone, and says what members see", () => {
    show("plex", "members");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["Admins only", "Members", "Everyone"]));
    expect(
      screen.getByText("Anyone signed in, admins too, sees what's playing and how many streams, but not who's watching, the server's name or errors.")
    ).toBeTruthy();
  });
  it("tells members of another kind only counts and states", () => {
    show("sonarr", "members");
    expect(screen.getByText("Anyone signed in, admins too, sees a reduced tile: counts and states only — no names, titles, hosts or errors.")).toBeTruthy();
  });
  // Its try-out: Everyone read as less than Members for one who's signed in.
  it("says a media server's tile for everyone shows anyone signed in what's playing", () => {
    show("plex", "public");
    expect(
      screen.getByText(
        "Everyone, admins too, sees a reduced tile: how many streams, and for anyone signed in what's playing — never who's watching, the server's name or errors."
      )
    ).toBeTruthy();
  });
});
