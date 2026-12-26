import { MOON_PHASES } from "@/lib/moon";

// The moon as it looks on a day (#839): a disc with its lit part pale. `lit`
// is the lit share, 0 to 100, and `phase` an index into MOON_PHASES, which
// says whether it's waxing (lit from the right, seen from north of the
// equator) or waning. South of it the moon is lit from the other side.
export default function MoonGlyph({
  phase,
  lit,
  southern = false,
  size = 14,
  className = "",
}: {
  phase: number;
  lit: number;
  southern?: boolean;
  // In pixels, or a length: "2em".
  size?: number | string;
  className?: string;
}) {
  const share = Math.min(1, Math.max(0, lit / 100));
  // The edge of the light is half an ellipse: flat at a quarter, a full
  // curve at new and full.
  const rx = (10 * Math.abs(1 - 2 * share)).toFixed(2);
  const waning = phase > 4;
  const flip = waning !== southern;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      aria-hidden
      data-moon={MOON_PHASES[phase] ?? ""}
    >
      <circle cx="12" cy="12" r="10" fill="var(--moon-dark)" />
      {share > 0.02 && (
        <path
          // The right half's rim, top to bottom, then back up along the
          // edge of the light: bowed right for a crescent, left when gibbous.
          d={`M12 2 A10 10 0 0 1 12 22 A${rx} 10 0 0 ${share < 0.5 ? 0 : 1} 12 2 Z`}
          fill="var(--moon-lit)"
          transform={flip ? "matrix(-1 0 0 1 24 0)" : undefined}
        />
      )}
      <circle cx="12" cy="12" r="10" fill="none" stroke="var(--moon-edge)" strokeWidth="1.25" />
    </svg>
  );
}
