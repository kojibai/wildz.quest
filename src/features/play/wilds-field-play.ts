import { WILDS_PRESENCE_TTL_MS, type WildsPresence } from "./multiplayer-core";
import { handTotal, type LanternHand, type TrailRace } from "./wilds-field-games";
import { projectWorldPoint, type WorldPoint } from "./wilds-world-frame";

// Disposable spectator data on a walking pose. No deck, hole card, proof,
// player identity, position, unlock or mutation is accepted from this field.
export type FieldPlay =
  | {kind:"race"; site:string; gate:number; ms?:number}
  | {kind:"table"; site:string; cards:readonly number[]; stood:boolean};

export function readFieldPlay(raw: unknown): FieldPlay | undefined {
  if (!raw || typeof raw !== "object") return;
  const {kind,site,gate,ms,cards,stood} = raw as Record<string, unknown>;
  if (typeof site !== "string" || !/^[a-zA-Z0-9:_.-]{1,160}$/.test(site)) return;
  if (kind === "race" && typeof gate === "number" && Number.isInteger(gate) && gate >= 0 && gate <= 5) {
    if (gate < 5 && ms === undefined) return {kind, site, gate};
    if (gate === 5 && typeof ms === "number" && Number.isSafeInteger(ms) && ms > 0) return {kind,site,gate,ms};
  }
  if (kind === "table" && typeof stood === "boolean" && Array.isArray(cards) && cards.length >= 2 && cards.length <= 12 &&
    cards.every(c => Number.isInteger(c) && c >= 0 && c < 52) && new Set(cards).size === cards.length) {
    return {kind,site,cards:[...cards],stood};
  }
}

export function fieldPlay(race: TrailRace | null, table?:string, hand?:LanternHand): FieldPlay | undefined {
  if (race) return {kind:"race",site:race.id,gate:race.index,
    ...(race.elapsed === undefined ? {} : {ms:Math.max(1,Math.round(race.elapsed))})};
  if (table && hand) return {kind:"table",site:table,cards:hand.player,stood:!!hand.result};
}

export type FieldPeer = Pick<WildsPresence,"playerId"|"handle"|"x"|"z"> & { play:FieldPlay };
export function playingPeers(players: readonly WildsPresence[], now = Date.now(), origin?: WorldPoint["origin"]) {
  const peers: FieldPeer[] = [];
  for (const p of players) {
    if (!p.play || p.status !== "available" || !(Math.abs(now-Date.parse(p.lastSeenAt)) <= WILDS_PRESENCE_TTL_MS)) continue;
    const play = readFieldPlay(p.play);
    if (!play) continue;
    const peer = projectWorldPoint(p,origin);
    if (peer) peers.push({playerId:p.playerId,handle:p.handle,x:peer.x,z:peer.z,play});
  }
  return peers;
}

export function tableScore(cards:readonly number[]) {
  const total = handTotal(cards);
  return total > 21 ? 0 : total;
}

// Clock each runner between their own first and last gate, so joining a few
// steps later or receiving a packet late costs no time. A finish can outlive
// its runner's HUD, only for the observer's current lap.
export type Finish = {id:string; name:string; ms:number};
export function recordFinishes(previous:readonly Finish[], site:string, peers:readonly FieldPeer[],
  course?: WorldPoint, previousLap?: ReadonlySet<string>) {
  let rows = previous;
  for (const {play,playerId,handle,x,z} of peers) {
    if (play.kind !== "race" || play.site !== site || !play.ms) continue;
    if (previousLap?.has(playerId) || (course && Math.hypot(x-course.x,z-course.z)>=22)) continue;
    const ms = play.ms;
    if (rows.some(r=>r.id===playerId && r.ms<=ms)) continue;
    const next = rows.filter(r=>r.id!==playerId);
    next.push({id:playerId,name:handle,ms});
    rows = next.sort((a,b)=>a.ms-b.ms).slice(0,64);
  }
  return rows;
}
