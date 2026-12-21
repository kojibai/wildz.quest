import { after, NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import {
  canonicalWildzHandle,
  sanitizePublicWildzProfile
} from "@/features/profile/public-profile";
import { verifyAnyWildsCard } from "@/features/play/portable-card";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { resolveWildzCookieActor } from "@/lib/receiz/wildz-cookie-actor";
import { createReceizWildzPublicRepository } from "@/lib/receiz/wildz-public-repository";
import {
  loadVerifiedWildzPublicOwnershipAuthority,
  requireCurrentWildzPublicOwner
} from "@/lib/receiz/wildz-public-ownership";
import { publishPublicWildzProfile, resolvePublicWildzProfileRecord } from "@/lib/receiz/wildz-profile-adapter";
import { parseSignedWildzProfilePublication } from "@/lib/receiz/wildz-profile-publication-envelope";
import type { PublicWildzProfileRecord } from "@/lib/receiz/wildz-profile-record";
import {parseSignedWildzMarketCollection} from '@/lib/receiz/wildz-market-collection';
import { resolveSdkPublicWildzCard } from "@/lib/receiz/wildz-market-public-card";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { canonicalWildzProfilePath, publicWildzProfilePath } from "@/features/profile/public-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200, publicProjection = false) {
  return NextResponse.json(body, {
    status,
    headers: {
      // This same endpoint confirms newly published Vault revisions. A stale
      // shared response must not keep an older gallery visible after a capture.
      "cache-control": "no-store",
      ...(publicProjection ? { "x-wildz-public-projection": "sanitized" } : {})
    }
  });
}

function profileError(cause: unknown) {
  const error = cause instanceof Error ? cause.message : "wildz_public_profile_invalid";
  if (error === "unauthorized" || error === "receiz_identity_key_required" || error === "receiz_authority_required") return json({ ok: false, error }, 401);
  if (error === "receiz_profile_required"
    || error === "wildz_public_profile_owner_mismatch"
    || error === "wildz_public_profile_card_not_owned"
    || error === "wildz_public_profile_card_unverified") return json({ ok: false, error }, 403);
  if (error.includes("conflict")) return json({ ok: false, error }, 409);
  if (error.includes("publish") || error.includes("unconfirmed") || error.includes("unavailable")) {
    return json({ ok: false, error }, 503);
  }
  return json({ ok: false, error }, 400);
}

function prepareAfterResponse(record: PublicWildzProfileRecord) {
  after(async () => {
    const { prepareDeliveredWildzProfilePage } = await import("@/lib/receiz/wildz-profile-page-server");
    await prepareDeliveredWildzProfilePage(record);
  });
}

