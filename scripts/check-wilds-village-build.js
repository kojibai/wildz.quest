// First run node scripts/wilds-village-snapshots.mjs. Only the transport is
// simulated. The observer runs the real world hook and multiplayer sampler.
async page => {
  const context=await page.context().browser().newContext({serviceWorkers:"block"});
  const visitor=await context.newPage();
  const errors=[];
  let stage=0, reads=0, notices=0, unavailable=false;
  try {
    visitor.on("pageerror",e=>errors.push(e.message));
    await visitor.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if (url.hostname!=="127.0.0.1") return route.abort();
      if (url.pathname==="/api/wilds/world/snapshot") {
        reads++;
        if (unavailable) return route.fulfill({status:503,json:{ok:false}});
        return route.fulfill({path:"tmp/village-world-"+stage+".json",contentType:"application/json"});
      }
      if (url.pathname==="/api/wilds/atlas") {
        if (stage) notices++;
        return route.fulfill({json:{ok:true,players:[],clusters:[],builds:stage?["world:"+String(stage).repeat(24)]:[]}});
      }
      return route.continue();
    });
    await visitor.goto("http://127.0.0.1:3239/test-fixtures/field-duel?build=1&seat=1",{timeout:90000});
    const wait=n=>visitor.waitForFunction(n=>document.querySelector("[data-projects]")?.dataset.projects===String(n),n,{timeout:15000});
    await wait(0);
    await visitor.waitForLoadState("networkidle",{timeout:2500}).catch(()=>{});
    const before=reads;
    stage=1;
    await wait(1);
    const withHouse=reads;
    unavailable=true;
    stage=2;
    await visitor.waitForResponse(r=>r.url().endsWith("/world/snapshot") && r.status()===503,{timeout:12000});
    await wait(1);
    unavailable=false;
    await visitor.evaluate(()=>window.dispatchEvent(new Event("online")));
    await wait(2);
    const navigations=await visitor.evaluate(()=>performance.getEntriesByType("navigation").length);
    if(errors.length || navigations!==1 || !before || withHouse!==before+1 || reads!==withHouse+2) throw Error(JSON.stringify({before,withHouse,reads,errors}));
    return {before,withHouse,reads,notices,projects:2,navigations,errors};
  } finally {
    await visitor.unrouteAll({behavior:"wait"});
    await context.close();
  }
}
