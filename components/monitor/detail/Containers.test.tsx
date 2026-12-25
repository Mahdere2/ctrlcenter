import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Containers, { CONTAINERS_SHOWN, type ListedContainer } from "./Containers";

// A page's list of containers (#1138), as Docker, Portainer and Unraid
// show it.

const box = (name: string, over: Partial<ListedContainer> = {}): ListedContainer => ({
  id: `id-${name}`,
  name,
  state: "running",
  status: "Up 3 days",
  health: "ok",
  ...over,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => box(`app-${String(i + 1).padStart(3, "0")}`));
const idle = { busy: new Set<string>(), error: null, failed: null, done: null };
const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);

describe("Containers", () => {
  it("shows a short list whole, with nothing to filter", () => {
    render(<Containers containers={many(CONTAINERS_SHOWN)} total={CONTAINERS_SHOWN} acting={idle} />);
    expect(names()).toHaveLength(CONTAINERS_SHOWN);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
  });

  it("cuts a long one short, but never what may need fixing", async () => {
    const user = userEvent.setup();
    const list = [
      ...many(140),
      box("db", { state: "exited", status: "Exited (137) 1 hour ago", health: "stopped" }),
      box("job", { state: "exited", status: "Exited (0) 1 hour ago", health: "other" }),
      box("loop", { state: "restarting", status: "Restarting (1) 5 seconds ago", health: "other" }),
      box("web", { status: "Up 1 hour (unhealthy)", health: "unhealthy" }),
    ];
    render(<Containers containers={list} total={list.length} acting={idle} />);
    expect(names()).toHaveLength(CONTAINERS_SHOWN + 2);
    // The one failing its health check is first, the others where they come.
    expect(names()[0]).toBe("web");
    expect(names().slice(-2)).toEqual(["db", "loop"]);
    await user.click(screen.getByRole("button", { name: "Show all 144" }));
    expect(names()).toHaveLength(144);
    await user.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(names()).toHaveLength(CONTAINERS_SHOWN + 2);
  });

  it("finds one by its name, its image or its project", async () => {
    const user = userEvent.setup();
    const list = [...many(40), box("zigbee", { image: "koenkk/zigbee2mqtt:latest", project: "home" })];
    render(<Containers containers={list} total={list.length} acting={idle} />);
    const search = screen.getByRole("searchbox", { name: "Filter containers" });
    for (const q of ["ZIG", "koenkk", "home"]) {
      await user.clear(search);
      await user.type(search, q);
      expect(names()).toEqual(["zigbee"]);
    }
    expect(screen.getByText("1 of 41 containers")).toBeTruthy();
    await user.clear(search);
    await user.type(search, "nextcloud");
    expect(screen.getByText("No container matches “nextcloud”.")).toBeTruthy();
  });

  it("keeps the row that says why its action failed, past the end of a short list", () => {
    const list = many(60);
    render(<Containers containers={list} total={60} acting={{ ...idle, failed: "id-app-055", error: "Docker didn't stop app-055." }} />);
    const row = screen.getByText("app-055").closest("li")!;
    expect(within(row).getByRole("alert").textContent).toBe("Docker didn't stop app-055.");
  });

  it("says in its row, and to a screen reader, what an action did", () => {
    const done = { key: "id-plex", did: "Restarted", said: "Restarted plex" };
    render(<Containers containers={[box("plex"), box("sonarr")]} total={2} acting={{ ...idle, done }} />);
    expect(screen.getByRole("status").textContent).toBe("Restarted plex");
    expect(screen.getByText("plex").closest("li")!.textContent).toContain("Restarted · Up 3 days");
    expect(screen.getByText("sonarr").closest("li")!.textContent).not.toContain("Restarted");
  });

  it("has two actions or more in a menu too, for where a phone hasn't the room, and one alone as a button", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const list = [box("plex"), box("backup", { state: "exited", status: "Exited (0) 1 hour ago", health: "other" })];
    render(<Containers containers={list} total={2} acting={idle} onAction={onAction} />);
    await user.click(screen.getByRole("button", { name: "More for plex" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Restart", "Stop"]);
    await user.click(screen.getByRole("menuitem", { name: "Stop" }));
    expect(onAction).toHaveBeenCalledWith("stop", list[0]);
    expect(screen.queryByRole("button", { name: "More for backup" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start backup" }));
    expect(onAction).toHaveBeenLastCalledWith("start", list[1]);
  });

  it("keeps one that's well again where it was acted on, far down the list", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const db = box("db", { state: "exited", status: "Exited (137) 1 hour ago", health: "stopped" });
    const list = [...many(40), db];
    const { rerender } = render(<Containers containers={list} total={41} acting={idle} onAction={onAction} />);
    await user.click(screen.getByRole("button", { name: "Start db" }));
    // Said alone until its status is read again, which was from before.
    const done = { key: "id-db", did: "Started", said: "Started db" };
    rerender(<Containers containers={list} total={41} acting={{ ...idle, done }} onAction={onAction} />);
    const row = () => screen.getByText("db").closest("li")!;
    expect(row().textContent).toContain("Started");
    expect(row().textContent).not.toContain("Exited");
    const well = [...many(40), box("db", { status: "Up 1 second" })];
    rerender(<Containers containers={well} total={41} acting={{ ...idle, done }} onAction={onAction} />);
    expect(row().textContent).toContain("Started · Up 1 second");
    // And once that's no longer said.
    rerender(<Containers containers={well} total={41} acting={idle} onAction={onAction} />);
    expect(row().textContent).toContain("Up 1 second");
    expect(names()).toHaveLength(CONTAINERS_SHOWN + 1);
  });

  it("says each of two under way at once", async () => {
    const user = userEvent.setup();
    const list = [box("plex"), box("sonarr")];
    const { rerender } = render(<Containers containers={list} total={2} acting={idle} onAction={() => {}} />);
    for (const name of ["plex", "sonarr"]) {
      await user.click(screen.getByRole("button", { name: `More for ${name}` }));
      await user.click(screen.getByRole("menuitem", { name: "Restart" }));
    }
    rerender(<Containers containers={list} total={2} acting={{ ...idle, busy: new Set(["id-plex", "id-sonarr"]) }} onAction={() => {}} />);
    expect(screen.getAllByText("Restarting…")).toHaveLength(2);
  });
});
