import assert from "node:assert/strict";
import {test} from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {browseWildsCrewCards,selectWildsCrewCards,pageWildsCrewCards,indexWildsCrewCards,WILDS_CREW_PAGE_SIZE} from "../src/features/play/wilds-crew-browser";
import {sealCollectedCard,type PortableCardAsset} from "../src/features/play/portable-card";
import {mountPanelComponent,panelElements} from "./support/panel-component-harness";
import {WildsCrewPanel,type WildsCrewView} from "../src/features/play/WildsCrewPanel";
import {WildsCrewCreatureControls} from "../src/features/play/WildsCrewCreatureControls";
import {renderPortableCreatureThumbnail} from "../src/features/play/WildsCreatureThumbnail";

function collection(count:number){
  return Array.from({length:count},(_,index)=>({id:`crew-${index}`,manifest:{name:`Creature ${index}`,species:index%2?"Tide guardian":"Grove companion",rarity:index%3?"trail":"rare",capturedAt:new Date(Date.UTC(2026,9,7,12,index)).toISOString()}} as PortableCardAsset));
}
function options(cards:readonly PortableCardAsset[]){return {entries:indexWildsCrewCards(cards),query:"",filter:"all" as const,sort:"collection" as const,modes:{},accompanyingAssetIds:[],page:0};}

test("large crew pagination reaches every exact creature once and clamps after a collection shrinks",()=>{
  const cards=collection(1003),input=options(cards),ids:string[]=[];
  for(let page=0;page<Math.ceil(cards.length/WILDS_CREW_PAGE_SIZE);page++){
    const result=browseWildsCrewCards({...input,page});
    assert.ok(result.cards.length<=12);ids.push(...result.cards.map(card=>card.id));
    assert.equal(result.cards[0],cards[page*12]);
  }
  assert.deepEqual(ids,cards.map(card=>card.id));
  const shrunk=browseWildsCrewCards({...options(cards.slice(0,2)),page:99});
  assert.equal(shrunk.page,0);assert.equal(shrunk.pageCount,1);assert.deepEqual(shrunk.cards,cards.slice(0,2));
  assert.equal(browseWildsCrewCards({...input,page:-3}).page,0);
});

test("crew search matches case-insensitive name, species and rarity together and clearing restores the collection",()=>{
  const cards=collection(54),input=options(cards);
  const result=browseWildsCrewCards({...input,query:"  CREATURE 12 grove RARE ",page:99});
  assert.deepEqual(result.cards,[cards[12]]);assert.equal(result.page,0);assert.equal(result.total,1);
  const empty=browseWildsCrewCards({...input,query:"no matching creature",page:3});
  assert.equal(empty.total,0);assert.equal(empty.first,0);assert.equal(empty.last,0);assert.equal(empty.page,0);
  assert.equal(browseWildsCrewCards({...input,query:" "}).total,54);
});

test("crew filters preserve eligibility, exact cards and mode semantics without adding stale accompanying IDs",()=>{
  const cards=collection(40),input={...options(cards),accompanyingAssetIds:[cards[2]!.id,cards[31]!.id,"not-in-eligible-crew"],modes:{[cards[3]!.id]:"roam" as const,[cards[31]!.id]:"follow" as const}};
  assert.deepEqual(browseWildsCrewCards({...input,filter:"with-you"}).cards,[cards[2],cards[31]]);
  assert.deepEqual(browseWildsCrewCards({...input,filter:"roaming"}).cards,[cards[3]]);
  assert.deepEqual(browseWildsCrewCards({...input,filter:"with-you",query:"31"}).cards,[cards[31]]);
  assert.equal(browseWildsCrewCards({...input,filter:"all"}).total,cards.length);
});

test("name and newest browsing sort a copy while keeping exact creature references",()=>{
  const cards=collection(30),snapshot=[...cards],input=options(cards);
  const named=browseWildsCrewCards({...input,sort:"name"});
  assert.deepEqual(named.cards.map(card=>card.id),cards.slice(0,12).map(card=>card.id));
  const newest=browseWildsCrewCards({...input,sort:"newest"});
  assert.equal(newest.cards[0],cards[29]);assert.deepEqual(cards,snapshot);
});

