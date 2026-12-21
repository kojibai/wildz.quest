import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { cardPricePreview } from "../src/lib/receiz/wildz-card-price-preview";
import { prepareTestKai } from "./support/prepare-receiz-kai";
import { GET as readCard } from "../app/api/cards/[assetId]/route";
import { GET as readImage } from "../app/api/cards/[assetId]/image/route";
import { admitLegacyCard, appendLivingCardHistory } from "../src/features/play/living-card-proof";
import { sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";
import { createPublicWildsCardRecord } from "../src/features/play/public-card-registry";
import { readWildzProfileVaultPacket } from "../src/features/profile/profile-vault-packet";
import { createPublicWildzProfileRecord } from "../src/lib/receiz/wildz-profile-record";
import { prepareWildzProfilePageSeed } from "../src/lib/receiz/wildz-profile-page-seed";

await prepareTestKai();
const born = "2026-08-11T12:00:00.000Z", published = "2026-08-11T12:15:00.000Z";
const keeper = "history_keeper.receiz.id";
function birth(encounterId: string) {
  return admitLegacyCard(sealCollectedCard({
    formId: "mintcub-1", ownerReceizId: keeper, encounterId, capturedAt: born
  }), born);
}
function train(asset: ReturnType<typeof birth>, minute: number) {
  return appendLivingCardHistory({ asset, event: {
    eventId: `training:event:${minute}`, rulesetVersion: "wildz.progression.v1",
    occurredAt: `2026-08-11T12:${minute}:00.000Z`,
    source: { mode: "training", activityId: `training:grove:${minute}`, actorId: keeper, authority: "local" },
    evidence: {}, effects: [{ kind: "progress", xpDelta: 120, growthEvents: [] }]
  } });
}
const first = birth("first"), second = train(birth("second"), 10);
const latest = [train(first, 10), train(second, 20)];
const gallery = createPublicWildzProfileRecord({
  username: "@history_keeper",
  vault: [first, second].map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" }))
}, "https://wildz.quest/u/history_keeper", published);

test("a legacy gallery recovers both exact living proofs from later history without moving the heads", async () => {
  const before = structuredClone(latest);
  const seed = await prepareWildzProfilePageSeed(gallery, async row => latest.find(asset => asset.id === row.id)!);
  assert.ok(seed.vaultPacket);
  const cards = readWildzProfileVaultPacket(seed.vaultPacket);
  assert.deepEqual(cards, [first, second]);
  for (const card of [first, second]) {
    const read = seed.values[card.id];
    assert.equal(read?.status, "ready");
    assert.equal(read.value.proofDigest, card.proof.digest);
    assert.equal(new URL(seed.artwork[card.id]!, "https://wildz.quest").searchParams.get("digest"), card.proof.digest);
  }
  const reopened = await prepareWildzProfilePageSeed({ ...gallery, vaultPreview: seed.vaultPacket }, async () => {
    throw Error("offline");
  });
  for (const card of [first, second]) {
    const read = reopened.values[card.id];
    assert.equal(read?.status, "ready");
    assert.deepEqual(read, await cardPricePreview(card, read.value.valuationKaiUPulse));
  }
  assert.deepEqual(latest, before);
});

test("invalid later history cannot supply a historical price", async () => {
  const broken = structuredClone(latest[0]!);
  broken.proof.digest = first.proof.digest;
  assert.equal(verifyAnyWildsCard(broken).ok, false);
  const seed = await prepareWildzProfilePageSeed(gallery, async () => broken);
  assert.deepEqual(seed.values, {});
  assert.equal(seed.vaultPacket, undefined);
});

test("only the public gallery view and artwork can recover a pinned revision on cache miss", async context => {
  const newer = createPublicWildsCardRecord(latest[1]!, "https://wildz.quest", "2026-08-11T12:21:00.000Z");
  context.mock.method(globalThis, "fetch", async (url: RequestInfo | URL) => {
    const source = new URL(String(url)).searchParams.get("url");
    return Response.json({ ok: true, record: source === newer.sourceUrl ? newer : source === gallery.sourceUrl ? gallery : null });
  });
  const path = `https://wildz.quest/api/cards/${encodeURIComponent(second.id)}`;
  const query = `?profile=history_keeper&digest=${encodeURIComponent(second.proof.digest)}`;
  const params = Promise.resolve({ assetId: second.id });
  assert.equal((await readCard(new NextRequest(path + query), { params })).status, 409);
  const historical = await readCard(new NextRequest(path + query + "&view=profile"), { params });
  assert.equal(historical.status, 200);
  const { record } = await historical.json();
  assert.deepEqual(record.asset, second);
  assert.equal(record.ownershipClaims, undefined);
  assert.equal((await readImage(new NextRequest(path + "/image" + query), { params })).status, 200);
  const current = await readCard(new NextRequest(path + "?profile=history_keeper"), { params });
  assert.deepEqual((await current.json()).record.asset, latest[1]);
});
