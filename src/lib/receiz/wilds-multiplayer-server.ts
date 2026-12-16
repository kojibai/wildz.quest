import { numericAxis } from "@/features/play/wilds-world-address";
import { projectCardKaiAppearance } from "@/features/play/card-kai-appearance";
import type { WildsWalkingMate } from "@/features/play/multiplayer-core";
import { WILDS_ROAMING_PRESENCE_LIMIT, type WildsRoamingCreaturePresence } from "@/features/play/wilds-roaming-presence";
import type { NextRequest } from "next/server";
import type { JsonObject } from "@receiz/sdk";
import { pvpCardFromAsset } from "@/features/play/multiplayer-card";
import type { PvpCard } from "@/features/play/pvp-battle-engine";
import { admitWildsMultiplayerRoom, type WildsMultiplayerRoom, type WildsMultiplayerSnapshot } from "@/features/play/multiplayer-ledger";
import type { PortableCardAsset } from "@/features/play/portable-card";
import { hostContextFromHost } from "@/lib/hosting/host-context";
import { platform } from "@/lib/platform";
import { createReceizCommerceAdapter } from "./adapter";
import { loadReceizConnectProfile } from "./connect-profile";
import { playerReceizAccessToken, receizRequestSession } from "./session";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { readWildzProofSessionCookie, wildzProofPrincipalId } from "./wildz-proof-session";
import { verifyWildzVaultCardMembershipProof } from "./wildz-vault-card-admission";

export type WildsMultiplayerActor = {
  playerId: string;
  handle: string;
  receizActorId: string;
  practice: boolean;
  accessToken?: string;
  vaultCardRootSha256?: string;
};

function stringValue(value: unknown, maxLength = 200) {
  return typeof value === "string" && value.length <= maxLength ? value : "";
}

export function parseWildsRoomKey(value: unknown) {
  if (typeof value !== "string" || value.length > 8352) throw new Error("wilds_room_invalid");
  const roomKey = value.trim();
  if (!/^(?:wilds:[a-z0-9.:-]{1,128}:-?\d+:-?\d+|invite:[a-f0-9]{16})$/i.test(roomKey)) throw new Error("wilds_room_invalid");
  return roomKey;
}

export async function resolveWildsMultiplayerActor(
  request: NextRequest,
  guestValue?: unknown,
  options: Readonly<{ resolveConnectProfile?: boolean }> = {}
): Promise<WildsMultiplayerActor> {
  const playerToken = playerReceizAccessToken(receizRequestSession(request));
  try {
    const proofSession = readWildzProofSessionCookie(request);
    const principalId = wildzProofPrincipalId(proofSession);
    let matchingAccessToken: string | undefined;
    let matchingReceizActorId: string | undefined;
    if (playerToken && options.resolveConnectProfile !== false) {
      const profile = await loadReceizConnectProfile(playerToken).catch(() => null);
      if (profile?.handle && sameWildzPlayerCoordinate(profile.handle, proofSession.profileHandle)) {
        matchingAccessToken = playerToken;
        matchingReceizActorId = profile.id || profile.handle;
      }
    }
    return {
      playerId: principalId,
      handle: proofSession.profileHandle,
      receizActorId: matchingReceizActorId ?? principalId,
      practice: false,
      ...(matchingAccessToken ? { accessToken: matchingAccessToken } : {}),
      ...(proofSession.vaultCardRootSha256
        ? { vaultCardRootSha256: proofSession.vaultCardRootSha256 }
        : {})
    };
  } catch {
    // Legacy scoped Connect sessions remain accepted during migration.
  }
  if (playerToken) {
    const profile = await loadReceizConnectProfile(playerToken).catch(() => null);
    if (profile?.handle) return {
      playerId: profile.handle,
      handle: profile.handle,
      receizActorId: profile.id || profile.handle,
      practice: false,
      accessToken: playerToken
    };
  }
  const guestId = stringValue(guestValue, 64);
  if (!/^[a-z0-9-]{8,64}$/i.test(guestId)) throw new Error("wilds_guest_identity_required");
  const suffix = guestId.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase();
  return {
    playerId: `guest:${guestId}`,
    handle: `Explorer ${suffix}`,
    receizActorId: `guest:${guestId}`,
    practice: true
  };
}

