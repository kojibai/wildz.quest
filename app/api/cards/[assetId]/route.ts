import { type JsonObject } from "@receiz/sdk";
import { parseSignedWildzCardPublication } from "@/lib/receiz/wildz-card-publication-envelope";
import { NextRequest, NextResponse } from "next/server";
import {
  createPublicWildsCardRecord,
  parsePublicWildsCardRecord,
  createPublicWildsCardTransportRecord,
  parsePublicCardParam
} from "@/features/play/public-card-registry";
import { verifyAnyWildsCard, type PortableCardAsset } from "@/features/play/portable-card";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { resolvePublicWildsCardRecord, resolveProfileDisplayRevision } from "@/lib/receiz/wildz-public-card-resolver";
import { resolveWildzCookieActor } from "@/lib/receiz/wildz-cookie-actor";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requestOrigin(_request: NextRequest) {
  return WILDZ_PRODUCT.origin;
}

function publicationSucceeded(value: unknown) {
  return isRecord(value)
    && value.ok !== false
    && (value.ok === true || typeof value.appendAnchorId === "string" || isRecord(value.knownHead));
}

function publicCardError(cause: unknown) {
  const error = cause instanceof Error ? cause.message : "wildz_public_card_failed";
  if (error === "unauthorized" || error === "receiz_authority_required") {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (error === "wildz_public_projection_conflict" || error === "wildz_public_revision_conflict") {
    return NextResponse.json({ ok: false, error }, { status: 409 });
  }
  if (error.includes("publish") || error.includes("unconfirmed") || error.includes("unavailable")) {
    return NextResponse.json({ ok: false, error }, { status: 503 });
  }
  return NextResponse.json({ ok: false, error }, { status: 400 });
}

export async function POST(request: NextRequest, context: { params: Promise<{ assetId: string }> }) {
  try {
    const { assetId: rawAssetId } = await context.params;
    const { assetId } = parsePublicCardParam(rawAssetId);
    const body = await request.json().catch(() => null) as { asset?: PortableCardAsset; signedPublication?: unknown } | null;
    const signedRecord = body?.signedPublication && isRecord(body.signedPublication)
      ? parsePublicWildsCardRecord(body.signedPublication.storeStateRecord) : null;
    const submittedAsset = signedRecord?.asset ?? body?.asset;
    if (!submittedAsset || !isRecord(submittedAsset)) {
      throw new Error("wildz_public_card_request_invalid");
    }
    const asset = submittedAsset as PortableCardAsset;
    if (asset.id !== assetId || !verifyAnyWildsCard(asset).ok) {
      throw new Error("wildz_public_card_verification_failed");
    }

    if (body?.signedPublication) {
      const { record, signed } = parseSignedWildzCardPublication(body.signedPublication, asset);
      const result = await createReceizCommerceAdapter().client.publicStore.publishSigned(signed, {
        idempotencyKey: `${record.sourceUrl.includes("/u/") ? `wildz-vault-card:${signed.merchantReceizId}` : "wildz-card"}:${asset.id}:${asset.proof.digest}`
      });
      if (result.ok !== true || !result.appendAnchorId || result.knownHead?.appendAnchorId !== result.appendAnchorId) {
        throw new Error("wildz_public_card_publication_unconfirmed");
      }
      return NextResponse.json({ ok: true, record }, { status: 201, headers: { "cache-control": "no-store" } });
    }
    const actor = await resolveWildzCookieActor(request).catch(() => null);
    if (actor?.accessToken && !sameWildzPlayerCoordinate(actor.actorId, asset.manifest.ownerReceizId)) {
      throw new Error("receiz_authority_required");
    }
    if (!actor?.accessToken && !process.env.RECEIZ_CONNECT_ACCESS_TOKEN) throw new Error("receiz_authority_required");
    const adapter = createReceizCommerceAdapter(actor?.accessToken ? { accessToken: actor.accessToken } : undefined);
    const occurredAt = new Date().toISOString();
    const record = createPublicWildsCardRecord(asset, requestOrigin(request), occurredAt);
    const transportRecord = createPublicWildsCardTransportRecord(record);
    const ownerCoordinate = parseWildzPlayerCoordinate(record.asset.manifest.ownerReceizId);
    if (!ownerCoordinate) throw new Error("wildz_public_card_owner_mismatch");
    const base = {
      tenantHost: WILDZ_PRODUCT.domain,
      merchantReceizId: ownerCoordinate.profileHandle,
      title: `${asset.manifest.name} living card`,
      sourceUrl: record.sourceUrl,
      namespace: `wildz-card:${record.assetId}`,
      projectionState: "published",
      platform: WILDZ_PRODUCT.name
    } as const;
    const publishOptions = { idempotencyKey: `wildz-card:${asset.id}:${asset.proof.digest}` };
    const result = await adapter.publishPublicStore({
      ...base,
      state: transportRecord as unknown as JsonObject
    }, publishOptions);
    if (!publicationSucceeded(result)) {
      throw new Error(isRecord(result) && typeof result.error === "string"
        ? result.error
        : "wildz_public_card_publication_failed");
    }
    return NextResponse.json({ ok: true, record }, {
      status: 201,
      headers: { "cache-control": "no-store" }
    });
  } catch (cause) {
    return publicCardError(cause);
  }
}
export async function GET(request: NextRequest, context: { params: Promise<{ assetId: string }> }) {
  try {
    const { assetId: rawAssetId } = await context.params;
    const { assetId } = parsePublicCardParam(rawAssetId);
    const expectedDigest = request.nextUrl.searchParams.get("digest");
    if (expectedDigest !== null && !/^sha256:[a-f0-9]{64}$/.test(expectedDigest)) {
      return NextResponse.json({ ok: false, error: "wildz_public_card_digest_invalid" }, { status: 400, headers: { "cache-control": "no-store" } });
    }
    const profile = request.nextUrl.searchParams.get("profile") ?? undefined;
    const record = await resolvePublicWildsCardRecord(assetId, requestOrigin(request), profile);
    // A gallery refresh may need an earlier exact display revision. Never
    // answer a registration or standalone read with this historical view.
    const view = request.nextUrl.searchParams.get("view");
    if (profile && expectedDigest && (view === "profile" || view === "market") &&
        record?.asset.proof.digest !== expectedDigest) {
      const display = await resolveProfileDisplayRevision(profile, assetId, expectedDigest, record?.asset);
      if (display) return NextResponse.json({
        ok: true, record: createPublicWildsCardRecord(display.asset, requestOrigin(request), display.publishedAt)
      }, { headers: { "cache-control": "no-store" } });
    }
    if (!record) {
      return NextResponse.json({ ok: false, error: "wildz_public_card_not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
    }
    if (expectedDigest !== null && record.asset.proof.digest !== expectedDigest) {
      // A newer public front is artwork only. Keep the conflict status and
      // never return a different card as the requested revision.
      if (view === "market" && profile) {
        // Keep the exact read a conflict. The complete public record carries
        // its own proof and ownership evidence for a separate display read.
        if (request.nextUrl.searchParams.get("revision") === "complete") {
          return NextResponse.json({ ok: false, error: "wildz_public_card_revision_changed",
            assetId, currentDigest: record.asset.proof.digest, currentRecord: record },
            { status: 409, headers: { "cache-control": "no-store" } });
        }
        const { renderWildsCardSvg } = await import("@/features/play/card-svg");
        return NextResponse.json({ ok: false, error: "wildz_public_card_revision_changed",
          assetId, currentDigest: record.asset.proof.digest, artwork: renderWildsCardSvg(record.asset) },
          { status: 409, headers: { "cache-control": "no-store" } });
      }
      return NextResponse.json({ ok: false, error: "wildz_public_card_revision_changed" }, { status: 409, headers: { "cache-control": "no-store" } });
    }
    return NextResponse.json({ ok: true, record }, {
      headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" }
    });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wildz_public_card_recovery_failed";
    const status = error === "wildz_public_card_id_invalid" ? 400 : 503;
    return NextResponse.json({ ok: false, error }, { status });
  }
}
