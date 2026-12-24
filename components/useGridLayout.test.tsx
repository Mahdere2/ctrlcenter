import { useLayoutEffect, useRef } from "react";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PackFirst, useGridLayout } from "./useGridLayout";

// What each card finds of its own place as it's drawn: its toolbar, and the
// page that scrolls along with it, measure it then.
const seen: string[] = [];
function Card({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    seen.push(`${id}@${ref.current!.style.gridColumnStart}`);
  });
  return <div ref={ref} id={id} />;
}
function Board({ order, signature = "" }: { order: string; signature?: string }) {
  const grid = useRef<HTMLDivElement>(null);
  useGridLayout(grid, 32, signature);
  return (
    <div ref={grid}>
      <PackFirst grid={grid} gap={32} drawn={`${signature}|${order}`} linear={false} />
      {[...order].map((id) => (
        <Card key={id} id={id} />
      ))}
    </div>
  );
}

let passes = 0;
beforeEach(() => {
  seen.length = passes = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("getComputedStyle", () => ({ order: "0", gridColumnEnd: "span 12", display: "block" }));
  Element.prototype.getBoundingClientRect = function (this: Element) {
    // The grid's own is read once a pass.
    if (this.children.length > 0) passes++;
    return { height: 100 } as DOMRect;
  };
});
afterEach(() => vi.unstubAllGlobals());

describe("useGridLayout", () => {
  it("has a card's new place before anything on it measures it", () => {
    const { rerender } = render(<Board order="abc" />);
    seen.length = 0;
    // A drag's preview: only the order changes.
    rerender(<Board order="bac" />);
    expect(seen).toEqual(["b@1", "a@13", "c@1"]);
  });

  it("lays out once for a change, not once for each part of it", () => {
    const { rerender } = render(<Board order="ab" />);
    passes = 0;
    rerender(<Board order="ab" signature="taller" />);
    expect(passes).toBe(1);
  });
});