export function wildsActorHasCardCustody(actor: WildsMultiplayerActor, asset: PortableCardAsset, admission?: unknown) {
  const owner = asset.manifest?.ownerReceizId;
  const directlyOwned = sameWildzPlayerCoordinate(owner ?? "", actor.handle);
  const vaultRoot = actor.vaultCardRootSha256;
  return directlyOwned || Boolean(!actor.practice && vaultRoot && verifyWildzVaultCardMembershipProof({
      expectedRoot: vaultRoot,
      expectedPlayerHandle: actor.handle,
      card: asset,
      proof: admission
    }));
}

export function authorizeWildsMultiplayerCard(actor: WildsMultiplayerActor, value: unknown, admission?: unknown) {
  if (!value || typeof value !== "object") throw new Error("wilds_multiplayer_card_required");
  const asset = value as PortableCardAsset;
  if (!actor.practice && !wildsActorHasCardCustody(actor, asset, admission)) {
    throw new Error("wilds_multiplayer_card_owner_invalid");
  }
  return pvpCardFromAsset(asset);
}

const authorizedCardKey = Symbol.for("receiz.wilds.multiplayer-authorized-cards.v2");

function authorizedHeartbeatCards() {
  const root = globalThis as typeof globalThis & { [authorizedCardKey]?: Map<string, { card: PvpCard; look: WildsWalkingMate["look"] }> };
  return (root[authorizedCardKey] ??= new Map());
}

function heartbeatCardCacheKey(actor: WildsMultiplayerActor, assetId: string, proofDigest: string) {
  return `${actor.playerId}\u0000${assetId}\u0000${proofDigest}`;
}

export function authorizeWildsMultiplayerHeartbeatCard(
  actor: WildsMultiplayerActor,
  value: unknown,
  admission?: unknown,
  reference?: unknown
) {
  if (value) {
    let admitted: PvpCard;
    try {
      admitted = authorizeWildsMultiplayerCard(actor, value, admission);
    } catch (cause) {
      if (!(cause instanceof Error) || cause.message !== "wilds_multiplayer_card_owner_invalid") throw cause;
      // Presence is ephemeral and grants no world, battle, or ownership
      // authority. A complete uploaded bearer card can therefore verify once
      // here and use only its compact reference for later movement heartbeats.
      admitted = pvpCardFromAsset(value as PortableCardAsset);
    }
    const asset = value as PortableCardAsset;
    const { palette, anatomy, cadenceMs, face, morphology, fingerprint } = projectCardKaiAppearance(asset);
    const cache = authorizedHeartbeatCards();
    const key = heartbeatCardCacheKey(actor, admitted.assetId, admitted.proofDigest);
    cache.set(key, {card: admitted, look: {
      formId: asset.manifest.formId, proofDigest: admitted.proofDigest, palette, anatomy, cadenceMs, face, morphology, fingerprint
    }});
    // This cache only avoids reuploading the same verified presentation.
    // Eviction uses the existing compact-miss retry with the held source.
    if (cache.size > 8192) cache.delete(cache.keys().next().value!);
    return admitted;
  }
  if (!reference || typeof reference !== "object") throw new Error("wilds_multiplayer_card_required");
  const cardRef = reference as { assetId?: unknown; proofDigest?: unknown };
  if (typeof cardRef.assetId !== "string" || typeof cardRef.proofDigest !== "string") {
    throw new Error("wilds_multiplayer_card_required");
  }
  const admitted = authorizedHeartbeatCards().get(
    heartbeatCardCacheKey(actor, cardRef.assetId, cardRef.proofDigest)
  );
  if (!admitted) throw new Error("wilds_multiplayer_card_required");
  return admitted.card;
}

