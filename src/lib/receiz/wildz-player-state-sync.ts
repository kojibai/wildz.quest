import { isDeepStrictEqual } from "node:util";
import { playerGroupIndex, prepareMergedRuns, readPlayerRunPayload, uploadGroups } from "./wildz-player-state-segments";
import { hasLaterWildsPlayerLedger, wildsPlayerLedgerPulse } from "@/features/play/wilds-play-state-source";
import { verifiedWildzUploadAdditions, wildzUploadCardRootDigest } from "./wildz-upload-ownership";
import { PLAYER_STATE_MAX_BYTES, PLAYER_STATE_PART_CHARS, preparePlayerStateParts, readPlayerStateParts } from "./wildz-player-state-parts";
import { gunzipSync, gzipSync } from "node:zlib";
import type { NextRequest } from "next/server";
import type { JsonObject } from "@receiz/sdk";
import {
  createWildsPlayerVault,
  mergeWildsPlayerPlayStates,
  verifyWildsPlayerVault,
  type WildsPlayerVaultPayload
} from "@/features/play/wilds-player-vault";
import { hostContextFromHost } from "@/lib/hosting/host-context";
import { platform } from "@/lib/platform";
import { createReceizCommerceAdapter } from "./adapter";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import type { WildsMultiplayerActor } from "./wilds-multiplayer-server";
import { openWildsRoamingTransport, sealWildsRoamingTransport } from "./wilds-roaming-transport-integrity";
import { parseSignedWildzPlayerStatePublication, type WildzPlayerStatePublication } from "./wildz-player-state-signing";

export const WILDZ_PLAYER_STATE_SCHEMA = "receiz.wildz_player_state.v1" as const;

