import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { boardSchema, integrationSchema, newInstance, settingsSchema, statusAnnouncementSchema, type InstanceOf } from "@/lib/schema";
import { useSettingsDraft } from "./useSettingsDraft";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// A feed card's URL rows as Boards & widgets opens them: half-typed blank
// rows saved earlier are trimmed, and a card with none left keeps one to
// type into, as it had when it was added (#951).
describe("a feed card's URL rows in the draft", () => {
  const draft = (...urls: string[][]) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const widgets = urls.map((u, i) => ({ ...newInstance("feed", `feed-${i}`), urls: u }));
    const { result } = renderHook(() => useSettingsDraft(settingsSchema.parse({}), widgets, [], [], []));
    return result.current.widgets.map((w) => (w as InstanceOf<"feed">).urls);
  };

  it("trims blank rows, and keeps a box to type into when none are left", () => {
    expect(draft(["", "https://news.example/rss", " "], [""], [])).toEqual([["https://news.example/rss"], [""], [""]]);
  });
});

// Something stored by its own editor, as the pause of the last such change
// ends and before the page is drawn again: the save that was waiting held the
// list without it, and took it away again (#1336).
type Draft = ReturnType<typeof useSettingsDraft>;
describe("a change stored as a save is about to go out", () => {
  const service = (id: string) => integrationSchema.parse({ id, type: "portainer", name: id, url: "https://p.lan" });
  const board = (id: string) => boardSchema.parse({ id, name: id });

  it.each([
    ["an integration", (d: Draft, id: string) => d.adoptIntegrations((list) => [...list, service(id)]), (d: Draft) => d.integrations.map((i) => i.id)],
    ["a board", (d: Draft, id: string) => d.adoptBoards((list) => [...list, board(id)]), (d: Draft) => d.boards.map((b) => b.id)],
    ["a setting", (d: Draft, id: string) => d.storeSettings((s) => ({ ...s, statusAnnouncements: [...s.statusAnnouncements, statusAnnouncementSchema.parse({ id })] })), (d: Draft) => d.settings.statusAnnouncements.map((a) => a.id)],
  ])("keeps %s", async (what, store, held) => {
    vi.useFakeTimers();
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => (sent.push(String(init?.body)), Response.json({}))));
    const { result } = renderHook(() => useSettingsDraft(settingsSchema.parse({}), [], [], [], []));
    await act(async () => void (await store(result.current, "one")));
    await act(async () => {
      // Stored, not drawn yet, and the pause after the first one ends.
      await store(result.current, "two");
      await vi.advanceTimersByTimeAsync(600);
    });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(held(result.current)).toEqual(["one", "two"]);
    // Nothing goes out but what storing a setting sends itself.
    expect(sent.map((body) => [body.includes("one"), body.includes("two")])).toEqual(what === "a setting" ? [[true, false], [true, true]] : []);
  });
});
