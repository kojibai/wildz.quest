// Local production previews and the same restored profile as benchmark-first-movement.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { measureOpening } = require("./benchmark-first-movement.cjs");

async function run(browser, port) {
  const origin = "http://127.0.0.1:" + port;
  const context = await browser.newContext({
    viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2, serviceWorkers:"block"
  });
  try {
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/") ?
        route.continue() : route.fulfill({status:503,json:{ok:false}});
    });
    const page = await context.newPage(), errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(measureOpening, readFileSync("tests/support/receiz-kai-receipt.json","utf8"));
    await page.goto(origin,{waitUntil:"commit"});
    const profile=page.getByRole("button",{name:/Open profile for/}).first();
    await profile.tap();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-startup.png");
    await page.waitForFunction(() => document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    await page.waitForTimeout(2000);
    await page.reload({waitUntil:"commit"});
    await profile.waitFor();
    await page.evaluate(() => {
      const seen=new Set(), missing=new Set(), shown=new Set(), late=new Set();
      const selector="[data-market-value-asset]";
      const price=el=>/\d/.test(el.querySelector("strong")?.textContent ?? "");
      const check=el=>{
        const id=el.dataset.marketValueAsset;
        if(seen.has(id)) return;
        seen.add(id);
        if(!price(el)) missing.add(id);
      };
      const observer=new MutationObserver(records=>{
        for(const r of records) for(const n of r.addedNodes) {
          if(n.nodeType!==1) continue;
          if(n.matches(selector)) check(n);
          for(const el of n.querySelectorAll(selector)) check(el);
        }
      });
      observer.observe(document.body,{childList:true,subtree:true});
      window.scan=()=>{
        for(const el of document.querySelectorAll(selector)){
          check(el);
          const box=el.getBoundingClientRect();
          if(box.bottom>0 && box.width && box.top<innerHeight) {
            shown.add(el.dataset.marketValueAsset);
            if(!price(el)) late.add(el.dataset.marketValueAsset);
          }
        }
      };
      window.prices=()=>({mounted:seen.size,missing:missing.size,visible:shown.size,late:late.size});
    });
    await profile.tap();
    await page.locator(".wildz-profile-card-entry[aria-setsize='1000']").first().waitFor();
    const result=await page.evaluate(async()=>{
      const grid=document.querySelector(".wildz-profile-card-grid");
      const sheet=grid.closest(".wildz-profile-sheet");
      const next=()=>new Promise(requestAnimationFrame);
      for(let i=0;i<10;i++)await next();
      const start=grid.getBoundingClientRect().top-sheet.getBoundingClientRect().top+sheet.scrollTop;
      const pitch=grid.children[2].getBoundingClientRect().top-grid.children[0].getBoundingClientRect().top;
      const gaps=[];
      let last=await next();
      for(const row of [0,1,2,4,8,16,28,60,120,240,496,389,80,17,0]){
        sheet.scrollTop=start+row*pitch;
        for(let i=0;i<6;i++) {
          const stamp=await next();
          gaps.push(stamp-last);
          last=stamp;
          window.scan();
        }
      }
      return {...window.prices(),worst:Math.round(Math.max(...gaps)), over50:gaps.filter(t=>t>50).length};
    });
    console.log(port,JSON.stringify(result));
    assert.ok(result.visible>=30 && result.mounted>=100);
    assert.deepEqual(errors,[]);
    if(port===3271) assert.equal(result.missing+result.late,0);
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
  try { for(const port of [3272,3271]) await run(browser,port); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
