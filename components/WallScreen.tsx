"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/lib/buttons";
import { RETURN_MS, WALL_KEY } from "@/lib/kiosk";
import { useCustomize } from "./Customize";
import { useEditMode } from "./EditMode";
import { useFavorites, useMyDashboard } from "./PrefsProvider";

// The way back to the wall screen (#819), on the board a browser last showed
// as one (Kiosk remembers it): someone who left it by holding a corner, by
// chance or to look at the board, found nothing to bring it back but the
// address retyped with ?kiosk. Said here plainly, and, where nobody is
// signed in, as on the wall tablet the Help asks for (`signedOut`), taken
// by itself after RETURN_MS with nothing touched, so a wall left on the
// board comes back without anyone knowing how. Not on a signed-in
// person's screen, where a kiosk was likely opened to try it; not while
// the board is being edited or customized, which a jump away would undo;
// and not where the page is out of sight, a tab behind others.
//
// `offered`: the apps the wall screen offers to pin, whose favorites it
// shows. With none of them pinned, how to have some is said here, where it
// can be done, rather than on the wall to the household every day (it said
// "Pin apps as favorites on this tablet to open them from here", #892):
// on a tablet with other boards' pinned too (the review of #819).
export default function WallScreen({ here, offered, signedOut }: { here: string; offered: readonly string[]; signedOut: boolean }) {
  const [wall, setWall] = useState(false);
  const { favorites, loaded } = useFavorites();
  const { hiddenApps } = useMyDashboard();
  const offers = offered.filter((id) => !hiddenApps.has(id));
  const pinned = favorites.some((id) => offers.includes(id));
  const { editing } = useEditMode();
  const { on: customizing } = useCustomize();
  const href = `${here}?kiosk`;

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of browser storage after mount
      setWall(window.localStorage.getItem(WALL_KEY) === here);
    } catch {
      // Storage refused: nothing to offer.
    }
  }, [here]);

  // Back by itself after a while untouched.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = editing || customizing;
  });
  useEffect(() => {
    if (!wall || !signedOut) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (busy.current || document.visibilityState !== "visible") wait();
        // A page load, as the link is: the kiosk sets itself up anew.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        else window.location.assign(href);
      }, RETURN_MS);
    };
    wait();
    const events = ["pointerdown", "keydown", "wheel", "scroll", "visibilitychange"] as const;
    for (const e of events) window.addEventListener(e, wait, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wait);
    };
  }, [wall, href, signedOut]);

  const forget = () => {
    try {
      window.localStorage.removeItem(WALL_KEY);
    } catch {
      // As above.
    }
    setWall(false);
  };

  if (!wall) return null;
  const minutes = Math.round(RETURN_MS / 60_000);
  return (
    <div role="region" aria-label="Wall screen" data-wall-screen className="glass-card flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-[1_1_18rem]">
        <p className="text-sm font-semibold text-ink-90">This screen is a wall screen.</p>
        <p className="mt-0.5 text-sm text-ink-60">
          {signedOut && <>It goes back to the wall screen after {minutes} minutes untouched.</>}
          {offers.length > 0 && loaded && !pinned && (
            <>
              {" "}
              To open apps from there, pin them on this screen: on a board with apps, Menu, then Customize, then each app&apos;s star.
            </>
          )}
        </p>
      </div>
      {/* A finger's 44px on a phone or a small tablet. */}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${buttonClasses("ghost")} max-md:min-h-11`} onClick={forget}>
          Forget the wall screen
        </button>
        {/* A page load, as typing the address was: the kiosk sets itself
            up from the start. */}
        <a href={href} className={`${buttonClasses("primary")} inline-flex items-center max-md:min-h-11`}>
          Back to the wall screen
        </a>
      </div>
    </div>
  );
}
