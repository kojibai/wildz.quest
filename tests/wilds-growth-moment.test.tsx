import assert from "node:assert/strict";
import test from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {createWildzMarketTimeline,calculateWildzMarketLocalSummaryV129, calculateWildzMarketLocalValueV129} from "../src/features/market/wildz-market-value-local-v129";
import {marketFixtureCards} from "../src/features/market/market-fixture-cards";
import {startWildBattle} from "../src/features/play/battle-engine";
import {deriveKaiKlokMoment} from "../src/features/play/kai-klok-moment";
import {rootWildsInputInKai} from "../src/features/play/wilds-input-temporal-root";
import {applyWildsInput, createOwnerBoundInitialPlayState, exactCompanionProgress, restorePlayState, serializePlayState, initialPlayState, type PlayState} from "../src/features/play/game-state";
import {nextGrowthRequirements} from "../src/features/play/growth-engine";
import {currentRevision, verifyLivingCard} from "../src/features/play/living-card-proof";
import {isLivingCardAsset} from "../src/features/play/living-card-types";
import {sealDiscoveredCard} from "../src/features/play/portable-card";
import {healWildBattleCard, settleWildBattleCard} from "../src/features/play/wild-battle-life";
import {growthMoment, previousGrowthPortrait} from "../src/features/play/wilds-growth-moment";
import {justEarnedEvolution} from "../src/features/play/wilds-evolution-odds";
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
  assert.ok(justEarnedEvolution(earlier[1],state.inventory[1]));
  assert.equal(justEarnedEvolution(state.inventory[1],JSON.parse(JSON.stringify(state.inventory[1]))),false);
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

