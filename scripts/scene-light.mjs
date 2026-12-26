// How bright each scene is behind a card (#1273), as app/globals.css needs to
// know it (--scene-on-dark, --scene-on-light): quiet text is lifted by it, and
// what's past the most a look's text can take is kept from behind the card.
//
//   node scripts/scene-light.mjs [<scene> …] [--instance FILE]
//
//   <scene>            the ids to measure (default: every one)
//   --instance FILE    use a running instance: the instance.json written by
//                      .claude/skills/persona-audit/start.mjs, which is also
//                      how to have one to measure. Needs a build.
//
// A scene is the accent laid over the page, so with a black page and a white
// accent the brightness of a spot is the share of the accent there, and with a
// white page and a near-black one, how dark it is. It's read through a clear
// card's blur, over a phone's and a desktop's screen and ten seconds of
// motion, for the brightest spot a word could stand on. The number is the
// scene as designed: the stylesheet takes a design's glow and the theme's
// intensity off it by itself.
import fs from "node:fs";
import { launchBrowser } from "./page-check.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--instance");
const file = at === -1 ? null : args.splice(at, 2)[1];
if (!file) {
  console.error("Usage: node scripts/scene-light.mjs [<scene> …] --instance FILE (the instance.json of .claude/skills/persona-audit/start.mjs)");
  process.exit(2);
}
const { base } = JSON.parse(fs.readFileSync(file, "utf8"));
// lib/theme.ts imports nothing, so Node loads it as it is (type stripping).
const { SCENE_IDS } = await import("../lib/theme.ts");
const unknown = args.filter((id) => !SCENE_IDS.includes(id));
if (unknown.length) {
  console.error(`Not a scene: ${unknown.join(", ")}. They are: ${SCENE_IDS.join(", ")}.`);
  process.exit(2);
}
const scenes = args.length ? args : SCENE_IDS;

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const FRAMES = 11;
// The light page's accent, as the resolver deepens it: a value of 10.
const DEEP = 10;
const COLORS = {
  dark: { background: "#000000", foreground: "#ffffff", accentFrom: "#ffffff", accentTo: "#ffffff" },
  light: { background: "#ffffff", foreground: "#000000", accentFrom: "#101010", accentTo: "#101010" },
};

// The brightest (or darkest) 10-pixel square of a screenshot, 0 to 255.
const extreme = (page, png, darkest) =>
  page.evaluate(
    async ([base64, darkest]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = canvas.getContext("2d");
      g.drawImage(bitmap, 0, 0);
      const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
      let found = darkest ? 255 : 0;
      for (let y = 0; y + 10 <= canvas.height; y += 10) {
        for (let x = 0; x + 10 <= canvas.width; x += 10) {
          let sum = 0;
          for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) sum += data[((y + j) * canvas.width + x + i) * 4 + 1];
          found = darkest ? Math.min(found, sum / 100) : Math.max(found, sum / 100);
        }
      }
      return found;
    },
    [png.toString("base64"), darkest]
  );

const browser = await launchBrowser();
async function measure(scene, mode) {
  let most = 0;
  for (const viewport of SIZES) {
    const context = await browser.newContext({ viewport, colorScheme: mode, reducedMotion: "no-preference" });
    await context.addInitScript(
      ([mode, scene, colors]) => {
        localStorage.setItem("ctrlcenter:theme", mode);
        localStorage.setItem("ctrlcenter:design", JSON.stringify({ dark: "glass", light: "glass" }));
        localStorage.setItem("ctrlcenter:scene", JSON.stringify({ dark: scene, light: scene }));
        localStorage.setItem("ctrlcenter:activeTheme", JSON.stringify(colors));
      },
      [mode, scene, COLORS]
    );
    const page = await context.newPage();
    await page.goto(`${base}/login`, { waitUntil: "load" });
    // Only the scene, and over it a card with nothing but its blur.
    await page.addStyleTag({
      content:
        "body *{visibility:hidden!important}.scene-root,.scene-root *,.scene-veil,#probe{visibility:visible!important}" +
        "#probe{position:fixed!important;inset:-60px;z-index:99999;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important}",
    });
    await page.evaluate(() => {
      const card = document.createElement("div");
      card.id = "probe";
      card.className = "glass-card";
      document.body.append(card);
    });
    for (let i = 0; i < FRAMES; i++) {
      await page.waitForTimeout(i ? 900 : 700);
      const value = await extreme(page, await page.screenshot(), mode === "light");
      most = Math.max(most, mode === "dark" ? value / 255 : (255 - value) / (255 - DEEP));
    }
    await context.close();
  }
  return Math.round(most * 100) / 100;
}

const queue = [...scenes];
await Promise.all(
  [0, 1, 2].map(async () => {
    for (let scene = queue.shift(); scene; scene = queue.shift()) {
      const dark = await measure(scene, "dark");
      const light = await measure(scene, "light");
      console.log(`${scene.padEnd(12)} --scene-on-dark: ${dark}; --scene-on-light: ${light};`);
    }
  })
);
await browser.close();
