import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { useEscapeAround } from "./useEscapeAround";

function Editor({ onEscape }: { onEscape: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useEscapeAround(ref, onEscape);
  return <section ref={ref}>An editor</section>;
}

// My account keeps its sections in the page and shows one at a time: Escape
// in another closed the theme editor left open in Look, unseen (#1353).
describe("Escape around an editor", () => {
  it("is the editor's only while it's in sight", () => {
    const close = vi.fn();
    const page = (hidden: boolean) => (
      <main>
        <div hidden={hidden}>
          <Editor onEscape={close} />
        </div>
        <button>Elsewhere</button>
      </main>
    );
    const { rerender } = render(page(true));
    const press = () => fireEvent.keyDown(screen.getByRole("button"), { key: "Escape" });
    // Left for whatever else would answer it, too.
    expect(press()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    rerender(page(false));
    expect(press()).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
