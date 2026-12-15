// After pnpm test, run node scripts/prepare-capture-recovery.mjs and start the
// local production build on 127.0.0.1:3197. Use playwright-cli run-code
// --filename scripts/check-capture-recovery.js in a WebKit session.
async page => {
  const origin = "http://127.0.0.1:3197";
  const results = [];
  for (const mode of ["capsule","orphan","sealed","quota","large"]) {
    const context = await page.context().browser().newContext({
      serviceWorkers: "block", viewport: {width: 390, height: 844}, isMobile: true,
      hasTouch: true, deviceScaleFactor: 2,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
    });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on("pageerror", error => errors.push(error.message));
      p.setDefaultTimeout(12000);
      await context.route("**/*",route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin) return route.abort();
        if(url.pathname.startsWith("/api/"))return route.fulfill({status:503,json:{ok:false}});
        return route.continue();
      });
      await context.addInitScript(()=>{
        // Keep the offline response local even during navigation, when
        // WebKit cancels outstanding intercepted profile and thumbnail reads.
        const originalFetch=window.fetch.bind(window);
        window.fetch=(input,init)=>{
          const url=new URL(input instanceof Request?input.url:input,location.href);
          if(url.pathname.startsWith("/api/"))return Promise.resolve(Response.json({ok:false},{status:503}));
          return originalFetch(input,init);
        };
        window.rewards=[];
        let visibleReward=null;
        new MutationObserver(()=>{
          const text=document.getElementById("wilds-capture-title")?.textContent;
          if(text && visibleReward!==text)window.rewards.push(text);
          visibleReward=text ?? null;
        }).observe(document,{subtree:true,childList:true});
      });
      if(mode==="quota")await context.addInitScript(()=>{
        window.quota=0;
        const orig=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
          if(k.startsWith("receiz:wildz:pending-inventory:")){window.quota++; throw new DOMException("simulated quota","QuotaExceededError")}
          return orig.call(this,k,v)
        };
      });
      await p.goto(origin, {waitUntil:"domcontentloaded"});
      const button = name => p.getByRole("button",{name}).first();
      const pad = button(/^Movement trackpad/);
      const tap = async name => { await button(name).tap(); await p.waitForTimeout(200); };
      await pad.waitFor({timeout:30000});
      await tap(/Open profile for/);
      await p.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/capture-recovery-"+(mode==="quota"?"capsule":mode)+".png");
      await p.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"),null,{timeout:30000});
      const expected=mode==="large"?1002:mode==="orphan"?85:86;
      const snapshot=()=>p.evaluate(()=>({
        quota:window.quota, rewards:window.rewards,
        overlay:!!document.getElementById("wilds-capture-title") || /Verifying captured companion|portable proof sequence/i.test(document.body.innerText),
        count:Number(document.body.innerText.match(/\d+\s*\/\s*(85|86|1001|1002)\b/)?.[1])
      }));
      if (mode !== "orphan") await p.locator("#wilds-capture-title").waitFor();
      await p.locator(".wildz-overlay-dismiss").click();
      if(mode!=="orphan")await p.locator(".wilds-capture-close").click();
      await pad.waitFor();
      await p.waitForTimeout(3500);
      const closed=await snapshot();
      await p.reload({waitUntil:"domcontentloaded"});
      await pad.waitFor({timeout:30000});
      await p.waitForTimeout(1200);
      const reopened=await snapshot();
      const ok=closed.count===expected && reopened.count===expected && !closed.overlay && !reopened.overlay &&
        closed.rewards.length === (mode==="orphan"?0:1) && !reopened.rewards.length &&
        (mode!=="quota" || closed.quota>0) && !errors.length;
      results.push({mode,closed,reopened,errors,ok});
    } catch(e){results.push({mode,error:String(e).slice(0,380)})}
    finally {await context.close()}
  }
  if(results.some(result=>!result.ok))throw Error(JSON.stringify(results));
  return results;
}