export type WildzPlayerStateRecord = {
  schema: typeof WILDZ_PLAYER_STATE_SCHEMA;
  playerId: string;
  revision: number;
  updatedAt: string;
  sourceDigest: string;
  previousSourceDigest: string | null;
  player: WildsPlayerVaultPayload;
  // Only an exact signed input can be resumed. The merged player remains
  // a delivery projection and never inherits an input signature.
  binding?: import("./wildz-identity-binding").WildzIdentityBinding;
  boundPlayer?: WildsPlayerVaultPayload;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function findWildzPlayerStateRecord(value: unknown): WildzPlayerStateRecord | null {
  const candidate = record(value);
  if (!candidate) return null;
  if (candidate.schema === WILDZ_PLAYER_STATE_SCHEMA) {
    const player = candidate.player as WildsPlayerVaultPayload;
    const verified = verifyWildsPlayerVault(player);
    if (typeof candidate.playerId === "string"
      && Number.isSafeInteger(candidate.revision)
      && Number(candidate.revision) > 0
      && typeof candidate.updatedAt === "string"
      && Number.isFinite(Date.parse(candidate.updatedAt))
      && typeof candidate.sourceDigest === "string"
      && candidate.sourceDigest === player?.payloadDigest
      && (candidate.previousSourceDigest === null || typeof candidate.previousSourceDigest === "string")
      && verified.ok
      && sameWildzPlayerCoordinate(candidate.playerId, player.playerId)) {
      return candidate as WildzPlayerStateRecord;
    }
    return null;
  }
  for (const key of ["state", "data", "record", "appState", "result", "storeStateRecord"]) {
    const found = findWildzPlayerStateRecord(candidate[key]);
    if (found) return found;
  }
  return null;
}

function playerStateTransportPurpose(playerId: string) {
  return `wildz.player-state-delivery.v1:${playerId}`;
}

type SealedPlayerStateDraft = {
  schema: "wildz.player-state-draft.v1";
  keyId: string;
  parent: { revision: number; sourceDigest: string } | null;
  compressed: string;
  parts?: string[];
  segmented?: { groups: string[][]; root: string; kaiUPulse?: number; fibonacci?: ReturnType<typeof playerGroupIndex>["fibonacci"]; metadata: Omit<WildzPlayerStateRecord, "player"> };
};

async function openPlayerStateEnvelope(value: unknown, playerId: string, sourceUrl: string, adapter: ReturnType<typeof createReceizCommerceAdapter>) {
  const opened = openWildsRoamingTransport<unknown>(value, playerStateTransportPurpose(playerId));
  const entry = record(opened);
  if (entry?.schema !== "wildz.player-state-draft.v1") return { state: opened, draft: null };
  const draft = entry as SealedPlayerStateDraft;
  if (typeof draft.compressed !== "string" || typeof draft.keyId !== "string") throw new Error("wildz_player_state_source_invalid");
  if (draft.segmented) {
    const { groups, root, metadata, kaiUPulse, fibonacci } = draft.segmented;
    const index = playerGroupIndex(groups, kaiUPulse ?? -1);
    if (draft.compressed || draft.parts || root !== index.root ||
        ((kaiUPulse !== undefined || fibonacci !== undefined) &&
          (!Number.isSafeInteger(kaiUPulse) || !isDeepStrictEqual(fibonacci, index.fibonacci)))) {
      throw Error("wildz_player_state_source_invalid");
    }
    const { player, boundPlayer } = await readPlayerRunPayload(adapter, sourceUrl, playerId, groups);
    if (kaiUPulse !== undefined && wildsPlayerLedgerPulse(player.playState) !== kaiUPulse)
      throw Error("wildz_player_state_source_invalid");
    return { state: { ...metadata, player, ...(boundPlayer ? {boundPlayer} : {}) }, draft };
  }
  // The signed SDK challenge repeats the feed. Compact the portable Vault
  // before encryption to preserve headroom under the registry's body limit.
  const rest = draft.parts ? await readPlayerStateParts(adapter, sourceUrl, playerId, draft.parts) : "";
  const state: unknown = JSON.parse(gunzipSync(Buffer.from(draft.compressed + rest, "base64url"), {
    maxOutputLength: PLAYER_STATE_MAX_BYTES
  }).toString("utf8"));
  return { state, draft };
}

async function readPlayerStateTransport(value: unknown, playerId: string, sourceUrl: string, adapter: ReturnType<typeof createReceizCommerceAdapter>, echo?: { envelope: unknown; head: WildzPlayerStateRecord }, depth = 0): Promise<{
  head: WildzPlayerStateRecord;
  sealed: boolean;
} | null> {
  const candidate = record(value);
  if (!candidate || depth > 8) return null;
  const sealed = candidate.schema === "wildz.roaming-transport.v1";
  // A byte-identical readback of the same envelope in this request already
  // passed the full reader. A revision, root or digest alone is insufficient.
  if (sealed && echo && isDeepStrictEqual(candidate, echo.envelope)) return { head: echo.head, sealed: true };
  if (sealed || candidate.schema === WILDZ_PLAYER_STATE_SCHEMA) {
    const contents = sealed ? (await openPlayerStateEnvelope(candidate, playerId, sourceUrl, adapter)).state : candidate;
    const head = findWildzPlayerStateRecord(contents);
    if (!head || !sameWildzPlayerCoordinate(playerId, head.playerId)) {
      throw new Error("wildz_player_state_source_invalid");
    }
    return { head, sealed };
  }
  for (const key of ["data", "record", "state", "appState", "result", "storeStateRecord"]) {
    const found = await readPlayerStateTransport(candidate[key], playerId, sourceUrl, adapter, echo, depth + 1);
    if (found) return found;
  }
  return null;
}

type PlayerStateSigner = { playerId: string; keyId: string };

// Uploads can advance the signed Vault without advancing travel. On a tied
// pulse require a strict extension of the existing cards and receipt history.
async function extendsStationaryVault(previous: WildsPlayerVaultPayload, incoming: WildsPlayerVaultPayload, keyId: string) {
  if (incoming.receipts.length <= previous.receipts.length || hasLaterWildsPlayerLedger(previous.playState,incoming.playState)) return false;
  const receipts = new Map(incoming.receipts.map(row => [row.eventId,row.digest]));
  if (previous.receipts.some(row => receipts.get(row.eventId) !== row.digest)) return false;
  const additions = await verifiedWildzUploadAdditions({keyId,actorId:incoming.playerId},previous.receipts,incoming.receipts);
  if (!additions.length) return false;
  const cards = new Map(incoming.playState.inventory.map(card => [card.id,card]));
  if (previous.playState.inventory.some(card => cards.get(card.id)?.proof.digest !== card.proof.digest)) return false;
  return additions.some(({ownershipClaim:{claim}}) => {
    const card = cards.get(claim.assetId);
    return card && wildzUploadCardRootDigest(card) === claim.cardRootDigest;
  });
}

export async function prepareSignedWildzPlayerState(request: NextRequest, signer: PlayerStateSigner, incoming: WildsPlayerVaultPayload | undefined,
  adapter = createReceizCommerceAdapter(), uploaded?: unknown, binding?: WildzPlayerStateRecord["binding"]
) {
  const sourceUrl = wildzPlayerStateSourceUrl(request, signer.playerId);
  const held = uploaded === undefined ? undefined : uploadGroups(uploaded, signer);
  if (held) ({player:incoming,binding} = await readPlayerRunPayload(adapter, sourceUrl, signer.playerId, held));
  if (!incoming) throw Error("wildz_player_state_source_required");
  const delivery = await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), signer.playerId, sourceUrl, adapter);
  const current = delivery?.head ?? null;
  if (binding && (binding.keyId !== signer.keyId || binding.playerPayloadDigest !== incoming.payloadDigest ||
    !sameWildzPlayerCoordinate(binding.playerId, signer.playerId))) throw Error("wildz_player_state_source_invalid");
  const merged = convergeWildzPlayerState({ actorId: signer.playerId, current, incoming, now: new Date().toISOString() });
  const previous = current?.binding && current.binding.keyId === signer.keyId ? current.boundPlayer ?? current.player : null;
  const advance = binding && (!previous || hasLaterWildsPlayerLedger(incoming.playState,previous.playState)
    || await extendsStationaryVault(previous,incoming,signer.keyId));
  const source = advance ? incoming : previous;
  const next = source ? { ...merged, binding:advance ? binding : current!.binding,
    boundPlayer:source.payloadDigest === merged.sourceDigest ? undefined : source } : merged;
  if (merged === current && delivery?.sealed && !advance) return { record: current };
  const draft: SealedPlayerStateDraft = {
    schema: "wildz.player-state-draft.v1",
    keyId: signer.keyId,
    parent: current ? { revision: current.revision, sourceDigest: current.sourceDigest } : null,
    compressed: ""
  };
  const serialized = held ? null : JSON.stringify(next);
  let parts: WildzPlayerStatePublication[];
  if (serialized !== null && Buffer.byteLength(serialized) <= PLAYER_STATE_MAX_BYTES) {
    const compressed = gzipSync(serialized).toString("base64url");
    parts = await preparePlayerStateParts(compressed, sourceUrl, signer.playerId);
    draft.compressed = compressed.slice(0, PLAYER_STATE_PART_CHARS);
    if (parts.length) draft.parts = parts.map(part => part.part!);
  } else {
    const { player, boundPlayer, ...metadata } = next;
    // Reuse the exact immutable uploads when convergence kept the original
    // payload. A divergent device history still passes the ordinary merger.
    const runs = held && !boundPlayer && incoming.payloadDigest === next.sourceDigest
      ? { groups: held, parts: [] }
      : await prepareMergedRuns(JSON.stringify({ player, boundPlayer }), sourceUrl, signer, held ?? []);
    parts = runs.parts;
    draft.segmented = { metadata, groups: runs.groups, ...playerGroupIndex(runs.groups, wildsPlayerLedgerPulse(player.playState)) };
  }
  return {
    parts,
    publication: {
      sourceUrl,
      merchantReceizId: signer.playerId,
      envelope: sealWildsRoamingTransport(draft, playerStateTransportPurpose(signer.playerId)) as JsonObject
    } satisfies WildzPlayerStatePublication
  };
}

