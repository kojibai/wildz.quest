// Run after the test compilation. Synthetic discoveries only, no account or network access.
import assert from "node:assert/strict";
import { deriveKaiKlokMoment } from "../.test-build/src/features/play/kai-klok-moment.js";
import { creatureForm } from "../.test-build/src/features/play/creature-catalog.js";
import { discoverLivingCreature } from "../.test-build/src/features/play/living-taxonomy.js";
import { sealDiscoveredCard, verifyPortableCard } from "../.test-build/src/features/play/portable-card.js";
import { hotspotsForRegion, wildsHotspotRegionCacheSize } from "../.test-build/src/features/play/hidden-hotspots.js";
import { readWorldCoordinates } from "../.test-build/src/features/play/wilds-world-frame.js";
import { WORLD_CELL } from "../.test-build/src/features/play/wilds-world-address.js";

const occurredAt = "2026-07-17T12:00:00.000Z";
const moment = deriveKaiKlokMoment({occurredAt,authority:"world"});
const ids = new Set(), cards = new Set(), births = new Set(), seeds = new Set();
const base = 10n**34n;
let first;
for (let n=0; n<1000; n++) {
  // All observers share the same local coordinates, on 1000 different pages.
  const point = readWorldCoordinates(String(base+BigInt(n)*49152n), String(-base));
  assert.ok(point?.origin);
  first ??= point;
  assert.equal(point.x, first.x);
  assert.equal(point.z, first.z);
  const slots = hotspotsForRegion(Math.floor(point.x/WORLD_CELL), Math.floor(point.z/WORLD_CELL), point.origin);
  assert.equal(slots.length,6);
  const slot = slots[0];
  ids.add(slot.id);
  const form = creatureForm(slot.formId);
  for (let i=0; i<10; i++) {
    // Hold the form and Kai moment fixed across all ten explorers at the same slot.
    const ownerScope = "qualification-"+i;
    const basis = {form, encounterId:slot.id, location:slot.position, moment, discoveredAt:occurredAt, ownerScope};
    const identity = discoverLivingCreature(basis);
    assert.deepEqual(discoverLivingCreature(basis),identity);
    const card = sealDiscoveredCard({identity, formId:slot.formId, ownerReceizId:ownerScope, capturedAt:occurredAt});
    assert.ok(verifyPortableCard(card).ok);
    births.add(identity.identityDigest);
    cards.add(card.id);
    seeds.add(card.manifest.variant.seed);
  }
}
assert.equal(ids.size,1000);
for (const keys of [cards,births,seeds]) assert.equal(keys.size,10000);
assert.ok(wildsHotspotRegionCacheSize()<=128);
console.log({slots:ids.size, identities:births.size, verifiedCards:cards.size, variantSeeds:seeds.size, cachedRegions:wildsHotspotRegionCacheSize()});
