"use client";

import { useStatuses } from "./StatusProvider";
import { stateOf } from "@/lib/status-style";

// What a folded title says of the apps under it that aren't up (#1221), after
// how many there are: folded away, a tile's own mark can't be seen, and the
// board looked fine with an app down. `named`: apps are what it has just
// counted, so "7 apps · 1 down", where "1 card · 1 app down" has to say so.
// The statuses are the ones the viewer may see, and none come where nothing
// is checked.
export function useFoldedApps(ids: readonly string[], named = true): { state: "down" | "maintenance"; text: string }[] {
  const statuses = useStatuses();
  const states = [...new Set(ids)].map((id) => stateOf(statuses?.get(id)));
  const say = (state: "down" | "maintenance", words: string) => {
    const many = states.filter((s) => s === state).length;
    return many === 0 ? [] : [{ state, text: `${many} ${named ? "" : many === 1 ? "app " : "apps "}${words}` }];
  };
  return [...say("down", "down"), ...say("maintenance", "in maintenance")];
}

// Those words, each on one line.
export function FoldedApps({ said }: { said: ReturnType<typeof useFoldedApps> }) {
  return said.map(({ state, text }) => (
    <span key={state}>
      {" · "}
      <span className={`whitespace-nowrap ${state === "down" ? "font-semibold text-status-down" : ""}`}>{text}</span>
    </span>
  ));
}
