import { describe, expect, it } from "vitest";
import { forgetRead, parseRead, READ_KEEP, readingItems, readingKey, rememberRead } from "./reading";
import type { Feed } from "./feed";

const H = 3_600_000;
const feed = (title: string, items: Feed["items"]): Feed => ({ title, items });
const pic = (widget: string, image: string) => `/pic/${widget}/${image}`;

describe("readingItems (#841)", () => {
  it("puts every widget's stories together, newest first, each with its widget", () => {
    const { items } = readingItems(
      [
        { id: "news", title: "", feed: feed("Local news", [{ title: "n1", url: "https://n/1", publishedAt: 10 * H }, { title: "n2", url: "https://n/2", publishedAt: 4 * H }]) },
        { id: "rel", title: "Releases", feed: feed("R", [{ title: "r1", url: "https://r/1", publishedAt: 7 * H, summary: "s", image: "https://img/r1.png" }]) },
      ],
      pic
    );
    expect(items.map((i) => [i.title, i.feeds])).toEqual([
      ["n1", ["news"]],
      ["r1", ["rel"]],
      ["n2", ["news"]],
    ]);
    expect(items[1]).toMatchObject({ summary: "s", picture: "/pic/rel/https://img/r1.png", at: 7 * H });
    expect("picture" in items[0]).toBe(false);
  });

  it("names each feed as its card does, and says which couldn't be read or are late", () => {
    const { feeds } = readingItems(
      [
        { id: "a", title: "  ", feed: feed("Own title", [{ title: "x", url: "", publishedAt: null }]) },
        { id: "b", title: "Mine", feed: null },
        { id: "c", title: "", feed: "late" },
        { id: "d", title: "", feed: feed("", []) },
      ],
      pic
    );
    expect(feeds).toEqual([
      { id: "a", name: "Own title", state: "ok" },
      { id: "b", name: "Mine", state: "unreadable" },
      { id: "c", name: "Feed", state: "late" },
      { id: "d", name: "Feed", state: "empty" },
    ]);
  });

  it("lists a story two widgets carry once, with both", () => {
    const story = { title: "same", url: "https://same", publishedAt: 5 * H };
    const { items } = readingItems(
      [
        { id: "a", title: "", feed: feed("A", [story]) },
        { id: "b", title: "", feed: feed("B", [story, { title: "other", url: "https://o", publishedAt: H }]) },
      ],
      pic
    );
    expect(items.map((i) => [i.title, i.feeds])).toEqual([
      ["same", ["a", "b"]],
      ["other", ["b"]],
    ]);
  });

  it("keeps an undated story beside its neighbours, and an undated feed below the dated ones", () => {
    const { items } = readingItems(
      [
        { id: "a", title: "", feed: feed("A", [{ title: "a1", url: "https://a/1", publishedAt: 9 * H }, { title: "a-undated", url: "https://a/2", publishedAt: null }, { title: "a3", url: "https://a/3", publishedAt: 2 * H }]) },
        { id: "b", title: "", feed: feed("B", [{ title: "b1", url: "https://b/1", publishedAt: 5 * H }]) },
        { id: "c", title: "", feed: feed("C", [{ title: "never", url: "https://c/1", publishedAt: null }]) },
      ],
      pic
    );
    expect(items.map((i) => i.title)).toEqual(["a1", "a-undated", "b1", "a3", "never"]);
  });

  it("keys a story by its link, or by its title and time without one", () => {
    expect(readingKey({ url: "https://x", title: "t", publishedAt: 1 })).toBe("https://x");
    expect(readingKey({ url: "", title: "t", publishedAt: 1 })).toBe("t|1");
    expect(readingKey({ url: "", title: "t", publishedAt: null })).toBe("t|");
  });
});

describe("what's read, on the device", () => {
  it("remembers and forgets, newest last, and keeps at most READ_KEEP", () => {
    expect(rememberRead(["a", "b"], ["a", "c"])).toEqual(["b", "a", "c"]);
    expect(forgetRead(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
    const many = Array.from({ length: READ_KEEP }, (_, i) => `k${i}`);
    const after = rememberRead(many, ["new"]);
    expect(after).toHaveLength(READ_KEEP);
    expect(after.at(-1)).toBe("new");
    expect(after[0]).toBe("k1");
  });

  it("reads back only a list of strings", () => {
    expect(parseRead(null)).toEqual([]);
    expect(parseRead("not json")).toEqual([]);
    expect(parseRead('{"a":1}')).toEqual([]);
    expect(parseRead('["a",2,"b"]')).toEqual(["a", "b"]);
  });
});
