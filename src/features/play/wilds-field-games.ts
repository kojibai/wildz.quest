import type { WildsBuildingShowcase } from "./wilds-building-showcases";
import type { WildsSiteSpaceState } from "./wilds-discovery-sites";
import { applyPrismIntent, type PrismRunState } from "./prism-run";
import { validTrailLap, type WildsJourneyMemory } from "./wilds-journey";
import { projectWorldPoint, type WorldPoint } from "./wilds-world-frame";

export type FieldPoint = { x: number; y: number; z: number };
export type FieldTable = FieldPoint & { id: string; name: string; home?: boolean; origin?: WorldPoint["origin"] };

export function fieldTableInView(table: FieldTable | undefined, origin?: WorldPoint["origin"]) {
  return table ? projectWorldPoint(table, origin) ?? undefined : undefined;
}
export type FieldGameScene = {
  table?: FieldTable;
  staff?: ReturnType<typeof import("./field-outfitters").hallStaff>;
  hand?: LanternHand;
  signal?: {gesture:"hit"|"stand"; at:number};
  guestCards?: readonly number[];
  lit?: boolean;
  greeting?: "dealer" | "shop";
  pace?: TrailRace;
  gate?: FieldPoint;
  next?: FieldPoint;
  finish?: boolean;
  color: string;
};

// The table is the actual rear counter. A player on its roof or outside
// the wall cannot use it even when their plan coordinates are identical.
export function showcaseTable(building: WildsBuildingShowcase): FieldTable {
  const counter = building.solids.find(s => s.id.endsWith(":rear-counter"))!;
  return { ...counter.center, y: counter.center.y + counter.halfExtents.y, id: building.id, name: building.name };
}

export function inShowcaseHall(building: WildsBuildingShowcase, space: WildsSiteSpaceState) {
  return space.spaceId === "wildz.space.outer.v1"
    && space.surfaceId === "surface:" + building.id + ":crossing:hall-floor"
    && Math.abs(space.position.y - building.origin.y) < .45;
}

export function atFieldTable(table: FieldTable, position: FieldPoint) {
  return Math.abs(table.y - position.y - .8) < .65 && Math.hypot(table.x - position.x, table.z - position.z) <= 1.95;
}

export const suits = ["♠", "♥", "♣", "♦"] as const;
export function playingCard(id: number) {
  return (["A","2","3","4","5","6","7","8","9","10","J","Q","K"][id % 13] ?? "") + suits[Math.floor(id / 13)];
}

export function handTotal(cards: readonly number[]) {
  let sum = 0, ace = false;
  for (const id of cards) {
    const rank = id % 13 + 1;
    if (rank === 1) ace = true;
    sum += Math.min(rank, 10);
  }
  return sum + (ace && sum <= 11 ? 10 : 0);
}

export type LanternHand = {
  deck: readonly number[]; player: readonly number[]; dealer: readonly number[];
  result: null | "win" | "push" | "loss";
};

