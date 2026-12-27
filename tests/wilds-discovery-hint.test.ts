import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActiveEncounterState } from "../src/features/play/encounter-state.js";
import { describeWildsTrail, projectWildsDiscoveryHint } from "../src/features/play/wilds-discovery-hint.js";

function hint(layer: "ground" | "air" | "water-column"): ActiveEncounterState {
  return {
    phase: "hint",
    searchedAt: "2026-08-25T12:00:00.000Z",
    searchPoint: { x: 1, z: 2, surfaceWorldY: 3 },
    ownerReceizId: "wildz",
    hotspotId: "hotspot:one",
    familyId: "grove",
    formId: "grove-1",
    cover: "rock",
    proximity: "warm",
    trend: "closer",
    placement: {
      version: "wildz.encounter-placement.v1",
      identity: "placement:one",
      x: 4,
      z: 5,
      layer,
      worldY: 9,
      interactionBand: { minY: 8.2, maxY: 9.8 },
      requiredCapability: layer === "air" ? "flight" : layer === "water-column" ? "swim" : null
    }
  };
}

describe("living discovery hint presentation", () => {
  it("turns an air hint into a directly actionable airborne signal with no ground cover", () => {
    assert.deepEqual(projectWildsDiscoveryHint(hint("air")), {
      medium: "air",
      point: { x: 4, z: 5, surfaceWorldY: 9 },
      showHabitatCover: false,
      activateOnSignal: true
    });
  });

  it("keeps grounded and aquatic clues in their native visual grammar", () => {
    assert.deepEqual(projectWildsDiscoveryHint(hint("ground")), {
      medium: "ground",
      point: { x: 1, z: 2, surfaceWorldY: 3 },
      showHabitatCover: true,
      activateOnSignal: false
    });
    assert.equal(projectWildsDiscoveryHint(hint("water-column"))?.medium, "water");
  });
});

it("grounds clues in the scanned habitat, compass direction and search progress", () => {
  const ground = { ...hint("ground"), trend: null, direction: { x: -1, z: 1 } };
  assert.equal(describeWildsTrail(ground,"Lark",2), "Lark pauses. Pebbles shift SW of the ring.");
  assert.match(describeWildsTrail({ ...ground, trend: "farther" },"Lark",3), /^Back a little/);
  assert.match(describeWildsTrail({ ...ground, proximity: "hot" },"Lark",3), /Tap there/);
  assert.match(describeWildsTrail(hint("air"),"Lark",3), /Tap the ring/);
  assert.match(describeWildsTrail(hint("water-column"),"Lark",3), /Bubbles/);
});

it("keeps the five original press volumes for every habitat in a single geometry", async () => {
  const THREE = await import("three");
  const { createWildsHabitatCover, habitatTones, stoneCover } = await import("../src/features/play/wilds-habitat-cover");
  for (const cover of Object.keys(habitatTones) as (keyof typeof habitatTones)[]) {
    const g = createWildsHabitatCover(cover);
    try {
      const p = g.getAttribute("position"), n = g.getAttribute("normal");
      const uv = g.getAttribute("uv"), color = g.getAttribute("color");
      assert.equal(g.groups.length, 0);
      assert.equal(p.count % 5, 0);
      assert.equal(uv.count, p.count);
      assert.equal(color.count, p.count);
      assert.equal(n.count, p.count);
      const stem = !stoneCover(cover) && cover !== "water" && cover !== "energy";
      const perPiece = stem ? 68 : stoneCover(cover) ? 36 : 80;
      assert.equal((g.index?.count ?? p.count) / 3, 5 * perPiece);
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        assert.ok(Math.abs(v.fromBufferAttribute(n,i).length() - 1) < 1e-5, cover);
        assert.ok(Number.isFinite(uv.getX(i) + uv.getY(i)));
        assert.ok(v.fromBufferAttribute(color,i).lengthSq() > 0);
      }
      for (let i = 0; i < 5; i++) {
        const box = new THREE.Box3();
        for (let j = i*p.count/5; j < (i+1)*p.count/5; j++) box.expandByPoint(v.fromBufferAttribute(p,j));
        const center = new THREE.Vector3((i-2)*.125, .2+Math.abs(i-2)*.04, i%2 ? -.1 : .08);
        assert.ok(box.containsPoint(center), cover);
        if (stem) {
          assert.ok(box.min.y < -.10, "stems remain planted through the bounce");
          assert.ok(box.max.y > .41);
        }
      }
      assert.ok(g.boundingSphere && g.boundingSphere.radius < .75);
    } finally { g.dispose(); }
  }
});

