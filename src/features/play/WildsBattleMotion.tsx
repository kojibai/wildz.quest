"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, MeshBasicMaterial, Vector3 } from "three";
import type { BattleState } from "./battle-engine";
import type { WildsCreaturePose } from "./WildsCreatureActor";
import { WILDS_BATTLE_CONTACT_MS, WILDS_BATTLE_STRIKE_MS, wildsBattleStrikes, wildsBattleStrikeTravel, type WildsBattleFeedback, type WildsBattleSide } from "./wilds-battle-motion";

export type WildsBattleActorMount = {
  node: RefObject<Group | null>;
  pose: RefObject<WildsCreaturePose | null>;
  strike: RefObject<Group | null>;
  target: RefObject<Group | null>;
};

export type WildsBattleMotionControl = {
  feedback: WildsBattleFeedback;
  onPresented: (battle: BattleState | null) => void;
  onImpact: () => void;
};

export function useWildsBattleActor(): WildsBattleActorMount {
  const node = useRef<Group>(null);
  const pose = useRef<WildsCreaturePose>(null);
  const strike = useRef<Group>(null);
  const target = useRef<Group>(null);
  return useMemo(() => ({ node, pose, strike, target }), []);
}

type BattleMotion = { strikes: WildsBattleSide[]; index: number; elapsed: number; sampled: number; contacted: boolean };

function resetActor(actor: WildsBattleActorMount) {
  actor.pose.current = null;
  const node = actor.node.current;
  if (node) {
    node.position.set(0, 0, 0);
    node.rotation.y = 0;
  }
}

function faceContact(node: Group, target: Vector3, scratch: Vector3, weight: number) {
  node.position.set(0, 0, 0);
  node.parent?.worldToLocal(scratch.copy(target));
  node.rotation.y = Math.atan2(scratch.x, scratch.z) * weight;
}

