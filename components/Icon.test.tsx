import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";

// The surface is dark, so a slug with a light variant asks for that first.
vi.mock("./PrefsProvider", () => ({ useLookPrefs: () => ({ surfaceIsLight: false }) }));
vi.mock("@/lib/icons", async (original) => ({
  ...(await original<typeof import("@/lib/icons")>()),
  loadIconMetadata: () => Promise.resolve({ synology: { colors: { light: "synology-light" } } }),
}));

import Icon from "./Icon";

// jsdom loads no images: decode() never settles, so a failure comes as the
// <img>'s error event.
HTMLImageElement.prototype.decode = () => new Promise(() => {});

const src = (c: HTMLElement) => c.querySelector("img")?.getAttribute("src") ?? null;

describe("an icon whose variant the CDN refuses (#1093)", () => {
  it("falls back to the base icon, and only then to its letter", async () => {
    const onMissing = vi.fn();
    const { container } = render(<Icon icon="synology" name="NAS" onMissing={onMissing} />);
    await act(async () => {});
    expect(src(container)).toMatch(/\/synology-light$/);

    fireEvent.error(container.querySelector("img")!);
    expect(src(container)).toMatch(/\/synology$/);
    expect(onMissing).not.toHaveBeenCalled();

    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("N");
    expect(onMissing).toHaveBeenCalledTimes(1);
  });

  it("shows the letter at once for an icon with no variant", async () => {
    const onMissing = vi.fn();
    const { container } = render(<Icon icon="nothing-here" name="app" onMissing={onMissing} />);
    await act(async () => {});
    fireEvent.error(container.querySelector("img")!);
    expect(container.textContent).toBe("A");
    expect(onMissing).toHaveBeenCalledTimes(1);
  });
});
