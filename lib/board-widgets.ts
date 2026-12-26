// Which boards a widget is on, for the server and the page alike. Pure.
import { boardName, type Board, type WidgetInstance } from "./schema";

// The other boards that show a widget, by name.
export function shownElsewhere(id: string, boards: readonly Board[], except: string): string[] {
  return boards
    .filter((b) => b.id !== except && b.layout.sections.some((r) => r.widget === id && !r.hidden))
    .map((b) => boardName(b));
}

// The cards a board shows that no other board does (#827): with it deleted,
// they'd be on none.
export function onlyOn(board: Board, boards: readonly Board[]): string[] {
  return board.layout.sections.filter((r) => !r.hidden && shownElsewhere(r.widget, boards, board.id).length === 0).map((r) => r.widget);
}

// The board tiles of any of these integrations.
export const tilesOfAny = (widgets: readonly WidgetInstance[], integrations: ReadonlySet<string>): Set<string> =>
  new Set(widgets.filter((w) => w.type === "integration" && integrations.has(w.integration)).map((w) => w.id));
