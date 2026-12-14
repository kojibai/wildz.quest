import assert from "node:assert/strict";
import {test} from "node:test";
import {createReceizIdIdentity} from "@receiz/sdk";
import {sanitizePublicWildzProfile} from "../src/features/profile/public-profile";
import {parseSignedWildzProfilePublication} from "../src/lib/receiz/wildz-profile-publication-envelope";
import {publishWildzProfileWithIdentityProof} from "../src/lib/receiz/wildz-profile-identity-publication";
import type {WildzIdentityRepository, WildzIdentitySession} from "../src/lib/receiz/wildz-identity-repository";

test("the profile and Market sign the same five equipped pieces and an intentional return to the original look", async () => {
  const { generateIdentityBoundWildzCharacter } = await import("../src/features/identity/wildz-genesis");
  const { categories, piece } = await import("../src/features/wardrobe/styles");
  const { parseSignedWildzMarketCollection } = await import("../src/lib/receiz/wildz-market-collection");
  const { keyFile } = await createReceizIdIdentity({ username: "style_keeper", displayName: "Keeper" });
  const session: WildzIdentitySession = {
    schema: "receiz.wildz.identity_session.v1", keyId: keyFile.keyId, createdAt: keyFile.issuedAt,
    actorId: "style_keeper", username: "style_keeper", displayName: "Keeper",
    portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "offline"
  };
  const repository: Pick<WildzIdentityRepository, "active" | "withKeyFile"> = {
    active: async () => session, withKeyFile: async (_id, op) => op(keyFile)
  };
  const explorer = generateIdentityBoundWildzCharacter(session);
  for (const look of [Object.fromEntries(categories.map(slot => [slot, piece(explorer.digest, slot, 1)])), {}]) {
    const profile = sanitizePublicWildzProfile({ username: session.username, explorer: { ...explorer, look } });
    const fetcher = (async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      const { record } = parseSignedWildzProfilePublication(body.signedPublication, profile);
      parseSignedWildzMarketCollection(body.marketCollectionPublication, record);
      assert.deepEqual(record.profile.explorer?.look, look);
      assert.equal("identityRef" in record.profile.explorer!, false);
      return Response.json({ ok: true, profile: record.profile, collectionPublished: true });
    }) as typeof fetch;
    await publishWildzProfileWithIdentityProof(profile, { repository, fetcher, assets: [], publishMarketCollection: true });
  }
});

test("profile relay carries a valid local signature constrained to the exact public profile", async () => {
  const identity = await createReceizIdIdentity({username:"signed_profile",displayName:"Signed Profile"});
  const session: WildzIdentitySession = {schema:"receiz.wildz.identity_session.v1",keyId:identity.keyFile.keyId,actorId:"signed_profile",username:"signed_profile",displayName:"Signed Profile",portableStateStatus:"verified",localAuthority:"verified",remoteStatus:"connected"};
  const repository: Pick<WildzIdentityRepository,"active"|"withKeyFile"> = {active:async()=>session,withKeyFile:async(_id,op)=>op(identity.keyFile)};
  const profile = sanitizePublicWildzProfile({username:"@signed_profile",displayName:"Signed Profile",vault:[{id:"wilds:123e00f59899025a366d578f",name:"Companion",proofDigest:"proof",visibility:"public"}]});
  let requests = 0;
  const fetcher = (async (url, init) => {
    requests++;
    assert.equal(url,"/api/profiles/signed_profile");
    const raw = String(init?.body);
    assert.doesNotMatch(raw, /"keyFile"|"privateKeyPkcs8B64u"|"passphrase"/);
    const body = JSON.parse(raw);
    const admitted = parseSignedWildzProfilePublication(body.signedPublication, profile);
    const proof = body.signedPublication.identityProof;
    const publicKey = await crypto.subtle.importKey("raw",Buffer.from(proof.publicKeyRawB64u,"base64url"),{name:"Ed25519"},false,["verify"]);
    assert.equal(await crypto.subtle.verify("Ed25519",publicKey,Buffer.from(proof.signatureB64Url,"base64url"),Buffer.from(proof.challengeB64Url,"base64url")),true);
    for (const mutate of [
      (value: typeof body.signedPublication) => { value.feed.records[0].namespace = "unrelated"; },
      (value: typeof body.signedPublication) => { value.merchantReceizId = "other"; },
      (value: typeof body.signedPublication) => { value.storeStateRecord.profile.displayName = "Changed"; },
      (value: typeof body.signedPublication) => { value.feed.records.push(value.feed.records[0]); }
    ]) {
      const changed = structuredClone(body.signedPublication); mutate(changed);
      assert.throws(()=>parseSignedWildzProfilePublication(changed,profile),/signed_publication_invalid/);
    }
    return Response.json({ok:true,profile:admitted.record.profile},{status:201});
  }) as typeof fetch;
  assert.deepEqual(await publishWildzProfileWithIdentityProof(profile,{repository,fetcher}),profile);
  await assert.rejects(publishWildzProfileWithIdentityProof({...profile,username:"@other"},{repository,fetcher}),/owner_mismatch/);
  assert.equal(requests,1);
});

