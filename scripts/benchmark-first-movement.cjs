// Run against a production preview on 127.0.0.1:3271. See docs/performance/first-movement.md.
const { chromium } = require("playwright");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const directory = "output/playwright/first-move";
const receipt = readFileSync("tests/support/receiz-kai-receipt.json", "utf8");

function report(results) {
  const median = values => {
    const sorted = values.sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  console.table([...new Set(results.map(run => run.mode))].map(mode => {
    const runs = results.filter(run => run.mode === mode);
    const gaps = runs.flatMap(({ t, frames }) => frames.filter(([at]) => at < t.redraw).map(([, ms]) => ms));
    // Exclude the React world mount after the snapshot is ready. This
    // isolates repeated inventory batches on cold and offline restores.
    const restoring = runs.flatMap(({t, frames}) => frames.filter(([at]) =>
      at >= t[1] && at < t[3] && (mode === "cold" || mode === "offline")));
    const targetMs = mode === "offline" ? 400 : 650;
    const playable = runs.flatMap(({ t, frames }) => frames.filter(([at]) => at >= t.world && at < t.world + 1000));
    return {
      mode, runs: runs.length, worldMs: median(runs.map(({ t }) => t.world)),
      movementMs: median(runs.map(({ t }) => t.redraw)),
      touchMs: median(runs.map(({ t }) => t.redraw - t.touch)),
      under10ms: runs.filter(({ t }) => t.redraw - t.touch < 10).length,
      targetMs,
      underTarget: runs.filter(({ t }) => t.redraw < targetMs).length,
      worstTouchMs: Math.max(...runs.map(({ t }) => t.redraw - t.touch)),
      over50: gaps.filter(ms => ms > 50).length, over100: gaps.filter(ms => ms > 100).length,
      worstGapMs: Math.max(...gaps), excessMs: gaps.reduce((sum, ms) => sum + Math.max(0, ms - 50), 0),
      playableOver50: playable.filter(([, ms]) => ms > 50).length,
      worstRestoreGapMs: restoring.length ? Math.max(...restoring.map(([, ms]) => ms)) : null
    };
  }));
}

function measureOpening(receipt) {
  // Use the same signed, counterless test receipt as the SDK cold-reopen test.
  const key = "receiz.kai.resumption.v1";
  if (receipt && !localStorage.getItem(key)) localStorage.setItem(key, receipt);
  const t = {}, frames = [], tasks = [], now = () => Math.round(performance.now());
  const stats = { draws: 0, triangles: 0, textures: 0, programs: 0, releasedBeforeDraw: 0, vaos: 0 };
  // Keep the browser's animation timeline separate from callback execution
  // time. Late JS can run just before the next callback and obscure a miss.
  const ticks = [];
  window.opening = { t, frames, ticks, tasks, stats };
  stats.expeditionReads = 0;
  stats.expeditionRanges = 0;
  for (const method of ["get", "getAllKeys"]) {
    const original = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function(...args) {
      const key = method === "get" ? args[0] : args[0]?.lower;
      if (this.name === "meta" && typeof key === "string" && key.startsWith('["wildz.crew.expedition.v1",')) {
        stats[method === "get" ? "expeditionReads" : "expeditionRanges"]++;
      }
      return original.apply(this, args);
    };
  }
  document.addEventListener("webglcontextlost", () => { window.opening.lost = true; }, true);
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) tasks.push([Math.round(e.startTime), Math.round(e.duration)]);
  }).observe({ type: "longtask", buffered: true });
  let last = 0;
  function frame(stamp) {
    const at = performance.now();
    ticks.push([at, stamp]);
    if (last) frames.push([Math.round(last), Math.round(at - last)]);
    last = at;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const contexts = new Set();
  const worldCanvases = new WeakSet();
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const context = getContext.call(this, type, ...args);
    if (type === "webgl2" && context && !t.world) {
      t.context ??= now();
      if (this.closest(".wilds-canvas-wrap")) worldCanvases.add(this);
      contexts.add(context);
      stats.contexts = contexts.size;
    }
    return context;
  };
  for (const dimension of ["width", "height"]) {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dimension);
    Object.defineProperty(HTMLCanvasElement.prototype, dimension, {
      ...descriptor, set(value) {
        if (!t.world && worldCanvases.has(this)) {
          stats.resizes ??= [];
          stats.resizes.push([dimension, value, now()]);
        }
        descriptor.set.call(this, value);
      }
    });
  }
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ["drawElements", "drawElementsInstanced", "drawArrays", "drawArraysInstanced",
    "createTexture", "createVertexArray", "linkProgram", "deleteProgram"]) {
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
        if (name === "deleteProgram" && args[0] && t.draw === undefined) stats.releasedBeforeDraw++;
        if (name === "linkProgram") { t.link ??= now(); stats.programs++; }
      }
      return original.apply(this, args);
    };
  }
  // The terrain crop follows the unrounded player even beyond authored routes.
  const proto = CanvasRenderingContext2D.prototype, drawImage = proto.drawImage;
  let previous;
  proto.drawImage = function(...args) {
    if (args.length === 9 && this.canvas.parentElement?.classList.contains("wildz-minimap")) {
      if (previous && t.touch && (previous[0] !== args[1] || previous[1] !== args[2])) t.position ??= now();
      previous = [args[1], args[2]];
    }
    return drawImage.apply(this, args);
  };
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
    const label = document.querySelector(".wildz-minimap");
    window.opening.before = label.getAttribute("aria-label").split(". ")[1];
    const motion = new MutationObserver(() => {
      if (label.getAttribute("aria-label").split(". ")[1] === window.opening.before) return;
      t.move = now();
      motion.disconnect();
      requestAnimationFrame(() => { t.next = now(); });
    });
    motion.observe(label, { attributes: true, attributeFilter: ["aria-label"] });
  }, true);
}

