import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESIGN_IDS, SCENES, type DesignId } from "@/lib/theme";
import { GLOWS, HIDES_GLOW, IDLE_IN, isHidden, tuneNotes } from "./tuneNotes";

const css = readFileSync("app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// The tokens of each design, Glass's being the page's own.
const block = (d: DesignId) => (d === "glass" ? css : (new RegExp(`\\.design-${d},\\s*\\.design-${d} \\.card-look\\s*\\{([^{}]*)\\}`).exec(css)?.[1] ?? ""));
const token = (d: DesignId, name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(block(d))?.[1] ?? "";
const where = (test: (d: DesignId) => boolean) => DESIGN_IDS.filter((d) => d !== "glass" && test(d)).sort();

describe("what a fine-tune slider does nothing to (#1335)", () => {
  it("is what the stylesheet gives each design", () => {
    for (const d of DESIGN_IDS) expect(block(d), d).toContain("--surface-radius");
    const idle = (k: keyof typeof IDLE_IN) => [...IDLE_IN[k].designs].sort();
    expect(idle("radius")).toEqual(where((d) => /^calc\(0px/.test(token(d, "surface-radius")) && /^calc\(0px/.test(token(d, "control-radius"))));
    // Corners' marks are its border, and as heavy.
    expect(idle("border")).toEqual(where((d) => token(d, "surface-border-width") === "0px" && !block(d).includes("--tune-border") && !token(d, "surface-mark")));
    expect(idle("blur")).toEqual(where((d) => token(d, "surface-blur") === "0px"));
    expect(idle("shadow")).toEqual(where((d) => !block(d).includes("--tune-shadow")));
    expect([...HIDES_GLOW].sort()).toEqual(where((d) => token(d, "design-glow") === "0"));
  });

  it("knows the scenes a design dims", () => {
    const file = (id: string) => readFileSync(`components/scenes/${id[0].toUpperCase()}${id.slice(1)}.tsx`, "utf8");
    expect([...GLOWS].sort()).toEqual(
      SCENES.map((s) => s.id)
        .filter((id) => id !== "none" && file(id).includes("var(--glow-opacity"))
        .sort()
    );
  });

  it("says so under the slider, and what to do about the scene", () => {
    expect(tuneNotes("glass", "aurora")).toEqual({});
    expect(tuneNotes("press", "aurora").radius).toBe("Does nothing in Press, whose corners are square");
    expect(tuneNotes("flat", "aurora").glow).toBe("Flat hides Aurora, the scene. Past 100% it shows");
    expect(tuneNotes("flat", "rain").glow).toBe("Brightens Rain, the scene, past 100%. To turn it down there's Intensity, with the scene");
    expect(tuneNotes("glass", "vellum").glow).toMatch(/^Does nothing to Vellum/);
    expect(tuneNotes("glass", "none").glow).toBe("Does nothing while there's no scene");
    expect([isHidden("flat", "aurora"), isHidden("flat", "aurora", 150), isHidden("flat", "rain"), isHidden("glass", "aurora")]).toEqual([true, false, false, false]);
  });
});