export async function commitSignedWildzPlayerState(request: NextRequest, signer: PlayerStateSigner, value: unknown,
  adapter = createReceizCommerceAdapter()
) {
  const sourceUrl = wildzPlayerStateSourceUrl(request, signer.playerId);
  const signed = parseSignedWildzPlayerStatePublication(value, sourceUrl, signer.playerId, signer.keyId);
  const { state, draft } = await openPlayerStateEnvelope(signed.storeStateRecord, signer.playerId, sourceUrl, adapter);
  const next = findWildzPlayerStateRecord(state);
  if (!draft || draft.keyId !== signer.keyId || !next || !sameWildzPlayerCoordinate(signer.playerId, next.playerId)) {
    throw new Error("wildz_player_state_publication_invalid");
  }
  const echo = { envelope: structuredClone(signed.storeStateRecord), head: next };
  const current = await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), signer.playerId, sourceUrl, adapter, echo);
  if (current?.sealed && current.head.sourceDigest === next.sourceDigest && current.head.revision === next.revision
    && current.head.binding?.playerPayloadDigest === next.binding?.playerPayloadDigest) return current.head;
  if ((draft.parent?.sourceDigest ?? null) !== (current?.head.sourceDigest ?? null)
    || (draft.parent?.revision ?? 0) !== (current?.head.revision ?? 0)) {
    throw new Error("wildz_player_state_source_conflict");
  }
  // The feed and its exact predecessor were prepared by this gateway. The
  // installed SDK submits the held Identity Seal's signature as write authority.
  const result = await adapter.client.publicStore.publishSigned(signed, {
    idempotencyKey: `wildz:player-state:signed:${signer.playerId}:${next.sourceDigest}` + (next.binding ? ":" + next.binding.playerPayloadDigest : "")
  });
  if (!result?.ok) throw new Error("wildz_player_state_sync_pending");
  const admitted = await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), signer.playerId, sourceUrl, adapter, echo);
  if (!admitted?.sealed || admitted.head.sourceDigest !== next.sourceDigest || admitted.head.revision !== next.revision
    || admitted.head.binding?.playerPayloadDigest !== next.binding?.playerPayloadDigest) {
    throw new Error("wildz_player_state_sync_unconfirmed");
  }
  return admitted.head;
}