// A browser callback alone does not tell us if the game submitted a draw.
// Record the first world draw per callback interval, plus the heading and
// minimap movement independently, during simultaneous two-finger input.
function observeTravel() {
  const draws = [], moves = [];
  let lastFrame = -1, x, z;
  window.travel = {draws, moves};
  const gl = WebGL2RenderingContext.prototype;
  const views = new WeakSet();
  const lookup = gl.getUniformLocation, matrix = gl.uniformMatrix4fv, bind = gl.bindFramebuffer;
  let surface = null, camera, sampled = -1;
  gl.bindFramebuffer = function(target, buffer) {
    if (target !== this.READ_FRAMEBUFFER && this.canvas.closest?.(".wilds-canvas-wrap")) surface = buffer;
    return bind.apply(this, arguments);
  };
  gl.getUniformLocation = function(program, name) {
    const loc = lookup.apply(this, arguments);
    if (loc && name === "viewMatrix") views.add(loc);
    return loc;
  };
  gl.uniformMatrix4fv = function(loc, transpose, values) {
    const frame = window.opening?.frames.length;
    if (surface === null && frame !== sampled && views.has(loc) && this.canvas.closest?.(".wilds-canvas-wrap")) {
      sampled = frame;
      camera = Math.round(Math.atan2(values[2], values[10])*10000);
    }
    return matrix.apply(this, arguments);
  };
  for (const name of ["drawArrays", "drawElements", "drawElementsInstanced", "drawArraysInstanced"]) {
    const original = gl[name];
    gl[name] = function() {
      const opening = window.opening;
      if (opening?.t.world && surface === null && lastFrame !== opening.frames.length && this.canvas.closest?.(".wilds-canvas-wrap")) {
        lastFrame = opening.frames.length;
        draws.push([performance.now(), camera]);
      }
      return original.apply(this, arguments);
    };
  }
  const ctx = CanvasRenderingContext2D.prototype, draw = ctx.drawImage;
  ctx.drawImage = function(...args) {
    if (args.length === 9 && this.canvas.closest(".wildz-minimap") && (x !== args[1] || z !== args[2])) {
      x = args[1]; z = args[2];
      moves.push(performance.now());
    }
    return draw.apply(this, args);
  };
}