export async function GET(_request: NextRequest, context: { params: Promise<{ handle: string }> }) {
  try {
    const { handle } = await context.params;
    const username = canonicalWildzHandle(handle);
    const repository = createReceizWildzPublicRepository({ adapter: createReceizCommerceAdapter() });
    const record = await resolvePublicWildzProfileRecord(username);
    if(_request.nextUrl?.searchParams.get("view")==="outfit"){
      if(!record)return json({ok:false},404);
      const {username,explorer}=record.profile;
      return json({ok:true,profile:{username,explorer}},200,true);
    }
    const profile = record?.profile
      ?? (await repository.load()).state.profiles[username.toLowerCase()] ?? null;
    // The confirmation read already has the public profile. Warm the same
    // tagged page after responding, even when a large Vault travels by
    // reference. Only the first visible row can trigger separate card reads.
    if (record) prepareAfterResponse(record);
    if (!profile) return json({ ok: false, error: "wildz_public_profile_not_found" }, 404);
    // Older large galleries marked delivery complete even with only references.
    // Let an updated owner refresh them once without triggering older clients.
    const previewMissing = record?.vaultDeliveryVersion === 1 && profile.vault.length > 0 &&
      !record.vaultPacket && !record.vaultCards && record.vaultPreview === undefined;
    return json({ ok: true, profile, deliveryVersion: record?.vaultDeliveryVersion ?? (record?.vaultPacket || !profile.vault.length ? 1 : 0),
      ...(previewMissing ? { previewMissing: true } : {}) }, 200, true);
  } catch (cause) {
    return profileError(cause);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ handle: string }> }) {
  try {
    const { handle } = await context.params;
    const requestedHandle = canonicalWildzHandle(handle);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("wildz_public_profile_invalid");
    const profile = sanitizePublicWildzProfile(body.signedPublication ? body.profile : body);
    if (profile.username !== requestedHandle) throw new Error("wildz_public_profile_owner_mismatch");
    const signed = body.signedPublication ? parseSignedWildzProfilePublication(body.signedPublication, profile) : null;
    const collection = body.marketCollectionPublication && signed ? parseSignedWildzMarketCollection(body.marketCollectionPublication,signed.record) : null;
    const actor = signed ? null : await resolveWildzCookieActor(request);
    // A proof session identifies the player but does not supply a registry write token.
    // Let a matching local Identity Seal sign, including after switching Connect accounts.
    if (!signed && (!actor?.accessToken || requestedHandle !== canonicalWildzHandle(actor.actorId))) {
      throw new Error("receiz_authority_required");
    }
    const actorId = requestedHandle.slice(1);
    const adapter = createReceizCommerceAdapter(actor?.accessToken ? {accessToken: actor.accessToken} : undefined);
    // The registry authenticates the owner's signed gallery declaration. Its
    // bounded card references are display data, never native card or ownership
    // admission. Full card proofs publish separately and must not gate a profile.
    // Legacy unsigned callers still require public card/ownership validation.
    const sourceCollection = signed !== null;
    const requestedCardIds = new Set<string>();
    for (const requested of profile.vault) {
      if (requestedCardIds.has(requested.id)) throw new Error("wildz_public_profile_card_unverified");
      requestedCardIds.add(requested.id);
    }
    // Bound network concurrency without serializing up to 120 independent public reads.
    if (!sourceCollection) {
      const ownershipAuthority = await loadVerifiedWildzPublicOwnershipAuthority(adapter);
      for (let offset = 0; offset < profile.vault.length; offset += 6) {
        await Promise.all(profile.vault.slice(offset, offset + 6).map(async requested => {
          const card = await resolveSdkPublicWildzCard(requested.id, {adapter, requestOrigin: WILDZ_PRODUCT.origin});
          if (!card || !verifyAnyWildsCard(card).ok || card.proof.digest !== requested.proofDigest) {
            throw new Error("wildz_public_profile_card_unverified");
          }
          requireCurrentWildzPublicOwner(ownershipAuthority, card, actorId, "wildz_public_profile_card_not_owned");
        }));
      }
    }

    if (signed) {
      // Keep signed writes on the same configured subject rail as reads and
      // delegated writes; a default client can target a different registry.
      const result = await adapter.client.publicStore.publishSigned(signed.signed, {
        idempotencyKey: `wildz-profile:${requestedHandle.slice(1)}:${signed.record.publishedAt}`
      });
      if (result.ok !== true || !result.appendAnchorId || result.knownHead?.appendAnchorId !== result.appendAnchorId) {
        throw new Error("wildz_public_profile_publication_unconfirmed");
      }
    } else {
      await publishPublicWildzProfile(profile as unknown as Record<string, unknown>, {
        adapter, merchantReceizId: actor!.profileHandle,
        sourceUrl: `${WILDZ_PRODUCT.origin}${canonicalWildzProfilePath(requestedHandle)}`
      });
    }
    let collectionPublished=false;
    if(collection)try{
      const result=await adapter.client.publicStore.publishSigned(collection,{idempotencyKey:`wildz-collection:${requestedHandle.slice(1)}:${signed!.record.publishedAt}`});
      collectionPublished=result.ok===true&&!!result.appendAnchorId&&result.knownHead?.appendAnchorId===result.appendAnchorId;
    }catch{/* Profile is published; the independent collection directory can retry. */}
    revalidateTag(`wildz-profile-page:${requestedHandle}`);
    for (const path of new Set([canonicalWildzProfilePath(requestedHandle), publicWildzProfilePath(requestedHandle)])) {
      revalidatePath(path);
    }
    // Prepare the accepted signed projection for the next visitor, even for
    // handles created after deployment. The client's public readback still
    // independently confirms delivery. Never warm from an unsigned request.
    if (signed) prepareAfterResponse(signed.record);
    return json({ ok: true, published: true, profile, ...(collection?{collectionPublished}:{}) }, 201);
  } catch (cause) {
    return profileError(cause);
  }
}
