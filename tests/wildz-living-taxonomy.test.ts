import assert from "node:assert/strict";
import test from "node:test";
import { creatureForms } from "../src/features/play/creature-catalog";
import { deriveKaiKlokMoment, KAI_PULSE_DURATION_MS } from "../src/features/play/kai-klok-moment";
import {
  discoverLivingCreature,
  livingCreatureIdentityDigest,
  validateLivingCreatureIdentity
} from "../src/features/play/living-taxonomy";

function basis(index: number, formIndex = index % creatureForms.length) {
  const discoveredAt = new Date(Date.UTC(2026, 6, 17, 12, 0, index)).toISOString();
  return {
    encounterId: `encounter:taxonomy:${index}`,
    form: creatureForms[formIndex]!,
    discoveredAt,
    location: { x: index * 0.125, z: index * -0.25 },
    ownerScope: "receiz:taxonomy-corpus",
    moment: deriveKaiKlokMoment({ occurredAt: discoveredAt, authority: "world" })
  };
}

test("living taxonomy creates compact unique family-coherent creatures", () => {
  const identities = Array.from({ length: 1_024 }, (_, index) => discoverLivingCreature(basis(index)));
  assert.equal(new Set(identities.map((identity) => identity.name.display)).size, identities.length);
  assert.equal(new Set(identities.map((identity) => identity.identityDigest)).size, identities.length);
  for (const [index, identity] of identities.entries()) {
    const form = creatureForms[index % creatureForms.length]!;
    if (form.stage !== 1 || form.rarity === "trail" || form.rarity === "uncommon") assert.equal(identity.name.display.length, 7);
    if (identity.name.display.length === 3) assert.ok(form.rarity === "mythic" || form.rarity === "eternal");
    assert.match(identity.name.display, /^[A-Z][a-z]{1,6}$/);
    assert.ok(identity.name.display.length <= 7, identity.name.display);
    assert.ok("prefix" in identity.name);
    if ("prefix" in identity.name) assert.equal(identity.name.display, `${identity.name.prefix}${identity.name.suffix}`);
    assert.equal(validateLivingCreatureIdentity(identity).ok, true);
    assert.equal(identity.identityDigest, livingCreatureIdentityDigest(identity));
    assert.ok(identity.palette.primary.lightness <= 68);
    assert.ok(identity.palette.primary.chroma >= 48);
  }
});

test("related creatures inherit recognizable family anchors but remain individual", () => {
  const first = discoverLivingCreature(basis(2, 0));
  const sibling = discoverLivingCreature(basis(3, 0));
  const other = discoverLivingCreature(basis(4, 3));
  assert.equal(first.family.id, sibling.family.id);
  assert.equal(first.family.silhouette, sibling.family.silhouette);
  assert.equal(first.family.locomotion, sibling.family.locomotion);
  assert.equal(first.family.namingDialect, sibling.family.namingDialect);
  assert.notEqual(first.identityDigest, sibling.identityDigest);
  assert.notEqual(first.name.display, sibling.name.display);
  assert.notEqual(first.family.id, other.family.id);
});

test("adjacent Kai Pulses produce distinct new discoveries without renaming an identity", () => {
  const identities = Array.from({ length: 24 }, (_, index) => {
    const input = basis(index + 100);
    const discoveredAt = new Date(Date.parse(input.discoveredAt) + index * Math.ceil(KAI_PULSE_DURATION_MS)).toISOString();
    return discoverLivingCreature({ ...input, discoveredAt, moment: deriveKaiKlokMoment({ occurredAt: discoveredAt, authority: "world" }) });
  });
  assert.equal(new Set(identities.map((identity) => identity.discovery.kaiPulse)).size, identities.length);
  assert.equal(new Set(identities.map((identity) => identity.name.display)).size, identities.length);
  const first = identities[0]!;
  assert.equal(discoverLivingCreature(basis(100)).name.display, first.name.display);
});

test("name collisions advance through deterministic identity lanes", () => {
  const input = basis(900);
  const first = discoverLivingCreature(input);
  const occupied = new Set([first.name.display.toLowerCase()]);
  const rerolled = discoverLivingCreature(input, occupied);
  assert.equal(first.name.collisionLane, 0);
  assert.equal(rerolled.name.collisionLane, 1);
  assert.notEqual(rerolled.name.display, first.name.display);
  assert.deepEqual(discoverLivingCreature(input, occupied), rerolled);
});

