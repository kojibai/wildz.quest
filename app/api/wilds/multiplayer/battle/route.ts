import { fieldFeed, notifyField } from "@/features/play/field-feed-server";
import { isFlank } from "@/features/play/wilds-footwork";
import { after, NextRequest, NextResponse } from "next/server";
import { advanceFieldDuel, fieldDuelView, hasFieldDuel, submitWildsBattleIntent } from "@/features/play/multiplayer-ledger";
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
  if (intent.type === "dodge" && isFlank(intent.direction)) return { type:"dodge", direction:intent.direction };
  if (intent.type === "ability" && (intent.slot === 0 || intent.slot === 1)) {
    if (intent.flank === undefined) return {type:"ability",slot:intent.slot};
    if (isFlank(intent.flank)) return {type:"ability",slot:intent.slot,flank:intent.flank};
  }
  throw new Error("wilds_pvp_intent_invalid");
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    const roomKey = parseWildsRoomKey(body?.roomKey);
    if ((body?.packet || body?.watch===true) && typeof body.battleId==="string") {
      const actor=await resolveWildsMultiplayerActor(request,body.guestId,{resolveConnectProfile:false});
      if(!hasFieldDuel(roomKey,body.battleId)) await hydrateWildsRoomFromReceiz(request,roomKey);
      if(body.watch===true){
        const initial=fieldDuelView(roomKey,body.battleId,actor.playerId);
        return new Response(fieldFeed(roomKey,body.battleId,initial,request.signal),{
          headers:{"content-type":"application/x-ndjson","cache-control":"private, no-store, no-transform","X-Accel-Buffering":"no"}
        });
      }
      const result=advanceFieldDuel(roomKey,body.battleId,actor.playerId,body.packet as import("@/features/play/field-duel-simulation").DuelPacket);
      const snapshot=result.snapshot;
      notifyField(roomKey,body.battleId,{live:result.battle.live,snapshot:result.changed || result.battle.phase==="settled"?snapshot:null});
      if(snapshot && result.changed && !actor.practice) after(async()=>{
        const publisher=await resolveWildsMultiplayerActor(request,body.guestId);
        if(publisher.playerId===actor.playerId) await publishWildsRoomToReceiz(request,publisher,snapshot);
      });
      return NextResponse.json({ok:true,live:result.battle.live,snapshot});
    }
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
    if(result.battle.live)notifyField(roomKey,battleId,{live:result.battle.live,snapshot:result.snapshot});
    // The ledger already accepted this exact turn. Keep the projection
    // alive through response completion without reporting remote success.
    if (!actor.practice) after(async () => {
      await publishWildsRoomToReceiz(request, actor, result.snapshot);
    });
    const publication = {published:false, mode:actor.practice ? "local_practice" : "receiz_recovery_pending"};
    return NextResponse.json({ ok: true, ...result, publication });
  } catch (error) {
    return wildsMultiplayerError(error);
  }
}
