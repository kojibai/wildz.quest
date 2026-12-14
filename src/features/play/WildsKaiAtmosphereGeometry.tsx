"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { showAmbientMotes } from "./wilds-snow";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { kaiTransition, type KaiTransitionKind, type KaiWorldExpression } from "./kai-moment-expression";
import type { WildsQualityProfile } from "./wilds-quality-profile";

export function WildsKaiAtmosphereGeometry({ expression, qualityProfile }: { expression: KaiWorldExpression; qualityProfile: WildsQualityProfile }) {
  const group = useRef<THREE.Group>(null);
  const priorKey = useRef<KaiWorldExpression["transitionKey"] | null>(null);
  const transition = useRef<{ kind: KaiTransitionKind; startedAt: number } | null>(null);
  const dayKey = expression.transitionKey.day;
  const beatKey = expression.transitionKey.beat;
  const arkKey = expression.transitionKey.ark;
  const count = Math.max(4, Math.min(16, Math.round(expression.particles.geometrySides * Math.max(0.45, qualityProfile.particles))));
  const points = useRef<THREE.InstancedMesh>(null);
  const pointMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const ringMaterial = useRef<THREE.MeshBasicMaterial>(null);
  useLayoutEffect(() => {
    const batch = points.current;
    if (!batch) return;
    const matrix = new THREE.Matrix4(), color = new THREE.Color();
    for (let i=0; i<count; i++) {
      const angle = i / count * Math.PI * 2, radius = 2.2 + (i % 2) * .18;
      const size = .025 + (i % 3) * .008;
      matrix.makeScale(size,size,size).setPosition(Math.cos(angle)*radius, Math.sin(angle*2)*.18, Math.sin(angle)*radius);
      batch.setMatrixAt(i, matrix);
      batch.setColorAt(i, color.set(i % 2 ? expression.sky.tint : expression.accent));
    }
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
  }, [count, expression.accent, expression.sky.tint]);
  useEffect(() => {
    const next = { day: dayKey, beat: beatKey, ark: arkKey };
    const kind = kaiTransition(priorKey.current, next);
    priorKey.current = next;
    if (kind && !qualityProfile.reducedMotion) transition.current = { kind, startedAt: performance.now() };
  }, [arkKey, beatKey, dayKey, qualityProfile.reducedMotion]);
  useFrame(({scene}, delta) => {
    if (!group.current) return;
    if (points.current) points.current.visible = showAmbientMotes(wildsFieldForScene(scene)?.weather);
    if (!qualityProfile.reducedMotion) group.current.rotation.y += delta * expression.particles.speed * 0.025;
    const active = transition.current;
    const progress = active ? Math.min(1, (performance.now() - active.startedAt) / (active.kind === "ark" ? 1_100 : 480)) : 1;
    const breath = active && progress < 1 ? Math.sin(progress * Math.PI) * (active.kind === "ark" ? 0.12 : 0.045) : 0;
    if (qualityProfile.particles > 0.35) group.current.scale.setScalar(1 + breath);
    const opacity = expression.particles.opacity * (1 + breath * 2);
    if (ringMaterial.current) ringMaterial.current.opacity = Math.min(1, opacity * .18);
    if (pointMaterial.current) pointMaterial.current.opacity = Math.min(1, opacity * .55);
    if (progress >= 1) transition.current = null;
  });
  return (
    <group name={`kai-ark-geometry-${expression.dayPhase}`} position={[0, 4.6, -4]} ref={group}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.12, 2.14, count]} />
        <meshBasicMaterial ref={ringMaterial} color={expression.accent} depthWrite={false} opacity={expression.particles.opacity * 0.18} side={THREE.DoubleSide} transparent />
      </mesh>
      <instancedMesh ref={points} args={[undefined, undefined, count]}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial ref={pointMaterial} depthWrite={false} opacity={expression.particles.opacity * .55} transparent />
      </instancedMesh>
    </group>
  );
}
