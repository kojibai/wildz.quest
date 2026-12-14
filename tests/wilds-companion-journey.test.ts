import assert from "node:assert/strict";
import test from "node:test";
import {marketFixtureCards} from "../src/features/market/market-fixture-cards";
import {startWildBattle} from "../src/features/play/battle-engine";
import {projectCardKaiAppearance} from "../src/features/play/card-kai-appearance";
import {renderWildsCardSvg} from "../src/features/play/card-svg";
import {projectCreatureBrain} from "../src/features/play/creature-consciousness";
import {creatureJourney} from "../src/features/play/creature-journey";
import {creatureVoiceResonance} from "../src/features/play/creature-voice-signature";
import {creatureVoiceExpression} from "../src/features/play/creature-voice-expression";
import {applyWildsInput, exactCompanionProgress, initialPlayState} from "../src/features/play/game-state";
import {currentCreatureHistoryProjection, verifyLivingCard} from "../src/features/play/living-card-proof";
import {isLivingCardAsset} from "../src/features/play/living-card-types";
import {canonicalPortableCardJson, sealDiscoveredCard} from "../src/features/play/portable-card";
import {healWildBattleCard, settleWildBattleCard} from "../src/features/play/wild-battle-life";
import {wildsCardArtwork} from "../src/features/play/wilds-card-artwork";
import {renderPortableCreatureThumbnail} from "../src/features/play/WildsCreatureThumbnail";

const first = marketFixtureCards[0]!;
test("individual vitality leaves a stable mark that heals in the portrait, thumbnail, export, posture and voice", () => {
  const original = canonicalPortableCardJson(first);
  const battle = startWildBattle({
    encounterSeed: "quiet-camp",
    player: {assetId:first.id, name:first.manifest.name, ...first.manifest.stats, health:100, currentHealth:29},
    wild: {formId:"voltray-1", name:"Sky", health:100, power:10, guard:10, speed:10}
  });
  const hurt = settleWildBattleCard(first, {...battle, phase:"captured"}, "2026-10-11T02:00:00.000Z");
  const partial = healWildBattleCard(hurt, 36, "2026-10-11T03:00:00.000Z");
  const full = healWildBattleCard(partial, 40, "2026-10-11T04:00:00.000Z");
  const voice = projectCreatureBrain(first).performance.neuralInterface;
  const scar = creatureJourney(hurt)!;
  assert.equal(creatureJourney(first), undefined);
  assert.ok(scar.damage > creatureJourney(partial)!.damage);
  assert.equal(creatureJourney(full)!.damage, 0);
  const tone = (card: typeof full) => creatureVoiceExpression(projectCreatureBrain(card), creatureJourney(card));
  assert.ok(tone(hurt).rate < tone(full).rate);
  assert.ok(projectCardKaiAppearance(hurt).anatomy.expression!.pitch > projectCardKaiAppearance(full).anatomy.expression!.pitch);
  for (const [card, mark] of [[hurt,"hurt"], [partial,"mending"], [full,"healed"]] as const) {
    assert.ok(isLivingCardAsset(card) && verifyLivingCard(card).ok);
    const cold = JSON.parse(canonicalPortableCardJson(card));
    assert.ok(verifyLivingCard(cold).ok);
    assert.equal(creatureJourney(cold)?.side, scar.side);
    assert.equal(creatureJourney(cold)?.angle, scar.angle);
    assert.deepEqual(projectCreatureBrain(cold).performance.neuralInterface, voice);
    assert.deepEqual(creatureVoiceResonance(cold),creatureVoiceResonance(first));
    assert.deepEqual(tone(card),tone(cold));
    for (const render of [wildsCardArtwork, renderWildsCardSvg, renderPortableCreatureThumbnail]) {
      const art = render(card);
      assert.ok(art.includes(`data-battle-mark="${mark}"`), mark);
      assert.equal(render(cold), art);
    }
  }
  assert.equal(canonicalPortableCardJson(first), original);
});

