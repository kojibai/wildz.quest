// After pnpm test, run node scripts/prepare-gameplay-soak.mjs and serve the
// production build on 127.0.0.1:3197. Run with WebKit using playwright-cli
// run-code --filename scripts/check-voice-onset.js. No real account or mic.
// Measure from final transcript to the first non-silent scheduled sample.
// Include recognition lead separately. This cannot measure speaker latency.
async page => {
  const origin = "http://127.0.0.1:3197";
  const results = [];
  // Select an isolated test with about:blank#novel or about:blank#revisions.
  const cases = page.url().endsWith("#revisions") ? [["Cora",430]]
    : page.url().endsWith("#novel") ? [[null,0]]
    : [["Ilaria",0], ["Oriana",4300], ["Ari",360], [null,0]];
  for (const [name, lead] of cases) {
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
        window.performances=[];
        window.addEventListener("wildz-creature-voice-latency",event=>{
          window.performances.push({...event.detail,at:performance.now()});
        });
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(message,...rest) {
          if (message?.type==="render") {
            const render={text:message.text,at:performance.now(),voice:message.voice,blend:message.alternateShare};
            window.renders.push(render);
            const received=event=>{
              if (event.data?.id!==message.id || event.data.type==="rendering") return;
              render.reply=performance.now();
              render.samples=event.data.samples?.byteLength/4;
              this.removeEventListener("message",received,true);
            };
            // Observe receipt before the application schedules the audio.
            this.addEventListener("message",received,true);
          }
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
            const expectedEnd=Math.max(args[0]||0,this.context.currentTime)+this.buffer.duration/rate;
            this.addEventListener("ended",()=>{
              clip.end=performance.now();
              clip.completed=this.context.currentTime>=expectedEnd-.03;
            });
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
      if (name===null) {
        // The introduction primes the same worker. The recall receives
        // only a final transcript and must produce the entire quote live.
        const note="My wren sang "+Math.floor(10+Math.random()*90)+" times. What is your name?";
        await finish(await speak(note,true));
        const at=await speak("What did I tell you about my wren?",true);
        await finish(at);
        const sample=await p.evaluate(({at,note})=>{
          const expected='You said, “'+note+'”';
          const renders=window.renders.filter(r=>r.at>=at || r.text.includes(note));
          const scheduled=window.clips.filter(c=>c.start>=at);
          const r=renders[0], c=scheduled[0];
          const spoken=window.performances.filter(v=>v.at>=at);
          const previous=window.performances.filter(v=>v.at<at).at(-1);
          if (spoken.length!==1 || spoken[0].engine!=="receiz-proof-neural-offline" ||
              !previous?.signature || previous.signature!==spoken[0].signature) {
            throw Error("the same neural voice must speak the introduction and the recalled turn");
          }
          if (renders.length!==1 || r.text!==expected || !r.samples || r.at<at ||
              scheduled.length!==1 || !c.completed || !c.end || c.start<r.reply || c.start+c.offset>=c.end) {
            throw Error("missing, prepared, partial or duplicated novel speech");
          }
          return {text:r.text,voice:r.voice,blend:r.blend,dispatchMs:Math.round(r.at-at),
            workerMs:Math.round(r.reply-r.at),onsetMs:Math.round(c.start+c.offset-at),
            endedMs:Math.round(c.end-at)};
        },{at,note});
        await tap(/^End call$/);
        const captions=await p.locator("dialog [aria-live] p").allTextContents();
        if (!captions.some(text=>text.includes(sample.text))) throw Error("wrong recalled caption");
        if (errors.length) throw Error(errors.join(", "));
        results.push({...sample,within500:sample.onsetMs<=500});
        continue;
      }
      await finish(await speak("What is your name?",true));
      await tap(/^Minimize call$/);
      const before=await p.evaluate(()=>window.clips.length);
      if (name==="Cora") {
        for (const [guess,ms] of [["Clara",600],["Cara",420],["Coral",420]]) {
          await speak(guess,false);
          await p.waitForTimeout(ms);
        }
      }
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
        const words=window.renders.filter(r=>r.text===name+".");
        if (!clip || clip.start<at || words.length!==1 || window.renders.some(r=>r.text.includes("Anne"))) {
          throw Error("missing, premature, stale or repeated voice");
        }
        if (name==="Cora") {
          const jobs=window.renders.filter(r=>["Clara.","Cara.","Coral.","Cora."].includes(r.text));
          if (jobs.at(-1)!==words[0] || !clip.completed || window.clips.length!==before+1 ||
              jobs.some((job,i)=>i && job.at<jobs[i-1].reply)) {
            throw Error("queued superseded guesses or incomplete final speech");
          }
          return {renders:jobs.map(job=>job.text),onsetMs:Math.round(clip.start+clip.offset-at)};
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
