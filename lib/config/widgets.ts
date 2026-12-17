// Widget instances (#297): the admin edits one at a time, from its editor on
// Boards & widgets (#588) or in place from the layout editor (#303); the
// whole list can still be replaced through the API.
import { randomUUID } from "node:crypto";
import {
  boardName,
  newInstance,
  widgetInstancesUpdateSchema,
  widgetInstancesUpdateSchemaFor,
  type Group,
  type WidgetInstance,
} from "../schema";
import { defaultSpanFor, type WidgetType } from "../layout";
import { allTags } from "../groups";
import { integrationLabels } from "../services/ids";
import { mutate, readConfigInternal } from "./store";

// Replace every widget instance. Layout rows naming an instance that's gone
// are left in place and skipped when the layout resolves (lib/layout.ts), so
// this never has to touch the layout and the two saves can't race.
export async function replaceWidgets(
  widgets: WidgetInstance[],
  // Ids the save removed (#396): their rows come off every board, as a
  // single removal's do (removeWidget), so no board keeps a row naming them.
  removed: string[] = []
): Promise<WidgetInstance[]> {
  return mutate((config) => {
    config.widgets = widgets;
    if (removed.length > 0) {
      const gone = new Set(removed);
      for (const board of config.boards)
        board.layout = { ...board.layout, sections: board.layout.sections.filter((r) => !gone.has(r.widget)) };
    }
    return config.widgets;
  });
}

// One instance as its editor needs it (#303): as stored, secrets included —
// the board page only ever has the redacted copy, and saving that back would
// wipe them — with what the editors offer to pick from. Admin-only callers.
export type WidgetEditContext = {
  widget: WidgetInstance;
  groups: Group[];
  tags: string[];
  integrations: { id: string; label: string }[];
  // The boards showing it (a row that isn't hidden), by name, for the
  // Remove step's confirmation (#318).
  boards: string[];
};
export async function widgetForEditing(id: string): Promise<WidgetEditContext | null> {
  const config = await readConfigInternal();
  const widget = config.widgets.find((w) => w.id === id);
  if (!widget) return null;
  const labels = integrationLabels(config.integrations);
  return {
    widget,
    groups: config.groups,
    tags: allTags(config.apps),
    integrations: config.integrations.map((i) => ({ id: i.id, label: labels[i.id] })),
    boards: config.boards
      .filter((b) => b.layout.sections.some((r) => r.widget === id && !r.hidden))
      .map(boardName),
  };
}

export class InvalidWidgetsError extends Error {}

// Save one instance, adding it when its id is new — checked against the rules
// for the whole list (caps, URL schemes), so editing one in place can't get
// past what a save of the whole list enforces. The others are left exactly as
// stored. A list already past a cap on a kind (a 2.x file upgraded with more
// feed cards than fit, #426) is held only to what's stored: an edit in place
// saves, and only adding another of that kind is refused, so the list can
// be trimmed down.
export async function saveWidget(widget: WidgetInstance): Promise<WidgetInstance> {
  return mutate((config) => {
    const exists = config.widgets.some((w) => w.id === widget.id);
    const next = exists
      ? config.widgets.map((w) => (w.id === widget.id ? widget : w))
      : [...config.widgets, widget];
    const parsed = widgetInstancesUpdateSchemaFor(config.widgets).safeParse(next);
    if (!parsed.success) throw new InvalidWidgetsError(parsed.error.issues[0]?.message ?? "Invalid widget");
    config.widgets = next;
    return widget;
  });
}

// Create a widget of a type with a fresh id (the type, then a short random
// suffix) and its defaults — the layout editor's add-widget palette (#303).
// A feed card starts with one empty URL row to type into, as in Settings.
export async function addWidget(type: WidgetType): Promise<WidgetInstance> {
  return mutate((config) => {
    let id = "";
    do id = `${type}-${randomUUID().slice(0, 8)}`;
    while (config.widgets.some((w) => w.id === id));
    const created = newInstance(type, id);
    const widget = created.type === "feed" ? { ...created, urls: [""] } : created;
    const parsed = widgetInstancesUpdateSchema.safeParse([...config.widgets, widget]);
    if (!parsed.success) throw new InvalidWidgetsError(parsed.error.issues[0]?.message ?? "Can't add that widget");
    config.widgets.push(widget);
    return widget;
  });
}

// Put a calendar on the calendar page by its address (#839), for an admin
// adding one there: a calendar is a Calendar card on a board, so the first
// such card on show that has no address yet takes it (a new install's home
// board has one waiting), and with none a new card goes at the end of the
// first board. Answers with the card and the board it's on, whose audience
// is who sees its events.
export async function addCalendarFeed(url: string): Promise<{ widget: WidgetInstance; board: { name: string; visibility: "public" | "private" } }> {
  return mutate((config) => {
    const said = (board: (typeof config.boards)[number]) => ({ name: boardName(board), visibility: board.visibility });
    for (const board of config.boards) {
      for (const row of board.layout.sections) {
        const waiting = row.hidden ? undefined : config.widgets.find((w) => w.id === row.widget);
        if (waiting?.type !== "calendar" || waiting.url.trim() !== "") continue;
        const widget = { ...waiting, url };
        const next = config.widgets.map((w) => (w.id === widget.id ? widget : w));
        const parsed = widgetInstancesUpdateSchemaFor(config.widgets).safeParse(next);
        if (!parsed.success) throw new InvalidWidgetsError(parsed.error.issues[0]?.message ?? "Invalid calendar");
        config.widgets = next;
        return { widget, board: said(board) };
      }
    }
    const board = config.boards[0];
    if (!board) throw new InvalidWidgetsError("There's no board to put the calendar on");
    let id = "";
    do id = `calendar-${randomUUID().slice(0, 8)}`;
    while (config.widgets.some((w) => w.id === id));
    const widget = { ...newInstance("calendar", id), url };
    const parsed = widgetInstancesUpdateSchemaFor(config.widgets).safeParse([...config.widgets, widget]);
    if (!parsed.success) throw new InvalidWidgetsError(parsed.error.issues[0]?.message ?? "Can't add that calendar");
    config.widgets.push(widget);
    board.layout = { ...board.layout, sections: [...board.layout.sections, { widget: id, span: defaultSpanFor("calendar") }] };
    return { widget, board: said(board) };
  });
}

// Delete one instance and its rows on every board (#318), so no board keeps
// a row naming it. False when there's no such widget.
export async function removeWidget(id: string): Promise<boolean> {
  return mutate((config) => {
    if (!config.widgets.some((w) => w.id === id)) return false;
    config.widgets = config.widgets.filter((w) => w.id !== id);
    for (const board of config.boards)
      board.layout = { ...board.layout, sections: board.layout.sections.filter((r) => r.widget !== id) };
    return true;
  });
}
