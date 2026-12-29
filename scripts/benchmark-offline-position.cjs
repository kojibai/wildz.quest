// Isolate reopening at the same point. Equal joystick durations now save
// different map positions. Leave both worlds stationary until offline.
const { chromium } = require("playwright");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { measureOpening } = require("./benchmark-first-movement.cjs");
const receipt = readFileSync("tests/support/receiz-kai-receipt.json","utf8");

async function sample(browser, port) {
  const origin = "http://127.0.0.1:"+port;
  const context = await browser.newContext({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  try {
    await context.route("**/*", route=>{
      const url = new URL(route.request().url());
      return url.origin===origin && !url.pathname.startsWith("/api/") ? route.continue() : route.fulfill({status:503,json:{ok:false}});
    });
    const errors=[];
    context.on("page", page=>page.on("pageerror", e=>errors.push(e.message)));
    const setup=await context.newPage();
    await setup.addInitScript(measureOpening,receipt);
    await setup.goto(origin,{waitUntil:"commit"});
    await setup.waitForFunction(()=>window.opening?.t.world);
    await setup.waitForTimeout(1500);
    await setup.getByRole("button",{name:/Open profile for/}).first().tap();
    const start=Date.now();
    await setup.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-startup.png");
    await setup.waitForFunction(()=>document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    const importMs=Date.now()-start;
    await setup.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await setup.waitForTimeout(2200);
    await setup.close();
    await context.setOffline(true);
    const page=await context.newPage();
    await page.addInitScript(measureOpening,receipt);
    const session=await context.newCDPSession(page);
    await page.goto(origin,{waitUntil:"commit"});
    await page.waitForFunction(()=>window.opening?.t.world);
    const pad=await page.locator(".wildz-dpad").boundingBox();
    const x=pad.x+pad.width/2+31, y=pad.y+pad.height/2;
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
    await page.waitForFunction(()=>window.opening.t.redraw,null,{timeout:3000});
    await page.waitForTimeout(1200);
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    const result=await page.evaluate(()=>{
      const {t,stats,before,lost}=window.opening;
      return {worker:!!navigator.serviceWorker.controller, inventory:/\/\s*1000\b/.test(document.body.innerText),
        before,after:document.querySelector(".wildz-minimap").getAttribute("aria-label").split(". ")[1],
        lost:!!lost, contexts:stats.contexts,draws:stats.draws,triangles:stats.triangles, context:t.context,
        world:t.world,redraw:t.redraw,touch:t.redraw-t.touch,position:t.position-t.touch};
    });
    assert.ok(result.worker && result.inventory && result.contexts===1 && !result.lost && result.triangles>0);
    assert.match(result.before,/X 6176, Z -34860/);
    assert.notEqual(result.after,result.before);
    assert.deepEqual(errors,[]);
    return {port,importMs,...result};
  } finally { await context.close(); }
}
async function main(){
  const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist","--enable-precise-memory-info"]});
  const rows=[];
  mkdirSync("output/response",{recursive:true});
  try {
    for(let i=0;i<4;i++) for(const port of i%2?[3271,3272]:[3272,3271]){
      const row=await sample(browser,port);
      console.log(port,row.importMs,row.world,row.redraw,row.touch,row.draws,row.triangles);
      rows.push(row);
      writeFileSync("output/response/stationary.json",JSON.stringify(rows,null,2));
    }
  } finally { await browser.close(); }
}
main().catch(error=>{ console.error(error);process.exitCode=1; });