test("every creature carries embodied emotional and motion traits", () => {
  const identity = discoverLivingCreature(basis(72));
  for (const value of Object.values(identity.personality)) assert.ok(value.length >= 3);
  for (const value of Object.values(identity.motion)) {
    if (typeof value === "string") assert.ok(value.length >= 3);
    else assert.ok(value >= 1_750 && value <= 4_500);
  }
  assert.notEqual(identity.personality.temperament, identity.personality.contrast);
});

test("birth rarity only grants eligibility and occupied short names use the standard fallback", () => {
  for (const [id, index, expected] of [
    ["aerobeak-1", 0, "Moykuji"], ["aerobeak-1", 159, "Veileys"],
    ["aerobeak-1", 9, "Sola"], ["aerobeak-1", 18, "Vekan"],
    ["ledgerfox-1", 95, "Dun"], ["ledgerfox-1", 1, "Mayhauc"],
    ["echobeak-1", 58, "Del"], ["echobeak-1", 0, "Ciupoyj"]
  ] as const) {
    const input = basis(index, creatureForms.findIndex(form => form.id === id));
    const original = discoverLivingCreature(input);
    assert.equal(original.name.display, expected);
    assert.deepEqual(discoverLivingCreature(input), original);
    if (expected.length === 7) continue;
    const occupied = new Set([expected.toLowerCase()]);
    const fallback = discoverLivingCreature(input, occupied);
    assert.equal(fallback.name.collisionLane, 1);
    assert.equal(fallback.name.display.length, 7);
    assert.deepEqual(discoverLivingCreature(input, occupied), fallback);
    const edited = structuredClone(original);
    assert.ok("prefix" in edited.name);
    edited.name.prefix = "Za";
    edited.name.display = edited.name.prefix + edited.name.suffix;
    edited.identityDigest = livingCreatureIdentityDigest(edited);
    assert.ok(validateLivingCreatureIdentity(edited).errors.includes("name_invalid"));
  }
});

test("the original seven-letter discovery stays valid even when its seed now allows a shorter name", () => {
  const held = discoverLivingCreature(basis(95, creatureForms.findIndex(form => form.id === "ledgerfox-1")));
  held.name = { prefix: "Pe", suffix: "ysyke", display: "Peysyke", collisionLane: 0 };
  held.identityDigest = "sha256:1f1f539bcf119408484d4eeeef78d30539747374ca423932d3a0ca32cb55108a";
  assert.deepEqual(validateLivingCreatureIdentity(JSON.parse(JSON.stringify(held))).errors, []);
});

test("simultaneous discoveries have separate genomes before any gameplay or history", async () => {
  const { sealDiscoveredCard } = await import("../src/features/play/portable-card");
  const { deriveBirthGenome } = await import("../src/features/play/heartbound-genome");
  const shared = basis(0, creatureForms.findIndex(form => form.id === "mintcub-1"));
  function born(encounterId: string, ownerScope: string) {
    const identity = discoverLivingCreature({ ...shared, encounterId, ownerScope });
    const card = sealDiscoveredCard({ identity, ownerReceizId: ownerScope, formId: shared.form.id, capturedAt: shared.discoveredAt });
    const genome = deriveBirthGenome({ formId: shared.form.id, proofDigest: card.proof.digest, variant: card.manifest.variant.traits });
    assert.equal(identity.discovery.kaiPulse, shared.moment.uPulse);
    assert.equal(identity.discovery.geometry, shared.moment.gate);
    assert.deepEqual((genome.variant as {identity?: unknown}).identity, identity);
    return genome;
  }
  const first = born("same-site", "explorer-a");
  assert.deepEqual(first, born("same-site", "explorer-a"));
  for (const other of [born("same-site", "explorer-b"), born("other-site", "explorer-a")]) {
    assert.notDeepEqual(first, other);
    assert.notEqual(first.identityAnchor, other.identityAnchor);
    assert.notDeepEqual(first.palette, other.palette);
  }
});
