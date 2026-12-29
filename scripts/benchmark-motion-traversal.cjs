// Requires the disposable flight and swim fixtures from prepare-gameplay-soak.mjs.
const { chromium } = require("playwright");
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const dir = "output/motion";
mkdirSync(dir,{recursive:true});
const receipt = readFileSync("tests/support/receiz-kai-receipt.json","utf8");
async function sample(browser, port, mode, round) {
  const origin = "http://127.0.0.1:" + port;
  const context = await browser.newContext({isMobile:true,hasTouch:true,deviceScaleFactor:2,
    viewport:{width:390,height:844},serviceWorkers:"block"});
  const page=await context.newPage(), errors=[];
  const id=mode+"-"+port+(round ? "-"+round : "");
  page.on("pageerror", e=>errors.push(e.message));
  page.on("console", e=>{if(e.type()==="error" && !/Failed to load resource|service worker/i.test(e.text())) errors.push(e.text());});
  let responses=0;
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin && !url.pathname.startsWith("/api/")) return route.continue();
    if(url.origin===origin && url.pathname==="/api/wilds/atlas"){
      responses++;
      const lastSeenAt = new Date().toISOString();
      const [x,z]=mode==="flight"?[6176,-34860]:[4996,4932];
      const players=Array.from({length:1000},(_,i)=>({
        playerId:"peer-"+i,handle:"peer"+i,style:"female",status:"available",practice:false,heading:0,lastSeenAt,
        activeCard:{proofDigest:"digest-"+i,name:"Fern",formId:"mintcub-1",stats:{health:33,power:21}},
        x:x-2-i%30*3+responses%6*.04,z:i<30?z-1-Math.floor(i*.5):i*8,roamingCreatures:[]
      }));
      return route.fulfill({json:{ok:true,players,clusters:[]}});
    }
    return route.fulfill({status:503,json:{ok:false}});
  });
  await page.addInitScript(value=>localStorage.setItem("receiz.kai.resumption.v1",value),receipt);
  const button=name=>page.getByRole("button",{name}).first();
  const pad=page.locator(".wildz-dpad"), map=page.locator(".wildz-minimap");
  try {
    await page.goto(origin,{waitUntil:"domcontentloaded"});
    await pad.waitFor();
    await button(/Open profile for/).tap();
    await page.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-"+mode+".png");
    await page.waitForFunction(()=>document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"));
    await page.waitForTimeout(2200);
    await page.keyboard.press("Escape");
    await pad.waitFor();
    if(mode==="flight") {
      await button(/^Flight\./).tap();
      await button(/^Flight\. Tap to land/).waitFor({timeout:5000});
    }
    const before=await map.getAttribute("aria-label");
    await page.waitForTimeout(600);
    const box=await pad.boundingBox(), x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.evaluate(()=>{
      const frames=window.traversalFrames=[];
      let last=performance.now();
      requestAnimationFrame(function frame(){
        const now=performance.now();frames.push(now-last);last=now;
        requestAnimationFrame(frame);
      });
    });
    for(let i=0;i<8;i++) {
      await page.mouse.move(x+Math.cos(i*.83)*38,y+Math.sin(i*.83)*38,{steps:4});
      await page.waitForTimeout(700);
    }
    const frames=await page.evaluate(()=>window.traversalFrames);
    await page.screenshot({path:dir+"/"+id+".jpg"});
    await page.mouse.up();
    const after=await map.getAttribute("aria-label");
    assert.notEqual(after,before);
    assert.ok(responses>0);
    if(mode==="swim") assert.match(await page.locator("body").innerText(),/Swimming with/);
    if(mode==="flight" && await button(/^Flight\. Tap to land/).isVisible()) await button(/^Flight\. Tap to land/).tap();
    await page.waitForTimeout(1100);
    await pad.waitFor();
    assert.deepEqual(errors,[]);
    console.log(id,frames.length,frames.filter(n=>n>50).length,responses,before,after);
    writeFileSync(dir+"/"+id+".json", JSON.stringify({id,frames,errors,responses,before,after}));
  } catch(e) {
    await page.screenshot({path:dir+"/"+id+"-error.jpg"});
    console.error(id,errors,e.message);
    process.exitCode=1;
  } finally {await context.close();}
}
async function main(){
  const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
  try {
    const count=Number(process.argv[2]||1), start=Number(process.argv[3]||0);
    for(let round=start;round<start+count;round++) for(const mode of ["flight","swim"]) {
      const baselineFirst = (mode==="flight") === (round%2===0);
      for(const port of baselineFirst?[3272,3271]:[3271,3272]) await sample(browser,port,mode,round);
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
