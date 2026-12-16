import {readWorldAddress,compareWorldAddresses,type WildsWorldAddress} from "./wilds-world-address";
import {readWorldPoint,pointAddress,pointAtAddress,type WorldPoint} from "./wilds-world-frame";
import { canonicalPortableCardJson, sha256PortableBasis } from "./portable-card";

const WILDS_WORLD_COORDINATE_LIMIT = 1_000_000;

export type RiftTravelRequest = {
  idempotencyKey: string;
  source: WorldPoint | WildsWorldAddress;
  destination: WorldPoint | WildsWorldAddress;
};

export type RiftTravelGrant = {
  grantId: string;
  playerId: string;
  destination: WorldPoint;
  address?: WildsWorldAddress;
  kaiPulse: string;
  kaiKlok: `kai:${string}`;
  state: "authorized";
};

export type RiftTravelAuthority = {
  playerId: string;
  coordinationPulse: string;
  locked: boolean;
};

type RiftTravelError =
  | "wilds_rift_activity_locked"
  | "wilds_rift_actor_mismatch"
  | "wilds_rift_grant_invalid"
  | "wilds_rift_idempotency_invalid"
  | "wilds_rift_position_invalid";

export function riftCoordinate(p: WorldPoint): WorldPoint | WildsWorldAddress {
  return p.origin || Math.abs(p.x)>WILDS_WORLD_COORDINATE_LIMIT || Math.abs(p.z)>WILDS_WORLD_COORDINATE_LIMIT
    ? pointAddress(p) : {x:p.x,z:p.z};
}

export function readRiftCoordinate(raw: unknown): WorldPoint | null {
  const address = readWorldAddress(raw);
  if (address) return pointAtAddress(address);
  const point = readWorldPoint(raw as WorldPoint);
  return point && !point.origin && validCoordinate(point) ? point : null;
}

function validCoordinate(position: WorldPoint) {
  return [position.x, position.z].every((coordinate) => (
    Number.isFinite(coordinate) && Math.abs(coordinate) <= WILDS_WORLD_COORDINATE_LIMIT
  ));
}

export function bossTerritoryApproachPoint(boss: { position: { x: number; z: number }; territoryRadius: number; seedDigest: string }) {
  const digest = sha256PortableBasis(`${boss.seedDigest}:rift-approach`);
  const angle = (Number.parseInt(digest.slice(7, 15), 16) / 0xffffffff) * Math.PI * 2;
  const distance = Math.max(1, boss.territoryRadius) + 8;
  return { x: boss.position.x + Math.cos(angle) * distance, z: boss.position.z + Math.sin(angle) * distance };
}

export function authorizeRiftTravel(
  request: RiftTravelRequest,
  authority: RiftTravelAuthority
): { ok: true; grant: RiftTravelGrant } | { ok: false; error: RiftTravelError } {
  if (authority.locked) return { ok: false, error: "wilds_rift_activity_locked" };
  if (!/^[a-z0-9:-]{6,96}$/i.test(request.idempotencyKey)) {
    return { ok: false, error: "wilds_rift_idempotency_invalid" };
  }
  const destination = readRiftCoordinate(request.destination);
  if (!readRiftCoordinate(request.source) || !destination) {
    return { ok: false, error: "wilds_rift_position_invalid" };
  }
  if (!/^[a-z0-9:._-]{1,128}$/i.test(authority.coordinationPulse)) return { ok: false, error: "wilds_rift_grant_invalid" };
  const digest = sha256PortableBasis(canonicalPortableCardJson({
    playerId: authority.playerId,
    idempotencyKey: request.idempotencyKey,
    source: request.source,
    destination: request.destination,
    coordinationPulse: authority.coordinationPulse,
    transition: "authorized"
  }));
  const kaiPulse = BigInt(`0x${digest.slice(7, 23)}`).toString(10);
  return {
    ok: true,
    grant: {
      grantId: `rift:${digest.slice(7, 39)}`,
      playerId: authority.playerId,
      destination,
      ...("worldVersion" in request.destination ? {address:request.destination} : {}),
      kaiPulse,
      kaiKlok: `kai:${kaiPulse}`,
      state: "authorized"
    }
  };
}

export function validateRiftGrant(
  grant: RiftTravelGrant,
  authority: { playerId: string }
): { ok: true } | { ok: false; error: RiftTravelError } {
  const point = grant && readWorldPoint(grant.destination);
  const address = grant && readWorldAddress(grant.address);
  if (!point || !/^rift:[a-f0-9]{32}$/.test(grant.grantId)
    || (grant.address !== undefined ? !address || compareWorldAddresses(pointAddress(point),address)!==0
      : !!point.origin || !validCoordinate(point))
    || !/^\d{1,32}$/.test(grant.kaiPulse) || grant.kaiKlok !== `kai:${grant.kaiPulse}` || grant.state !== "authorized") {
    return { ok: false, error: "wilds_rift_grant_invalid" };
  }
  if (grant.playerId !== authority.playerId) return { ok: false, error: "wilds_rift_actor_mismatch" };
  return { ok: true };
}
