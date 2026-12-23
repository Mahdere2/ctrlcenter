// Whether two values are the same whichever order their keys were set in: a
// card's height taken off and put back comes after its space (#1211), and a
// layout from the server lists them in the schema's order.
const inOrder = (_: string, v: unknown) =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
export const valueText = (v: unknown): string => JSON.stringify(v ?? null, inOrder);
export const sameValue = (a: unknown, b: unknown): boolean => valueText(a) === valueText(b);