it("shares the dive film with five bubble outlets without a per-frame position upload", async () => {
  const THREE = await import("three");
  const bubbles = await import("../src/features/play/wilds-bubbles");
  const { cloudLightFor } = await import("../src/features/play/wilds-cloud-light");
  const renderer = {} as import("three").WebGLRenderer;
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const readability = { motionScale: 1, threatEmissive: .05 };
  const mounted = mountFrameComponent("src/features/play/WildsWorldCanvas.tsx", ["WaterClue"], {
    ...bubbles, useWildsReadability: () => readability
  });
  function program(compile: ReturnType<typeof bubbles.createBubbleFilm>["compile"]) {
    const shader = { ...THREE.ShaderLib.points, uniforms: {} } as Parameters<typeof compile>[0];
    compile(shader, renderer);
    assert.equal(shader.uniforms.wildsCloudRay, cloudLightFor(renderer).wildsCloudRay);
    assert.match(shader.fragmentShader, /dot\(ray,filmSun.xyz\)/);
    assert.match(shader.vertexShader, /gl_PointSize = size \* diameter/);
    assert.match(shader.fragmentShader, /fwidth\(r\)/);
    const phase = shader.uniforms.wildsBubble!.value as import("three").Vector2;
    return { phase, code: [shader.vertexShader, shader.fragmentShader] };
  }
  const wake = program(bubbles.createBubbleFilm("wake").compile);
  try {
    const points = mounted.render({ column: false });
    const [geometry, material] = points.props.children;
    const positions = geometry.props.children.props.args[0] as Float32Array;
    assert.equal(positions.length, 35 * 3);
    for (let i = 0; i < 5; i++) {
      const centre = new THREE.Vector3().fromArray(positions, 21*i);
      assert.equal(centre.x, (i-2)*.125);
      assert.ok(Math.abs(centre.z - (i%2 ? -.1 : .08)) < 1e-6);
      assert.ok(centre.y < 0);
      for (let j = 1; j <= 6; j++) {
        const bead = new THREE.Vector3().fromArray(positions, 21*i+3*j);
        assert.ok(bead.y > 0 && Math.hypot(bead.x-centre.x, bead.z-centre.z) < .14);
      }
    }
    const surface = program(material.props.onBeforeCompile);
    assert.deepEqual(surface.code, wake.code);
    assert.equal(points.props.raycast(), null);
    assert.equal(material.props.transparent, true);
    assert.equal(material.props.depthWrite, false);
    mounted.frame({}, 12);
    mounted.frame({}, 0);
    assert.deepEqual(surface.phase.toArray(), [1,.05]);
    readability.motionScale = 0;
    mounted.render({ column: false });
    mounted.frame({}, 1/60);
    assert.deepEqual(surface.phase.toArray(), [1,.05]);
    const other = mounted.render({ column: true });
    assert.equal(other.props.children[0].props.children.props.args[0], positions);
    const submerged = program(other.props.children[1].props.onBeforeCompile);
    assert.deepEqual(submerged.code, wake.code);
    assert.deepEqual(submerged.phase.toArray(), [2,0]);
    assert.deepEqual(wake.phase.toArray(), [0,0]);
  } finally { mounted.unmount(); }
});

it("keeps the water clue's hit area and click travel limit independent of the film", async () => {
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const cover = await import("../src/features/play/wilds-habitat-cover");
  const WaterClue = () => null;
  const mounted = mountFrameComponent("src/features/play/WildsWorldCanvas.tsx", ["HabitatCover"], {
    ...cover, WaterClue, useWildsReadability: () => ({ threatEmissive: 0 }),
    useWildsNaturalTexture: () => null, useWildsRockTexture: () => null
  });
  let searches = 0;
  const onActivate = () => { searches++; };
  try {
    for (const layer of ["surface", "seabed", "water-column"]) {
      const group = mounted.render({ cover: "water", layer, open: false, onActivate });
      mounted.flushEffects();
      const [gap, shapes] = group.props.children;
      assert.equal(gap.props.visible, false);
      assert.equal(gap.props.children.props.args[0], .49);
      const [proxy, bubbles] = shapes.props.children;
      assert.equal(proxy.props.visible, false);
      assert.equal(proxy.props.geometry.attributes.position.count, 5*80*3);
      assert.equal(bubbles.type, WaterClue);
      assert.equal(bubbles.props.column, layer !== "surface");
      group.props.onClick({ stopPropagation() {}, delta: 7 });
      group.props.onClick({ stopPropagation() {}, delta: 6 });
    }
    assert.equal(searches, 3);
  } finally { mounted.unmount(); }
});
