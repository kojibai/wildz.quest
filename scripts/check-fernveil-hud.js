async host=>{
 const context=await host.context().browser().newContext({serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try {
 const p=await context.newPage();
 await p.route("**/api/**",r=>r.fulfill({status:503,json:{ok:false}}));
 return await (async game => {
  const origin = "http://127.0.0.1:3193";
  const screens = [[390,844],[320,568],[360,720],[440,956],[844,390],[568,320],[1280,800]];
  const errors = [];
  game.on("pageerror", error => errors.push(error.message));
  game.setDefaultTimeout(30000);
  const approach = game.locator(".wilds-fernveil-passage-action[data-approach] .wilds-cave-entrance-cue");
  const state = async () => JSON.parse(await game.getByTestId("gameplay-state").textContent()).siteSpace.spaceId;
  const visit = async checkpoint => {
    await game.goto(origin+"/test-fixtures/player-gameplay?route=waterfall&checkpoint="+checkpoint+"&companion=swim",
      {waitUntil:"domcontentloaded",timeout:90000});
    await game.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
    await game.locator(".wilds-wallet-instrument").waitFor();
  };
  await visit("trail");
  await approach.waitFor();
  for (const [width,height] of screens) {
    await game.setViewportSize({width,height});
    await game.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const misses = await approach.evaluate(el => {
      const r = el.getBoundingClientRect();
      const issues = [];
      if (!r.width || r.left<0 || r.right>innerWidth || r.top<0 || r.bottom>innerHeight) issues.push("offscreen");
      if (getComputedStyle(el).pointerEvents!=="none") issues.push("intercepts input");
      const controls = [".wilds-wallet-instrument",".wilds-message-instrument",".wilds-search-reticle",".wilds-live-pill",
        ".wildz-mission-chip",".wilds-audio-settings summary",".wildz-player-action-pad",".wildz-movement-home",".wilds-companion-command"];
      for (const other of document.querySelectorAll(controls.join(","))) {
        const p = other.getBoundingClientRect();
        if (p.width && p.height && p.bottom>r.top && p.top<r.bottom && p.left<r.right && p.right>r.left)
          issues.push(other.className);
      }
      return issues;
    });
    if (misses.length) throw Error(width+" × "+height+" passage hint "+misses.join(", "));
  }
  await game.setViewportSize({width:390,height:844});
  await visit("pool");
  const enter = game.getByRole("button",{name:"Enter submerged passage"});
  await enter.waitFor();
  if (await approach.count() || (await enter.boundingBox()).height<44) throw Error("Passage action did not replace the hint");
  const outside = await state();
  await enter.tap();
  const leave = game.getByRole("button",{name:/Return outside|Leave cave|Emerge on the cliff/});
  await leave.waitFor();
  if (await state() === outside) throw Error("Failed to enter Fernveil");
  await leave.tap();
  await game.waitForFunction(id => JSON.parse(document.querySelector('[data-testid="gameplay-state"]').textContent).siteSpace.spaceId===id, outside);
  if (errors.length) throw Error(errors.join(", "));
  return {screens, entered:true, exited:true};
}
)(p);
 }finally{await context.close()}
}