import {runDuel,type DuelPacket} from "./field-duel-simulation";
import {sameOrigin,type WorldPoint} from "./wilds-world-frame";
import { readFieldPlay } from "./wilds-field-play";
import { WildsFieldPresence, FIELD_PEER_LIMIT } from "./wilds-field-presence";
import { preservesDuels } from "./wilds-live-continuity";
import { deriveKaiKlokMoment } from "./kai-klok-moment";
import type { WildsRoamingEncounterNotice } from "./wilds-roaming-encounter";
import { sanitizeWildsRoamingPresence, type WildsRoamingCreaturePresence } from "./wilds-roaming-presence";
import {
  acceptChallenge,
  cancelChallenge,
  createFriendlyChallenge,
  declineChallenge,
  type WildsChallenge
} from "./multiplayer-challenge";
import {
  expirePresence,
  presenceDistance,
  regionForPosition,
  sanitizeWildsMessage,
  projectPeer, validatePresenceMove,
  WILDS_INTERACTION_DISTANCE,
  WILDS_REGION_SIZE,
  WILDS_PRESENCE_TTL_MS,
  type WildsPresence,
  type WildsRoomMessage
} from "./multiplayer-core";
import { concedeFriendlyDuel, createPvpBattle, submitPvpIntent, type PvpBattle, type PvpCard, type PvpIntent } from "./pvp-battle-engine";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";

export type WildsMultiplayerRoom = {
  schema: "receiz.wilds_multiplayer_room.v1";
  roomKey: string;
  revision: number;
  updatedAt: string;
  players: WildsPresence[];
  messages: WildsRoomMessage[];
  challenges: WildsChallenge[];
  battles: PvpBattle[];
  roamingEncounters?: WildsRoamingEncounterNotice[];
};

export type WildsMultiplayerSnapshot = WildsMultiplayerRoom & {
  capabilities: {
    friendlyBattle: true;
    cardStake: false;
    moneyStake: false;
    reason: "receiz_atomic_asset_exchange_required";
  };
};

const ledgerKey = Symbol.for("receiz.wilds.multiplayer-ledger.v1");

function rooms(): Map<string, WildsMultiplayerRoom> {
  const root = globalThis as typeof globalThis & { [ledgerKey]?: Map<string, WildsMultiplayerRoom> };
  return (root[ledgerKey] ??= new Map());
}

// Route bundles can share a process. Bind the disposable index to the same
// ledger instance, including a cold rebuild after a module reload.
const fieldKey = Symbol.for("receiz.wilds.field-presence.v2");
function fieldPresence() {
  const root = globalThis as typeof globalThis & { [fieldKey]?: {source: ReturnType<typeof rooms>; index: WildsFieldPresence} };
  const source = rooms();
  if (root[fieldKey]?.source !== source) {
    const index = new WildsFieldPresence();
    for (const room of source.values()) index.replace(room.roomKey, [], room.players);
    root[fieldKey] = {source, index};
  }
  return root[fieldKey].index;
}

function emptyRoom(roomKey: string, now: string): WildsMultiplayerRoom {
  return {
    schema: "receiz.wilds_multiplayer_room.v1",
    roomKey,
    revision: 0,
    updatedAt: now,
    players: [],
    messages: [],
    challenges: [],
    battles: []
  };
}

function cleanRoom(room: WildsMultiplayerRoom, now: string): WildsMultiplayerRoom {
  const nowMs = Date.parse(now);
  return {
    ...room,
    players: expirePresence(room.players, nowMs),
    messages: room.messages.slice(-50),
    challenges: room.challenges
      .map((challenge) => challenge.state === "offered" && Date.parse(challenge.expiresAt) < nowMs
        ? { ...challenge, state: "expired" as const, closedAt: now, revision: challenge.revision + 1 }
        : challenge)
      .filter((item, i, all) => i >= all.length - 20 || item.state === "active" || item.state === "offered"),
    battles: room.battles.filter((item, i, all) => i >= all.length - 12 || item.phase === "active"),
    roamingEncounters: (room.roamingEncounters ?? []).filter(notice => notice.expiresKaiUPulse > deriveKaiKlokMoment({ occurredAt: now, authority: "world" }).uPulse).slice(-24)
  };
}

function save(room: WildsMultiplayerRoom, now: string) {
  const next = cleanRoom({ ...room, revision: room.revision + 1, updatedAt: now }, now);
  rooms().set(room.roomKey, next);
  return next;
}

