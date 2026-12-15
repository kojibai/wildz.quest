// Use an isolated local Next dev server on 127.0.0.1:3239 and WebKit.
// playwright-cli run-code --filename scripts/check-wilds-walking.js
async page => {
  const browser = page.context().browser();
  const contexts = await Promise.all([1,2].map(() => browser.newContext({
    viewport:{width:390,height:844}, isMobile:true, hasTouch:true, serviceWorkers:"block"
  })));
  try {
    const pages = await Promise.all(contexts.map(c => c.newPage()));
    const errors = [];
    const empty = [0,0];
    await Promise.all(pages.map(async (p,i) => {
      p.on("pageerror",e=>errors.push(e.message));
      await p.goto("http://127.0.0.1:3239/test-fixtures/field-duel?seam=1&seat="+(i+1), {timeout:90000});
      await p.waitForSelector(".wilds-remote-nameplate",{state:"attached",timeout:45000});
      await p.waitForFunction(() => document.querySelector("output").dataset.count === "1");
    }));
    await Promise.all(pages.map(async (p,i) => {
      await p.route("**/api/wilds/atlas?*", route => {
        empty[i]++;
        return route.fulfill({status:200,json:{players:[],clusters:[]}});
      }, {times:2});
      await p.evaluate(() => {
        // Delay dispatch, so an obsolete request can actually reach the server
        // after a newer one unless the game aborts it at the boundary.
        const original = window.fetch;
        window.fetch = async function(...args) {
          if (String(args[0]).endsWith("/multiplayer/session")) {
            window.fetch = original;
            await new Promise(resolve=>setTimeout(resolve,3200));
            document.querySelector("output").dataset.late = args[1].signal.aborted ? "cancelled" : "sent";
          }
          return original.apply(window,args);
        };
      });
    }));
    const stats = await Promise.all(pages.map(p=>p.evaluate(async () => {
      const output = document.querySelector("output");
      const actor = document.querySelector(".wilds-remote-nameplate");
      let frames=0, missing=0, replaced=0, regressions=0, updates=0, done=false;
      let last = Number(output.dataset.peer);
      const sample = () => {
        const peer = document.querySelector(".wilds-remote-nameplate");
        const x = Number(output.dataset.peer);
        if (!peer || !Number.isFinite(x)) missing++;
        if (peer !== actor) replaced++;
        if (x < last) regressions++;
        if (x > last) updates++;
        last=x;
        frames++;
        if (!done) requestAnimationFrame(sample);
      };
      sample();
      for (let i=0;i<68;i++) {
        window.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight"}));
        await new Promise(resolve=>setTimeout(resolve,90));
      }
      await new Promise(resolve=>setTimeout(resolve,4100));
      done=true;
      return {frames,missing,replaced,regressions,updates,late:output.dataset.late,
        local:Number(output.dataset.local),peer:Number(output.dataset.peer)};
    })));
    const report = {stats,empty,errors};
    if (errors.length || stats.some((s,i)=>s.missing || s.replaced || s.regressions ||
      s.frames<30 || s.updates<2 || s.local<=48 || s.peer!==stats[1-i].local ||
      s.late!=="cancelled" || empty[i]!==2)) throw new Error(JSON.stringify(report));
    return report;
  } finally {
    await Promise.all(contexts.map(c=>c.close()));
  }
}
