import { createHmac, randomBytes } from "node:crypto";
import { globalSingleton } from "./singleton";

// A feed's id on the reading page and in a browser's memory of the chips
// picked: made from its address, so it's the same feed's however its card's
// list is edited (#1237), with a secret of this process's own, so it offers
// no way to check a guess at the address (a private host, a token in it).
// A restart makes new ones, and a chip remembered from before picks nothing.
const SECRET = globalSingleton("__ctrlcenterFeedIdSecret", () => randomBytes(32));

export function feedId(address: string): string {
  return createHmac("sha256", SECRET).update(address).digest("base64url").slice(0, 16);
}
