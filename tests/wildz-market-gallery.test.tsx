import assert from 'node:assert/strict';
/* eslint-disable @next/next/no-img-element -- Native image nodes measure the gallery's mount bounds. */
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {WildzMarketDiscovery} from '../src/features/market/WildzMarketDiscovery';
import {WildzMarketGalleryPage} from '../src/features/market/WildzMarketGalleryPage';
import {createWildzMarketCardPreparer} from '../src/features/market/wildz-market-card-preparation';
import {sealCollectedCard,wildsCardVerificationDiagnostics} from '../src/features/play/portable-card';
import type {WildzMarketOwnedCard} from '../src/lib/receiz/wildz-market-collection';
import {initialMarketDiscovery} from '../src/features/market/wildz-market-discovery';
import type {WildzMarketListingViewV128} from '../src/features/market/wildz-market-service-v128';
import {mountMutableReact} from './helpers/react-mutation-renderer';

const owned=(index:number):WildzMarketOwnedCard=>{
 const asset=sealCollectedCard({formId:index===71?'aerobeak-1':'mintcub-1',ownerReceizId:'seller.receiz.id',encounterId:`gallery-lookahead:${index}`,capturedAt:'2026-08-23T22:45:39.818Z'});
 return {assetId:asset.id,title:`Card ${index}`,proofDigest:asset.proof.digest,ownerHandle:'seller.receiz.id',claimKaiUPulse:null,claimHead:null,asset};
};
const noOp=()=>{};

