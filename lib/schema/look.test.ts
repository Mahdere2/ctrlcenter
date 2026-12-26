import { describe, it, expect } from "vitest";
import { WIDGET_IDS } from "../widgets/defs";
import { newInstance, widgetInstanceSchema, widgetInstanceUpdateSchema, widgetInstancesSchema, type WidgetInstanceType } from "./instances";
import { setLook } from "./look";

// A card's own look (#831).
const look = { fill: "none", border: "none", accent: "sky", title: "large" };

describe("a card's own look", () => {
  it("is every type's to have, and none has one until it's given", () => {
    for (const type of WIDGET_IDS as readonly WidgetInstanceType[]) {
      const w = newInstance(type, "w");
      expect(w.look, type).toBeUndefined();
      expect(JSON.stringify(w), type).not.toContain("look");
      expect(widgetInstanceSchema.parse({ ...w, look }).look, type).toEqual(look);
      expect(widgetInstanceUpdateSchema.parse({ ...w, look }).look, type).toEqual(look);
    }
  });

  it("falls back to the theme for a part it doesn't know, and keeps the card", () => {
    const read = (value: unknown) => widgetInstancesSchema.parse([{ id: "clock", type: "clock", seconds: false, look: value }]);
    expect(read({ fill: "nome", accent: "sky" })).toEqual([{ id: "clock", type: "clock", seconds: false, look: { accent: "sky" } }]);
    expect(read({ fill: 5, border: "thick", accent: "#f00", title: "hidden" })).toEqual([{ id: "clock", type: "clock", seconds: false, look: {} }]);
    expect(read("none")).toEqual([{ id: "clock", type: "clock", seconds: false }]);
  });

  it("refuses the same from the admin, who is told", () => {
    const save = (value: unknown) => widgetInstanceUpdateSchema.safeParse({ ...newInstance("clock", "clock"), look: value }).success;
    expect(save({ fill: "none" })).toBe(true);
    expect(save({})).toBe(true);
    expect(save({ fill: "nome" })).toBe(false);
    expect(save({ accent: "teal" })).toBe(false);
  });

  it("is nothing once every part is the theme's", () => {
    expect(setLook(undefined)).toBeUndefined();
    expect(setLook({})).toBeUndefined();
    expect(setLook({ fill: undefined, accent: undefined })).toBeUndefined();
    expect(Object.keys(setLook({ fill: undefined, accent: "rose" })!)).toEqual(["accent"]);
  });
});
