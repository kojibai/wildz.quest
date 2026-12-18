import * as THREE from "three";
import assert from "node:assert/strict";
import { test } from "node:test";
import { projectCardCreatureVisualIdentity } from "../src/features/play/creature-visual-identity.js";
import { sealCollectedCard } from "../src/features/play/portable-card.js";
import {createLivingChildTransaction} from "../src/features/play/living-lineage";
import { creaturePawGeometry, creatureWingSocket, wildsCreatureWingGeometry, projectActorBodyPlan, projectActorWingRenderPlan } from "../src/features/play/WildsCreatureActor.js";
import { projectCardKaiAppearance, threeCreatureColor } from "../src/features/play/card-kai-appearance.js";
import { deriveBirthGenome } from "../src/features/play/heartbound-genome.js";
import { createWildsCreatureFace } from "../src/features/play/wilds-creature-face.js";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
import { currentLivingGenome } from "../src/features/play/living-card-proof";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import { renderWildsCollectibleArt } from "../src/features/play/wilds-collectible-art";
import { createPortraitArm, createPortraitTail, createWildsCreatureBody } from "../src/features/play/wilds-creature-coat";

const pseudoWingCard = sealCollectedCard({
  formId: "titanseal-1",
  ownerReceizId: "visual-identity-owner",
  encounterId: "visual-identity-pseudo-wing",
  capturedAt: "2026-08-21T12:00:00.000Z"
});

test("canonical visual identity makes a dragon-archetype card wingless when its sealed genome has no wings", () => {
  const first = projectCardCreatureVisualIdentity(pseudoWingCard);
  const second = projectCardCreatureVisualIdentity(pseudoWingCard);

  assert.equal(first.appendages.wings.presence, "absent");
  assert.deepEqual(first, second);
});

test("3D actors render only canonical powered-lift or glide wing pairs", () => {
  const visual = projectCardCreatureVisualIdentity(trueWingCard);
  const glideAnatomy = {
    ...visual.anatomy,
    appendages: {
      ...visual.appendages,
      wings: { ...visual.appendages.wings, presence: "functional" as const, function: "glide" as const, variant: "glide-membrane-test" }
    }
  };
  const vestigialWingAnatomy = {
    ...visual.anatomy,
    appendages: {
      ...visual.appendages,
      wings: { presence: "vestigial" as const, kind: "wing" as const, function: "glide" as const, variant: "vestigial-wing-test" }
    }
  };

  assert.deepEqual(projectActorWingRenderPlan({ ...visual.anatomy, appendages: projectCardCreatureVisualIdentity(pseudoWingCard).appendages }), { kind: "none", pairCount: 0 });
  assert.deepEqual(projectActorWingRenderPlan(vestigialWingAnatomy), { kind: "none", pairCount: 0 });
  assert.deepEqual(projectActorWingRenderPlan({ ...visual.anatomy, appendages: visual.appendages }), { kind: "functional-wing", pairCount: 2 });
  assert.deepEqual(projectActorWingRenderPlan(glideAnatomy), { kind: "glide-membrane", pairCount: 2 });
});

const trueWingCard = sealCollectedCard({
  formId: "voltray-1",
  ownerReceizId: "visual-identity-owner",
  encounterId: "visual-identity-functional-wing",
  capturedAt: "2026-08-21T12:03:00.000Z"
});

test("creature face proportions and blink timing reach 3D appearance from the sealed genome", () => {
  const genome = deriveBirthGenome({ formId: trueWingCard.manifest.formId, proofDigest: trueWingCard.proof.digest, variant: trueWingCard.manifest.variant.traits });
  const visual = projectCardCreatureVisualIdentity(trueWingCard);
  const appearance = projectCardKaiAppearance(trueWingCard);
  assert.ok("face" in visual, "3D visual identity must include the genome face");
  assert.ok("face" in appearance, "card appearance must retain face traits");
  const face = visual.face as { geometry: unknown; blinkMs: number };
  assert.deepEqual(face.geometry, genome.identity!.faceGeometry);
  assert.equal(face.blinkMs, genome.identity!.behavior.blinkMs);
  assert.deepEqual(appearance.face, visual.face);
});

