import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The layout editor shows a phone's view of the board on a wide screen
// (#828), so what a card looks like on a phone goes by the on-phone variants
// (app/globals.css), which hold there too, not by Tailwind's own, which know
// only the window. A page's own parts, and what Customize adds, never show in
// the editor.
const CARDS = [
  ...readdirSync("components/widgets")
    .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
    .map((f) => `components/widgets/${f}`),
  "components/AppCard.tsx",
  "components/BookmarkGroup.tsx",
  "components/CalendarWidget.tsx",
  "components/Greeting.tsx",
  "components/SectionTitle.tsx",
  "components/StatusProvider.tsx",
  "components/TimeWeather.tsx",
  "components/monitor/Complication.tsx",
];

describe("a card's phone styles", () => {
  it.each(CARDS)("follow the editor's phone view: %s", (file) => {
    const code = readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\{?\/\*)/.test(l))
      .join("\n");
    expect(code.match(/(?<=["'`\s])(max-)?(sm|md|lg):[^\s"'`]+/g) ?? []).toEqual([]);
  });

  it("are defined for a phone and for its picture", () => {
    const css = readFileSync("app/globals.css", "utf8");
    for (const name of ["on-phone", "on-small", "off-small", "off-phone", "off-tablet"]) expect(css).toContain(`@custom-variant ${name} {`);
  });
});
