"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Flag, Spade, X } from "lucide-react";
import { WILDS_BUILDING_SHOWCASES } from "./wilds-building-showcases";
import { WILDS_FLAGSHIP_LANDMARKS } from "./wilds-landmarks";
import { wildsTrailDirection } from "./wilds-journey-discovery";
import { fieldPlay, playingPeers, recordFinishes, tableScore, type FieldPlay, type Finish } from "./wilds-field-play";
import type { WildsPresence } from "./multiplayer-core";
import { createPrismRun } from "./prism-run";
import type { PortableCardAsset } from "./portable-card";
import type { WildsBuildingShowcase } from "./wilds-building-showcases";
import type { WildsSiteSpaceState } from "./wilds-discovery-sites";
import type { WildsJourneyInput, WildsJourneyMemory } from "./wilds-journey";
import type { WildsAudioCue } from "./wilds-audio";

import { dealHighLow, predictCard, type HighLow, atFieldTable, dealLanternHand, fieldTableInView, handTotal, inShowcaseHall, passTrailGate, playingCard,
  playLanternHand, showcaseTable, startTrailRace, trailBest, trailFinish, trailGates, type FieldGameScene, type FieldTable,
  type LanternHand, type TrailRace } from "./wilds-field-games";
import { lanternFace, lanternPrintPosition, LANTERN_BACK } from "./lantern-deck";
import { hallStaff } from "./field-outfitters";
import styles from "./WildsFieldGames.module.css";

const courses = new Map(WILDS_BUILDING_SHOWCASES.map(b => [b.id,b.entrance] as const));
const arcade = WILDS_FLAGSHIP_LANDMARKS.find(site => site.id === "prism-arcade")!;
courses.set(arcade.id, {...arcade.position,y:0});

type Props = {
  peers: readonly WildsPresence[]; sharePlay: (play?:FieldPlay) => void;
  owner: string; card?: PortableCardAsset | null; space: WildsSiteSpaceState;
  origin?: FieldTable["origin"];
  study?:()=>void; shop?: (name:string) => void; pendingTool?: string;
  building?: WildsBuildingShowcase; bench?: FieldTable; enabled: boolean; grounded: boolean;
  prism?: { id: string; name: string; position: {x:number;z:number} };
  memories: readonly WildsJourneyMemory[]; remember: (memory: WildsJourneyInput) => void;
  ground: (x:number,z:number) => number; cue: (cue: WildsAudioCue) => void; unlock: (id:string) => void;
};

function Hand({cards, hidden = false}: {cards: readonly number[]; hidden?: boolean}) {
  return <span className={styles.cards}>{cards.map((card,i) => {
    const face = lanternFace(card, hidden && i === 1);
    const label = face === LANTERN_BACK ? "Face down" : playingCard(face);
    return <b key={i} role="img" aria-label={label} data-back={face === LANTERN_BACK}
      data-red={Math.floor(face/13)%2 === 1}>
      {face === LANTERN_BACK ? "✦" : label}
      <i aria-hidden="true" style={{backgroundPosition: lanternPrintPosition(face)}}/>
    </b>;
  })}</span>;
}

function RaceClock({start}: {start: number}) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, []);
  return <span>{(Math.max(0, now-start)/1000).toFixed(1)} s</span>;
}

