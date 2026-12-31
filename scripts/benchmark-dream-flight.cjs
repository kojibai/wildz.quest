// Compare steady flight on two dev revisions, one at a time.
// Use separate, disposable profiles so the player's own data isn't touched.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {chromium} = require("playwright");
const port = Number(process.argv[2] ?? 3193);
const origin = "http://127.0.0.1:" + port;

async function flightSample() {
  const browser = await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
  try {
    const ctx = await browser.newContext({
      serviceWorkers:"block", viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await ctx.route("**/*",r=>{
      const url = new URL(r.request().url());
      return url.origin===origin && !url.pathname.startsWith("/api/")
        ? r.continue() : r.fulfill({status:503,json:{ok:false}});
    });
    await page.addInitScript(receipt=>localStorage.setItem("receiz.kai.resumption.v1",receipt),
      readFileSync("tests/support/receiz-kai-receipt.json","utf8"));
    await page.goto(origin+"/test-fixtures/dream-flight",{timeout:125000,waitUntil:"domcontentloaded"});
    await page.getByText("Enter dream",{exact:true}).click({timeout:40000});
    await page.locator("canvas").first().waitFor({timeout:40000});
    await page.waitForTimeout(1950);
    const stats = await page.evaluate(async()=>{
      const proto = WebGL2RenderingContext.prototype;
      const sub = proto.bufferSubData;
      let writes=0;
      proto.bufferSubData=function(...args) {
        if (args[2]?.length===1200*3) writes++;
        return sub.apply(this,args);
      };
      const frames = await new Promise(done=>{
        const ticks=[];
        function step(t) {
          ticks.push(t);
          if (t-ticks[0]<5700) requestAnimationFrame(step);
          else done(ticks);
        }
        requestAnimationFrame(step);
      });
      const diffs=frames.slice(1).map((v,i)=>v-frames[i]).sort((a,b)=>a-b);
      return {frames:diffs.length,p50:diffs[Math.floor(diffs.length*.5)],p95:diffs[Math.floor(diffs.length*.95)],
        max:diffs.at(-1),over50:diffs.filter(x=>x>50).length,
        misses:diffs.reduce((a,v)=>a+Math.max(0,Math.round(v/(1000/60))-1),0),writes};
    });
    assert.deepEqual(errors,[]);
    assert.ok(stats.p50>16 && stats.p50<17.5,"Requires a 60 Hz browser cadence");
    assert.ok(await page.getByRole("dialog",{name:"Astral flight"}).isVisible());
    console.log(JSON.stringify({chrome:browser.version(),...stats}));
  } finally {
    await browser.close();
  }
}
flightSample().catch(e=>{console.error(e);process.exitCode=1;});
