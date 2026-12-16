// Two disposable touch sessions, real local guest heartbeat and atlas, no signed-in player.
// Run in WebKit with the dev fixture on port 3193.
async host => {
  const browser=host.context().browser(), origin="http://127.0.0.1:3193";
  const contexts=[],errors=[],sessions=[],results=[];
  try {
    for (const table of [true,false]) {
      for(const id of ["ALDER1","FERN22"]) {
        const context=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        contexts.push(context);
        await context.addInitScript(id=>localStorage.setItem("receiz:wilds:multiplayer-guest:v1","field-"+id),id);
        await context.route("**/*",route=>{
          const url=new URL(route.request().url());
          if(url.origin!==origin) return route.abort();
          if(!url.pathname.startsWith("/api/") || ["/api/wilds/atlas","/api/wilds/multiplayer/session"].includes(url.pathname)) return route.continue();
          return route.fulfill({status:503,json:{ok:false}});
        });
        const page=await context.newPage();
        page.on("pageerror",err=>errors.push(err.message));
        page.on("response",r=>{if(r.url().endsWith("multiplayer/session")) sessions.push(r.status())});
        page.setDefaultTimeout(45000);
      }
      const [a,b]=contexts.map(c=>c.pages()[0]);
      const button=(page,name)=>page.getByRole("button",{name}).first();
      const url=origin+"/test-fixtures/player-gameplay?route=showcase&building=alderspan-manor&checkpoint="+(table?"table":"porch");
      await Promise.all([a,b].map(async page=>{
        await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
        await page.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
        await button(page,table?/Play 21 with/:/^Trail race/).waitFor({timeout:45000});
      }));
      await button(a,table?/Play 21 with/:/^Trail race/).tap();
      const join=button(b,table?/Join Explorer ALDER1/:/Race Explorer ALDER1/);
      await join.waitFor();
      await join.tap();
      await a.locator("aside").getByText(/Explorer FERN22/).first().waitFor();
      await b.locator("aside").getByText(/Explorer ALDER1/).first().waitFor();
      if(table) for(const p of [a,b]) if(await button(p,/^Stand$/).count()) await button(p,/^Stand$/).tap();
      if(table) await a.locator("aside").getByText(/You lead|Ahead|Tied/).first().waitFor();
      await a.screenshot({path:"output/playwright/shared-"+(table?"table":"race")+".png"});
      if(!table) {
        const drive=async (page,solo=false)=>{
          const pad=button(page,/^Movement trackpad/);
          // Steer the actual joystick from the fixture camera and rendered checkpoint.
          // Running on each browser's own frame avoids overshooting on a slow test host.
          await pad.evaluate(async element=>{
            const box=element.getBoundingClientRect();
            const x=box.x+box.width/2,y=box.y+box.height/2;
            const drag=(type,dx=0,dy=0)=>element.dispatchEvent(new PointerEvent(type,{
              bubbles:true,pointerType:"touch",pointerId:10,buttons:type==="pointerup"?0:1,
              clientX:x+dx,clientY:y+dy
            }));
            const gates=[[18,4.78],[16,12.78],[22,18.78],[28,12.78],[18,4.78]];
            drag("pointerdown");
            try {
              for(const [i,[gx,gz]] of gates.entries()){
                const deadline=performance.now()+25000;
                while (true) {
                  await new Promise(resolve=>requestAnimationFrame(resolve));
                  const checkpoint=document.querySelector('aside[aria-label="Trail race"] strong')?.textContent;
                  if (checkpoint !== (i ? "Gate "+(i+1)+" of 5" : "Reach the first flags")) break;
                  const point=JSON.parse(document.querySelector('[data-testid=gameplay-state]').textContent).siteSpace.position;
                  const compass=document.querySelector('.wildz-direction-compass')?.getAttribute('aria-label');
                  if(performance.now()>deadline) throw Error("Missed "+i+" at "+JSON.stringify({point,compass}));
                  const heading=Math.atan2(4.2,6.6); // Initial camera in WildsWorldCanvas
                  const dx=gx-point.x,dz=gz-point.z,scale=38/Math.max(3,Math.hypot(dx,dz));
                  const c=Math.cos(heading),s=Math.sin(heading);
                  drag("pointermove",(dx*c-dz*s)*scale,(dx*s+dz*c)*scale);
                }
              }
            } finally {drag("pointerup")}
          });
          await button(page,/Finish race/).waitFor();
          if (!solo) await page.locator("aside").getByText(/You lead|Ahead|Tied/).first().waitFor();
        };
        await Promise.all([drive(a),drive(b)]);
        const times = await Promise.all([a,b].map(page=>page.locator('aside[aria-label="Trail race"]').innerText()));
        const timesIn = text => text.match(/[0-9]+\.[0-9] s/g);
        const [one,two] = times.map(timesIn);
        if (one?.length!==2 || two?.length!==2 || one[0]!==two[1] || one[1]!==two[0]) throw Error("Finish disagreement "+times);
        results.push(times);
        await a.screenshot({path:"output/playwright/shared-finish.png"});
        for (const page of [a,b]) await button(page,/Finish race/).tap();
        // Reopen the same player's notes at the porch and chase the held lap.
        await a.reload({waitUntil:"domcontentloaded"});
        await a.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
        const challenge = button(a,/^Chase best/);
        await challenge.waitFor();
        const pace = await challenge.innerText();
        await challenge.tap();
        const status = a.locator('aside[aria-label="Trail race"]');
        await status.getByText(/Best · /).waitFor();
        if (!(await status.innerText()).includes(pace.split("· ")[1])) throw Error("Lost the recorded pace");
        await drive(a,true);
        results.push([pace,await status.innerText()]);
        await button(a,/Finish race/).tap();
      } else {
        await button(b,/Leave table/).tap();
        await a.locator("aside").getByText(/Explorer FERN22/).first().waitFor({state:"hidden"});
        await button(a,/Leave table/).tap();
      }
      if(a.url()!==url || b.url()!==url || errors.length) throw Error("Lost the scene");
      await Promise.all(contexts.splice(0).map(c=>c.close()));
      results.push(table?"Joined table and compared hands":"Joined and completed both laps");
    }
    return {results,errors,sessions:sessions.length};
  } catch(error) {
    const views=await Promise.all(contexts.map(c=>c.pages()[0].locator('aside').allTextContents()));
    throw Error(JSON.stringify({views,errors,sessions:sessions.slice(-10),error:String(error)}));
  } finally {await Promise.all(contexts.map(c=>c.close()))}
}
