// Playwright run-code after node scripts/prepare-gameplay-soak.mjs --transcript.
// Use production on port 3197. The identity stays in a disposable local context.
async host => {
  const origin = "http://127.0.0.1:3197";
  const context = await host.context().browser().newContext({
    viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"
  });
  const errors = [];
  const open = async () => {
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(origin,{waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:/^Movement trackpad/}).first().waitFor();
    return page;
  };
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith("/api/"))return route.fulfill({status:503,json:{ok:false}});
    return route.continue();
  });
  let page=await open();
  const tap = name => page.getByRole("button",{name}).first().tap({timeout:8000});
  let feed=page.getByRole("region",{name:/^Conversation with /});
  const check=async()=>{
    await feed.waitFor({timeout:8000});
    await page.waitForFunction(()=>document.querySelector("dialog [role=region]")?.textContent.includes("Trail 80 ·"));
    await page.waitForTimeout(200);
    return feed.evaluate(async box=>{
      const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const gap=()=>box.scrollHeight-box.clientHeight-box.scrollTop;
      if(gap()>3)throw Error("Not following latest: "+gap());
      const numbers=()=>Array.from(box.innerText.matchAll(/Trail (\d+) ·/g),match=>Number(match[1]));
      let peak=0;
      const seen=new Set();
      for(const direction of [-1,1]){
        for(let i=0;i<20;i++){
          const ids=numbers();
          peak=Math.max(peak,ids.length);
          if(ids.length>25 || ids.some((id,j)=>j && id!==ids[j-1]+1))throw Error("Broken window: "+ids);
          ids.forEach(id=>seen.add(id));
          if(direction===-1 ? ids[0]===1 : ids.at(-1)===80)break;
          box.scrollTop=direction===-1 ? 0 : box.scrollHeight;
          await wait();
        }
      }
      if(seen.size!==80 || numbers().at(-1)!==80)throw Error("Incomplete feed: "+seen.size);
      box.scrollTop=0;
      await wait();
      return {peak,seen:seen.size};
    });
  };
  try {
    await tap(/Open profile for/);
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-transcript.png");
    await page.waitForFunction(()=>document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    await page.waitForTimeout(2000);
    await page.keyboard.press("Escape");
    await tap(/^Talk to /);
    const first=await check();
    await page.screenshot({path:"output/playwright/feed-reading.png"});
    await tap(/^Jump to latest/);
    await page.locator("dialog textarea").fill("How are you feeling?");
    await tap(/^Send message to /);
    await page.waitForFunction(()=>{
      const lines=document.querySelectorAll("dialog [aria-live] p");
      return lines[0]?.textContent==="How are you feeling?" && lines[1]?.textContent;
    });
    await page.waitForTimeout(350);
    const verifyReply=async()=>{
      const result=await feed.evaluate(box=>({count:box.innerText.split("How are you feeling?").length-1,
        gap:box.scrollHeight-box.clientHeight-box.scrollTop}));
      if(result.count!==1 || result.gap>3)throw Error("Latest reply: "+JSON.stringify(result));
      return result;
    };
    const sent=await verifyReply();
    await page.screenshot({path:"output/playwright/feed-latest.png"});
    await tap(/^Close conversation/);
    await tap(/^Talk to /);
    const reopened=await check();
    await tap(/^Jump to latest/);
    await page.waitForTimeout(250);
    const retained=await verifyReply();
    await tap(/^Close conversation/);
    // New document and workers, retaining only this guest's browser storage.
    await page.close();
    page=await open();
    feed=page.getByRole("region",{name:/^Conversation with /});
    await page.getByRole("button",{name:/^Open profile for .*keeper/i}).first().waitFor({timeout:10000});
    await tap(/^Talk to /);
    const cold=await check();
    await tap(/^Jump to latest/);
    await page.waitForTimeout(250);
    const restored=await verifyReply();
    if(errors.length)throw Error(JSON.stringify(errors));
    return {first,sent,reopened,retained,cold,restored};
  }catch(error){
    await page.screenshot({path:"output/playwright/feed-failure.png"});
    throw error;
  }finally{await context.close()}
}
