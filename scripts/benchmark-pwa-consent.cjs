// A second worker generation uses the production shell and disposable local
// profile. No release, account, or update messages leave the test origin.
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { measureOpening } = require("./benchmark-first-movement.cjs");

async function trial(browser, port, untouched) {
  const origin = "http://127.0.0.1:" + port;
  const context = await browser.newContext({
    viewport: {width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true
  });
  try {
    await context.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json","utf8"));
    await context.addInitScript(() => {
      if (window !== window.top || !location.origin.startsWith("http://127.0.0.1:")) return;
      sessionStorage.setItem("qaDocuments", String(Number(sessionStorage.getItem("qaDocuments")) + 1));
      for (const event of ["wildz:preserve-state", "wildz:before-update-reload"]) {
        window.addEventListener(event, () => {
          const events = JSON.parse(sessionStorage.getItem("qaUpdateEvents") || "[]");
          sessionStorage.setItem("qaUpdateEvents", JSON.stringify([...events, event]));
        });
      }
    });
    const page = await context.newPage(), errors = [];
    // Context-wide request interception restarts installed workers in
    // Chrome. Block remote and discovery reads without intercepting sw.js.
    const session = await context.newCDPSession(page);
    await session.send("Network.enable");
    await session.send("Network.setBlockedURLs", {urls:["*/api/*", "*/wildz-release", "https://*"]});
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin, {waitUntil:"commit"});
    await page.waitForFunction(() => window.opening?.t.world);
    await page.waitForTimeout(1300);
    await page.getByRole("button",{name:/Open profile for/}).first().tap();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-startup.png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    await page.keyboard.press("Escape");
    await page.locator(".wildz-dpad").waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForTimeout(1900);
    const button = page.getByRole("button", {name:"Apply update"});
    assert.equal(await button.count(), 0, "first install must not prompt");
    const {original, successor} = await page.evaluate(async () => {
      const original = navigator.serviceWorker.controller.scriptURL;
      const url = new URL(original);
      url.searchParams.set("release","qa-"+Date.now());
      await navigator.serviceWorker.register(url.href,{scope:"/",updateViaCache:"none"});
      return {original, successor:url.href};
    });
    await button.waitFor({timeout:25000});
    // Next can replace history on the same page. Count only fresh documents.
    const documents = () => page.evaluate(() => Number(sessionStorage.getItem("qaDocuments")));
    const baseline = await documents() + Number(untouched);
    if (untouched) await page.reload({waitUntil:"commit"});
    await page.waitForTimeout(untouched ? 5500 : 350);
    const spontaneous = await documents() - baseline;
    if (untouched && port === 3272) {
      console.log({port, untouched, spontaneous});
      return;
    }
    assert.equal(spontaneous, 0, "passive discovery must not navigate");
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), original);
    assert.ok(await button.isVisible());
    if (untouched) {
      await context.setOffline(true);
      await page.screenshot({path:"output/playwright/pwa-update-ready.png"});
    }
    const start = Date.now();
    await Promise.all([
      page.waitForEvent("response",{predicate:r => r.request().isNavigationRequest() && r.frame() === page.mainFrame(),timeout:20000}),
      button.tap()
    ]);
    const toNavigation = Date.now() - start;
    await page.waitForFunction(count => Number(sessionStorage.getItem("qaDocuments")) > count && window.opening?.t.world, baseline);
    const toWorld = Date.now() - start;
    const pad = await page.locator(".wildz-dpad").boundingBox();
    await page.touchscreen.tap(pad.x+pad.width/2, pad.y+pad.height*.1);
    await page.waitForFunction(() => window.opening.t.redraw, null, {timeout:4000});
    const data = await page.evaluate(() => {
      const {t,before,lost} = window.opening;
      return {url:navigator.serviceWorker.controller.scriptURL, world:t.world, touch:t.redraw-t.touch,
        inventory:/\/\s*1000\b/.test(document.body.innerText), before, lost:!!lost,
        events:JSON.parse(sessionStorage.getItem("qaUpdateEvents") || "[]")};
    });
    assert.equal(data.url, successor);
    assert.ok(data.inventory && !data.lost);
    assert.match(data.before,/X 6176, Z -34860/);
    assert.deepEqual(data.events, ["wildz:preserve-state","wildz:before-update-reload"]);
    const navigations = await documents() - baseline;
    assert.equal(navigations, 1);
    const repeatedOffer = await button.count();
    assert.equal(repeatedOffer, 0, "the accepted generation must not prompt twice");
    assert.deepEqual(errors, []);
    console.log({port, untouched, spontaneous, navigations, repeatedOffer, toNavigation, toWorld, touch:data.touch});
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({channel:"chrome",args:["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--enable-gpu","--ignore-gpu-blocklist"]});
  try {
    for (const port of process.argv.includes("--compare") ? [3272,3271] : [3271]) {
      await trial(browser, port, true);
      await trial(browser, port, false);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
