import { canSeparatePlayer, LOGIN_ROWS, loginStream } from "@/lib/performance/wildz-login-rows";
import { prepareUploadRun } from "@/lib/receiz/wildz-player-state-segments";
import { gunzipSync } from "node:zlib";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { PLAYER_STATE_MAX_BYTES, PLAYER_STATE_PUBLIC_BYTES, publishPlayerStatePart } from "@/lib/receiz/wildz-player-state-parts";
import { NextRequest, NextResponse } from "next/server";
import type { WildsPlayerVaultPayload } from "@/features/play/wilds-player-vault";
import { resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";
import { commitSignedWildzPlayerState, wildzPlayerStateSourceUrl, loadWildzPlayerState, prepareSignedWildzPlayerState, publishWildzPlayerState } from "@/lib/receiz/wildz-player-state-sync";
import { readWildzProofSessionCookie } from "@/lib/receiz/wildz-proof-session";
import { projectWildzPlayerStateResponse } from "@/lib/performance/wildz-player-state-transport";

export const dynamic = "force-dynamic";

function stateResponse(data: unknown, init: ResponseInit) {
  const json = JSON.stringify(data);
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  return new NextResponse(json.length < 1024 * 1024 ? json : new Blob([json]).stream(), { ...init, headers });
}

async function readUpload(request: NextRequest, maxOutputLength: number) {
  if (request.headers.get("content-type") !== "application/gzip") return request.json();
  try {
    const bytes = gunzipSync(await request.arrayBuffer(), { maxOutputLength });
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ERR_BUFFER_TOO_LARGE")
      throw Error("wildz_player_state_too_large");
    throw Error("wildz_player_state_upload_invalid");
  }
}

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveWildsMultiplayerActor(request, undefined, { resolveConnectProfile: false });
    const record = await loadWildzPlayerState(request, actor);
    // Login needs only the original. Do not download a second merged copy
    // of a large Vault or an unsigned legacy projection on a phone.
    if (request.headers.get("x-wildz-player-state-response") === "resume") {
      const source = record?.binding ? { playerId:record.playerId, binding:record.binding,
        player:record.boundPlayer ?? record.player } : null;
      if (source && request.headers.get("accept") === LOGIN_ROWS && canSeparatePlayer(source.player)) {
        return new NextResponse(loginStream(source), {headers:{"cache-control":"private, no-store","content-type":LOGIN_ROWS}});
      }
      return stateResponse({ok:true,record:source}, {headers:{"cache-control":"private, no-store"}});
    }
    const response = projectWildzPlayerStateResponse(record, { ifNoneMatch: request.headers.get("if-none-match") });
    const headers = { "cache-control": "private, no-store", ...(response.etag ? { etag: response.etag } : {}) };
    return response.status === 304
      ? new NextResponse(null, { status: 304, headers })
      : stateResponse(response.body, { headers });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wildz_player_state_unavailable";
    return NextResponse.json({ ok: false, error }, {
      status: error === "wildz_player_state_identity_required" || error === "wilds_guest_identity_required" ? 401 : 503
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const wantsProof = request.headers.get("x-wildz-player-state-proof") === "1";
    const identity = (() => {
      try { return readWildzProofSessionCookie(request); } catch { return null; }
    })();
    const limit = wantsProof && identity?.authority === "identity-key" ? PLAYER_STATE_MAX_BYTES : PLAYER_STATE_PUBLIC_BYTES;
    const body = await readUpload(request, limit) as { run?: unknown; index?: unknown; segments?: unknown; part?: string; player?: WildsPlayerVaultPayload; binding?: import("@/lib/receiz/wildz-identity-binding").WildzIdentityBinding; signedPublication?: unknown };
    let record;
    if (wantsProof || body.signedPublication !== undefined) {
      if (identity?.authority !== "identity-key") throw new Error("wildz_player_state_identity_required");
      const signer = { playerId: identity.profileHandle, keyId: identity.keyId };
      if (body.signedPublication !== undefined) {
        if (body.part !== undefined) {
          if (typeof body.part !== "string") throw Error("wildz_player_state_part_invalid");
          await publishPlayerStatePart(createReceizCommerceAdapter(), wildzPlayerStateSourceUrl(request, signer.playerId),
            signer.playerId, signer.keyId, body.part, body.signedPublication);
          return NextResponse.json({ ok: true, part: body.part }, { headers: { "cache-control": "private, no-store" } });
        }
        record = await commitSignedWildzPlayerState(request, signer, body.signedPublication);
      } else {
        if (body.run !== undefined) {
          const run = await prepareUploadRun(body.run, body.index, wildzPlayerStateSourceUrl(request, signer.playerId), signer);
          return stateResponse(run, { status: 202, headers: { "cache-control": "private, no-store" } });
        }
        const prepared = await prepareSignedWildzPlayerState(request, signer, body.player, undefined, body.segments, body.binding);
        if (prepared.publication) return stateResponse({ publication: prepared.publication, parts: prepared.parts }, {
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
    return stateResponse(response.body, { headers: { "cache-control": "private, no-store",
      vary: "x-wildz-player-state-response", ...(response.etag ? { etag: response.etag } : {}) } });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wildz_player_state_sync_pending";
    const status = error === "wildz_player_state_too_large" ? 413 : error.includes("identity_required") ? 401 : error === "wildz_player_state_source_conflict" ? 409
      : error.includes("invalid") || error.includes("required") ? 400 : 503;
    return NextResponse.json({ ok: false, error }, { status });
  }
}
