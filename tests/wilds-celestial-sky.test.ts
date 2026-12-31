import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  projectWildsConstellation,
  projectWildsConstellationStars,
  projectWildsStarField
} from "../src/features/play/wilds-celestial-model";

test("the Wilds star field is deterministic and tier-bounded", () => {
  const expectedCounts = { low: 96, medium: 160, high: 240 } as const;
  for (const tier of ["low", "medium", "high"] as const) {
    const first = projectWildsStarField(tier);
    const second = projectWildsStarField(tier);
    assert.equal(first.count, expectedCounts[tier]);
    assert.deepEqual(first.positions, second.positions);
    assert.deepEqual(first.brightness, second.brightness);
    assert.equal(first.positions.length, first.count * 3);
    for (let index = 0; index < first.positions.length; index += 3) {
      const radius = Math.hypot(first.positions[index]!, first.positions[index + 1]!, first.positions[index + 2]!);
      assert.ok(radius >= 44.9 && radius <= 47.1, `star ${index / 3} escaped the celestial shell`);
      assert.ok(first.positions[index + 1]! >= 1.8, `star ${index / 3} fell below the playable horizon`);
    }
  }
  const model = readFileSync("src/features/play/wilds-celestial-model.ts", "utf8");
  const sky = readFileSync("src/features/play/WildsCelestialSky.tsx", "utf8");
  assert.doesNotMatch(model, /Math\.random|Date\.now|performance\.now/);
  assert.doesNotMatch(sky, /Date\.now|performance\.now/);
  assert.match(sky, /expression\.dayProgress \* Math\.PI \* 2/);
});

test("each Kai Ark/day phase has a stable authored constellation", () => {
  const phases = ["sunrise", "morning", "midday", "afternoon", "twilight", "night"] as const;
  const signatures = phases.map((phase) => {
    const first = projectWildsConstellation(phase);
    assert.deepEqual(first, projectWildsConstellation(phase));
    assert.ok(first.segmentCount >= 4);
    assert.equal(first.positions.length, first.segmentCount * 6);
    const vertices = (p: Float32Array) => new Set(Array.from({ length: p.length / 3 }, (_, i) => p.slice(i*3, i*3+3).join(",")));
    const stars = projectWildsConstellationStars(phase);
    assert.deepEqual(vertices(stars), vertices(first.positions));
    assert.equal(stars.length, 3 * vertices(stars).size);
    return [...first.positions].map((value) => value.toFixed(3)).join(":");
  });
  assert.equal(new Set(signatures).size, phases.length);
});

test("cloud noise is deterministic and the next altitude slice joins across tile boundaries", async () => {
  const { createWildsCloudNoise } = await import("../src/features/play/wilds-cloud-bank");
  const a = createWildsCloudNoise(), b = createWildsCloudNoise();
  try {
    const {data,width,height} = a.image;
    assert.deepEqual(data,b.image.data);
    assert.ok(data);
    assert.equal(data.byteLength,32768);
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      assert.equal(data[2*(x+width*y)+1], data[2*((x+37)%width+width*((y+17)%height))]);
    }
  } finally { a.dispose(); b.dispose(); }
});

test("the red four-sided Kai moment never draws a foreground polygon or constellation lines", async () => {
  const { deriveKaiKlokMoment } = await import("../src/features/play/kai-klok-moment");
  const { projectKaiWorldExpression, kaiTransition } = await import("../src/features/play/kai-moment-expression");
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const { showAmbientMotes } = await import("../src/features/play/wilds-snow");
  const { Group } = await import("three");
  const moment = deriveKaiKlokMoment({ occurredAt: "2026-12-14T23:53:21.000Z", authority: "local" });
  assert.equal(moment.accent, "#CC3F3F");
  assert.equal(moment.sides, 4);
  const field = { weather: { temperature: .2, snow: false, precipitation: 0 } };
  const mounted = mountFrameComponent("src/features/play/WildsKaiAtmosphereGeometry.tsx", ["WildsKaiAtmosphereGeometry"], {
    performance, kaiTransition, showAmbientMotes, wildsFieldForScene: () => field
  });
  const children = {}, submerged = { current: false };
  const node = mounted.render({ expression: projectKaiWorldExpression(moment), qualityProfile: { reducedMotion: false }, children, submerged });
  assert.equal(node.type, "group");
  assert.equal(node.props.children, children);
  const group = node.props.ref.current = new Group();
  mounted.flushEffects();
  mounted.frame();
  assert.equal(group.visible, false);
  field.weather.temperature = .6;
  mounted.frame();
  assert.equal(group.visible, true);
  submerged.current = true;
  mounted.frame();
  assert.equal(group.visible, false);
  mounted.unmount();
  const sky = readFileSync("src/features/play/WildsCelestialSky.tsx", "utf8");
  assert.doesNotMatch(sky, /<lineSegments|<lineBasicMaterial/);
  assert.match(sky, /<points geometry=\{constellationGeometry\}/);
});

test("catalog sky keeps both poles, the Orion belt and the seasonal sidereal drift", async () => {
  const {Vector3,Euler} = await import("three");
  const {deriveKaiKlokMomentFromUPulse,KAI_N_DAY_MICRO,KAI_DAYS_PER_YEAR} = await import("../src/features/play/kai-klok-moment");
  const {projectKaiWorldExpression} = await import("../src/features/play/kai-moment-expression");
  const sky = projectWildsStarField("high",true);
  const points = Array.from({length:sky.count},(_,i)=>new Vector3().fromArray(sky.positions,3*i));
  assert.ok(points.some(p=>p.y< -44) && points.some(p=>p.y>45));
  assert.equal(new Set(points.map(p=>p.toArray().join(","))).size, sky.count);
  const orion = projectWildsConstellationStars("night");
  const belt = [2,3,4].map(i=>new Vector3().fromArray(orion,i*3));
  const span = belt[0]!.angleTo(belt[2]!) * 180/Math.PI;
  assert.ok(span>2.6 && span<2.9);
  const night = (d:number) => projectKaiWorldExpression(deriveKaiKlokMomentFromUPulse({
    uPulse:Math.round((d+5/6)*Number(KAI_N_DAY_MICRO)),authority:"world"
  }));
  const turn = (d:number) => {
    const e = night(d);
    return new Euler(0,-2*Math.PI*(e.dayProgress+e.celestial.yearProgress-1/3),Math.atan(.92*9/8),"ZYX");
  };
  const axis = new Vector3(0,1,0).applyEuler(turn(0));
  assert.ok(axis.distanceTo(new Vector3(0,1,0).applyEuler(turn(1)))<1e-12);
  assert.ok(belt[0]!.clone().applyEuler(turn(0)).distanceTo(belt[0]!.clone().applyEuler(turn(KAI_DAYS_PER_YEAR)))<1e-10);
  const delta = night(1).celestial.yearProgress-night(0).celestial.yearProgress;
  assert.ok(Math.abs(delta-1/KAI_DAYS_PER_YEAR)<1e-12);
});
