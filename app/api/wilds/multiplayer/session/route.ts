import {validFieldHint} from "@/features/wardrobe/field-look";
import {readWorldPoint} from "@/features/play/wilds-world-frame";
import { NextRequest, NextResponse } from "next/server";
import { heartbeatWildsPresence, walkingSnapshot } from "@/features/play/multiplayer-ledger";
import { walkingPartyForHeartbeat, authorizeWildsMultiplayerHeartbeatCard, authorizeWildsRoamingPresence, hydrateWildsRoomFromReceiz, parseWildsRoomKey, publishWildsPresenceToReceiz, resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";
import { wildsMultiplayerError } from "@/lib/receiz/wilds-multiplayer-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const receivedAt = new Date().toISOString();
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    const roomKey = parseWildsRoomKey(body?.roomKey);
    const actor = await resolveWildsMultiplayerActor(request, body?.guestId, { resolveConnectProfile: false });
    const style = body?.style === "male" ? "male" : body?.style === "female" ? "female" : null;
    if (!style) throw new Error("wilds_avatar_style_invalid");
    const x = Number(body?.x);
    const z = Number(body?.z);
    const point = readWorldPoint({x,z,origin:body?.origin});
    if (!point) throw new Error("wilds_presence_position_invalid");
    const heading = Number(body?.heading ?? 0);
    const activeCard = authorizeWildsMultiplayerHeartbeatCard(
      actor,
      body?.card,
      body?.cardAdmission,
      body?.cardRef
    );
    const walkingParty = walkingPartyForHeartbeat(actor, activeCard, body);
    const roamingCreatures = authorizeWildsRoamingPresence(actor, body?.roamingCreatures);
    await hydrateWildsRoomFromReceiz(request, roomKey);
    // Slow room recovery must not give an old pose a new timestamp.
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    const result = heartbeatWildsPresence({
      now: receivedAt,
      roomKey,
      playerId: actor.playerId,
      handle: actor.handle,
      style,
      ...point,
      heading,
      practice: actor.practice,
      play: body?.play,
      buildNotice: request.headers.get("x-wildz-activity") ?? undefined,
      activeCard,
      outfitHint: !actor.practice && validFieldHint(body?.outfitHint) ? body.outfitHint : undefined,
      walkingParty,
      roamingCreatures
    });
    const publication = await publishWildsPresenceToReceiz(request, actor, result.snapshot);
    return NextResponse.json({
      ok: true,
      actor: { playerId: actor.playerId, handle: actor.handle, practice: actor.practice },
      self: result.self,
      snapshot: request.headers.get("x-wildz-view") === "field"
        ? walkingSnapshot(result.snapshot, result.self, new URLSearchParams(request.headers.get("x-wildz-keep") ?? "").getAll("keep").slice(0,16))
        : result.snapshot,
      publication
    });
  } catch (error) {
    // A compact heartbeat can reach a different server instance or follow a
    // verified session change. The client resends the complete cards on a miss.
    if (body?.cardRef && !body.card && error instanceof Error
      && (error.message === "wilds_multiplayer_card_required" || error.message === "wilds_roaming_card_required")) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    return wildsMultiplayerError(error);
  }
}
