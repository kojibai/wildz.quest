/** Run after pnpm test. In-memory roster of independently sealed fixture cards.
 * Timing excludes fixture creation, admission, storage and rendering. */
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const root = resolve(process.argv[2] ?? ".test-build", "src/features/play");
const load = name => import(pathToFileURL(resolve(root, name + ".js")).href);
const {indexWildsCrewCards, pageWildsCrewCards, selectWildsCrewCards} = await load("wilds-crew-browser");
const {creatureForms} = await load("creature-catalog");
const {sealCollectedCard} = await load("portable-card");
// Allow a comparison with compiled revisions before the guide was introduced.
const guide = existsSync(resolve(root,"wilds-collection-guide.js")) ? await load("wilds-collection-guide") : null;
const forms = creatureForms.filter(form => form.stage === 1);
const cards = Array.from({length:12001}, (_,i) => sealCollectedCard({
  formId:forms[i % forms.length].id, ownerReceizId:"collection_benchmark", encounterId:"bench-"+i,
  capturedAt:"2026-10-07T12:00:00.000Z"
}));
assert.equal(new Set(cards.map(card => card.id)).size,cards.length);
const expected = cards.filter(card => card.manifest.formId === "mintcub-1");
const results = {};
function measure(name, execute) {
  const start = performance.now();
  const value = execute();
  (results[name] ??= []).push(performance.now()-start);
  return value;
}
for (let run = 0; run < 9; run++) {
  const entries = measure("crewIndex", () => indexWildsCrewCards(cards));
  const selection = {entries, filter:"all",sort:"collection",query:"",modes:{},accompanyingAssetIds:[]};
  const all = selectWildsCrewCards(selection);
  const last = measure("lastPage", () => pageWildsCrewCards(all,1000));
  assert.equal(last.cards[0],cards.at(-1));
  const first = measure("firstSearch", () => selectWildsCrewCards({...selection,query:"sealcub"}));
  for (const card of expected) assert.ok(first.includes(card));
  const typed = measure("refineSearch", () => selectWildsCrewCards({...selection,query:"sealcub grove"}));
  for (const card of expected) assert.ok(typed.includes(card));
  const bond = measure("byBond", () => selectWildsCrewCards({...selection,sort:"bond"}));
  assert.equal(bond.length,cards.length);
  if (guide) {
    const index = measure("guideAndIds", () => guide.indexVaultCollection(cards));
    assert.equal(index.firstByForm.size,forms.length);
    assert.equal(index.inventoryIds.at(-1),cards.at(-1).id);
  }
}
const medianMs = Object.fromEntries(Object.entries(results).map(([key, samples]) =>
  [key, Number(samples.sort((a,b) => a-b)[4].toFixed(3))]));
console.log(JSON.stringify({cards:cards.length, runs:9, medianMs}));
