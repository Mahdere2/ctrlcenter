import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SCENE_ROWS } from "@/components/theme-builder/sceneFamilies";
import { SCENES, THEME_PACKS, type SceneId } from "@/lib/theme";
import { SceneField } from "./SceneField";

const picked = vi.fn();
function Field({ start = "aurora", mode = "dark" }: { start?: SceneId; mode?: "dark" | "light" }) {
  const [scene, setScene] = useState<SceneId>(start);
  return (
    <SceneField
      value={scene}
      colors={THEME_PACKS[0][mode]}
      mode={mode}
      onPick={(s) => {
        picked(s);
        setScene(s);
      }}
    />
  );
}
const field = () => screen.getByRole("button", { name: /^Scene / });
const tiles = () => [...document.querySelectorAll<HTMLElement>("[data-rove-item]")];
const at = () => document.activeElement?.textContent;

// #1287: a list of 29 names, with nothing to say what "Prisms" is.
describe("a site theme's scene", () => {
  it("is picked from the builder's tiles, by kind, each with what it is", async () => {
    const user = userEvent.setup();
    render(<Field />);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(tiles()).toHaveLength(0);
    await user.click(field());
    // Every scene, and none.
    expect(tiles()).toHaveLength(SCENES.length);
    for (const row of SCENE_ROWS) expect(within(screen.getByRole("group", { name: row.name })).getAllByRole("button")).toHaveLength(row.scenes.length);
    const vellum = screen.getByRole("button", { name: /^Vellum/ });
    expect(vellum.textContent).toContain("A sheet of paper");
    expect(vellum.textContent).toContain("Still");
    expect(screen.getByRole("button", { name: /^Aurora/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(vellum);
    expect(picked).toHaveBeenLastCalledWith("vellum");
    expect(vellum.getAttribute("aria-pressed")).toBe("true");
    expect(field().textContent).toBe("Scene Vellum (still)");
    // They stay, to try another; none is the first of them.
    await user.click(tiles()[0]);
    expect(picked).toHaveBeenLastCalledWith("none");
    expect(field().textContent).toBe("Scene None");
  });

  it("does with the keyboard what the list did", async () => {
    const user = userEvent.setup();
    render(<Field start="petals" />);
    picked.mockClear();
    await user.tab();
    expect(document.activeElement).toBe(field());
    // The arrow opens it at the one in use; all of it is one Tab stop.
    await user.keyboard("{ArrowDown}");
    expect(at()).toMatch(/^Petals/);
    expect(tiles().filter((t) => t.tabIndex === 0)).toHaveLength(1);
    // By its name: one letter goes to the next that starts with it, more to
    // the one meant.
    await user.keyboard("t");
    expect(at()).toMatch(/^Topography/);
    await new Promise((r) => setTimeout(r, 750));
    await user.keyboard("t");
    expect(at()).toMatch(/^Traces/);
    await new Promise((r) => setTimeout(r, 750));
    await user.keyboard("pea");
    expect(at()).toMatch(/^Peaks/);
    // Only moved to, until Enter.
    expect(picked).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(picked).toHaveBeenCalledExactlyOnceWith("peaks");
    await user.keyboard("{Escape}");
    expect(tiles()).toHaveLength(0);
    expect(document.activeElement).toBe(field());
    // From the closed field too.
    await new Promise((r) => setTimeout(r, 750));
    await user.keyboard("w");
    expect(at()).toMatch(/^Waves/);
  });

  // The editor closes on Escape as well: only once the tiles have.
  it("keeps Escape for the tiles while they're open", async () => {
    const user = userEvent.setup();
    const outer = vi.fn();
    render(
      <div onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && outer()}>
        <Field />
      </div>
    );
    await user.click(field());
    await user.keyboard("{Escape}");
    expect(outer).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(outer).toHaveBeenCalledOnce();
  });

  it("is painted in the colors of the look it's for", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Field mode="light" />);
    await user.click(field());
    const none = tiles()[0].querySelector<HTMLElement>("[aria-hidden]")!;
    const light = none.getAttribute("style");
    unmount();
    render(<Field />);
    await user.click(field());
    expect(tiles()[0].querySelector<HTMLElement>("[aria-hidden]")!.getAttribute("style")).not.toBe(light);
    expect(light).not.toContain("var(--background)");
    // And with the system's high contrast on, which left it blank (#1371).
    expect(none.className).toContain("forced-color-adjust-none");
  });
});
