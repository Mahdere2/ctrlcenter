import { useSyncExternalStore } from "react";

// In rem, as the stylesheet's lg: and md: are: with the browser's own text
// size set larger, both change over at a wider window, together. In pixels,
// the script placed cards in 24 columns where the stylesheet had one.

// Whether the large-screen layout is in effect (lg+): spans apply and cells
// sit side by side. Below it the board is one column, in the phone's own
// order where it has one (#828).
export const LARGE_QUERY = "(min-width: 64rem)";
// Below md: a phone in hand, not a tablet held upright.
const PHONE_QUERY = "(max-width: 47.99875rem)";

function useQuery(query: string, server: boolean, without: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia?.(query);
      mq?.addEventListener("change", onChange);
      return () => mq?.removeEventListener("change", onChange);
    },
    () => now(query, without),
    () => server
  );
}
const now = (query: string, without: boolean): boolean => window.matchMedia?.(query).matches ?? without;

// `server`: what the server's page, which can't know, is drawn for.
export const useIsLarge = (server = true): boolean => useQuery(LARGE_QUERY, server, true);
export const useIsPhone = (): boolean => useQuery(PHONE_QUERY, false, false);
// The same, asked once.
export const isLargeNow = (): boolean => now(LARGE_QUERY, true);
export const isPhoneNow = (): boolean => now(PHONE_QUERY, false);
