import type { SceneProps } from "./index";
import { grainTile, inked, relief, tiled } from "./texture";

// Two grains of different sizes and seeds, so neither repeats with the
// other: the specks, and their relief.
const SPECKS = grainTile({ size: 240, seed: 3, from: 0.5, to: 0.68 });
const RELIEF = grainTile({ size: 180, seed: 17, from: 0.5, to: 0.7 });

// Noise — an even, fine grain over the whole page, like film or a sheet of
// sugar paper: specks a pixel across in the ink leaning to the accent, as
// strong as the text over them can spare, and as many in relief
// (texture.ts). Nothing else: no shape, no light. Still (`still: true` in
// SCENES); a sheet, not a glow, so a design that turns the glow off keeps
// it.
export default function Noise({ looks }: SceneProps) {
  return (
    <div aria-hidden className="scene-root scene-still pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="scene-tile" style={tiled(RELIEF, looks, ({ light, pageColor }) => relief(light, light ? 0.9 : 0.55, pageColor))} />
      <div className="scene-tile" style={tiled(SPECKS, looks, (look) => inked(look, 0.6))} />
    </div>
  );
}