test("a new starter can earn all ten levels and both stages, including a post-cap unlock, without purchased resources", async () => {
  const owner = "trail.levels.40";
  let state = createOwnerBoundInitialPlayState(owner, "2026-10-11T00:00:00.000Z");
  const starter = state.inventory[0]!;
  const levels = new Set([1]);
  const unlocks: number[] = [];
  for (let i = 1; i <= 29; i++) {
    const before = state.inventory[0]!;
    const at = new Date(Date.UTC(2026, 9, 11, i)).toISOString();
    const pulse = deriveKaiKlokMoment({occurredAt: at, authority:"local"}).uPulse + 1;
    state = applyWildsInput(state, rootWildsInputInKai({type:"train",assetId:starter.id,at}, pulse));
    levels.add(exactCompanionProgress(state, state.inventory[0]!).level);
    if (justEarnedEvolution(before, state.inventory[0])) {
      unlocks.push(i);
      state = applyWildsInput(state, rootWildsInputInKai({type:"evolve",assetId:starter.id,evolvedAt:at}, pulse));
      assert.equal(state.transformation?.assetId, starter.id);
      state = applyWildsInput(state, {type:"finish-transformation"});
    }
    state = applyWildsInput(state, rootWildsInputInKai({type:"rest"}, pulse+1));
  }
  assert.deepEqual([...levels],[1,2,3,4,5,6,7,8,9,10]);
  assert.deepEqual(unlocks,[12,29]);
  const held = restorePlayState(serializePlayState(state),owner).inventory[0]!;
  assert.ok(isLivingCardAsset(held) && verifyLivingCard(held).ok);
  assert.equal(held.id,starter.id);
  assert.equal(held.manifest.stage,3);
  assert.equal(exactCompanionProgress(state,held).level,10);
  assert.equal(held.proof.digest,state.inventory[0]!.proof.digest);

  const atValue = {valuationKaiUPulse:"15620176468384",usdPerPhiMicrocents:"100000000"};
  const initial = await calculateWildzMarketLocalValueV129(starter,atValue);
  assert.ok(initial.status==="ready");
  const baseline=BigInt(JSON.parse(initial.value.replay!.json).sdkProofValuePhiMicro);
  const checkValue=async (asset:typeof held,rank:number)=>{
    const result=await calculateWildzMarketLocalValueV129(asset,atValue);
    assert.ok(result.status==="ready");
    const trace=JSON.parse(result.value.replay!.json);
    const growth=19500000000n+1000000000n*BigInt(Math.min(rank,10))+(rank===11?618033988n:0n);
    assert.equal(trace.sdkProofValuePhiMicro,baseline.toString());
    assert.equal(trace.rarityAdjustment.growthMultiplierUnits,growth.toString());
    assert.equal(trace.rarityAdjustment.growth.evolvedStages,"2");
    assert.equal(trace.rarityAdjustment.growth.level,"10");
    assert.equal(trace.rarityAdjustment.growth.ascensionRank,String(rank));
    assert.equal(trace.rarityAdjustment.nameBonus.original,"Toepueh");
    assert.equal(trace.rarityAdjustment.nameBonus.nameMultiplierBps,"11000");
    const expected=(baseline*BigInt(trace.rarityAdjustment.rarityMultiplierBps)*growth*11000n+500000000000000000000n)/1000000000000000000000n;
    assert.equal(result.value.proofValuePhiMicro,expected.toString());
    assert.equal(result.value.samples.at(-1)?.phiMicro,expected.toString());
    assert.equal(calculateWildzMarketLocalSummaryV129(asset,atValue)?.displayUsdCents,result.value.displayUsdCents);
  };
  await checkValue(held,0);
  const timeline=await createWildzMarketTimeline(held,new AbortController().signal,atValue.usdPerPhiMicrocents);
  assert.equal(timeline.milestones[0]?.level,1);
  assert.equal(timeline.milestones.at(-1)?.level,10);
  assert.equal(timeline.milestones.at(-1)?.stage,3);
  const atBirth={...atValue,valuationKaiUPulse:String(timeline.origin)};
  assert.equal(timeline.at(timeline.origin).phiMicro,calculateWildzMarketLocalSummaryV129(starter,atBirth)?.proofValuePhiMicro);
  assert.equal(timeline.at(Number(atValue.valuationKaiUPulse)).usdCents,calculateWildzMarketLocalSummaryV129(held,atValue)?.displayUsdCents);
  const evolution=timeline.milestones.find(row=>row.stage===2)!;
  assert.ok(BigInt(timeline.at(evolution.at).phiMicro)>BigInt(timeline.at(evolution.at-1).phiMicro));

  // Exercise the actual rank append with qualifying growth fixtures.
  // v3 identities must keep the birth name even after multiple ranks.
  for (let rank=1;rank<=11;rank++) {
    const current = state.inventory[0]!;
    assert.ok(isLivingCardAsset(current));
    const at = new Date(Date.UTC(2026,9,14 + 3*rank)).toISOString();
    const requirement = nextGrowthRequirements(current, at);
    const pulse = deriveKaiKlokMoment({occurredAt:at, authority:"local"}).uPulse;
    state = applyWildsInput(state, {type:"record-growth",assetId:current.id,kaiUPulse:pulse,event:{
      eventId:`boss:${rank}`, achievementId:`boss_victory:${rank}`, occurredAt:at,
      path:"bond",amount:requirement.bond,questId:requirement.quest.id
    }});
    assert.ok(state.ascensionCatalysts[0]?.startsWith(`ascension:tier:${rank<3 ? 2 : rank<7 ? 3 : 4}:`));
    state = applyWildsInput(state,rootWildsInputInKai({type:"ascend-card",assetId:current.id,at},pulse+1));
    assert.equal(state.ascensionCatalysts.length,0);
    state = restorePlayState(serializePlayState(state),owner);
    const ascended = state.inventory[0]!;
    assert.ok(isLivingCardAsset(ascended) && verifyLivingCard(ascended).ok);
    assert.equal(currentRevision(ascended).ascensionRank,rank);
    assert.equal(ascended.manifest.name,starter.manifest.name);
    await checkValue(ascended,rank);
    state = applyWildsInput(state,{type:"finish-transformation"});
  }
});
