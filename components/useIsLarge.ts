import { useSyncExternalStore } from "react";

// Whether the large-screen layout is in effect (lg+): spans apply and cells
// sit side by side. Below it the board is one column, in the phone's own
// order where it has one (#828).
export const LARGE_QUERY = "(min-width: 1024px)";
// Below md: a phone in hand, not a tablet held upright.
const PHONE_QUERY = "(max-width: 767.98px)";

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
