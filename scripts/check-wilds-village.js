// Run with WebKit and a clean local Next dev server at port 3239.
// playwright-cli run-code --filename scripts/check-wilds-village.js
async page => {
  const browser=page.context().browser();
  const contexts=await Promise.all([1,2].map(()=>browser.newContext({viewport:{width:390,height:844},
    isMobile:true, hasTouch:true, serviceWorkers:"block"})));
  const errors=[];
  const pages=await Promise.all(contexts.map(c=>c.newPage()));
  try {
    const [a,b]=pages;
    await Promise.all(pages.map(async (p,i)=>{
      p.on("pageerror",e=>errors.push(e.message.slice(0,200)));
      p.on("console",msg=>{if(msg.type()==="error") errors.push(msg.text().slice(0,200));});
      await p.goto("http://127.0.0.1:3239/test-fixtures/field-duel?meet=1&seat="+(i+1),{timeout:90000});
      await p.waitForFunction(()=>JSON.parse(document.querySelector("canvas")?.dataset.cast||"{}").far===1,null,{timeout:45000});
    }));
    const read=p=>p.evaluate(()=>JSON.parse(document.querySelector("canvas").dataset.cast));
    const far=await read(a);
    const move=steps=>Promise.all(pages.map((p,i)=>p.evaluate(async ({key,steps})=>{
      for(let n=0;n<steps;n++){
        window.dispatchEvent(new KeyboardEvent("keydown",{key}));
        await new Promise(resolve=>setTimeout(resolve,85));
      }
    },{key:i?"ArrowDown":"ArrowUp",steps})));
    await move(26);
    await a.waitForFunction(()=>JSON.parse(document.querySelector("canvas").dataset.cast).middle===1);
    const middle=await read(a);
    await move(30);
    await Promise.all(pages.map(p=>p.waitForSelector(".wilds-remote-nameplate",{state:"attached"})));
    const close=await read(a);
    await a.evaluate(()=>{window.partner=document.querySelector(".wilds-remote-nameplate");
      window.partnerName=window.partner.textContent;
      window.drop=0;
      const check=()=>{
        if (!window.partner.isConnected) window.drop++;
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);});
    // Preserve the two real sessions and inject only the bystanders.
    await a.route("**/api/wilds/atlas?*",async route=>{
      const response=await route.fetch();
      const data=await response.json();
      const first=data.players[0];
      if(!first)return route.fulfill({response});
      for(let i=0;i<63;i++)data.players.push({...first,playerId:"local"+i,handle:"Guest "+i,
        x:13+Math.sin(i)*1.6,z:-6+Math.cos(i)*1.6,lastSeenAt:new Date().toISOString()});
      data.crowd=Array.from({length:2937},(_,i)=>{
        const r=6+39*Math.sqrt(i/2937);
        return ["extra"+i,13+Math.sin(i*2.4)*r,-6+Math.cos(i*2.4)*r,i%2,Date.now()];
      });
      await route.fulfill({response,json:data});
    });
    await a.waitForFunction(()=>{const s=JSON.parse(document.querySelector("canvas").dataset.cast);
      return s.middle+s.far===2989;},null,{timeout:20000});
    const village=await read(a);
    await a.waitForFunction(()=>document.querySelectorAll(".wilds-remote-nameplate").length===12);
    const info=await a.evaluate(()=>({name:window.partnerName, drops:window.drop,
      connected:window.partner.isConnected, all:Array.from(document.querySelectorAll(".wilds-remote-nameplate"),n=>n.textContent)}));
    const stable=info.connected && !info.drops && info.all.includes(info.name);
    await a.screenshot({path:"tmp/village-crowd.png"});
    await b.screenshot({path:"tmp/village-pair.png"});
    const result={far,middle,close,village,stable,info,errors:errors.slice(0,4)};
    if(!stable || errors.length)throw new Error(JSON.stringify(result));
    return result;
  } finally {
    await Promise.all(pages.map(p=>p.unrouteAll({behavior:"wait"})));
    await Promise.all(contexts.map(c=>c.close()));
  }
}