export function useFieldGames({owner, study, shop, pendingTool, peers, sharePlay, card, space, origin, building, bench, enabled, grounded, prism, memories, remember, ground, cue, unlock}: Props) {
  const [run, setRun] = useState<TrailRace | null>(null);
  const [deal, setDeal] = useState<{id:string; hand:LanternHand | HighLow} | null>(null);
  const finished = useRef<TrailRace | null>(null);
  const counter = useMemo(() => building && showcaseTable(building), [building]);
  const hall = building && inShowcaseHall(building, space);
  const table = useMemo(() => fieldTableInView(counter ?? bench, origin), [counter,bench,origin]);
  const staff = useMemo(() => {
    if (!building) return;
    const residents = hallStaff(building);
    const shop = fieldTableInView(residents?.shop, origin);
    return residents && shop ? {...residents, shop} : undefined;
  }, [building, origin]);
  const atTable = grounded && (hall || !counter) && table && atFieldTable(table, space.position);
  const seat = atTable && card ? JSON.stringify([owner, card.id, table.id]) : null;
  const hand = seat && deal?.id === seat ? deal.hand : undefined;
  const higher = hand && "predictions" in hand ? hand as HighLow : undefined;
  const tableId = table?.id, cardId = card?.id;
  const lit = useMemo(() => {
    if (!tableId || !cardId) return false;
    const lantern = "lantern:" + tableId, circuit = "circuit:" + tableId;
    return memories.some(memory => memory.companionId === cardId &&
      (memory.subjectId === lantern || memory.subjectId === circuit));
  }, [tableId, cardId, memories]);
  const site = origin ? null : prism ? { ...prism.position, id: prism.id, name: prism.name } : building && !hall
    && Math.abs(space.position.x - building.entrance.x) <= 1.8
    && Math.hypot(space.position.x - building.entrance.x, space.position.z - building.entrance.z) < 4.5
    && Math.abs(space.position.y-building.entrance.y)<1.5 ? { ...building.entrance, id: building.id, name: building.name } : null;
  const outdoor = space.spaceId === "wildz.space.outer.v1";
  const valid = outdoor && !origin && run && run.companionId === card?.id && (!run.prism || run.prism.admittedProofDigest === card.proof.digest);
  const race = valid ? run : null;
  const gate = race?.gates[race.index];
  const finish = useMemo(() => race?.elapsed !== undefined ? trailFinish(race) : null, [race]);
  const foot = gate && grounded && enabled ? space.position : null;
  useEffect(() => { if (deal && deal.id !== seat) setDeal(null); }, [seat, deal]);
  useEffect(() => { if (!valid && run) setRun(null); }, [valid, run]);
  useEffect(() => { setDeal(null); setRun(null); finished.current = null; }, [owner]);
  useEffect(() => {
    if (!foot || !race || !card || finished.current === race) return;
    const next = passTrailGate(race, foot, performance.now());
    if (next === race) return;
    finished.current = race;
    setRun(next);
    if (next.elapsed === undefined) { cue("route-step"); return; }
    cue("route-complete");
    if (next.prism?.reward) unlock(next.prism.reward.unlockId);
    remember({kind:"discovered", subjectId:"circuit:"+race.id, companionId:card.id, companionName:card.manifest.name,
      position:foot, bestLapMs:next.crossingsMs, label:"Ran the "+race.name+" circuit in "+(next.elapsed/1000).toFixed(1)+" s"});
  }, [race, foot, card, cue, remember, unlock]);

  // Activity changes wake the existing pose sender once, even at a stationary
  // table. Movement, clocks and local rendering never wait for a packet.
  const shared = useMemo(() => fieldPlay(race,tableId,higher ? undefined : hand), [race,tableId,hand,higher]);
  useEffect(() => { sharePlay(shared); }, [shared,sharePlay]);
  const players = useMemo(() => playingPeers(peers,Date.now(),origin), [peers,origin]);
  const runId = race?.gates;
  const [results,setResults] = useState<{lap:TrailRace["gates"];rows:readonly Finish[]; previousLap:Set<string>} | null>(null);
  useEffect(() => {
    if (!runId || !run) { setResults(null); return; }
    setResults(prev => {
      if (prev?.lap !== runId) return prev;
      // A runner still reading the last result hasn't joined a rematch yet.
      let previousLap = prev.previousLap;
      if (previousLap.size) for (const {play,playerId} of players) {
        if (play.kind !== "race" || play.site !== run.id || play.ms || !previousLap.has(playerId)) continue;
        if (previousLap === prev.previousLap) previousLap = new Set(previousLap);
        previousLap.delete(playerId);
      }
      const rows = recordFinishes(prev.rows,run.id,players,courses.get(run.id),previousLap);
      return rows === prev.rows && previousLap === prev.previousLap ? prev : {lap:runId,rows,previousLap};
    });
  },[players,runId,run]);


  const guest = table && players.find(p=>p.play.kind==="table" && p.play.site===table.id &&
    Math.hypot(p.x-table.x,p.z-table.z)<=2.1);
  const guestHand = guest?.play.kind === "table" ? guest.play : undefined;
  const track = race?.id ?? site?.id;
  const bestLap = useMemo(() => track && cardId ? trailBest(memories,track,cardId) : undefined, [track,cardId,memories]);
  const runner = outdoor && !origin && !hand && !hall && players.find(p=>{
    if (p.play.kind !== "race" || p.play.ms || (track && p.play.site!==track)) return false;
    const origin = courses.get(p.play.site);
    return origin && Math.hypot(p.x-origin.x,p.z-origin.z)<22 && Math.hypot(space.position.x-p.x,space.position.z-p.z)<29;
  });
  const rival = runner && runner.play.kind==="race" ? runner.play : undefined;
  const watchSite = !race && rival ? rival.site : undefined;
  const watching = useMemo(() => {
    const origin = watchSite && courses.get(watchSite);
    return origin && watchSite ? trailGates({...origin,id:watchSite},ground) : undefined;
  }, [watchSite,ground]);
  if (!outdoor) return {};
  const rows = results?.lap === runId ? results?.rows : undefined;
  const best = rows?.[0];
  if (!table && !race && !site && !watching) return {};
  const name = card?.manifest.name;
  const dealer = staff?.dealer ?? name;
  const scene: FieldGameScene | undefined = table || gate || watching ? { color:card?.manifest.variant.traits.palette.primary ?? "#ffc976",
    table, staff, lit:lit || !!guest, hand, guestCards:guestHand?.cards,
    gate:gate ?? watching?.[rival!.gate], pace:race?.index && gate ? race : undefined,
    next:race?.gates[race.index+1] ?? watching?.[rival!.gate+1], finish: (race?.index ?? rival?.gate) === 4 } : undefined;
  const outfitter = staff?.shop;
  const nearShop = hall && outfitter && atFieldTable(outfitter, space.position) && (!atTable ||
    Math.hypot(space.position.x-outfitter.x, space.position.z-outfitter.z) <
      Math.hypot(space.position.x-table.x, space.position.z-table.z));
  const shopping = enabled && shop && grounded && !hand && !race;
  const visit = shopping && nearShop ? <button type="button" onClick={() => shop(outfitter.name)}>
    {outfitter.name} · Tool shop</button> : undefined;
  const workshop = shopping && table?.home && atTable ? <button type="button" onClick={() => shop("Workshop")}>
    {pendingTool ? "Review "+pendingTool : "Trade materials"}</button> : undefined;
  if (visit || (workshop && !card)) return {scene, controls:<aside className={styles.strip}
    aria-label="Outfitters" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{visit ?? workshop}{study && <button type="button" onClick={study}>Study the cottage plan</button>}</aside>};
  if (!enabled || !card || !name) return {scene};
  const score = guestHand && tableScore(guestHand.cards);
  const approach = guest && !hand && !atTable && table && grounded && (hall || table.home)
    ? Math.ceil(Math.hypot(table.x-space.position.x,table.z-space.position.z)) : undefined;
  const startPoint = watchSite && !site ? courses.get(watchSite) : undefined;
  const tableStatus = guest && guestHand && <span className={styles.rival} role="status">
    {guest.handle} · {approach !== undefined
      ? "Join at the "+(table?.home ? "home table" : "rear counter")+" · "+approach+" m"
      : guestHand.cards.map(playingCard).join(" ")+" · "+(score || "Bust")}
    {approach===undefined && guestHand.stood && (hand?.result ? (score === tableScore(hand.player) ? " · Tied" :
      score! > tableScore(hand.player) ? " · Ahead" : " · You lead") : " · Done")}
  </span>;
  const raceStatus = runner && rival && <span className={styles.rival}>{runner.handle} · {rival.gate ? "Gate "+rival.gate+"/5" : "At the start"}
    {startPoint && " · "+(watchSite===arcade.id ? "Arcade " : "Join at entrance ")+wildsTrailDirection(space.position,startPoint)}
  </span>;
  const highLow = (next:HighLow) => {
    if(!seat) return;
    setDeal({id:seat,hand:next});
    cue(next.result==="win" ? "route-complete" : "route-step");
  };
  const play = (next: LanternHand) => {
    if (!seat || !table) return;
    setDeal({id: seat, hand: next});
    cue(next.result === "win" ? "route-complete" : next.result ? "settlement-service" : "route-step");
    if (next.result === "win") remember({kind:table.home ? "home" : "discovered", subjectId:"lantern:"+table.id,
      companionId:card.id, companionName:name, position:{...space.position,origin}, label:"Lit the lantern at "+table.name+" playing Lantern 21"});
  };
  const start = (course: NonNullable<typeof site>, chase?: readonly number[]) => {
    if (course.id === arcade.id && prism?.id !== course.id) return;
    const light = course.id === arcade.id ? createPrismRun(course.id+":"+card.proof.digest, card) : undefined;
    const next = startTrailRace(course, card.id, ground, performance.now(), light, card.manifest.stats.speed, chase);
    const previousLap = new Set<string>();
    for (const {play,playerId} of players) {
      if (play.kind === "race" && play.site === course.id && play.ms) previousLap.add(playerId);
    }
    setResults({lap:next.gates,rows:[],previousLap});
    setRun(next);
    cue("route-step");
  };
  const startFlags = race?.gates[0];
  const rematch = race && !gate && grounded && startFlags && (!race.prism || prism?.id === race.id)
    && Math.hypot(startFlags.x-space.position.x,startFlags.z-space.position.z) <= 2 && Math.abs(startFlags.y-space.position.y)<=1.35
    ? courses.get(race.id) : undefined;
  const chase = bestLap && (race ? rematch && { ...rematch, id:race.id, name:race.name } : site);
  const chaseButton = chase && <button type="button" onClick={() => start(chase,bestLap)}>
    Chase best · {(bestLap[4]! / 1000).toFixed(3)} s</button>;
  const playing = Boolean(hand || race);
  const dx = gate ? gate.x - space.position.x : 0, dz = gate ? gate.z - space.position.z : 0;
  const bearing = ["N","NE","E","SE","S","SW","W","NW"][(Math.round(Math.atan2(dx,-dz)*4/Math.PI)+8)%8];
  const split = race?.leadMs;
  const pace = split === undefined ? undefined : Math.abs(split)<50 ? "Level with the light"
    : (Math.abs(split)/1000).toFixed(1)+" s "+(split>0 ? "ahead" : "behind");
  const hallHint = hall && counter && grounded && !atTable && !guest && !playing;
  const homeHint = table?.home && lit && grounded && !atTable && !guest && !playing && !runner && !site &&
    Math.abs(table.y-space.position.y-.8)<1 && Math.hypot(table.x-space.position.x,table.z-space.position.z)<5;
  const controls = race ? <>
    <div className={styles.info} role="status">
      {gate ? <><strong>{race.index ? "Gate "+(race.index+1)+" of "+race.gates.length : "Reach the first flags"}</strong>
        <span>{!grounded ? "Land to pass the gate" : Math.ceil(Math.hypot(dx,dz))+" m · "+bearing+" · "+(pace ?? (race.chasingBest ? "Best · " : "Beat the light in ")+(race.targetMs/1000).toFixed(race.chasingBest ? 3 : 1)+" s")}</span></>
        : <><strong>{name} · {(Math.round(race.elapsed!) / 1000).toFixed(best ? 1 : 3)} s</strong><span>{race.prism?.reward?.label ?? race.name} · {finish?.result}</span>
          {finish?.detail && <span>{finish.detail}</span>}</>}
      {raceStatus}
      {best && <span className={styles.rival}>{best.name} · {(best.ms/1000).toFixed(1)} s{race.elapsed !== undefined &&
        (Math.round(race.elapsed) === best.ms ? " · Tied" : Math.round(race.elapsed)<best.ms ? " · You lead" : " · Ahead")}</span>}
    </div>
    {gate && race.index > 0 && <RaceClock start={race.started}/>}
    {race.elapsed !== undefined && rematch && !race.chasingBest &&
      <button type="button" onClick={() => start({ ...rematch, id:race.id, name:race.name })}>Retry light</button>}
    {chaseButton}
    <button aria-label={gate ? "Leave race" : "Finish race"} onClick={() => setRun(null)} type="button"><X size={17}/></button>
  </> : higher ? <>
    <div className={styles.info} role="status">
      <strong>{higher.result==="win" ? "Five in a row!" : higher.result==="loss" ? "Run ended" : higher.tied ? "Same rank · Try again" : "Higher or lower?"} · {higher.predictions}/5</strong>
      <Hand cards={higher.player.slice(-4)}/>
      <span>Aces high · Ties keep your streak</span>
    </div>
    {higher.result ? <button type="button" onClick={()=>highLow(dealHighLow())}>Deal again</button> : <>
      <button type="button" onClick={()=>highLow(predictCard(higher,true))}>Higher</button>
      <button type="button" onClick={()=>highLow(predictCard(higher,false))}>Lower</button>
    </>}
    <button type="button" aria-label="Leave table" onClick={()=>setDeal(null)}><X size={16}/></button>
  </> : hand ? <>
    {tableStatus}
    <div className={styles.hands}>
      <div><span>{dealer} · {handTotal(hand.result ? hand.dealer : hand.dealer.slice(0,1))}</span><Hand cards={hand.dealer} hidden={!hand.result}/></div>
      <div><span>You · {handTotal(hand.player)}</span><Hand cards={hand.player}/></div>
    </div>
    {hand.result ? <><strong role="status">{hand.result === "push" ? "Tie" : hand.result === "win" ? "You win" : dealer+" wins"}</strong>
      <button type="button" onClick={() => play(dealLanternHand())}>Deal again</button></>
      : <><button type="button" onClick={() => play(playLanternHand(hand,"hit"))}>Hit</button>
          <button type="button" onClick={() => play(playLanternHand(hand,"stand"))}>Stand</button></>}
    <button type="button" aria-label="Leave table" onClick={() => setDeal(null)}><X size={16}/></button>
  </> : atTable ? <>{tableStatus}<button type="button" onClick={() => play(dealLanternHand())}>
    <Spade size={15}/>{guest ? "Join "+guest.handle+" · Lantern 21" : (lit ? "Lantern lit · " : "")+"Play 21 with "+dealer}</button><button type="button" onClick={()=>highLow(dealHighLow())}>Higher or lower</button>{workshop}</>
    : site && grounded ? <><button type="button" onClick={() => start(site)}><Flag size={15}/>{runner ? "Race "+runner.handle : (prism ? "Prism Circuit" : "Trail race")+" with "+name}</button>{chaseButton}</>
    : homeHint ? <div className={styles.info}>
      <strong>Lantern 21 · Rematch with {name}?</strong>
      <span>Home table · {Math.ceil(Math.hypot(table.x-space.position.x,table.z-space.position.z))} m</span>
    </div>
    : hallHint ? <div className={styles.info}>
      <strong>{lit ? "Back with "+name : "Lantern 21"}</strong>
      <span>Walk to the rear counter · {Math.ceil(Math.hypot(counter.x-space.position.x,counter.z-space.position.z))} m{staff ? " · Tools at the right counter" : ""}</span>
    </div> : tableStatus || raceStatus;
  return {scene, playing, controls:controls && <aside className={styles.strip} data-table={hand ? true : undefined} data-finished={finish ? true : undefined} data-active={playing || !!guest || !!runner || !!hallHint || !!homeHint} aria-label={higher ? "Higher or lower" : race || (!guest && !atTable && !hallHint && !homeHint) ? "Trail race" : "Lantern 21"}
    style={hallHint || homeHint || (!playing && !atTable && !(site && grounded)) ? {pointerEvents:"none"} : undefined} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>{controls}</aside>};
}
