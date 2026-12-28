// After pnpm test, run node scripts/prepare-gameplay-soak.mjs --gather.
// Use the same local production preview and Chrome setup as benchmark-first-movement.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { measureOpening } = require("./benchmark-first-movement.cjs");
const origin = "http://127.0.0.1:3271";

async function run(browser, material, fixture) {
  const context = await browser.newContext({
    viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block"
  });
  try {
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/")
        ? route.continue() : route.fulfill({ status: 503, json: {ok: false} });
    });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json", "utf8"));
    const session = await context.newCDPSession(page);
    const button = name => page.getByRole("button", { name }).first();
    const pad = page.locator(".wildz-dpad");
    const satchel = button(/Satchel has/);
    const bond = page.locator(".wilds-companion-quick-actions small");
    const inspectBond = async () => {
      await button(/Open character actions/).click({delay: 620});
      return Number((await bond.innerText()).match(/Bond (\d+)/)[1]);
    };
    const reopen = async () => {
      await page.reload({waitUntil: "commit"});
      await pad.waitFor();
      await page.waitForTimeout(1100);
    };
    await page.goto(origin, {waitUntil: "commit"});
    await button(/Open profile for/).tap();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-qa" + fixture + ".png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    await page.waitForTimeout(1700);
    await reopen();

    // Include the tap and the complete work presentation, even after release.
    await page.evaluate(() => {
      const gl = WebGL2RenderingContext.prototype, link = gl.linkProgram;
      gl.linkProgram = function(...args) {
        window.links++;
        return link.apply(this, args);
      };
    });
    let before;
    for (const action of [material, "bond"]) {
      if (action === "hay") {
        await satchel.tap();
        await page.locator('summary[aria-label="Allocate resources"]').tap();
      }
      if (action === "bond") before = await inspectBond();
      const target = button(action === "bond" ? /^Bond$/ : new RegExp("^Gather " + action, "i"));
      await target.waitFor();
      await page.waitForTimeout(320);
      const box = await pad.boundingBox();
      const touch = {x: box.x + box.width / 2 + (action === "bond" ? 34 : -34), y: box.y + box.height / 2, id: 1};
      await page.evaluate(() => {
        for (const key of ["touch","position","redraw","move","next"]) delete opening.t[key];
        window.links = 0;
        window.start = performance.now();
      });
      await target.tap();
      await session.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [touch]});
      await page.waitForTimeout(960);
      await session.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
      await page.waitForTimeout(2300);
      const data = await page.evaluate(() => {
        const { frames, t, lost } = opening;
        const gaps = frames.filter(([at, dt]) => at + dt >= window.start).map(([,dt]) => dt).sort((a,b) => a-b);
        const after = document.querySelector(".wildz-minimap").ariaLabel.split(". ")[1];
        return { shaderLinks: window.links, frames: gaps.length, p95: gaps[Math.floor(.95*gaps.length)], max: gaps.at(-1),
          over50: gaps.filter(ms => ms > 50).length, touch: t.redraw - t.touch, moved: !lost && opening.before !== after };
      });
      console.log(material, action, JSON.stringify(data));
      assert.ok(data.moved && data.touch >= 0);
      assert.match(await satchel.getAttribute("aria-label"), new RegExp("1 " + material));
    }
    await reopen();
    assert.match(await satchel.getAttribute("aria-label"), new RegExp("1 " + material));
    const after = await inspectBond();
    console.log(material, "reopened", before, after);
    assert.equal(after, before + 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function main() {
  const browser = await chromium.launch({channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"]});
  try {
    for (const [material, fixture] of [["timber","wood"],["stone","stone"],["hay","hay"]]) {
      await run(browser, material, fixture);
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
