// Two separate browsers in a clean local dev world. Compare the rendered
// scene graph against the opposite player's own card-derived fingerprints.
async page => {
  const contexts=await Promise.all([1,2].map(()=>page.context().browser().newContext({
    viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"
  })));
  const errors=[], elapsed=[], bodies=[];
  try {
    const pages=await Promise.all(contexts.map(c=>c.newPage()));
    await Promise.all(pages.map(async (p,i)=>{
      p.on("pageerror",e=>errors.push(e.message.slice(0,140)));
      p.on("request",r=>{
        if(r.url().endsWith("/api/wilds/multiplayer/session")) bodies.push(r.postDataBuffer()?.length);
      });
      await p.goto("http://127.0.0.1:3239/test-fixtures/field-duel?party=1&seat="+(i+1),{timeout:90000});
      await p.waitForSelector("[data-party]",{state:"attached",timeout:60000});
    }));
    const expected=p=>p.locator("[data-party]").getAttribute("data-party");
    async function check() {
      await Promise.all(pages.map(async (p,i)=>{
        const want=await expected(pages[1-i]);
        await p.waitForFunction(expect=>document.querySelector("canvas")?.dataset.mates===expect,want,{timeout:25000});
      }));
    }
    await check();
    await Promise.all(pages.map(p=>p.evaluate(()=>{window.partner=document.querySelector(".wilds-remote-nameplate");})));
    for (let i=0;i<4;i++) {
      const p=pages[i%2], before=await expected(p), start=Date.now();
      await p.keyboard.press("s");
      await p.waitForFunction(last=>document.querySelector("[data-party]").dataset.party!==last,before);
      await check();
      elapsed.push(Date.now()-start);
    }
    await Promise.all(pages.map(p=>p.keyboard.press("ArrowRight")));
    await check();
    await pages[0].waitForTimeout(2900);
    await check();
    const readings=await Promise.all(pages.map(p=>p.evaluate(()=>({
      mounted:window.partner?.isConnected, count:JSON.parse(document.querySelector("canvas").dataset.mates).length,
      cast:JSON.parse(document.querySelector("canvas").dataset.cast)
    }))));
    await pages[0].screenshot({path:"tmp/party-one.png"});
    await pages[1].screenshot({path:"tmp/party-two.png"});
    // Retain both real guests. Add bystanders to one seat and change the
    // other guest's lead without moving either player or refreshing.
    await pages[0].route("**/api/wilds/atlas?*",async route=>{
      const response=await route.fetch();
      const data=await response.json();
      const first=data.players[0];
      if(!first) return route.fulfill({response});
      for(let i=0;i<63;i++) data.players.push({...first,playerId:"local"+i,handle:"Guest "+i,
        x:13+Math.sin(i)*2,z:8+Math.cos(i)*2,walkingParty:[]});
      data.crowd=Array.from({length:2937},(_,i)=>["extra"+i,13+Math.sin(i)*32,8+Math.cos(i)*32,i%2,Date.now()]);
      await route.fulfill({response,json:data});
    });
    await pages[0].waitForFunction(()=>document.querySelectorAll(".wilds-remote-nameplate").length===12);
    const before=await expected(pages[1]);
    await pages[1].keyboard.press("s");
    await pages[1].waitForFunction(last=>document.querySelector("[data-party]").dataset.party!==last,before);
    await check();
    const crowded=await pages[0].evaluate(()=>({held:window.partner.isConnected,cast:JSON.parse(document.querySelector("canvas").dataset.cast)}));
    await pages[0].unrouteAll({behavior:"wait"});
    const result={readings,elapsed,errors,bytes:bodies.slice(-10),crowded};
    if(!crowded.held || errors.length || readings.some(r=>!r.mounted || r.count!==3)) throw Error(JSON.stringify(result));
    return result;
  }finally{await Promise.all(contexts.map(c=>c.close()));}
}