test("an original seal can publish its aligned canonical profile without rewriting the seal", async () => {
  const identity = await createReceizIdIdentity({ username: "original_handle", displayName: "Original" });
  const session: WildzIdentitySession = { schema: "receiz.wildz.identity_session.v1", keyId: identity.keyFile.keyId, actorId: "canonical_handle", username: "canonical_handle", displayName: "Canonical", portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "connected" };
  const repository: Pick<WildzIdentityRepository, "active" | "withKeyFile"> = { active: async () => session, withKeyFile: async (_id, op) => op(identity.keyFile) };
  const profile = sanitizePublicWildzProfile({ username: "@canonical_handle", displayName: "Canonical", vault: [] });
  const fetcher = (async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    const signed = parseSignedWildzProfilePublication(body.signedPublication, profile);
    assert.equal(body.signedPublication.identityProof.keyId, session.keyId);
    return Response.json({ ok: true, profile: signed.record.profile });
  }) as typeof fetch;
  assert.deepEqual(await publishWildzProfileWithIdentityProof(profile, { repository, fetcher }), profile);
  assert.equal(identity.keyFile.owner.username, "original_handle");
  session.remoteStatus = "unknown";
  await assert.rejects(publishWildzProfileWithIdentityProof(profile, { repository, fetcher }), /owner_mismatch/);
});

test("signed collection carries verified card references without repeating proof histories", async () => {
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const identity = await createReceizIdIdentity({ username: "new_keeper", displayName: "Keeper" });
  const session = { schema: "receiz.wildz.identity_session.v1", keyId: identity.keyFile.keyId, actorId: "new_keeper", username: "new_keeper", portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "connected" } as WildzIdentitySession;
  const repository: Pick<WildzIdentityRepository, "active" | "withKeyFile"> = { active: async () => session, withKeyFile: async (_id, op) => op(identity.keyFile) };
  const asset = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "previous_keeper", encounterId: "signed-upload-profile", capturedAt: "2026-09-13T12:00:00.000Z" });
  const profile = sanitizePublicWildzProfile({ username: "@new_keeper", displayName: "Keeper", vault: [{ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" }] });
  let requests = 0;
  const fetcher = (async (_url, init) => {
    requests++;
    const raw = String(init?.body);
    assert.doesNotMatch(raw, /privateKeyPkcs8|passphrase|keyFile/);
    const body = JSON.parse(raw);
    const admitted = parseSignedWildzProfilePublication(body.signedPublication, profile);
    assert.equal(admitted.record.vaultCards, undefined);
    assert.ok("vaultPacket" in admitted.record, "one compact delivery preserves the verified public collection");
    assert.equal(admitted.record.profile.vault[0]!.proofDigest, asset.proof.digest);
    assert.equal(asset.manifest.ownerReceizId, "previous_keeper");
    assert.doesNotMatch(raw, /receizProofHistory|vaultCards/);
    const tampered = structuredClone(body.signedPublication);
    tampered.storeStateRecord.profile.vault[0].proofDigest = "changed";
    assert.throws(() => parseSignedWildzProfilePublication(tampered, profile), /signed_publication_invalid/);
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  assert.deepEqual(await publishWildzProfileWithIdentityProof(profile, { repository, assets: [asset], fetcher }), profile);
  await assert.rejects(publishWildzProfileWithIdentityProof(profile, { repository, assets: [], fetcher }), /card_unverified/);
  assert.equal(requests, 1);
});

test("signed profile carries only its bounded gallery when the local Vault is larger", async () => {
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const identity = await createReceizIdIdentity({ username: "large_vault_keeper", displayName: "Keeper" });
  const session = { schema: "receiz.wildz.identity_session.v1", keyId: identity.keyFile.keyId, actorId: "large_vault_keeper", username: "large_vault_keeper", portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "connected" } as WildzIdentitySession;
  const repository: Pick<WildzIdentityRepository, "active" | "withKeyFile"> = { active: async () => session, withKeyFile: async (_id, op) => op(identity.keyFile) };
  const gallery = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "large_vault_keeper", encounterId: "bounded-gallery", capturedAt: "2026-09-13T12:00:00.000Z" });
  const beyondGallery = sealCollectedCard({ formId: "voltray-1", ownerReceizId: "large_vault_keeper", encounterId: "standalone-card", capturedAt: "2026-09-13T12:01:00.000Z" });
  const profile = sanitizePublicWildzProfile({ username: "@large_vault_keeper", displayName: "Keeper", vault: [{ id: gallery.id, name: gallery.manifest.name, proofDigest: gallery.proof.digest, visibility: "public" }] });
  const fetcher = (async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    const admitted = parseSignedWildzProfilePublication(body.signedPublication, profile);
    assert.equal(admitted.record.vaultCards, undefined);
    assert.deepEqual(admitted.record.profile.vault, profile.vault);
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  assert.deepEqual(await publishWildzProfileWithIdentityProof(profile, { repository, assets: [gallery, beyondGallery], fetcher }), profile);
});