// Accept poses and card references only. Names, form and traits always come
// from the same admitted source as the player's existing public active card.
export function walkingPartyForHeartbeat(actor: WildsMultiplayerActor, active: PvpCard, body: Record<string, unknown> | null) {
  const party: WildsWalkingMate[] = [];
  const seen = new Set([active.assetId]);
  function add(card: PvpCard, slot: number, pose: unknown) {
    if (pose === null) return; // away on an expedition
    const entry = authorizedHeartbeatCards().get(heartbeatCardCacheKey(actor,card.assetId,card.proofDigest));
    if (!entry) return;
    const {dx,dz} = (pose ?? {}) as Partial<WildsWalkingMate>;
    const valid = typeof dx === "number" && typeof dz === "number" && dx*dx+dz*dz <= 144 && dx*dx+dz*dz > .12;
    party.push({assetId:card.assetId, name:card.name, slot, look:entry.look,
      dx:valid ? dx : [-1,1,0][slot]!, dz:valid ? dz : [.35,.35,1.25][slot]!});
  }
  add(active,0,body?.leadPose);
  if (Array.isArray(body?.support)) for (const [i, row] of body.support.slice(0,2).entries()) {
    if (!row || typeof row !== "object" || row.pose === null) continue;
    try {
      const card = authorizeWildsMultiplayerHeartbeatCard(actor,row.card,row.cardAdmission,row.cardRef);
      if (seen.has(card.assetId)) continue;
      seen.add(card.assetId);
      add(card,i+1,row.pose);
    } catch (error) {
      // A compact cache miss needs the original. A malformed optional
      // companion cannot keep the player or verified lead out of the world.
      if (!row.card && row.cardRef && error instanceof Error && error.message === "wilds_multiplayer_card_required") throw error;
    }
  }
  return party;
}

function requestOrigin(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? platform.domain;
  const protocol = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return `${protocol}://${host}`;
}

function multiplayerSourceUrl(request: NextRequest, roomKey: string) {
  return `${requestOrigin(request)}/api/wilds/multiplayer/snapshot?room=${encodeURIComponent(roomKey)}`;
}

function findRoomRecord(value: unknown): WildsMultiplayerRoom | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.schema === "receiz.wilds_multiplayer_room.v1" && typeof record.roomKey === "string") return record as WildsMultiplayerRoom;
  for (const key of ["state", "data", "record", "appState", "result"]) {
    const found = findRoomRecord(record[key]);
    if (found) return found;
  }
  return null;
}

const hydrateKey = Symbol.for("receiz.wilds.multiplayer-hydration.v2");
const presencePublicationKey = Symbol.for("receiz.wilds.multiplayer-presence-publication.v1");
export const WILDS_ROOM_HYDRATE_TTL_MS = 12_000;
export const WILDS_RECEIZ_REMOTE_DEADLINE_MS = 750;
export const WILDS_PRESENCE_PUBLICATION_TTL_MS = 12_000;

function hydratedUrls() {
  const root = globalThis as typeof globalThis & { [hydrateKey]?: Map<string, number> };
  return (root[hydrateKey] ??= new Map());
}

function presencePublicationTimes() {
  const root = globalThis as typeof globalThis & { [presencePublicationKey]?: Map<string, number> };
  return (root[presencePublicationKey] ??= new Map());
}

async function withReceizDeadline<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race<T | null>([
      work,
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WILDS_RECEIZ_REMOTE_DEADLINE_MS); })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function hydrateWildsRoomFromReceiz(request: NextRequest, roomKey: string) {
  const sourceUrl = multiplayerSourceUrl(request, roomKey);
  const hydratedAt = hydratedUrls().get(sourceUrl) ?? 0;
  if (Date.now() - hydratedAt < WILDS_ROOM_HYDRATE_TTL_MS) return;
  hydratedUrls().set(sourceUrl, Date.now());
  try {
    const recovered = await withReceizDeadline(createReceizCommerceAdapter().readAppStateByUrl(sourceUrl));
    const room = findRoomRecord(recovered);
    if (room?.roomKey === roomKey) admitWildsMultiplayerRoom(room);
  } catch {
    hydratedUrls().delete(sourceUrl);
    // Retain the last visible room; the next verified write retries publication.
  }
}

