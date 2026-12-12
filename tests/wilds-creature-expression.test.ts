import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { marketFixtureCards } from "../src/features/market/market-fixture-cards";
import { projectCardKaiAppearance } from "../src/features/play/card-kai-appearance";
import { currentLivingGenome } from "../src/features/play/living-card-proof";
import type { LivingCardGenome } from "../src/features/play/living-card-types";
import { renderHeartboundSvg } from "../src/features/play/heartbound-renderer";
import { portraitTraits } from "../src/features/play/wilds-portrait-traits";
import { projectCreatureExpression } from "../src/features/play/wilds-creature-expression";
import { wildsCardArtwork } from "../src/features/play/wilds-card-artwork";

test("individual eye pigment and compatible pupil geometry reach the visible card and world", () => {
  for (const card of marketFixtureCards) {
    const traits = card.manifest.variant.traits;
    assert.ok("identity" in traits);
    const appearance = projectCardKaiAppearance(card);
    const art = wildsCardArtwork(card);
    assert.equal(appearance.anatomy.expression?.iris, traits.identity.palette.eye.css);
    assert.ok(art.includes(`offset=".4" stop-color="${traits.identity.palette.eye.css}"`));
    assert.equal(art.match(/fill="#07122a" transform="scale/g)?.length, 2);
    assert.equal(art.match(/data-heartbound-pupil=/g)?.length, 2);
    assert.deepEqual(projectCardKaiAppearance(JSON.parse(JSON.stringify(card))).anatomy, appearance.anatomy);
  }
});

test("changing one display trait changes rasterized pixels with every seed held constant", async () => {
  // Probe only the display pass on a detached genome. No proof or source is edited.
  const original = currentLivingGenome(marketFixtureCards[0]!);
  const base = renderHeartboundSvg(original, "card", { width: 560, height: 440, title: "Portrait" });
  async function print(edit: (g: LivingCardGenome) => void) {
    const sample = structuredClone(original);
    edit(sample);
    const expression = projectCreatureExpression(sample)!;
    const svg = portraitTraits(base, sample, expression, "test");
    return sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  }
  const control = await print(() => {});
  const probes: Record<string, (g: LivingCardGenome) => void> = {
    pupil: g => { g.presentation!.face.pupil = g.presentation!.face.pupil === "star" ? "crescent" : "star"; },
    highlight: g => { g.presentation!.face.highlight = g.presentation!.face.highlight === "double" ? "diamond" : "double"; },
    gaze: g => { g.identity!.behavior.gaze = g.identity!.behavior.gaze === "shy" ? "bright" : "shy"; },
    ears: g => { g.appendages.ears = g.appendages.ears === "heart-ear-1" ? "heart-ear-3" : "heart-ear-1"; },
    posture: g => { g.identity!.behavior.posture = g.identity!.behavior.posture === "heroic" ? "gentle" : "heroic"; },
    pattern: g => { g.auraProfile.particle = "child-abcdef"; },
    light: g => { g.auraProfile.intensity = .2; },
    celebration: g => { g.identity!.behavior.celebration = g.identity!.behavior.celebration === "spin" ? "leap" : "spin"; }
  };
  for (const [name, edit] of Object.entries(probes)) {
    const pixels = await print(edit);
    assert.ok(!pixels.equals(control), name + " must affect the picture");
  }
});

test("gestures respect inherited anatomy and omit unavailable parts", () => {
  const genome = structuredClone(currentLivingGenome(marketFixtureCards[0]!));
  genome.behavior.signatureGesture = "ear flick";
  assert.equal(projectCreatureExpression(genome)?.greeting, "ear-flick");
  genome.appendages.ears = "none";
  assert.equal(projectCreatureExpression(genome)?.greeting, "proud-nod");
  genome.behavior.signatureGesture = "wing bow";
  assert.equal(projectCreatureExpression(genome)?.greeting, "proud-nod");
  genome.appendages.wings = "pulse-wing-2";
  assert.equal(projectCreatureExpression(genome)?.greeting, "wing-bow");
});

test("transparent thumbnails use the same collectible anatomy, iris and markings without the habitat", async () => {
  const {renderPortableCreatureThumbnail} = await import("../src/features/play/WildsCreatureThumbnail");
  const body = (svg: string) => svg.match(/<svg data-art-layer="creature"[^>]*>([\s\S]*?)<\/svg>/)?.[1]
    ?.replaceAll("wca-mini-", "wca-")
    .replace(/<ellipse cx="280" cy="411" rx="157" ry="21" fill="url\(#[^"]+-pool\)"\/>/, "");
  for (const card of marketFixtureCards) {
    const thumbnail = renderPortableCreatureThumbnail(card);
    const art = wildsCardArtwork(card);
    assert.ok(body(art));
    assert.equal(body(thumbnail), body(art));
    assert.doesNotMatch(thumbnail, /data-art-layer="habitat-/);
    const ids = new Set([...thumbnail.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
    for (const ref of thumbnail.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(ref[1]), ref[1]);
  }
});

test("stage-one living actors keep the carried genome and discovery traits across cold reopen", () => {
  for (const card of marketFixtureCards) {
    const genome = currentLivingGenome(card);
    const before = JSON.stringify(card);
    const appearance = projectCardKaiAppearance(card);
    const expression = appearance.anatomy.expression;
    assert.equal(card.manifest.stage, 1);
    assert.equal(appearance.fingerprint, appearance.discoveryIdentity!.visualFingerprint);
    assert.deepEqual(appearance.face.geometry, genome.identity!.faceGeometry);
    assert.deepEqual(appearance.anatomy.expression, projectCreatureExpression(genome));
    assert.deepEqual(projectCardKaiAppearance(JSON.parse(before)), appearance);
    assert.equal(JSON.stringify(card), before);
    assert.deepEqual(expression?.portraitFace, genome.presentation?.face);
    assert.equal(expression?.paw, genome.presentation?.body.paw);
  }
});
