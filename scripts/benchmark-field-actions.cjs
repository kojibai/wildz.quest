// After pnpm test, run node scripts/prepare-gameplay-soak.mjs --gather.
// For --capture run scripts/prepare-capture-recovery.mjs instead. Exercise
// the first orbit and movement on dismissal of a recovered capture. Pass
// --battle-capture to both scripts to include a real capture press and flight.
// Use the same local production preview and Chrome setup as benchmark-first-movement.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { measureOpening, observeTravel } = require("./benchmark-first-movement.cjs");


async function run(browser, material, fixture, port) {
  const origin = "http://127.0.0.1:" + port;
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
    await page.addInitScript(observeTravel);
    await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json", "utf8"));
    if (process.argv.includes("--trace-field")) await page.addInitScript(() => {
      window.fieldTrace = [];
      window.addEventListener("wildz:local-playtest-mark:v1", ({ detail }) => {
        if (detail?.action?.startsWith("world-") && Number.isFinite(detail.durationMs)) {
          window.fieldTrace.push({ at: performance.now(), phase: detail.action, ms: detail.durationMs });
        }
      });
      if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) {
        new PerformanceObserver(list => {
          for (const frame of list.getEntries()) {
            const scripts = frame.scripts.map(s => ({
              file: s.sourceURL?.split("/").pop()?.split("?")[0], offset: s.sourceCharPosition,
              invoker: s.invokerType, ms: s.duration
            }));
            window.fieldTrace.push({ at: frame.startTime, phase: "long-frame", ms: frame.duration, scripts });
          }
        }).observe({ type: "long-animation-frame" });
      }
    });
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
    const capture = material === "capture";
    const battle = capture && process.argv.includes("--battle-capture");
    const lookAround = capture || process.argv.includes("--look");
    const verifyCapture = async () => {
      const result = await page.evaluate(() => ({
        count:Number(document.body.innerText.match(/\d+\s*\/\s*(86|1002)\b/)?.[1]),
        reward:!!document.getElementById("wilds-capture-title") || /Verifying captured companion|portable proof sequence/i.test(document.body.innerText)
      }));
      assert.deepEqual(result, {count:fixture==="large"?1002:86, reward:false});
    };
    await page.goto(origin, {waitUntil: "commit"});
    await button(/Open profile for/).tap();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles((battle ? "tmp/battle-capture-" : capture ? "tmp/capture-recovery-" : "tmp/gameplay-soak-qa") + fixture + ".png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    if (battle) {
      await page.locator(".wildz-overlay-dismiss").click();
      const target=button(/Capture weakened creature/);
      await target.waitFor();
      await page.waitForTimeout(550);
      await page.evaluate(()=>window.addEventListener("pointerdown",()=>{window.castAt=performance.now();},{capture:true,once:true}));
      await target.tap();
      await page.locator("#wilds-capture-title").waitFor();
      // Include the entire card entrance. A title node alone does not mean
      // the foil, creature and remaining layers have been painted yet.
      const toTitle=await page.evaluate(()=>performance.now()-window.castAt);
      await page.waitForTimeout(950);
      const flight=await page.evaluate(toTitle=>{
        const {ticks,tasks}=opening;
        const times=[window.castAt,...travel.draws.filter(([v])=>v>window.castAt).map(([v])=>v),performance.now()];
        const artwork=[".wilds-card-foil",".wilds-card-art"].every(layer=>{
          const svg=document.querySelector(".wilds-capture-dialog .wilds-card-face-front "+layer+" svg");
          return svg && getComputedStyle(svg).visibility==="visible" && svg.getBoundingClientRect().width>0;
        });
        const gaps=times.slice(1).map((v,i)=>v-times[i]);
        const worst=Math.max(...gaps);
        const intervals=ticks.slice(1).flatMap(([v,t],i)=>v>window.castAt?[t-ticks[i][1]]:[]).sort((a,b)=>a-b);
        return {toTitle,artwork,draws:times.length-2,worst,at:times[gaps.indexOf(worst)]-window.castAt,
          over50:gaps.filter(t=>t>50).length, medianTickMs:intervals[Math.floor(intervals.length/2)],
          missed:intervals.reduce((n,ms)=>n+Math.max(0,Math.round(ms*.06)-1),0),
          tasks:tasks.filter(([v])=>v>window.castAt)};
      },toTitle);
      console.log("flight",port,fixture,JSON.stringify(flight));
      assert.ok(flight.artwork && flight.draws>30 && flight.medianTickMs>16 && flight.medianTickMs<17.5);
    } else if (capture) {
      await page.locator("#wilds-capture-title").waitFor();
      await page.locator(".wildz-overlay-dismiss").click();
    } else {
      await page.waitForTimeout(1700);
      await reopen();
    }

    // Include the tap and the complete work presentation, even after release.
    await page.evaluate(() => {
      const gl = WebGL2RenderingContext.prototype, link = gl.linkProgram;
      gl.linkProgram = function(...args) {
        window.links++;
        return link.apply(this, args);
      };
    });
    let before;
    for (const action of capture ? ["capture"] : [material, "bond"]) {
      if (action === "hay") {
        await satchel.tap();
        await page.locator('summary[aria-label="Allocate resources"]').tap();
      }
      if (action === "bond") before = await inspectBond();
      const target = capture ? page.locator(".wilds-capture-close") : button(action === "bond" ? /^Bond$/ : new RegExp("^Gather " + action, "i"));
      await target.waitFor();
      await page.waitForTimeout(320);
      let box = capture ? null : await pad.boundingBox();
      await page.evaluate(({action, material}) => {
        if (action !== "bond" && action !== "capture") {
          const satchel = document.querySelector('button[aria-label*="Satchel has"]');
          const observer = new MutationObserver(() => {
            if (!satchel.ariaLabel.includes("1 " + material)) return;
            window.credited = performance.now();
            observer.disconnect();
          });
          observer.observe(satchel, {attributes:true, attributeFilter:["aria-label"]});
        }
        for (const key of ["touch","position","redraw","move","next"]) delete opening.t[key];
        // Keep the full tap window, but also isolate browser delivery from
        // Playwright's visibility checks and wait for a stable target.
        window.press = undefined;
        window.addEventListener("pointerdown", () => { window.press = performance.now(); }, {capture:true, once:true});
        window.links = 0;
        window.start = performance.now();
      }, {action,material});
      await target.tap();
      if (capture) {
        await pad.waitFor();
        box = await pad.boundingBox();
      }
      const touch = {x: box.x + box.width / 2 + (action === "bond" ? 34 : -34), y: box.y + box.height / 2, id: 1};
      await session.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [touch]});
      if (lookAround) {
        // Keep walking as the work lands and turn the camera with a second
        // real touch. Measure recovery as well as the movement interval.
        const look = {x:203,y:420,id:2};
        const turn = type => session.send("Input.dispatchTouchEvent", {type,touchPoints:[touch,look]});
        await turn("touchStart");
        for(let i=1;i<=60;i++) {
          look.x=203+76*Math.sin(i/12);
          await turn("touchMove");
        }
      } else await page.waitForTimeout(960);
      await session.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
      await page.waitForTimeout(2300);
      const data = await page.evaluate(() => {
        const { frames, t, lost } = opening;
        const gaps = frames.filter(([at, dt]) => at + dt >= window.start).map(([,dt]) => dt).sort((a,b) => a-b);
        const after = document.querySelector(".wildz-minimap").ariaLabel.split(". ")[1];
        const end = performance.now();
        const draws = travel.draws.filter(([at]) => at >= window.start).map(([at]) => at);
        const drawTimes = [window.start,...draws,end];
        const drawGaps = drawTimes.slice(1).map((at,i) => at-drawTimes[i]);
        const intervals = opening.ticks.slice(1).flatMap(([at,stamp],i) =>
          at < window.start ? [] : [stamp - opening.ticks[i][1]]).sort((a,b) => a-b);
        const missed = intervals.reduce((sum,ms) => sum + Math.max(0, Math.round(ms*.06)-1),0);
        const headings=new Set(travel.draws.filter(([at])=>at>=window.start).map(([,heading])=>heading)).size;
        const steps=travel.moves.filter(at=>at>=window.start).length;
        return { headings, steps, pressToFirstDraw: draws.find(at=>at>=window.press)-window.press, shaderLinks: window.links, missed, draws:draws.length,
          medianTickMs: Number(intervals[Math.floor(intervals.length/2)]?.toFixed(3)),
          pressToCreditMs: window.credited >= window.press ? Math.round(window.credited-window.press) : undefined,
          worstDraw:Math.round(Math.max(...drawGaps)), drawStalls:drawGaps.filter(ms=>ms>50).length,
          creditMs:window.credited >= window.start ? Math.round(window.credited-window.start) : undefined,
          postCreditWorst:window.credited >= window.start ? Math.round(Math.max(...drawGaps.filter((_,i)=>drawTimes[i+1]>=window.credited))) : undefined,
          longTasks:opening.tasks.filter(([at])=>at>=window.start).length, frames: gaps.length, p95: gaps[Math.floor(.95*gaps.length)], max: gaps.at(-1),
          over50: gaps.filter(ms => ms > 50).length, touch: t.redraw - t.touch, moved: !lost && opening.before !== after };
      });
      console.log(port, capture ? fixture : material, action, JSON.stringify(data));
      if (process.argv.includes("--trace-field")) {
        const trace = await page.evaluate(() => window.fieldTrace
          .filter(item => item.at >= window.start || (item.phase === "long-frame" && item.at + item.ms >= window.start))
          .map(item => ({ ...item, at: Math.round(item.at - window.press) })));
        console.log("trace", port, material, action, JSON.stringify(trace));
      }
      if (lookAround) {
        assert.ok(data.headings>10 && data.steps>5,"expected both orbit and walking during the action");
        assert.ok(data.medianTickMs>16 && data.medianTickMs<17.5,"expected a 60 Hz display");
      }
      assert.ok(data.draws > 50, "expected sustained world draws during work and recovery");
      if (!capture && action !== "bond") assert.ok(Number.isFinite(data.creditMs) && Number.isFinite(data.pressToCreditMs),
        "satchel credit must appear after the gather press during the sample");
      assert.ok(data.moved && data.touch >= 0);
      if (capture) await verifyCapture();
      else assert.match(await satchel.getAttribute("aria-label"), new RegExp("1 " + material));
    }
    await reopen();
    if (capture) {
      await verifyCapture();
      assert.deepEqual(errors, []);
      console.log(port, fixture, "reopened");
      return;
    }
    assert.match(await satchel.getAttribute("aria-label"), new RegExp("1 " + material));
    const after = await inspectBond();
    console.log(port, material, "reopened", before, after);
    assert.equal(after, before + 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function main() {
  const browser = await chromium.launch({channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"]});
  try {
    if (process.argv.includes("--capture") || process.argv.includes("--battle-capture")) {
      for (const fixture of ["capsule","large"]) {
        const both = fixture==="large" ? [3271,3272] : [3272,3271];
        if (process.argv.includes("--reverse")) both.reverse();
        for (const port of process.argv.includes("--compare") ? both : [3271])
          await run(browser,"capture",fixture,port);
      }
      return;
    }
    const timberOnly = process.argv.includes("--repeat-timber");
    const otherMaterials = process.argv.includes("--repeat-stone-hay");
    for (const [material, fixture] of [["timber","wood"],["stone","stone"],["hay","hay"]]) {
      if ((timberOnly && material !== "timber") || (otherMaterials && material === "timber")) continue;
      // Complement --compare with two more independent pairs per material.
      // Reverse the first pair's order, then restore it for the last pair.
      const [first, second] = material === "stone" ? [3271,3272] : [3272,3271];
      const ports = timberOnly || otherMaterials ? [second, first, first, second]
        : process.argv.includes("--compare") ? [first, second] : [3271];
      for (const port of ports) await run(browser, material, fixture, port);
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