function crewPortraits(html:string) {
  const portraits = Array.from(html.matchAll(/<img [^>]*src="data:image\/svg\+xml,([^"]+)"/g), match => decodeURIComponent(match[1]!));
  assert.equal(portraits.length,12);
  for (const svg of portraits) {
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.match(svg, /data-identity-signature=/);
  }
  return portraits;
}

test("the paw panel shows bounded actual identity portraits with search, filters and direct page navigation",()=>{
  const cards=Array.from({length:25},(_,index)=>sealCollectedCard({formId:"mintcub-1",ownerReceizId:"crew-owner",encounterId:`crew-portrait-${index}`,capturedAt:new Date(Date.UTC(2026,9,7,12,index)).toISOString()}));
  const html=renderToStaticMarkup(<WildsCrewPanel cards={cards} modes={{}} accompanyingAssetIds={[cards[0]!.id]} onModeChange={()=>{}} />);
  assert.match(html,/Search creature crew/);assert.match(html,/Filter creature crew/);assert.match(html,/Sort creature crew/);
  assert.match(html,/Crew page/);assert.match(html,/Next crew page/);assert.match(html,/1–12 of 25/);
  const portraits = crewPortraits(html);
  assert.doesNotMatch(html,/<canvas/);
  const exact=renderPortableCreatureThumbnail(cards[0]!);
  assert.ok(portraits.includes(exact));
  assert.deepEqual(portraits, cards.slice(0,12).map(renderPortableCreatureThumbnail));
  const cardHtml=renderToStaticMarkup(<WildsCrewCreatureControls card={cards[0]!} accompanying onModeChange={()=>{}} />);
  assert.ok(cardHtml.includes(exact));assert.match(cardHtml,/With you/);assert.match(cardHtml,/Follow \/ recall/);assert.match(cardHtml,/Roam &amp; explore/);
});

test("empty eligible crew stays a useful empty state without fake selectable creatures",()=>{
  const html=renderToStaticMarkup(<WildsCrewPanel cards={[]} modes={{}} accompanyingAssetIds={["stale"]} onModeChange={()=>{}} />);
  assert.match(html,/Find a creature to start your crew/);assert.doesNotMatch(html,/<img|data-identity-signature=|Follow \/ recall/);
});

test("crew opening and paging reuse eligible cards without searching or re-sorting the roster", () => {
  const cards = collection(501);
  const input = options(cards);
  let searches = 0;
  const entries = {...input.entries, searchText(index: number) {
    searches++;
    return input.entries.searchText(index);
  }};
  const all = selectWildsCrewCards({...input, entries});
  assert.equal(all, cards);
  assert.equal(pageWildsCrewCards(all, 41).cards[0], cards[492]);
  assert.equal(searches, 0);
  const sorted = selectWildsCrewCards({...input, entries, query: "rare", sort: "newest"});
  assert.equal(searches, cards.length);
  assert.equal(pageWildsCrewCards(sorted, 1).cards[0], cards[462]);
  assert.equal(pageWildsCrewCards(sorted, 0).cards[0], cards[498]);
  assert.equal(searches, cards.length);
});

test("Crew bookmarks restore only browsing controls for the same explorer and recheck the current roster", () => {
  const viewRef: {current: WildsCrewView | null} = {
    current: {owner: "A", query: "rare", sort: "newest", filter: "all", page: 41}
  };
  const props = {owner: "A", viewRef, cards: collection(13), modes: {}, accompanyingAssetIds: [], onModeChange() {}};
  const crew = mountPanelComponent(WildsCrewPanel);
  const first = panelElements(crew.render(props));
  crew.flushEffects();
  assert.equal(viewRef.current?.page, 0);
  assert.equal(first.find(element => element.props["aria-label"] === "Search creature crew")?.props.value, "rare");
  assert.equal(first.find(element => element.type === WildsCrewCreatureControls)?.props.card, props.cards[12]);
  crew.unmount();
  const next = mountPanelComponent(WildsCrewPanel);
  const other = panelElements(next.render({...props, owner: "B"}));
  assert.equal(other.find(element => element.props["aria-label"] === "Search creature crew")?.props.value, "");
  assert.equal(other.find(element => element.type === WildsCrewCreatureControls)?.props.card, props.cards[0]);
  next.unmount();
});

