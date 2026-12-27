"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { WILDS_QUARRY_STRIKE_MS, WILDS_QUARRY_WINDUP_MS, wildsQuarryStrikeIndex, wildsSplashStrength, type WildsLandingContact } from "./wilds-contact-motion";
import { createWildsContactRipple, createWildsWaterImpact } from "./wilds-water-impact";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { projectWildsHarvestWorkPhase, type WildsActiveWorkSource } from "./wilds-work-presentation";
import type { WildsQualityProfile } from "./wilds-quality-profile";
import type { WildsPresenceMotion } from "./wilds-presence-motion";

const BURST_SIZE = 12;
const BURST_DURATION_MS = 300;
const CHIP = new THREE.Color("#e3b573");
const DUST = new THREE.Color("#ba9870");
const RAYS = Array.from({ length: BURST_SIZE }, (_, index) => {
  const angle = index * 2.399963;
  const reach = .85 + (index % 4) * .22;
  return { x: Math.cos(angle) * reach, z: Math.sin(angle) * reach, up: .85 + (index % 5) * .22, size: .029 + (index % 3) * .009 };
});

function writeBurst(
  mesh: THREE.InstancedMesh, scratch: THREE.Object3D, start: number, count: number, age: number,
  x: number, y: number, z: number, chips: boolean, reducedMotion: boolean
) {
  const t = reducedMotion ? .07 : .025 + age / 1_000;
  const fade = 1 - age / BURST_DURATION_MS;
  const burstSpeed = chips ? 1.7 : .93;
  for (let i = 0; i < count; i++) {
    const ray = RAYS[i]!;
    scratch.position.set(
      x + ray.x * t * burstSpeed,
      y + Math.max(0, ray.up * t * burstSpeed - t * t * (chips ? 6 : 2.7)),
      z + ray.z * t * burstSpeed
    );
    scratch.rotation.set(t * (5 + i), i * .7, t * (4 - i));
    scratch.scale.setScalar(ray.size * fade * (chips ? 1.4 : 1));
    scratch.updateMatrix();
    mesh.setMatrixAt(start + i, scratch.matrix);
    mesh.setColorAt(start + i, chips ? CHIP : DUST);
  }
}

export function WildsGroundContactEffects({ boot, landing, presenceMotion, work, player, floorY, spaceId, siteRuntime, profile, suspended }: {
  landing: RefObject<WildsLandingContact>;
  boot?: WildsPresenceMotion["contact"];
  presenceMotion?: WildsPresenceMotion;
  work?: WildsActiveWorkSource | null;
  player: Readonly<{ x: number; z: number }>;
  floorY: number;
  spaceId: string;
  siteRuntime: WildsSiteRuntimeProjection;
  profile: WildsQualityProfile;
  suspended: boolean;
}) {
  const water = useMemo(createWildsWaterImpact, []);
  const wave = useMemo(createWildsContactRipple, []);
  useLayoutEffect(() => () => {
    water.geometry.dispose();
    wave.dispose();
  }, [water, wave]);
  const splash = useRef<THREE.Mesh>(null);
  const particles = useRef<THREE.InstancedMesh>(null);
  const ripple = useRef<THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>>(null);
  const scratch = useMemo(() => new THREE.Object3D(), []);
  const stone = work?.kind === "stone" && spaceId === "wildz.space.outer.v1" ? work : null;
  const stoneY = useMemo(() => stone
    ? wildsSiteRuntimeGroundY(siteRuntime, spaceId, stone.position.x, stone.position.z, stone.position.y) + .32
    : 0, [siteRuntime, spaceId, stone]);
  const count = Math.min(BURST_SIZE, Math.max(3, Math.round(BURST_SIZE * profile.particles)));

  useLayoutEffect(() => {
    const mesh = particles.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, DUST);
    mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
  }, []);

  useFrame(() => {
    const mesh = particles.current;
    const ring = ripple.current;
    if (!mesh || !ring) return;
    const now = performance.now();
    const contact = landing.current;
    const landingAge = contact.spaceId === spaceId ? now - contact.atMs : Infinity;
    const footfall = boot ?? presenceMotion?.contact;
    const wadeAge = footfall?.surface === "shallow-water" && !footfall.landing && footfall.spaceId === spaceId ? now - footfall.atMs : Infinity;
    const strength = wildsSplashStrength(contact.speed);
    const duration = 480 + strength * 510;
    const landedInWater = contact.surface === "water" && landingAge >= 0 && landingAge < duration;
    const rippleAt = landedInWater ? contact : footfall;
    const rippleActive = !suspended && (landedInWater || (wadeAge >= 0 && wadeAge < 360));
    ring.visible = rippleActive;
    if (rippleActive && rippleAt) {
      const progress = landedInWater ? landingAge / duration : wadeAge / 360;
      ring.position.set(rippleAt.x - player.x, rippleAt.y - floorY + .025, rippleAt.z - player.z);
      ring.scale.setScalar(profile.reducedMotion ? .54 : .22 + progress * (landedInWater ? .86 + strength * 1.32 : .44));
      ring.material.opacity = (landedInWater ? .66 : .43) * (1 - progress);
    }

    let strikeAge = Infinity;
    const arrival = stone?.arrival?.atMs;
    if (!suspended && stone && arrival != null && projectWildsHarvestWorkPhase(stone, now) === "work") {
      const elapsed = now - arrival;
      const strike = wildsQuarryStrikeIndex(elapsed);
      if (strike >= 0) strikeAge = elapsed - WILDS_QUARRY_WINDUP_MS - strike * WILDS_QUARRY_STRIKE_MS;
    }
    const dustActive = !suspended && contact.surface === "ground" && landingAge >= 0 && landingAge < BURST_DURATION_MS;
    const chipsActive = strikeAge < BURST_DURATION_MS;
    const spray = splash.current;
    if (spray) {
      spray.visible = false;
      if (rippleActive && rippleAt && !profile.reducedMotion && (landedInWater || (wadeAge < 210 && footfall && footfall.reach > 3))) {
        spray.position.set(rippleAt.x - player.x, rippleAt.y - floorY + .035, rippleAt.z - player.z);
        spray.visible = water.update(landedInWater ? landingAge : wadeAge, strength, !landedInWater, profile.particles);
      }
    }
    mesh.visible = dustActive || chipsActive;
    if (!mesh.visible) return;
    if (dustActive) writeBurst(mesh, scratch, 0, count, landingAge,
      contact.x - player.x, contact.y - floorY + .065, contact.z - player.z, false, profile.reducedMotion);
    if (chipsActive && stone) writeBurst(mesh, scratch, dustActive ? count : 0, count, strikeAge,
      stone.position.x - player.x, stoneY - floorY, stone.position.z - player.z, true, profile.reducedMotion);
    mesh.count = count * (Number(dustActive) + Number(chipsActive));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <>
    <mesh name="wilds-water-impact" ref={splash} visible={false} frustumCulled={false} raycast={() => {}} renderOrder={2}>
      <primitive object={water.geometry} attach="geometry" />
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
    <instancedMesh name="wilds-contact-particles" args={[undefined, undefined, BURST_SIZE * 2]} ref={particles} visible={false} frustumCulled={false} raycast={() => {}}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial />
    </instancedMesh>
    <mesh name="wilds-contact-ripple" ref={ripple} geometry={wave} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={() => {}}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
  </>;
}
