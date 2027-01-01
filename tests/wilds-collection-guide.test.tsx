import assert from "node:assert/strict";
import test from "node:test";
import {mountPanelComponent, panelElements} from "./support/panel-component-harness";
import {evolvePortableCard, sealCollectedCard, verifyAnyWildsCard, type PortableCardAsset} from "../src/features/play/portable-card";
import {indexVaultCollection} from "../src/features/play/wilds-collection-guide";
import {WildsCollectionGuide} from "../src/features/play/WildsCollectionGuide";
import {emptyAdventureCondition} from "../src/features/play/adventure/card-condition";
import {indexWildsCrewCards, selectWildsCrewCards, pageWildsCrewCards} from "../src/features/play/wilds-crew-browser";

const seed = (encounterId: string, formId = "mintcub-1") => sealCollectedCard({
  formId, ownerReceizId:"explorer", encounterId, capturedAt:"2026-10-07T12:00:00.000Z"
});
const second = (id:string) => evolvePortableCard({previous:seed(id), nextFormId:"mintcub-2", evolvedAt:"2026-10-08T12:00:00.000Z"});

test("the collection guide counts only distinct currently held stages after an offline reopen", () => {
  const stageThree = evolvePortableCard({previous:second("third"), nextFormId:"mintcub-3", evolvedAt:"2026-10-09T12:00:00.000Z"});
  const cards: PortableCardAsset[] = JSON.parse(JSON.stringify([seed("first"),seed("another"),second("second"),stageThree,seed("guest","titanseal-1")]));
  const snapshot = JSON.stringify(cards);
  assert.ok(cards.every(card => verifyAnyWildsCard(card).ok));
  const guide = indexVaultCollection(cards);
  assert.equal(guide.firstByForm.size, 4);
  assert.equal(guide.families.length, 2);
  assert.equal(guide.firstByForm.get("mintcub-1"),cards[0]);
  assert.deepEqual(guide.complete.map(family => family.id),["mintcub"]);
  assert.equal(guide.oneAway.length, 0);
  const moved = indexVaultCollection(cards.slice(2));
  assert.equal(moved.complete.length, 0);
  assert.deepEqual(moved.oneAway.map(family => family.id),["mintcub"]);
  assert.equal(indexVaultCollection([stageThree]).firstByForm.size,1);
  assert.equal(JSON.stringify(cards),snapshot);
});

test("the guide mounts only the chosen family and drills into an exact held creature", () => {
  const cards = [seed("first"), second("second"), seed("other","titanseal-1")];
  const chosen: string[] = [];
  const component = mountPanelComponent(WildsCollectionGuide);
  const props = {guide:indexVaultCollection(cards),onInspect:(id:string)=>chosen.push(id)};
  const render = () => panelElements(component.render(props));
  const stages = () => render().filter(el => String(el.props["aria-label"]).startsWith("View stage"));
  assert.equal(stages().length,0);
  (render().find(el=>el.props["aria-label"]==="Collection milestones")!.props.onClick as () => void)();
  assert.equal(stages().length,2);
  (stages()[1]!.props.onClick as () => void)();
  assert.deepEqual(chosen,[cards[1]!.id]);
  assert.equal(stages().length,0);
  component.unmount();
});

test("crew shortcuts use actual condition and results even for a misleading name, while keeping typed filters", () => {
  const ready = seed("ready"), tired = seed("tired");
  const named = {...ready,manifest:{...ready.manifest,name:"Care Victory Healed Family"}};
  const cards = [named,tired] as PortableCardAsset[];
  const entries = indexWildsCrewCards(cards, {[tired.id]:{...emptyAdventureCondition(tired.id),fatigue:1}});
  const input = {entries,sort:"collection" as const,filter:"all" as const,modes:{},accompanyingAssetIds:[],query:""};
  assert.deepEqual(selectWildsCrewCards({...input,query:"victory"}),[named]);
  for (const experience of ["Victory","Healed","Family","Quarry"] as const)
    assert.deepEqual(selectWildsCrewCards({...input,experience}),[]);
  assert.deepEqual(selectWildsCrewCards({...input,experience:"Care",query:"grove"}),[tired]);
  assert.deepEqual(selectWildsCrewCards({...input,experience:"Lumber",query:"victory"}),[named]);
  assert.deepEqual(selectWildsCrewCards({...input,experience:"Care",query:"victory"}),[]);
  assert.deepEqual(selectWildsCrewCards({...input,experience:"Care",entries:indexWildsCrewCards(cards,{})}),[]);
});

test("24,001 projection rows retain exact identity and reuse matching names without reading histories", () => {
  const template = seed("gallery");
  let detailReads = 0;
  const cards = Array.from({length:24001},(_,i)=>({...template,id:"entry-"+i,manifest:{...template.manifest,
    name:"Mínt friend "+i, get variant(){detailReads++;return template.manifest.variant;}
  }})) as PortableCardAsset[];
  const guide = indexVaultCollection(cards);
  assert.equal(guide.firstByForm.size,1);
  const entries = indexWildsCrewCards(cards);
  const result = selectWildsCrewCards({entries,sort:"collection",filter:"all",modes:{},accompanyingAssetIds:[],query:"Mint friend"});
  assert.equal(result.length,cards.length);
  assert.equal(pageWildsCrewCards(result,2000).cards[0],cards.at(-1));
  assert.equal(detailReads,0);
});

test("search refinement reuses misses only for the same leading word and exact roster", () => {
  const cards = [seed("first"), seed("second","titanseal-1")];
  const entries = indexWildsCrewCards(cards);
  const find = (query:string) => selectWildsCrewCards({entries,sort:"collection",filter:"all",modes:{},accompanyingAssetIds:[],query});
  assert.deepEqual(find("sealcub"), [cards[0]]);
  assert.deepEqual(find("sealcub grove"), [cards[0]]);
  assert.deepEqual(find("sealcub titan"), []);
  assert.deepEqual(find("sealcub"), [cards[0]]);
  assert.deepEqual(find("sealcubx"), []);
  assert.deepEqual(find("sealcub"), [cards[0]]);
  assert.deepEqual(find("titan gate"), [cards[1]]);
  assert.deepEqual(find(""), cards);
  assert.deepEqual(find("sealcub"), [cards[0]]);
});

test("reopened Vault reuses one view only for the same roster and ordering", async()=>{
  const {vaultView}=await import("../src/features/play/wilds-collection-guide");
  const first=seed("held"), next=second("changed");
  const cards=[first,next];
  const view=vaultView(cards,"rarity");
  assert.equal(view,vaultView(cards,"rarity"));
  assert.notEqual(view,vaultView(cards,"oldest"));
  assert.deepEqual(vaultView([first],"rarity").guide.inventoryIds,[first.id]);
  const other={...first,manifest:{...first.manifest,name:"Different"}};
  assert.equal(vaultView([other,next],"rarity").guide.firstByForm.get(first.manifest.formId),other);
});