function publicRoamingCreatures(player: Pick<WildsPresence, "playerId" | "handle" | "practice" | "status" | "roamingCreatures">): WildsRoamingCreaturePresence[] {
  return sanitizeWildsRoamingPresence(player, player.roamingCreatures);
}

function snapshot(room: WildsMultiplayerRoom): WildsMultiplayerSnapshot {
  return {
    ...room,
    players: room.players.map(player => ({ ...player, roamingCreatures: publicRoamingCreatures(player) })),
    roamingEncounters: (room.roamingEncounters ?? []).slice(-24).map(({ id, roomKey, challengerId, defenderId, assetId, proofDigest, expiresKaiUPulse }) => ({ id, roomKey, challengerId, defenderId, assetId, proofDigest, expiresKaiUPulse })),
    capabilities: {
      friendlyBattle: true,
      cardStake: false,
      moneyStake: false,
      reason: "receiz_atomic_asset_exchange_required"
    }
  };
}

export function admitWildsMultiplayerRoom(value: WildsMultiplayerRoom) {
  if (value.schema !== "receiz.wilds_multiplayer_room.v1" || !value.roomKey || !Number.isInteger(value.revision)) {
    throw new Error("wilds_multiplayer_room_invalid");
  }
  const current = rooms().get(value.roomKey);
  if (!current || (value.revision > current.revision && preservesDuels(current, value))) return restoreWildsMultiplayerRoom(value);
  return rooms().get(value.roomKey)!;
}

export function restoreWildsMultiplayerRoom(value: WildsMultiplayerRoom) {
  if (value.schema !== "receiz.wilds_multiplayer_room.v1" || !value.roomKey || !Number.isInteger(value.revision)) {
    throw new Error("wilds_multiplayer_room_invalid");
  }
  fieldPresence().replace(value.roomKey, rooms().get(value.roomKey)?.players ?? [], value.players);
  rooms().set(value.roomKey, value);
  return value;
}

export function getWildsMultiplayerSnapshot(roomKey: string, now = new Date().toISOString()) {
  const current = cleanRoom(rooms().get(roomKey) ?? emptyRoom(roomKey, now), now);
  rooms().set(roomKey, current);
  return snapshot(current);
}

function publicPeer(player: WildsPresence, center?: {x:number;z:number}): WildsPresence {
  // The directory and distant map markers need only the existing card summary.
  const near = center && (player.x-center.x)**2 + (player.z-center.z)**2 <= 30**2;
  return {
    ...player,
    ...(player.play && !near ? {play: undefined} : {}),
    ...(near || !player.walkingParty ? {} : { walkingParty: undefined }),
    roamingCreatures: publicRoamingCreatures(player),
    activeCard: {
      ...player.activeCard,
      stats: { ...player.activeCard.stats },
      abilities: [{ ...player.activeCard.abilities[0] }, { ...player.activeCard.abilities[1] }]
    }
  };
}

// Only project the response after publishing the full accepted snapshot.
export function walkingSnapshot(room: WildsMultiplayerSnapshot, self: WildsPresence, retain: readonly string[]) {
  if (room.players.some(peer => !sameOrigin(peer.origin,self.origin))) {
    room = {...room,players:room.players.flatMap(peer => projectPeer(peer,self) ?? [])};
  }
  if (room.players.length <= FIELD_PEER_LIMIT) return room;
  const keep = new Set(fieldPresence().read(self.playerId, self, Date.parse(self.lastSeenAt), retain)
    .players.map(peer => peer.playerId));
  keep.add(self.playerId);
  return {...room, players: room.players.filter(p => keep.has(p.playerId))};
}

