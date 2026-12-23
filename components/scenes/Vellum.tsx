import type { SceneLook, SceneProps } from "./index";
import { eitherMode, inked, lamp, paperTile, relief, shaded, tiled } from "./texture";

// Two sheets of fibres of different sizes, one over the other: laid
// together they repeat only every 3780px, so no pattern of them is seen
// twice in a row. The first carries the paper's tooth.
const FIBRES = paperTile({ size: 420, seed: 11, fibres: 84, tooth: true });
const MORE = paperTile({ size: 540, seed: 29, fibres: 120 });
// Where two marks toward the ink cross they add up, and near the corner the
// light adds to both, so each is thinner than another sheet's.
const CROSSING = 0.7;

// The light, from the top left corner, and the shade in the far one. On a
// light page the light is white, which costs text nothing, and the shade a
// trace of the ink; on a dark page the other way round, the light being as
// much as the text over it can spare, with some of the accent in it
// (texture.ts). It is centred a little down the page: the site's bar fades
// over the very top.
function lighting(look: SceneLook): string {
  const near = look.light ? "rgb(255 255 255 / 0.85)" : lamp(look, 0.045);
  const far = look.light ? shaded(look, 0.015) : "rgb(0 0 0 / 0.35)";
  return [
    `radial-gradient(120% 120% at 0% 10%, ${near}, transparent 75%)`,
    `radial-gradient(110% 110% at 100% 100%, ${far}, transparent 70%)`,
  ].join(", ");
}
// The fibres catch the light, so they thin away from it. A mask rather than
// the page's colour laid over them, which would hide a wallpaper too.
const FALLOFF = "radial-gradient(150% 150% at 0% 0%, #000 30%, rgb(0 0 0 / 0.5))";

// Vellum — a sheet of uncoated paper, lit from its top left corner: a fine
// tooth and faint fibres lying every way, plainest where the light falls and
// fading toward the far corner. The fibres are the ink leaning to the
// accent, as strong as the text over them can spare, and on a light page
// half are white instead (texture.ts). Still (`still: true` in SCENES):
// nothing moves, loads or listens. A sheet rather than a glow, so a design
// that turns the glow off keeps it.
export default function Vellum({ looks }: SceneProps) {
  return (
    <div aria-hidden className="scene-root scene-still pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="scene-sheet" style={eitherMode(lighting(looks.dark), lighting(looks.light))} />
      <div className="scene-sheet" style={{ WebkitMaskImage: FALLOFF, maskImage: FALLOFF }}>
        <div
          className="scene-tile"
          style={tiled(MORE, looks, (look) => (look.light ? relief(true, 0.9, look.pageColor) : inked(look, 0.3, CROSSING)))}
        />
        <div className="scene-tile" style={tiled(FIBRES, looks, (look) => inked(look, 0.3, look.light ? 1 : CROSSING))} />
      </div>
    </div>
  );
}
