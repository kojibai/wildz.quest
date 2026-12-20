import {currentCreatureHistoryProjection} from "@/features/play/living-card-proof";
import {isLivingCardAsset} from "@/features/play/living-card-types";
import {emptyAdventureCondition} from "@/features/play/adventure/card-condition";
import {projectWildsTraversalCapabilities} from "@/features/play/wilds-traversal-capabilities";
import {canTeleport, containsTeleportPoint, teleportLanding} from "@/features/play/wilds-teleport";
import type {PortableCardAsset} from "@/features/play/portable-card";
import {worldDistance} from "@/features/play/wilds-world-frame";
import { NextRequest, NextResponse } from "next/server";
import { roomKeyForPosition, validatePresenceMove } from "@/features/play/multiplayer-core";
import { applyAuthorizedRiftPresence, heartbeatWildsPresence, getWildsMultiplayerSnapshot } from "@/features/play/multiplayer-ledger";
import { authorizeRiftTravel, readRiftCoordinate, riftCoordinate, type RiftTravelGrant } from "@/features/play/wilds-rift-travel";
import {
  authorizeWildsMultiplayerCard,
  hydrateWildsRoomFromReceiz,
  parseWildsRoomKey,
  publishWildsRoomToReceiz,
  resolveWildsMultiplayerActor
} from "@/lib/receiz/wilds-multiplayer-server";
import { wildsMultiplayerError } from "@/lib/receiz/wilds-multiplayer-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const riftLedgerKey = Symbol.for("receiz.wilds.rift-ledger.v1");

type RiftLedger = {
  grants: Map<string, RiftTravelGrant>;
};

function riftLedger() {
  const root = globalThis as typeof globalThis & { [riftLedgerKey]?: RiftLedger };
  return (root[riftLedgerKey] ??= { grants: new Map() });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    const roomKey = parseWildsRoomKey(body?.roomKey);
    const actor = await resolveWildsMultiplayerActor(request, body?.guestId);
    await hydrateWildsRoomFromReceiz(request, roomKey);
    const snapshot = getWildsMultiplayerSnapshot(roomKey);
    const currentPresence = snapshot.players.find((player) => player.playerId === actor.playerId);
    const submittedSource = readRiftCoordinate(body?.source);
    const destination = readRiftCoordinate(body?.destination);
    if (!submittedSource || !destination) throw new Error("wilds_rift_position_invalid");
    // A cold function instance may have no ephemeral room pose yet. The
    // verified lead can enter its actual field room on the same request.
    if (!currentPresence && roomKey !== roomKeyForPosition("platform",submittedSource))
      throw new Error("wilds_rift_source_mismatch");
    const card = body?.card as PortableCardAsset;
    const lead = authorizeWildsMultiplayerCard(actor,card,body?.cardAdmission);
    if (currentPresence && (lead.assetId!==currentPresence.activeCard.assetId ||
        lead.proofDigest!==currentPresence.activeCard.proofDigest)) throw new Error("wilds_rift_lead_changed");
    if (!canTeleport(card.manifest.formId)) throw new Error("wilds_rift_lead_unavailable");
    if (!containsTeleportPoint(body?.territory,destination)) throw new Error("wilds_rift_uncharted");
    const condition = isLivingCardAsset(card) && card.manifest.history
      ? currentCreatureHistoryProjection(card).condition : emptyAdventureCondition(card.id);
    if (condition.life!=="alive" || condition.retiredAt) throw new Error("wilds_rift_lead_unavailable");
    if (!teleportLanding(destination,projectWildsTraversalCapabilities(card,condition).capabilities.includes("swim")))
      throw new Error("wilds_rift_deep_water");
    const locked = snapshot.battles.some((battle) => battle.phase === "active" && Boolean(battle.players[actor.playerId]))
      || snapshot.challenges.some((challenge) => (
        ["accepted", "active"].includes(challenge.state)
        && [challenge.challengerId, challenge.opponentId].includes(actor.playerId)
      ));
    const idempotencyKey = typeof body?.idempotencyKey === "string" ? body.idempotencyKey : "";
    const cacheKey = JSON.stringify([roomKey,actor.playerId,lead.proofDigest,idempotencyKey,riftCoordinate(submittedSource),riftCoordinate(destination)]);
    const ledger = riftLedger();
    const cached = ledger.grants.get(cacheKey);
    if (locked) throw new Error("wilds_rift_activity_locked");
    if (cached && currentPresence && worldDistance(currentPresence,cached.destination) < .000002) {
      return NextResponse.json({ ok: true, grant: cached, idempotent: true }, {
        headers: { "cache-control": "private, no-store" }
      });
    }
    if (cached) throw new Error("wilds_rift_source_mismatch");
    if (currentPresence && worldDistance(currentPresence,submittedSource) > 3 &&
        !validatePresenceMove({...currentPresence,at:currentPresence.lastSeenAt}, {...submittedSource,at:new Date().toISOString()}).ok)
      throw new Error("wilds_rift_source_mismatch");
    const source = riftCoordinate(submittedSource);
    const result = authorizeRiftTravel({
      idempotencyKey,
      source,
      destination: riftCoordinate(destination)
    }, {
      playerId: actor.playerId,
      coordinationPulse: `${snapshot.revision + 1}`,
      locked
    });
    if (!result.ok) throw new Error(result.error);
    if (!currentPresence) heartbeatWildsPresence({
      ...submittedSource, roomKey, playerId: actor.playerId, handle: actor.handle,
      style: body?.style === "male" ? "male" : "female", heading: 0, practice: actor.practice, activeCard: lead
    });
    const room = applyAuthorizedRiftPresence({
      roomKey,
      playerId: actor.playerId,
      destination: result.grant.destination,
      kaiPulse: result.grant.kaiPulse
    });
    const publication = await publishWildsRoomToReceiz(request, actor, room);
    ledger.grants.set(cacheKey, result.grant);
    if (ledger.grants.size > 512) ledger.grants.delete(ledger.grants.keys().next().value!);
    return NextResponse.json({ ok: true, grant: result.grant, idempotent: false, publication }, {
      headers: { "cache-control": "private, no-store" }
    });
  } catch (error) {
    return wildsMultiplayerError(error);
  }
}
