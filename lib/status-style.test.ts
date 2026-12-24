import { describe, expect, it } from "vitest";
import { contrast } from "./color";
import { settingsInputSchema, settingsSchema } from "./schema";
import { DEFAULT_SEMANTIC, SAFE_SEMANTIC, SEMANTIC_KEYS, type SemanticColors } from "./theme";
import { BOARD_STATUS_STYLES, PAGE_STATUS_STYLES, STATE_WORDS, STATUS_STYLE_NAMES, pastWord, rowStyle, stateCard, stateOf } from "./status-style";

describe("how a status shows (#833)", () => {
  it("is a dot everywhere until someone chooses", () => {
    expect(settingsSchema.parse({}).statusStyle).toEqual({ boards: "dot", page: "dot" });
    expect(settingsSchema.parse({ statusStyle: { boards: "border" } }).statusStyle).toEqual({ boards: "border", page: "dot" });
  });

  it("reads a hand-edited one it doesn't know as the dot, and refuses it from the admin", () => {
    // A border isn't something a row of the Status page has.
    expect(settingsSchema.parse({ statusStyle: { boards: "sparkle", page: "border" } }).statusStyle).toEqual({ boards: "dot", page: "dot" });
    expect(settingsInputSchema.safeParse({ statusStyle: { page: "border" } }).success).toBe(false);
    expect(settingsInputSchema.safeParse({ statusStyle: { page: "bar" } }).success).toBe(true);
  });

  it("has a state for each way a check can go, and none before one", () => {
    expect(stateOf(undefined)).toBeNull();
    expect(stateOf({ up: false, pending: true })).toBeNull();
    expect(stateOf({ up: true })).toBe("up");
    expect(stateOf({ up: true, warning: "Certificate expires in 5 days" })).toBe("warning");
    expect(stateOf({ up: false, maintenance: true })).toBe("maintenance");
    expect(stateOf({ up: false })).toBe("down");
    expect(new Set(Object.values(STATE_WORDS)).size).toBe(4);
  });

  it("says past its word only what the word doesn't", () => {
    expect(["Up", "Down", "Working", "Not working", "Under maintenance"].map(pastWord)).toEqual([null, null, null, null, null]);
    expect(pastWord("Up · HTTP 200")).toBe("HTTP 200");
    expect(pastWord("Working, at its own sign-in page")).toBe("At its own sign-in page");
    for (const all of ["Unreachable", "Down for 23m · Timed out after 5s", "Upstream asks for its own sign-in"]) expect(pastWord(all)).toBe(all);
  });

  it("marks the card itself for the styles drawn on it alone", () => {
    expect(stateCard("border", "down")).toBe("state-border state-is-down");
    for (const style of ["dot", "ring", "pill"] as const) expect(stateCard(style, "down")).toBe("");
    expect(stateCard("border", null)).toBe("");
  });

  it("leaves a row its dot where a board's style needs a border or an icon", () => {
    expect(BOARD_STATUS_STYLES.map(rowStyle)).toEqual(["dot", "dot", "dot", "pill", "bar", "dot"]);
    for (const style of PAGE_STATUS_STYLES) expect(BOARD_STATUS_STYLES).toContain(style);
    expect(Object.keys(STATUS_STYLE_NAMES)).toEqual([...BOARD_STATUS_STYLES]);
  });
});

// How far apart two colors look to an eye without one kind of cone (Machado,
// Oliveira and Fernandes, 2009, at full severity), as a distance in OKLab.
const EYES: Record<string, number[][]> = {
  typical: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const linear = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
function seen(hex: string, eye: number[][]): number[] {
  const l = linear(hex);
  const [r, g, b] = eye.map((row) => row[0] * l[0] + row[1] * l[1] + row[2] * l[2]);
  const [x, y, z] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt);
  return [
    0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
    1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z,
    0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z,
  ];
}
const closest = (set: SemanticColors): number =>
  Math.min(
    ...Object.values(EYES).flatMap((eye) =>
      SEMANTIC_KEYS.flatMap((a, i) => SEMANTIC_KEYS.slice(i + 1).map((b) => Math.hypot(...seen(set[a], eye).map((v, k) => v - seen(set[b], eye)[k]))))
    )
  );

describe("the color-blind safe status colors (#833)", () => {
  it("stay apart for every kind of color vision, over twice as far as the standard ones", () => {
    for (const mode of ["dark", "light"] as const) {
      expect(closest(SAFE_SEMANTIC[mode]), mode).toBeGreaterThan(0.09);
      expect(closest(SAFE_SEMANTIC[mode]), mode).toBeGreaterThan(2 * closest(DEFAULT_SEMANTIC[mode]));
    }
  });

  it("read as text on each mode's cards", () => {
    const cards = { dark: ["#05060a", "#1a1c22", "#2a2d36"], light: ["#ffffff", "#eef0f6", "#e1e4ec"] };
    for (const mode of ["dark", "light"] as const)
      for (const key of SEMANTIC_KEYS) for (const card of cards[mode]) expect(contrast(SAFE_SEMANTIC[mode][key], card), `${mode} ${key} on ${card}`).toBeGreaterThanOrEqual(4.5);
  });
});