export function getWildsAtlasPresence(input: {
  actorId: string;
  center: WorldPoint;
  now?: number;
  maxClusters?: number;
  field?: boolean;
  crowd?: boolean;
  directoryPage?: number;
  retain?: readonly string[];
}) {
  const now = input.now ?? Date.now();
  if (input.field) {
    const view = fieldPresence().read(input.actorId, input.center, now, input.retain, input.crowd);
    const directory = input.directoryPage !== undefined && view.total > FIELD_PEER_LIMIT
      ? fieldPresence().page(input.actorId,input.directoryPage,now) : undefined;
    return {...view, players: view.players.map(p => publicPeer(p,input.center)),
      ...(directory ? {directory:{...directory,players:directory.players.map(p => publicPeer(p))}} : {})};
  }
  const newestByPlayer = new Map<string, WildsPresence>();
  for (const stored of rooms().values()) {
    for (const player of expirePresence(stored.players, now)) {
      const current = newestByPlayer.get(player.playerId);
      if (!current || Date.parse(player.lastSeenAt) > Date.parse(current.lastSeenAt)) {
        newestByPlayer.set(player.playerId, player);
      }
    }
  }
  const players = [...newestByPlayer.values()].flatMap(p => projectPeer(p,input.center) ?? [])
    .filter((player) => player.playerId !== input.actorId)
    .sort((left, right) => presenceDistance(left, input.center) - presenceDistance(right, input.center));
  // Public atlas consumers need complete presence records so the main live
  // roster can show players outside the current room. Private players remain
  // anonymous and are represented only by regional counts below.
  const visiblePlayers = players
    .filter((player) => player.status !== "private")
    .map(p => publicPeer(p,input.center));
  const visibleIds = new Set(visiblePlayers.map((player) => player.playerId));
  const clusters = new Map<string, {
    id: string;
    regionX: number;
    regionZ: number;
    count: number;
    position: { x: number; z: number };
  }>();
  for (const player of players) {
    if (visibleIds.has(player.playerId)) continue;
    const region = regionForPosition(player);
    const id = `cluster:${region.x}:${region.z}`;
    const existing = clusters.get(id);
    if (existing) {
      existing.count += 1;
    } else {
      clusters.set(id, {
        id,
        regionX: region.x,
        regionZ: region.z,
        count: 1,
        position: {
          x: region.x * WILDS_REGION_SIZE + WILDS_REGION_SIZE / 2,
          z: region.z * WILDS_REGION_SIZE + WILDS_REGION_SIZE / 2
        }
      });
    }
  }
  const maxClusters = Math.max(1, Math.min(64, Math.floor(input.maxClusters ?? 64)));
  return {
    players: visiblePlayers,
    builds: fieldPresence().read(input.actorId,input.center,now).builds,
    clusters: [...clusters.values()]
      .sort((left, right) => (
        Math.hypot(left.position.x - input.center.x, left.position.z - input.center.z)
        - Math.hypot(right.position.x - input.center.x, right.position.z - input.center.z)
      ))
      .slice(0, maxClusters)
  };
}

