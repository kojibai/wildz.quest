// Run node scripts/test-creature-memory-scale.mjs --prepare-webkit first.
async page=>{
  const context=await page.context().browser().newContext({serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    const p=await context.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await context.route("**/*",route=>route.fulfill({contentType:"text/html",body:'<input type="file" multiple>'}));
    await p.goto("http://127.0.0.1:3197/");
    await p.addScriptTag({path:"tmp/creature-memory-scale/reader.js"});
    if (!(await p.evaluate(()=>typeof window.WildzReader?.openCarriedDialogue==="function"))) throw Error(errors.join(", ") || "missing reader");
    await p.locator("input").setInputFiles(["tmp/creature-memory-scale/memory.bin","tmp/creature-memory-scale/binding.json"],{timeout:60000});
    return await p.evaluate(async()=>{
      const [file,meta]=document.querySelector("input").files;
      const binding=JSON.parse(await meta.text());
      const started=performance.now();
      let maxSlice=0, reads=0;
      const slice=Blob.prototype.slice;
      file.arrayBuffer=()=>{throw Error("whole-file read")};
      file.slice=function(...args){reads++;const part=slice.apply(this,args);maxSlice=Math.max(maxSlice,part.size);return part;};
      const m=await WildzReader.openCarriedDialogue(file,binding);
      const ms=performance.now()-started;
      const samples=[];
      for(const [topic,want] of [["Moonfern",0],["trail 499999",499999],["trail 999999",999999],["Starfern",-1]]) {
        const start=performance.now();
        const hit=await m.recall(binding.owner,"What did I tell you about "+topic+"?");
        if(hit?.turnId!==(want<0?undefined:"turn:"+want)) throw Error("recall "+topic);
        samples.push([want,Math.round(performance.now()-start)]);
      }
      if (m.count!==1000000 || m.merkle.leafCount!==977 || m.fibonacci.checkpoints.length!==29 || maxSlice>700000) throw Error("unexpected range or segment count");
      return {ms,reads,maxSlice,count:m.count,pages:m.merkle.leafCount,checkpoints:m.fibonacci.checkpoints.length,samples};
    });
  } finally {await context.close();}
}
