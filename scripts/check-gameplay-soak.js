// Run node scripts/prepare-gameplay-soak.mjs after pnpm test, then start the
// production build on 127.0.0.1:3197. Use a mobile-capable Playwright browser.
// playwright-cli run-code --filename scripts/check-gameplay-soak.js
// This measures browser callback intervals and Web Audio buffers, not display
// presentation or speaker output. All writes stay in disposable contexts.
// For the deck test prepare with --edge, then pass modes: ["edge"].
// Use deckTrips:10 and deckScreenshots:false to measure repeated crossings without PNG capture.
// Optional durationMs measures active browser time per mode. The callback receives compact
// snapshots between rounds, without retaining one array entry per frame.
// Set trace=true to correlate slow frames with browser tasks and check
// anonymous card traffic during the simulated 503. Never retain card IDs.
// immediateBuild minimizes the builder while the local save is still in flight.
// recoverGraphics=true deliberately loses and restores each active canvas in isolation.
// marketTrips repeats all Market tabs and the return to gameplay in each round.
// hud="panels" isolates repeated taps in a stationary scene for memory comparisons.
// For a local shared room prepare --seat=N for each player starting at 1.
// Pass {players:4, staggerMs:10000, durationMs:180000} to duel in pairs,
// then build and explore. Use an isolated server with external writes blocked.
// Local guests share live room activity. Their plans remain in local custody.
// hud=true exercises Mission, crew, map, profile and lead switching. Trace
// reports live GPU objects without retaining their handles or frame samples.
(async function gameplay(page, {players=0, staggerMs=0, durationMs=0, marketTrips=1, hud=false, recoverGraphics=false, trace=false, immediateBuild=false, modes=["flight","swim"], virtualAudio=false, deckTrips=1, deckScreenshots=true, report, seat=0, rendezvous}={}) {
  if (players) {
    if (![2,4,6,8].includes(players) || !Number.isSafeInteger(staggerMs) || staggerMs < 0) throw Error("Expected 2, 4, 6 or 8 players and nonnegative staggerMs");
    const handles = new Map();
    const outcomes = new Map();
    const meet = async ({p, seat, button, tap, pad, phase}) => {
      await phase("together");
      const heartbeat = await p.waitForResponse(r => r.url().endsWith("/api/wilds/multiplayer/session") && r.ok(), {timeout:15_000});
      const {actor} = await heartbeat.json();
      if (!actor?.practice || !actor.handle) throw Error("Expected a disposable guest");
      handles.set(seat, actor.handle);
      const peer = seat % 2 ? seat + 1 : seat - 1;
      const limit = Date.now() + 45_000 + players * staggerMs;
      while (handles.size < players && Date.now() < limit) await p.waitForTimeout(125);
      if (new Set(handles.values()).size !== players) throw Error("Missing or duplicate guest in the shared room");
      await tap(/^Open global live explorers/);
      const row = p.locator(".wilds-live-player-list button").filter({hasText:handles.get(peer)});
      await row.waitFor({timeout:12_000});
      if (seat % 2) {
        await row.tap();
        await tap(/^Friendly battle/);
      } else {
        await tap(/^Close live roster/);
        await button(/^Accept battle/).waitFor({timeout:16_000});
        await tap(/^Accept battle/);
      }
      await phase("duel");
      const duel = p.locator(".wilds-pvp-battle");
      const done = button(/^Return to world/);
      await duel.waitFor({timeout:20_000});
      const attacks = duel.locator(".wilds-pvp-actions button");
      for (let i=0; i<18 && !await done.isVisible(); i++) {
        const strike = attacks.nth(i%3 ? 0 : 1);
        if (await strike.isEnabled({timeout:700}).catch(()=>false)) {
          await strike.tap({timeout:750}).catch(async error => { if (!await done.isVisible()) throw error; });
        }
        await p.waitForTimeout(380);
      }
      if (seat % 2 && await button(/^Leave$/).isVisible()) {
        await tap(/^Leave$/);
        await tap(/^Forfeit duel$/);
      }
      await done.waitFor({timeout:20_000});
      outcomes.set(seat,await duel.locator(".wilds-pvp-result strong").innerText());
      await tap(/^Return to world/);
      await pad.waitFor();
    };
    const games = await Promise.allSettled(Array.from({length:players}, async (_,index) => {
      const seat = index + 1;
      if (staggerMs) await page.waitForTimeout(index * staggerMs);
      const [result] = await gameplay(page,{seat, modes:["flight"], hud:true, trace:true, durationMs,
        marketTrips, virtualAudio, immediateBuild, rendezvous:meet, report});
      return {...result, seat, outcome:outcomes.get(seat)};
    }));
    const failures = games.filter(game => game.status === "rejected").map(game => game.reason);
    if (failures.length) throw new AggregateError(failures,"Player session failed");
    const results = games.map(game => game.value);
    for (let i=0; i<players; i+=2) {
      const pair=results.slice(i,i+2).map(game=>game.outcome).sort().join("/");
      if (pair!=="Duel complete/Victory" && pair!=="Draw/Draw") throw Error("Duel results disagree for seats "+(i+1)+" and "+(i+2));
    }
    return results;
  }
  if (!Number.isInteger(seat) || seat < 0 || seat > 8 || (seat && (modes.length !== 1 || modes[0] !== "flight"))) throw Error("Expected a flight seat from 1 to 8");
  if (!Number.isSafeInteger(marketTrips) || marketTrips < 1) throw Error("Expected a positive number of Market round trips");
  const origin = "http://127.0.0.1:3197";
  const results = [];
  for (const mode of modes) {
    const context = await page.context().browser().newContext({
      serviceWorkers: "block", viewport: {width: 390, height: 844}, isMobile: true,
      hasTouch: true, deviceScaleFactor: 2,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
    });
    try {
      const p = await context.newPage();
      const errors = [], replies = [], plans = [], movements = [];
      p.on("pageerror", error => errors.push(error.message));
      p.setDefaultTimeout(5000);
      let updates = 0, revisits = 0, placements = 0;
      const cardTraffic = {reads:0,writes:0};
      if (trace) await p.addInitScript(() => {
        const slow = [], tasks = [];
        // Times share the browser performance origin. Capture the first
        // stalls even when a later round runs long or the screen changes.
        window.soakTrace = {slow,tasks};
        const supported = PerformanceObserver.supportedEntryTypes;
        const type = supported.includes("long-animation-frame") ? "long-animation-frame" : "longtask";
        if (!supported.includes(type)) return;
        const observer = new PerformanceObserver(list => {
          for (const item of list.getEntries()) {
            if (!window.soak?.phase) continue;
            tasks.push({at:Math.round(item.startTime), ms:Math.round(item.duration),
              scripts:item.scripts?.slice(0,6).map(s => ({
                at:Math.round(s.executionStart), ms:Math.round(s.duration),
                source:s.sourceURL?.split("/").pop()?.split("?")[0], offset:s.sourceCharPosition, invoker:s.invoker
              }))});
            if (tasks.length === 64) { observer.disconnect(); break; }
          }
        });
        observer.observe({type});
      });
      if (trace) await p.addInitScript(() => {
        const prototype = WebGL2RenderingContext.prototype;
        const gpu = window.soakGpu = {};
        // On loss every resource in that context is invalid, including when
        // Fiber retires a detached canvas. Other contexts remain live.
        const contexts = new WeakMap();
        const resources = gl => {
          let tracked = contexts.get(gl);
          if (tracked) return tracked;
          tracked = {};
          contexts.set(gl,tracked);
          gl.canvas.addEventListener("webglcontextlost", () => {
            for (const [type, objects] of Object.entries(tracked)) {
              gpu[type] -= objects.count;
              delete tracked[type];
            }
          });
          return tracked;
        };
        for (const type of ["Buffer","Texture","VertexArray","Program"]) {
          gpu[type] = 0;
          for (const prefix of ["create","delete"]) {
            const method = prefix+type, original = prototype[method];
            prototype[method] = function(...args) {
              const value = original.apply(this,args);
              const tracked = resources(this);
              if (prefix==="create" && value) {
                const objects = tracked[type] ??= {live:new WeakSet(),count:0};
                objects.live.add(value);
                objects.count++;
                gpu[type]++;
              }
              if (prefix==="delete" && tracked[type]?.live.delete(args[0])) {
                tracked[type].count--;
                gpu[type]--;
              }
              return value;
            };
          }
        }
      });
      const onLand = mode === "flight" || mode === "dense";
      const start = onLand ? [6176,-34860] : [4996,4932];
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (trace && url.pathname.startsWith("/api/cards/")) {
          if (route.request().method() === "GET") cardTraffic.reads++;
          else cardTraffic.writes++;
        }
        if (seat) {
          if (url.pathname === "/api/wilds/atlas") updates++;
          if (url.pathname.startsWith("/api/wilds/multiplayer/") || url.pathname === "/api/wilds/atlas"
            || (url.pathname === "/api/auth/wildz/session" && route.request().method() === "GET")) return route.continue();
          return route.fulfill({status:503, json:{ok:false}});
        }
        if (url.pathname !== "/api/wilds/atlas") return route.fulfill({status:503, json:{ok:false}});
        updates++;
        const lastSeenAt = new Date().toISOString();
        const players = Array.from({length:1000}, (_,i) => ({
          playerId:"peer-"+i, handle:"peer"+i, style:"female", status:"available", practice:false, heading:0, lastSeenAt,
          activeCard:{proofDigest:"digest-"+i, name:"Fern", formId:"mintcub-1", stats:{health:33,power:21}},
          x:start[0] - 2 - i%30*3 + updates%6*.04, z:i<30 ? start[1]-1-Math.floor(i*.5) : i*8, roamingCreatures:[]
        }));
        return route.fulfill({json:{ok:true, players, clusters:[]}});
      });
      // Chromium's optional silent sink renders Web Audio in real time even
      // when a headless host has no active physical output. Test context only.
      if (virtualAudio) await p.addInitScript(() => {
        if (!("sinkId" in AudioContext.prototype)) throw Error("No virtual audio sink");
        window.AudioContext = class extends AudioContext {
          constructor(options) { super({...options, sinkId:{type:"none"}}); }
        };
      });
      await p.addInitScript(timed => {
        const log = window.soak = {phase:"", frames:0, activeMs:0, phases:{}, inputs:{}, clips:[], lost:0, restored:0};
        // Keep one current sample per input for trend comparisons across
        // long sessions. Never retain events, DOM nodes or a growing trace.
        let clicks = 0;
        if (timed) document.addEventListener("click", () => { clicks++; }, true);
        const record = (series, key, ms) => {
          const stats = series[key] ??= {counts:new Uint32Array(1001),n:0,max:0,over33:0,over50:0};
          stats.counts[Math.min(1000,ms)]++;
          stats.n++;
          if (series === log.inputs) stats.last = ms;
          stats.max=Math.max(stats.max,ms);
          if (ms>33) stats.over33++;
          if (ms>50) stats.over50++;
        };
        const summarize = ({counts,n,max,over33,over50,last}) => {
          let seen=0;
          const p95=counts.findIndex(count=>(seen+=count)>=Math.ceil(n*.95));
          return {n,p95,max,over33,over50,last};
        };
        // Only fixed automation labels reach this probe. Keep bounded timing
        // histograms and the worst gap per phase, never a list of interactions.
        const actions = {}, gaps = {};
        let target, action;
        log.armAction = label => { target = label; };
        if (timed) document.addEventListener("click", () => {
          const label = target;
          target = undefined;
          if (!label) return;
          const start = performance.now();
          action = {label, start, phase:log.phase};
          requestAnimationFrame(() => record(actions,label,Math.round(performance.now()-start)));
        }, true);
        // Only arm probes for the panel being exercised. The next rAF is a
        // rendering opportunity, not a measurement of physical presentation.
        log.probe = (key,selector) => {
          log.cancelProbe?.();
          const scope = new AbortController();
          let start;
          const observer = new MutationObserver(() => {
            if (!document.querySelector(selector)) return;
            observer.disconnect();
            requestAnimationFrame(()=>record(log.inputs,key+" click to ready frame",Math.round(performance.now()-start)));
          });
          const options = {once:true,capture:true,signal:scope.signal};
          document.addEventListener("pointerdown", () => {
            const down = performance.now();
            requestAnimationFrame(()=>record(log.inputs,key+" press to frame",Math.round(performance.now()-down)));
          },options);
          document.addEventListener("click", () => {
            start=performance.now();
            observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
          },options);
          log.cancelProbe = () => {scope.abort();observer.disconnect();};
        };
        log.summary = () => ({
          ...(window.soakTrace && {trace:window.soakTrace,gpu:window.soakGpu}),
          clicks, frames:log.frames, activeMs:Math.round(log.activeMs), lost:log.lost, restored:log.restored, lastLoss:log.lastLoss,
          phases:Object.entries(log.phases).map(([phase,stats])=>({phase,...summarize(stats)})),
          gaps,
          actions:Object.entries(actions).map(([label,stats])=>({label,...summarize(stats)})),
          inputs:Object.entries(log.inputs).map(([input,stats])=>({input,...summarize(stats)})),
          inlineImagePreloads:document.head.querySelectorAll('link[rel="preload"][as="image"][href^="data:image/"]').length,
          heap:performance.memory?.usedJSHeapSize, nodes:document.getElementsByTagName("*").length,
          canvases:Array.from(document.querySelectorAll("canvas")).slice(0,3).map(c=>[c.clientWidth,c.clientHeight,c.width,c.height])
        });
        document.addEventListener("webglcontextlost", event => {
          const surface = event.target.closest(".wilds-world-map") ? "atlas"
            : event.target.closest(".wilds-canvas-wrap") ? "world" : "other";
          log.lost++;
          log.lastLoss = {surface, phase:log.phase, frame:log.frames, at:Math.round(performance.now())};
        }, true);
        document.addEventListener("webglcontextrestored", () => log.restored++, true);
        let last;
        function frame(now) {
          if (last && log.phase) {
            // A suspended host must not qualify hours of gameplay. Charge at
            // most 250 ms per callback, keeping every gap in the timing data.
            log.activeMs += Math.min(250,now-last);
            const ms = Math.round(now-last);
            record(log.phases,log.phase,ms);
            if(ms>50) {
              if (ms > (gaps[log.phase]?.ms ?? 0)) {
                gaps[log.phase] = {ms, frame:log.frames, at:Math.round(last),
                  ...(action?.phase === log.phase && {lastClick:action.label, clickOffset:Math.round(action.start-last)})};
              }
              const slow = window.soakTrace?.slow;
              if (slow && slow.length < 64) slow.push({
                phase:log.phase, frame:log.frames, at:Math.round(last), ms, callback:Math.round(performance.now())
              });
            }
            log.frames++;
          }
          last = now;
          if (timed || log.frames < 10000) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        const play = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          if (this.buffer?.sampleRate === 24000 && !this.loop) {
            const clip = {start:performance.now(), duration:this.buffer.duration};
            if(log.clips.length>=64) log.clips.shift();
            log.clips.push(clip);
            this.addEventListener("ended", () => clip.end = performance.now());
          }
          return play.apply(this,args);
        };
      }, Boolean(durationMs));
      if (mode === "edge") await p.addInitScript(() => {
        // Hold back only derived terrain. Never delay admission or writes.
        window.soak.delayedTerrain = 0;
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(message, ...args) {
          if (message?.work?.kind !== "construction-terrain" || !message.work.origin)
            return post.call(this, message, ...args);
          window.soak.delayedTerrain++;
          setTimeout(() => post.call(this, message, ...args), 5000);
        };
      });
      const entering = Date.now();
      await p.goto(origin, {waitUntil:"domcontentloaded", timeout:30_000});
      const navigationMs = Date.now() - entering;
      const button = name => p.getByRole("button",{name}).first();
      const pad = button(/^Movement trackpad/);
      // A level-up may be waiting behind a panel. Finish only that specific
      // ceremony and still require the controls to return without a reload.
      const transformation = p.getByRole("dialog", {name:"Living card transformation"});
      const resumeMovement = async () => {
        await pad.or(transformation).first().waitFor();
        if (await transformation.isVisible()) {
          await transformation.getByRole("button", {name:"Continue the journey", exact:true}).tap();
          await transformation.waitFor({state:"hidden"});
        }
        await pad.waitFor();
      };
      const tap = async name => {
        if (trace) await p.evaluate(label => window.soak.armAction(label), name.source);
        await button(name).tap();
        await p.waitForTimeout(200);
      };
      await pad.waitFor({timeout:30000});
      await tap(/Open profile for/);
      await p.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-"+(seat ? "seat-"+seat : mode)+".png");
      await p.waitForFunction(owner => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith(owner), seat ? "@keeper"+seat : "@keeper", {timeout:40000});
      await p.waitForTimeout(2500);
      await p.keyboard.press("Escape");
      await resumeMovement();
      const phase = label => p.evaluate(label => window.soak.phase = label, label);
      if (recoverGraphics) {
        const recover = async selector => p.locator(selector).evaluate(async canvas => {
          const gl = canvas.getContext("webgl2");
          const extension = gl?.getExtension("WEBGL_lose_context");
          if (!extension) throw Error("Context loss extension unavailable");
          const wait = type => new Promise((resolve,reject) => {
            const timer = setTimeout(()=>reject(Error(type+" timed out")),5000);
            canvas.addEventListener(type,()=>{ clearTimeout(timer); resolve(); }, {once:true});
          });
          const original = gl.drawElements;
          let draws = 0;
          gl.drawElements = function(...args) { draws++; return original.apply(this,args); };
          try {
            const lost = wait("webglcontextlost");
            extension.loseContext();
            await lost;
            await new Promise(resolve=>setTimeout(resolve,200));
            const restored = wait("webglcontextrestored");
            extension.restoreContext();
            await restored;
            draws = 0;
            const start = performance.now();
            while (!draws && performance.now()-start < 5000) await new Promise(requestAnimationFrame);
            if (!canvas.isConnected || gl.isContextLost() || !draws) throw Error("Original canvas did not resume drawing");
            return window.soak.summary();
          } finally { gl.drawElements = original; }
        }, undefined, {timeout:12000});
        await phase("world");
        const world = await recover(".wilds-canvas-wrap canvas");
        await tap(/^Open world map/);
        await phase("atlas");
        await p.locator(".wilds-world-map.is-ready.is-open").waitFor();
        const atlas = await recover(".wilds-world-map canvas");
        await p.keyboard.press("Escape");
        await pad.waitFor();
        await tap(/^Open world map/);
        await p.locator(".wilds-world-map.is-ready.is-open").waitFor();
        await p.keyboard.press("Escape");
        await pad.waitFor();
        if (errors.length || world.lastLoss?.surface !== "world" || atlas.lastLoss?.surface !== "atlas"
          || atlas.lost !== 2 || atlas.restored !== 2) throw Error(JSON.stringify({world,atlas,errors}));
        results.push({mode,world,atlas,errors});
        if (report) await report(p, {mode,world,atlas,errors});
        continue;
      }
      if (mode === "edge") {
        await phase("deck");
        const edge = 805306368;
        const map = button(/^Open world map/);
        const box = await pad.boundingBox();
        const x = box.x + box.width/2, y = box.y + box.height/2;
        const positions = [];
        if (!Number.isSafeInteger(deckTrips) || deckTrips < 1) throw Error("Expected a positive number of deck round trips");
        for (let step=0;step<=deckTrips*2;step++) {
          const dir = !step ? 0 : step%2 ? 1 : -1;
          const label = !dir ? "before" : dir===1 ? "across" : "back";
          if (dir) {
            await p.mouse.move(x,y);
            await p.mouse.down();
            try {
              await p.mouse.move(x+dir*35,y,{steps:4});
              // Release as soon as the HUD crosses. A fixed press duration
              // depends on load and can leave the return trip one step short.
              await p.waitForFunction(({element,edge,dir}) => {
                const value = Number(element.getAttribute("aria-label")?.match(/position X (-?[0-9]+)/)?.[1]);
                return dir>0 ? value>=edge+1 : value<edge;
              },{element:await map.elementHandle(),edge,dir},{timeout:2400});
            } finally { await p.mouse.up(); }
            await p.waitForTimeout(150);
          }
          const position = await map.getAttribute("aria-label");
          const value = Number(position?.match(/position X (-?[0-9]+)/)?.[1]);
          if (!Number.isFinite(value) || Math.abs(value-edge)>8 || (value>=edge)!==(dir===1))
            throw Error("Unexpected deck position "+position);
          positions.push(position);
          if (deckScreenshots && step<=2) await p.screenshot({path:"tmp/gameplay-deck-"+label+".png"});
          else await p.waitForTimeout(175);
          if (dir === 1) await p.waitForTimeout(2300);
        }
        const stats = await p.evaluate(() => ({...window.soak.summary(), delayed:window.soak.delayedTerrain}));
        if (!stats.delayed || stats.lost || errors.length) throw Error(JSON.stringify({stats,errors}));
        results.push({mode,...stats,positions,errors});
        continue;
      }
      const move = async count => {
        const box = await pad.boundingBox();
        const x = box.x + box.width/2, y = box.y + box.height/2;
        await p.mouse.move(x,y);
        await p.mouse.down();
        try {
          for (let j=0; j<count; j++) {
            const a = movements.length + j*.83;
            await p.mouse.move(x+Math.cos(a)*38,y+Math.sin(a)*38,{steps:4});
            await p.waitForTimeout(950);
          }
        } finally { await p.mouse.up(); }
        movements.push(await button(/^Open world map/).getAttribute("aria-label"));
      };
      const converse = async words => {
        await phase("reply");
        await tap(/^Talk to /);
        await p.locator("dialog textarea").fill(words);
        const start = await p.evaluate(() => performance.now());
        await tap(/^Send message to /);
        await p.waitForFunction(words => {
          const lines = document.querySelectorAll("dialog [aria-live] p");
          return lines[0]?.textContent === words && lines[1]?.textContent;
        }, words, {timeout:7500});
        const text = await p.locator("dialog [aria-live] p").nth(1).textContent();
        await p.waitForFunction(t => {
          const clips = window.soak.clips.filter(c => c.start >= t);
          return clips.length && clips.every(c => c.end) && performance.now()-clips.at(-1).end > 1200;
        }, start, {timeout:30000}).catch(() => errors.push("No completed audio for "+text));
        const clips = await p.evaluate(t => window.soak.clips.filter(c => c.start >= t), start);
        replies.push({text, clips:clips.length, firstMs:clips.length ? Math.round(clips[0].start-start) : null});
        await tap(/^Close conversation/);
      };
      const build = async () => {
        await phase("build");
        await tap(/^Create with creatures/);
        await tap(/^Build with pieces/);
        await tap(/^Expand build tray/);
        await tap(/^Foundation$/);
        const top = (await p.locator(".wilds-continuous-builder").boundingBox()).y;
        for (const [x,y] of [[170,top-35],[210,top-60],[135,top-25],[205,top-40]]) {
          if (!await p.evaluate(([x,y]) => !!document.elementFromPoint(x,y)?.closest("canvas"),[x,y])) continue;
          await p.touchscreen.tap(x,y);
          await p.waitForTimeout(350);
          if (await button(/^Close (player interaction|food actions|animal actions)/).isVisible()) throw Error("Placement opened a different action");
          // Earlier rounds leave real stakes in the world. Selecting a locked
          // plan opens inspection, which intentionally has no Rotate button.
          if (await button(/^Build another$/).isVisible()) {
            revisits++;
            await tap(/^Build another$/);
            continue;
          }
          if (await button(/^Place foundation plan/).isEnabled({timeout:500}).catch(()=>false)) break;
        }
        await tap(/^Rotate ·/);
        await tap(/^Raise building piece/);
        await tap(/^Lower building piece/);
        const place = button(/^Place foundation plan/);
        const placing = await place.count() && await place.isEnabled();
        if (placing) await tap(/^Place foundation plan/);
        if (!immediateBuild) await p.waitForTimeout(700);
        plans.push((await p.locator(".wilds-continuous-builder").first().innerText()).slice(0,160));
        await tap(/^Minimize build panel/);
        if (immediateBuild) {
          await button(/^Restore build panel/).waitFor();
          await p.waitForTimeout(1000);
        }
        await tap(/^Restore build panel/);
        if (placing && await button(/^Build another$/).isVisible()) placements++;
        await tap(/^Close piece builder/);
        if (immediateBuild) await button(/^Open Market$/).waitFor({state:"visible"});
      };
      const questions = ["What can you see around us?", "How are you feeling?", "Do you remember where we went?", "What should we build here?"];
      const started=Date.now();
      let round=0, completed=0;
      for (; await p.evaluate(ms => ms ? window.soak.activeMs < ms : window.soak.frames < 10000, durationMs); round++) {
        try {
          if (seat && rendezvous && !round) await rendezvous({seat, round, p, tap, button, phase, pad});
          if (hud !== "panels") {
            await phase(mode === "swim" ? "water" : "walk");
            await move(8);
          }
          if (hud) {
            await phase("panels");
            for (const [key,name,selector] of [
              ["mission",/^Open mission details/,".wilds-command-sheet-mission"],
              ["crew",/^Open creature crew/,".wilds-command-sheet-crew"],
              ["map",/^Open world map/,".wilds-world-map.is-ready.is-open"],
              ["profile",/^Open profile for/,".wildz-profile-handle"]
            ]) {
              if (trace) await p.evaluate(args=>window.soak.probe(...args),[key,selector]);
              await tap(name);
              await p.locator(selector).first().waitFor();
              await p.keyboard.press("Escape");
              await p.locator(selector).first().waitFor({state:"hidden"});
              await resumeMovement();
            }
            if (hud === "panels") {
              completed++;
              continue;
            }
            await phase("switch");
            const lead = p.locator(".wilds-companion-command");
            const index = () => lead.locator("small").textContent();
            const first = await index();
            for (const key of ["ArrowRight","ArrowLeft"]) {
              const prior = await index();
              await lead.press(key);
              await p.waitForFunction(before => {
                const label = document.querySelector(".wilds-companion-command small")?.textContent;
                return label && label !== before;
              },prior);
            }
            if (await index() !== first) throw Error("Lead did not return after a round trip");
          }
          if (onLand && await button(/^Flight\./).isVisible()) {
            await phase("flight");
            await tap(/^Flight\./);
            if (await button(/^Flight\. Tap to land/).isVisible()) {
              await move(7);
              if (await button(/^Flight\. Tap to land/).isVisible()) await tap(/^Flight\./);
              await p.waitForTimeout(1100);
            }
          }
          await converse(questions[round%questions.length]);
          if (onLand) await build();
          await phase("bond");
          await button(/Open character actions/).click({delay:620});
          await tap(/^Bond$/);
          await p.waitForTimeout(2600);
          if (await p.getByText(/That (creature history|growth) event could not be verified/).count()) {
            errors.push("History verification warning after Bond");
          }
          await phase("market");
          for (let trip=0; trip<marketTrips; trip++) {
            await tap(/^Open Market$/);
            await p.locator("[data-market-scroll]").first().waitFor();
            for (const tab of ["Activity","Sell","Explore"]) {
              await p.locator('nav[aria-label="Market views"] button').filter({hasText:tab}).tap();
            }
            await tap(/^Back to world/);
            await pad.waitFor();
          }
          completed++;
        } catch (error) {
          if (!durationMs) throw error;
          errors.push(String(error).slice(0,240));
          await p.mouse.up();
          await p.keyboard.press("Escape");
          for (const action of [/^Close (food|animal) actions/, /^Close player interaction/, /^Back to world/, /^Close world map/, /^Close conversation/, /^Close piece builder/, /^Wake up$/]) {
            if (await button(action).isVisible()) await tap(action).catch(e => errors.push(String(e).slice(0,240)));
          }
          // An unresponsive session is a failure. Never reload or reset to hide it.
          await pad.waitFor({timeout:10000});
        } finally {
          if (report) await report(p, {mode,seat,navigationMs,round:round+1,completed,elapsedMs:Date.now()-started,updates,revisits,placements,
            ...await p.evaluate(()=>window.soak.summary()),positions:new Set(movements).size,
            plans:plans.length,replies:replies.length,lastAudioMs:replies.at(-1)?.firstMs,errors:errors.length,lastError:errors.at(-1)});
        }
      }
      const summary = await p.evaluate(()=>window.soak.summary());
      if (hud && summary.inlineImagePreloads) errors.push("Embedded artwork retained as document preloads");
      results.push({mode, navigationMs, virtualAudio, ...summary, ...(trace && {cardTraffic}), errors, replies, plans, positions:new Set(movements).size, updates, revisits, placements, rounds:round, completed, elapsedMs:Date.now()-started});
    } finally { await context.close(); }
  }
  return results;
})
