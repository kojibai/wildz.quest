// Run outside timing benchmarks. Compare exact upload bytes on both production
// builds and on a second candidate page where the plant worker is unavailable.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { measureOpening } = require("./benchmark-first-movement.cjs");

function observePlants(block) {
  const uploads = new Set();
  const state = window.plants = { uploads, blocked: false };
  window.Worker = class extends Worker {
    constructor(url, options) {
      if (block && new URL(url, location.href).pathname === block) {
        state.blocked = true;
        throw new Error("Worker unavailable");
      }
      super(url, options);
      this.addEventListener("message", ({data}) => {
        if (!(data?.grass instanceof Uint8Array)) return;
        state.maps = data;
        state.path = new URL(url, location.href).pathname;
      });
    }
  };
  const gl = WebGL2RenderingContext.prototype;
  const upload = gl.texSubImage2D;
  gl.texSubImage2D = function (...args) {
    const result = upload.apply(this, args);
    const bytes = args.at(-1);
    if (args[4] === 128 && args[5] === 128 && bytes instanceof Uint8Array && bytes.length === 65536) uploads.add(bytes);
    return result;
  };
}

async function sample(browser, port, block) {
  const origin = "http://127.0.0.1:" + port;
  const page = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
    deviceScaleFactor:2, serviceWorkers:"block" });
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/") ?
        route.continue() : route.fulfill({status:503,json:{ok:false}});
    });
    await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json","utf8"));
    await page.addInitScript(observePlants, block);
    await page.goto(origin, {waitUntil:"commit"});
    await page.waitForFunction(() => window.opening?.t.world && window.plants.uploads.size >= 4);
    const result = await page.evaluate(() => {
      const { uploads, path, maps, blocked } = window.plants;
      const encode = bytes => btoa(String.fromCharCode(...bytes));
      return { path, blocked, uploaded: [...uploads].map(encode),
        maps: Object.entries(maps ?? {}).map(([name, bytes]) => ({ name, used:uploads.has(bytes), bytes:encode(bytes) })) };
    });
    assert.deepEqual(errors, []);
    return result;
  } finally { await page.close(); }
}

async function main() {
  const browser = await chromium.launch({ channel:"chrome", args:["--enable-gpu","--ignore-gpu-blocklist"] });
  try {
    const baseline = await sample(browser,3272);
    const updated = await sample(browser,3271);
    assert.ok(updated.path, "no plant worker reply");
    const fallback = await sample(browser,3271,updated.path);
    assert.ok(fallback.blocked);
    assert.deepEqual(updated.maps.map(m => m.name).sort(),["canopy","grass","petal","trunk"]);
    for (const {name, used, bytes} of updated.maps) {
      assert.ok(used, name + " was regenerated on the main thread");
      assert.ok(baseline.uploaded.includes(bytes), name + " differs from the reference");
      assert.ok(fallback.uploaded.includes(bytes), name + " differs with a blocked worker");
      console.log(name, Buffer.from(bytes,"base64").length, "bytes identical in all three uploads");
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
