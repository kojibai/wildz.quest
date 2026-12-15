import { NextRequest, NextResponse } from "next/server";
import { submitWildsBattleIntent } from "@/features/play/multiplayer-ledger";
import type { PvpIntent } from "@/features/play/pvp-battle-engine";
import { hydrateWildsRoomFromReceiz, parseWildsRoomKey, publishWildsRoomToReceiz, resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";
import { wildsMultiplayerError } from "@/lib/receiz/wilds-multiplayer-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseIntent(value: unknown): PvpIntent | {type:"concede"} {
  if (!value || typeof value !== "object") throw new Error("wilds_pvp_intent_invalid");
  const intent = value as Record<string, unknown>;
  if (intent.type === "concede") return { type:"concede" };
  if (intent.type === "guard") return { type: "guard" };
  if (intent.type === "ability" && (intent.slot === 0 || intent.slot === 1)) return { type: "ability", slot: intent.slot };
  throw new Error("wilds_pvp_intent_invalid");
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    const roomKey = parseWildsRoomKey(body?.roomKey);
    const actor = await resolveWildsMultiplayerActor(request, body?.guestId);
    await hydrateWildsRoomFromReceiz(request, roomKey);
    const battleId = typeof body?.battleId === "string" ? body.battleId : "";
    const intentId = typeof body?.intentId === "string" && body.intentId.length <= 160 ? body.intentId : "";
    if (!battleId || !intentId) throw new Error("wilds_pvp_request_invalid");
    // Old PWAs included the turn in the intent ID.
    const prefix = actor.playerId + ":" + battleId + ":";
    const legacyTurn = intentId.startsWith(prefix) ? intentId.slice(prefix.length).split(":")[0] : "";
    const expectedTurn = body?.expectedTurn ?? (/^[1-9]\d*$/.test(legacyTurn) ? Number(legacyTurn) : null);
    if (typeof expectedTurn !== "number" || !Number.isSafeInteger(expectedTurn)) throw new Error("wilds_pvp_turn_required");
    const result = submitWildsBattleIntent({ roomKey, expectedTurn, actorId: actor.playerId, battleId, intent: parseIntent(body?.intent), intentId });
    const publication = await publishWildsRoomToReceiz(request, actor, result.snapshot);
    return NextResponse.json({ ok: true, ...result, publication });
  } catch (error) {
    return wildsMultiplayerError(error);
  }
}
