import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SaveState } from "./admin/useAutosave";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: () => {}, replace: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));

const { default: ViewAsVisitor } = await import("./ViewAsVisitor");
const { default: BoardsMenu } = await import("./BoardsMenu");
const { ConfirmProvider } = await import("./admin/Confirm");

const at = "/admin/view-as/~visitor/b/media";
beforeEach(() => router.push.mockClear());

// #1206: from the layout editor to the board as a visitor gets it.
describe("View as a visitor", () => {
  const leave = async (settles: SaveState) => {
    const { rerender } = render(<ViewAsVisitor boardId="media" save="saving" />);
    await userEvent.click(screen.getByRole("link", { name: "View as a visitor" }));
    expect(router.push).not.toHaveBeenCalled();
    screen.getByRole("link", { name: "Saving first…" });
    rerender(<ViewAsVisitor boardId="media" save={settles} />);
    screen.getByRole("link", { name: "View as a visitor" });
  };

  it("waits for a change that's still being saved, so the page has it", async () => {
    await leave("saved");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(at);
  });

  it("stays in the editor when the change couldn't be saved", async () => {
    await leave("error");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("is in the Board menu of a board open to everyone, and not of a private one", async () => {
    const boards = [
      { id: "media", name: "Media", visibility: "public" as const },
      { id: "lab", name: "Lab", visibility: "private" as const },
    ];
    for (const [id, name] of [["media", "Media"], ["lab", "Lab"]]) {
      const { unmount } = render(
        <ConfirmProvider>
          <BoardsMenu boards={boards} currentId={id} />
        </ConfirmProvider>
      );
      await userEvent.click(screen.getByRole("button", { name: `Board: ${name}` }));
      const link = screen.queryByRole("link", { name: "View as a visitor" });
      expect(link?.getAttribute("href") ?? null).toBe(id === "media" ? at : null);
      unmount();
    }
  });
});
