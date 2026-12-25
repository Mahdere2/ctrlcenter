import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";

// The surface is dark, so a slug with a light variant asks for that first.
vi.mock("./PrefsProvider", () => ({ useLookPrefs: () => ({ surfaceIsLight: false }) }));
vi.mock("@/lib/icons", async (original) => ({
  ...(await original<typeof import("@/lib/icons")>()),
  loadIconMetadata: () =>
    Promise.resolve({
      synology: { colors: { light: "synology-light" }, faint: "dark" },
      radarr: { faint: "dark" },
      rclone: { faint: "light" },
    }),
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

describe("an icon that hardly shows on the page's cards (#1328)", () => {
  const faint = async (icon: string) => {
    const { container } = render(<Icon icon={icon} name="app" />);
    await act(async () => {});
    return container.querySelector("img")!;
  };

  it("is marked, for the stylesheet to draw an edge around it", async () => {
    expect((await faint("radarr")).dataset.faint).toBeDefined();
    // Lost on a light page, and this one is dark.
    expect((await faint("rclone")).dataset.faint).toBeUndefined();
    expect((await faint("plex")).dataset.faint).toBeUndefined();
    expect((await faint("/api/icons/radarr.png")).dataset.faint).toBeUndefined();
  });

  it("is marked by the file it's drawn from: the pale one isn't, and the base in its place is", async () => {
    const img = await faint("synology");
    expect(img.getAttribute("src")).toMatch(/\/synology-light$/);
    expect(img.dataset.faint).toBeUndefined();
    fireEvent.error(img);
    expect(img.getAttribute("src")).toMatch(/\/synology$/);
    expect(img.dataset.faint).toBeDefined();
  });
});
