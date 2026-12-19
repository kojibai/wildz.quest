import {projectWorldPoint, sameOrigin, type WorldPoint} from "./wilds-world-frame";
import {creationFrameOffset} from "./creation/frame";
import { WILDS_PRESENCE_TTL_MS, type WildsPresence } from "./multiplayer-core";
import type { WildsMultiplayerRoom, WildsMultiplayerSnapshot } from "./multiplayer-ledger";

// A room and the global atlas are sampled independently. Gaps in one sample
// are not departures. Never renew a peer's lease using the observer's clock.
export function livePeers(previous: readonly WildsPresence[], incoming: readonly WildsPresence[], now = Date.now()) {
  const peers = new Map<string, WildsPresence>();
  function add(player: WildsPresence) {
    const seen = Date.parse(player.lastSeenAt);
    if (!Number.isFinite(seen) || Math.abs(now - seen) > WILDS_PRESENCE_TTL_MS) return;
    const old = peers.get(player.playerId);
    const prior = old && Date.parse(old.lastSeenAt);
    if (!old || prior === undefined || seen > prior) {
      peers.set(player.playerId,player);
    } else if (seen === prior && old.status !== "private") {
      // A room and a distant atlas projection may describe the same pose.
      // A compact projection omits detail. Never carry it into a later pose,
      // a new lead, an explicit empty party or a privacy change.
      const priorPose = projectWorldPoint(old,player.origin);
      const samePose = priorPose && old.status === player.status && priorPose.x === player.x && priorPose.z === player.z &&
        old.activeCard.proofDigest === player.activeCard.proofDigest;
      const party = samePose && !player.walkingParty && old.walkingParty;
      const play = samePose && !player.play && old.play;
      peers.set(player.playerId,party || play ? {...player,...(party && {walkingParty:party}),...(play && {play})} : player);
    }
  }
  previous.forEach(add);
  incoming.forEach(add);
  return Array.from(peers.values()).filter(player => player.status !== "private");
}

// Keep the delivered field, the actors already on screen and a small
// overlap for missed packets. Closing a global view must release its rows.
export function fieldPeers(previous: readonly WildsPresence[], incoming: readonly WildsPresence[],
  keep: ReadonlySet<string>, now = Date.now()) {
  if (previous.length + incoming.length <= 96) return livePeers(previous, incoming, now);
  const wanted = new Set(incoming.map(p => p.playerId));
  const held: WildsPresence[] = [];
  let spare = Math.max(0, 96 - wanted.size - keep.size);
  for (const p of previous) {
    if (wanted.has(p.playerId) || keep.has(p.playerId)) held.push(p);
    else if (spare > 0) { held.push(p); spare--; }
  }
  return livePeers(held, incoming, now);
}

export function advanceRoom(current: WildsMultiplayerSnapshot | null, next: WildsMultiplayerSnapshot,
  roomKey: string, selfId: string) {
  if (next.roomKey !== roomKey) return current;
  if (!current || current.roomKey !== roomKey) return next;
  if (next.revision < current.revision) return current;
  // Expiry can advance without a write. Equal revisions otherwise carry
  // the same state, including the exact accepted turn.
  if (next.revision === current.revision && !current.challenges.some(c =>
    c.state === "offered" && next.challenges.some(n => n.id === c.id && n.state === "expired"))) return current;
  return preservesDuels(current, next, selfId) ? next : current;
}

// A presence write can raise the room revision without knowing about an
// accepted turn. Use the same check for room recovery and either player.
export function preservesDuels(current: WildsMultiplayerRoom, next: WildsMultiplayerRoom, selfId?: string) {
  if (!current.battles.length) return true;
  const byId = new Map(next.battles.map(b => [b.id,b]));
  for (const existing of current.battles) {
    if (selfId && !existing.players[selfId]) continue;
    const candidate = byId.get(existing.id);
    if (existing === candidate) continue;
    // A terminal match can leave the history window. While it is present a
    // later presence revision cannot rewrite the winner or any resolved turn.
    if (existing.live && candidate && (!candidate.live || candidate.live.field.tick<existing.live.field.tick ||
        existing.live.seats.some((seat,i)=>seat.seq>candidate.live!.seats[i]!.seq))) return false;
    if (existing.phase !== "active") {
      if (!candidate) continue;
      if (candidate.phase !== existing.phase || candidate.winnerId !== existing.winnerId ||
        candidate.resultReason !== existing.resultReason || candidate.transcript.length !== existing.transcript.length ||
        candidate.usedIntentIds.length !== existing.usedIntentIds.length) return false;
    }
    // A turn digest covers just that turn and its fighters, not its ancestors.
    if (!candidate || candidate.transcript.length < existing.transcript.length ||
      existing.transcript.some((entry,i) => candidate.transcript[i]?.digest !== entry.digest) ||
      existing.usedIntentIds.some((id,i) => candidate.usedIntentIds[i] !== id)) return false;
  }
  return true;
}

export type LiveRoomView = {
  snapshot: WildsMultiplayerSnapshot | null;
  result: WildsMultiplayerSnapshot["battles"][number] | null;
};

// Pin a finished match through tile changes until its result is acknowledged.
// Opening the roster must never replay a historical knockout.
export function receiveLiveRoom(view: LiveRoomView, next: WildsMultiplayerSnapshot, roomKey: string, selfId: string): LiveRoomView {
  const snapshot = advanceRoom(view.snapshot, next, roomKey, selfId);
  if (!snapshot || snapshot === view.snapshot) return view;
  const prior = view.snapshot?.battles.find(b => b.phase === "active" && b.players[selfId]);
  const finished = prior && snapshot.battles.find(b => b.id === prior.id && b.phase === "settled");
  return {snapshot, result: finished ?? view.result};
}

// Display positions and fresh targets must be in one frame before interpolation.
// Moving the observer across an edge consumes none of a peer's remaining stride.
export function rebasePeerTravel(step:{origin:WorldPoint["origin"]; remaining:number}, point:{x:number;z:number},
  origin:WorldPoint["origin"]) {
  if (sameOrigin(step.origin,origin)) return;
  const offset = creationFrameOffset({x:0,z:0,origin:step.origin},origin);
  step.origin = origin;
  if (!offset) { step.remaining = 0; return; }
  point.x += offset.x;
  point.z += offset.z;
}

// Sample packet time once per update. Leave a small interpolation margin for
// jitter without predicting movement through a wall or past a stopped player.
export function peerTravelFraction(step: {stamp:string; remaining:number}, stamp:string, delta:number) {
  if (step.stamp !== stamp) {
    const seconds = (Date.parse(stamp) - Date.parse(step.stamp)) / 1000;
    step.stamp = stamp;
    step.remaining = Math.min(.72, Math.max(.1, seconds + .055));
  }
  const dt = Math.min(.1, delta);
  const fraction = step.remaining > dt ? dt / step.remaining : 1;
  step.remaining = Math.max(0, step.remaining - dt);
  return fraction;
}
