import assert from "node:assert/strict";
import test from "node:test";
import { reviewWildsWalletGifts, submitWildsWalletGifts, type WildsWalletAssetSendSelection } from "../src/features/play/wallet/wilds-wallet-asset-send";
import { createWildsWalletGiftAgreement } from "../src/features/play/wallet/wilds-wallet-trade";
import { createWildsWalletStagedTradePlan } from "../src/features/play/wallet/wilds-wallet-staged-trade-types";
import { groupWildsWalletMaterials } from "../src/features/play/wallet/wilds-wallet-inventory";
import type { WildsMaterialLotV1 } from "../src/features/play/wilds-steward-construction";

const material = (i: number, kind: WildsMaterialLotV1["kind"]): WildsMaterialLotV1 => ({
  schema: "wildz.material-lot.v1", lotId: `wildz:material:${kind}:${i}`, kind, quantity: 1, quality: i % 2 ? 4 : 1,
  ownerReceizId: "alice", source: { sourceId: "source:stone", sourceHead: "sha256:a", admittedSourceHead: "sha256:b", kaiUPulse: i + 1 },
  contributors: { explorerReceizId: "alice" }, authority: "source-proof-object", head: "sha256:c"
});
const lots = Array.from({length: 140}, (_, i) => material(i,"timber"));
const [timber, stone] = groupWildsWalletMaterials([...lots, material(141, "stone")]);

test("materials use the reviewed exact IDs, spend lower grades first and stay distinct in native gift plans", () => {
  assert.equal(stone!.quantity, 1);
  assert.equal(timber!.quantity, 140);
  const review = reviewWildsWalletGifts(timber!, "@Bob", 140, "gift:140", "alice");
  assert.deepEqual(review.map(row => row.quantity), [64,64,12]);
  const ids = review.flatMap(offer => {
    const agreement = createWildsWalletGiftAgreement("alice",offer.request);
    const plan = createWildsWalletStagedTradePlan(JSON.parse(JSON.stringify(agreement)));
    assert.equal(plan.legs.length, 1);
    const leg = plan.legs[0]!;
    assert.ok(leg.kind === "asset" && leg.request.asset.kind === "inventory");
    assert.equal(leg.request.recipientHandle,"bob.receiz.id");
    return leg.request.asset.materialLotIds;
  });
  assert.deepEqual(ids.slice(0,3), [lots[0]!.lotId,lots[2]!.lotId,lots[4]!.lotId]);
  assert.deepEqual([...ids].sort(), lots.map(lot=>lot.lotId).sort());
  assert.equal(new Set(review.map(row => row.request.attemptId)).size,3);
  assert.ok(Object.isFrozen(review));
});

test("bad quantities, duplicates across package boundaries, and self sends fail before approval", () => {
  for (const count of [0, -1, 141, NaN, 1.2]) assert.throws(() => reviewWildsWalletGifts(timber!, "bob", count, "attempt", "alice"));
  assert.throws(() => reviewWildsWalletGifts(timber!, "alice", 140, "attempt", "@alice"));
  const doubled: WildsWalletAssetSendSelection = {...timber!,quantity:141, asset:{...timber!.asset,materialLotIds:[...timber!.asset.materialLotIds,timber!.asset.materialLotIds[0]!]}};
  assert.throws(() => reviewWildsWalletGifts(doubled,"bob",141,"attempt","alice"));
});

test("uncertain offers stop the sequence and resuming reuses the same request without replaying earlier gifts", async () => {
  const review = reviewWildsWalletGifts(timber!,"bob",129,"attempt","alice");
  let count = 0;
  const seen: string[] = [];
  const pending = await submitWildsWalletGifts(review,async request => {
    seen.push(request.attemptId);
    return {status:seen.length===2?"pending":"sent",message:"pending",retryable:true};
  },0,()=>true,i=>{count=i;});
  assert.equal(pending.status,"pending");
  assert.equal(count,1);
  assert.deepEqual(seen,["attempt","attempt:1"]);
  const result = await submitWildsWalletGifts(review,async request => {
    seen.push(request.attemptId);
    return {status:"sent",message:"sent"};
  },count,()=>true,i=>{count=i;});
  assert.equal(result.status,"sent");
  assert.deepEqual(seen,["attempt","attempt:1","attempt:1","attempt:2"]);
  const closed = await submitWildsWalletGifts(review,async()=>assert.fail(),0,()=>false,()=>assert.fail());
  assert.equal(closed.status,"pending");
});

test("lost response reports partial progress and never launches the following offer", async () => {
  const review = reviewWildsWalletGifts(timber!, "bob", 140, "attempt", "alice");
  let calls = 0;
  const result = await submitWildsWalletGifts(review, async () => {
    if (++calls === 2) throw Error("offline");
    return {status:"sent",message:"sent"};
  }, 0, () => true, () => {});
  assert.equal(result.status,"pending");
  assert.equal(result.retryable,false);
  assert.match(result.message,/1 of 3 offers submitted/);
  assert.equal(calls,2);
});
