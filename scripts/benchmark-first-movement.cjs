// Run against a production preview on 127.0.0.1:3271. See docs/performance/first-movement.md.
const { chromium } = require("playwright");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const origin = "http://127.0.0.1:3271";
const directory = "output/playwright/first-move";
const receipt = readFileSync("tests/support/receiz-kai-receipt.json", "utf8");

function measureOpening(receipt) {
  // Use the same signed, counterless test receipt as the SDK cold-reopen test.
  const key = "receiz.kai.resumption.v1";
  if (!localStorage.getItem(key)) localStorage.setItem(key, receipt);
  const t = {}, frames = [], tasks = [], now = () => Math.round(performance.now());
  const stats = { draws: 0, triangles: 0, textures: 0, programs: 0, vaos: 0 };
  window.opening = { t, frames, tasks, stats };
  document.addEventListener("webglcontextlost", () => { window.opening.lost = true; }, true);
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) tasks.push([Math.round(e.startTime), Math.round(e.duration)]);
  }).observe({ type: "longtask", buffered: true });
  let last = 0;
  function frame() {
    const at = performance.now();
    if (last) frames.push([Math.round(last), Math.round(at - last)]);
    last = at;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ["drawElements", "drawElementsInstanced", "drawArrays", "drawArraysInstanced",
    "createTexture", "createVertexArray", "linkProgram"]) {
    const original = gl[name];
    gl[name] = function(...args) {
      if (name.startsWith("draw")) {
        if (t.position) t.redraw ??= now();
        if (!t.world) {
          t.draw ??= now();
          stats.draws++;
          if (args[0] === this.TRIANGLES) {
            const vertices = args[name.includes("Arrays") ? 2 : 1];
            stats.triangles += vertices / 3 * (name.endsWith("Instanced") ? args.at(-1) : 1);
          }
        }
      } else if (!t.world) {
        if (name === "createTexture") stats.textures++;
        if (name === "createVertexArray") stats.vaos++;
        if (name === "linkProgram") { t.link ??= now(); stats.programs++; }
      }
      return original.apply(this, args);
    };
  }
  // The first route vertex in WildzMinimap moves with the unrounded player
  // position. The integer HUD can take several walk steps to change.
  let previous, first;
  for (const name of ["clearRect", "moveTo"]) {
    const proto = CanvasRenderingContext2D.prototype, original = proto[name];
    proto[name] = function(...args) {
      if (this.canvas.parentElement?.classList.contains("wildz-minimap")) {
        if (name === "clearRect") first = true;
        else if (first) {
          first = false;
          if (previous && t.touch && (previous[0] !== args[0] || previous[1] !== args[1])) t.position ??= now();
          previous = args;
        }
      }
      return original.apply(this, args);
    };
  }
  const observer = new MutationObserver(() => {
    const stage = document.querySelector(".wildz-opening-progress")?.getAttribute("aria-valuenow");
    if (stage != null) t[stage] ??= now();
    if (document.querySelector("canvas")) t.canvas ??= now();
    if (document.querySelector(".wildz-utility-dock") && document.querySelector(".wildz-dpad")) {
      t.world = now();
      observer.disconnect();
    }
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-valuenow"] });
  window.addEventListener("pointerdown", event => {
    if (!event.target.closest(".wildz-dpad")) return;
    t.touch = now();
    const label = document.querySelector(".wildz-minimap b");
    window.opening.before = label.textContent;
    const motion = new MutationObserver(() => {
      if (label.textContent === window.opening.before) return;
      t.move = now();
      motion.disconnect();
      requestAnimationFrame(() => { t.next = now(); });
    });
    motion.observe(label, { subtree: true, childList: true, characterData: true });
  }, true);
}

async function sample(context, mode, screenshot) {
  await context.setOffline(mode === "offline");
  const page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => {
    if (e.type() === "error" && !/Failed to load resource/.test(e.text())) errors.push(e.text());
  });
  await page.addInitScript(measureOpening, receipt);
  const session = await context.newCDPSession(page);
  await page.goto(origin, { waitUntil: "commit" });
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), mode === "offline");
  await page.waitForFunction(() => window.opening?.t.world);
  const box = await page.evaluate(() => document.querySelector(".wildz-dpad").getBoundingClientRect().toJSON());
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const touch = (type, dx) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y, id: 1 }]
  });
  await touch("touchStart", 31);
  await touch("touchMove", 36);
  await page.waitForFunction(() => window.opening.t.next, null, { timeout: 3000 });
  await page.waitForTimeout(450);
  await touch("touchEnd");
  await page.waitForTimeout(650);
  const result = await page.evaluate(() => {
    const { t } = window.opening;
    const scripts = performance.getEntriesByType("resource").filter(e => e.name.includes(".js") && e.startTime < t.world);
    const canvas = document.querySelector(".wilds-canvas-wrap canvas");
    return { ...window.opening, after: document.querySelector(".wildz-minimap b").textContent,
      hasThousand: /\/\s*1000\b/.test(document.body.innerText), worker: !!navigator.serviceWorker.controller,
      buffer: [canvas.width, canvas.height], heap: performance.memory.usedJSHeapSize,
      js: scripts.reduce((sum, e) => sum + e.decodedBodySize, 0) };
  });
  if (screenshot) await page.screenshot({ path: screenshot });
  assert.ok(!result.lost && result.stats.triangles > 0 && result.buffer.every(size => size > 0));
  assert.ok(result.t.draw <= result.t.world && result.t.position >= result.t.touch && result.t.redraw >= result.t.position);
  assert.notEqual(result.before, result.after);
  if (mode !== "new") assert.ok(result.hasThousand);
  if (mode === "offline") assert.ok(result.worker);
  if (mode === "new") {
    await page.getByRole("button", { name: /Open profile for/ }).first().tap();
    const start = Date.now();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-startup.png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    result.importMs = Date.now() - start;
    await page.waitForTimeout(2000);
  }
  if (mode !== "offline") await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((_, reject) => setTimeout(() => reject(Error("No active worker")), 20000))
  ]));
  if (mode === "cold") await page.waitForTimeout(1600);
  await page.close();
  assert.deepEqual(errors, []);
  return { mode, ...result };
}

