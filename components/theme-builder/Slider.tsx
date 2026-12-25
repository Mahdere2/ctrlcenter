import type { ComponentProps, CSSProperties } from "react";

// A fine-tune slider (#326), its track drawn by the stylesheet (.tune-range):
// a browser picks a dark one for a pale accent, on a light page too (#1330).
// `--at` is how far along the value is, for the part that's filled.
export function Slider({ min, max, value, ...rest }: Omit<ComponentProps<"input">, "type" | "className" | "style"> & { min: number; max: number; value: number }) {
  const at = max > min ? (value - min) / (max - min) : 0;
  return <input {...rest} type="range" min={min} max={max} value={value} style={{ "--at": at } as CSSProperties} className="tune-range w-full" />;
}