// Read-only wallet navigation. Count the retained inventory through
// the actual ledger UI, then require a fresh HUD draw after closing.
async function exerciseLedger(page, touch, cards) {
  const begin = await page.evaluate(() => performance.now());
  await page.locator(".wilds-wallet-instrument").tap();
  await page.getByRole("tab", {name: "Ledger"}).tap();
  const ledger = page.locator("#wilds-wallet-panel-ledger");
  const creatures = ledger.getByRole("button", {name:/^Creatures/});
  await creatures.tap();
  assert.equal(await creatures.locator("b").innerText(), String(cards));
  await ledger.getByRole("button", {name:"Older", exact:true}).tap();
  await ledger.getByRole("button", {name:"Newer", exact:true}).tap();
  await ledger.getByRole("button", {name:/^Gameplay/}).tap();
  await page.getByRole("button", {name:"Close sovereign wallet"}).last().tap();
  await ledger.waitFor({state:"detached"});
  const start = await page.evaluate(() => performance.now());
  await touch("touchStart", -31);
  await touch("touchMove", -36);
  try {
    await page.waitForFunction(at => window.travel.moves.some(t => t > at) &&
      window.travel.draws.some(([t]) => t > window.travel.moves.find(m => m > at)), start, {timeout:3000});
  } finally { await touch("touchEnd"); }
  return page.evaluate(({begin,start}) => {
    const moved = window.travel.moves.find(t => t > start);
    const drawn = window.travel.draws.find(([t]) => t > moved)[0];
    const intervals = window.opening.ticks.slice(1).flatMap(([at,stamp], i) => {
      const [prev,before] = window.opening.ticks[i];
      return at>=begin && prev<=drawn ? [[at-prev,stamp-before]] : [];
    });
    return {intervals, resumeMs:drawn-start};
  }, {begin,start});
}

