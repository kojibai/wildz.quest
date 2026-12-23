import {test} from "node:test";
import assert from "node:assert/strict";
import {renderToStaticMarkup} from "react-dom/server";
import {createLivingChildTransaction} from "../src/features/play/living-lineage";
import {verifyAndAdmitWildsCard} from "../src/features/play/admitted-inventory";
import {verifyLivingCard} from "../src/features/play/living-card-proof";
import {pinPlainProofData} from "../src/features/play/immutable-proof-data";
import {sealCollectedCard, verifyAnyWildsCard} from "../src/features/play/portable-card";
import {heldFamily, companionTemperament} from "../src/features/play/companion-collection";
import {indexWildsCrewCards, selectWildsCrewCards} from "../src/features/play/wilds-crew-browser";
import {applyWildsRouteIntent, createWildsRouteMemory} from "../src/features/play/wilds-route-memory";
import {CartographerHouse} from "../src/features/play/WildsSettlementExperience";
import {WildsHomeLife} from "../src/features/play/WildsHomeLife";
import {projectWildsHomeLife} from "../src/features/play/wilds-home-life";
import {emptyAdventureCondition} from "../src/features/play/adventure/card-condition";

function seed(encounterId:string) {
  return sealCollectedCard({formId:"mintcub-1",ownerReceizId:"keeper",encounterId,capturedAt:"2026-10-07T12:00:00.000Z"});
}

test("repeat births reuse only verified immutable outputs and preserve the entire family on reopen", () => {
  const input = {parentA:seed("one"), parentB:seed("two"), inheritance:"balanced" as const,
    sparkId:"spark:one", kaiPulse:"100", createdAt:"2026-10-08T12:00:00.000Z", fusionSparks:1, recovery:{}};
  const baseline = createLivingChildTransaction(input);
  const parents = [baseline.parentA, baseline.parentB] as const;
  const second = {...input, parentA:parents[0], parentB:parents[1], sparkId:"spark:two",
    kaiPulse:"200", createdAt:"2026-10-10T12:00:00.000Z"};
  const expected = createLivingChildTransaction(structuredClone(second));
  assert.ok(parents.every(verifyAndAdmitWildsCard));
  const family = createLivingChildTransaction(second);
  assert.deepEqual(family, expected);
  for (const card of [family.child, family.parentA, family.parentB]) {
    assert.ok(Object.isFrozen(card.manifest.revisions));
    assert.ok(verifyLivingCard(card).ok);
    const restored = structuredClone(card);
    assert.ok(verifyLivingCard(restored).ok);
    restored.manifest.name += " altered";
    assert.equal(verifyLivingCard(restored).ok, false);
  }
  assert.deepEqual(family.parentA.manifest.lineage.childAssetIds, [baseline.child.id, family.child.id]);
  assert.deepEqual(family.parentB.manifest.lineage.childAssetIds, [baseline.child.id, family.child.id]);
  // A changed revision, even in an otherwise shared immutable prefix, must
  // fail exactly as it does when the entire chain is read from a cold file.
  const parent = family.parentA;
  for (const index of [0, 1, parent.manifest.currentRevision]) {
    const revisions = parent.manifest.revisions.slice();
    revisions[index] = {...revisions[index]!, title:"tampered"};
    const changed = {...parent, manifest:{...parent.manifest, revisions}};
    assert.ok(pinPlainProofData(changed));
    const checked = verifyLivingCard(changed, parents[0]);
    assert.ok(checked.errors.includes("revision_digest_invalid"));
    assert.deepEqual(checked, verifyLivingCard(structuredClone(changed)));
  }
});

test("family navigation follows recorded parents and children after a cold reopen without linking unrelated duplicates",()=>{
  const transaction = createLivingChildTransaction({parentA:seed("first"), parentB:seed("second"), inheritance:"balanced",
    sparkId:"spark:family", kaiPulse:"100", createdAt:"2026-10-08T12:00:00.000Z", fusionSparks:1, recovery:{}});
  const {child,parentA,parentB} = JSON.parse(JSON.stringify(transaction)) as typeof transaction;
  assert.deepEqual(child.manifest.birthGenome.variant, child.manifest.variant.traits);
  assert.notDeepEqual(child.manifest.birthGenome.variant, parentA.manifest.birthGenome.variant);
  assert.notDeepEqual(child.manifest.birthGenome.variant, parentB.manifest.birthGenome.variant);
  const cards=[child,parentA,parentB,seed("other")];
  const snapshot=JSON.stringify(cards);
  assert.ok(cards.every(card=>verifyAnyWildsCard(card).ok));
  assert.deepEqual(heldFamily(child,cards),[{relation:"Parent",asset:parentA},{relation:"Parent",asset:parentB}]);
  assert.deepEqual(heldFamily(parentA,cards),[{relation:"Child",asset:child}]);
  assert.equal(heldFamily(child,[child]).length,0);
  const entries = indexWildsCrewCards(cards);
  const family = selectWildsCrewCards({entries,query:"family parent",filter:"all",sort:"collection",modes:{},accompanyingAssetIds:[]});
  assert.deepEqual(family,[parentA,parentB]);
  assert.equal(JSON.stringify(cards),snapshot);
});

test("crew discovery and home suggestions use the exact held card",()=>{
  const first=seed("tired"), second=seed("ready");
  const entries=indexWildsCrewCards([first,second],{[first.id]:{...emptyAdventureCondition(first.id),fatigue:37}});
  const query = [companionTemperament(first),first.manifest.abilityNames[0],"care","lumber"].join(" ");
  const result=selectWildsCrewCards({entries,query,filter:"all",sort:"bond",modes:{},accompanyingAssetIds:[]});
  assert.deepEqual(result,[first]);
  const home = projectWildsHomeLife({structures:[{blueprint:"trail-shelter",structureId:"here",position:{x:0,z:0}}],
    companions:[{id:first.id,name:first.manifest.name,card:first}],now:0})!;
  const markup = renderToStaticMarkup(<WildsHomeLife home={home} onAction={()=>{}}/>);
  assert.match(markup,/data-identity-signature=/);
  assert.match(markup,/Mint Grove/);
});

test("three misses reveal a review step and a recorded route remains available as practice",()=>{
  const route=createWildsRouteMemory("wayfinder:keeper");
  let attempt=applyWildsRouteIntent(route,"begin");
  const wrong=route.sequence[0]==="east"?"west":"east";
  for(let i=0;i<3;i++) attempt=applyWildsRouteIntent(attempt,wrong);
  const render=(state:typeof route,recorded:boolean)=>renderToStaticMarkup(
    <CartographerHouse route={state} recorded={recorded} onInput={()=>{}} onReview={()=>{}}/>);
  assert.match(render(attempt,false),/Review route/);
  assert.doesNotMatch(render(attempt,false),/wilds-route-controls/);
  assert.match(render(route,true),/Practice route/);
  assert.match(render(route,false),/Begin route/);
});
