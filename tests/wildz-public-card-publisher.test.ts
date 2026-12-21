import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sealCollectedCard, type PortableCardAsset } from "../src/features/play/portable-card.js";
import * as vaultAdmission from "../src/lib/receiz/wildz-vault-card-admission.js";
import {
  publicCardPublicationBatches,
  publicCardPublicationCandidates,
  publicCardPublicationQueue,
  publicCardPublicationQueueCooperatively
} from "../src/features/play/use-public-card-publisher.js";

test("verified card publication is not gated by stale upload bookkeeping", () => {
  const uploaded = sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: "publisher",
    encounterId: "publisher-uploaded",
    capturedAt: "2026-07-17T14:00:00.000Z"
  });
  const caught = sealCollectedCard({
    formId: "mintcub-1",
    ownerReceizId: "publisher",
    encounterId: "publisher-caught",
    capturedAt: "2026-07-17T15:00:00.000Z"
  });
  const inactive = sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: "publisher",
    encounterId: "publisher-inactive",
    capturedAt: "2026-07-17T16:00:00.000Z"
  });

  assert.deepEqual(
    publicCardPublicationCandidates(
      [uploaded, caught, inactive],
      new Set([uploaded.id, caught.id]),
      new Set([`${uploaded.id}:${uploaded.proof.digest}`])
    ).map((asset) => asset.id),
    [caught.id]
  );
});

test("the shell owns automatic publication without mounting a second gameplay publisher", () => {
  const campaign = readFileSync("src/features/play/PlayCampaign.tsx", "utf8");
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  assert.doesNotMatch(campaign, /usePublicCardPublisher/);
  assert.match(shell, /publishCurrentWildzProfile\(profilePublicationRequest\.profile, profilePublicationRequest\.assets/);
  assert.match(shell, /proofObjects:\s*admittedProofObjects/);
});

test("Vault restore clears verified upload ids before committing publisher state", () => {
  const campaign = readFileSync("src/features/play/PlayCampaign.tsx", "utf8");
  const restore = campaign.slice(campaign.indexOf("onRestoreArtifact={async"), campaign.indexOf("/>\n", campaign.indexOf("onRestoreArtifact={async")));

  assert.match(restore, /const verifiedAssetIds = new Set\(outcome\.verifiedAssetIds\)/);
  assert.match(restore, /pendingSyncAssetIds: outcome\.playState\.pendingSyncAssetIds\.filter\(\(assetId\) => !verifiedAssetIds\.has\(assetId\)\)/);
  assert.ok(restore.indexOf("pendingSyncAssetIds:") < restore.indexOf("setState(restoredPlayState)"));
});

test("public card publisher queues every verified proof once in stable order", () => {
  const later = sealCollectedCard({ formId: "voltray-1", ownerReceizId: "publisher", encounterId: "publisher-z", capturedAt: "2026-07-17T16:00:00.000Z" });
  const earlier = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "publisher", encounterId: "publisher-a", capturedAt: "2026-07-17T15:00:00.000Z" });
  const invalid = structuredClone(later);
  invalid.proof.digest = `sha256:${"0".repeat(64)}`;
  const published = new Set([`${earlier.id}:${earlier.proof.digest}`]);

  assert.deepEqual(publicCardPublicationQueue([later, invalid, earlier], published).map((asset) => asset.id), [later.id]);
  assert.deepEqual(
    publicCardPublicationQueue([later, earlier], new Set()).map((asset) => asset.id),
    [earlier, later].sort((left, right) => left.id.localeCompare(right.id)).map((asset) => asset.id)
  );
});

