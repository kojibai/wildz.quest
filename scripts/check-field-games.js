// Local development fixture on 3193. Use a WebKit Playwright CLI session.
// The two mobile sessions have independent storage. No real player or payment is used.
async host => {
  const results = [];
  for (const checkpoint of ["table", "porch"]) {
    const context = await host.context().browser().newContext({
      serviceWorkers: "block", viewport: {width:390, height:844}, isMobile:true, hasTouch:true
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/api/**", route => route.fulfill({status:503,json:{ok:false}}));
      const url = "http://127.0.0.1:3193/test-fixtures/player-gameplay?route=showcase&building=alderspan-manor&checkpoint=" + checkpoint;
      await page.goto(url, {waitUntil:"domcontentloaded",timeout:90000});
      await page.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
      await page.locator(".wilds-wallet-instrument").waitFor({timeout:35000});
      await page.locator("canvas").first().waitFor();
      const button = name => page.getByRole("button",{name}).first();
      const space = async () => JSON.parse(await page.getByTestId("gameplay-state").textContent()).siteSpace;
      const before = await space();
      if (checkpoint === "table") {
        await button(/Play 21 with/).tap();
        await page.waitForTimeout(900);
        await page.screenshot({path:"output/playwright/wildz-table.png"});
        if (await button(/^Stand$/).count()) await button(/^Stand$/).tap();
        await button(/^Deal again/).tap();
        await button(/^Leave table/).tap();
        await button(/Play 21 with/).waitFor();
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
