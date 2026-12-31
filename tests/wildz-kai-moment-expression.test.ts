import assert from "node:assert/strict";
import test from "node:test";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { projectKaiWorldExpression } from "../src/features/play/kai-moment-expression";

test("Kai world expression is a pure projection of the canonical moment", () => {
  const moment = deriveKaiKlokMoment({ occurredAt: "2026-07-16T22:00:00.000Z", authority: "world" });
  const first = projectKaiWorldExpression(moment);
  const second = projectKaiWorldExpression(moment);
  assert.deepEqual(first, second);
  assert.equal(first.accent, moment.accent);
  assert.equal(first.particles.geometrySides, moment.sides);
  assert.ok(first.atmosphericInfluence > 0 && first.atmosphericInfluence <= 0.18);
  assert.equal(first.dayProgress, moment.dayProgress);
  assert.ok(first.sun.elevation >= -0.5 && first.sun.elevation <= 1);
  assert.ok(first.sky.luminance >= 0.2 && first.sky.luminance <= 1);
  assert.equal(first.transitionKey.ark.endsWith(`:${moment.arkIndex}`), true);
});

test("Kai day begins at sunrise and remains continuously readable", () => {
  const genesis = deriveKaiKlokMoment({ occurredAt: "2024-05-10T06:45:41.888Z", authority: "world" });
  const sunrise = projectKaiWorldExpression(genesis);
  assert.equal(sunrise.dayPhase, "sunrise");
  assert.equal(sunrise.dayProgress, 0);
  assert.ok(sunrise.sun.elevation >= 0);
  assert.ok(sunrise.sun.elevation < 0.1, "00:00:00 is horizon sunrise, never the solar peak");
  assert.ok(sunrise.sky.luminance >= 0.2);

  const midday = projectKaiWorldExpression({
    ...genesis,
    beat: 12,
    ark: "Harmonize",
    arkIndex: 2,
    arkProgress: 0,
    dayProgress: 2 / 6,
    latticeCoordinate: "12:00:00"
  });
  assert.equal(midday.dayPhase, "midday");
  assert.ok(midday.sun.elevation > 0.85, "the peak belongs to midday, not 00:00:00");

  const samples = Array.from({ length: 72 }, (_, index) => ({
    ...genesis,
    dayProgress: index / 72,
    arkIndex: Math.floor(index / 12),
    arkProgress: (index % 12) / 12,
    ark: (["Ignite", "Integrate", "Harmonize", "Reflekt", "Purify", "Dream"] as const)[Math.floor(index / 12)]!
  }));
  for (const sample of samples) {
    const expression = projectKaiWorldExpression(sample);
    assert.ok(expression.atmosphericInfluence <= 0.18);
    assert.ok(expression.sky.luminance >= 0.06);
    assert.ok(expression.particles.opacity >= 0 && expression.particles.opacity <= 1);
  }
});

test("Dream becomes a genuinely dark star-lit night before a short predawn", () => {
  const genesis = deriveKaiKlokMoment({ occurredAt: "2024-05-10T06:45:41.888Z", authority: "world" });
  const deepNightMoment = {
    ...genesis,
    beat: 30,
    ark: "Dream",
    arkIndex: 5,
    arkProgress: 0,
    dayProgress: 5 / 6,
    latticeCoordinate: "30:00:00"
  } as const;
  const deepNight = projectKaiWorldExpression(deepNightMoment);
  assert.equal(deepNight.dayPhase, "night");
  assert.ok(deepNight.sky.luminance <= 0.1);
  assert.ok(deepNight.sun.elevation < 0);
  assert.ok(deepNight.sun.intensity <= 0.05);
  assert.ok(deepNight.night.amount >= 0.95);
  assert.ok(deepNight.night.starOpacity >= 0.9);
  assert.ok(deepNight.night.constellationOpacity >= 0.75);
  assert.ok(deepNight.celestial.moon.intensity > deepNight.sun.intensity);
  assert.ok(deepNight.lighting.rim > deepNight.lighting.hemisphere);

  const predawn = projectKaiWorldExpression({
    ...deepNightMoment,
    arkProgress: 0.9,
    dayProgress: 0.99
  });
  assert.equal(predawn.dayPhase, "night");
  assert.ok(predawn.night.predawn > 0);
  assert.ok(predawn.night.amount < deepNight.night.amount);
  assert.ok(predawn.night.starOpacity < deepNight.night.starOpacity);
  assert.ok(predawn.sky.luminance > deepNight.sky.luminance);
});

