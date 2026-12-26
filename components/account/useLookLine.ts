"use client";

import { useEffect, useState } from "react";
import { useLookPrefs } from "@/components/PrefsProvider";
import { lookLabel } from "@/components/theme-builder/wornTheme";
import { readLocalPrefs } from "@/lib/account-prefs-client";
import { MODE_KEY } from "@/lib/account-prefs-keys";
import type { ThemePack } from "@/lib/theme";

// The look in a few words, beside Look in My account's list (#637): the
// theme worn in the mode it shows, by the name the builder's Theme line
// gives it, and the mode, when one was chosen here. Empty until what this
// browser holds is there.
export function useLookLine(packs: readonly ThemePack[]): string {
  const look = useLookPrefs();
  const [line, setLine] = useState("");
  useEffect(() => {
    if (!look.hydrated) return;
    // The mode the look has, not the one the builder is previewing.
    const deviceDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
    const mode = look.theme === "system" ? (deviceDark ? "dark" : "light") : look.theme;
    const label = lookLabel(look, packs, mode) ?? "your own look";
    const name = look.chosenFor(mode) ? label[0].toUpperCase() + label.slice(1) : "The site's theme";
    // Where visitors can change nothing, a mode chosen before isn't read.
    const chosen = look.visitorTheming === "none" ? undefined : readLocalPrefs()[MODE_KEY];
    const word = chosen === "light" || chosen === "dark" ? chosen : chosen === "system" ? "following the device" : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from storage after mount
    setLine(word ? `${name}, ${word}` : name);
  }, [look, packs]);
  return line;
}
