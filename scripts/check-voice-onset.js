// After pnpm test, run node scripts/prepare-gameplay-soak.mjs and serve the
// production build on 127.0.0.1:3197. Run with WebKit using playwright-cli
// run-code --filename scripts/check-voice-onset.js. No real account or mic.
// Measure from final transcript to the first non-silent scheduled sample.
// Include recognition lead separately. This cannot measure speaker latency.
async page => {
  const origin = "http://127.0.0.1:3197";
  const results = [];
  for (const [name, lead] of [["Ilaria",0], ["Oriana",4300], ["Ari",360]]) {
    const context = await page.context().browser().newContext({
      serviceWorkers:"block", viewport:{width:390,height:844}, isMobile:true,
      hasTouch:true, deviceScaleFactor:2,
      userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
    });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on("pageerror",error=>errors.push(error.message));
      await context.route("**/*",route=>{
        const url = new URL(route.request().url());
        if (url.origin!==origin) return route.abort();
        if (url.pathname.startsWith("/api/")) return route.fulfill({status:503,json:{ok:false}});
        return route.continue();
      });
      await p.addInitScript(()=>{
        const mic = class {
          start(){window.activeMic=this;}
          stop(){window.activeMic=null;queueMicrotask(()=>this.onend?.());}
          abort(){this.stop();}
        };
        for (const key of ["webkitSpeechRecognition","SpeechRecognition"]) {
          Object.defineProperty(window,key,{configurable:true,value:mic});
        }
        window.clips=[];
        window.renders=[];
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(message,...rest) {
          if (message?.type==="render") window.renders.push({text:message.text,at:performance.now()});
          return post.call(this,message,...rest);
        };
        const play = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          if (this.buffer?.sampleRate===24000 && !this.loop) {
            const when = Math.max(0,(args[0]||0)-this.context.currentTime)+(this.context.baseLatency||0);
            const rate = this.playbackRate.value * 2**(this.detune.value/1200);
            const first = this.buffer.getChannelData(0).findIndex(x=>Math.abs(x)>.01);
            if (first<0) throw Error("silent clip");
            const clip={start:performance.now(),offset:1000*when+first/(24*rate)};
            window.clips.push(clip);
            this.addEventListener("ended",()=>clip.end=performance.now());
          }
          return play.apply(this,args);
        };
      });
      await p.goto(origin,{waitUntil:"domcontentloaded"});
      const button = label=>p.getByRole("button",{name:label}).first();
      const tap = async label=>{await button(label).tap();await p.waitForTimeout(200);};
      const pad=button(/^Movement trackpad/);
      await pad.waitFor({timeout:30000});
      await tap(/Open profile for/);
      await p.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-flight.png");
      await p.waitForFunction(()=>document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"),null,{timeout:40000});
      await p.waitForTimeout(2500);
      await p.keyboard.press("Escape");
      await pad.waitFor();
      await tap(/^Talk to /);
      await tap(/^Call /);
      const speak=async(words,isFinal)=>{
        await p.waitForFunction(()=>!!window.activeMic,null,{timeout:40000});
        return p.evaluate(({words,isFinal})=>{
          const at=performance.now();
          window.activeMic.onresult({results:[Object.assign([{transcript:words}],{isFinal})]});
          return at;
        },{words,isFinal});
      };
      const finish=async at=>p.waitForFunction(t=>{
        const clips=window.clips.filter(c=>c.start>=t);
        return clips.length && clips.every(c=>c.end) && performance.now()-clips.at(-1).end>450;
      },at,{timeout:40000});
      await finish(await speak("What is your name?",true));
      await tap(/^Minimize call$/);
      const before=await p.evaluate(()=>window.clips.length);
      if (name==="Ari") {
        await speak("Anne",false);
        await p.waitForTimeout(300);
      }
      const line=name==="Oriana" ? "Call me "+name : name;
      if (lead) {
        await speak(line,false);
        await p.waitForTimeout(lead);
      }
      const at=await speak(line,true);
      await finish(at);
      const sample=await p.evaluate(({at,name,before})=>{
        const clip=window.clips[before];
        const words=window.renders.filter(r=>r.text.includes(name));
        if (!clip || clip.start<at || words.length!==1 || window.renders.some(r=>r.text.includes("Anne"))) {
          throw Error("missing, premature, stale or repeated voice");
        }
        return {workerLeadMs:Math.round(at-words[0].at),onsetMs:Math.round(clip.start+clip.offset-at)};
      },{at,name,before});
      await tap(/^Restore call$/);
      await tap(/^End call$/);
      if (!(await p.locator("dialog [aria-live] p").allTextContents()).some(text=>text.includes(name))) throw Error("wrong caption");
      if (errors.length) throw Error(errors.join(", "));
      results.push({name,interimMs:lead,...sample,within500:sample.onsetMs<=500});
    } finally {await context.close();}
  }
  return results;
}
