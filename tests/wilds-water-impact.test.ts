import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { wildsSplashStrength } from "../src/features/play/wilds-contact-motion";
import { createWildsContactRipple, createWildsWaterImpact } from "../src/features/play/wilds-water-impact";
import { mountFrameComponent } from "./support/frame-component-harness";

test("the contact wave has two soft closed crests in the same RGBA format as the splash", () => {
  const wave = createWildsContactRipple();
  const { thetaSegments, phiSegments } = wave.parameters;
  const positions = wave.getAttribute("position");
  const colors = wave.getAttribute("color");
  assert.equal(colors.itemSize, 4);
  assert.equal(positions.count, colors.count);
  assert.equal(wave.getIndex()!.count, thetaSegments * phiSegments * 6);
  for (let i = 0; i <= thetaSegments; ++i) {
    let previous = 0, crests = 0;
    for (let j = 0; j <= phiSegments; ++j) {
      const k = j * (thetaSegments + 1) + i;
      const radius = Math.hypot(positions.getX(k), positions.getY(k));
      assert.ok(radius > previous && radius <= 1.02 && Math.abs(positions.getZ(k)) < .006);
      previous = radius;
      const opacity = colors.getW(k);
      assert.ok(opacity >= 0 && opacity <= 1);
      if (j === 0 || j === phiSegments) assert.equal(opacity, 0);
      else if (opacity > colors.getW(k - thetaSegments - 1) && opacity > colors.getW(k + thetaSegments + 1)) ++crests;
      if (i === thetaSegments) {
        for (const attr of [positions, colors]) {
          assert.deepEqual(Array.from(attr.array.slice(k * attr.itemSize, (k + 1) * attr.itemSize)),
            Array.from(attr.array.slice((k - i) * attr.itemSize, (k - i + 1) * attr.itemSize)));
        }
      }
    }
    assert.equal(crests, 3); // Two illuminated crests separated by a dark trough.
  }
  wave.dispose();
});

test("a wading step reuses the splash program settings, honours still mode and leaves no emitter", () => {
  let now = 100;
  const mounted = mountFrameComponent("src/features/play/WildsGroundContactEffects.tsx", ["WildsGroundContactEffects"],
    { createWildsContactRipple, createWildsWaterImpact, wildsSplashStrength, performance: { now: () => now } },
    ["BURST_SIZE", "BURST_DURATION_MS", "DUST"]);
  const props = {
    boot: { surface: "shallow-water", spaceId: "lake", atMs: now, x: 11, y: 1, z: -11, reach: 4 },
    player: { x: 10, z: -9 }, landing: { current: { speed: 0 } }, spaceId: "lake", floorY: 1,
    profile: { particles: 1, reducedMotion: false }, suspended: false
  };
  const [splash, particles, ripple] = mounted.render(props).props.children;
  const wave = ripple.props.geometry as THREE.RingGeometry;
  const impact = splash.props.children[0].props.object as THREE.BufferGeometry;
  assert.equal(impact.getAttribute("color").itemSize, wave.getAttribute("color").itemSize);
  assert.equal(ripple.props.children.type, "meshBasicMaterial");
  assert.deepEqual(ripple.props.children, splash.props.children[1]);
  assert.equal(ripple.props.children.props.vertexColors, true);
  assert.equal(ripple.props.children.props.forceSinglePass, true);
  const ring = ripple.props.ref.current = new THREE.Mesh(wave, new THREE.MeshBasicMaterial());
  const spray = splash.props.ref.current = { visible: false, position: new THREE.Vector3() };
  particles.props.ref.current = new THREE.InstancedMesh(undefined, undefined, 24);
  let disposed = 0;
  for (const g of [wave, impact]) g.addEventListener("dispose", () => ++disposed);
  try {
    mounted.flushEffects();
    mounted.frame();
    assert.ok(spray.visible && ring.visible);
    assert.deepEqual(ring.position.toArray(), [1, .025, -2]);
    assert.equal(ring.material.opacity, .43);
    assert.equal(ring.scale.x, .22);
    now += 90;
    props.profile.reducedMotion = true;
    assert.equal(mounted.render(props).props.children[2].props.geometry, wave);
    mounted.frame();
    assert.ok(!spray.visible && ring.visible);
    assert.equal(ring.scale.x, .54);
    assert.equal(ring.material.opacity, .43 * .75);
    mounted.render({ ...props, suspended: true });
    mounted.frame();
    assert.ok(!ring.visible && !spray.visible);
    now += 270;
    mounted.render(props);
    mounted.frame();
    assert.ok(!ring.visible && !spray.visible);
  } finally {
    mounted.unmount();
    ring.material.dispose();
    particles.props.ref.current.dispose();
  }
  assert.equal(disposed, 2);
});

test("water entry reuses its geometry, forms a translucent crest and clears after the last drop", () => {
  const { geometry, update } = createWildsWaterImpact();
  const positions = geometry.getAttribute("position");
  const colors = geometry.getAttribute("color");
  const index = geometry.getIndex()!;
  const crest = () => {
    let height = 0;
    const {start, count} = geometry.drawRange;
    assert.ok(start + count <= index.count);
    for (let i = start; i < start + count; ++i) {
      const vertex = index.getX(i);
      assert.ok(vertex < positions.count);
      height = Math.max(height, positions.getY(vertex));
      assert.ok(colors.getW(vertex) >= 0 && colors.getW(vertex) <= 1);
    }
    return height;
  };
  assert.equal(update(80, 0, true, .75), true);
  const step = crest();
  assert.ok(step > 0 && step < .28);
  assert.equal(update(180, 1, false, .75), true);
  assert.ok(crest() > step * 4);
  assert.ok(colors.getW(1) > 0 && colors.getW(1) < 1);
  const count = geometry.drawRange.count;
  update(180, 1, false, .35);
  assert.ok(geometry.drawRange.count < count);
  assert.equal(update(1100, 1, false, 1), false);
  assert.equal(geometry.drawRange.count, 0);
  assert.equal(geometry.getAttribute("position"), positions);
  assert.equal(geometry.getAttribute("color"), colors);
  assert.equal(geometry.getIndex(), index);
  geometry.dispose();
});
