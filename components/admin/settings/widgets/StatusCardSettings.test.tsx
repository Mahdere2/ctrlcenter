import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { newInstance, widgetInstanceSchema, widgetInstanceUpdateSchema, widgetInstancesUpdateSchema, type InstanceOf } from "@/lib/schema";
import StatusCardSettings from "./StatusCardSettings";

// A status card's line or list, and the apps it's about (#1227).
const APPS = [
  { id: "plex", name: "Plex", group: "media", tags: ["video"] },
  { id: "seerr", name: "Seerr", group: "media", tags: [] },
  { id: "nas", name: "NAS", group: "", tags: [] },
  { id: "git", name: "Git", group: "dev", tags: [] },
];
function setup(patch: Partial<InstanceOf<"status">> = {}, { apps = APPS, checksOn = true } = {}) {
  let latest = { ...newInstance("status", "s"), ...patch };
  function Harness() {
    const [w, setW] = useState(latest);
    return (
      <StatusCardSettings
        w={w}
        label="Status"
        groups={[
          { id: "media", name: "Media" },
          { id: "dev", name: "Dev" },
          { id: "links", name: "Links" },
        ]}
        tags={["video"]}
        apps={apps}
        checksOn={checksOn}
        integrations={[]}
        onChange={(p) => {
          latest = { ...latest, ...(typeof p === "function" ? p(latest) : p) };
          setW(latest);
        }}
      />
    );
  }
  render(<Harness />);
  return { user: userEvent.setup(), stored: () => latest };
}
const NONE = { group: "", tag: "", apps: [] };

describe("StatusCardSettings", () => {
  it("starts as one line about every app, and asks for the uptime once it's a list", async () => {
    const { user, stored } = setup();
    expect(stored()).toEqual({ id: "s", type: "status", title: "", view: "summary", range: "d1", filter: NONE });
    expect(screen.queryByLabelText("Uptime over")).toBeNull();
    await user.selectOptions(screen.getByLabelText(/^Shows/), "A list of apps");
    await user.selectOptions(screen.getByLabelText("Uptime over"), "7 days");
    expect(stored()).toMatchObject({ view: "list", range: "d7" });
    expect(widgetInstanceUpdateSchema.safeParse(stored()).success).toBe(true);
  });

  it("keeps it to a group or a tag, and back to every app", async () => {
    const { user, stored } = setup();
    await user.selectOptions(screen.getByLabelText("Which apps"), "A group or a tag");
    // A group with no app that's checked isn't one to pick.
    expect([...(screen.getByLabelText("Group") as HTMLSelectElement).options].map((o) => o.text)).toEqual(["Any group", "Media", "Dev"]);
    await user.selectOptions(screen.getByLabelText("Group"), "Dev");
    expect(stored().filter).toEqual({ ...NONE, group: "dev" });
    await user.selectOptions(screen.getByLabelText("Tag"), "#video");
    expect(screen.getByText("No app that’s checked fits, so the card doesn’t show.")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Group"), "Any group");
    expect(stored().filter).toEqual({ ...NONE, tag: "video" });
    expect(screen.queryByText(/so the card doesn’t show/)).toBeNull();
    await user.selectOptions(screen.getByLabelText("Which apps"), "Every app that’s checked");
    expect(stored().filter).toEqual(NONE);
  });

  it("takes the apps picked, whatever group it was kept to", async () => {
    const { user, stored } = setup({ filter: { ...NONE, group: "media" } });
    await user.selectOptions(screen.getByLabelText("Which apps"), "The ones you pick");
    expect(screen.getByText(/until you do, the card is about all of them/)).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: "NAS" }));
    await user.click(screen.getByRole("checkbox", { name: "Plex" }));
    expect(stored().filter).toEqual({ ...NONE, apps: ["nas", "plex"] });
    await user.click(screen.getByRole("checkbox", { name: "NAS" }));
    await user.click(screen.getByRole("checkbox", { name: "Plex" }));
    // None left, and still picking.
    expect(stored().filter).toEqual(NONE);
    expect(screen.getByRole("checkbox", { name: "NAS" })).toBeTruthy();
  });

  it("says so while the site's checks are off", () => {
    setup({}, { checksOn: false });
    expect(screen.getByText("Status checks are off, so the card doesn’t show.")).toBeTruthy();
  });

  it("lists a pick that's gone, to take off", async () => {
    const { user, stored } = setup({ filter: { ...NONE, apps: ["old", "plex"] } });
    await user.click(screen.getByRole("checkbox", { name: "An app that’s gone, or no longer checked" }));
    expect(stored().filter.apps).toEqual(["plex"]);
  });

  it("drops an app that isn't one alone, and holds a hundred", () => {
    const read = (apps: unknown[]) => widgetInstanceSchema.parse({ id: "s", type: "status", filter: { apps } }) as InstanceOf<"status">;
    expect(read(["plex", 123]).filter.apps).toEqual(["plex"]);
    const many = Array.from({ length: 101 }, (_, i) => `app-${i}`);
    expect(read(many).filter.apps).toHaveLength(101);
    const save = (apps: string[]) => widgetInstancesUpdateSchema.safeParse([{ id: "s", type: "status", filter: { apps } }]).success;
    expect([save(many.slice(1)), save(many)]).toEqual([true, false]);
  });

  it("takes a card from before, and reads one edited by hand as one that works", () => {
    expect(widgetInstanceUpdateSchema.safeParse({ id: "s", type: "status" }).success).toBe(true);
    expect(widgetInstanceUpdateSchema.safeParse({ id: "s", type: "status", filter: { group: "media" } }).success).toBe(true);
    expect(widgetInstanceUpdateSchema.safeParse({ id: "s", type: "status", view: "grid" }).success).toBe(false);
    expect(widgetInstanceSchema.parse({ id: "s", type: "status" })).toEqual(newInstance("status", "s"));
    expect(widgetInstanceSchema.parse({ id: "s", type: "status", view: "grid", range: "h1", filter: { tag: "video" } })).toEqual({
      ...newInstance("status", "s"),
      filter: { ...NONE, tag: "video" },
    });
  });
});
