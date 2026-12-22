"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { VISITOR_ID, viewAsHref } from "@/lib/what-they-see";
import { buttonClasses } from "@/lib/buttons";
import type { SaveState } from "./admin/useAutosave";

// From the layout editor to its board as someone who isn't signed in gets it
// (#1206), with View as. A change still being saved is saved first, or the
// page would show the board from before it; one that couldn't be keeps the
// editor open, where its error is.
export default function ViewAsVisitor({ boardId, save }: { boardId: string; save: SaveState }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const href = viewAsHref(VISITOR_ID, `/b/${encodeURIComponent(boardId)}`);
  const go = leaving && save !== "saving";
  useEffect(() => {
    if (!go) return;
    // Once, when the save it waited for has settled.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLeaving(false);
    if (save !== "error") router.push(href);
  }, [go, save, router, href]);
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={(e) => {
        // A new tab is the browser's to open.
        if (save !== "saving" || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        setLeaving(true);
      }}
      className={`${buttonClasses("ghost", "sm")} inline-flex shrink-0 items-center self-start whitespace-nowrap`}
    >
      {leaving ? "Saving first…" : "View as a visitor"}
    </Link>
  );
}
