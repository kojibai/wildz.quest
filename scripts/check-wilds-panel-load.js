// Run after scripts/prepare-gameplay-soak.mjs, production on localhost:3197.
// Disposable WebKit session. Simulated presence, no production accounts or writes.
// Intervals measure input to the next two animation callbacks, not display time.
async page => {
  const context=await page.context().browser().newContext({serviceWorkers:"block",viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const p=await context.newPage();
  const errors=[], visits=[], globalReads=[];
  let tick=0;
  p.on("pageerror",e=>errors.push(e.message.slice(0,140)));
  p.setDefaultTimeout(4000);
  try{
    await p.route("**/*",route=>{
      const u=new URL(route.request().url());
      if (u.origin!=="http://127.0.0.1:3197") return route.abort();
      if (!u.pathname.startsWith("/api/")) return route.continue();
      if(u.pathname==="/api/wilds/multiplayer/session") return route.fulfill({json:{
        ok:true,actor:{playerId:"guest:panel-test",practice:false},publication:{published:false,mode:"local_practice"},
        snapshot:{roomKey:"test",revision:1,players:[],messages:[],challenges:[],battles:[],roamingEncounters:[]}
      }});
      if(u.pathname!=="/api/wilds/atlas") return route.fulfill({status:503,json:{ok:false}});
      tick++;
      const time=Date.now(),x=Number(u.searchParams.get("x")), z=Number(u.searchParams.get("z"));
      const player=i=>({playerId:"test"+i,handle:"Guest"+i,style:i%2?"female":"male",status:"available",practice:false,
        heading:0,lastSeenAt:new Date(time).toISOString(),x:x-2-i%8*3+tick%6*.025,z:z-Math.floor(i/8)*4,
        activeCard:{proofDigest:"digest"+i,name:"Fern",formId:"mintcub-1",stats:{health:33,power:21}},roamingCreatures:[]});
      const field=u.searchParams.has("view"), number=Number(u.searchParams.get("page"));
      if(!field) globalReads.push(tick);
      const players=Array.from({length:field?64:1000},(_,i)=>player(i));
      const directory=u.searchParams.has("page")?{page:number,pages:16,players:Array.from({length:number===15?40:64},(_,i)=>player(64*number+i))}:undefined;
      const crowd=field?Array.from({length:936},(_,i)=>["test"+(i+64),x+Math.sin(i)*32+tick%6*.02,z+Math.cos(i)*32,i%2,time]):[];
      return route.fulfill({json:{ok:true,total:1000,players,clusters:[],directory,crowd}});
    });
    await p.addInitScript(()=>{
      const key="receiz:wilds:messenger:v1:guest:panel-test";
      if (!localStorage.getItem(key)) {
        const self={id:"guest:panel-test",handle:"Keeper"}, peer={id:"test1",handle:"Guest1"};
        const time=new Date().toISOString();
        const message={schema:"receiz.wilds_direct_message.v1",id:"m1",clientMessageId:"m1",conversationId:"saved",
          senderId:peer.id,senderHandle:peer.handle,recipientId:self.id,recipientHandle:self.handle,
          body:"Meet at the creek",createdAt:time,editedAt:null,deletedAt:null,replyToId:null,reactions:[]};
        const thread={schema:"receiz.wilds_conversation.v1",id:"saved",revision:1,participants:[self,peer],messages:[message],readThrough:{[self.id]:time},createdAt:time,updatedAt:time};
        localStorage.setItem(key,JSON.stringify({peers:[peer],conversations:[thread],rooms:[]}));
      }
      const log=window.perf={writes:0,frames:[],input:[],lost:0};
      const store=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(key.includes(":messenger:")) log.writes++;
        return store.call(this,key,value);
      };
      document.addEventListener("webglcontextlost",()=>log.lost++,true);
      document.addEventListener("pointerdown",()=>{
        const t=performance.now();
        requestAnimationFrame(()=>requestAnimationFrame(()=>log.input.push(Math.round(performance.now()-t))));
      },true);
      let last;
      function frame(t){ if(last) log.frames.push(Math.round(t-last));last=t;requestAnimationFrame(frame); }
      requestAnimationFrame(frame);
    });
    await p.goto("http://127.0.0.1:3197/",{waitUntil:"domcontentloaded",timeout:30000});
    const button=name=>p.getByRole("button",{name}).first();
    const pad=button(/^Movement trackpad/);
    await pad.waitFor({timeout:30000});
    await button(/Open profile for/).tap();
    await p.locator(".wildz-profile-proof-actions input[type=file]").setInputFiles("tmp/gameplay-soak-flight.png");
    await p.waitForFunction(()=>document.querySelector(".wildz-profile-handle")?.textContent.trim().startsWith("@keeper"),null,{timeout:45000});
    await p.waitForTimeout(2400);
    await p.keyboard.press("Escape");
    await pad.waitFor();
    await p.evaluate(()=>{window.perf.frames.length=0; window.perf.writes=0;});
    const tap=async (key,target)=>{
      const count=await p.evaluate(()=>window.perf.input.length);
      await target.tap();
      await p.waitForFunction(n=>window.perf.input.length>n,count);
      visits.push([key,await p.evaluate(()=>window.perf.input.at(-1))]);
    };
    const panels=[
      ["roster",/^Open global live/,/^Close live roster/],
      ["talk",/^Talk to /,/^Close conversation/],
      ["map",/^Open world map/,/^Close world map/],
      ["messages",/^Open messages/,/^Close messages/],
      ["market",/^Open Market$/,/^Back to world/],
      ["profile",/^Open profile for/],
      ["mission",/^Open mission details/],
      ["crew",/^Open creature crew/],
      ["tools",/^Open world tools/],
      ["command",/^Open living Command Center/],
      ["wallet",".wilds-wallet-instrument"],
      ["build",/^Create with creatures/]
    ];
    for(let i=0;i<2;i++) for(const [name,open,close] of panels){
      const trigger=typeof open==="string"?p.locator(open).first():button(open);
      if(!(await trigger.isVisible())) {errors.push("missing "+name);continue;}
      await tap(name,trigger);
      if(name==="roster"){
        await tap("all",button(/^All explorers/));
        await tap("page",button(/^Next explorers/));
        await p.locator(".wilds-live-player-list").getByText("Guest64",{exact:true}).waitFor();
        if(await p.locator(".wilds-live-player-list >button").count()!==64) throw Error("page length");
      }
      if(name==="messages"){
        await p.getByText("Meet at the creek",{exact:true}).first().waitFor();
        const search=p.getByRole("textbox",{name:"Search conversations"});
        await search.fill("Guest999");
        await p.getByText("Guest999",{exact:true}).first().waitFor();
        for (const letter of "Guest999") await search.press("Backspace");
        await p.getByText("Meet at the creek",{exact:true}).first().waitFor();
      }
      if(name==="profile"){
        const grid=p.locator(".wildz-profile-card-grid:visible");
        await grid.waitFor();
        // Each loaded preview contains another article. Count the actual
        // gallery entries so artwork timing cannot change the target.
        const tiles=grid.locator(".wildz-profile-card-entry");
        if(await tiles.count()>24) throw Error("unbounded first gallery");
        if(i===1){
          await tiles.nth(11).scrollIntoViewIfNeeded();
          await tiles.nth(13).waitFor({state:"attached"});
          await tiles.nth(13).scrollIntoViewIfNeeded();
          await p.waitForFunction(()=>document.querySelectorAll(".wildz-profile-card-entry")[13]?.querySelector("[data-market-value-asset]")?.textContent.includes("$"));
          const sheet=p.locator(".wildz-profile-sheet:visible");
          await sheet.evaluate(node=>{node.scrollTop=node.scrollHeight});
          await p.waitForFunction(()=> {
            const last=document.querySelector(".wildz-profile-card-grid:not([hidden]) > .wildz-profile-card-entry:last-child");
            return last && last.getAttribute("aria-posinset")===last.getAttribute("aria-setsize")
              && last.querySelector("[data-market-value-asset]")?.textContent.includes("$");
          });
          if(await tiles.count()>24) throw Error("unbounded last gallery");
        }
      }
      if(name==="market"){
        for(const tab of ["Activity","Sell","Explore"])await tap(tab,p.locator('nav[aria-label="Market views"] button').filter({hasText:tab}));
      }
      if(close) await tap("-"+name,button(close));
      else {
        await p.waitForTimeout(250);
        const exit=p.getByRole("button",{name:/^Close /i}).last();
        if(await exit.isVisible()) await tap("-"+name,exit);
        else await p.keyboard.press("Escape");
      }
      await p.waitForTimeout(160);
    }
    const stats=await p.evaluate(()=>{
      const {lost,writes,frames}=window.perf;
      frames.sort((a,b)=>a-b);
      return {lost,writes,frames:frames.length,p95:frames[Math.floor(frames.length*.95)],over50:frames.filter(ms=>ms>50).length};
    });
    if(stats.lost || errors.length) throw Error("render or navigation failure");
    return {stats,tick,globalReads:globalReads.length,visits,errors};
  }catch(e){
    const buttons=await p.evaluate(()=>Array.from(document.querySelectorAll("button")).filter(b=>b.getClientRects().length).map(b=>b.ariaLabel||b.textContent.trim().slice(0,22)).slice(-26));
    throw Error(JSON.stringify({visits,errors,buttons,reason:e.message.slice(0,260)}));
  }finally{await p.unrouteAll({behavior:"wait"});await context.close();}
}
