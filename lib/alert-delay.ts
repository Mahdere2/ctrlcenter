import { checkMinutes } from "./schema";

// How long an app can be down before an alert goes out (#1144), worked out
// from the settings that decide it, for the forms that hold them: somebody
// setting Retries or Confirmations wants to know when they'd hear.

type Check = { checkType?: string; interval?: number; timeout?: number; retries?: number };
type Site = { interval: number; confirmations: number };

// The least and the most minutes. It takes `confirmations` failed checks in
// a row, and the first comes up to an interval after the app went down. A
// check that waits out every try takes a while itself, and holds up the next
// (lib/status-poller.ts). A push check is failing from a minute after its
// job was due.
export function alertDelay(app: Check, site: Site): { least: number; most: number } {
  const every = checkMinutes(app, site.interval);
  const more = site.confirmations - 1;
  if (app.checkType === "push") return { least: 1 + more * every, most: 1 + (more + 1) * every };
  // Every try timing out, with the second's pause before each retry.
  const retries = app.retries ?? 0;
  const check = ((1 + retries) * (app.timeout ?? 5) + retries) / 60;
  // The poller looks each minute, and passes over a look that finds the last
  // checks still under way: one a minute long is, at the next.
  const most = every + more * Math.max(every, Math.floor(check) + 1) + check;
  return { least: more * every, most: Math.max(1, Math.round(most)) };
}

// The same in words: "up to 5 minutes", "5 to 10 minutes", "1 to 2 hours".
export function delayWords({ least, most }: { least: number; most: number }): string {
  const hours = least % 60 === 0 && most % 60 === 0;
  const [from, to] = hours ? [least / 60, most / 60] : [least, most];
  const unit = `${hours ? "hour" : "minute"}${to === 1 ? "" : "s"}`;
  return from === 0 ? `up to ${to} ${unit}` : `${from} to ${to} ${unit}`;
}

// What has to fail first: "2 checks in a row have to fail, all 3 tries of
// each". Retries are tries within a check, and Confirmations count whole
// checks, so the two multiply (#966).
export function failuresNeeded(app: Check, confirmations: number): string {
  const tries = app.checkType === "push" ? 1 : 1 + (app.retries ?? 0);
  const one = confirmations === 1;
  const checks = one ? "one check has to fail" : `${confirmations} checks in a row have to fail`;
  if (tries === 1) return checks;
  return `${checks}, ${tries === 2 ? "both" : `all ${tries}`} tries of ${one ? "it" : "each"}`;
}
