import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

// Called with a Playwright page. Only the IndexedDB lifecycle is in scope.
// The SDK signing and exact artifact checks live in wilds-journal.test.ts.
export default async function checkJournalRecovery(page){
 const source=ts.transpileModule(fs.readFileSync('src/lib/receiz/local-seal/deferredSeal.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const ctx=await page.context().browser().newContext();
 ctx.setDefaultTimeout(8000);
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
 const setup=async (p,owner)=>{
  await p.goto("http://localhost:3197/");
  await p.addScriptTag({content:'window.exports={};'+source});
  await p.evaluate(owner=>{
   window.owner=owner;
   window.hits=0;
   window.phase=[];
   window.reports=[];
   window.held=exports.deferredSeals({
     surface:'QA',owner:async()=>window.owner,history:async()=>({count:7,commitment:'pinned'}),
     prepare:async cp=>{if(cp.count!==7 || cp.commitment!=='pinned')throw Error('wrong predecessor');},
     seal:async (input,check)=>{await check(); window.hits++; if(input.uncertain)throw Error('unknown');return {data:input.bytes};},
     display:items=>window.phase=items.map(i=>i.phase),failed:t=>window.reports.push(t)
   });
  },owner);
 };
 try{
 const [a,b]=await Promise.all([ctx.newPage(),ctx.newPage()]);
 await setup(a,'Alice');
 await a.evaluate(async()=>{await held.save({bytes:Uint8Array.of(1,3,8)},'first','id1');await held.save({uncertain:true},'second','id2');await held.save({bytes:Uint8Array.of(99)},'cancel','id3');await held.remove('id3','waiting');});
 await setup(a,'Bob'); assert.equal(await a.evaluate(async()=>(await held.read()).length),0);
 await Promise.all([setup(a,'Alice'),setup(b,'Alice')]);
 await ctx.setOffline(true);
 await Promise.all([a,b].map(p=>p.evaluate(()=>{window.stopQueue=held.start()})));
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>phase.length===2)));
 assert.equal(await a.evaluate(()=>window.hits),0);
 await ctx.setOffline(false);
 await a.waitForFunction(()=>phase.includes('ready') && phase.includes('review'),null,{timeout:7000});
 const rows=await a.evaluate(async()=> (await held.read()).map(r=>[r.id,r.phase,Array.from(r.output?.data??[])]));
 assert.deepEqual(rows,[['id1','ready',[1,3,8]],['id2','review',[]]]);
 const count=async()=> (await Promise.all([a,b].map(p=>p.evaluate(()=>window.hits)))).reduce((x,y)=>x+y);
 assert.equal(await count(),2);
 await a.evaluate(()=>{held.wake();held.wake()});
 await a.evaluate(()=>navigator.locks.request('receiz.deferred-seals.v1.drain',()=>{}));
 assert.equal(await count(),2);
 await b.close();await setup(a,'Alice');
 const again=await a.evaluate(async()=> (await held.read()).map(r=>[r.id,r.phase,Array.from(r.output?.data??[])]));
 assert.deepEqual(again,rows);
 return {rows,ownerIsolation:true,offlineRestart:true,cancellation:true,tabs:2,uncertainReplay:false};
 }finally{await ctx.close()}
}