test('a decoded card front stays painted outside the observer window for an immediate reverse scroll',async context=>{
 const saved=new Map(['IntersectionObserver','ResizeObserver'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 let notify:(near:boolean)=>void=()=>{};
 Object.defineProperty(globalThis,'IntersectionObserver',{configurable:true,value:class {
  constructor(private callback:(entries:{target:unknown;isIntersecting:boolean}[])=>void){}
  observe(target:unknown){notify=near=>this.callback([{target,isIntersecting:near}]);}unobserve(){}disconnect(){}
 }});
 Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:class {observe(){}unobserve(){}disconnect(){}}});
 context.after(()=>{for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 const view=await mountMutableReact(<WildzMarketGalleryPage active ready eager index={4} columns={2}><img alt="Complete card" src="/card.webp"/></WildzMarketGalleryPage>,{publicInstance:node=>node.type==='div'?{closest:()=>null}:null});
 context.after(()=>view.unmount());await view.flush();
 const front=view.nodes().find(node=>node.type==='img');assert.ok(front);
 notify(false);for(let frame=0;frame<4;frame++)await view.flush();
 // Momentum scrolling can reverse before any enter notification is delivered.
 assert.equal(view.nodes().find(node=>node.type==='img'),front);
 assert.equal(view.nodes().find(node=>node.props?.['data-gallery-page']===4)?.props?.['aria-hidden'],undefined);
});

test('the two-column feed reserves every row immediately and keeps resources out of creature pairs',async context=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'http://127.0.0.1:3100/test-fixtures/market'},matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 context.after(()=>{if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');});
 const rows=Array.from({length:72},(_,i)=>owned(i)),preparer=createWildzMarketCardPreparer({decodeImage:async()=>{}});
 const listings:WildzMarketListingViewV128[]=[{listingId:'gallery:resource',title:'Trail supplies',kind:'inventory',asset:{kind:'inventory',foodItemIds:[],materialLotIds:[],resourceLotIds:[]},sellerHandle:'seller.receiz.id',priceUsdCents:'100',status:'active',canBuy:true,canCancel:false}];
 await preparer.prepare(rows.slice(0,18));
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={listings} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);context.after(()=>view.unmount());
 for(let frame=0;frame<8;frame++)await view.flush();
 const pages=view.nodes().filter(node=>node.props?.['data-gallery-page']!==undefined);
 assert.equal(pages.length,37);assert.match(view.text(),/73 cards/);
 const articles=(node:typeof pages[number]):typeof pages=>[...(node.type==='article'?[node]:[]),...node.children.flatMap(articles)];
 assert.ok(pages.filter(page=>page.props?.['data-rendered']).every(page=>{const tiles=articles(page);return tiles.length===2||tiles.length===1&&tiles[0]!.props?.['data-listing-id']==='gallery:resource';}));
});

test('a ready next row renders before a slower later row finishes',async context=>{
 const saved=new Map(['window','IntersectionObserver','ResizeObserver'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'http://127.0.0.1:3100/test-fixtures/market'},matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 const observers=new Set<object>();
 Object.defineProperty(globalThis,'IntersectionObserver',{configurable:true,value:class {
  constructor(private callback:(entries:{target:unknown;isIntersecting:boolean}[])=>void,private options:{rootMargin?:string}={}){if(options.rootMargin==='650px 0px'||options.rootMargin==='2200px 0px')observers.add(this);}
  observe(target:{props?:Record<string,unknown>}){const index=target.props?.['data-gallery-page'];if(typeof index==='number')this.callback([{target,isIntersecting:index<(this.options.rootMargin==='650px 0px'?4:8)}]);}unobserve(){}disconnect(){}
 }});
 let resizeCount=0;
 const measured=new Set<unknown>();
 Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:class {
  constructor(){resizeCount++;}
  observe(node:unknown){measured.add(node);}
  unobserve(node:unknown){measured.delete(node);}
  disconnect(){measured.clear();}
 }});
 context.after(()=>{for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 const rows=Array.from({length:30},(_,i)=>owned(i));let release!:()=>void;
 const stalled=new Promise<void>(resolve=>{release=resolve;});context.after(release);
 const preparer=createWildzMarketCardPreparer({decodeImage:async url=>{if(url.includes(encodeURIComponent(rows[10]!.proofDigest)))await stalled;}});
 await preparer.prepare(rows.slice(0,6));
 const root={clientHeight:844,getBoundingClientRect:()=>({height:844,top:0,bottom:844})};
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>,{publicInstance:node=>node.type==='div'||node.type==='section'?{props:node.props,closest:()=>root,getBoundingClientRect:()=>({height:450,top:0,bottom:450})}:null});context.after(()=>view.unmount());
 for(let frame=0;frame<16;frame++)await view.flush();
 assert.equal(observers.size,2,'all fifteen rows share the same two distance observers');
 const next=view.nodes().find(node=>node.props?.['data-gallery-page']===3);
 assert.ok(next);assert.equal(next.props?.['data-rendered'],true);
 const images=(node:typeof next):number=>(node.type==='img'?1:0)+node.children.reduce((sum,child)=>sum+images(child),0);
 assert.equal(images(next),2);assert.equal(preparer.peek([rows[10]!]).size,0);
 assert.equal(resizeCount,1);
 assert.ok(measured.size>=4);
 context.after(()=>assert.equal(measured.size,0));
});

test('a rarity filter stays loading while unseen legacy revisions are being indexed',()=>{
 const {asset,...row}=owned(71);void asset;
 const html=renderToStaticMarkup(<WildzMarketDiscovery collection={[row]} listings={[]} selection={{...initialMarketDiscovery,rarity:'rare'}} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 assert.match(html,/Loading Market/);assert.doesNotMatch(html,/No matching cards|0 cards match/);
});

test('all prepared small fronts render immediately while undecoded rows preserve scroll space',async()=>{
 const rows=Array.from({length:72},(_,i)=>owned(i)),preparer=createWildzMarketCardPreparer({decodeImage:async()=>{}});
 await preparer.prepare(rows.slice(0,18));
 const before=wildsCardVerificationDiagnostics();
 const html=renderToStaticMarkup(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 assert.deepEqual(wildsCardVerificationDiagnostics(),before);
 assert.equal((html.match(/complete creature card/g)??[]).length,18);assert.doesNotMatch(html,/View creature · Card 71/);
 const distant=renderToStaticMarkup(<>{Array.from({length:11},(_,i)=><WildzMarketGalleryPage key={i} active ready={false} index={i+1} columns={2}><img alt={`Distant ${i}`} src="/card.webp"/></WildzMarketGalleryPage>)}</>);
 assert.doesNotMatch(distant,/<img/);assert.equal((distant.match(/height:450px/g)??[]).length,11);
});

test('a transient preparation failure cannot shrink an 86-card catalogue as effects settle',async context=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'http://127.0.0.1:3100/test-fixtures/market'},matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 context.after(()=>{if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');});
 const rows=Array.from({length:86},(_,index)=>owned(index));
 const preparer=createWildzMarketCardPreparer({decodeImage:async url=>{if(url.includes(encodeURIComponent(rows[1]!.proofDigest)))throw Error('network interrupted');}});
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 context.after(()=>view.unmount());
 for(let frame=0;frame<12;frame++)await view.flush();
 assert.match(view.text(),/86 cards/);assert.doesNotMatch(view.text(),/85 cards/);
});

test('a new identity service can prepare a whole card that failed in the previous service',async context=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'http://127.0.0.1:3100/test-fixtures/market'},matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 context.after(()=>{if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');});
 const rows=Array.from({length:6},(_,i)=>owned(i));
 const failed=createWildzMarketCardPreparer({decodeImage:async()=>{throw Error('guest read failed');}});
 const render=(cardPreparer:ReturnType<typeof createWildzMarketCardPreparer>)=><WildzMarketDiscovery cardPreparer={cardPreparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>;
 const view=await mountMutableReact(render(failed));context.after(()=>view.unmount());
 for(let frame=0;frame<6;frame++)await view.flush();assert.equal(failed.peek(rows).size,0);
 const held=createWildzMarketCardPreparer({decodeImage:async()=>{}});
 await view.update(render(held));for(let frame=0;frame<8;frame++)await view.flush();
 assert.equal(held.peek(rows).size,6);assert.equal(view.nodes().filter(node=>node.type==='img').length,6);
});

test('scrolling back uses retained fronts without rereading evicted complete proof objects',async context=>{
 const saved=new Map(['window','IntersectionObserver','ResizeObserver'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const watches:{target:{props?:Record<string,unknown>};margin:string;notify(near:boolean):void}[]=[];
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'http://127.0.0.1:3100/test-fixtures/market'},matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 Object.defineProperty(globalThis,'IntersectionObserver',{configurable:true,value:class {
  constructor(private callback:(entries:{target:unknown;isIntersecting:boolean}[])=>void,private options:{rootMargin?:string}={}){}
  observe(target:{props?:Record<string,unknown>}){watches.push({target,margin:this.options.rootMargin??'',notify:near=>this.callback([{target,isIntersecting:near}])});}unobserve(){}disconnect(){}
 }});
 Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:class {observe(){}unobserve(){}disconnect(){}}});
 context.after(()=>{for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 const rows=Array.from({length:80},(_,i)=>owned(i)),reads=new Map<string,number>();
 const preparer=createWildzMarketCardPreparer({readCard:async row=>{reads.set(row.assetId,(reads.get(row.assetId)??0)+1);return row.asset!;},decodeImage:async()=>{}});
 preparer.pin(rows.slice(0,6));await preparer.prepare(rows.slice(0,18));
 const root={clientHeight:844,getBoundingClientRect:()=>({height:844,top:0,bottom:844})};
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>,{publicInstance:node=>node.type==='div'||node.type==='section'?{props:node.props,closest:()=>root,getBoundingClientRect:()=>({height:900,top:0,bottom:900})}:null});
 context.after(()=>view.unmount());
 for(let frame=0;frame<6;frame++)await view.flush();
 const page=[...watches].reverse().find(watch=>watch.target.props?.['data-gallery-page']===3&&watch.margin==='650px 0px');
 assert.ok(page);page.notify(true);
 for(let frame=0;frame<6;frame++)await view.flush();
 page.notify(false);await view.flush();
 await preparer.prepare(rows.slice(18));assert.equal(preparer.peek(rows.slice(6,8)).size,0);
 const approach=[...watches].reverse().find(watch=>watch.target.props?.['data-gallery-page']===3&&watch.margin==='2200px 0px');
 approach?.notify(false);await view.flush();approach?.notify(true);page.notify(true);
 for(let frame=0;frame<12;frame++)await view.flush();
 assert.equal(preparer.peek(rows.slice(6,8)).size,0);
 assert.equal(preparer.peekGallery(rows.slice(6,8)).size,2);
 assert.ok(rows.slice(6,8).every(row=>reads.get(row.assetId)===1));assert.ok(preparer.peek(rows).size<=48);
 const secondPage=view.nodes().find(node=>node.props?.['data-gallery-page']===3)!;
 const images=(node:typeof secondPage):string[]=>[...(node.type==='img'?[String(node.props?.src)]:[]),...node.children.flatMap(images)];
 assert.equal(images(secondPage).length,2);assert.ok(images(secondPage).every(src=>src.startsWith('data:image/svg+xml')));
});

test('one slow image cannot hide its decoded neighbour or expose an unprepared trade',async()=>{
 const rows=[owned(0),owned(1),owned(2)];
 const preparer=createWildzMarketCardPreparer({decodeImage:async()=>{}});
 await preparer.prepare([rows[1]!]);
 const html=renderToStaticMarkup(<WildzMarketDiscovery cardPreparer={preparer} collection={rows} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 assert.match(html,/View creature · Card 1/);
 assert.match(html,/Card 0/);
 assert.doesNotMatch(html,/View creature · Card [02]/);
 assert.equal((html.match(/complete creature card/g)??[]).length,1);
});

test("fast gallery remount reuses only an identical decoded blob and releases idle URLs",async context=>{
 const {takeGalleryFront}=await import("../src/features/market/gallery-front-url");
 const prior=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{value:{hidden:false},configurable:true});
 context.after(()=>{if(prior) Object.defineProperty(globalThis,"document",prior);else Reflect.deleteProperty(globalThis,"document");});
 const revoke=context.mock.method(URL,"revokeObjectURL");
 const blob=new Blob(["front"]);
 const first=takeGalleryFront(blob);
 first.release();
 const second=takeGalleryFront(blob);
 assert.equal(second.url,first.url);
 const updated=takeGalleryFront(new Blob(["changed"]));
 assert.notEqual(updated.url,first.url);
 updated.release();
 await new Promise(resolve=>setTimeout(resolve,1300));
 assert.deepEqual(revoke.mock.calls.map(call=>call.arguments[0]),[updated.url]);
 Object.defineProperty(globalThis,"document",{value:{hidden:true},configurable:true});
 second.release();
 assert.equal(revoke.mock.callCount(),2);
});

test('revision conflicts keep artwork in place without a price, exact card, or purchase action',async context=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 context.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');});
 const row={...owned(480),asset:undefined};
 let reads=0,prices=0;
 context.mock.method(globalThis,'fetch',async()=>{
  reads++;
  return Response.json({ok:false,error:'wildz_public_card_revision_changed',assetId:row.assetId,artwork:'<svg xmlns="http://www.w3.org/2000/svg"/>'},{status:409});
 });
 const preparer=createWildzMarketCardPreparer({readValue:()=>{prices++;}});
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={[row]} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 context.after(()=>view.unmount());
 for(let frame=0;frame<8;frame++)await view.flush();
 assert.match(view.text(),/Preview only/);
 assert.doesNotMatch(view.text(),/View creature|View listing|Review purchase/);
 assert.equal(view.nodes().filter(node=>node.type==='img').length,1);
 assert.equal(reads,1);assert.equal(prices,0);
 assert.equal(preparer.peekGallery([row]).size,0);assert.equal(preparer.peek([row]).size,0);
 assert.equal(preparer.preview({...row,ownerHandle:'different.receiz.id'}),undefined);
 preparer.retainGallery([]);assert.equal(preparer.preview(row),undefined);
});

test('an updated public revision opens for inspection without pricing or replacing the collection source',async context=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 context.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');});
 const row={...owned(481),asset:undefined},currentDigest=owned(482).proofDigest;
 let reads=0,prices=0,inspected='';
 context.mock.method(globalThis,'fetch',async()=>{
  reads++;
  return Response.json({ok:false,error:'wildz_public_card_revision_changed',assetId:row.assetId,currentDigest,artwork:'<svg xmlns="http://www.w3.org/2000/svg"/>'},{status:409});
 });
 const preparer=createWildzMarketCardPreparer({readValue:()=>{prices++;}});
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={[row]} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} onViewCard={id=>{inspected=id;}} loading={false} onRefresh={noOp} refreshing={false}/>);
 context.after(()=>view.unmount());
 for(let frame=0;frame<8;frame++)await view.flush();
 const button=view.nodes().find(n=>n.props?.['aria-label']==='View creature · '+row.title);
 assert.ok(button);
 (button.props!.onClick as ()=>void)();
 assert.equal(inspected,row.assetId);
 assert.equal(preparer.preview(row)?.currentDigest,currentDigest);
 assert.doesNotMatch(view.text(),/View listing|Review purchase|Make offer|Preview only/);
 await assert.rejects(preparer.read(row),/revision has changed/);
 assert.equal(reads,1);assert.equal(prices,0);
 assert.equal(preparer.peekGallery([row]).size,0);
});

test('opening a gallery does not fetch every distant proof for unused filters or images',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}})}});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');});
 const source=Array.from({length:86},(_,i)=>owned(i));
 const assets=new Map(source.map(card=>[card.assetId,card.asset!]));
 const reads=new Set<string>();
 const preparer=createWildzMarketCardPreparer({readCard:async card=>{reads.add(card.assetId);return assets.get(card.assetId)!;},decodeImage:async()=>{}});
 const view=await mountMutableReact(<WildzMarketDiscovery cardPreparer={preparer} collection={source.map(row=>({...row,asset:undefined}))} listings={[]} selection={initialMarketDiscovery} onChange={noOp} onView={noOp} loading={false} onRefresh={noOp} refreshing={false}/>);
 t.after(()=>view.unmount());
 for(let frame=0;frame<12;frame++)await view.flush();
 assert.ok(reads.size>0&&reads.size<=12);
 assert.equal(reads.has(source.at(-1)!.assetId),false);
});
