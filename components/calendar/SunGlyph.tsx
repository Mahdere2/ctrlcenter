// The sun over a horizon, drawn in the theme's accent.
export default function SunGlyph({ size = 36, className = "" }: { size?: number | string; className?: string }) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden fill="none" stroke="var(--scene-from)" strokeWidth="2" strokeLinecap="round">
      <path d="M9 25a9 9 0 0 1 18 0" />
      <path d="M3 25h30M18 6v4M6.5 11.5l2.8 2.8M29.5 11.5l-2.8 2.8M9 30h18" />
    </svg>
  );
}