// Optional, isolated stress run. Count outstanding allocations without
// retaining any WebGL handles. A missing delete is a pressure indicator,
// not proof of a GPU leak (the browser also collects unreachable handles).
function observeMemory() {
  const gl = WebGL2RenderingContext.prototype;
  const live = {}, peak = {}, samples = [];
  for (const kind of ["Texture", "Buffer", "VertexArray", "Program", "Framebuffer", "Renderbuffer"]) {
    const created = new WeakSet();
    live[kind] = peak[kind] = 0;
    const create = gl["create"+kind], release = gl["delete"+kind];
    gl["create"+kind] = function() {
      const handle = create.apply(this, arguments);
      if (handle) {
        created.add(handle);
        peak[kind] = Math.max(peak[kind], ++live[kind]);
      }
      return handle;
    };
    gl["delete"+kind] = function(handle) {
      if (created.delete(handle)) live[kind]--;
      return release.apply(this, arguments);
    };
  }
  window.rosterMemory = {live,peak,samples};
  let frame = 0;
  function tick() {
    if (window.opening?.t.world && frame++ % 60 === 0)
      samples.push({ms: Math.round(performance.now()), heap:performance.memory.usedJSHeapSize, ...live});
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function sample(context, origin, mode, screenshot, fixedHold, cellular, travel, ledger, direction = 1, memory = false, cpuRate = 1, cards = 1000) {
  await context.setOffline(mode === "offline");
  const page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => {
    if (e.type() === "error" && !/Failed to load resource/.test(e.text())) errors.push(e.text());
  });
  const visitor = mode === "visitor";
  const noHead = mode === "no-head";
  const observations = [];
  if (visitor || noHead) page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === "https://receiz.com" && url.pathname === "/api/kai/head") observations.push(response.status());
  });
  if (travel || ledger) await page.addInitScript(observeTravel);
  if (memory) await page.addInitScript(observeMemory);
  await page.addInitScript(measureOpening, visitor || noHead ? null : receipt);
  const session = await context.newCDPSession(page);
  if (cellular && mode !== "offline") {
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", {
      offline: false, latency: 55, downloadThroughput: 2_000_000,
      uploadThroughput: 1_000_000, connectionType: "cellular4g"
    });
  }
  if (cpuRate !== 1) await session.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
  await page.goto(origin, { waitUntil: "commit" });
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), mode === "offline");
  await page.waitForFunction(() => window.opening?.t.world);
  const box = await page.evaluate(() => document.querySelector(".wildz-dpad").getBoundingClientRect().toJSON());
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const touch = (type, dx) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y, id: 1 }]
  });
  if (travel) {
    const stick = {x:x+box.width*.1, y, id:1}, look = {x:203,y:420,id:2};
    const send = (type,touchPoints) => session.send("Input.dispatchTouchEvent",{type,touchPoints});
    await send("touchStart",[stick]);
    await send("touchStart",[stick,look]);
    const steps = memory && mode !== "new" ? 1080 : 360;
    for (let i=0; i<steps; i++) {
      const distance = i<80 ? .1 : i<140 ? .25 : .435;
      const angle = i<155 ? 0 : i<235 ? -.8 : i<305 ? .55 : i<360 ? 1.6 : 1.6+(i-360)*Math.PI/90;
      stick.x = x + box.width*distance*Math.cos(angle);
      stick.y = y + box.height*distance*Math.sin(angle);
      look.x = 203+85*Math.sin(i/17);
      await send("touchMove",[stick,look]);
    }
    await page.evaluate(()=>{ window.travel.end=performance.now(); });
  } else {
    await touch("touchStart", direction * 31);
    await touch("touchMove", direction * 36);
  }
  if (travel || fixedHold) {
    // Keep input duration independent of travel speed. A fractional step can
    // move the drawn map long before the whole-metre label changes.
    if (!travel) await page.waitForTimeout(1250);
    assert.ok(await page.evaluate(() => window.opening.t.next));
  } else {
    await page.waitForFunction(() => window.opening.t.next, null, { timeout: 3000 });
    await page.waitForTimeout(450);
  }
  await touch("touchEnd");
  await page.waitForTimeout(650);
  const result = await page.evaluate(expected => {
    const { t } = window.opening;
    const scripts = performance.getEntriesByType("resource").filter(e => e.name.includes(".js") && e.startTime < t.world);
    const canvas = document.querySelector(".wilds-canvas-wrap canvas");
    return { ...window.opening, travel:window.travel, after: document.querySelector(".wildz-minimap").getAttribute("aria-label").split(". ")[1],
      hasThousand: new RegExp("/\\s*" + expected + "\\b").test(document.body.innerText), worker: !!navigator.serviceWorker.controller,
      buffer: [canvas.width, canvas.height], heap: performance.memory.usedJSHeapSize,
      js: scripts.reduce((sum, e) => sum + e.decodedBodySize, 0) };
  }, cards);
  result.cards = cards;
  result.cpuRate = cpuRate;
  if (cpuRate !== 1) await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (travel) {
    const {draws, moves, end} = result.travel;
    const frames = draws.filter(([at]) => at <= end);
    const gaps = frames.map(([at],i) => at - (i ? frames[i-1][0] : result.t.world));
    assert.ok(frames.length>100, "expected sustained full-scene draws");
    gaps.push(end-frames.at(-1)[0]);
    const headings = new Set(frames.map(f=>f[1]).filter(Number.isFinite)).size;
    const changed = moves.filter(at=>at>=result.t.touch && at<=end).length;
    assert.ok(headings>50 && changed>10, "both the camera and player must move");
    console.log(mode, "travel", {frames:frames.length, headings, changed,
      worst:Math.round(Math.max(...gaps)), stalls:gaps.filter(ms=>ms>50).length});
  }
  if (memory) {
    // Force collection only after the measured interval and touch release.
    const before = await session.send("Runtime.getHeapUsage");
    await session.send("HeapProfiler.collectGarbage");
    const after = await session.send("Runtime.getHeapUsage");
    const dom = await session.send("Memory.getDOMCounters");
    result.memory = {...await page.evaluate(() => window.rosterMemory), before, after, dom};
    console.log(mode,"retained MiB", (after.usedSize/1048576).toFixed(1), "nodes",dom.nodes);
  }
  // A screenshot can pause the compositor during the following input.
  if (screenshot && !ledger) await page.screenshot({ path: screenshot });
  assert.equal(result.stats.contexts, 1, "opening must share a single WebGL context");
  assert.ok(!result.lost && result.stats.triangles > 0 && result.buffer.every(size => size > 0));
  assert.ok(result.t.draw <= result.t.world && result.t.position >= result.t.touch && result.t.redraw >= result.t.position);
  assert.notEqual(result.before, result.after);
  if (noHead) {
    assert.deepEqual(observations, []);
    assert.equal(await page.evaluate(() => localStorage.getItem("receiz.kai.resumption.v1")), null);
  }
  if (visitor) assert.ok(observations.includes(200), "missing first public time observation");
  if (mode === "cold" || mode === "offline") assert.ok(result.hasThousand);
  if (mode === "offline") assert.ok(result.worker);
  if (mode === "new") {
    await page.getByRole("button", { name: /Open profile for/ }).first().tap();
    const start = Date.now();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles(
      cards === 5000 ? "tmp/gameplay-soak-startup-5000.png" : "tmp/gameplay-soak-startup.png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"), undefined, {timeout:90000});
    result.importMs = Date.now() - start;
    await page.waitForTimeout(2000);
  }
  if (!visitor && !noHead && mode !== "offline") await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((_, reject) => setTimeout(() => reject(Error("No active worker")), 20000))
  ]));
  if (ledger && mode === "offline") {
    result.ledger = await exerciseLedger(page, touch, cards);
    const {intervals, resumeMs} = result.ledger;
    console.log("ledger", {worst: Math.max(...intervals.map(([gap]) => gap)), resumeMs});
  }
  if (mode === "cold") await page.waitForTimeout(1600);
  await page.close();
  assert.deepEqual(errors, []);
  return { mode, ...result };
}

