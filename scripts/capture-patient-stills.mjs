// Run after npm run build with Chromium and Python 3 with Pillow installed.
// Optional arguments select another standalone build and output directory.
// Read the renderer's native pixels before browser upscaling or the HUD overlay.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { LOOKS } from "../src/counter/n64/patient.js";
import { RENDER_WIDTH } from "../src/counter/n64/stage.js";
import { STILL_HEIGHTS } from "../src/counter/still-framing.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const entry = pathToFileURL(path.resolve(process.argv[2] ?? path.join(root, "dist/counter-intelligence.html")));
const dest = path.resolve(process.argv[3] ?? path.join(root, "src/counter/assets/stills"));
// The offline game embeds every still. Strip the opaque alpha channel and use
// Pillow (also used by the proof scripts) for lossless PNG compression.
const encodeRgb = `
import sys
from PIL import Image
image = Image.open(sys.stdin.buffer).convert("RGBA")
if image.getchannel("A").getextrema() != (255, 255):
    raise ValueError("Expected a fully opaque frame")
image.convert("RGB").save(sys.stdout.buffer, format="PNG", optimize=True)
`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  // Chromium replaces the presented buffer with transparent black between paints.
  // Retain it for readback, leaving the game's renderer options and pixels intact.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return getContext.call(this, kind, kind === "webgl2" ? { ...options, preserveDrawingBuffer: true } : options);
    };
  });
  await mkdir(dest, { recursive: true });
  for (const id of Object.keys(LOOKS)) {
    await page.goto(entry.href);
    await page.getByRole("button", { name: new RegExp(`^${id}\\.`, "i") }).click();
    await page.getByRole("button", { name: "To the counter", exact: true }).click();
    const scene = page.locator('[data-scene="webgl"][data-camera="settled"]');
    await scene.waitFor();
    assert.match(await scene.getAttribute("aria-label"), new RegExp(`\\b${id}\\b`, "i"));
    for (const [shape, height] of Object.entries(STILL_HEIGHTS)) {
      // The stage's ResizeObserver adjusts the camera, the pen and both render targets.
      const size = { width: RENDER_WIDTH, height };
      await scene.evaluate((host, { width, height }) => Object.assign(host.style, {
        width: width + "px", height: height + "px",
      }), size);
      await page.waitForFunction(({ width, height }) => {
        const canvas = document.querySelector('[data-scene="webgl"] canvas');
        return canvas?.width === width && canvas.height === height;
      }, size);
      const image = await scene.locator("canvas").evaluate(canvas => {
        const gl = canvas.getContext("webgl2");
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (new Set(new Uint32Array(pixels.buffer)).size < 100) throw Error("Expected a textured WebGL frame");
        return canvas.toDataURL("image/png").split(",")[1];
      });
      const name = `${id}-${shape}.png`;
      const png = execFileSync("python3", ["-c", encodeRgb], { input: Buffer.from(image, "base64") });
      await writeFile(path.join(dest, name), png);
      console.log(`${name} ${RENDER_WIDTH}×${height}`);
    }
  }
} finally {
  await browser.close();
}
