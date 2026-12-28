// Reproduce with Node 24 after pnpm test. No browser, identity, placement or network.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { proposeLocalCreation } from "../.test-build/src/lib/receiz/wilds-local-creation-planner.js";
import { compileCreation, verifyCreationPlan } from "../.test-build/src/features/play/creation/compiler.js";
import { measureDesign, renderDesignSheet } from "../.test-build/src/features/play/creation/measured-design.js";
import { reviewParts, partsCsv, mm } from "../.test-build/src/features/play/creation/design-parts.js";
import { assembly3mf } from "../.test-build/src/features/play/creation/design-3mf.js";
import { workshopArchive, nominalProfiles } from "../.test-build/src/features/play/creation/design-workshop.js";
import { creationContextFixture } from "../.test-build/tests/support/creation-fixtures.js";
import { worldAddress, shiftWorldAddress, worldOffset } from "../.test-build/src/features/play/wilds-world-address.js";
import { pointAddress } from "../.test-build/src/features/play/wilds-world-frame.js";

const directory = "public/releases/v14/";
const write = process.argv.includes("--write");
const digest = data => createHash("sha256").update(data).digest("hex");
const examples = [
  ["cabin", "Build a realistic stone cabin 6 x 5 x 3 with timber trim, a covered timber porch and two planters flanking the entrance, no storage"],
  ["pavilion", "Design a detailed six by five by three metre wooden pavilion with a 2.4 m wide dining table, and two matching benches."]
];
const offset = 24_000_000n * 10n ** 300n;
const remote = shiftWorldAddress(worldAddress(0, 0), offset, -offset);


function compile(message, origin, x = 16) {
  const context = creationContextFixture({
    techniques: ["assembly", "masonry", "cultivation"],
    pose: { position: { x, y: 0, z: 16, ...(origin && { origin }) }, yaw: 0.32 }
  });
  const { definition } = proposeLocalCreation({
    actorId: "owner", requestId: "design", context, message, selected: null,
    workers: [{ assetId: "card", subjectId: "creature", head: "sha256:" + "a".repeat(64),
      proofDigest: "sha256:" + "b".repeat(64), techniques: context.techniques, ready: true, reasons: [] }]
  }, new AbortController().signal);
  const result = compileCreation(definition, context);
  if (result.status === "blocked") throw Error(JSON.stringify(result.blockers));
  assert.equal(result.status, "ready");
  assert.ok(verifyCreationPlan(result.plan));
  const plan = structuredClone(result.plan);
  assert.ok(verifyCreationPlan(plan));
  assert.deepEqual(plan.pose.position.origin, origin);
  const design = measureDesign({ definition, plan });
  const review = reviewParts(design);
  assert.deepEqual(review.errors, []);
  assert.ok(review.complete);
  assert.equal(review.count, 0);
  return { plan, definition, design, review, address: pointAddress(plan.pose.position) };
}

// ZIP timestamps can vary. Compare every member including the nested model.
function contents(data) {
  return Object.fromEntries(Object.entries(unzipSync(data)).map(([key, value]) =>
    [key, key.endsWith(".3mf") ? contents(value) : digest(value)]));
}
function study([name, prompt]) {
  const near = compile(prompt);
  const far = compile(prompt, remote);
  const next = compile(prompt, remote, 16.000001);
  assert.deepEqual(worldOffset(next.address, far.address, 1), { x: 0.000001, z: 0 });
  assert.equal(new Set([near, far, next].map(r => r.plan.digest)).size, 3);
  for (const other of [near, next]) {
    assert.deepEqual(other.review.components, far.review.components);
    assert.deepEqual(other.review.contacts, far.review.contacts);
    assert.deepEqual(other.plan.requiredResources, far.plan.requiredResources);
  }
  const { definition, plan, design, review } = far;
  const archive = workshopArchive(review, {
    html: renderDesignSheet({ definition, plan, message: prompt }, design, review),
    csv: partsCsv(review, plan.digest), model: assembly3mf(review, plan.digest)
  }, plan.digest);
  const filename = name + ".zip";
  if (write) writeFileSync(directory + filename, archive);
  const published = readFileSync(directory + filename);
  assert.deepEqual(contents(published), contents(archive));
  const parts = review.components.map(p => {
    assert.equal(p.angle, 0);

    return { id: p.id, label: p.label, shape: p.node.shape.kind, material: p.node.material,
      center: [p.x, p.y, p.z].map(v => Number(mm(v))),
      size: [2*p.w, 2*p.h, 2*p.d].map(v => Number(mm(v))) };
  });
  const contacts = review.contacts.map(c => ({
    a:c.a, b:c.b, faceA:c.faceA, faceB:c.faceB, areaMm2: Number((c.area * 1e6).toFixed(3)),
    center:[c.x,c.y,c.z].map(v => Number(mm(v)))
  }));
  return { name, prompt, filename, sha256: digest(published), designNodes: definition.nodes.length,
    stages: plan.stages.length, resources: plan.requiredResources, work: plan.requiredWork,
    components: parts.length, flatContacts: contacts.length, profiles: nominalProfiles(review).groups.length,
    overlaps: review.count, withoutFlatContactBelow: review.unseated.map(p => p.id),
    samples: [near, far, next].map(r => ({ address: r.address, draft: r.plan.digest })),
    parts, contacts };
}
const report = {
  release: "Wildz 14.0.0", title: "Worldmakers", url: "https://wildz.quest/guide/wildz-14",
  scope: "Local compiler study with synthetic crew and resources. Design review only. No placement, structural certification or sealed Original.",
  reproduce: "pnpm test && node scripts/worldmakers-study.mjs",
  units: "Component centers, contact centers and sizes in local millimetres, X Y Z with Y up. Contact areas in square millimetres.",
  comparison: "Each verified plan survived structured cloning across the worker boundary format. The near, far and far plus one micrometre addresses gave distinct plan digests and identical local parts, contacts and resource counts.",
  regionMetres: 24, remoteRegionDigits: remote.regionX.length, displacementMicrometres: 1,
  designs: examples.map(study)
};
const manifest = directory + "study.json";
if (write) writeFileSync(manifest, JSON.stringify(report, null, 2) + "\n");
assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")), report);
for (const { name, components, flatContacts, profiles, sha256 } of report.designs)
  console.log({ name, components, flatContacts, profiles, sha256 });
