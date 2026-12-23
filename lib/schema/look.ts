// A card's own look (#831): what one card sets apart from the theme, whichever
// board it's on. Each part left out is as the theme has it. Whether its
// heading shows isn't here: that's the board's row to say (`hideLabel`).
//
// A part that isn't one of its choices reads as the theme's, by itself, so a
// typo never costs the card; Overview names it (lib/config/unread.ts).
import { z } from "zod";
import { GROUP_COLORS } from "./groups";

export const CARD_FILLS = ["solid", "glass", "none"] as const;
export const CARD_BORDERS = ["none"] as const;
export const CARD_TITLES = ["small", "large"] as const;

export const cardLookSchema = z.object({
  fill: z.enum(CARD_FILLS).optional().catch(undefined),
  border: z.enum(CARD_BORDERS).optional().catch(undefined),
  // The colors a group takes (#316), each of which reads as text on a card,
  // in dark and light.
  accent: z.enum(GROUP_COLORS).optional().catch(undefined),
  title: z.enum(CARD_TITLES).optional().catch(undefined),
});
export type CardLook = z.infer<typeof cardLookSchema>;

// `look` with only the parts it sets; undefined when it sets none, so a card
// put back to the theme has nothing left in the file.
export function setLook(look: CardLook | undefined): CardLook | undefined {
  const parts = Object.entries(look ?? {}).filter(([, v]) => v !== undefined);
  return parts.length > 0 ? (Object.fromEntries(parts) as CardLook) : undefined;
}
