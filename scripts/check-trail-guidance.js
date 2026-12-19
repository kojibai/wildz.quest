// Pass a desktop Chromium Playwright page with pnpm start on localhost:3197.
// Each run uses a fresh browser context. All API writes and external reads fail.
async page => {
  const origin="http://127.0.0.1:3197";
  const context=await page.context().browser().newContext({
    serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1
  });
  try {
    const p=await context.newPage();
    const errors=[];
    p.on("pageerror",error=>errors.push(error.message));
    p.setDefaultTimeout(10000);
    await context.route("**/*",route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({status:503,json:{ok:false}});
      return route.continue();
    });
    const button=name=>p.getByRole("button",{name}).first();
    const replies=[];
    const ask=async (words,pattern)=>{
      await button(/^Talk to /).tap();
      await p.locator("dialog textarea").fill(words);
      await button(/^Send message/).tap();
      await p.waitForFunction(words=>{
        const lines=document.querySelectorAll("dialog [aria-live] p");
        return lines[0]?.textContent===words && lines[1]?.textContent;
      },words);
      const reply=await p.locator("dialog [aria-live] p").nth(1).innerText();
      if (!pattern.test(reply) || await p.locator(".wilds-creature-journal").count())
        throw Error(words+" "+reply);
      replies.push(reply);
      await button("Close conversation").tap();
    };
    const act=async (label,next)=>{
      const hud=p.getByRole("group",{name:"Trail lights"});
      if(label==="Gather kindling"){
        await button("Open world tools").tap();
        await button(/^Foraging Satchel/).tap();
        await button(label).tap();
      } else await hud.getByRole("button",{name:label}).tap();
      await p.locator(".wilds-satchel").waitFor({state:"hidden"});
      await hud.getByRole("button",{name:next}).waitFor();
    };
    await p.goto(origin,{waitUntil:"domcontentloaded"});
    const pad=button(/^Movement trackpad/);
    await pad.waitFor({timeout:20000});
    // Step clear of the spawn arch into the dry opening.
    const b=await pad.boundingBox();
    await p.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await p.mouse.down();
    await p.mouse.move(b.x+b.width/2,b.y+b.height*.15,{steps:5});
    await p.waitForTimeout(1350);
    await p.mouse.up();
    await ask("How do I start a fire?",/gather kindling/i);
    await act("Gather kindling","Build bonfire");
    await ask("And then?",/build bonfire/i);
    await act("Build bonfire","Light a stick");
    await ask("What now?",/light a stick/i);
    await act("Light a stick","Put out torch");
    await ask("How do I light a torch?",/torch is already lit/i);
    if (errors.length) throw Error(errors.join(", "));
    return replies;
  } finally { await context.close(); }
}
