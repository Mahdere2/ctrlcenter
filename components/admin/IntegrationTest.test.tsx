import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IntegrationTest from "./IntegrationTest";

// Test connection (#651's try-out): a connection that works but can't read
// everything says so apart, in amber, under its ✓.
describe("IntegrationTest", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says what isn't watched beside a connection that works", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true, detail: "Proxmox VE 9.1.4", warning: "The token can't read the storages" })));
    render(<IntegrationTest service="proxmox" integration="pve" url="https://pve.lan:8006" />);
    await userEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("✓ Connected — Proxmox VE 9.1.4")).toBeTruthy();
    expect(screen.getByText("The token can't read the storages.").className).toContain("text-status-warning");
  });

  it("says nothing more of one that reads everything", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true, detail: "Proxmox VE 9.1.4" })));
    render(<IntegrationTest service="proxmox" integration="pve" url="https://pve.lan:8006" />);
    await userEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect((await screen.findByText("✓ Connected — Proxmox VE 9.1.4")).parentElement!.textContent).toBe("✓ Connected — Proxmox VE 9.1.4");
  });
});
