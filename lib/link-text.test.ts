import { describe, expect, it } from "vitest";
import { linkParts } from "./link-text";

const links = (text: string) => linkParts(text).flatMap((p) => p.href ?? []);

describe("the addresses in an event's notes (#1150)", () => {
  it("links each, and keeps the words around it", () => {
    expect(linkParts("Join: https://meet.example/a?b=1. Bring tea")).toEqual([
      { text: "Join: " },
      { text: "https://meet.example/a?b=1", href: "https://meet.example/a?b=1" },
      { text: ". Bring tea" },
    ]);
    expect(linkParts("Bring tea")).toEqual([{ text: "Bring tea" }]);
    expect(linkParts("")).toEqual([]);
  });
  it("leaves a sentence's brackets out, and an address's own in", () => {
    expect(links("the form (https://a.example/form).")).toEqual(["https://a.example/form"]);
    expect(links("https://a.example/Moon_(film)")).toEqual(["https://a.example/Moon_(film)"]);
    expect(links("<https://a.example/x>")).toEqual(["https://a.example/x"]);
  });
  it("ends at the quotes and dashes a word processor puts against it", () => {
    for (const text of ["“https://a.example/x”", "«https://a.example/x»", "‘https://a.example/x’", "https://a.example/x’s", "https://a.example/x—bring tea", "https://a.example/x。", "`https://a.example/x`", "https://a.example/x\u200b"]) {
      expect(links(text), text).toEqual(["https://a.example/x"]);
    }
  });
  it("links nothing but the web, and no address that was cut", () => {
    expect(links("javascript:alert(1) ftp://a.example mailto:a@a.example https://")).toEqual([]);
    expect(links("https://a.example/very-lo…")).toEqual([]);
  });
});
