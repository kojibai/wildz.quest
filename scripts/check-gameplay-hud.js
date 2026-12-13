// With the production build on 127.0.0.1:3217, run
// playwright-cli run-code --filename scripts/check-gameplay-hud.js
async page => {
  const context = await page.context().browser().newContext({
    viewport: {width: 568, height: 320}, hasTouch: true, serviceWorkers: "block"
  });
  const errors = [];
  const samples = [];
  const controls = [
    ".wildz-explorer-capsule", ".wildz-minimap", ".wilds-live-badge", ".wilds-live-share",
    ".wilds-live-pill[class*='mode-']", ".wildz-crew-control", ".wildz-mission-chip",
    ".wildz-player-jump", ".wildz-player-crouch", ".wildz-player-hand.is-left", ".wildz-player-hand.is-right",
    ".wildz-dpad", ".wilds-audio-settings summary", ".wilds-wallet-instrument", ".wilds-message-instrument",
    ".wilds-kai-command-pill", ".wilds-world-tools-trigger", ".wilds-companion-command", ".wildz-construction-control"
  ];
  try {
    const game = await context.newPage();
    game.on("pageerror", error => errors.push(error.message));
    const origin = "http://127.0.0.1:3217";
    await game.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/") ? route.continue() : route.abort();
    });
    await game.goto(origin, {waitUntil: "domcontentloaded"});
    await game.locator(".wildz-dpad").first().waitFor({timeout: 30000});
    const screens = [
      [280,480], [280,653], [300,667], [320,420], [320,480], [320,568], [360,640],
      [375,667], [360,740], [375,812], [390,844], [414,896], [430,932],
      [768,1024], [744,1133], [820,1180], [834,1194], [1024,1366]
    ];
    for (const [width, height] of [[320,320], [375,320], ...screens.flatMap(([w, h]) => [[w,h], [h,w]])]) {
      await game.setViewportSize({width, height});
      // A center tap can pass even when the action pad covers the lower
      // edge of Share. Check the full pad bounds as well as hit targets.
      const misses = () => game.evaluate(selectors => {
        const missed = [];
        const compact = innerWidth <= 340 || innerHeight <= 389 || (innerWidth <= 540 && innerHeight <= 420);
        const slot = document.querySelector(".wilds-left-instrument-home").getBoundingClientRect();
        const stack = document.querySelector(".wildz-movement-home .wildz-quick-utilities").getBoundingClientRect();
        const pad = document.querySelector(".wildz-player-action-pad").getBoundingClientRect();
        const switchSide = compact && stack.left < slot.right && stack.right > slot.left && stack.top <= slot.bottom && stack.bottom > slot.top;
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) missed.push("overflow");
        function check(target, selector) {
          const rect = target.getBoundingClientRect();
          if (target.matches(".wildz-minimap,.wilds-live-badge,.wilds-live-share,.wilds-live-pill,.wilds-wallet-instrument,.wilds-message-instrument")
            && rect.right > pad.left && rect.left < pad.right && rect.bottom + 3 > pad.top && rect.top < pad.bottom) {
            missed.push(selector + " touches the action pad");
          }
          if (target.matches(".wilds-wallet-instrument,.wilds-message-instrument") && (rect.left >= innerWidth/2) !== switchSide) {
            missed.push(selector + " on wrong side");
          }
          if (rect.left < -1 || rect.top < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1
            || !target.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2))) missed.push(selector);
        }
        for (const selector of selectors) {
          const target = [...document.querySelectorAll(selector)].find(el => el.getBoundingClientRect().width > 0);
          if (!target) { missed.push(selector); continue; }
          check(target, selector);
        }
        for (const extra of document.querySelectorAll(".wildz-utility-actions button, .wilds-live-pill.event")) {
          if (extra.getBoundingClientRect().width) check(extra, extra.className);
        }
        return missed;
      }, controls);
      await game.waitForTimeout(450);
      let missed = await misses();
      if (missed.length) {
        await game.waitForTimeout(600);
        missed = await misses();
      }
      samples.push({width, height, missed});
      if (missed.length) { errors.push(width + "x" + height + " " + missed.join(", ")); continue; }
      const sound = game.locator(".wilds-audio-settings summary").first();
      await sound.tap({timeout: 2500});
      await game.getByRole("button", {name: "Close sound settings"}).tap({timeout: 2500});
      await game.locator(".wilds-audio-settings[open]").waitFor({state: "detached", timeout: 2500});
    }
    // Stress the same size twice without relying on a particular starter's
    // abilities. No actions are dispatched and no game data is modified.
    await game.setViewportSize({width: 568, height: 320});
    const sides = await game.evaluate(async () => {
      const tray = document.querySelector(".wildz-movement-home .wildz-quick-utilities");
      const home = document.querySelector(".wilds-left-instrument-home");
      const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const read = () => [".wilds-wallet-instrument", ".wilds-message-instrument"].map(selector => {
        const rect = home.querySelector(selector).getBoundingClientRect();
        return rect.left < innerWidth/2 ? "left" : "right";
      }).join("/");
      await settle();
      const before = read();
      const spacer = document.createElement("div");
      spacer.style.height = "1px";
      tray.append(spacer);
      await settle();
      const gap = tray.getBoundingClientRect().top - home.getBoundingClientRect().bottom;
      const scale = spacer.getBoundingClientRect().height;
      spacer.style.height = (1 + (gap + 6) / scale) + "px";
      await settle();
      const crowded = read();
      spacer.remove();
      await settle();
      return [before, crowded, read()];
    });
    if (sides.join(",") !== "left/left,right/right,left/left") errors.push("Tray resize " + sides.join(","));
  } finally {
    await context.close();
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return {viewports: samples.length, controlsPerSize: controls.length};
}
