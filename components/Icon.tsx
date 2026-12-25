"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  isFaintIcon,
  loadIconMetadata,
  resolveIconUrl,
  resolveThemedIconUrl,
  type IconMetadata,
} from "@/lib/icons";
import { useLookPrefs } from "./PrefsProvider";

type IconProps = {
  icon: string;
  name: string;
  size?: number;
  className?: string;
  /** A preview's own filter, in place of the one the page's theme draws its
      icons with (#832). */
  filter?: string;
  /** Told when the icon couldn't be loaded and its letter shows instead. */
  onMissing?: () => void;
};

// Icon metadata (light/dark variants) is fetched once for the whole page; share
// it across every Icon so they don't each refetch.
let sharedMetadata: IconMetadata | null = null;

export default function Icon({ icon, name, size = 28, className = "", filter, onMissing }: IconProps) {
  const { surfaceIsLight } = useLookPrefs();
  const [metadata, setMetadata] = useState<IconMetadata | null>(sharedMetadata);
  // Track the URLs that failed rather than a boolean, so when the icon changes
  // (e.g. editing the slug in the admin icon field) the new src is retried
  // instead of staying stuck on the fallback letter.
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (sharedMetadata) return;
    let active = true;
    loadIconMetadata().then((m) => {
      sharedMetadata = m;
      if (active) setMetadata(m);
    });
    return () => {
      active = false;
    };
  }, []);

  // Prefer the variant that suits the current surface; before metadata loads (or
  // on failure) fall back to the base icon. A variant the CDN refuses falls
  // back to the base icon too, and only then to the letter (#1093).
  const base = resolveIconUrl(icon);
  const themed = metadata ? resolveThemedIconUrl(icon, metadata, surfaceIsLight) : base;
  const url = themed && !failed.has(themed) ? themed : base && !failed.has(base) ? base : null;
  const fail = (u: string) => {
    setFailed((was) => new Set(was).add(u));
    // Only the base icon's failure leaves the letter.
    if (u === base || !base || failed.has(base)) onMissing?.();
  };

  // onError alone misses a failure that completes BEFORE React hydrates: the
  // server-rendered <img> 404s (fast now that slug icons come from this app's
  // own proxy, #128), the error event fires with no listener attached, and the
  // broken-image glyph sticks. decode() settles the same way whenever it's
  // called — it rejects for an image that failed (or goes on to fail) and
  // resolves for one that rendered — so run it once per URL after mount.
  const failNow = useEffectEvent(fail);
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !url) return;
    let active = true;
    el.decode().catch(() => {
      if (!active) return;
      failNow(url);
    });
    return () => {
      active = false;
    };
  }, [url]);

  if (!url) {
    return (
      <div
        className={`app-letter flex items-center justify-center rounded-lg bg-fg/10 text-ink-70 ${className}`}
        style={{ "--letter": `${size}px`, filter } as React.CSSProperties}
        aria-hidden
      >
        {name.charAt(0).toUpperCase() || "?"}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- external, arbitrary-domain icon URLs aren't statically known for next/image
    <img
      ref={imgRef}
      src={url}
      alt=""
      width={size}
      height={size}
      data-faint={(metadata && isFaintIcon(url, metadata, surfaceIsLight)) || undefined}
      className={`app-icon object-contain ${className}`}
      style={filter ? { filter } : undefined}
      onError={() => fail(url)}
    />
  );
}
