import {pointAddress,projectWorldPoint,readWorldPoint,worldDistance,type WorldPoint} from "./wilds-world-frame";
import { numericAxis, worldRoom, WORLD_CELL, type WildsWorldAddress } from "./wilds-world-address";
import type { WildsRoamingCreaturePresence } from "./wilds-roaming-presence";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";
import type { PvpCard } from "./pvp-battle-engine";

export const WILDS_REGION_SIZE = 2 * WORLD_CELL;
export const WILDS_PRESENCE_TTL_MS = 15_000;
export const WILDS_INTERACTION_DISTANCE = 10;

// A visual projection only. Never include these rows in a PvP card or transcript.
export type WildsWalkingMate = {
  assetId: string;
  name: string;
  slot: number;
  look: import("./wilds-duel").DuelLook;
  dx: number;
  dz: number;
};

export type WildsPresence = WorldPoint & {
  playerId: string;
  handle: string;
  style: "female" | "male";
  x: number;
  z: number;
  heading: number;
  status: "available" | "busy" | "private" | "reconnecting";
  lastSeenAt: string;
  practice: boolean;
  activeCard: PvpCard;
  play?: import("./wilds-field-play").FieldPlay;
  outfitHint?: string;
  walkingParty?: readonly WildsWalkingMate[];
  /** Expiring owner-reported discovery, never custody or battle authority. */
  roamingCreatures?: readonly WildsRoamingCreaturePresence[];
};

export type WildsRoomMessage = {
  id: string;
  roomKey: string;
  senderId: string;
  senderHandle: string;
  text: string;
  sentAt: string;
};

export function regionForPosition(position: WorldPoint) {
  return { x: Math.floor(position.x / WILDS_REGION_SIZE), z: Math.floor(position.z / WILDS_REGION_SIZE) };
}

export function roomKeyForPosition(tenant: string, position: WorldPoint | WildsWorldAddress) {
  const region = "worldVersion" in position ? worldRoom(position) : position.origin ? worldRoom(pointAddress(position)) : regionForPosition(position);
  return `wilds:${tenant}:${region.x}:${region.z}`;
}

export function createInviteRoom(playerId: string, position: WorldPoint, kaiPulse: string) {
  return `invite:${sha256PortableBasis(canonicalPortableCardJson({ playerId, position, kaiPulse })).slice(7, 23)}`;
}

export function expirePresence(players: WildsPresence[], now = Date.now()) {
  return players.filter((player) => now - Date.parse(player.lastSeenAt) <= WILDS_PRESENCE_TTL_MS);
}

export function presenceDistance(player: WorldPoint, position: WorldPoint) {
  return worldDistance(player,position);
}

export function visiblePresence(players: WildsPresence[], position: WorldPoint, selfId: string, now = Date.now()) {
  const ownRegion = regionForPosition(position);
  return expirePresence(players, now)
    .filter((player) => player.playerId !== selfId)
    .flatMap((player) => {
      const peer = projectPeer(player, position);
      if (!peer) return [];
      const region = regionForPosition(peer);
      return Math.abs(region.x - ownRegion.x) <= 1 && Math.abs(region.z - ownRegion.z) <= 1 ? peer : [];
    })
    .sort((left, right) => presenceDistance(left, position) - presenceDistance(right, position))
    .slice(0, 24);
}

export function canInteractWithPresence(player: WildsPresence, position: WorldPoint, now = Date.now()) {
  return now - Date.parse(player.lastSeenAt) <= WILDS_PRESENCE_TTL_MS
    && player.status === "available"
    && presenceDistance(player, position) <= WILDS_INTERACTION_DISTANCE;
}

const MAX_PRESENCE_SPEED = 12;

export function presenceCatchUpMs(previous: WorldPoint, next: WorldPoint, sinceAckMs: number) {
  const travelMs = worldDistance(previous,next) * 1000 / MAX_PRESENCE_SPEED;
  // Cross the speed boundary by one clock tick. The server divides by
  // whole milliseconds and can otherwise round an exact 12 slightly up.
  return travelMs <= 250 ? 0 : Math.max(0, Math.floor(travelMs - sinceAckMs) + 1);
}

export function validatePresenceMove(
  previous: WorldPoint & { at: string } | null,
  next: WorldPoint & { at: string }
) {
  if (!numericAxis(next.x) || !numericAxis(next.z) || (next.origin !== undefined && !readWorldPoint(next))) {
    return { ok: false as const, error: "wilds_presence_position_invalid" };
  }
  if (!previous) return { ok: true as const };
  const elapsedSeconds = Math.max(0.25, (Date.parse(next.at) - Date.parse(previous.at)) / 1_000);
  const distance = worldDistance(previous,next);
  if (distance / elapsedSeconds > MAX_PRESENCE_SPEED) return { ok: false as const, error: "wilds_presence_teleport_rejected" };
  return { ok: true as const };
}

export function sanitizeWildsMessage(input: string) {
  const text = input.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) throw new Error("wilds_message_empty");
  if (text.length > 280) throw new Error("wilds_message_too_long");
  if (/https?:\/\/|www\.|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:discord|telegram|whatsapp|snapchat)\b/i.test(text)) {
    throw new Error("wilds_message_contact_blocked");
  }
  return text;
}

/** Only a currently public, available presence may supply a local meet-up
 * waypoint. Nothing is sent, subscribed to or saved in the explorer record. */
export function meetupDestination(player: WildsPresence | undefined, now:number) {
  if(!player || player.practice || player.status!=="available" ||
     !Number.isFinite(player.x) || !Number.isFinite(player.z)) return null;
  const age=now-Date.parse(player.lastSeenAt);
  if(!Number.isFinite(age) || age< -WILDS_PRESENCE_TTL_MS || age>=WILDS_PRESENCE_TTL_MS) return null;
  return {label:"Meet "+player.handle,x:player.x,z:player.z,...(player.origin ? {origin:player.origin} : {}),peerId:player.playerId};
}

/** Render a peer and its nearby companions in the observer's coordinate frame.
 * The ledger retains the original pose. */
export function projectPeer(player: WildsPresence, center: WorldPoint) {
  const peer = projectWorldPoint(player,center.origin);
  if (!peer || peer === player || !player.roamingCreatures?.length) return peer;
  const dx = peer.x-player.x, dz = peer.z-player.z;
  peer.roamingCreatures = player.roamingCreatures.map(pet => ({...pet,x:pet.x+dx,z:pet.z+dz}));
  return peer;
}
