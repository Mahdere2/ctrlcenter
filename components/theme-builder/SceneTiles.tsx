"use client";

import type { ReactNode } from "react";
import type { SceneId } from "@/lib/theme";
import { OptionCard, OptionGrid } from "./OptionCard";
import { SCENE_ROWS } from "./sceneFamilies";
import { scenePreview } from "./scenePreview";

// What a scene's picture is painted in: the accent's two ends, and the page
// behind it unless that's the one it's shown on.
export type SceneInk = { from: string; to: string; bg?: string };

export function SceneSwatch({ id, ink, className = "h-10 w-full" }: { id: SceneId; ink: SceneInk; className?: string }) {
  // The picture is all background, which a system's high contrast takes away
  // (#1371): it keeps its colors, being what's chosen between.
  return <span className={`block overflow-hidden rounded-md ring-1 ring-fg/10 forced-color-adjust-none ${className}`} style={{ background: scenePreview(id, ink.from, ink.to, ink.bg) }} aria-hidden />;
}

// The scenes as tiles, a labelled row per family so the set can be scanned by
// kind, each row in registry order: in the theme builder's Scene tab, and in a
// site theme's editor in Admin (#1287). `id` tells one page's from another's
// and `columns` lays a row's tiles out. Each row is a Tab stop of its own;
// with `labelledBy`, the lot is one, as a list is, and `first` stands before
// the families.
export function SceneTiles({
  id,
  selected,
  onPick,
  ink,
  columns,
  labelledBy,
  first,
}: {
  id: string;
  selected: SceneId;
  onPick: (scene: SceneId) => void;
  ink: SceneInk;
  columns: string;
  labelledBy?: string;
  first?: ReactNode;
}) {
  const rows = SCENE_ROWS.map((row) => {
    const labelId = `${id}-family-${row.id}`;
    const tiles = row.scenes.map((s) => (
      <OptionCard key={s.id} selected={selected === s.id} onClick={() => onPick(s.id)} name={s.name} desc={s.description} title={s.description} badge={s.still ? "Still" : undefined}>
        <SceneSwatch id={s.id} ink={ink} />
      </OptionCard>
    ));
    return (
      <div key={row.id} className="space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span id={labelId} className="text-xs font-medium text-ink-70">
            {row.name}
          </span>
          <span className="text-xs text-ink-40 md:text-[length:calc(11px*var(--text-grow))]">{row.description}</span>
        </div>
        {labelledBy ? (
          <div role="group" aria-labelledby={labelId} className={columns}>
            {tiles}
          </div>
        ) : (
          <OptionGrid labelledBy={labelId} className={columns}>
            {tiles}
          </OptionGrid>
        )}
      </div>
    );
  });
  if (!labelledBy) return rows;
  return (
    <OptionGrid labelledBy={labelledBy} className="space-y-4">
      {first}
      {rows}
    </OptionGrid>
  );
}
