import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { newInstance, type InstanceOf } from "@/lib/schema";
import AppsSettings from "./AppsSettings";

// An Applications card's fields, and what its choices would show (#775).
const TILES = [
  { group: "media", tags: ["Video"], private: false },
  { group: "", tags: [], private: true },
];
const mount = (filter: Partial<InstanceOf<"apps">["filter"]>, tiles: typeof TILES | undefined = TILES) => {
  const w = newInstance("apps", "a");
  const { unmount } = render(
    <AppsSettings
      w={{ ...w, filter: { ...w.filter, ...filter } }}
      label="Applications"
      groups={[
        { id: "media", name: "Media" },
        { id: "jobs", name: "Jobs" },
      ]}
      tags={["Video"]}
      tiles={tiles}
      integrations={[]}
      onChange={() => {}}
    />
  );
  const said = screen.queryByText("No app these choose has a tile, so the card shows nothing.") !== null;
  unmount();
  return said;
};

describe("an Applications card's choices", () => {
  it("says when they'd show nothing, as a group of checks alone would", () => {
    expect(mount({ group: "jobs" })).toBe(true);
    expect(mount({ group: "media" })).toBe(false);
    expect(mount({ tag: "video" })).toBe(false);
    expect(mount({ group: "media", private: "only" })).toBe(true);
    expect(mount({ private: "only" })).toBe(false);
  });

  it("says nothing of every app, or before the apps are known", () => {
    expect(mount({}, [])).toBe(false);
    render(<AppsSettings w={{ ...newInstance("apps", "a"), filter: { group: "jobs", tag: "", private: "any" } }} label="" groups={[]} tags={[]} integrations={[]} onChange={() => {}} />);
    expect(screen.queryByText(/has a tile/)).toBeNull();
  });
});
