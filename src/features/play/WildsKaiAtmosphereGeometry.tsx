"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { showAmbientMotes } from "./wilds-snow";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { kaiTransition, type KaiTransitionKind, type KaiWorldExpression } from "./kai-moment-expression";
import type { WildsQualityProfile } from "./wilds-quality-profile";

// Carry the Kai pulse on the existing ambient motes. A local polygon can
// pass between a high camera and the landscape, even on a distant summit.
export function WildsKaiAtmosphereGeometry({ expression, qualityProfile, submerged, children, paused = false }: {
  paused?: boolean;
  expression: KaiWorldExpression;
  qualityProfile: WildsQualityProfile;
  submerged: RefObject<boolean>;
  children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const priorKey = useRef<KaiWorldExpression["transitionKey"] | null>(null);
  const transition = useRef<{ kind: KaiTransitionKind; startedAt: number } | null>(null);
  const { day, beat, ark } = expression.transitionKey;
  const strength = Math.min(16, expression.particles.geometrySides) / 16;
  useEffect(() => {
    const next = { day, beat, ark };
    const kind = kaiTransition(priorKey.current, next);
    priorKey.current = next;
    transition.current = kind && !qualityProfile.reducedMotion ? { kind, startedAt: performance.now() } : null;
    if (group.current) group.current.scale.setScalar(1);
  }, [ark, beat, day, qualityProfile.reducedMotion]);

  useFrame(({ scene }) => {
    const motes = group.current;
    if (!motes || paused) return;
    motes.visible = !submerged.current && showAmbientMotes(wildsFieldForScene(scene)?.weather);
    const active = transition.current;
    if (!active) return;
    const progress = (performance.now() - active.startedAt) / (active.kind === "ark" ? 1100 : 480);
    if (progress >= 1 || !motes.visible) {
      motes.scale.setScalar(1);
      transition.current = null;
      return;
    }
    const breath = Math.sin(progress * Math.PI) * (active.kind === "ark" ? .025 : .01);
    motes.scale.setScalar(1 + breath * strength);
  });

  return <group ref={group} visible={!paused}>{children}</group>;
}
