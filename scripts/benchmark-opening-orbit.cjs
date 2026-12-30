// Run against production previews on 3272 (reference) and 3271 (candidate).
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { measureOpening } = require("./benchmark-first-movement.cjs");
const receipt = fs.readFileSync("tests/support/receiz-kai-receipt.json", "utf8");

async function sample(browser, port) {
  const origin = "http://127.0.0.1:" + port;
  const context = await browser.newContext({
    isMobile:true, hasTouch:true, viewport:{width:390,height:844}, deviceScaleFactor:2
  });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith("/api/")
      ? route.continue() : route.fulfill({status:503, json:{ok:false}});
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const session = await context.newCDPSession(page);
  await page.addInitScript(measureOpening, receipt);
  await page.addInitScript(() => {
    const state = window.opening;
    state.visible = [];
    for (const name of ["pagehide","pageshow"]) window.addEventListener(name, () => {
      state.visible.push([name, performance.now()]);
    }, true);
    state.draws = [];
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ["drawArrays", "drawElements", "drawElementsInstanced", "drawArraysInstanced"]) {
      const draw = gl[name];
      let seen = -1;
      gl[name] = function() {
        if (state.t.world && seen !== state.frames.length) {
          seen = state.frames.length;
          if (state.draws.at(-1)?.frame !== seen) state.draws.push({
            frame: seen, at: performance.now(),
            angle: document.querySelector(".wildz-minimap-heading")?.style.transform
          });
        }
        return draw.apply(this, arguments);
      };
    }
  });
  await page.goto(origin, {waitUntil:"commit"});
  await page.waitForFunction(() => window.opening?.t.world);
  const box = await page.locator(".wildz-dpad").boundingBox();
  const x = box.x + box.width/2, y = box.y + box.height/2;
  const send = (type, touchPoints) => session.send("Input.dispatchTouchEvent", {type, touchPoints});
  const results = [];
  for (const phase of ["open","resume"]) {
    if (phase === "resume") {
      // Headless Chrome doesn't change visibility when switching tabs.
      // Exercise the actual pagehide / pageshow handlers around a CDP freeze.
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
      await session.send("Page.setWebLifecycleState", {state:"frozen"});
      await page.waitForTimeout(900);
      await session.send("Page.setWebLifecycleState", {state:"active"});
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
    }
    const before = await page.locator(".wildz-minimap").getAttribute("aria-label");
    const stick = {x, y:y-box.height*.1, id:1};
    const look = {x:203,y:420,id:2};
    await send("touchStart",[stick]);
    await send("touchStart",[stick,look]);
    for (let i=0;i<110;i++) {
      stick.y = y - box.height * (i<40 ? .1 : .435);
      look.x = 203 + 76 * Math.sin(i/15);
      await send("touchMove",[stick,look]);
    }
    await send("touchEnd",[]);
    await page.waitForTimeout(150);
    const result = await page.evaluate(phase => {
      const { t, draws, ticks, visible, lost } = window.opening;
      const start = phase === "open" ? t.world : visible.at(-1)[1];
      const frames = draws.filter(frame=>frame.at>=start);
      const gaps = frames.map(({at}, i) => at - (i ? frames[i-1].at : start)).sort((a,b)=>a-b);
      return {phase, ticks:ticks.filter(([at])=>at>=start), draws:frames.length, angles:new Set(frames.map(f=>f.angle)).size,
        first:Math.round(frames[0].at-start), p95:Math.round(gaps[Math.floor(.95*gaps.length)]),
        worst:Math.round(gaps.at(-1)), over50:gaps.filter(gap=>gap>50).length,
        over100:gaps.filter(gap=>gap>100).length, lost, visible,
        after:document.querySelector(".wildz-minimap").getAttribute("aria-label")};
    }, phase);
    assert.ok(!result.lost && result.angles>10 && result.draws>20);
    assert.notEqual(before.split(". ")[1],result.after.split(". ")[1]);
    if (phase==="resume") assert.deepEqual(result.visible.map(([name])=>name).slice(-2), ["pagehide","pageshow"]);
    results.push({port, ...result, before});
  }
  // The scene can deliberately stop drawing behind a map. Sample browser
  // frames during that transition, separately from the WebGL intervals.
  const start = await page.evaluate(() => performance.now());
  await page.locator(".wildz-minimap").tap();
  const close = page.getByRole("button", {name:"Close world map"});
  await close.waitFor({state:"visible"});
  await page.waitForTimeout(350);
  await close.tap();
  await close.waitFor({state:"hidden"});
  await page.waitForTimeout(350);
  const map = await page.evaluate(start => {
    const gaps = window.opening.frames.filter(([at,ms])=>at+ms>=start).map(([,ms])=>ms).sort((a,b)=>a-b);
    return {phase:"map", ticks:window.opening.ticks.filter(([at])=>at>=start), p95:gaps[Math.floor(gaps.length*.95)], worst:gaps.at(-1),
      over50:gaps.filter(gap=>gap>50).length, over100:gaps.filter(gap=>gap>100).length,
      frames:gaps.length, lost:window.opening.lost};
  }, start);
  assert.ok(map.frames && !map.lost);
  results.push({port,...map});
  await context.close();
  assert.deepEqual(errors,[]);
  return results;
}

(async () => {
  const browser = await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
  const runs = [];
  try {
    for (let i=0;i<Number(process.argv[2] ?? 3);i++) {
      const order = process.argv[3] ? [Number(process.argv[3])] : i%2 ? [3271,3272] : [3272,3271];
      for (const port of order) {
        const results = await sample(browser,port);
        runs.push(...results);
        console.table(results.map(({port,phase,first,p95,worst,over50,over100,angles,draws,frames}) =>
          ({port,phase,first:first ?? "-",p95,worst,over50,over100,angles:angles ?? "-",samples:draws ?? frames})));
      }
    }
    fs.mkdirSync("output/playwright", {recursive:true});
    fs.writeFileSync("output/playwright/opening-orbit.json",JSON.stringify(runs));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
