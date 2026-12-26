// A display name that hasn't reached the account yet, kept in this browser by
// account (#1052) so a reload doesn't lose it: what was typed, and the name
// it replaced, so one changed elsewhere since isn't overwritten.
export type PendingName = { name: string; from: string };
const pendingKey = (id: string) => `ctrlcenter:pending-name:${id}`;

export function readPendingName(id: string): PendingName | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(pendingKey(id)) ?? "null") as Partial<PendingName> | null;
    return p && typeof p.name === "string" && typeof p.from === "string" ? { name: p.name, from: p.from } : null;
  } catch {
    return null;
  }
}

// Whether one waits to reach an account now called `current`: not one it
// has already, its page closed before the answer came, nor one another
// change of the name has overtaken. As My account decides it (ProfileCard).
export function nameWaits(id: string, current: string): boolean {
  const p = readPendingName(id);
  return p !== null && p.from === current && p.name.trim() !== current;
}

// A send of a name is over, kept or not: whoever shows that one waits looks
// again, as My account may have been left meanwhile.
export const NAME_SETTLED = "ctrlcenter:name-settled";
export const nameSettled = (): void => void window.dispatchEvent(new Event(NAME_SETTLED));

export function keepPendingName(id: string, pending: PendingName | null): void {
  try {
    if (pending) window.localStorage.setItem(pendingKey(id), JSON.stringify(pending));
    else window.localStorage.removeItem(pendingKey(id));
  } catch {
    // Blocked storage: kept on this page only.
  }
}
