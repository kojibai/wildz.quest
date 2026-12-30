// Two local production previews. Use a separate disposable context per run.
const { chromium } = require("playwright");
const { readFileSync, mkdirSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { measureOpening } = require("./benchmark-first-movement.cjs");
const receipt = readFileSync("tests/support/receiz-kai-receipt.json","utf8");
const dir = "output/motion";
const keyboard = process.argv.includes("--keyboard");
mkdirSync(dir,{ recursive:true });

async function sample(browser, port, mobile, round) {
  const origin = "http://127.0.0.1:" + port;
  const label = (keyboard ? "keyboard" : mobile ? "mobile" : "desktop") + "-" + port;
  const context = await browser.newContext({isMobile:mobile, hasTouch:true, deviceScaleFactor:mobile ? 2 : 1,
    viewport:mobile ? {width:390,height:844} : {width:1366,height:768}, serviceWorkers:"block"});
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith("/api/") ?
      route.continue() : route.fulfill({status:503,json:{ok:false}});
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => {
    if(e.type()==="error" && !/Failed to load resource|service worker/i.test(e.text())) errors.push(e.text());
  });
  await page.addInitScript(measureOpening,receipt);
  if (keyboard) await page.addInitScript(() => {
    window.addEventListener("keydown", event => {
      if (event.target.closest(".wildz-dpad") && event.key.startsWith("Arrow"))
        window.opening.t.touch = Math.round(performance.now());
    }, true);
  });
  await page.goto(origin,{waitUntil:"commit"});
  await page.waitForFunction(()=>window.opening?.t.world);
  const box=await page.locator(".wildz-dpad").boundingBox();
  const session=await context.newCDPSession(page);
  const point={x:box.x+box.width/2,y:box.y+box.height/2};
  const timed=[];
  if (keyboard) await page.locator(".wildz-dpad").focus();
  for(let i=0;i<13;i++) {
    await page.evaluate(()=>{
      const t=window.opening.t;
      delete t.touch; delete t.redraw; delete t.position;
    });
    const x=point.x+(i%2 ? -31 : 31), y=point.y;
    if(keyboard) await page.keyboard.press(i%2 ? "ArrowLeft" : "ArrowRight");
    else if(mobile) await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
    else { await page.mouse.move(x,y); await page.mouse.down(); }
    await page.waitForFunction(()=>window.opening.t.redraw,null,{timeout:3000});
    if(!round && i===0) await page.screenshot({path:dir+"/"+label+"-step.jpg"});
    await page.waitForTimeout(125);
    if(mobile) await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    else if(!keyboard) await page.mouse.up();
    timed.push(await page.evaluate(()=>{
      const {touch,position,redraw}=window.opening.t;
      return [position-touch,redraw-touch];
    }));
    await page.waitForTimeout(i===0 ? 750 : 160);
  }
  const result=await page.evaluate(()=>{
    const {frames,ticks,stats,t,lost}=window.opening;
    const canvas=document.querySelector(".wilds-canvas-wrap canvas");
    return {frames:frames.filter(([at])=>at>t.world+1000).map(([,dt])=>dt),
      ticks:ticks.filter(([at])=>at>t.world+1000),
      stats,lost,buffer:[canvas.width,canvas.height],heap:performance.memory.usedJSHeapSize};
  });
  assert.ok(!result.lost && result.stats.triangles>0 && result.buffer.every(n=>n>0));
  if(!round && !keyboard) {
    await page.locator(".wildz-player-jump").tap();
    await page.waitForTimeout(195);
    await page.screenshot({path:dir+"/"+label+"-jump.jpg"});
    await page.waitForTimeout(950);
    await page.screenshot({path:dir+"/"+label+"-land.jpg"});
  }
  await context.close();
  assert.deepEqual(errors,[]);
  return {label,round,timed,...result};
}
async function main(){
  const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist","--enable-precise-memory-info"]});
  const data=[], count=Number(process.argv[2]||4), single=keyboard ? undefined : process.argv[3];
  try {
    console.log(browser.version());
    for(let round=0;round<count;round++) for(const mobile of keyboard ? [false] : [true,false]) {
      for(const port of single?[+single]:round%2?[3271,3272]:[3272,3271]) {
        const result=await sample(browser,port,mobile,round);
        console.log(result.label,round,result.timed.map(t=>t[1]));
        data.push(result);
        writeFileSync(dir+"/browser-"+(keyboard ? "keyboard" : single||"paired")+".json",JSON.stringify(data));
      }
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
