// The filters that draw an icon in two tones of one color (#832), for a theme
// whose icons are mono or in its accent. A flat silhouette was no use: an icon
// on a background of its own (Bitwarden, YouTube) came out a plain square. So
// each keeps its light and dark parts, as the two ends of one color: the
// icon's lightness picks between them, and its edges stay as they are.
//
// The colors are the stylesheet's (.icon-tones, app/globals.css), read where
// this stands, so the page's one copy (app/layout.tsx) follows the page's
// theme. A preview of another theme brings its own, under its own `id`, and
// says which mode it's in, as the page's may be the other.

// The theme's own, then plain ink (what's down on a kiosk), and the accents a
// card can have of its own (#831), which its icons take.
const TONES = ["theme", "mono", "violet", "sky", "emerald", "amber", "rose"] as const;

export default function IconTones({ id, mode }: { id?: string; mode?: "dark" | "light" }) {
  return (
    <svg aria-hidden width="0" height="0" className={`icon-tones ${mode ? `icon-tones-${mode}` : ""}`}>
      {(id ? TONES.slice(0, 1) : TONES).map((t) => (
        // With room around the icon: one at half a pixel lost its last row
        // and column on a sharp screen.
        <filter key={t} id={toneId(t, id)} className={`tone-${t}`} x="-0.1" y="-0.1" width="1.2" height="1.2" colorInterpolationFilters="sRGB">
          {/* How light each point is, as the light tone's share of it, and
              the rest as the dark tone's; each within the icon's own shape. */}
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.2126 0.7152 0.0722 0 0" />
          <feComposite in2="SourceAlpha" operator="in" result="light" />
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.2126 -0.7152 -0.0722 0 1" />
          <feComposite in2="SourceAlpha" operator="in" result="dark" />
          <feFlood className="tone-light" />
          <feComposite in2="light" operator="in" result="lights" />
          <feFlood className="tone-dark" />
          <feComposite in2="dark" operator="in" result="darks" />
          <feComposite in="lights" in2="darks" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
        </filter>
      ))}
    </svg>
  );
}

const toneId = (tone: string, id?: string) => `icon-${tone}${id ? `-${id}` : ""}`;

// The filter a preview's icons take from the copy it brings (`id`): what the
// stylesheet does for the page's.
export const toneFilter = (color: string | undefined, id: string) => (color === "mono" || color === "accent" ? `url(#${toneId("theme", id)})` : "none");