// One casual hand, no stake, currency or balance. Conceal the hole card until settlement.
function shuffledDeck(random:()=>number) {
  const deck = Array.from({length: 52}, (_, index) => index);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

export type HighLow = LanternHand & { predictions: number; tied: boolean };
export function dealHighLow(random = Math.random): HighLow {
  const deck = shuffledDeck(random);
  return {deck, player:[deck[0]!], dealer:[], result:null, predictions:0, tied:false};
}

// The open card is the reference. Equal ranks push, aces are high.
// This local game never enters the multiplayer blackjack score channel.
export function predictCard(hand:HighLow, higher:boolean): HighLow {
  if(hand.result) return hand;
  const next=hand.deck[hand.player.length]!;
  const rank=(id:number)=>(id%13+12)%13;
  const difference=rank(next)-rank(hand.player.at(-1)!);
  const correct=difference!==0 && (difference>0)===higher;
  const predictions=hand.predictions+Number(correct);
  const result=predictions>=5 ? "win" : difference && !correct ? "loss" : null;
  return {...hand, player:[...hand.player,next], predictions, tied:!difference, result};
}

export function dealLanternHand(random = Math.random): LanternHand {
  const deck=shuffledDeck(random);
  const player = [deck[0]!, deck[2]!], dealer = [deck[1]!, deck[3]!];
  const natural = handTotal(player) === 21, house = handTotal(dealer) === 21;
  return { deck, player, dealer, result: natural ? house ? "push" : "win" : house ? "loss" : null };
}

export function playLanternHand(hand: LanternHand, choice: "hit" | "stand"): LanternHand {
  if (hand.result) return hand;
  let index = hand.player.length + hand.dealer.length;
  const player = choice === "hit" ? [...hand.player, hand.deck[index++]!] : hand.player;
  const total = handTotal(player);
  if (choice === "hit" && total < 21) return { ...hand, player };
  const dealer = [...hand.dealer];
  while (total <= 21 && handTotal(dealer) < 17) dealer.push(hand.deck[index++]!);
  const other = handTotal(dealer);
  return { ...hand, player, dealer, result: total > 21 ? "loss" : other > 21 || total > other ? "win" : total === other ? "push" : "loss" };
}

export type TrailRace = {
  id: string; name: string; companionId: string; gates: readonly FieldPoint[]; index: number;
  splits: readonly number[]; leadMs?: number;
  crossingsMs: readonly number[]; chasingBest?: boolean;
  targetMs: number; started: number; elapsed?: number; prism?: PrismRunState;
};

export function trailBest(memories: readonly WildsJourneyMemory[], site: string, companionId: string) {
  const subject = "circuit:" + site;
  const lap = memories.find(m => m.kind === "discovered" && m.subjectId === subject && m.companionId === companionId)?.bestLapMs;
  return validTrailLap(lap) ? lap : undefined;
}

export function trailGates(site: Pick<FieldTable, "id" | "x" | "z">, ground:(x:number,z:number)=>number) {
  const course = site.id === "prism-arcade" ? [[0,10.7], [-8,0], [0,-8], [8,0], [0,10.7]]
    : site.id.endsWith("manor") ? [[-4,2], [-6,10], [0,16], [6,10], [-4,2]]
    : site.id.endsWith("lodge") ? [[-4,2], [-8,6], [-5,13], [2,9], [-4,2]]
    : [[-4,2], [-5,10], [2,14], [6,8], [-4,2]];
  return course.map(([dx,dz]) => {
    const x = site.x + dx!, z = site.z + dz!;
    return {x, z, y: ground(x,z)};
  });
}

export function startTrailRace(site: Pick<FieldTable, "id" | "name" | "x" | "z">, companionId: string,
  ground: (x: number, z: number) => number, now: number, prism?: PrismRunState, speed = 50, chase?: readonly number[]): TrailRace {
  const gates = trailGates(site, ground);
  const start = { id: site.id, name: site.name, companionId, gates, index: 0, started: now, crossingsMs: [],
    ...(prism ? { prism: applyPrismIntent(prism, "sync") } : {}) };
  // The pace light follows the recorded split times. Replay never advances gates,
  // supplies a Prism admission or replaces another player's live comparison.
  if (validTrailLap(chase) && chase.length === gates.length) {
    return { ...start, splits: [...chase], targetMs: chase.at(-1)!, chasingBest: true };
  }
  const distances = [0];
  for (let i=1; i<gates.length; i++) {
    const previous=gates[i-1]!, gate=gates[i]!;
    distances.push(distances[i-1]! + Math.hypot(gate.x-previous.x,gate.z-previous.z));
  }
  const length=distances.at(-1)!;
  const targetMs = Math.round(length * 1000 / (1.8 + Math.min(100, Math.max(0, speed)) * .008));
  return { ...start, splits: distances.map(d=>d/length*targetMs), targetMs };
}

export function passTrailGate(race: TrailRace, position: FieldPoint, now: number): TrailRace {
  const gate = race.gates[race.index];
  if (!gate || Math.abs(position.y - gate.y) > 1.35 || Math.hypot(position.x - gate.x, position.z - gate.z) > 2) return race;
  const index = race.index + 1;
  const last = index === race.gates.length;
  let prism = race.prism;
  if (prism && (index === 2 || index === 4 || last)) prism = applyPrismIntent(prism, last ? "burst" : index === 2 ? "left" : "right");
  // The first gate is a flying start. Let players orient themselves before the clock runs.
  const elapsed = index === 1 ? 0 : now - race.started;
  return { ...race, index, prism, crossingsMs: [...race.crossingsMs, Math.round(elapsed)],
    leadMs: index>1 ? race.splits[index-1]! - elapsed : undefined,
    started: index === 1 ? now : race.started, ...(last ? { elapsed } : {}) };
}

// Compare with the pace locked in at the start, even if finishing has
// already replaced the personal best. Crossings are cumulative times.
export function trailFinish(race: TrailRace) {
  if (race.elapsed === undefined || race.index !== race.gates.length ||
      race.crossingsMs.length !== race.splits.length) return null;
  const gap = (race.chasingBest ? Math.round(race.elapsed) : race.elapsed) - race.targetMs;
  const target = race.chasingBest ? "your best" : "the light";
  if (gap === 0) return { result: race.chasingBest ? "Matched your best" : "Level with the light" };

  let previous = 0, lost = 0, section = 0, deficit = 0;
  for (let i = 1; i < race.crossingsMs.length; i++) {
    const behind = race.crossingsMs[i]! - Math.round(race.splits[i]!);
    const change = behind - previous;
    if (change > lost) { lost = change; section = i; }
    if (i < race.crossingsMs.length - 1) deficit = Math.max(deficit, behind);
    previous = behind;
  }
  const margin = trailMargin(Math.abs(gap));
  if (gap < 0) {
    const result = race.chasingBest ? "New best by " + margin : "Beat the light by " + margin;
    return { result, detail: deficit ? "Came back from " + trailMargin(deficit) + " behind" : undefined };
  }
  return {
    result: margin + " behind " + target,
    detail: lost ? "Lost " + trailMargin(lost) + " between gates " + section + " and " + (section + 1) : undefined
  };
}

function trailMargin(ms: number) {
  if (ms < 1) return "under 1 ms";
  return ms < 100 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(3).replace(/0$/, "") + " s";
}

// The moving pace light is purely visual. The actual player's grounded
// position is the only input that can advance the circuit.
export function writeTrailPace(race: TrailRace, now: number, out: FieldPoint) {
  const end = race.gates.length-1;
  const elapsed = Math.max(0, Math.min(race.targetMs, now-race.started));
  let i = 0;
  while (i < end-1 && elapsed > race.splits[i+1]!) i++;
  const t = (elapsed - race.splits[i]!) / (race.splits[i+1]! - race.splits[i]!);
  const a = race.gates[i]!, b = race.gates[i+1]!;
  out.x = a.x+(b.x-a.x)*t;
  out.y = a.y+(b.y-a.y)*t+1;
  out.z = a.z+(b.z-a.z)*t;
}

// River 31 is open information. Every exchange leaves the discarded card
// on the river for the other seat. Passing burns it for a fresh draw.
export type RiverHand = LanternHand & {river:number; turns:number; draw:number};
export function riverScore(cards:readonly number[]) {
  const totals=[0,0,0,0];
  for(const card of cards) {
    const suit=Math.floor(card/13), rank=card%13;
    totals[suit]=totals[suit]!+(rank===0?11:Math.min(rank+1,10));
  }
  return Math.max(...totals);
}
export function dealRiver(random=Math.random):RiverHand {
  const deck=shuffledDeck(random);
  return {deck,player:deck.slice(0,3),dealer:deck.slice(3,6),river:deck[6]!,draw:7,turns:0,result:null};
}
const swapRiver=(cards:readonly number[],slot:number,river:number)=>cards.map((c,i)=>i===slot?river:c);
export function riverChoice(cards:readonly number[],river:number) {
  let best=riverScore(cards),slot=-1;
  for(let i=0;i<cards.length;i++){
    const score=riverScore(swapRiver(cards,i,river));
    if(score>best){slot=i;best=score;}
  }
  return slot;
}
export function playRiver(hand:RiverHand,slot:number):RiverHand {
  if(hand.result || !Number.isInteger(slot) || slot< -1 || slot>2)return hand;
  let draw=hand.draw;
  const player=swapRiver(hand.player,slot,hand.river);
  const offer=hand.player[slot]??hand.deck[draw++]!;
  const reply=riverChoice(hand.dealer,offer);
  const dealer=swapRiver(hand.dealer,reply,offer);
  const river=hand.dealer[reply]??hand.deck[draw++]!;
  const turns=hand.turns+1, a=riverScore(player), b=riverScore(dealer);
  const result=turns<3 && Math.max(a,b)<31 ? null : a===b?"push":a>b?"win":"loss";
  return {...hand,player,dealer,river,turns,draw,result};
}