export function WildsBattleMotion({ battle, player, wild, reducedMotion, suspended, control }: {
  battle: BattleState | null;
  player: WildsBattleActorMount;
  wild: WildsBattleActorMount;
  reducedMotion: boolean;
  suspended: boolean;
  control?: WildsBattleMotionControl;
}) {
  const previous = useRef<BattleState | null>(null);
  const motion = useRef<BattleMotion | null>(null);
  const flash = useRef<Group>(null);
  const flashMaterial = useRef<MeshBasicMaterial>(null);
  const scratch = useMemo(() => ({ origin: new Vector3(), target: new Vector3(), strike: new Vector3(), direction: new Vector3(), local: new Vector3() }), []);

  useLayoutEffect(() => {
    if (!suspended) return;
    previous.current = control ? control.feedback.getSnapshot().battle : battle;
    motion.current = null;
    resetActor(player);
    resetActor(wild);
    if (flash.current) flash.current.visible = false;
    control?.onPresented(previous.current);
  }, [battle, control, player, suspended, wild]);

  useFrame(({ gl }, delta) => {
    // The HTML commit can reach the render loop before Canvas reconciles it.
    const feedback = control?.feedback.getSnapshot();
    const current = feedback ? feedback.battle : battle;
    if (current !== previous.current) {
      if (current !== battle && current?.player.id !== previous.current?.player.id) return;
      const strikes = feedback?.strikes ?? wildsBattleStrikes(previous.current, current);
      if (motion.current) {
        resetActor(player);
        resetActor(wild);
        if (flash.current) flash.current.visible = false;
      }
      previous.current = current;
      motion.current = strikes.length ? { strikes, index: 0, elapsed: 0, sampled: 0, contacted: false } : null;
      if (!strikes.length) control?.onPresented(current);
    }
    const active = motion.current;
    if (!active) return;
    const side = active.strikes[active.index];
    const attacker = side === "player" ? player : wild;
    const defender = side === "player" ? wild : player;
    const striking = attacker.node.current;
    const receiving = defender.node.current;
    if (!striking?.parent || !receiving?.parent || !attacker.strike.current || !defender.target.current) {
      motion.current = null;
      resetActor(player);
      resetActor(wild);
      if (flash.current) flash.current.visible = false;
      control?.onPresented(current);
      return;
    }

    const first = active.elapsed === 0;
    if (process.env.NODE_ENV !== "production" && first) gl.domElement.dataset.wildsBattleStart = `${current?.turn}:${active.index}:${side}`;
    active.elapsed += Math.min(first ? 32 : 64, delta * 1_000) * (reducedMotion ? 3 : 1);
    // Sample contact on its own frame while carrying normal overrun into recovery.
    active.sampled = Math.min(active.elapsed, active.contacted ? WILDS_BATTLE_STRIKE_MS : WILDS_BATTLE_CONTACT_MS);
    const weight = Math.min(1, wildsBattleStrikeTravel(active.sampled) * 2);
    striking.parent.getWorldPosition(scratch.origin);
    receiving.parent.getWorldPosition(scratch.target);
    faceContact(striking, scratch.target, scratch.local, weight);
    faceContact(receiving, scratch.origin, scratch.local, weight);
    const finished = active.sampled >= WILDS_BATTLE_STRIKE_MS;
    attacker.pose.current = finished ? null : "attack";
    defender.pose.current = finished ? null : active.sampled >= WILDS_BATTLE_CONTACT_MS ? "impact" : side === "player" ? "idle" : null;
  }, -.2);

  useFrame(({ camera, gl }) => {
    const active = motion.current;
    const current = previous.current;
    if (!active || !current) return;
    const side = active.strikes[active.index]!;
    const attacker = side === "player" ? player : wild;
    const defender = side === "player" ? wild : player;
    const striking = attacker.node.current!;
    const receiving = defender.node.current!;
    const { origin, target, strike, direction, local } = scratch;
    // The actor frame has applied both poses, including head pitch and scale.
    // Align the rendered muzzle or beak with the receiving creature's chest.
    attacker.strike.current!.getWorldPosition(strike);
    defender.target.current!.getWorldPosition(target);
    const elapsed = active.sampled;
    const travel = reducedMotion ? 0 : wildsBattleStrikeTravel(elapsed);
    striking.parent!.getWorldPosition(origin);
    direction.subVectors(target, strike);
    local.copy(origin).addScaledVector(direction, travel);
    local.y += Math.sin(travel * Math.PI) * .23;
    striking.position.copy(striking.parent!.worldToLocal(local));

    if (elapsed >= WILDS_BATTLE_CONTACT_MS) {
      const recovery = (elapsed - WILDS_BATTLE_CONTACT_MS) / (WILDS_BATTLE_STRIKE_MS - WILDS_BATTLE_CONTACT_MS);
      receiving.parent!.getWorldPosition(local);
      direction.subVectors(local, origin);
      direction.y = 0;
      direction.normalize();
      if (!reducedMotion) local.addScaledVector(direction, Math.sin(recovery * Math.PI) * .16);
      receiving.position.copy(receiving.parent!.worldToLocal(local));
      if (flash.current && flashMaterial.current) {
        flash.current.visible = recovery < 1;
        flash.current.position.copy(target);
        flash.current.quaternion.copy(camera.quaternion);
        flash.current.scale.setScalar(.18 + recovery * .44);
        flashMaterial.current.opacity = .78 * (1 - recovery);
      }
      if (!active.contacted) {
        active.contacted = true;
        active.elapsed = Math.min(active.elapsed, WILDS_BATTLE_CONTACT_MS + 48);
        control?.feedback.contact(current, side);
        control?.onImpact();
        if (process.env.NODE_ENV !== "production") {
          const separation = attacker.strike.current!.getWorldPosition(strike).distanceTo(target);
          gl.domElement.dataset.wildsBattleContact = `${current.turn}:${active.index}:${side}:${separation.toFixed(3)}`;
        }
      }
    }
    if (elapsed < WILDS_BATTLE_STRIKE_MS) return;
    resetActor(attacker);
    resetActor(defender);
    if (flash.current) flash.current.visible = false;
    active.index += 1;
    if (active.index < active.strikes.length) {
      active.elapsed = active.sampled = 0;
      active.contacted = false;
    } else {
      motion.current = null;
      control?.onPresented(current);
    }
  }, -.12);

  return battle ? <group ref={flash} name="wilds-battle-contact" visible={false}>
    <mesh>
      <ringGeometry args={[.35, .53, 18]} />
      <meshBasicMaterial ref={flashMaterial} color="#ffe1a0" transparent opacity={0} depthWrite={false} blending={AdditiveBlending} />
    </mesh>
  </group> : null;
}