test("Kai sunrise crosses the horizon at the exact micro-pulse for every altitude",async()=>{
  const {deriveKaiKlokMomentFromUPulse,KAI_N_DAY_MICRO}=await import("../src/features/play/kai-klok-moment");
  const {readFileSync}=await import("node:fs");
  const {Matrix4,Vector3,Matrix3}=await import("three");
  const day = Number(KAI_N_DAY_MICRO);
  const sunAt=(uPulse:number)=>projectKaiWorldExpression(deriveKaiKlokMomentFromUPulse({uPulse,authority:"world"})).sun;
  for(const boundary of [day,day*5,day*100]) {
    assert.ok(sunAt(boundary-1).elevation<0);
    assert.equal(sunAt(boundary).elevation,0);
    assert.ok(sunAt(boundary+1).elevation>0);
  }
  const rise=sunAt(0), noon=sunAt(Math.round(day/3)), set=sunAt(Math.round(2*day/3));
  assert.ok(Math.abs(set.azimuth-rise.azimuth-Math.PI)<1e-8);
  assert.ok(noon.elevation>.91);
  const ray=new Vector3(Math.cos(rise.azimuth)*8,rise.elevation*9,Math.sin(rise.azimuth)*8).normalize();
  for (const height of [-100,0,1.85,10000]) {
    const view = new Matrix4().makeTranslation(0,-height,0);
    assert.equal(ray.clone().applyMatrix3(new Matrix3().setFromMatrix4(view)).y,0);
  }
  const sky=readFileSync("src/features/play/WildsCelestialSky.tsx","utf8");
  assert.match(sky,/mat3\(viewMatrix\) \* position/);
  assert.match(sky,/dot\(ray, uDisc\.xyz\)/);
});

test("the sky, outdoor shadow light and beams share one seasonal Kai bearing", async () => {
  const { deriveKaiKlokMomentFromUPulse, KAI_N_DAY_MICRO, KAI_DAYS_PER_YEAR } = await import("../src/features/play/kai-klok-moment");
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const { Vector3 } = await import("three");
  const path = "src/features/play/WildsAtmosphere.tsx";
  const key = mountFrameComponent(path, ["useWildsCelestialKey"]);
  const shafts = mountFrameComponent(path, ["SunShafts"]);
  const day = Number(KAI_N_DAY_MICRO);
  const at = (uPulse: number) => key.render(projectKaiWorldExpression(
    deriveKaiKlokMomentFromUPulse({ uPulse, authority: "world" })
  ));
  const noon = (d: number) => at(d * day + Math.round(day / 3)).direction.y;
  try {
    for (let d = 0; d < KAI_DAYS_PER_YEAR; d++) {
      const start = d * day;
      const dawn = at(start);
      assert.equal(dawn.direction.y, 0);
      assert.equal(dawn.disc.w, 1);
      assert.ok(at(start + 1).direction.y > 0);
      const morning = at(start + Math.round(day / 6));
      const afternoon = at(start + Math.round(day / 2));
      assert.ok(morning.direction.z < 0 && afternoon.direction.z > 0);
      assert.ok(noon(d) > Math.max(morning.direction.y, afternoon.direction.y));
      for (const light of [dawn, morning, afternoon]) {
        const ray = new Vector3().fromArray(light.position).normalize();
        assert.ok(ray.distanceTo(new Vector3().copy(light.disc)) < 1e-12);
        const beam = shafts.render({ direction: light.direction, strength: 1, color: "#fff" });
        assert.ok(ray.distanceTo(new Vector3(0,1,0).applyQuaternion(beam.props.quaternion)) < 1e-12);
      }
      assert.ok(at(start + day - 1).direction.distanceTo(at(start + day).direction) < 1e-8);
    }
    const quarter = KAI_DAYS_PER_YEAR / 4;
    assert.ok(noon(quarter) > noon(0) && noon(0) > noon(3 * quarter));
    assert.equal(noon(0), noon(2 * quarter));
    assert.equal(noon(0), noon(KAI_DAYS_PER_YEAR));
    assert.ok(at(quarter * day).direction.x < 0 && at(3 * quarter * day).direction.x > 0);
  } finally {
    shafts.unmount();
    key.unmount();
  }
});

test("Kai Luna follows the exact 42-day oscillator across every month, including year wrap", async () => {
  const {deriveKaiKlokMomentFromUPulse,KAI_N_DAY_MICRO,KAI_DAYS_PER_MONTH,KAI_MONTHS_PER_YEAR} = await import("../src/features/play/kai-klok-moment");
  const day = Number(KAI_N_DAY_MICRO), month = day * KAI_DAYS_PER_MONTH;
  const moonAt = (uPulse: number) => projectKaiWorldExpression(deriveKaiKlokMomentFromUPulse({uPulse,authority:"world"})).celestial.moon;
  for (let i=0; i<=KAI_MONTHS_PER_YEAR; i++) {
    const start = i * month;
    assert.equal(moonAt(start).light, 1);
    assert.equal(moonAt(start+21*day).light, 0);
    assert.equal(moonAt(start+21*day-1).waxing, false);
    assert.equal(moonAt(start+21*day).waxing, true);
    for (const fraction of [.25,.75]) {
      assert.ok(Math.abs(moonAt(start+Math.round(month*fraction)).light-.5)<1e-10);
    }
    const fullNight = moonAt(start+Math.round(day*5/6));
    const darkNight = moonAt(start+21*day+Math.round(day*5/6));
    assert.ok(fullNight.elevation>.6 && fullNight.intensity>.25);
    assert.ok(darkNight.elevation<0 && darkNight.intensity===0);
  }
});