test("genome face geometry is batched, can close its eyes, and stays below the previous face budget", () => {
  const visual = projectCardCreatureVisualIdentity(trueWingCard);
  const geometry = createWildsCreatureFace(visual.face, "#66aa77", "#bbdd66", "#338855", visual.fingerprint);
  assert.equal(geometry.groups.length, 0);
  assert.ok(geometry.index!.count / 3 < 1808, "detail must fit the previous eleven-mesh face budget");
  for (const name of ["position", "normal", "color", "faceClosed", "faceClosedNormal", "faceOcular"]) {
    const attribute = geometry.getAttribute(name);
    assert.ok(attribute);
    assert.ok(Array.from(attribute.array).every(Number.isFinite));
  }
  const changed = createWildsCreatureFace({ ...visual.face, geometry: { ...visual.face.geometry, cheek: 1.24, eyeSpacing: 1.16, muzzle: 1.18 } }, "#66aa77", "#bbdd66", "#338855", visual.fingerprint);
  assert.notDeepEqual(geometry.getAttribute("position").array, changed.getAttribute("position").array);
  geometry.dispose(); changed.dispose();
});


test("a fused child's inherited colors survive a serialized round trip, collectible gradients and WebGL", () => {
  const second = sealCollectedCard({ formId: "voltray-1", ownerReceizId: "wilds.player.receiz.id", encounterId: "fusion-test-b", capturedAt: "2026-07-13T15:00:00.000Z" });
  const ready = applyWildsInput(initialPlayState, { type: "import-card", asset: second });
  const fused = applyWildsInput(ready, { type: "fuse-cards", parentAId: ready.inventory[0]!.id, parentBId: second.id, inheritance: "balanced", fusedAt: "2026-07-13T17:00:00.000Z" });
  const child = fused.inventory.at(-1)!;
  assert.ok(isLivingCardAsset(child) && child.manifest.birth.kind === "fusion");
  const before = JSON.stringify(child);
  const { palette, anatomy } = projectCardKaiAppearance(child);
  const inherited = currentLivingGenome(child);
  assert.ok(anatomy.expression);
  assert.equal(anatomy.expression.iris, undefined, "do not import one parent's discovery pigment");
  assert.equal(anatomy.expression.markings, undefined);
  assert.equal(anatomy.expression.aura, inherited.auraProfile.kind);
  assert.equal(anatomy.expression.intensity, inherited.auraProfile.intensity);
  assert.equal(anatomy.expression.celebration, inherited.identity!.behavior.celebration);
  assert.deepEqual(palette, currentLivingGenome(child).palette);
  const art = renderWildsCollectibleArt(child, {width:640, height:405});
  for (const value of Object.values(palette)) {
    assert.match(value, /^color-mix/);
    const color = threeCreatureColor(value);
    assert.match(color, /^#[0-9a-f]{6}$/);
    assert.ok(art.includes('stop-color="' + color + '"'));
  }
  assert.doesNotMatch(art, /color-mix|#8ebfaf/);
  assert.equal(JSON.stringify(child), before);
  assert.equal(renderWildsCollectibleArt(JSON.parse(before), {width:640,height:405}), art);
  assert.equal(threeCreatureColor("color-mix(in oklch, color-mix(in oklch, #f00 50%, hsl(0 100% 50%)) 48%, #ff0000)"), "#ff0000");
  assert.equal(threeCreatureColor("color-mix(in oklch, #ff0000 50%, #0000ff)"), "#ba00c2");
});

test("sealed build, marking sites and coat density follow the genome in one repeatable body mesh", () => {
  const visual = projectCardCreatureVisualIdentity(trueWingCard);
  const genome = deriveBirthGenome({formId:trueWingCard.manifest.formId,proofDigest:trueWingCard.proof.digest,variant:trueWingCard.manifest.variant.traits});
  const coat = visual.anatomy.coat!;
  assert.equal(coat.pattern, genome.surface.pattern);
  assert.equal(coat.shoulder, genome.identity!.body.shoulder);
  assert.equal(coat.density, genome.identity!.markings.density);
  for (const site of genome.identity!.markings.placements) assert.equal(coat[site],true);
  const build = (traits: typeof coat) => createWildsCreatureBody(visual.anatomy.body,traits,"#24658c","#ffeecc","#e68143");
  const a = build(coat), b = build(structuredClone(coat)), other = build({...coat, chest:!coat.chest, shoulder:coat.shoulder+.08});
  assert.equal(a.groups.length,0);
  for (const key of ["position","color"]) {
    assert.deepEqual(a.getAttribute(key).array,b.getAttribute(key).array);
    assert.notDeepEqual(a.getAttribute(key).array,other.getAttribute(key).array);
  }
  for (const item of [a,b,other]) item.dispose();
});

test("discovery pigment changes the coat without adding geometry or changing its anchors", () => {
  const visual = projectCardCreatureVisualIdentity(trueWingCard);
  const build = (placement: string) => createWildsCreatureBody(visual.anatomy.body, {
    ...visual.anatomy.coat!, discovery: {motif: "vesica", placement, density: .8, topology: "bloom"}
  }, "#103860", "#ffeed0", "#f06141", "fur");
  const rear = build("spine and tail"), front = build("forehead and chest");
  try {
    assert.deepEqual(rear.getAttribute("position").array, front.getAttribute("position").array);
    assert.notDeepEqual(rear.getAttribute("color").array, front.getAttribute("color").array);
    assert.equal(rear.groups.length, 0);
  } finally {
    rear.dispose();
    front.dispose();
  }
});

test("a standing Umberglide hybrid keeps its portrait paws and bib without changing the inherited skeleton", () => {
  const parent = (n:number) => sealCollectedCard({formId:"umberglide-1",ownerReceizId:"keeper",encounterId:"shell-"+n,capturedAt:"2026-07-13T15:00:00.000Z"});
  const {child} = createLivingChildTransaction({parentA:parent(1),parentB:parent(2),inheritance:"parent_a",
    createdAt:"2026-07-13T17:00:00.000Z",kaiPulse:"12345",fusionSparks:1,sparkId:"spark",recovery:{}});
  const before = JSON.stringify(child);
  for (const card of [child, JSON.parse(before)]) {
    const {anatomy} = projectCardKaiAppearance(card);
    const plan = projectActorBodyPlan(anatomy);
    assert.equal(anatomy.locomotion, "serpentine");
    assert.equal(anatomy.body, "serpentine");
    assert.equal(plan.body,"round");
    assert.equal(plan.standing?.build, "plush");
    assert.deepEqual(plan.footRows,[1]);
    assert.match(renderWildsCollectibleArt(card,{width:640,height:405}), /data-portrait-build="plush"/);
    const torso = createWildsCreatureBody(plan.body,anatomy.coat,"#209754","#3752a8","#534ed3","shell",!!plan.standing);
    assert.ok(Array.from(torso.getAttribute("color").array).some(c=>c>.8));
    for(const mesh of [torso,createPortraitArm("#209754","#3752a8","#ee86aa"),createPortraitTail("#209754","#3752a8","#ee86aa")]) {
      for(const attr of ["position","normal","color"])assert.ok(Array.from(mesh.getAttribute(attr).array).every(Number.isFinite));
      mesh.dispose();
    }
    assert.equal(JSON.stringify(card),before);
  }
  const original = projectActorBodyPlan(projectCardKaiAppearance(parent(1)).anatomy);
  assert.equal(original.body,"serpentine");
  assert.deepEqual(original.footRows,[]);
});

test("each wing root stays buried in the animated torso across the full stroke", () => {
  const material = new THREE.MeshBasicMaterial({side: THREE.BackSide});
  for (const body of ["round","long","winged","armored","serpentine"] as const) {
    const torso = new THREE.Mesh(createWildsCreatureBody(body,undefined,"#184227","#aefd75","#edc55a"),material);
    torso.scale.set(.54,.57,.69);
    torso.rotation.set(.42,-.25,.36);
    torso.updateMatrixWorld();
    for (const kind of ["functional-wing","glide-membrane"] as const) {
      const geometry = wildsCreatureWingGeometry(kind);
      const positions = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
      for (const side of [-1,1]) {
        const hinge = new THREE.Vector3(...creatureWingSocket(body,torso.scale.toArray(),side));
        const direction = new THREE.Vector3(side,0,0).applyQuaternion(torso.quaternion);
        for (let step = -8; step <= 12; step++) {
          const stroke = new THREE.Euler(.15,0,side*step*.1);
          let roots = 0;
          for (let i = 0; i < positions.count; i++) {
            if (uv.getX(i) !== 0) continue;
            const point = new THREE.Vector3().fromBufferAttribute(positions,i);
            point.x *= side;
            point.applyEuler(stroke).add(hinge).applyMatrix4(torso.matrixWorld);
            assert.ok(new THREE.Raycaster(point,direction).intersectObject(torso).length,
              `${body} ${kind} side ${side} root ${i} lost contact at ${step}`);
            roots++;
          }
          assert.equal(roots,9);
        }
      }
    }
    torso.geometry.dispose();
  }
  material.dispose();
});

test("walking paws keep the shared sole height and a single draw for toes and pads", () => {
  for (const plush of [true,false]) {
    const paw = creaturePawGeometry(plush);
    assert.equal(creaturePawGeometry(plush),paw);
    assert.equal(paw.groups.length,0);
    paw.computeBoundingBox();
    assert.ok(Math.abs(paw.boundingBox!.min.y + .172) < .002);
    for (const key of ["position","normal","color"]) assert.ok(Array.from(paw.getAttribute(key).array).every(Number.isFinite));
    assert.ok(paw.index!.count / 3 < 800);
  }
});