test("large Vault publication yields between bounded proof-verification batches", async () => {
  const cards = Array.from({ length: 25 }, (_, index) => sealCollectedCard({
    formId: index % 2 ? "voltray-1" : "mintcub-1",
    ownerReceizId: "publisher",
    encounterId: `publisher-large-${index}`,
    capturedAt: new Date(Date.parse("2026-07-17T15:00:00.000Z") + index * 1_000).toISOString()
  }));
  let yields = 0;
  const queue = await publicCardPublicationQueueCooperatively(cards, new Set(), {
    batchSize: 8,
    yieldControl: async () => { yields += 1; }
  });
  assert.equal(queue.length, cards.length);
  assert.equal(yields, 3);
});

test("default background publication yields after every card proof", async () => {
  const cards = Array.from({ length: 4 }, (_, index) => sealCollectedCard({
    formId: index % 2 ? "voltray-1" : "mintcub-1",
    ownerReceizId: "publisher",
    encounterId: `publisher-frame-safe-${index}`,
    capturedAt: new Date(Date.parse("2026-08-20T20:00:00.000Z") + index * 1_000).toISOString()
  }));
  let yields = 0;

  const queue = await publicCardPublicationQueueCooperatively(cards, new Set(), {
    yieldControl: async () => { yields += 1; }
  });

  assert.equal(queue.length, 4);
  assert.equal(yields, 3);
});

test("background publication reuses admitted Proof Objects without verifying every card again", async () => {
  const cards = [
    sealCollectedCard({
      formId: "voltray-1",
      ownerReceizId: "publisher",
      encounterId: "publisher-admitted-first",
      capturedAt: "2026-08-20T20:00:00.000Z"
    }),
    sealCollectedCard({
      formId: "mintcub-1",
      ownerReceizId: "publisher",
      encounterId: "publisher-admitted-second",
      capturedAt: "2026-08-20T20:01:00.000Z"
    })
  ];
  const admit = (vaultAdmission as Record<string, unknown>).admitWildzVaultProofObjects as ((input: {
    cards: typeof cards;
    playerHandle: string;
  }) => { proofObjects: unknown }) | undefined;
  assert.equal(typeof admit, "function");
  const { proofObjects } = admit!({ cards, playerHandle: "publisher" });
  let verifications = 0;

  const queue = await publicCardPublicationQueueCooperatively(cards, new Set(), {
    proofObjects,
    verifyCard: () => {
      verifications += 1;
      return false;
    }
  } as never);

  assert.deepEqual(queue.map((asset) => asset.id).sort(), cards.map((asset) => asset.id).sort());
  assert.equal(verifications, 0);
});

test("already published revisions are skipped before verification on gameplay updates", async () => {
  const asset=sealCollectedCard({formId:"mintcub-1",ownerReceizId:"publisher",encounterId:"published-no-reverification",capturedAt:"2026-09-09T11:00:00.000Z"});
  let verifications=0;
  const queue=await publicCardPublicationQueueCooperatively([asset],new Set([`${asset.id}:${asset.proof.digest}`]),{verifyCard:()=>{verifications++;return true;}});
  assert.equal(queue.length,0);
  assert.equal(verifications,0);
});

test("the latest newborn can publish immediately on cold reopen without skipping older cards", () => {
  const card = sealCollectedCard({formId:"voltray-1", ownerReceizId:"publisher", encounterId:"newest", capturedAt:"2026-07-17T14:00:00.000Z"});
  for (const count of [0,1,32,33,65,85,1000]) {
    const inventory = Array.from({length:count}, (_, i) => ({...card,id:String(i)}));
    const batches = [...publicCardPublicationBatches(inventory)];
    assert.deepEqual(batches[0], count ? [inventory.at(-1)] : undefined);
    assert.deepEqual(new Set(batches.flat()), new Set(inventory));
    assert.equal(batches.flat().length,count);
  }
});