test("24,001 companions use bounded controls, exact page jumps and composable habitat filters", () => {
  const a = sealCollectedCard({formId:"mintcub-1",ownerReceizId:"keeper",encounterId:"grove",capturedAt:"2026-10-07T12:00:00.000Z"});
  const b = sealCollectedCard({formId:"titanseal-1",ownerReceizId:"keeper",encounterId:"gate",capturedAt:"2026-10-07T12:01:00.000Z"});
  const cards = Array.from({length:24001},(_,i)=>({...((i%2)?a:b),id:String(i)}));
  const input=options(cards);
  const html=renderToStaticMarkup(<WildsCrewPanel cards={cards} modes={{}} accompanyingAssetIds={[]} onModeChange={()=>{}} />);
  assert.ok((html.match(/<option/g)??[]).length < 12);
  crewPortraits(html);
  assert.equal(browseWildsCrewCards({...input,page:2000}).cards[0],cards[24000]);
  const result=browseWildsCrewCards({...input,habitat:"Titan Gate",query:"titanseal",page:1000});
  assert.equal(result.total,12001);
  assert.deepEqual(result.cards,[cards[24000]]);
});

test("party shortcuts preserve roster order, duplicates, search offsets and replacement snapshots", () => {
  const cards = collection(10_000);
  const input = {...options(cards), filter:"with-you" as const, accompanyingAssetIds:["crew-9999","crew-101","crew-101","missing"]};
  assert.deepEqual(selectWildsCrewCards(input), [cards[101], cards[9999]]);
  assert.deepEqual(selectWildsCrewCards({...input,query:"creature 9999"}), [cards[9999]]);
  const duplicate = {...cards[0]!,id:cards[101]!.id};
  assert.deepEqual(selectWildsCrewCards({...input,entries:indexWildsCrewCards([duplicate,...cards])}),[duplicate,cards[101],cards[9999]]);
  assert.deepEqual(selectWildsCrewCards({...input,entries:indexWildsCrewCards(cards.slice(0,-1))}),[cards[101]]);
});

test("Roam mode pages turn like the Vault without selecting a creature or stealing the filter pan", () => {
  const cards = collection(26);
  const crew = mountPanelComponent(WildsCrewPanel);
  const props = {cards, modes: Object.fromEntries(cards.map(c=>[c.id,"roam" as const])), accompanyingAssetIds:[], onModeChange() {}};
  const render = () => panelElements(crew.render(props));
  const roam = render().find(e=>e.props.children==="Roam mode");
  (roam!.props.onClick as () => void)();
  const first = () => render().find(e=>e.type===WildsCrewCreatureControls)?.props.card;
  const swipe = (dx:number, dy:number, cancel=false) => {
    const elements = render();
    assert.equal(elements.find(e=>e.props["aria-label"]==="Find companions by experience")?.props.onPointerDownCapture,undefined);
    const list = elements.find(e=>e.props.onPointerDownCapture)!;
    const event = {pointerId:4,button:0,isPrimary:true,target:{closest:()=>null},currentTarget:{closest:()=>null},clientX:170,clientY:100};
    (list.props.onPointerDownCapture as (e:object)=>void)(event);
    if (cancel) (list.props.onPointerCancelCapture as ()=>void)();
    (list.props.onPointerUpCapture as (e:object)=>void)({...event,clientX:170+dx,clientY:100+dy});
    let suppressed=false;
    (list.props.onClickCapture as (e:object)=>void)({detail:1,preventDefault(){suppressed=true;},stopPropagation(){}});
    return suppressed;
  };
  assert.equal(swipe(-110,5),true);
  assert.equal(first(),cards[12]);
  assert.equal(swipe(5,100),false);
  assert.equal(swipe(-100,1,true),false);
  assert.equal(first(),cards[12]);
  swipe(-110,0);
  swipe(-110,0);
  assert.equal(first(),cards[24]);
  swipe(110,0);
  assert.equal(first(),cards[12]);
  crew.unmount();
});
