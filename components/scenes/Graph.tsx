import type { SceneProps } from "./index";
import { inked, relief, squaredTile, tiled } from "./texture";

const RULES = squaredTile({ cell: 12, every: 5, thin: 0.55 });
const RELIEF = squaredTile({ cell: 12, every: 5, thin: 0.55, shift: 1 });

// Graph paper — squared paper edge to edge: a hairline every 12px and a
// heavier one every fifth. Blueprint's quieter sibling: half its spacing,
// fainter lines, no construction marks and no fade at the edges, so it reads
// as a sheet to write on rather than a drawing. Each line is ruled in the
// ink leaning to the accent, the way squared paper is printed in a pale
// colour, as strong as the text over it can spare (texture.ts), with a line
// of relief under it, as if scored into the sheet. Still (`still: true` in
// SCENES): nothing moves, loads or listens. A sheet, not a glow, so a design
// that turns the glow off keeps it.
export default function Graph({ looks }: SceneProps) {
  return (
    <div aria-hidden className="scene-root scene-still pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="scene-tile" style={tiled(RELIEF, looks, ({ light, pageColor }) => relief(light, 0.5, pageColor))} />
      <div className="scene-tile" style={tiled(RULES, looks, (look) => inked(look, 0.85))} />
    </div>
  );
}
