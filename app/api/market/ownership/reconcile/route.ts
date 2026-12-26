import { NextRequest, NextResponse } from "next/server";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { createReceizClient } from "@receiz/sdk";
import { resolveWildzCookieActor, resolveWildzGameplayCookieActor } from "@/lib/receiz/wildz-cookie-actor";
import {
  requestedWildzNativeOwnershipRecords,
  parseWildzOwnershipReconcileRequest,
  WILDZ_OWNERSHIP_SYNC_NAMESPACE
} from "@/lib/receiz/wildz-ownership-reconcile";
import { marketRouteError } from "@/lib/receiz/wildz-market-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const restore = request.headers.get("x-wildz-ownership-view") === "restore";
    const actor = await (restore ? resolveWildzGameplayCookieActor : resolveWildzCookieActor)(request);
    const assetIds = parseWildzOwnershipReconcileRequest(await request.json().catch(() => null));
    if (restore) {
      const {readWildzGalleryContinuity, gallerySourcesForRestore} = await import("@/lib/receiz/wildz-gallery-continuity");
      const sdk = createReceizClient({baseUrl:process.env.RECEIZ_BASE_URL ?? "https://receiz.com"});
      const directory = await readWildzGalleryContinuity(sdk,{assetIds});
      return json(gallerySourcesForRestore(directory, actor.actorId, assetIds));
    }
    const adapter = createReceizCommerceAdapter({ accessToken: actor.accessToken });
    const projection = await adapter.client.appState.resolve({
      namespace: WILDZ_OWNERSHIP_SYNC_NAMESPACE
    });
    if (projection.ok !== true || !Array.isArray(projection.records) || projection.records.length > 100_000) {
      return json({ status: "ownership_sync_unavailable", lostAssetIds: [] }, 503);
    }
    return json({
      status: "ready",
      ownershipClaims: requestedWildzNativeOwnershipRecords(projection.records, assetIds),
      lostAssetIds: []
    });
  } catch (cause) {
    const failure = marketRouteError(cause, "wildz_ownership_reconcile_unavailable");
    return json(failure.body, failure.status);
  }
}
