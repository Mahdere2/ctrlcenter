// How an app's status shows (#833), on the boards and on the Status page.
import { z } from "zod";
import { BOARD_STATUS_STYLES, PAGE_STATUS_STYLES } from "../status-style";

export const statusStyleSchema = z.object({
  boards: z.enum(BOARD_STATUS_STYLES).catch("dot").default("dot"),
  page: z.enum(PAGE_STATUS_STYLES).catch("dot").default("dot"),
});
export type StatusStyle = z.infer<typeof statusStyleSchema>;
