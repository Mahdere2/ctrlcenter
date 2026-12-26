"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, controlClasses, fieldLabelClasses } from "./ui";

// The visitor's origin without a set-state-in-effect: "" on the server and first
// paint (hydration-safe), the real origin once mounted — so a built URL is
// exact for wherever the admin is browsing without guessing the host server-side.
const subscribeNever = () => () => {};
export function useOrigin(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => window.location.origin,
    () => ""
  );
}

// A read-only URL the admin pastes somewhere else, with a Copy button: the
// inbound webhooks' URLs (#204), an app's push URL (#294). It wraps onto as
// many lines as it takes: one line showed a phone only "http://…/api/hook",
// so the token couldn't be seen, nor one Sonarr's address told from
// another's (#928).
export function CopyUrlField({
  label,
  ariaLabel,
  url,
  canCopy = true,
}: {
  label: string;
  ariaLabel: string;
  url: string;
  // False while the URL shows a placeholder for a hidden secret, which
  // would paste as a broken address (#801).
  canCopy?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // As tall as its lines, again whenever its width changes.
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    const box = el.parentElement;
    if (typeof ResizeObserver === "undefined" || !box) return;
    // Only a new width changes its lines; its own height changing the
    // box's is no reason to fit again.
    let width = box.clientWidth;
    const watch = new ResizeObserver(() => {
      if (box.clientWidth === width) return;
      width = box.clientWidth;
      fit();
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [url]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (insecure origin / permissions) — the field is
      // selectable, so the admin can still copy by hand.
    }
  };
  return (
    <>
      <span className={fieldLabelClasses}>{label}</span>
      <div className="flex items-start gap-2">
        <textarea
          ref={fieldRef}
          readOnly
          rows={1}
          aria-label={ariaLabel}
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className={`${controlClasses} min-w-0 flex-1 resize-none overflow-hidden font-mono text-xs [overflow-wrap:anywhere]`}
        />
        {/* Beside its first line, however many it wraps to. */}
        <Button variant="ghost" size="sm" type="button" onClick={copy} disabled={!url || !canCopy} className="shrink-0 md:not-pointer-coarse:mt-0.5">
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </>
  );
}
