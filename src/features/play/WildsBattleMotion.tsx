"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, MeshBasicMaterial, Vector3 } from "three";
import type { BattleState } from "./battle-engine";
import type { WildsCreaturePose } from "./WildsCreatureActor";
import { WILDS_BATTLE_CONTACT_MS, WILDS_BATTLE_STRIKE_MS, wildsBattleStrikes, wildsBattleStrikeTravel, type WildsBattleSide } from "./wilds-battle-motion";

export type WildsBattleActorMount = {
  node: RefObject<Group | null>;
  pose: RefObject<WildsCreaturePose | null>;
};

export type WildsBattleMotionControl = {
  battleRef: RefObject<BattleState | null>;
  onPresented: (battle: BattleState | null) => void;
  onImpact: () => void;
};

const CONTACT_GAP = .74;

function resetActor(actor: WildsBattleActorMount) {
  actor.pose.current = null;
  const node = actor.node.current;
  if (node) {
    node.position.set(0, 0, 0);
    node.rotation.y = 0;
  }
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
  const motion = useRef<{ strikes: WildsBattleSide[]; index: number; elapsed: number; contacted: boolean } | null>(null);
  const flash = useRef<Group>(null);
  const flashMaterial = useRef<MeshBasicMaterial>(null);
  const scratch = useMemo(() => ({ attacker: new Vector3(), defender: new Vector3(), direction: new Vector3(), destination: new Vector3() }), []);

  useLayoutEffect(() => {
    if (!suspended) return;
    previous.current = control ? control.battleRef.current : battle;
    motion.current = null;
    resetActor(player);
    resetActor(wild);
    if (flash.current) flash.current.visible = false;
    control?.onPresented(previous.current);
  }, [battle, control, player, suspended, wild]);

  useFrame(({ camera, gl }, delta) => {
    // Use the committed gameplay turn even when Canvas is still reconciling
    // the same update. Switching fighters needs its newly mounted model.
    const current = control ? control.battleRef.current : battle;
    if (current !== previous.current) {
      if (current !== battle && current?.player.id !== previous.current?.player.id) return;
      const strikes = wildsBattleStrikes(previous.current, current);
      previous.current = current;
      motion.current = strikes.length ? { strikes, index: 0, elapsed: 0, contacted: false } : null;
      if (!strikes.length) control?.onPresented(current);
    }
    const active = motion.current;
    if (!active) return;
    const playerAttacks = active.strikes[active.index] === "player";
    const attacker = playerAttacks ? player : wild;
    const defender = playerAttacks ? wild : player;
    const striking = attacker.node.current, receiving = defender.node.current;
    const strikingAnchor = striking?.parent, receivingAnchor = receiving?.parent;
    if (!striking || !receiving || !strikingAnchor || !receivingAnchor) {
      motion.current = null;
      resetActor(player);
      resetActor(wild);
      if (flash.current) flash.current.visible = false;
      control?.onPresented(current);
      return;
    }

    // Advance on rendered frames so a long frame cannot skip the contact beat.
    const prior = active.elapsed;
    if (process.env.NODE_ENV !== "production" && prior === 0) {
      gl.domElement.dataset.wildsBattleStart = `${current?.turn}:${active.index}:${active.strikes[active.index]}`;
    }
    active.elapsed += Math.min(36, delta * 1_000) * (reducedMotion ? 3 : 1);
    if (!active.contacted && active.elapsed >= WILDS_BATTLE_CONTACT_MS) active.elapsed = WILDS_BATTLE_CONTACT_MS;
    const elapsed = active.elapsed;
    const { attacker: origin, defender: target, direction, destination } = scratch;
    strikingAnchor.getWorldPosition(origin);
    receivingAnchor.getWorldPosition(target);
    direction.subVectors(target, origin);
    const distance = direction.length();
    const travel = reducedMotion ? 0 : wildsBattleStrikeTravel(elapsed);
    const reach = distance > CONTACT_GAP ? 1 - CONTACT_GAP / distance : 0;
    const offset = reach * travel;
    destination.copy(origin).addScaledVector(direction, offset);
    destination.y += Math.sin(travel * Math.PI) * .23;
    striking.position.copy(strikingAnchor.worldToLocal(destination));
    destination.copy(target);
    strikingAnchor.worldToLocal(destination);
    if (Math.abs(destination.x) + Math.abs(destination.z) > .001) striking.rotation.y = Math.atan2(destination.x, destination.z);
    attacker.pose.current = "attack";

    const contact = elapsed >= WILDS_BATTLE_CONTACT_MS;
    if (contact) {
      const recovery = Math.max(0, Math.min(1, (elapsed - WILDS_BATTLE_CONTACT_MS) / (WILDS_BATTLE_STRIKE_MS - WILDS_BATTLE_CONTACT_MS)));
      defender.pose.current = "impact";
      destination.copy(target).addScaledVector(direction, distance > .001 && !reducedMotion ? Math.sin(recovery * Math.PI) * .16 / distance : 0);
      receiving.position.copy(receivingAnchor.worldToLocal(destination));
      destination.copy(origin);
      receivingAnchor.worldToLocal(destination);
      if (Math.abs(destination.x) + Math.abs(destination.z) > .001) receiving.rotation.y = Math.atan2(destination.x, destination.z);
      if (flash.current && flashMaterial.current) {
        flash.current.visible = recovery < 1;
        flash.current.position.copy(target).addScaledVector(direction, distance > .001 ? -.35 / distance : 0);
        flash.current.position.y += .62;
        flash.current.quaternion.copy(camera.quaternion);
        flash.current.scale.setScalar(.18 + recovery * .44);
        flashMaterial.current.opacity = .78 * (1 - recovery);
      }
      if (!active.contacted && prior < WILDS_BATTLE_CONTACT_MS) {
        active.contacted = true;
        control?.onImpact();
        if (process.env.NODE_ENV !== "production") {
          const separation = striking.getWorldPosition(destination).distanceTo(target);
          gl.domElement.dataset.wildsBattleContact = `${current?.turn}:${active.index}:${active.strikes[active.index]}:${separation.toFixed(3)}`;
        }
      }
    }
    if (elapsed < WILDS_BATTLE_STRIKE_MS) return;
    resetActor(attacker);
    resetActor(defender);
    if (flash.current) flash.current.visible = false;
    active.index += 1;
    if (active.index < active.strikes.length) {
      active.elapsed = 0;
      active.contacted = false;
    } else {
      motion.current = null;
      control?.onPresented(current);
    }
  }, -.2);

  return battle ? <group ref={flash} name="wilds-battle-contact" visible={false}>
    <mesh>
      <ringGeometry args={[.35, .53, 18]} />
      <meshBasicMaterial ref={flashMaterial} color="#ffe1a0" transparent opacity={0} depthWrite={false} blending={AdditiveBlending} />
    </mesh>
  </group> : null;
}