function requestOrigin(request: NextRequest) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${protocol}://${host}`;
}

export function wildzPlayerStateSourceUrl(request: NextRequest, playerId: string) {
  return `${requestOrigin(request)}/api/wilds/player-state/source/${encodeURIComponent(playerId)}`;
}

function mergedRecords<T>(left: readonly T[], right: readonly T[], key: (value: T) => string) {
  const merged = new Map<string, T>();
  for (const value of left) merged.set(key(value), value);
  for (const value of right) merged.set(key(value), value);
  return [...merged.values()];
}

export function convergeWildzPlayerState(input: {
  actorId: string;
  current: WildzPlayerStateRecord | null;
  incoming: WildsPlayerVaultPayload;
  now: string;
}): WildzPlayerStateRecord {
  const verified = verifyWildsPlayerVault(input.incoming);
  if (!verified.ok || !sameWildzPlayerCoordinate(input.actorId, input.incoming.playerId)) {
    throw new Error("wildz_player_state_source_invalid");
  }
  const current = input.current;
  if (current && !sameWildzPlayerCoordinate(input.actorId, current.playerId)) {
    throw new Error("wildz_player_state_owner_invalid");
  }
  if (current?.sourceDigest === input.incoming.payloadDigest) return current;
  const incomingIsNewest = !current
    || hasLaterWildsPlayerLedger(input.incoming.playState, current.player.playState);
  const preferred = incomingIsNewest ? input.incoming : current!.player;
  const other = incomingIsNewest ? current?.player : input.incoming;
  const playState = other
    ? mergeWildsPlayerPlayStates({
        local: preferred.playState,
        restored: other.playState,
        actorId: input.actorId,
        preferLocalState: true
      })
    : preferred.playState;
  const player = createWildsPlayerVault({
    playerId: preferred.playerId,
    // Transport/admission time must not make old gameplay newer.
    exportedAt: preferred.exportedAt,
    playState,
    character: preferred.character,
    settings: preferred.settings,
    personalEvents: mergedRecords(
      current?.player.personalEvents ?? [],
      input.incoming.personalEvents,
      (event) => event.eventId
    ),
    canonicalCursor: current && current.player.canonicalCursor.revision > input.incoming.canonicalCursor.revision
      ? current.player.canonicalCursor
      : input.incoming.canonicalCursor,
    receipts: mergedRecords(
      current?.player.receipts ?? [],
      input.incoming.receipts,
      (receipt) => receipt.eventId
    )
  });
  if (current?.sourceDigest === player.payloadDigest) return current;
  return {
    schema: WILDZ_PLAYER_STATE_SCHEMA,
    playerId: input.actorId,
    revision: (current?.revision ?? 0) + 1,
    updatedAt: new Date(Date.parse(input.now)).toISOString(),
    sourceDigest: player.payloadDigest,
    previousSourceDigest: current?.sourceDigest ?? null,
    player
  };
}