export async function publishWildsRoomToReceiz(request: NextRequest, actor: WildsMultiplayerActor, room: WildsMultiplayerSnapshot) {
  if (actor.practice) return { published: false, mode: "local_practice" as const };
  const sourceUrl = multiplayerSourceUrl(request, room.roomKey);
  const hostContext = hostContextFromHost(new URL(sourceUrl).host);
  const tenantHost = hostContext.tenantHost ?? hostContext.host ?? platform.domain;
  try {
    const result = await withReceizDeadline(createReceizCommerceAdapter(actor.accessToken ? { accessToken: actor.accessToken } : undefined).publishPublicStore({
      tenantHost,
      merchantReceizId: actor.receizActorId,
      title: `Receiz Wilds live room ${room.roomKey}`,
      sourceUrl,
      namespace: room.roomKey,
      projectionState: "published",
      platform: platform.productName,
      state: room as unknown as JsonObject
    }, { idempotencyKey: `${room.roomKey}:${room.revision}` }));
    if (!result) return { published: false, mode: "receiz_recovery_pending" as const };
    const failed = Boolean(result && typeof result === "object" && "ok" in result && result.ok === false);
    return { published: !failed, mode: "receiz_live" as const };
  } catch {
    return { published: false, mode: "receiz_recovery_pending" as const };
  }
}

export async function publishWildsPresenceToReceiz(
  request: NextRequest,
  actor: WildsMultiplayerActor,
  room: WildsMultiplayerSnapshot
) {
  if (actor.practice) return { published: false, mode: "local_practice" as const };
  const sourceUrl = multiplayerSourceUrl(request, room.roomKey);
  const attempts = presencePublicationTimes();
  const now = Date.now();
  if (now - (attempts.get(sourceUrl) ?? 0) < WILDS_PRESENCE_PUBLICATION_TTL_MS) {
    return { published: false, mode: "receiz_live" as const, deferred: true as const };
  }
  attempts.set(sourceUrl, now);
  return publishWildsRoomToReceiz(request, actor, room);
}


const roamingCardKey = Symbol.for("wildz.multiplayer.roaming-cards.v1");
function roamingCardCache() {
  const root = globalThis as typeof globalThis & { [roamingCardKey]?: Map<string, { card: PvpCard; admittedAt: number }> };
  return root[roamingCardKey] ??= new Map();
}
/** Strict authenticated card admission, deliberately separate from bearer-only
 * active-avatar presence. This transports discovery, not proof of current custody. */
export function authorizeWildsRoamingPresence(actor: WildsMultiplayerActor, value: unknown, now = Date.now()): WildsRoamingCreaturePresence[] {
  if (value === undefined || value === null || actor.practice) return [];
  if (!Array.isArray(value) || value.length > WILDS_ROAMING_PRESENCE_LIMIT) throw new Error("wilds_roaming_presence_invalid");
  const seen = new Set<string>();
  const cache = roamingCardCache();
  // Bounded ephemeral verification cache; a cold instance asks for exact cards again.
  for (const [key, entry] of cache) if (now - entry.admittedAt > 60_000) cache.delete(key);
  return value.map(raw => {
    if (!raw || typeof raw !== "object") throw new Error("wilds_roaming_presence_invalid");
    const item = raw as Record<string, unknown>;
    if (!numericAxis(item.x) || !numericAxis(item.z)
      || !["roaming", "observing", "returning", "blocked", "paused"].includes(String(item.phase))
      || typeof item.returning !== "boolean") throw new Error("wilds_roaming_presence_invalid");
    const ref = item.cardRef as { assetId?: unknown; proofDigest?: unknown } | undefined;
    let card: PvpCard;
    if (item.card) {
      card = authorizeWildsMultiplayerCard(actor, item.card, item.cardAdmission);
      const key = JSON.stringify([actor.playerId, actor.vaultCardRootSha256 ?? "", card.assetId, card.proofDigest]);
      if (cache.size >= 4096) cache.delete(cache.keys().next().value!);
      cache.set(key, { card, admittedAt: now });
    } else {
      if (typeof ref?.assetId !== "string" || typeof ref.proofDigest !== "string") throw new Error("wilds_roaming_card_required");
      const entry = cache.get(JSON.stringify([actor.playerId, actor.vaultCardRootSha256 ?? "", ref.assetId, ref.proofDigest]));
      if (!entry) throw new Error("wilds_roaming_card_required");
      card = entry.card;
    }
    if (seen.has(card.assetId)) throw new Error("wilds_roaming_presence_duplicate");
    seen.add(card.assetId);
    return { assetId: card.assetId, proofDigest: card.proofDigest, name: card.name.slice(0, 120),
      ownerId: actor.playerId, ownerHandle: actor.handle, x: item.x, z: item.z,
      phase: item.phase as WildsRoamingCreaturePresence["phase"], returning: item.returning };
  });
}
