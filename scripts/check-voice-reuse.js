// Run after pnpm test with Playwright CLI in WebKit from the repo root.
// Serve only the compiled modules and public audio. No game account, device
// microphone, network or installed neural model is needed for this check.
async page => {
  const context=await page.context().browser().newContext({serviceWorkers:"block"});
  const origin="http://127.0.0.1:3197";
  try {
    const p=await context.newPage();
    const assets=[];
    await p.route("**/*",route=>{
      const {origin:host,pathname}=new URL(route.request().url());
      if(host!==origin)return route.abort();
      if(pathname==="/")return route.fulfill({contentType:"text/html",body:"<button>Play</button>"});
      if(/^\/src\/[a-z0-9/-]+\.(js|json)$/i.test(pathname))
        return route.fulfill({path:".test-build"+pathname,contentType:pathname.endsWith(".js")?"text/javascript":"application/json"});
      if(/^\/models\/[a-z0-9./_-]+$/i.test(pathname) && !pathname.includes("..")){
        assets.push(pathname);
        return route.fulfill({path:"public"+pathname});
      }
      return route.abort();
    });
    await p.goto(origin);
    await p.evaluate(async()=>{
      const {beginCreatureVoiceStream,createVoicePhraseCache}=await import("/src/features/play/creature-voice-playback.js");
      const {wildzStreamingVoiceProfile}=await import("/src/lib/receiz/wildz-voice-lock.js");
      const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
      const phrases=createVoicePhraseCache();
      const clips=[],start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at,...args){
        const first=this.buffer.getChannelData(0).findIndex(x=>Math.abs(x)>.01);
        if(first<0)throw Error("silent clip");
        const rate=this.playbackRate.value * 2**(this.detune.value/1200);
        const offset=Math.max(0,at-this.context.currentTime)+(this.context.baseLatency||0)+first/(this.buffer.sampleRate*rate);
        const clip={onset:performance.now()+offset*1000,ended:false};
        clips.push(clip);
        this.addEventListener("ended",()=>clip.ended=true,{capture:true,once:true});
        return start.call(this,at,...args);
      };
      document.querySelector("button").onclick=()=>{
        const fieldContext=new AudioContext();
        window.result=(async()=>{
          await fieldContext.resume();
          const results=[];
          for(const [text,expected] of [
            ["There you are! I missed you. Right here.",2],
            ["Right here. There you are! I missed you.",2],
            ["How about a secret hello? You give me two quick taps, and I'll answer with a heart made with my tail.",3],
            ["I'll come closer. Want to tell me, or should we just sit a while?",1],
          ]){
            const stream=beginCreatureVoiceStream("test",voice,{fieldContext,conversation:true,neuralOnly:true,phrases,temperament:"gentle",uPulse:700,birthMomentMs:0},new AbortController().signal);
            const at=performance.now();
            stream.pushText(text);
            stream.finish();
            const ok=await stream.completed;
            if(!ok || clips.length!==expected || clips.some(c=>!c.ended))throw Error("incomplete playback "+JSON.stringify(clips));
            results.push({text,onsetMs:Math.round(clips[0].onset-at),completed:clips.length});
            clips.length=0;
          }
          await fieldContext.close();
          return results;
        })();
      };
    });
    await p.click("button");
    const results=await p.evaluate(()=>window.result);
    if(assets.length!==5 || new Set(assets).size!==5)throw Error("unexpected voice reads "+assets.join(", "));
    return {results,reads:assets.length};
  } finally {await context.close();}
}