export async function loadWildzPlayerState(request: NextRequest, actor: WildsMultiplayerActor,
  adapter = createReceizCommerceAdapter(actor.accessToken ? { accessToken: actor.accessToken } : undefined)
) {
  if (actor.practice) throw new Error("wildz_player_state_identity_required");
  const sourceUrl = wildzPlayerStateSourceUrl(request, actor.playerId);
  return (await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), actor.playerId, sourceUrl, adapter))?.head ?? null;
}

export async function publishWildzPlayerState(
  request: NextRequest,
  actor: WildsMultiplayerActor,
  incoming: WildsPlayerVaultPayload,
  adapter = createReceizCommerceAdapter(actor.accessToken ? { accessToken: actor.accessToken } : undefined)
) {
  if (actor.practice) throw new Error("wildz_player_state_identity_required");
  const sourceUrl = wildzPlayerStateSourceUrl(request, actor.playerId);
  const delivery = await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), actor.playerId, sourceUrl, adapter);
  const current = delivery?.head ?? null;
  const next = convergeWildzPlayerState({ actorId: actor.playerId, current, incoming, now: new Date().toISOString() });
  if (next === current && delivery?.sealed) return current;
  const hostContext = hostContextFromHost(new URL(sourceUrl).host);
  const tenantHost = hostContext.tenantHost ?? hostContext.host ?? platform.domain;
  // The SDK feed is publicly resolvable. Use the existing purpose-bound
  // transport envelope and leave the admitted Vault and its history intact.
  const envelope = sealWildsRoamingTransport(next, playerStateTransportPurpose(actor.playerId)) as JsonObject;
  const result = await adapter.client.appState.publish({
    tenantHost,
    creatorReceizId: actor.receizActorId,
    externalCreatorId: actor.playerId,
    title: "Wildz private Receiz ID continuity",
    sourceUrl,
    namespace: `wildz:player-state:v1:${actor.playerId}`,
    projectionState: "published",
    visibility: "private",
    platform: platform.productName,
    state: envelope,
    data: envelope,
    record: {}
  }, { idempotencyKey: `wildz:player-state:sealed:${actor.playerId}:${next.sourceDigest}` });
  if (!result?.ok) throw new Error("wildz_player_state_sync_pending");
  const admitted = await readPlayerStateTransport(await adapter.readAppStateByUrl(sourceUrl), actor.playerId, sourceUrl, adapter);
  if (!admitted?.sealed || admitted.head.sourceDigest !== next.sourceDigest) {
    throw new Error("wildz_player_state_sync_unconfirmed");
  }
  return admitted.head;
}
