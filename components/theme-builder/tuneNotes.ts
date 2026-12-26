import { DESIGNS, SCENES, type DesignId, type SceneId, type TuneKey } from "@/lib/theme";
import { isSheet } from "./sceneFamilies";

// The sliders of Fine-tune that have nothing to scale in a design (#1335):
// pushed end to end, nothing on the page moved, and nothing said why. Each list
// is what app/globals.css gives the design, which tuneNotes.test.ts reads it
// back from.
export const IDLE_IN: Record<Exclude<TuneKey, "fill" | "glow">, { designs: readonly DesignId[]; why: string }> = {
  radius: { designs: ["bold", "console", "press", "corners", "bevel"], why: "whose corners are square" },
  border: { designs: ["soft", "clay", "aura", "emboss", "carve"], why: "which has no border" },
  blur: {
    designs: ["flat", "minimal", "bold", "soft", "cyber", "clay", "outline", "paper", "aura", "emboss", "carve", "stripe", "sketch", "console", "poster", "press", "frame", "corners", "bevel", "stack", "leaf", "metal"],
    why: "except on a card set to Glass",
  },
  shadow: { designs: ["minimal", "sketch", "poster", "press", "corners", "bevel"], why: "which has no shadow" },
};
// Poster's second color, printed out of line, looks like a shadow, and goes by
// another slider.
const WHY_ELSE: Partial<Record<TuneKey, Partial<Record<DesignId, string>>>> = { shadow: { poster: "whose dark edge is Border weight's" } };

// The ones light mode has something for: Sketch's second stroke there.
export const LIGHT_MOVES: Partial<Record<TuneKey, readonly DesignId[]>> = { shadow: ["sketch"] };

// The designs that leave out a scene that glows, until Scene glow goes past
// 100%, and the scenes that are one. The others keep their strength whatever
// the design is, so below 100% the slider does nothing to them.
export const HIDES_GLOW: ReadonlySet<DesignId> = new Set(["flat", "minimal", "bold", "paper", "stripe"]);
export const GLOWS: ReadonlySet<SceneId> = new Set(["aurora", "nebula", "rays", "beams", "bokeh", "orbit", "horizon", "peaks", "blueprint", "dots"]);

const designName = (id: DesignId) => DESIGNS.find((d) => d.id === id)?.name ?? id;

export const isHidden = (design: DesignId, scene: SceneId, glow = 100): boolean => HIDES_GLOW.has(design) && GLOWS.has(scene) && glow <= 100;

function glowNote(design: DesignId, scene: SceneId): string | undefined {
  const name = SCENES.find((s) => s.id === scene)?.name ?? scene;
  if (scene === "none") return "Does nothing while there's no scene";
  if (isSheet(scene)) return `Does nothing to ${name}, the scene, which doesn't glow. Its strength is Intensity, with the scene`;
  if (!GLOWS.has(scene)) return `Brightens ${name}, the scene, past 100%. To turn it down there's Intensity, with the scene`;
  return HIDES_GLOW.has(design) ? `${designName(design)} hides ${name}, the scene. Past 100% it shows` : undefined;
}

// What to say under a slider in place of what it does, by the looks it's for:
// one mode's in the theme builder, and both of a site theme's, which has one
// set of sliders. Where it does something in either there's nothing to say, and
// where it does nothing in both, it's said of the first, the one on show.
export type NotedLook = { design: DesignId; scene: SceneId; mode: "dark" | "light" };
export function tuneNotes(...looks: [NotedLook, ...NotedLook[]]): Partial<Record<TuneKey, string>> {
  const notes: Partial<Record<TuneKey, string>> = {};
  const [shown] = looks;
  for (const [key, { designs, why }] of Object.entries(IDLE_IN) as [keyof typeof IDLE_IN, (typeof IDLE_IN)["radius"]][]) {
    const idle = ({ design, mode }: NotedLook) => designs.includes(design) && !(mode === "light" && LIGHT_MOVES[key]?.includes(design));
    if (looks.every(idle)) notes[key] = `Does nothing in ${designName(shown.design)}, ${WHY_ELSE[key]?.[shown.design] ?? why}`;
  }
  const glow = looks.map((l) => glowNote(l.design, l.scene));
  return glow.every(Boolean) ? { ...notes, glow: glow[0] } : notes;
}
