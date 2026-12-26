"use client";

import { useEffect, useState } from "react";
import { useAccountSyncStatus } from "@/components/PrefsProvider";
import { waitsForSignIn } from "@/lib/account-prefs-client";

// A change made here that hasn't reached the account (#1043): it couldn't
// be sent yet, or the session it was made in is over; or one it didn't
// keep, another device's having got there first, until My account has shown
// which (#1110). Pinning a favorite offline said nothing outside My account.
// A quiet mark on the avatar, wherever the change was made, in words for a
// screen reader (`words`), as a tooltip (`tip`), and beside My account in
// the menu (`note`, #1102); My account says what and where.
export type AccountMark = { words: string; tip: string; note: string };

export const UNSAVED_WORDS = ", a change not saved to your account yet";
const UNSAVED: AccountMark = { words: UNSAVED_WORDS, tip: "A change isn't saved to your account yet", note: "Not saved yet" };
const SIGNED_OUT: AccountMark = { words: ", signed out here, with a change not saved to your account yet", tip: "You've been signed out here: sign in again to save a change", note: "Signed out" };
const NOT_KEPT: AccountMark = { words: ", a change made here wasn't kept", tip: "Another device's change was kept over one made here", note: "Change not kept" };

export function useAccountMark(): AccountMark | null {
  const { state, replaced, replacedSeen, nameUnsent } = useAccountSyncStatus();
  if (state === "signed-out") return SIGNED_OUT;
  if (state === "unsent" || nameUnsent) return UNSAVED;
  return replaced !== null && !replacedSeen ? NOT_KEPT : null;
}

// Signed out, a change made while signed in still waits here (#1102): the
// page became a visitor's with nothing saying so. Read after the page is
// drawn, from this browser.
export const WAITS_NOTE = "Change waiting";
export const WAITS_WORDS = ", to save a change waiting here";
export function useWaitsForSignIn(signedOut: boolean): boolean {
  const [waits, setWaits] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from storage after mount
    setWaits(signedOut && waitsForSignIn());
  }, [signedOut]);
  return waits;
}

// A ring around the avatar, so its initials stay readable (#1102): a dot at
// its foot covered part of the first.
export function UnsavedMark({ on }: { on: boolean }) {
  if (!on) return null;
  return <span aria-hidden data-unsaved className="absolute -inset-[3px] rounded-full border-2 border-status-warning-mark" />;
}
