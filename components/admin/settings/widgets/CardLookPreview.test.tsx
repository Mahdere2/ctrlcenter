import { render, screen } from "@testing-library/react";
import { scenePreview } from "@/components/theme-builder/scenePreview";
import { describe, expect, it, vi } from "vitest";
import type { WidgetInstance } from "@/lib/schema";
import CardLookPreview from "./CardLookPreview";

const look = vi.hoisted(() => ({ resolvedMode: "dark", surfaceIsLight: false, sceneFor: (mode: string) => (mode === "dark" ? "grid" : "wash") }));
vi.mock("@/components/PrefsProvider", () => ({ useLookPrefs: () => look }));
vi.mock("@/components/theme-builder/scenePreview", () => ({ scenePreview: vi.fn(() => "none") }));

const clock = { id: "clock", type: "clock" } as WidgetInstance;

describe("CardLookPreview (#1324)", () => {
  // A light look may have a dark page and a dark one a pale page: what's
  // behind the card goes by the mode, as it does on a board.
  it("has the backdrop of the mode in use, whatever the page's color", () => {
    look.resolvedMode = "light";
    look.surfaceIsLight = false;
    const { unmount } = render(<CardLookPreview w={clock} />);
    expect(vi.mocked(scenePreview).mock.lastCall?.[0]).toBe("wash");
    // The page's own wallpaper layer is under it, so the scene lets it by.
    expect(screen.getByTestId("look-preview").querySelector(".wallpaper-layer.in-picture")).not.toBeNull();
    expect(vi.mocked(scenePreview).mock.lastCall?.[3]).toBe("transparent");
    unmount();
    look.resolvedMode = "dark";
    look.surfaceIsLight = true;
    render(<CardLookPreview w={clock} />);
    expect(vi.mocked(scenePreview).mock.lastCall?.[0]).toBe("grid");
    // How strong it's drawn goes by the page's color.
    expect(vi.mocked(scenePreview).mock.lastCall?.[1]).toContain("28%");
  });
});
