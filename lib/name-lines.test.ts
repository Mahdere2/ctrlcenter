import { describe, expect, it } from "vitest";
import { nameLines } from "./name-lines";

describe("how a tile sets a name (#1267)", () => {
  it("gives two lines to a name that can break between words", () => {
    for (const name of ["Home Assistant", "docker-registry", "Radarr/Sonarr", "ホームアシスタント管理画面", "家庭影院"]) expect(nameLines(name)).toContain("line-clamp-2");
  });

  it("shortens one word rather than break inside it", () => {
    for (const name of ["Jellyfin", " Vaultwarden "]) expect(nameLines(name)).toBe("block truncate");
  });
});
