// Local development fixture on 3193. Use a WebKit Playwright CLI session.
// The mobile sessions have independent storage. No real player or payment is used.
// For an isolated run, pass tests/support/receiz-kai-receipt.json as text
// as the second argument. The CLI can also use its usual Kai head read.
async (host, receipt) => {
  const results = [];
  for (const checkpoint of ["table", "porch", "shop"]) {
    const context = await host.context().browser().newContext({
      serviceWorkers: "block", viewport: {width:390, height:844}, isMobile:true, hasTouch:true
    });
    try {
      if (receipt) await context.addInitScript(value => localStorage.setItem("receiz.kai.resumption.v1",value),receipt);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        const {origin,pathname}=new URL(route.request().url());
        if (!receipt && origin==="https://receiz.com" && pathname==="/api/kai/head" && route.request().method()==="GET")
          return route.continue();
        return origin==="http://127.0.0.1:3193" && !pathname.startsWith("/api/")
          ? route.continue() : route.fulfill({status:503,json:{ok:false}});
      });
      const url = "http://127.0.0.1:3193/test-fixtures/player-gameplay?route=showcase&building=alderspan-manor&checkpoint=" + checkpoint;
      await page.goto(url, {waitUntil:"domcontentloaded",timeout:90000});
      await page.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
      await page.locator(".wilds-wallet-instrument").waitFor({timeout:35000});
      await page.locator("canvas").first().waitFor();
      const button = name => page.getByRole("button",{name}).first();
      const space = async () => JSON.parse(await page.getByTestId("gameplay-state").textContent()).siteSpace;
      const before = await space();
      if (checkpoint === "table") {
        const checkHand = async () => {
          const blocked=await page.locator('aside[aria-label="River 31"] button').evaluateAll(buttons =>
            buttons.filter(button=>{
              const {x,y,width,height}=button.getBoundingClientRect();
              return width<44 || height<44 || !button.contains(document.elementFromPoint(x+width/2,y+height/2));
            }).map(button=>button.ariaLabel || button.textContent)
          );
          if (blocked.length || await page.locator(".wilds-search-reticle,.wildz-player-action-pad").first().isVisible())
            throw Error("Table obscured: "+JSON.stringify(blocked));
          await page.locator(".wildz-dpad").waitFor();
        };
        await button(/River 31/).tap();
        await button(/^Give /).waitFor();
        await checkHand();
        await page.setViewportSize({width:844,height:390});
        await checkHand();
        await page.setViewportSize({width:390,height:844});
        for (let i=0;i<3 && await button(/^Give /).count();i++) await button(/^Give /).tap();
        await button(/^Deal again/).waitFor();
        await button(/^Leave table/).tap();
        await button(/^Higher or lower$/).tap();
        await button(/^Higher$/).tap();
        await button(/^Leave table/).tap();
        await button(/Play 21 with/).tap();
        await page.waitForTimeout(900);
        await page.screenshot({path:"output/playwright/wildz-table.png"});
        if (await button(/^Hit$/).count()) await button(/^Hit$/).tap();
        if (await button(/^Stand$/).count()) await button(/^Stand$/).tap();
        await button(/^Deal again/).tap();
        await button(/^Leave table/).tap();
        await button(/Play 21 with/).waitFor();
        await page.locator(".wildz-player-action-pad").waitFor();
      } else if (checkpoint === "shop") {
        await button(/Tool shop/).tap();
        const shop=page.getByRole("dialog",{name:"Tool shop"});
        for (const tool of [/Steward Axe/,/Quarry Pick/]) {
          await shop.getByRole("button",{name:tool}).tap();
          const canvas=shop.locator('canvas[aria-label^="Rotate tool"]');
          await canvas.waitFor();
          const box=await canvas.boundingBox();
          await page.mouse.move(box.x+box.width*.3,box.y+box.height*.3);
          await page.mouse.down();
          await page.mouse.move(box.x+box.width*.7,box.y+box.height*.7,{steps:12});
          await page.mouse.up();
          await shop.getByRole("button",{name:"Zoom in"}).tap();
          await shop.getByRole("button",{name:"Reset view"}).tap();
          await shop.getByRole("button",{name:"Back"}).tap();
        }
      } else {
        await button(/^Trail race/).tap();
        await page.getByText("Reach the first flags").waitFor();
        await page.waitForTimeout(800);
        await page.screenshot({path:"output/playwright/wildz-race.png"});
        await button(/^Leave race/).tap();
        await button(/^Trail race/).waitFor();
      }
      const after = await space();
      if (page.url() !== url || after.spaceId !== before.spaceId || after.position.x !== before.position.x ||
          after.position.z !== before.position.z || errors.length) throw Error(JSON.stringify({before,after,errors}));
      results.push({checkpoint,position:after.position,space:after.spaceId});
    } finally {
      await context.close();
    }
  }
  return results;
}
