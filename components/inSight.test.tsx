import { afterEach, describe, expect, it, vi } from "vitest";
import { bringIntoSight } from "./inSight";

afterEach(() => {
  document.body.replaceChildren();
});

describe("bringIntoSight", () => {
  // #1355: the bar at the foot covered what the keys do, under the card.
  it("keeps the card's key hint clear of the editor's bar, where that shows", () => {
    document.body.innerHTML = `<div data-widget-id="a"><span data-key-hint></span></div><div data-editor-bar></div>`;
    const card = document.querySelector<HTMLElement>("[data-widget-id]")!;
    const hint = document.querySelector<HTMLElement>("[data-key-hint]")!;
    card.scrollIntoView = vi.fn();
    document.querySelector("[data-editor-bar]")!.getBoundingClientRect = () => ({ top: window.innerHeight - 100 }) as DOMRect;
    bringIntoSight(card);
    expect(card.style.scrollMarginBottom).toBe("116px");
    Object.defineProperty(hint, "offsetHeight", { value: 24 });
    bringIntoSight(card);
    expect(card.style.scrollMarginBottom).toBe("140px");
  });
});
