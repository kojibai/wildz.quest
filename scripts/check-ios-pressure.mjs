// Run after pnpm test. Use a fresh, isolated Safari automation session on
// port 4798. The script never accesses a player account or a live origin.
import fs from "node:fs";
import ts from "typescript";
import path from "node:path";
const sid=process.env.WILDZ_SAFARI_SESSION;
if(!sid || !/^[a-zA-Z0-9-]+$/.test(sid))throw Error("Set WILDZ_SAFARI_SESSION for a blank test tab");
const base="http://127.0.0.1:4798/session/"+sid;
async function run(script) {
 const r=await fetch(base+'/execute/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({script,args:[]})});
 const {value}=await r.json(); if(value?.error)throw Error(value.message);return value;
}
const mods=new Map();
function add(file) {
 if(mods.has(file))return file;
 if(!file.startsWith('.test-build/src/'))throw Error(file);
 const src=fs.readFileSync(file,'utf8');mods.set(file,null);
 const js=ts.transpile(src,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}).replace(/require\(["']([^"']+)["']\)/g,(_,id)=>'require('+JSON.stringify(add(path.join(path.dirname(file),id)))+')');
 mods.set(file,js);return file;
}
const names=['wilds-ground-weather','wilds-kai-wind','wilds-explorer-swim-pose','kai-klok-moment','../market/wildz-market-discovery'];
const ids=names.map(s=>add(path.normalize('.test-build/src/features/play/'+s+'.js')));
const script=`
const mods={${[...mods].map(([f,s])=>JSON.stringify(f)+':function(exports,require){'+s+'}').join(',\n')}};
const cache={};function require(f){if(!cache[f])mods[f](cache[f]={},require);return cache[f]}
const [ground,air,pose,clock,market]=${JSON.stringify(ids)}.map(require);
const weather=air.createWildsKaiWeatherSample(),field=ground.createGroundWeather(),swim=pose.createWildsExplorerSwimPose();
const pulse=clock.kaiUPulseFromISOString("2026-12-14T12:00:00.000Z");
const collection=Array.from({length:5000},(_,i)=>({assetId:"card-"+i,ownerHandle:"player"+i}));
const listings=collection.map(({assetId,ownerHandle},i)=>({listingId:assetId,kind:"creature",asset:{kind:"creature",assetId},sellerHandle:"@"+ownerHandle,status:"active",title:"Companion "+i,priceUsdCents:String(100+i*7919%10000)})).reverse();
const index=market.indexWildzListingCards(collection);
const buckets={frames:[],simulation:[],search:[],price:[],featured:[],marketFrame:[]};
let prev=0,prior=false,i=0;
const s=window.wildzProbe={i:0,hidden:0}; const stats=a=>{a.sort((a,b)=>a-b);return [a.length,a[Math.floor(a.length*.5)],a[Math.floor(a.length*.95)],a.at(-1),a.filter(x=>x>50).length]};
function step(now){
 try{
 if(window.wildzProbe!==s)return;
 if(document.hidden)s.hidden++;
 if(prev){buckets.frames.push(now-prev);if(prior)buckets.marketFrame.push(now-prev)}prev=now;
 let start=performance.now();
 for(let j=0;j<32;j++){
 const n=i*32+j,angle=n*.013+Math.sin(n*.0023)*1.7,x=n*.12,z=120*Math.sin(angle),at=pulse+Math.floor(n*45000000/clock.KAI_PULSE_DURATION_MS);
 field.update(at,Math.floor(x/8)*8,Math.floor(z/8)*8);air.writeWildsKaiWeather(weather,at,x,z,0);
 pose.writeWildsExplorerSwimPose(swim,n%800<360?-.5+Math.sin(angle):undefined,.14,0,0,1,.045);
 }
 buckets.simulation.push(performance.now()-start);
 prior=i%10===0;
 if(prior){
 const mode=['search','price','featured'][(i/10)%3];const sel={...market.initialMarketDiscovery,query:mode==='search'?'companion player':'',sort:mode==='price'?'price-low':'featured'};
 start=performance.now();
 const rows=market.discoverWildzMarketListings(listings,sel,collection,undefined,index);
 buckets[mode].push(performance.now()-start);
 if(rows.length!==5000 || (mode==='price' && rows[0].priceUsdCents!=='100'))throw Error('market selection failed');
 }
 s.i=++i;
 if(i<10001)requestAnimationFrame(step);
 else s.result=Object.fromEntries(Object.entries(buckets).map(([k,a])=>[k,stats(a)]));
 }catch(e){s.error=e.message}
}
requestAnimationFrame(step);return [document.visibilityState,innerWidth,innerHeight];`;

if (await run('return location.href;')!=='about:blank')throw Error('Use a blank Safari automation session');
console.log(await run(script));
for (let j=0;j<95;j++){
  await new Promise(resolve=>setTimeout(resolve,4000));
  const probe=await run('return window.wildzProbe;');
  if(!probe || probe.error || probe.hidden)throw Error(probe?.error || "Foreground session interrupted");
  if(probe.result){
    console.log('Milliseconds by stage [count, median, p95, max, over50]',probe.result);
    break;
  }
  if(j===94)throw Error('Frame probe timed out');
}
