// Use a local production preview. Chrome's protocol takes the contact being
// released in touchEnd. Sending no points releases every held contact.
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { measureOpening } = require("./benchmark-first-movement.cjs");

async function check(browser, port) {
  const origin = "http://127.0.0.1:" + port;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, serviceWorkers: "block"
  });
  try {
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/")
        ? route.continue() : route.fulfill({status: 503, json: {ok: false}});
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json", "utf8"));
    await page.goto(origin, {waitUntil: "commit"});
    await page.waitForFunction(() => window.opening?.t.world);
    await page.waitForTimeout(1200);
    const pad = page.locator(".wildz-dpad");
    const move = await pad.boundingBox();
    const body = await page.locator(".wildz-player-action-pad").boundingBox();
    const steer = {id: 1, x: move.x + move.width * .77, y: move.y + move.height / 2};
    const action = (x, y) => ({id: 2, x: body.x + body.width * x, y: body.y + body.width * y});
    const session = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", {type, touchPoints});
    const stillSteering = async () => assert.equal(await pad.getAttribute("aria-pressed"), "true");
    await touch("touchStart", steer);
    await page.waitForTimeout(250);
    for (const x of [.2, .8]) {
      const hand = action(x, .5);
      await touch("touchStart", steer, hand);
      await touch("touchEnd", hand);
      await stillSteering();
      await page.waitForTimeout(185);
    }
    await page.waitForTimeout(370);
    await touch("touchStart", steer, action(.5, .5));
    await touch("touchMove", steer, action(.5, .2));
    await page.waitForTimeout(90);
    await touch("touchMove", steer, action(.8, .5));
    await page.waitForTimeout(125);
    mkdirSync("output/motion", {recursive:true});
    await page.screenshot({path: "output/motion/action-pad-kick.jpg"});
    await touch("touchEnd", action(.8, .5));
    await stillSteering();
    await page.waitForTimeout(800);
    await stillSteering();
    await touch("touchEnd");
    assert.equal(await pad.getAttribute("aria-pressed"), "false");
    const crouch = page.locator(".wildz-player-crouch");
    await touch("touchStart", action(.5, .5));
    await touch("touchMove", action(.5, .8));
    await touch("touchEnd");
    await page.waitForFunction(() => document.querySelector(".wildz-player-crouch")?.ariaPressed === "true");
    await crouch.tap();
    await page.waitForFunction(() => document.querySelector(".wildz-player-crouch")?.ariaPressed === "false");
    // A slow reach stays guided until cancellation, even beyond the
    // distance where a quick flick would already have struck.
    await touch("touchStart", action(.8, .5));
    await touch("touchMove", action(.8, .38));
    await page.waitForTimeout(320);
    await touch("touchMove", action(.8, .16));
    assert.equal(await page.locator("[data-guiding]").count(), 1);
    await touch("touchCancel");
    assert.equal(await page.locator("[data-guiding]").count(), 0);
    // Keep both contacts down through a cross, a second strike on the
    // same hand, and two crouch toggles. No synthetic pointer releases.
    await page.evaluate(() => {
      window.guides = [];
      const observer = new MutationObserver(records => {
        for (const e of records) if (e.oldValue === null)
          window.guides.push(e.target.classList.contains("is-left") ? "left" : "right");
      });
      observer.observe(document.querySelector(".wildz-player-action-pad"),
        {subtree:true,attributes:true,attributeOldValue:true,attributeFilter:["data-guiding"]});
    });
    await touch("touchStart", steer);
    await touch("touchStart", steer, action(.5, .5));
    const sweep = (x, y) => touch("touchMove", steer, action(x, y));
    await sweep(.83,.5);
    await page.waitForTimeout(170);
    await sweep(.17,.5);
    await page.waitForTimeout(480);
    await sweep(.5,.5);
    await sweep(.17,.5);
    await page.waitForTimeout(130);
    assert.deepEqual(await page.evaluate(() => window.guides), ["right", "left", "left"]);
    for (const expected of ["true","false"]) {
      await sweep(.5,.5);
      await sweep(.5,.83);
      await page.waitForFunction(value => document.querySelector(".wildz-player-crouch")?.ariaPressed === value,
        expected, {timeout:2500});
      await stillSteering();
    }
    await touch("touchEnd", action(.5,.83));
    await stillSteering();
    await touch("touchEnd");
    assert.equal(await page.locator("[data-guiding]").count(), 0);
    assert.equal(await pad.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
    console.log("Continuous two-thumb chain, steering, release, stance and guided-hand cancellation passed.");
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({channel: "chrome", args: ["--enable-gpu","--ignore-gpu-blocklist"]});
  try { await check(browser, Number(process.argv[2] || 3271)); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
