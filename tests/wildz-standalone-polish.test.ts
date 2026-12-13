import {test} from "node:test";
import assert from "node:assert/strict";
import {marketFixtureCards} from "../src/features/market/market-fixture-cards";
import {canonicalPublicProofJson} from "../src/features/play/living-card-dossier";
import {inspectStandaloneCardFile} from "../src/features/play/standalone-card-file";
import {housePrices,isWildzHouse,marketPriceInput} from "../src/features/market/wildz-house-pricing";
import {wildzMarketValueBadge,wildzMarketValueChange} from "../src/features/market/wildz-market-value";
import {calculateWildzMarketLocalSummaryV129,calculateWildzMarketLocalValueV129} from "../src/features/market/wildz-market-value-local-v129";

test("standalone JSON reopens offline, checks the full object and leaves the original untouched",()=>{
  const card=marketFixtureCards[1]!;
  const original=canonicalPublicProofJson(card);
  assert.equal(inspectStandaloneCardFile(original,card),"match");
  assert.equal(inspectStandaloneCardFile(canonicalPublicProofJson(marketFixtureCards[0]!),card),"different");
  const changed=JSON.parse(original);
  changed.manifest.history.events.pop();
  assert.equal(inspectStandaloneCardFile(JSON.stringify(changed),card),"invalid");
  assert.equal(inspectStandaloneCardFile("{}",card),"invalid");
  assert.equal(inspectStandaloneCardFile(original.slice(0,-2),card),"invalid");
  assert.equal(canonicalPublicProofJson(card),original);
});

test("price changes survive a shared display cent and respect the conversion rate at each endpoint",()=>{
  const first={kaiUPulse:"1",phiMicro:"25000",usdCents:"250",usdPerPhiMicrocents:"10000000000"};
  const end={...first,kaiUPulse:"2"};
  assert.equal(wildzMarketValueChange([first,{...end,phiMicro:"25025"}],"usd"),"10");
  assert.equal(wildzMarketValueChange([first,{...end,usdPerPhiMicrocents:"9990000000"}],"usd"),"-10");
  assert.equal(wildzMarketValueChange([first,end],"usd"),"0");
  assert.equal(wildzMarketValueChange([first],"usd"),null);
});

test("live badges agree with v3 samples in every fixture even for low values",async()=>{
  for(const asset of marketFixtureCards){
    const at={valuationKaiUPulse:"15620793067140"};
    const result=await calculateWildzMarketLocalValueV129(asset,at);
    assert.ok(result.status==="ready");
    const badge=wildzMarketValueBadge(result.value),summary=calculateWildzMarketLocalSummaryV129(asset,at);
    assert.equal(badge.changeBps,summary?.changeBps);
    assert.equal(badge.displayUsdCents,summary?.displayUsdCents);
    assert.equal(badge.proofValuePhiMicro,summary?.proofValuePhiMicro);
  }
});

test("house suggestions round to cents, preserve the resale basis and never authorize a transaction",()=>{
  assert.ok(isWildzHouse("@wildz")&&isWildzHouse("wildz.receiz.id"));
  assert.ok(!isWildzHouse("wildz_clone.receiz.id"));
  assert.deepEqual(housePrices("250"),{offerCents:"200",resaleCents:"250"});
  assert.deepEqual(housePrices("319"),{offerCents:"255",resaleCents:"319"});
  assert.equal(marketPriceInput("110090"),"1100.90");
  for(const invalid of [null,"","0","-20","4.5","1000000001"])assert.equal(housePrices(invalid),null);
});

test("first paint includes the same verified chart with no proof replay payload",async()=>{
  const {cardPricePreview}=await import("../src/lib/receiz/wildz-card-price-preview");
  const card=marketFixtureCards[1]!;
  const at="15620793067140";
  const preview=await cardPricePreview(card,at);
  const full=await calculateWildzMarketLocalValueV129(card,{valuationKaiUPulse:at});
  assert.ok(preview.status==="ready"&&full.status==="ready");
  assert.equal(preview.value.proofDigest,card.proof.digest);
  assert.equal(preview.value.projectionDigest,full.value.projectionDigest);
  assert.deepEqual(preview.value.samples,full.value.samples);
  assert.equal(preview.value.detailsDeferred,true);
  assert.equal(preview.value.replay,undefined);
  assert.equal(preview.value.calculation.length,0);
  const edited=structuredClone(card);
  edited.manifest.name="Changed";
  assert.equal((await cardPricePreview(edited,at)).status,"unavailable");
});
