// After pnpm test and pnpm build, serve production on 127.0.0.1:3197.
// Pass the basename of the build's wildz-proof-voice.*.js as workerFile.
// Use an isolated browser. No account or microphone. Each fresh line must
// have exactly one full render in the real worker, including prepared lines.
async (page, workerFile, {continuation=false,lessonsOnly=false}={}) => {
  if (!/^wildz-proof-voice\.[a-z0-9]+\.js$/i.test(workerFile)) throw Error("Expected a production Kokoro worker");
  const context=await page.context().browser().newContext({serviceWorkers:"block"});
  const origin="http://127.0.0.1:3197";
  try {
    const p=await context.newPage();
    await p.route("**/*",route=>{
      const {origin:host,pathname}=new URL(route.request().url());
      if(host!==origin)return route.abort();
      if(pathname==="/")return route.fulfill({contentType:"text/html",body:"<button>Play</button>"});
      if(/^\/src\/[a-z0-9/-]+\.(js|json)$/i.test(pathname))
        return route.fulfill({path:".test-build"+pathname,contentType:pathname.endsWith(".js")?"text/javascript":"application/json"});
      if(/^\/(?:_next\/static\/chunks|models|vendor\/onnxruntime)\//.test(pathname))return route.continue();
      return route.abort();
    });
    await p.goto(origin);
    await p.evaluate(async ({file,continuation,lessonsOnly})=>{
      const {beginCreatureVoiceStream,createVoicePhraseCache,createConversationOpening}=await import("/src/features/play/creature-voice-playback.js");
      const {wildzStreamingVoiceProfile}=await import("/src/lib/receiz/wildz-voice-lock.js");
      const voice=wildzStreamingVoiceProfile("expression:0123456789abcdef");
      const phrases=createVoicePhraseCache();
      const opening=createConversationOpening(phrases);
      let turn, workers=0;
      window.Worker=class extends Worker {
        constructor(){
          super("/_next/static/chunks/"+file);
          workers++;
          this.addEventListener("message",({data})=>{
            if (data.type==="rendering") turn.inference=performance.now();
            if (data.type==="rendered") turn.pcm=performance.now();
          });
        }
        postMessage(message,...args){
          if(message.type==="render"){
            turn.requests.push(message.text);
            message={...message,reportStart:true};
          }
          return super.postMessage(message,...args);
        }
      };
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at=0,...args){
        const first=this.buffer.getChannelData(0).findIndex(sample=>Math.abs(sample)>.002);
        const rate=this.playbackRate.value*2**(this.detune.value/1200);
        if(turn.schedule && first>=0) {
          const from=Math.max(at,this.context.currentTime);
          turn.schedule.push({from,to:from+this.buffer.duration/rate});
        }
        const offset=Math.max(0,at-this.context.currentTime)+(this.context.baseLatency||0)+first/(this.buffer.sampleRate*rate);
        if(first>=0) turn.onset??=performance.now()+1000*offset;
        turn.buffers++;
        return start.call(this,at,...args);
      };
      document.querySelector("button").onclick=()=>{
        const fieldContext=new AudioContext({sinkId:{type:"none"}});
        window.result=(async()=>{
          await fieldContext.resume();
          const rows=[];
          // Keep common speech separate from the novel synthesis benchmark.
          // Start without a preview or model. Verify every sentence reaches
          // a non-silent buffer through the real conversation stream.
          if (lessonsOnly) {
            try {
              for (const [text,count] of [
                ["Open the Foraging Satchel. Choose Gather kindling, then Build bonfire on dry ground.",2],
                ["Let's find a friend! Tap the ground to scan for a wild creature.",2],
                ["Tap the terrain to scan. When a signal appears, check the hiding spot.",2],
                ["Look up! Tap the signal in the air.",1]
              ]) {
                turn={requests:[],buffers:0,schedule:[]};
                const send=performance.now();
                const stream=beginCreatureVoiceStream("held",voice,{uPulse:1234,fieldContext,neuralOnly:true,
                  conversation:true,temperament:"gentle",phrases},new AbortController().signal);
                stream.pushText(text);
                stream.finish();
                if (!await stream.completed || workers || !turn.onset || turn.schedule.length!==count)
                  throw Error("Missing trail audio "+JSON.stringify({text,workers,turn}));
                rows.push({text,onsetMs:Math.round(turn.onset-send),buffers:turn.buffers,workers});
              }
              return rows;
            } finally { await fieldContext.close(); }
          }
          for(const [text,headStart,corrected] of [
            ["Amber clouds drift past our ridge.",0],
            ["Saffron!",0],
            ["Larkspur Creek looks quieter tonight.",0],
            ["A fox brushed the snow off her tail and raced toward the meadow.",0],
            ["Vesper.",0],
            ["I wondered where those purple moths came from.",0],
            ["Moss covered the tiny bridge.",400],
            ["Luna found a silver leaf.",4000],
            ...(continuation ? [["A blue jay just landed next to the orchard.",400,true]] : []),
          ]){
            const controller=new AbortController();
            turn={requests:[],buffers:0};
            if(corrected){
              // The isolated profile has no installed call pack. A revised first
              // sentence must start now, even if the earlier lookup missed.
              opening.prepare("What's your favorite part of autumn? I saw a goldfinch outside the orchard.",voice,"gentle");
              await new Promise(resolve=>setTimeout(resolve,110));
              if(turn.requests.length || turn.buffers)throw Error("Unexpected speculative rendering");
            }
            const begin=performance.now();
            // Model a stable recognition hypothesis. No extra wait on the
            // unassisted path. Report preparation separately, even on a hit.
            if(headStart){
              opening.prepare(text,voice,"gentle");
              if(corrected && turn.requests[0]!==text)throw Error("Correction lost its preparation window");
              await new Promise(resolve=>setTimeout(resolve,headStart));
            }
            const send=performance.now();
            const stream=beginCreatureVoiceStream("held",voice,{uPulse:1234,fieldContext,neuralOnly:true,conversation:true,
              temperament:"gentle",phrases:opening.take(phrases,controller.signal)},controller.signal);
            stream.pushText(text);
            stream.finish();
            const played=await stream.completed;
            if(!played || !turn.onset || !turn.pcm || turn.buffers!==1 || workers!==1 ||
              turn.requests.length!==1 || turn.requests[0]!==text) throw Error("Incomplete or reused audio at line "+(rows.length+1)
                +" "+JSON.stringify({played,workers,buffers:turn.buffers,requests:turn.requests.length,
                  started:!!turn.inference,received:!!turn.pcm,scheduled:!!turn.onset,elapsedMs:Math.round(performance.now()-begin)}));
            rows.push({text,previewMs:Math.round(send-begin),pcmMs:Math.round(turn.pcm-begin),
              inferenceMs:turn.inference===undefined?null:Math.round(turn.pcm-turn.inference),
              onsetMs:Math.round(turn.onset-send)});
          }
          if (continuation) {
            // Keep held and installed openings distinct from fresh synthesis.
            const {packedCallAudio}=await import("/src/features/play/field-voice-pack.js");
            const installed="Even through the water, I can hear you.";
            if(!await packedCallAudio(voice,"gentle",installed)) throw Error("Missing test recording");
            for(const [lead,tail] of [
              [rows[5].text,"A green one just landed on your pack."],
              [installed,"I saw a goldfish under that mossy rock."]
            ]) {
              const text=lead+" "+tail;
              const controller=new AbortController();
              turn={requests:[],buffers:0,schedule:[]};
              const begin=performance.now();
              opening.prepare(text,voice,"gentle");
              await new Promise(resolve=>setTimeout(resolve,2500));
              if(turn.requests[0]!==tail || turn.buffers)throw Error("Missing or audible continuation preview");
              const send=performance.now();
              const stream=beginCreatureVoiceStream("held",voice,{uPulse:1234,fieldContext,neuralOnly:true,conversation:true,
                temperament:"gentle",phrases:opening.take(phrases,controller.signal)},controller.signal);
              stream.pushText(text);
              stream.finish();
              if(!await stream.completed || workers!==1 || turn.requests.length!==1 || turn.buffers!==2 ||
                turn.schedule.length!==2 || !turn.pcm || !turn.onset) throw Error("Incomplete continuation");
              rows.push({text,previewMs:Math.round(send-begin),pcmMs:Math.round(turn.pcm-begin),
                onsetMs:Math.round(turn.onset-send),
                continuationGapMs:Math.round((turn.schedule[1].from-turn.schedule[0].to)*1000)});
            }
          }
          await fieldContext.close();
          return rows;
        })();
      };
    },{file:workerFile,continuation,lessonsOnly});
    await p.click("button");
    return await p.evaluate(()=>window.result);
  } finally {await context.close();}
}
