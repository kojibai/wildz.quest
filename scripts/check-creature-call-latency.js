// Run against pnpm start -p 3197 with Playwright CLI run-code --filename.
// Use about:blank#cold for separate first turns or #quick for a single pair.
// Use about:blank#reopen to load the public signed SDK test receipt and
// verify that both the invitation and its explanation survive a page reload.
// Use #return to close the tab and start a separate page with the same storage.
// #phone runs each common opening in a new mobile context. #delayed does
// the same with an extra 120 ms before serving every voice pack.
// Fresh storage, no service worker, unavailable APIs, simulated final speech.
// Estimate the first non-silent Web Audio sample, excluding speaker hardware.
async page => {
  const origin="http://127.0.0.1:3197";
  const results=[];
  const quick=page.url().endsWith("#quick");
  const delayed=page.url().endsWith("#delayed");
  const phone=delayed || page.url().endsWith("#phone");
  const returning=page.url().endsWith("#return");
  const reopen=returning || page.url().endsWith("#reopen");
  const cases=phone ? [["Can you hear me?"],["Hi!"],["How are you feeling?"],["What do you like?"],["What do you want to do?"]]
    : reopen ? [["What do you want to do?", "Why?"]]
    : page.url().endsWith("#cold") ? [["Hi!"],["How are you feeling?"],["Can you hear me?"]]
    : quick ? [["Can you hear me?"]] : [["Can you hear me?", "How are you feeling?", "What do you like?", "What do you want to do?", "Why?"]];
  for (const prompts of cases) for (const mobile of phone ? [true] : [true,false]) {
    const context=await page.context().browser().newContext({
      serviceWorkers:"block",viewport:mobile ? {width:390,height:844} : {width:1280,height:800},
      hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile ? 2 : 1,
      ...(mobile ? {userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"} : {})
    });
    let p=await context.newPage();
    const result={mobile,prompts,errors:[],requests:[],replies:[],openingPacks:[]};
    results.push(result);
    let stage="open";
    context.on("weberror",event=>{
      const e=event.error();
      result.errors.push(stage+" "+(e.stack || e.message).slice(0,300));
    });
    context.on("requestfailed",request=>{
      const url=new URL(request.url());
      if (url.origin===origin && url.pathname.includes("/field/"))
        (result.failedPacks??=[]).push([stage,url.pathname.split("/").pop(),request.failure()?.errorText]);
    });
    try {
      await context.route("**/*",async route=>{
        const url=new URL(route.request().url());
        if (url.origin!==origin) return route.abort();
        if (reopen && url.pathname==="/test-receipt") return route.fulfill({
          path:"tests/support/receiz-kai-receipt.json",contentType:"text/plain"
        });
        if (url.pathname.endsWith("creature-observer")) result.requests.push(route.request().postDataJSON().message);
        if (url.pathname.startsWith("/api/")) return route.fulfill({status:503,json:{ok:false}});
        if (url.pathname.includes("/field/")) {
          result.openingPacks.push({stage,file:url.pathname.split("/").pop()});
          if (delayed) await p.waitForTimeout(120);
        }
        return route.continue();
      });
      if (reopen) {
        await p.goto(origin+"/test-receipt");
        await p.evaluate(()=>localStorage.setItem("receiz.kai.resumption.v1",document.body.textContent));
      }
      await p.addInitScript(()=>{
        performance.setResourceTimingBufferSize(3000);
        const log=window.callLog={turns:[],overlaps:0};
        document.addEventListener("pointerdown",event=>{
          const name=event.target.closest("button")?.getAttribute("aria-label") || "";
          if (name.startsWith("Talk to ")) log.talk=performance.now();
          if (name.startsWith("Call ")) log.call=performance.now();
        },true);
        const observe=new MutationObserver(()=>{
          const turn=log.turns.at(-1);
          if (!turn || turn.caption!=null) return;
          const caption=document.querySelector('section[aria-label^="Live call"] p')?.textContent;
          if (caption && caption!==turn.previous && caption!==turn.prompt) turn.caption=Math.round(performance.now()-turn.at);
        });
        observe.observe(document,{subtree:true,childList:true,characterData:true});
        const Mic=class {
          start(){if(window.mic)log.overlaps++;window.mic=this;}
          stop(){window.mic=null;queueMicrotask(()=>this.onend?.());}
          abort(){this.stop();}
        };
        for (const key of ["webkitSpeechRecognition","SpeechRecognition"])
          Object.defineProperty(window,key,{configurable:true,value:Mic});
        const play=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(...args){
          const turn=log.turns.at(-1);
          if (turn && this.buffer?.sampleRate===24000 && !this.loop) {
            const pcm=this.buffer.getChannelData(0);
            const first=pcm.findIndex(x=>Math.abs(x)>.01);
            if (first<0) throw Error("silent voice clip");
            const rate=this.playbackRate.value*2**((this.detune?.value??0)/1200);
            const offset=Math.max(0,(args[0]??0)-this.context.currentTime)+(this.context.baseLatency||0);
            const elapsed=performance.now()-turn.at;
            turn.schedule??=Math.round(elapsed);
            turn.onset??=Math.round(elapsed+offset*1000+first/(24*rate));
            turn.clips++;
          }
          return play.apply(this,args);
        };
        window.addEventListener("wildz-creature-mouth",e=>{
          const turn=log.turns.at(-1);
          if (turn && e.detail.openness>.02) turn.mouth??=Math.round(performance.now()-turn.at);
        });
        window.addEventListener("wildz-creature-voice-latency",e=>{
          const turn=log.turns.at(-1);
          if (turn) {turn.starts++;turn.engine=e.detail.engine;}
        });
      });
      await p.goto(origin,{waitUntil:"domcontentloaded"});
      const button=name=>p.getByRole("button",{name}).first();
      const tap=async name=>mobile ? button(name).tap({timeout:10000}) : button(name).click({timeout:10000});
      await button(/^Talk to /).waitFor({timeout:30000});
      await tap(/^Talk to /);
      stage="call";
      await tap(/^Call /);
      await p.waitForFunction(()=>!!window.mic,null,{timeout:15000});
      for (const transcript of prompts) {
        await p.evaluate(words=>{
          const previous=document.querySelector('section[aria-label^="Live call"] p')?.textContent;
          if (!window.callLog.turns.length) {
            const loads=performance.getEntriesByType("resource").filter(entry=>entry.name.includes("/field/"));
            window.callLog.beforeTalk=loads.filter(entry=>entry.startTime<window.callLog.talk).map(entry=>entry.encodedBodySize);
            window.callLog.packs=loads.map(entry=>[Math.round(entry.startTime-window.callLog.talk),Math.round(entry.duration),entry.encodedBodySize]);
          }
          window.callLog.turns.push({at:performance.now(),clips:0,starts:0,prompt:words,previous});
          window.mic.onresult({results:[Object.assign([{transcript:words}],{isFinal:true})]});
        },transcript);
        await p.waitForFunction(()=>!!window.mic,null,{timeout:30000});
        result.replies.push(await p.locator('section[aria-label^="Live call"] p').innerText({timeout:1000}));
        if (prompts.length>1 && transcript===prompts[0]) await tap(/^Minimize call/);
        if (prompts.length>1 && transcript===prompts[1]) await tap(/^Restore call/);
      }
      await tap(/^End call/);
      if (reopen) {
        await tap(/^Close conversation/);
        result.log=await p.evaluate(()=>window.callLog);
        stage="reload";
        if (returning) {
          await p.close();
          p=await context.newPage();
          await p.goto(origin,{waitUntil:"domcontentloaded"});
        } else await p.reload({waitUntil:"domcontentloaded"});
        stage="restore";
        await button(/^Talk to /).waitFor({timeout:30000});
        await tap(/^Talk to /);
        await button(/^Close conversation/).waitFor({timeout:5000});
        const reopened=await p.getByRole("dialog").locator("p").allInnerTexts();
        const expected=prompts.flatMap((prompt,i)=>[prompt,result.replies[i]]);
        result.retained=expected.every((text,i)=>text && text===reopened.at(i-expected.length));
        if (!result.retained) result.errors.push("Missing or changed exchange after reload");
      }
    } catch (e) { result.errors.push(String(e).slice(0,240)); }
    finally {
      result.log??=await p.evaluate(()=>window.callLog).catch(()=>null);
      if (result.log?.overlaps || result.log?.turns.length!==prompts.length ||
          result.log?.turns.some(t=>t.starts!==1 || !t.clips || t.mouth==null || t.onset==null))
        result.errors.push("Missing or overlapping voice, mic or mouth response");
      result.overBudget=result.log?.turns.filter(t=>t.onset>=100).length;
      await context.close();
    }
  }
  return results;
}