test("one slow QR read leaves a second lane for other IDs and serializes revisions", async () => {
  const { publishVaultBatch } = await import("../src/features/play/use-public-card-publisher.js");
  const card = sealCollectedCard({formId:"voltray-1", ownerReceizId:"publisher", encounterId:"lane", capturedAt:"2026-07-17T14:00:00.000Z"});
  const waiting = ["a","a","b","c"].map(id=>({...card,id}));
  const seen: string[] = [];
  let release!: () => void;
  const wait = new Promise<void>(resolve => {release=resolve;});
  const done = publishVaultBatch(waiting, async asset => {
    seen.push(asset.id);
    if (seen.length === 1) await wait;
  }, () => false);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, ["a","b","c"]);
  release();
  await done;
  assert.deepEqual(seen, ["a","b","c","a"]);
  await publishVaultBatch(waiting, async () => assert.fail("published after identity changed"), () => true);
});

test("a changed older card joins the first publication batch without duplicating work", () => {
  const asset=sealCollectedCard({formId:"voltray-1",ownerReceizId:"publisher",encounterId:"revised",capturedAt:"2026-07-17T14:00:00.000Z"});
  const inventory=Array.from({length:94},(_,i)=>({...asset,id:String(i)}));
  const batches=[...publicCardPublicationBatches(inventory,new Set(["1","61","93"]))];
  assert.deepEqual(batches[0]?.map(card=>card.id),["93","1","61"]);
  assert.equal(batches.flat().length,94);
  assert.deepEqual(new Set(batches.flat()),new Set(inventory));
});

test("a cold 94-card Vault repairs two older companions and never sends their predecessors back", async () => {
  const { admitLegacyCard, appendLivingCardHistory } = await import("../src/features/play/living-card-proof");
  const { recentlyActivePublicCards } = await import("../src/features/play/use-public-card-publisher");
  const { createPublicWildsCardRecord, requireGloballyAvailablePublicWildsCard } = await import("../src/features/play/public-card-registry");
  const capturedAt = "2026-08-11T13:00:00.000Z", occurredAt = "2026-08-11T13:10:00.000Z";
  const owner = "vault_keeper";
  const inventory = Array.from({ length: 94 }, (_, i) => admitLegacyCard(sealCollectedCard({
    formId: "voltray-1", ownerReceizId: owner, encounterId: `cold-return-${i}`, capturedAt
  }), capturedAt));
  const old = [inventory[61]!, inventory[66]!];
  for (const index of [61, 66]) {
    inventory[index] = appendLivingCardHistory({ asset: inventory[index]!, event: {
      eventId: "training:one", rulesetVersion: "wildz.progression.v1", occurredAt,
      source: { mode: "training", activityId: "training", actorId: owner, authority: "local" },
      evidence: {}, effects: [{ kind: "progress", xpDelta: 45,
        growthEvents: [{ eventId: "bond:one", kind: "bond_moment", path: "bond", amount: 4, occurredAt }] }]
    } });
  }
  const priority = recentlyActivePublicCards(inventory);
  const batches = [...publicCardPublicationBatches(inventory, priority)];
  assert.equal(batches.flat().length, 94);
  assert.equal(new Set(batches.flat()).size, 94);
  for (const previous of old) {
    const current = batches[0]!.find(a => a.id === previous.id)!;
    assert.ok(current);
    const scoped = (card: PortableCardAsset) => ({
      ...createPublicWildsCardRecord(card, "https://wildz.quest", occurredAt),
      sourceUrl: `https://wildz.quest/u/${owner}/cards/${encodeURIComponent(card.id)}`
    });
    let live = scoped(previous), sends = 0;
    const fetcher: typeof fetch = async () => Response.json({ ok: true, record: live });
    const options = { profileHandle: owner, backgroundRead: fetcher,
      publishWithIdentityProof: async () => { sends++; live = scoped(current); return live; } };
    assert.equal((await requireGloballyAvailablePublicWildsCard(current, fetcher, options)).asset.proof.digest, current.proof.digest);
    await requireGloballyAvailablePublicWildsCard(current, fetcher, options);
    await assert.rejects(requireGloballyAvailablePublicWildsCard(previous, fetcher, options), /newer_revision/);
    assert.equal(sends, 1);
  }
});
