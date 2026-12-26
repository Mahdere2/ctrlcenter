// The app's canonical button recipe, shared by the admin <Button> component,
// links styled as buttons, and one-off buttons outside the admin — so every
// button-shaped control uses the same geometry and variants instead of
// hand-rolled near-misses. Plain module (no "use client") so server components
// can use it too.

export type ButtonVariant = "primary" | "ghost" | "danger" | "plain";

// "md" is the standalone button; "sm" is the compact in-card action (the
// "+ Add …" rows and card-level links), sized to sit inside a form flow
// rather than end one. Both are 44px tall on a phone and on any touch
// screen, a finger's target (#1082, #1309, #1340). "icon" is a square one
// holding a single glyph, 44px so it is a fair target on a phone (the admin's
// menu button, #584); "wall" is one to press from a step away on a wall
// tablet (the ambient view's Hold, #905), its height and print following the
// screen.
export type ButtonSize = "md" | "sm" | "icon" | "wall";

// `onPage`: one set straight on the page, outside any card (#1367): over a
// bright wallpaper it has the page's own color behind its words
// (.page-control in app/globals.css).
export type ButtonOptions = { onPage?: boolean };

// 44px for a finger, its border counted, so one beside a field is as tall as
// the field is. By padding rather than min-height, so a link and a
// truncated label size alike: half of what the label's own line leaves of
// it, so small text (#824) and a compact page (#1297) don't take a button
// under it. From md up, with a mouse, they're as compact as the page.
const PADDING = {
  md: "px-4 py-[max(calc(1.375rem-0.5lh-1px),calc(var(--spacing)*3-1px))] md:not-pointer-coarse:py-2",
  sm: "px-3 py-[max(calc(1.375rem-0.5lh-1px),calc(var(--spacing)*3.5-1px))] md:not-pointer-coarse:py-1.5",
};

export function buttonClasses(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  { onPage = false }: ButtonOptions = {}
): string {
  // Rounding comes from the active design's --control-radius token (see
  // app/globals.css) so button corners follow the design's personality —
  // square on Bold, pills on Soft — independent of the card radius.
  const geometry =
    size === "sm"
      ? `${PADDING.sm} text-xs`
      : size === "icon"
        ? "inline-flex h-11 w-11 shrink-0 items-center justify-center"
        : size === "wall"
          ? "inline-flex min-h-[clamp(3rem,7vmin,4.5rem)] shrink-0 items-center justify-center px-[clamp(1.1rem,2.6vmin,1.9rem)] text-[length:clamp(1.05rem,2.4vmin,1.6rem)] leading-none font-semibold"
          : `${PADDING.md} text-sm font-medium`;
  const base = `rounded-[var(--control-radius)] ${geometry} transition-colors disabled:opacity-50 disabled:cursor-not-allowed`;
  const variants: Record<ButtonVariant, string> = {
    primary: "btn-accent",
    ghost: "border border-fg/10 bg-fg/5 text-ink-80 hover:bg-fg/10",
    // text-status-down deepens to red-700 in light mode (app/globals.css), so the
    // button reads as active there, not disabled (#277).
    danger:
      "btn-danger border border-status-down/30 bg-status-down/10 text-status-down hover:bg-status-down/20",
    // No frame until it is pointed at: for a control repeated down a list (a
    // row's menu, #585), where a border on every row would be all you saw.
    // For a finger it has the others' in no color, to be as tall as they are.
    plain: "text-ink-70 hover:bg-fg/10 hover:text-fg max-md:border max-md:border-transparent pointer-coarse:border pointer-coarse:border-transparent",
  };
  return `${base} ${variants[variant]}${onPage ? " page-control" : ""}`;
}