async function main() {
  const [label = "run", count = "7"] = process.argv.slice(2);
  assert.match(label, /^[a-zA-Z0-9_-]+$/);
  assert.ok(Number.isSafeInteger(+count) && +count > 0);
  mkdirSync(directory, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-precise-memory-info"] });
  const results = [];
  const desktop = label.includes("desktop");
  try {
    console.log(browser.version());
    for (let i = 0; i < +count; i++) {
      const context = await browser.newContext({
        viewport: desktop ? { width: 1366, height: 768 } : { width: 390, height: 844 },
        isMobile: !desktop, hasTouch: true, deviceScaleFactor: desktop ? 1 : 2
      });
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith("/api/")
          ? route.continue() : route.fulfill({ status: 503, json: { ok: false } });
      });
      for (const mode of ["new", "cold", "offline"]) {
        const result = await sample(context, mode, i === 0 && directory + "/" + label + "-" + mode + ".jpg");
        if (mode === "offline") assert.equal(result.before, results.at(-1).after);
        results.push(result);
        console.log(i, mode, result.t.world, result.t.redraw, result.t.redraw - result.t.touch, result.importMs ?? "");
        writeFileSync(directory + "/" + label + ".json", JSON.stringify(results));
        if (mode === "new") {
          // Keep IndexedDB and its non-exportable keys. Routing disables the
          // HTTP cache. Drop only this disposable profile's app shell.
          const empty = await context.newPage();
          const session = await context.newCDPSession(empty);
          await session.send("Storage.clearDataForOrigin", { origin, storageTypes: "service_workers,cache_storage" });
          await empty.close();
        }
      }
      await context.close();
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