export function heartbeatWildsPresence(input: WorldPoint & {
  roomKey: string;
  playerId: string;
  handle: string;
  style: "female" | "male";
  x: number;
  z: number;
  heading: number;
  practice: boolean;
  activeCard: PvpCard;
  outfitHint?:string;
  walkingParty?: WildsPresence["walkingParty"];
  play?: unknown;
  buildNotice?: string;
  roamingCreatures?: readonly WildsRoamingCreaturePresence[];
  now?: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const room = rooms().get(input.roomKey) ?? emptyRoom(input.roomKey, now);
  const previous = room.players.find(player => player.playerId === input.playerId &&
    Date.parse(now) - Date.parse(player.lastSeenAt) <= WILDS_PRESENCE_TTL_MS);
  if (previous && Date.parse(previous.lastSeenAt) > Date.parse(now)) {
    return {self: previous, snapshot: snapshot(room)};
  }
  const movement = validatePresenceMove(previous ? { x: previous.x, z: previous.z, origin:previous.origin, at: previous.lastSeenAt } : null, { x: input.x, z: input.z, origin:input.origin, at: now });
  if (!movement.ok) throw new Error(movement.error);
  const play = readFieldPlay(input.play);
  const presence: WildsPresence = {
    ...(play ? {play} : {}),
    playerId: input.playerId,
    handle: input.handle,
    style: input.style,
    ...(input.origin ? {origin:input.origin} : {}),
    x: input.x,
    z: input.z,
    heading: Number.isFinite(input.heading) ? input.heading : 0,
    status: room.battles.some((battle) => battle.phase === "active" && battle.players[input.playerId]) ? "busy" : "available",
    lastSeenAt: now,
    practice: input.practice,
    activeCard: input.activeCard,
    ...(input.outfitHint ? {outfitHint:input.outfitHint} : {}),
    ...(input.walkingParty ? { walkingParty: input.walkingParty } : {}),
    roamingCreatures: input.practice ? [] : (input.roamingCreatures ?? []).map(creature => ({ ...creature }))
  };
  const players = [...room.players.filter((player) => player.playerId !== input.playerId), presence];
  const saved = save({ ...room, players }, now);
  fieldPresence().update(input.roomKey, presence, input.buildNotice);
  return { self: presence, snapshot: snapshot(saved) };
}

export function applyAuthorizedRiftPresence(input: {
  roomKey: string;
  playerId: string;
  destination: WorldPoint;
  kaiPulse: string;
  now?: string;
}) {
  if (!/^\d{1,32}$/.test(input.kaiPulse)) throw new Error("wilds_rift_grant_invalid");
  const now = input.now ?? new Date().toISOString();
  const room = getWildsMultiplayerSnapshot(input.roomKey, now);
  const current = room.players.find((player) => player.playerId === input.playerId);
  if (!current) return room;
  const players = room.players.map((player) => player.playerId === input.playerId ? {
    ...player,
    origin: input.destination.origin,
    x: input.destination.x,
    z: input.destination.z,
    lastSeenAt: now
  } : player);
  fieldPresence().update(input.roomKey, players.find(player => player.playerId === input.playerId)!);
  return snapshot(save({ ...room, players, capabilities: undefined } as unknown as WildsMultiplayerRoom, now));
}

function roomOrThrow(roomKey: string) {
  return getWildsMultiplayerSnapshot(roomKey);
}

function assertParticipantAvailable(room: WildsMultiplayerRoom, playerId: string) {
  if (room.challenges.some((challenge) => ["accepted", "active"].includes(challenge.state) && [challenge.challengerId, challenge.opponentId].includes(playerId))) {
    throw new Error("wilds_challenge_player_busy");
  }
}

export function addWildsRoomMessage(input: { roomKey: string; actorId: string; text: string; now?: string }) {
  const now = input.now ?? new Date().toISOString();
  const room = roomOrThrow(input.roomKey);
  const sender = room.players.find((player) => player.playerId === input.actorId);
  if (!sender) throw new Error("wilds_presence_required");
  const recent = room.messages.filter((message) => message.senderId === input.actorId && Date.parse(now) - Date.parse(message.sentAt) <= 10_000);
  if (recent.length >= 6) throw new Error("wilds_message_rate_limited");
  const text = sanitizeWildsMessage(input.text);
  const id = `message:${sha256PortableBasis(canonicalPortableCardJson({ actorId: input.actorId, text, now })).slice(7, 31)}`;
  const message: WildsRoomMessage = { id, roomKey: input.roomKey, senderId: input.actorId, senderHandle: sender.handle, text, sentAt: now };
  return { message, snapshot: snapshot(save({ ...room, messages: [...room.messages, message], capabilities: undefined } as unknown as WildsMultiplayerRoom, now)) };
}

export function mutateWildsChallenge(input: {
  roomKey: string;
  actorId: string;
  action: "offer" | "accept" | "decline" | "cancel";
  opponentId?: string;
  challengeId?: string;
  card: PvpCard;
  look?: import("./wilds-duel").DuelLook;
  mode?: "friendly" | "card_stake" | "money_stake";
  now?: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const room = roomOrThrow(input.roomKey);
  if (input.mode && input.mode !== "friendly") throw new Error(input.mode === "card_stake" ? "wilds_card_stakes_capability_locked" : "wilds_money_stakes_compliance_locked");
  let challenge: WildsChallenge;
  let challenges = room.challenges;
  let battles = room.battles;
  if (input.action === "offer") {
    if (!input.opponentId || !room.players.some((player) => player.playerId === input.opponentId)) throw new Error("wilds_challenge_opponent_unavailable");
    assertParticipantAvailable(room, input.actorId);
    assertParticipantAvailable(room, input.opponentId);
    challenge = createFriendlyChallenge({
      id: `challenge:${sha256PortableBasis(canonicalPortableCardJson({ roomKey: input.roomKey, actorId: input.actorId, opponentId: input.opponentId, now })).slice(7, 31)}`,
      roomKey: input.roomKey,
      challengerId: input.actorId,
      opponentId: input.opponentId,
      challengerCard: input.card,
      offeredAt: now
    });
    if (input.look) challenge = { ...challenge, challengerLook: input.look };
    challenges = [...challenges, challenge];
  } else {
    const current = challenges.find((candidate) => candidate.id === input.challengeId);
    if (!current) throw new Error("wilds_challenge_not_found");
    challenge = input.action === "accept"
      ? acceptChallenge(current, input.actorId, input.card, now)
      : input.action === "decline"
        ? declineChallenge(current, input.actorId, now)
        : cancelChallenge(current, input.actorId, now);
    if (challenge.state === "accepted") {
      assertParticipantAvailable(room, challenge.challengerId);
      assertParticipantAvailable(room, challenge.opponentId);
      if (input.look) challenge = { ...challenge, opponentLook: input.look };
      const battle = createPvpBattle({
        challengeId: challenge.id,
        playerA: { playerId: challenge.challengerId, card: challenge.challengerCard },
        playerB: { playerId: challenge.opponentId, card: challenge.opponentCard! },
        acceptedAt: now
      });
      challenge = { ...challenge, state: "active", revision: challenge.revision + 1 };
      battles = [...battles, battle];
    }
    challenges = challenges.map((candidate) => candidate.id === challenge.id ? challenge : candidate);
  }
  const saved = save({ ...room, challenges, battles, capabilities: undefined } as unknown as WildsMultiplayerRoom, now);
  return { challenge, snapshot: snapshot(saved) };
}

export function submitWildsBattleIntent(input: {
  roomKey: string;
  actorId: string;
  battleId: string;
  expectedTurn: number;
  intent: PvpIntent | {type:"concede"};
  intentId: string;
  now?: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const room = roomOrThrow(input.roomKey);
  const current = room.battles.find((battle) => battle.id === input.battleId);
  if (!current) throw new Error("wilds_pvp_not_found");
  if (current.turn !== input.expectedTurn) throw new Error("wilds_pvp_turn_conflict");
  const battle = input.intent.type === "concede"
    ? concedeFriendlyDuel(current, input.actorId, input.intentId)
    : submitPvpIntent(current, input.actorId, input.intent, input.intentId);
  return saveBattle(room,battle,now);
}

export function fieldDuelView(roomKey:string,battleId:string,actorId:string){
  const room=rooms().get(roomKey);
  const battle=room?.battles.find(b=>b.id===battleId);
  if(!room||!battle||!battle.playerOrder.includes(actorId)) throw Error("wilds_pvp_not_found");
  return {live:battle.live,snapshot:snapshot(room)};
}

export function hasFieldDuel(roomKey:string,battleId:string) {
  return rooms().get(roomKey)?.battles.some(b=>b.id===battleId) ?? false;
}

export function advanceFieldDuel(roomKey:string,battleId:string,actorId:string,packet:DuelPacket,now=Date.now()){
  const room=rooms().get(roomKey);
  const current=room?.battles.find(b=>b.id===battleId);
  if(!room||!current)throw Error("wilds_pvp_not_found");
  const battle=runDuel(current,actorId,packet,now);
  if(battle===current) return {battle,snapshot:snapshot(room),changed:false};
  if(battle.transcript===current.transcript){
    const next={...room,revision:room.revision+1,updatedAt:battle.updatedAt,
      battles:room.battles.map(b=>b===current?battle:b)};
    rooms().set(roomKey,next);
    return {battle,snapshot:packet.seen===battle.transcript.length?null:snapshot(next),changed:false};
  }
  return {...saveBattle(room,battle,battle.updatedAt),changed:true};
}

function saveBattle(room:WildsMultiplayerRoom,battle:PvpBattle,now:string) {
  // Retention is by completion order. A duel can outlive the entire history window.
  const battles = [...room.battles.filter(candidate => candidate.id !== battle.id), battle];
  const challenges = battle.phase === "settled"
    ? [...room.challenges.filter(c => c.id !== battle.challengeId),
      ...room.challenges.filter(c => c.id === battle.challengeId).map(c => ({
        ...c, state: "settled" as const, closedAt: now, revision: c.revision + 1
      }))]
    : room.challenges;
  const saved = save({ ...room, battles, challenges, capabilities: undefined } as unknown as WildsMultiplayerRoom, now);
  return { battle, snapshot: snapshot(saved) };
}

/** Public discovery only: exact battle cards and transcripts use private appState. */
export function announceWildsRoamingEncounter(notice: WildsRoamingEncounterNotice, now = new Date().toISOString()) {
  const room: WildsMultiplayerRoom = rooms().get(notice.roomKey) ?? emptyRoom(notice.roomKey, now);
  const notices = [...(room.roamingEncounters ?? []).filter(item => item.id !== notice.id), notice].slice(-24);
  return snapshot(save({ ...room, roamingEncounters: notices }, now));
}
