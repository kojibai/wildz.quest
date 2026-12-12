import assert from "node:assert/strict";
import { test } from "node:test";
import { creatureForm } from "../src/features/play/creature-catalog";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { discoverLivingCreature } from "../src/features/play/living-taxonomy";
import { evolvePortableCard, sealDiscoveredCard, verifyAnyWildsCard } from "../src/features/play/portable-card";
import { sealedNameBonus } from "../src/features/market/wildz-name-bonus";
import {
  calculateWildzMarketLocalSummaryV129,
  calculateWildzMarketLocalValueV129,
  createWildzMarketTimeline
} from "../src/features/market/wildz-market-value-local-v129";

test("length and spelling add independently and ambiguous spelling never deducts value", () => {
  for (const [name, multiplier] of [
    ["Dun", "21000"], ["Sola", "16000"], ["Vekan", "13500"],
    ["Veitoon", "11000"], ["Moetype", "10500"], ["Peays", "12500"],
    ["Onywuyh", "10000"], ["", "10000"]
  ] as const) assert.equal(sealedNameBonus(name).nameMultiplierBps, multiplier, name);
});

test("the same original name bonus survives offline reopen, evolution, chart replay and repeat reads", async () => {
  const ownerScope = "receiz:taxonomy-corpus";
  const evaluation = { valuationKaiUPulse: "14063111123456", usdPerPhiMicrocents: "100000000" };
  for (const [formId, index, lengthBps] of [
    ["ledgerfox-1", 95, "10000"], ["aerobeak-1", 9, "5000"], ["aerobeak-1", 18, "2500"]
  ] as const) {
    const discoveredAt = new Date(Date.UTC(2026, 6, 17, 12, 0, index)).toISOString();
    const identity = discoverLivingCreature({
      encounterId: `encounter:taxonomy:${index}`, form: creatureForm(formId)!, discoveredAt,
      location: { x: index * 0.125, z: index * -0.25 }, ownerScope,
      moment: deriveKaiKlokMoment({ occurredAt: discoveredAt, authority: "world" })
    });
    const original = sealDiscoveredCard({ identity, formId, ownerReceizId: ownerScope, capturedAt: discoveredAt });
    const evolved = evolvePortableCard({
      previous: original, nextFormId: formId.replace("-1", "-2"), evolvedAt: "2026-07-18T12:00:00.000Z"
    });
    for (const asset of [original, evolved]) {
      const held = JSON.parse(JSON.stringify(asset));
      assert.ok(verifyAnyWildsCard(held, { useContentCache: false }).ok);
      const read = await calculateWildzMarketLocalValueV129(held, evaluation);
      assert.ok(read.status === "ready");
      const multiplier = String(11000 + Number(lengthBps));
      const replay = JSON.parse(read.value.replay!.json);
      assert.deepEqual(replay.rarityAdjustment.nameBonus, {
        original: identity.name.display, lengthBps, spellingBps: "1000", nameMultiplierBps: multiplier
      });
      assert.equal(read.value.modifiers?.nameMultiplierBps, multiplier);
      const product = BigInt(replay.sdkProofValuePhiMicro) * BigInt(replay.rarityAdjustment.rarityMultiplierBps)
        * BigInt(replay.rarityAdjustment.growthMultiplierUnits) * BigInt(multiplier);
      const expected = String((product + 500000000000000000000n) / 1000000000000000000000n);
      assert.equal(read.value.proofValuePhiMicro, expected);
      assert.equal(calculateWildzMarketLocalSummaryV129(held, evaluation)?.proofValuePhiMicro, expected);
      const timeline = await createWildzMarketTimeline(held, new AbortController().signal, evaluation.usdPerPhiMicrocents);
      assert.equal(timeline.at(Number(evaluation.valuationKaiUPulse)).phiMicro, expected);
      assert.equal(JSON.stringify(held), JSON.stringify(asset));
    }
  }
});
