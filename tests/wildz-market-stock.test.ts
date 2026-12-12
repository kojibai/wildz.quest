import assert from "node:assert/strict";
import test from "node:test";
import { projectSellableStock, resolveHeldSelection, sellableBatch, sellPage } from "../src/features/market/wildz-market-stock";
import { selectWildzMarketAdvertisementV128 } from "../src/lib/receiz/wildz-market-publication-browser-v128";
import {qualifyWildzMarketResourceSelectionV128} from "../src/lib/receiz/wildz-market-resource-selection-v128";
import {initialWildzMarketSourceV128, reduceWildzMarketSourceV128} from "../src/lib/receiz/wildz-market-source-journal-v128";
import type {WildsWalletAssetSendSelection} from "../src/features/play/wallet/wilds-wallet-asset-send";

const timber: WildsWalletAssetSendSelection = {id:"material:timber",label:"Living Timber",quantity:300,adjustableQuantity:true,
  asset:{kind:"inventory",foodItemIds:[],materialLotIds:Array.from({length:300},(_,i)=>"wood-"+i),resourceLotIds:[]}};
test("multiple listings preserve the exact selected units, skip overlaps and stop at the native limit",()=>{
  const row=projectSellableStock([timber],[{kind:"inventory",foodItemIds:[],materialLotIds:["wood-1","wood-2"],resourceLotIds:[]}])[0]!;
  assert.equal(row.maxQuantity,64);
  const chosen=sellableBatch(row,3)!;
  assert.deepEqual(chosen.asset,{kind:"inventory",foodItemIds:[],resourceLotIds:[],materialLotIds:["wood-0","wood-3","wood-4"]});
  const publication=selectWildzMarketAdvertisementV128(chosen.asset,[timber],"alice.receiz.id");
  assert.equal(publication.summary,"3 × Living Timber");
  assert.equal(publication.resourceUnits,3);
  assert.equal(resolveHeldSelection([timber],chosen.asset,"Living Timber")?.label,"Living Timber");
  assert.equal(resolveHeldSelection([timber],chosen.asset,"64 × Living Timber")?.label,"3 × Living Timber");
  assert.deepEqual(publication.semanticIds,["resource:wood-0","resource:wood-3","resource:wood-4"]);
  for(const qty of [0,1.5,-1,65,NaN])assert.equal(sellableBatch(row,qty),null);
  const max=sellableBatch(row,64)!;
  assert.equal(selectWildzMarketAdvertisementV128(max.asset,[timber],"alice.receiz.id").semanticIds.length,64);
  for(const asset of [
    {kind:"inventory" as const,foodItemIds:[],materialLotIds:["wood-1","wood-1"],resourceLotIds:[]},
    {kind:"inventory" as const,foodItemIds:["wood-1"],materialLotIds:[],resourceLotIds:[]},
    {kind:"inventory" as const,foodItemIds:[],materialLotIds:["wood-0","missing"],resourceLotIds:[]}
  ]) assert.equal(resolveHeldSelection([timber],asset),undefined);
});
test("twenty thousand cards use one pass over locks and bounded searchable pages",()=>{
  const cards=Array.from({length:20000},(_,i)=>({id:"card:"+i,label:"Moss "+i,quantity:1,asset:{kind:"creature" as const,assetId:String(i)}}));
  let visits=0;
  const locks=cards.slice(0,2000).map(item=>({kind:"creature" as const,get assetId(){visits++;return item.asset.assetId;}}));
  const stock=projectSellableStock(cards,locks);
  assert.equal(visits,locks.length);
  assert.equal(stock.filter(row=>row.disabledReason).length,2000);
  assert.equal(sellPage(stock,"",0).rows.length,40);
  assert.equal(sellPage(stock,"",499).rows.at(-1)?.id,"card:19999");
  assert.equal(sellPage(stock,"moss 19999",23).rows[0]?.id,"card:19999");
  assert.equal(sellPage(stock,"absent",0).rows.length,0);
});

test("native qualification and market journal lock every unit, recover unchanged, and reject a missing member",async()=>{
  const actorHandle="alice.receiz.id";
  const selection=sellableBatch(projectSellableStock([timber],[])[0]!,10)!;
  const asset=selection.asset;
  assert.ok(asset.kind==="inventory");
  const members=Object.fromEntries(asset.materialLotIds.map(id=>[id,{id,kind:"material",materialLot:{lotId:id,kind:"timber",quality:30}}]));
  const spentMembers:Record<string,boolean>={};
  const runtime={ownerReceizId:actorHandle,exchange:{qualifyGameplay:async()=>({
    replay:{members},state:{spentMembers,reservations:{},packages:{}}
  })}} as unknown as Parameters<typeof qualifyWildzMarketResourceSelectionV128>[0]["runtime"];
  const qualify=()=>qualifyWildzMarketResourceSelectionV128({asset,runtime,summary:selection.title,attemptId:"attempt:timber"});
  const native=await qualify();
  assert.equal(native.resourceUnits,10);
  assert.deepEqual(native.semanticIds,selectWildzMarketAdvertisementV128(asset,[timber],actorHandle).semanticIds);
  const event={schema:"wildz.market-source-command.v128",kind:"list",actorHandle,listingId:"listing:timber",
    attemptId:"publish:timber",selection:native,priceUsdCents:550} as const;
  const journal=reduceWildzMarketSourceV128(initialWildzMarketSourceV128(),event,actorHandle);
  const reopened=structuredClone(journal);
  assert.deepEqual(reopened.listings[event.listingId]?.selection,await qualify());
  assert.equal(Object.keys(reopened.semanticLocks).length,10);
  const one=await qualifyWildzMarketResourceSelectionV128({asset:{...asset,materialLotIds:["wood-9"]},
    runtime,summary:"Living Timber",attemptId:"attempt:one"});
  assert.throws(()=>reduceWildzMarketSourceV128(reopened,{...event,selection:one,
    attemptId:"publish:overlap",listingId:"listing:overlap"},actorHandle),/semantic_locked/);
  spentMembers["wood-9"]=true;
  await assert.rejects(qualify(),/member_unavailable/);
});