async function main() {
  const { createReceizLocalDiagnostics } = await import("@receiz/sdk/testing");
  const [label = "run", count = "7", ...options] = process.argv.slice(2);
  assert.match(label, /^[a-zA-Z0-9_-]+$/);
  assert.ok(options.every(option => ["--compare", "--three", "--visitor", "--no-head", "--fixed-hold", "--cellular", "--travel", "--ledger", "--repeat-offline", "--interleave", "--reverse", "--memory", "--large", "--cpu2"].includes(option)));
  const visitor = options.includes("--visitor");
  const noHead = options.includes("--no-head");
  const reopen = options.includes("--repeat-offline");
  if (options.includes("--memory")) assert.ok(options.includes("--travel") || options.includes("--fixed-hold"),
    "Use --memory with --travel or --fixed-hold");
  if (reopen) {
    assert.ok(options.includes("--fixed-hold") && !noHead && !visitor && !options.includes("--travel") && !options.includes("--ledger"),
      "Use --repeat-offline with --fixed-hold on a restored launch run");
  }
  assert.ok(!(visitor && noHead));
  assert.ok(Number.isSafeInteger(+count) && +count > 0);
  mkdirSync(directory, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-precise-memory-info"] });
  const builds = [{ label, origin: "http://127.0.0.1:3271", results: [] }];
  if (options.includes("--three")) builds.push({ label: label + "-prior", origin: "http://127.0.0.1:3273", results: [] });
  if (builds.length > 1 || options.includes("--compare")) builds.unshift({ label: label + "-base", origin: "http://127.0.0.1:3272", results: [] });
  const desktop = label.includes("desktop");
  try {
    console.log(browser.version());
    // Alternate pairs or cycle through all six three-build permutations.
    // Every launch sequence gets its own independent profile.
    const orders = builds.length === 3
      ? [[0,1,2], [2,1,0], [1,2,0], [0,2,1], [2,0,1], [1,0,2]]
      : builds.length === 2 ? [[0,1], [1,0]] : [[0]];
    const interleave = options.includes("--interleave");
    if (interleave) assert.ok(reopen && builds.length === 2, "Interleave requires two builds and --repeat-offline");
    for (let i = 0; i < +count; i++) {
      const order = [...orders[i % orders.length]];
      if (options.includes("--reverse")) order.reverse();
      const profiles = new Map();
      // Repeated forward holds eventually reach a non-climbable slope.
      // Retrace the same path on alternate reopens. Each page must still
      // restore the previous coordinate and move with a single real press.
      const modes = noHead ? ["no-head"] : visitor ? ["visitor"] :
        ["new", "cold", ...Array(reopen ? 10 : 1).fill("offline")];
      // A long sequence can give one build a different thermal/load window.
      // Alternate the launch order each step while keeping storage isolated.
      const plan = interleave
        ? modes.flatMap((_, step) => (step % 2 ? [...order].reverse() : order).map(index => [index, step]))
        : order.flatMap(index => modes.map((_, step) => [index, step]));
      for (const [index, step] of plan) {
        const mode = modes[step];
        const { label: name, origin, results } = builds[index];
        if (!profiles.has(index)) {
          console.log(name, i + 1);
          const context = await browser.newContext({
            viewport: desktop ? { width: 1366, height: 768 } : { width: 390, height: 844 },
            isMobile: !desktop, hasTouch: true, deviceScaleFactor: desktop ? 1 : 2
          });
          await context.route("**/*", route => {
            const url = new URL(route.request().url());
            // WebKit routes local verifier workers through this handler, too.
            if (url.protocol === "blob:" && url.origin === origin) return route.continue();
            // Leave recovery unanswered for the life of this disposable page.
            // The real joystick, player position and redraw must still progress.
            if (noHead && url.pathname === "/api/kai/head") return;
            if (visitor && url.origin === "https://receiz.com" && url.pathname === "/api/kai/head" &&
              route.request().method() === "GET") return route.continue();
            return url.origin === origin && !url.pathname.startsWith("/api/")
              ? route.continue() : route.fulfill({ status: 503, json: { ok: false } });
          });
          profiles.set(index, context);
        }
        const context = profiles.get(index);
        const direction = reopen && mode === "offline" && step % 2 === 0 ? -1 : 1;
        const result = await sample(context, origin, mode, i === 0 && step <= 2 && directory + "/" + name + "-" + mode + ".jpg", options.includes("--fixed-hold"), options.includes("--cellular"), options.includes("--travel"), options.includes("--ledger"), direction, options.includes("--memory"),
          options.includes("--cpu2") ? 2 : 1, options.includes("--large") ? 5000 : 1000);
        if (mode === "offline") assert.equal(result.before, results.at(-1).after);
        // Aggregate after the page closes. No diagnostics code in the game loop.
        const diagnostics = createReceizLocalDiagnostics();
        diagnostics.duration("input", result.t.redraw - result.t.touch);
        for (const [, ms] of result.frames) diagnostics.duration("frame", ms);
        for (const [, ms] of result.tasks) diagnostics.duration("mainThread", ms);
        const { samples, maxMs } = diagnostics.report();
        results.push({ ...result, diagnostics: { samples, maxMs } });
        console.log(i, mode, result.t.world, result.t.redraw, result.t.redraw - result.t.touch, result.importMs ?? "");
        writeFileSync(directory + "/" + name + ".json", JSON.stringify(results));
        if (mode === "new") {
          // Keep IndexedDB and its non-exportable keys. Routing disables the
          // HTTP cache. Drop only this disposable profile's app shell.
          const empty = await context.newPage();
          const session = await context.newCDPSession(empty);
          await session.send("Storage.clearDataForOrigin", { origin, storageTypes: "service_workers,cache_storage" });
          await empty.close();
        }
        if (step === modes.length - 1) await context.close();
      }
    }
    for (const build of builds) {
      console.log(build.label);
      report(build.results);
    }
  } finally { await browser.close(); }
}
module.exports = { measureOpening, observeTravel };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
