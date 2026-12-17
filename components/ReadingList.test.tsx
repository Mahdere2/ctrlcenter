import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ReadingList from "./ReadingList";
import { ViewAsAccount } from "./SiteHref";
import type { ReadingFeed, ReadingItem } from "@/lib/reading";

// The reading page's list (#841): chips, and what's read on the device.
const feeds: ReadingFeed[] = [
  { id: "news", name: "Local news", state: "ok" },
  { id: "rel", name: "Releases", state: "ok" },
  { id: "late", name: "Slow news", state: "late" },
];
const items: ReadingItem[] = [
  { key: "https://n/1", title: "Park reopens", url: "https://n/1", at: 2, summary: "<b>not markup</b>", feeds: ["news"], picture: "/api/feed/picture?feed=news&p=x" },
  { key: "https://r/1", title: "Version 2", url: "https://r/1", at: 1, feeds: ["rel"] },
];

beforeEach(() => localStorage.clear());

describe("ReadingList (#841)", () => {
  it("shows a feed's text as text, its picture through this server, and says which feed is slow", () => {
    const { container } = render(<ReadingList feeds={feeds} items={items} />);
    expect(screen.getByText("<b>not markup</b>")).toBeTruthy();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/feed/picture?feed=news&p=x");
    expect(screen.getByText(/Slow news is slow to answer/)).toBeTruthy();
  });

  it("shows only the feeds picked", () => {
    render(<ReadingList feeds={feeds} items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Releases" }));
    expect(screen.queryByText("Park reopens")).toBeNull();
    expect(screen.getByText("Version 2")).toBeTruthy();
  });

  it("remembers what's read on the device", () => {
    const { container } = render(<ReadingList feeds={feeds} items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Read: Park reopens" }));
    expect(JSON.parse(localStorage.getItem("ctrlcenter:reading:read")!)).toEqual(["https://n/1"]);
    expect(container.querySelectorAll("li[data-read]")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(container.querySelectorAll("li[data-read]")).toHaveLength(2);
    // Undo puts back what was read before, the story read on its own too,
    // where a second press of the same button used to unmark every story.
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(container.querySelectorAll("li[data-read]")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("ctrlcenter:reading:read")!)).toEqual(["https://n/1"]);
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeTruthy();
  });

  it("says nothing more under a feed it can't read", () => {
    render(<ReadingList feeds={[{ id: "a", name: "Local news", state: "unreadable" }]} items={[]} />);
    expect(screen.getByText("Can't read Local news right now.")).toBeTruthy();
    expect(screen.queryByText(/Nothing in the feeds/)).toBeNull();
  });

  it("under View as, shows nothing as read and marks nothing", () => {
    localStorage.setItem("ctrlcenter:reading:read", JSON.stringify(["https://n/1"]));
    const { container } = render(
      <ViewAsAccount account="sam">
        <ReadingList feeds={feeds} items={items} />
      </ViewAsAccount>
    );
    expect(container.querySelectorAll("li[data-read]")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Read: / })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Park reopens" }));
    expect(JSON.parse(localStorage.getItem("ctrlcenter:reading:read")!)).toEqual(["https://n/1"]);
  });
});
