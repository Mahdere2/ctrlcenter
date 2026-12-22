import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { configSchema } from "@/lib/schema";
import type { PublicConfig } from "@/lib/api-auth";
import ViewAsFrame, { NotTheirs } from "./ViewAsFrame";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/admin/view-as/sam",
}));

vi.mock("./PrefsProvider", async (original) => ({
  ...(await original<typeof import("./PrefsProvider")>()),
  NoPrefsOfTheirs: ({ children }: { children: React.ReactNode }) => children,
  useLookPrefs: () => ({ surfaceIsLight: false }),
}));

const pub = {
  config: configSchema.parse({}),
  viewer: { account: { id: "sam", name: "Sam", enabled: true, role: "member", groups: [] }, isAdmin: false },
} as unknown as PublicConfig;

// #958: under View as, the Help and their account page said "Sam can't open
// this page: for them, it isn't there", which isn't so.
describe("an address under View as that it doesn't show", () => {
  it("says the Help is theirs too, and opens it as you", () => {
    render(<NotTheirs pub={pub} current="/help/getting-around" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The Help isn't shown here");
    expect(screen.getByRole("link", { name: "Open it as yourself" }).getAttribute("href")).toBe("/help/getting-around");
    expect(screen.queryByText(/can't open this page/)).toBeNull();
  });

  it("says their account page is theirs alone, with the way to their account here", () => {
    render(<NotTheirs pub={pub} current="/account" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Their account is theirs alone");
    expect(screen.getByRole("link", { name: "Their account in Accounts & groups" }).getAttribute("href")).toBe("/admin/people?edit=sam");
  });

  it("says a page that isn't theirs isn't", () => {
    render(<NotTheirs pub={pub} current="/b/garage" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Not one of theirs");
    expect(screen.getByText(/Sam can't open this page/)).toBeTruthy();
  });
});

// #1206: a visitor's pages, from the layout editor.
describe("View as a visitor", () => {
  const boards = [
    { id: "home", name: "Home", visibility: "public", layout: { sections: [] } },
    { id: "media", name: "Media", visibility: "public", layout: { sections: [] } },
    { id: "lab", name: "Lab", visibility: "private", layout: { sections: [] } },
  ];
  const visitor = { config: configSchema.parse({ boards }), viewer: null } as unknown as PublicConfig;

  it("says whose view it is, offers a visitor's boards, and goes back to the editor of the one on show", () => {
    render(
      <ViewAsFrame pub={visitor} current="/b/media">
        <p>The board</p>
      </ViewAsFrame>
    );
    const bar = screen.getByRole("region", { name: "Viewing as a visitor" });
    expect(bar.textContent).toContain("Viewing as a visitor · read-only");
    const pages = within(within(bar).getByRole("navigation", { name: "a visitor's pages" }));
    expect(pages.getByRole("link", { name: "Media" }).getAttribute("href")).toBe("/admin/view-as/~visitor/b/media");
    expect(pages.queryByRole("link", { name: "Lab" })).toBeNull();
    expect(within(bar).getByRole("link", { name: "Done" }).getAttribute("href")).toBe("/b/media?edit=1");
  });

  it("goes back to the first board's editor from their home and from any other page", () => {
    for (const current of ["/", "/weather"]) {
      const { unmount } = render(<ViewAsFrame pub={visitor} current={current}>x</ViewAsFrame>);
      expect(screen.getByRole("link", { name: "Done" }).getAttribute("href")).toBe("/b/home?edit=1");
      unmount();
    }
  });

  it("says a page they can't open isn't a visitor's, not that an account can't", () => {
    render(<NotTheirs pub={visitor} current="/b/lab" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Not a visitor's");
  });
});