test("shared time lights up only this companion and a sibling cannot grant or block its evolution", () => {
  const {manifest} = first;
  assert.equal(manifest.variant.generatorVersion,3);
  const fresh = sealDiscoveredCard({identity:manifest.variant.traits.identity, formId:manifest.formId,
    ownerReceizId:manifest.ownerReceizId,capturedAt:manifest.capturedAt});
  assert.deepEqual(projectCardKaiAppearance(fresh),projectCardKaiAppearance(first));
  let state = {...initialPlayState, inventory:[...initialPlayState.inventory, fresh],
    selectedAssetId:fresh.id, selectedCardId:manifest.familyId};
  const siblingXP = {...state,companionProgress:{mintcub:{level:10,xp:0,bond:100}}};
  assert.equal(applyWildsInput(siblingXP,{type:"evolve",assetId:fresh.id,evolvedAt:"2026-10-11T08:10:00.000Z"}).inventory[1],fresh);
  const twin = state.inventory[0]!;
  assert.equal(twin.manifest.familyId,manifest.familyId);
  assert.notEqual(twin.id,fresh.id);
  const previous = canonicalPortableCardJson(twin);
  for(let i=0;i<9;i++) {
    state=applyWildsInput(state,{type:"train",at:new Date(Date.UTC(2026,9,11,9,i*15)).toISOString()});
    const current=state.inventory[1]!;
    assert.ok(isLivingCardAsset(current) && verifyLivingCard(current).ok);
    assert.equal(current.manifest.history?.rootProofDigest,fresh.proof.digest);
    assert.equal(creatureJourney(current)?.bond,i+1);
    assert.ok(wildsCardArtwork(current).includes("data-bond-lights"));
  }
  const eligible = state.inventory[1]!;
  assert.ok(isLivingCardAsset(eligible));
  assert.equal(currentCreatureHistoryProjection(eligible).level,4);
  const retry = applyWildsInput(state,{type:"evolve",assetId:eligible.id,evolvedAt:"2026-10-11T11:10:00.000Z"});
  assert.equal(retry.inventory[1],eligible);
  for (let i=9;i<20;i++) state=applyWildsInput(state,{type:"train",at:new Date(Date.UTC(2026,9,11,9,i*15)).toISOString()});
  const trained = state.inventory[1]!;
  assert.ok(isLivingCardAsset(trained));
  assert.equal(canonicalPortableCardJson(state.inventory[0]),previous);
  const at = "2026-10-11T14:00:00.000Z";
  const weaker = {...state, companionProgress:{mintcub:{level:1,xp:0,bond:0}}};
  const evolved = applyWildsInput(weaker,{type:"evolve",assetId:trained.id,evolvedAt:at}).inventory[1]!;
  assert.ok(isLivingCardAsset(evolved) && verifyLivingCard(evolved).ok);
  assert.equal(evolved.manifest.stage,2);
  assert.deepEqual(creatureVoiceResonance(evolved),creatureVoiceResonance(trained));
  assert.deepEqual(exactCompanionProgress(state,evolved),exactCompanionProgress(state,trained));
  assert.deepEqual(evolved.manifest.history!.events.slice(0,-1),trained.manifest.history!.events);
  assert.notDeepEqual(projectCardKaiAppearance(evolved).anatomy.expression?.portraitFace,
    projectCardKaiAppearance(trained).anatomy.expression?.portraitFace);
  const cold = JSON.parse(canonicalPortableCardJson(evolved));
  assert.deepEqual(projectCardKaiAppearance(evolved),projectCardKaiAppearance(cold));
  assert.equal(renderWildsCardSvg(cold),renderWildsCardSvg(evolved));
  const stale = {...state,inventory:[first],companionProgress:{mintcub:{level:10,xp:0,bond:100}}};
  assert.equal(applyWildsInput(stale,{type:"evolve",assetId:first.id,evolvedAt:at}).inventory[0],first);
});

test("each fixture has a stable birth resonance, independent of voice pack selection",()=>{
  const profiles = marketFixtureCards.map(asset=>{
    const resonance=creatureVoiceResonance(asset);
    assert.ok(resonance && Object.values(resonance).every(Number.isFinite));
    assert.deepEqual(resonance,creatureVoiceResonance(structuredClone(asset)));
    return JSON.stringify(resonance);
  });
  assert.ok(profiles.length>1);
  assert.equal(new Set(profiles).size,profiles.length);
});
