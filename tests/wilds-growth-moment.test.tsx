import assert from "node:assert/strict";
import test from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {marketFixtureCards} from "../src/features/market/market-fixture-cards";
import {startWildBattle} from "../src/features/play/battle-engine";
import {applyWildsInput, initialPlayState, type PlayState} from "../src/features/play/game-state";
import {verifyLivingCard} from "../src/features/play/living-card-proof";
import {isLivingCardAsset} from "../src/features/play/living-card-types";
import {sealDiscoveredCard} from "../src/features/play/portable-card";
import {healWildBattleCard, settleWildBattleCard} from "../src/features/play/wild-battle-life";
import {growthMoment, previousGrowthPortrait} from "../src/features/play/wilds-growth-moment";
import {WildsGrowthPanel} from "../src/features/play/WildsGrowthPanel";
import {WildsTransformation} from "../src/features/play/WildsTransformation";

test("an earned stage compares only the exact carried predecessor and closes without changing the card", () => {
  const {manifest} = marketFixtureCards[0]!;
  assert.equal(manifest.variant.generatorVersion,3);
  const card = sealDiscoveredCard({identity:manifest.variant.traits.identity, formId:manifest.formId,
    ownerReceizId:manifest.ownerReceizId,capturedAt:manifest.capturedAt});
  let state: PlayState = {...initialPlayState, inventory:[...initialPlayState.inventory,card],
    selectedAssetId:card.id, selectedCardId:manifest.familyId};
  const input = {type:"evolve" as const,assetId:card.id,evolvedAt:"2026-10-11T14:00:00.000Z"};
  assert.equal(applyWildsInput(state,input).transformation,null);
  let earlier = state.inventory;
  // This individual reaches the level gate first, then earns its first
  // Uncommon unlock on growth ordinal 20.
  for (let i=0;i<20;i++) {
    earlier = state.inventory;
    state=applyWildsInput(state,{type:"train",at:new Date(Date.UTC(2026,9,11,9,i*15)).toISOString()});
  }
  assert.equal(applyWildsInput({...state,inventory:earlier},input).transformation,null);
  const evolved=applyWildsInput(state,input);
  const asset=evolved.inventory[1]!;
  assert.ok(isLivingCardAsset(asset));
  const original=JSON.stringify(asset);
  assert.equal(evolved.transformation?.assetId,asset.id);
  assert.equal(previousGrowthPortrait(asset,state.inventory),state.inventory[1]);
  assert.equal(previousGrowthPortrait(asset,earlier),undefined);
  assert.equal(previousGrowthPortrait(asset,evolved.inventory),undefined);
  assert.equal(previousGrowthPortrait(asset,initialPlayState.inventory),undefined);
  const moment=growthMoment(asset);
  assert.ok(moment?.kind==="evolved");
  assert.equal(moment.label,"Stage 1 → 2");
  assert.ok(moment.changes.length);
  for(const change of moment.changes){
    assert.equal(change.delta,asset.manifest.stats[change.stat]-state.inventory[1]!.manifest.stats[change.stat]);
  }
  const live=renderToStaticMarkup(<WildsTransformation state={evolved} previousInventory={state.inventory} onInput={()=>{}}/>);
  assert.match(live,/Replay transformation/);
  const reopened=JSON.parse(original);
  assert.ok(verifyLivingCard(reopened).ok);
  const cold=renderToStaticMarkup(<WildsTransformation state={{...evolved,inventory:[reopened]}} onInput={()=>{}}/>);
  assert.match(cold,/Stage 1 → 2/);
  assert.doesNotMatch(cold,/Replay transformation/);
  const growth=renderToStaticMarkup(<WildsGrowthPanel asset={reopened} catalystIds={[]} progress={null}
    onTrain={()=>{}} onRest={()=>{}} onAscend={()=>{}} retired={false} resting={false} now={input.evolvedAt}/>);
  assert.ok(growth.includes(moment.current.reason.label));
  assert.ok(!growth.includes(`${asset.manifest.name} → ${asset.manifest.name}`));
  assert.equal(JSON.stringify(reopened),original);
  const done=applyWildsInput(evolved,{type:"finish-transformation"});
  assert.equal(done.transformation,null);
  assert.equal(done.inventory[1],asset);
  assert.equal(JSON.stringify(asset),original);
});

test("a battle, a partial rest and a full return to vitality retain their distinct memories",()=>{
  const card=marketFixtureCards[0]!;
  const battle=startWildBattle({encounterSeed:"life-story",
    player:{assetId:card.id,name:card.manifest.name,...card.manifest.stats,health:100,currentHealth:29},
    wild:{formId:"voltray-1",name:"Ray",health:100,power:10,guard:10,speed:10,element:"Spark"}});
  const hurt=settleWildBattleCard(card,{...battle,phase:"captured"},"2026-10-11T01:00:00.000Z");
  const partial=healWildBattleCard(hurt,35,"2026-10-11T02:00:00.000Z");
  const full=healWildBattleCard(partial,40,"2026-10-11T03:00:00.000Z");
  const reopened=JSON.parse(JSON.stringify(full));
  assert.ok(isLivingCardAsset(reopened)&&verifyLivingCard(reopened).ok);
  const to=reopened.manifest.currentRevision;
  const hit=growthMoment(reopened,to-2);
  const first=growthMoment(reopened,to-1);
  const last=growthMoment(reopened);
  assert.ok(hit?.kind==="hurt"&&first?.kind==="rested"&&last?.kind==="rested");
  assert.equal(hit.label,"First wild victory");
  assert.equal(hit.delta,-71);
  assert.equal(first.repaired,1);
  assert.equal(first.track,"29 → 64 vitality");
  assert.equal(last.repaired,0);
  assert.equal(last.track,"64 → 100 vitality");
  assert.equal(last.label,"Back to full strength");
});
