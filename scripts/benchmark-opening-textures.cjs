// Run independently of frame measurements. Pixel readback synchronizes WebGL.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { measureOpening } = require("./benchmark-first-movement.cjs");

function observeUploads(fallback) {
  const seen = new WeakSet();
  const create = window.createImageBitmap;
  window.createImageBitmap = async function (source, options) {
    if (fallback && options?.imageOrientation === "flipY") throw new Error("unsupported orientation");
    return create.apply(window, arguments);
  };
  const gl = WebGL2RenderingContext.prototype;
  const upload = gl.texSubImage2D;
  window.uploads = [];
  gl.texSubImage2D = function (...args) {
    const image = args.at(-1);
    const start = performance.now();
    const result = upload.apply(this, args);
    const elapsed = performance.now() - start;
    if (image instanceof ImageBitmap || (image instanceof HTMLImageElement && image.src.includes("/textures/wilds-"))) {
      if (!seen.has(image)) {
        seen.add(image);
        window.uploads.push({ image, elapsed, at: start });
      }
    }
    return result;
  };
}

async function verifyPixels() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const pixels = image => {
    const { width, height } = image;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, width, height);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (gl.getError() || !data.some(value => value)) throw new Error("Invalid WebGL texture readback");
    gl.deleteFramebuffer(buffer);
    gl.deleteTexture(texture);
    return data;
  };
  const uploaded = window.uploads.slice().map(({ image, elapsed, at }) => ({
    data: pixels(image), bitmap: image instanceof ImageBitmap, elapsed, at: at - window.opening.t.world
  }));
  const matches = [];
  for (const role of ["cloth", "leather", "limestone", "fur", "scales"]) {
    const source = new Image();
    source.src = "/textures/wilds-" + role + ".webp";
    await source.decode();
    const bytes = pixels(source);
    const sample = uploaded.find(({ data }) => data.length === bytes.length && bytes.every((value, i) => data[i] === value));
    if (sample) matches.push({ role, bitmap: sample.bitmap, bytes: bytes.length,
      uploadMs: +sample.elapsed.toFixed(2), relativeToControls: Math.round(sample.at) });
  }
  return matches;
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  try {
    for (const [port, fallback] of [[3272, false], [3271, false], [3271, true]]) {
      const origin = "http://127.0.0.1:" + port;
      const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2, serviceWorkers: "block" });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith("/api/")
          ? route.continue() : route.fulfill({ status: 503, json: { ok: false } });
      });
      await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json", "utf8"));
      await page.addInitScript(observeUploads, fallback);
      await page.goto(origin, { waitUntil: "commit" });
      await page.waitForFunction(() => window.opening?.t.world && window.uploads.length >= 4);
      const matches = await page.evaluate(verifyPixels);
      console.log(JSON.stringify({ port, fallback, matches }));
      for (const role of ["cloth", "leather", "limestone", "fur"]) {
        const result = matches.find(row => row.role === role);
        assert.ok(result, "missing or changed " + role);
        assert.equal(result.bitmap, port === 3271 && !fallback);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
