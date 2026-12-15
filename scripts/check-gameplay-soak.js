// Run node scripts/prepare-gameplay-soak.mjs after pnpm test, then start the
// production build on 127.0.0.1:3197. Use a mobile-capable Playwright browser.
// playwright-cli run-code --filename scripts/check-gameplay-soak.js
// This measures browser callback intervals and Web Audio buffers, not display
// presentation or speaker output. All writes stay in disposable contexts.
async page => {
  const origin = "http://127.0.0.1:3197";
  const results = [];
  for (const mode of ["flight", "swim"]) {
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
      let updates = 0;
      const start = mode === "flight" ? [6176,-34860] : [4996,4932];
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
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
      await p.addInitScript(() => {
        const log = window.soak = {phase:"", frames:[], clips:[], lost:0};
        document.addEventListener("webglcontextlost", () => log.lost++, true);
        let last;
        function frame(now) {
          if (last && log.phase) log.frames.push([log.phase, Math.round(now-last)]);
          last = now;
          if (log.frames.length < 10000) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        const play = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          if (this.buffer?.sampleRate === 24000 && !this.loop) {
            const clip = {start:performance.now(), duration:this.buffer.duration};
            log.clips.push(clip);
            this.addEventListener("ended", () => clip.end = performance.now());
          }
          return play.apply(this,args);
        };
      });
      await p.goto(origin, {waitUntil:"domcontentloaded"});
      const button = name => p.getByRole("button",{name}).first();
      const pad = button(/^Movement trackpad/);
      const tap = async name => { await button(name).tap(); await p.waitForTimeout(200); };
      await pad.waitFor({timeout:30000});
      await tap(/Open profile for/);
      await p.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-"+mode+".png");
      await p.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"), null, {timeout:40000});
      await p.waitForTimeout(2500);
      await p.keyboard.press("Escape");
      await pad.waitFor();
      const phase = label => p.evaluate(label => window.soak.phase = label, label);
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
        for (const [x,y] of [[170,340],[210,420],[135,465],[205,390]]) {
          await p.touchscreen.tap(x,y);
          await p.waitForTimeout(350);
          if (await button(/^Place foundation plan/).count()) break;
        }
        await tap(/^Rotate ·/);
        await tap(/^Raise building piece/);
        await tap(/^Lower building piece/);
        const place = button(/^Place foundation plan/);
        if (await place.count() && await place.isEnabled()) await tap(/^Place foundation plan/);
        await p.waitForTimeout(700);
        plans.push((await p.locator(".wilds-continuous-builder").first().innerText()).slice(0,160));
        await tap(/^Minimize build panel/);
        await tap(/^Restore build panel/);
        await tap(/^Close piece builder/);
      };
      const questions = ["What can you see around us?", "How are you feeling?", "Do you remember where we went?", "What should we build here?"];
      for (let round=0; await p.evaluate(() => window.soak.frames.length < 10000); round++) {
        await phase(mode === "swim" ? "water" : "walk");
        await move(8);
        if (mode === "flight" && await button(/^Flight\./).isVisible()) {
          await phase("flight");
          await tap(/^Flight\./);
          if (await button(/^Flight\. Tap to land/).isVisible()) {
            await move(7);
            if (await button(/^Flight\. Tap to land/).isVisible()) await tap(/^Flight\./);
            await p.waitForTimeout(1100);
          }
        }
        await converse(questions[round%questions.length]);
        if (mode === "flight") await build();
        await phase("bond");
        await button(/Open character actions/).click({delay:620});
        await tap(/^Bond$/);
        await p.waitForTimeout(2600);
        await phase("market");
        await tap(/^Open Market$/);
        await p.locator("[data-market-scroll]").first().waitFor();
        for (const tab of ["Activity","Sell","Explore"]) {
          await p.locator('nav[aria-label="Market views"] button').filter({hasText:tab}).tap();
        }
        await tap(/^Back to world/);
        await pad.waitFor();
      }
      const summary = await p.evaluate(() => {
        const {frames,lost} = window.soak;
        return {frames:frames.length, lost, phases:[...new Set(frames.map(f=>f[0]))].map(phase => {
          const ms = frames.filter(f=>f[0]===phase).map(f=>f[1]).sort((a,b)=>a-b);
          return {phase, n:ms.length, p95:ms[Math.ceil(ms.length*.95)-1], max:ms.at(-1), over50:ms.filter(t=>t>50).length};
        })};
      });
      results.push({mode, ...summary, errors, replies, plans, positions:new Set(movements).size, updates});
    } finally { await context.close(); }
  }
  return results;
}
