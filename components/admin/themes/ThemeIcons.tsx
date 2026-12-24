"use client";

import { useState } from "react";
import { ChipGroup } from "@/components/ChipGroup";
import { useLookPrefs } from "@/components/PrefsProvider";
import { IconFields, LookIcons } from "@/components/theme-builder/IconFields";
import { withIcons, type IconStyle } from "@/lib/icon-style";
import type { ThemePack } from "@/lib/theme";
import { Hint } from "../ui";
import type { Mode } from "./themeDraft";

// How a gallery theme draws icons (#832), both looks alike: its own way or the
// site's, said as its type settings are. As the app draws them is `{}`, which
// isn't none: that theme has standard icons on a site that has others.
//
// Its own start as the site's are now, so choosing it changes nothing by
// itself; ones it had a moment ago come back instead.
export function ThemeIcons({ pack, mode, onChange }: { pack: ThemePack; mode: Mode; onChange: (icons: IconStyle | undefined) => void }) {
  const { ownIconsFor } = useLookPrefs();
  const [had, setHad] = useState<IconStyle | null>(null);
  return (
    <>
      <ChipGroup
        label="This theme's icons"
        fit
        options={[
          { value: "same", label: "The site's own" },
          { value: "own", label: "Its own" },
        ]}
        value={pack.icons ? "own" : "same"}
        onChange={(v) => {
          if (v === "own") return onChange(pack.icons ?? had ?? ownIconsFor(mode) ?? {});
          setHad(pack.icons ?? had);
          onChange(undefined);
        }}
      />
      {pack.icons ? (
        <>
          <LookIcons icons={pack.icons} dark={pack.dark} light={pack.light} />
          <IconFields value={pack.icons} onChange={(patch) => onChange(withIcons(pack.icons, patch) ?? {})} />
          <Hint>The same in both looks.</Hint>
        </>
      ) : (
        <Hint>How apps, bookmarks and integrations are drawn. What&apos;s left as the site&apos;s own follows Site look, for everyone who picks this theme.</Hint>
      )}
    </>
  );
}
