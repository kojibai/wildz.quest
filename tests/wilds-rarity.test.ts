import assert from "node:assert/strict";
import test from "node:test";
import { creatureForms, type CreatureRarity } from "../src/features/play/creature-catalog";
import { oddsLabel, rarityScale, rarityTicket, tierAt, wildsOdds, wildsTiers } from "../src/features/play/wilds-rarity";
import { cardStock,wildsCardFoil } from "../src/features/play/wilds-card-foil";
import { applyKaiAffinityToHotspot, eligibleForms, encounterOdds, kaiEncounterCandidates } from "../src/features/play/kai-encounter-affinity";
import { isWildsAquaticForm } from "../src/features/play/wilds-creature-habitat";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { encounterFromSearch } from "../src/features/play/encounter-state";
import { hotspotsForRegion } from "../src/features/play/hidden-hotspots";
import { discoverLivingCreature } from "../src/features/play/living-taxonomy";
import { creatureForm } from "../src/features/play/creature-catalog";
import { renderWildsCardSvg } from "../src/features/play/card-svg";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { evolutionWins } from "../src/features/play/wilds-evolution-odds";

test("every ticket in the million-outcome space maps to exactly one published tier",()=>{
  const counts:Record<CreatureRarity,number>={trail:0,uncommon:0,rare:0,mythic:0,eternal:0};
  for(let n=0;n<rarityScale;n++) counts[tierAt(n)]++;
  assert.deepEqual(counts,{trail:978989,uncommon:20000,rare:1000,mythic:10,eternal:1});
  assert.deepEqual(counts,wildsOdds);
  assert.deepEqual(wildsTiers.map(oddsLabel),["97.8989%","1 in 50","1 in 1,000","1 in 100,000","1 in 1,000,000"]);
  for(const n of [-1,1.5,1_000_000,NaN]) assert.throws(()=>tierAt(n));
  for(const form of creatureForms.filter(form=>form.stage>1)){
    assert.equal(evolutionWins("individual",form,15),tierAt(rarityTicket("evolution","individual",form.id,"15"))===form.rarity);
  }
});

test("every habitat publishes its actual selection bands without inflating premium odds",()=>{
  for (const cover of ["grass","flowers","tree","rock","cave","ruin","energy","water"] as const) {
    for(const layer of ["ground","air"] as const){
      if (cover==="water" && layer==="air") continue;
      const habitat = {cover,layer}, odds=encounterOdds(habitat);
      assert.equal(Object.values(odds).reduce((n,x)=>n+x,0),rarityScale);
      let first=0;
      for(const tier of wildsTiers){
        if(tier!=="trail") assert.ok(odds[tier]===0 || odds[tier]===wildsOdds[tier]);
        for(const ticket of [first,first+wildsOdds[tier]-1]){
          const candidates=eligibleForms(habitat,ticket);
          assert.ok(candidates.length>0);
          assert.ok(candidates.every(form=>form.rarity===(odds[tier]===0?"trail":tier)));
        }
        first+=wildsOdds[tier];
      }
    }
  }
});

test("terrain projection admits every first form in its own physical partition",()=>{
  const seen = new Set<string>();
  for (const cover of ["grass","flowers","tree","rock","cave","energy","water"] as const) {
    for (const form of kaiEncounterCandidates({cover,layer:"ground"})) {
      assert.equal(isWildsAquaticForm(form), cover === "water");
      seen.add(form.id);
    }
  }
  assert.deepEqual(seen, new Set(creatureForms.filter(form => form.stage === 1).map(form => form.id)));
  assert.deepEqual(encounterOdds({cover:"water",layer:"surface"}), wildsOdds);
});

test("near misses cannot substitute the terrain placeholder for the actual rarity draw",()=>{
  const at="2026-12-12T00:00:00.000Z", owner="keeper.receiz.id";
  const moment=deriveKaiKlokMoment({occurredAt:at,authority:"world"});
  const hotspot=hotspotsForRegion(0,0).find(h=>creatureForm(h.formId)!.rarity!=="trail")!;
  const found=applyKaiAffinityToHotspot(hotspot,moment,owner);
  const form=creatureForm(found.formId)!;
  const identity=discoverLivingCreature({encounterId:found.id,form,ownerScope:owner,discoveredAt:at,location:found.position,moment});
  const near=encounterFromSearch({kind:"near_miss",hotspot,distance:2,direction:{x:1,z:0}},hotspot.position,at,owner);
  const hit=encounterFromSearch({kind:"hit",hotspot:found,distance:0},hotspot.position,at,owner,near,identity);
  assert.notEqual(hotspot.formId,found.formId);
  assert.equal(hit.formId,form.id);
  for (const ark of ["Dream","Purify","Integrate"] as const) {
    const again=applyKaiAffinityToHotspot(hotspot,{...moment,ark},owner);
    assert.equal(creatureForm(again.formId)!.rarity,form.rarity);
  }
});

test("all 750 forms map to seven stocks, with spectrum ink confined to the two holographic pairs",()=>{
  const seen = new Set<string>();
  for(const form of creatureForms){
    const stock=cardStock(form);
    const holo=(form.rarity==="mythic"&&form.foil==="prism") || (form.rarity==="eternal"&&form.foil==="eternal");
    assert.equal(stock.holographic,holo);
    if (form.stage !== 1 || seen.has(stock.key)) continue;
    seen.add(stock.key);
    const asset=sealCollectedCard({formId:form.id,ownerReceizId:"tester",encounterId:"tier:"+form.id,capturedAt:"2026-12-12T12:00:00.000Z"});
    for(const face of ["front","back","print"] as const){
      const svg=wildsCardFoil(asset.proof.digest,form,24,face);
      assert.equal(svg.includes("-rainbow"),holo);
      assert.ok(svg.includes('data-stock="'+stock.key+'"'));
    }
    const print=renderWildsCardSvg(asset);
    assert.ok(print.includes(oddsLabel(form.rarity)));
    assert.equal(print.includes("-rainbow"),holo);
  }
  assert.equal(seen.size,7);
});
