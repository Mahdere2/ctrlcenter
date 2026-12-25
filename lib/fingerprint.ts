// A short fingerprint of a value, to know it again without keeping it twice.
// Not a secret's: a short value can be guessed from it.
export function fingerprint(v: string | null): string {
  if (v === null) return "null";
  let h = 5381;
  for (let i = 0; i < v.length; i++) h = ((h << 5) + h + v.charCodeAt(i)) | 0;
  return `${v.length}:${(h >>> 0).toString(36)}`;
}
