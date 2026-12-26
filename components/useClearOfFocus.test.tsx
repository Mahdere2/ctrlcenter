import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { useRef } from "react";
import { useClearOfFocus } from "./useClearOfFocus";

afterEach(() => vi.restoreAllMocks());

function Bar({ height, lifts, unseen, gaveWay = false }: { height: number; lifts?: boolean; unseen?: boolean; gaveWay?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useClearOfFocus(ref, true, lifts, gaveWay);
  return <div ref={ref} data-height={height} style={{ position: gaveWay ? "static" : "sticky", ...(unseen ? { visibility: "hidden" } : {}) }} />;
}

// My account has a saving line per section, and only the open one is drawn:
// the others, of no height, said last that there was nothing to stand on, and
// the theme editor's Undo was under the one in sight (#937).
describe("the lines that stick to the foot of the screen", () => {
  it("lifts the others by the one in sight, and lets go with it", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 100, Number(this.dataset.height ?? 0));
    });
    const root = document.documentElement.style;
    const { rerender } = render(
      <>
        <Bar key="open" height={56} lifts />
        <Bar key="shut" height={0} lifts />
        <Bar key="strip" height={51} />
      </>
    );
    expect(root.getPropertyValue("--stuck-line")).toBe("56px");
    expect(root.getPropertyValue("scroll-padding-bottom")).toBe("64px");
    // One that only keeps the room for a phone's strip (#1347).
    rerender(
      <>
        <Bar key="room" height={56} lifts unseen />
        <Bar key="strip" height={51} />
      </>
    );
    expect(root.getPropertyValue("--stuck-line")).toBe("");
    // One that's given way to another, and is where the page has it (#1371).
    rerender(
      <>
        <Bar key="room" height={56} lifts gaveWay />
        <Bar key="strip" height={51} />
      </>
    );
    expect([root.getPropertyValue("--stuck-line"), root.getPropertyValue("scroll-padding-bottom")]).toEqual(["", "59px"]);
    rerender(
      <>
        <Bar key="room" height={56} lifts />
        <Bar key="strip" height={51} />
      </>
    );
    expect(root.getPropertyValue("--stuck-line")).toBe("56px");
    rerender(<Bar key="strip" height={51} />);
    expect(root.getPropertyValue("--stuck-line")).toBe("");
    expect(root.getPropertyValue("scroll-padding-bottom")).toBe("59px");
    rerender(<></>);
    expect(root.getPropertyValue("scroll-padding-bottom")).toBe("");
  });
});
