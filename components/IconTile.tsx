import type { CSSProperties } from "react";
import Icon from "./Icon";

// An app's, a bookmark's or an integration's icon with what a theme puts
// behind it (#832). Each place says how large its tile and the icon in it
// are, in `className`: `[--tile:2.75rem] [--glyph:26px]`, and the tile's
// corners, `[--tile-radius:0.75rem]`. A tile that grows and shrinks with the
// density is a multiple of `--spacing`, as `size-10` is. The rest is the stylesheet's
// (.icon-tile, app/globals.css), from what the theme sets.
//
// `bare` is for where the app draws no tile of its own, as beside a bookmark:
// there `--tile` is the room a theme's shape gets.
export default function IconTile({
  icon,
  name,
  bare = false,
  className = "",
  iconClassName = "",
  style,
  filter,
  onMissing,
}: {
  icon: string;
  name: string;
  bare?: boolean;
  className?: string;
  iconClassName?: string;
  // A preview's own style of icons, in place of the page's (iconScope in
  // lib/theme-paint.ts), and its colors (toneFilter).
  style?: CSSProperties;
  filter?: string;
  onMissing?: () => void;
}) {
  return (
    <span className={`icon-tile ${bare ? "icon-tile-bare" : ""} ${className}`} style={style} aria-hidden>
      <Icon icon={icon} name={name} size={26} className={iconClassName} filter={filter} onMissing={onMissing} />
    </span>
  );
}
