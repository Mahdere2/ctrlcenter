import { describe, it, expect } from "vitest";
import { widgetInstanceUpdateSchema } from "./instances";
import { weatherPlace, weatherSchema } from "./widgets";

describe("weatherPlace", () => {
  // #762: a new install's weather, with no IP guess, named no place.
  it("names the default location while the coordinates are still its own", () => {
    expect(weatherPlace(weatherSchema.parse({}))).toBe("Washington, District of Columbia, US");
  });

  it("keeps a picked name, and leaves other coordinates without one unnamed", () => {
    expect(weatherPlace({ latitude: 41.88, longitude: -87.63, place: "Chicago, Illinois, US" })).toBe("Chicago, Illinois, US");
    expect(weatherPlace({ latitude: 41.88, longitude: -87.63, place: "" })).toBe("");
  });
});

// A widget saved without a setting a later version added, by a script or a
// page left open over the update, was refused (#1226).
describe("a widget as 3.8 saved it", () => {
  it.each([
    { id: "sky", type: "weather" },
    { id: "news", type: "feed", title: "News", urls: ["https://example.com/feed"], count: 8, summaries: false },
    { id: "family", type: "calendar", url: "", count: 5, homeView: "agenda", hideWhenEmpty: false, username: "", password: "" },
  ])("still saves: $type", (w) => {
    expect(widgetInstanceUpdateSchema.safeParse(w).error).toBeUndefined();
  });
});
