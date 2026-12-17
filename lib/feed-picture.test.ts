import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { feedPicture, forgetFeedPictures, isPublicAddress, MAX_PICTURE_BYTES, pictureId, pictureType } from "./feed-picture";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
let server: http.Server;
let base: string;
let port: number;
let hits = 0;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits++;
    const path = req.url ?? "/";
    if (path === "/a.png") return res.writeHead(200, { "content-type": "image/png" }).end(PNG);
    if (path === "/lies.png") return res.writeHead(200, { "content-type": "image/png" }).end("<svg onload=alert(1)>");
    if (path === "/a.svg") return res.writeHead(200, { "content-type": "image/svg+xml" }).end('<svg xmlns="http://www.w3.org/2000/svg"/>');
    if (path === "/huge.png") return res.writeHead(200, { "content-type": "image/png" }).end(Buffer.concat([PNG, Buffer.alloc(MAX_PICTURE_BYTES)]));
    if (path === "/to-same") return res.writeHead(302, { location: "/a.png" }).end();
    // Away to a name for this same machine: not the feed's host, and not public.
    if (path === "/to-localhost") return res.writeHead(302, { location: `http://localhost:${port}/a.png` }).end();
    if (path === "/loop") return res.writeHead(302, { location: "/loop" }).end();
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  forgetFeedPictures();
  hits = 0;
});

const FEED_HOST = ["127.0.0.1"];

describe("feedPicture (#841)", () => {
  it("passes on a picture from the feed's own host, by its own bytes' type", async () => {
    const got = await feedPicture(`${base}/a.png`, FEED_HOST);
    expect(got?.type).toBe("image/png");
    expect(Buffer.from(got!.bytes).equals(PNG)).toBe(true);
  });

  it("keeps a picture for the next visit, and one that failed for a while", async () => {
    await feedPicture(`${base}/a.png`, FEED_HOST);
    await feedPicture(`${base}/a.png`, FEED_HOST);
    expect(hits).toBe(1);
    expect(await feedPicture(`${base}/nope.png`, FEED_HOST)).toBeNull();
    expect(await feedPicture(`${base}/nope.png`, FEED_HOST)).toBeNull();
    expect(hits).toBe(2);
  });

  it("refuses a private address that isn't the feed's own host", async () => {
    expect(await feedPicture(`${base}/a.png`, ["news.example"])).toBeNull();
    expect(await feedPicture(`http://localhost:${port}/a.png`, FEED_HOST)).toBeNull();
    expect(await feedPicture(`http://[::1]:${port}/a.png`, FEED_HOST)).toBeNull();
    expect(hits).toBe(0);
  });

  it("keeps what it fetched, or couldn't, apart for widgets that trust different hosts", async () => {
    expect(await feedPicture(`${base}/a.png`, FEED_HOST)).not.toBeNull();
    expect(await feedPicture(`${base}/a.png`, ["news.example"])).toBeNull();
    forgetFeedPictures();
    expect(await feedPicture(`${base}/a.png`, ["news.example"])).toBeNull();
    expect(await feedPicture(`${base}/a.png`, FEED_HOST)).not.toBeNull();
  });

  it("follows a redirect only where it could go to begin with", async () => {
    expect((await feedPicture(`${base}/to-same`, FEED_HOST))?.type).toBe("image/png");
    expect(await feedPicture(`${base}/to-localhost`, FEED_HOST)).toBeNull();
    expect(await feedPicture(`${base}/loop`, FEED_HOST)).toBeNull();
  });

  it("passes on a raster picture alone, never an SVG or what only says it's a picture", async () => {
    expect(await feedPicture(`${base}/a.svg`, FEED_HOST)).toBeNull();
    expect(await feedPicture(`${base}/lies.png`, FEED_HOST)).toBeNull();
  });

  it("stops at the size cap", async () => {
    expect(await feedPicture(`${base}/huge.png`, FEED_HOST)).toBeNull();
  });

  it("refuses an address that isn't http(s) or carries a sign-in", async () => {
    expect(await feedPicture("file:///etc/passwd", FEED_HOST)).toBeNull();
    expect(await feedPicture(`http://user:pw@127.0.0.1:${port}/a.png`, FEED_HOST)).toBeNull();
    expect(hits).toBe(0);
  });
});

describe("isPublicAddress", () => {
  it("tells the public internet from the LAN, loopback and the reserved ranges", () => {
    for (const a of ["1.1.1.1", "93.184.216.34", "2606:4700:4700::1111", "64:ff9b::808:808"]) expect(isPublicAddress(a), a).toBe(true);
    for (const a of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.5",
      "192.168.1.10",
      "169.254.169.254",
      "100.100.1.1",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "::1",
      "::",
      "fd12::1",
      "fe80::1",
      "::ffff:192.168.1.1",
      "::ffff:7f00:1",
      "64:ff9b::a00:1",
      "::7f00:1",
      "::10.0.0.1",
      "64:ff9b:1::c0a8:101",
      "2002:c0a8:101::1",
      "not an address",
    ])
      expect(isPublicAddress(a), a).toBe(false);
  });
});

describe("pictureType and pictureId", () => {
  it("knows a picture by its first bytes", () => {
    expect(pictureType(PNG)).toBe("image/png");
    expect(pictureType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(pictureType(new TextEncoder().encode("GIF89a"))).toBe("image/gif");
    expect(pictureType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(pictureType(new TextEncoder().encode("\0\0\0\x1cftypavif"))).toBe("image/avif");
    expect(pictureType(new TextEncoder().encode("<svg"))).toBeNull();
  });

  it("names a picture without saying where it's from", () => {
    const id = pictureId("https://img.example/a.png");
    expect(id).toMatch(/^[\w-]{22}$/);
    expect(id).not.toContain("img");
    expect(pictureId("https://img.example/a.png")).toBe(id);
  });
});
