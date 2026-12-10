import { NextRequest, NextResponse } from "next/server";
import type { WildsPlayerVaultPayload } from "@/features/play/wilds-player-vault";
import { resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";
import { commitSignedWildzPlayerState, loadWildzPlayerState, prepareSignedWildzPlayerState, publishWildzPlayerState } from "@/lib/receiz/wildz-player-state-sync";
import { readWildzProofSessionCookie } from "@/lib/receiz/wildz-proof-session";
import { projectWildzPlayerStateResponse } from "@/lib/performance/wildz-player-state-transport";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveWildsMultiplayerActor(request, undefined, { resolveConnectProfile: false });
    const record = await loadWildzPlayerState(request, actor);
    const response = projectWildzPlayerStateResponse(record, { ifNoneMatch: request.headers.get("if-none-match") });
    const headers = { "cache-control": "private, no-store", ...(response.etag ? { etag: response.etag } : {}) };
    return response.status === 304
      ? new NextResponse(null, { status: 304, headers })
      : NextResponse.json(response.body, { headers });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wildz_player_state_unavailable";
    return NextResponse.json({ ok: false, error }, {
      status: error === "wildz_player_state_identity_required" || error === "wilds_guest_identity_required" ? 401 : 503
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { player?: WildsPlayerVaultPayload; signedPublication?: unknown };
    const wantsProof = request.headers.get("x-wildz-player-state-proof") === "1";
    let record;
    if (wantsProof || body.signedPublication !== undefined) {
      const identity = (() => {
        try { return readWildzProofSessionCookie(request); } catch { return null; }
      })();
      if (identity?.authority !== "identity-key") throw new Error("wildz_player_state_identity_required");
      const signer = { playerId: identity.profileHandle, keyId: identity.keyId };
      if (body.signedPublication !== undefined) {
        record = await commitSignedWildzPlayerState(request, signer, body.signedPublication);
      } else {
        if (!body.player) throw new Error("wildz_player_state_source_required");
        const prepared = await prepareSignedWildzPlayerState(request, signer, body.player);
        if (prepared.publication) return NextResponse.json({ publication: prepared.publication }, {
          status: 202, headers: { "cache-control": "private, no-store" }
        });
        record = prepared.record;
      }
    } else {
      const actor = await resolveWildsMultiplayerActor(request, undefined, { resolveConnectProfile: false });
      if (!body.player) throw new Error("wildz_player_state_source_required");
      record = await publishWildzPlayerState(request, actor, body.player);
    }
    const responseMode = request.headers.get("x-wildz-player-state-response");
    const response = projectWildzPlayerStateResponse(record, {
      compact: responseMode === "compact",
      receiptOnly: responseMode === "receipt",
      incomingDigest: body.player?.payloadDigest
    });
    return NextResponse.json(response.body, { headers: { "cache-control": "private, no-store",
      vary: "x-wildz-player-state-response", ...(response.etag ? { etag: response.etag } : {}) } });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wildz_player_state_sync_pending";
    const status = error.includes("identity_required") ? 401 : error === "wildz_player_state_source_conflict" ? 409
      : error.includes("invalid") || error.includes("required") ? 400 : 503;
    return NextResponse.json({ ok: false, error }, { status });
  }
}
