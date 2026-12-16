"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import type { BattleState } from "./battle-engine";
import type { WildsCreaturePose } from "./WildsCreatureActor";
import { projectWildsBattleGesture, WILDS_THROW_RELEASE_MS, wildsBattleStrikes, wildsBattleStrikeTravel, type WildsBattleFeedback, type WildsBattleSide } from "./wilds-battle-motion";
import type { WildsBattleGestureKind } from "./wilds-battle-moves";

export type WildsBattleAttackPose = { head: number; tuck: number; bank: number; wings: number };

const WILD_INTENT_POSES: Readonly<Record<WildsBattleGestureKind, WildsBattleAttackPose>> = {
  lunge: { head: -.10, tuck: .20, bank: 0, wings: 0 },
  sweep: { head: .04, tuck: .13, bank: .19, wings: 0 },
  slam: { head: -.17, tuck: -.14, bank: 0, wings: 0 },
  throw: { head: -.26, tuck: .07, bank: -.12, wings: .15 },
  dart: { head: .10, tuck: .08, bank: 0, wings: .19 },
  pounce: { head: .07, tuck: .36, bank: 0, wings: 0 },
  dive: { head: .29, tuck: .23, bank: .08, wings: -.50 },
  charge: { head: .32, tuck: .19, bank: 0, wings: 0 },
  coil: { head: -.10, tuck: .29, bank: -.14, wings: 0 }
};

export type WildsBattleActorMount = {
  node: RefObject<Group | null>;
  pose: RefObject<WildsCreaturePose | null>;
  strike: RefObject<Group | null>;
  target: RefObject<Group | null>;
  attack: RefObject<WildsBattleAttackPose | null>;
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
  const attack = useRef<WildsBattleAttackPose>(null);
  return useMemo(() => ({ node, pose, strike, target, attack }), []);
}

type BattleMotion = {
  strikes: WildsBattleSide[];
  playerSlot: 0 | 1;
  wildSlot: 0 | 1;
  gesture: ReturnType<typeof projectWildsBattleGesture> | null;
  index: number;
  elapsed: number;
  sampled: number;
  contacted: boolean;
  guarded: boolean;
  focused: boolean;
};

function resetActor(actor: WildsBattleActorMount) {
  actor.pose.current = null;
  actor.attack.current = null;
  const node = actor.node.current;
  if (node) {
    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
  }
}

function faceContact(node: Group, target: Vector3, scratch: Vector3, weight: number) {
  node.position.set(0, 0, 0);
  node.parent?.worldToLocal(scratch.copy(target));
  node.rotation.set(0, Math.atan2(scratch.x, scratch.z) * weight, 0);
}

export function WildsBattleMotion({ battle, player, wild, playerFormId, wildFormId, reducedMotion, suspended, control, duel, onDuelImpact }: {
  battle: BattleState | null;
  player: WildsBattleActorMount;
  wild: WildsBattleActorMount;
  playerFormId?: string;
  wildFormId?: string;
  reducedMotion: boolean;
  suspended: boolean;
  control?: WildsBattleMotionControl;
  duel?: Pick<ReturnType<typeof import("./wilds-duel").projectFieldDuel>, "strikes" | "slots" | "impact">;
  onDuelImpact?: () => void;
}) {
  const previous = useRef<BattleState | null>(null);
  const motion = useRef<BattleMotion | null>(null);
  const attackPose = useRef<WildsBattleAttackPose>({ head: 0, tuck: 0, bank: 0, wings: 0 });
  const flash = useRef<Group>(null);
  const flashMaterial = useRef<MeshBasicMaterial>(null);
  const projectile = useRef<Mesh>(null);
  const projectileMaterial = useRef<MeshBasicMaterial>(null);
  const scratch = useMemo(() => ({ origin: new Vector3(), target: new Vector3(), strike: new Vector3(), direction: new Vector3(), local: new Vector3() }), []);

  useLayoutEffect(() => {
    if (!suspended) return;
    previous.current = control ? control.feedback.getSnapshot().battle : battle;
    motion.current = null;
    resetActor(player);
    resetActor(wild);
    if (flash.current) flash.current.visible = false;
    if (projectile.current) projectile.current.visible = false;
    control?.onPresented(previous.current);
  }, [battle, control, player, suspended, wild]);

  useFrame(({ gl }, delta) => {
    if (suspended) return;
    // The HTML commit can reach the render loop before Canvas reconciles it.
    const feedback = control?.feedback.getSnapshot();
    const current = feedback ? feedback.battle : battle;
    if (current !== previous.current) {
      if (current !== battle && current?.player.id !== previous.current?.player.id) return;
      const strikes = duel
        ? previous.current?.turn === current?.turn && previous.current?.transcript.length ? [] : duel.strikes
        : feedback?.strikes ?? wildsBattleStrikes(previous.current, current);
      if (motion.current) {
        resetActor(player);
        resetActor(wild);
        if (flash.current) flash.current.visible = false;
        if (projectile.current) projectile.current.visible = false;
      }
      wild.attack.current = null;
      player.pose.current = null;
      previous.current = current;
      motion.current = strikes.length ? { strikes, playerSlot: duel?.slots.player ?? feedback?.playerSlot ?? 0, wildSlot: duel?.slots.wild ?? feedback?.wildSlot ?? 0,
        gesture: null, index: 0, elapsed: 0, sampled: 0, contacted: false,
        guarded: current?.transcript.at(-1)?.action === "guard",
        focused: current?.transcript.at(-1)?.action === "focus" } : null;
      if (!strikes.length) control?.onPresented(current);
    }
    const active = motion.current;
    if (!active || !current) {
      const intent = !reducedMotion && current?.phase === "player_turn" ? current.intent : undefined;
      // A winded companion shifts its weight after contact. Keep movement and
      // the next input immediate, without extending the accepted strike.
      player.pose.current = !duel && !reducedMotion && current && current.player.hpRatio <= .3
        ? current.player.hp === 0 ? "weakened" : "brace"
        : null;
      wild.pose.current = intent?.kind === "break" ? "coil" : intent?.kind === "recover" ? "brace" : null;
      wild.attack.current = intent?.move && intent.kind !== "recover" ? WILD_INTENT_POSES[intent.move.kind] : null;
      return;
    }
    const side = active.strikes[active.index]!;
    const attacker = side === "player" ? player : wild;
    const defender = side === "player" ? wild : player;
    const striking = attacker.node.current;
    const receiving = defender.node.current;
    if (!striking?.parent || !receiving?.parent || !attacker.strike.current || !defender.target.current) {
      motion.current = null;
      resetActor(player);
      resetActor(wild);
      if (flash.current) flash.current.visible = false;
      if (projectile.current) projectile.current.visible = false;
      control?.onPresented(current);
      return;
    }

    const first = active.elapsed === 0;
    if (!active.gesture) {
      active.gesture = side === "player"
        ? projectWildsBattleGesture(current.player, active.playerSlot, "", playerFormId)
        : projectWildsBattleGesture(current.wild, active.wildSlot, duel ? "" : current.encounterSeed, wildFormId);
      flashMaterial.current?.color.set(active.guarded ? "#89e4de" : active.focused ? "#c2d1ff" : active.gesture.color);
      projectileMaterial.current?.color.set(active.gesture.color);
      if (process.env.NODE_ENV !== "production") {
        gl.domElement.dataset.wildsBattleStart = `${current.turn}:${active.index}:${side}`;
        gl.domElement.dataset.wildsBattleGesture = active.gesture.kind;
      }
    }
    const { kind, contactMs, endMs, reachPitch, windup, bank } = active.gesture;
    active.elapsed += Math.min(first ? 32 : 64, delta * 1_000) * (reducedMotion ? 3 : 1);
    // Sample contact on its own frame while carrying normal overrun into recovery.
    active.sampled = Math.min(active.elapsed, active.contacted ? endMs : contactMs);
    const travel = wildsBattleStrikeTravel(active.sampled, kind, contactMs, endMs);
    const weight = Math.min(1, travel * 2);
    striking.parent.getWorldPosition(scratch.origin);
    receiving.parent.getWorldPosition(scratch.target);
    faceContact(striking, scratch.target, scratch.local, weight);
    faceContact(receiving, scratch.origin, scratch.local, weight);
    const finished = active.sampled >= endMs;
    attacker.pose.current = finished ? null : "attack";
    defender.pose.current = finished ? null : active.guarded ? "brace" : active.focused ? "coil"
      : active.sampled >= contactMs ? "impact" : side === "player" ? "idle" : null;
    if (!finished && !reducedMotion) {
      const pose = attackPose.current;
      const preparation = active.sampled < contactMs ? Math.sin(Math.PI * active.sampled / contactMs) : 0;
      pose.head = reachPitch * travel - preparation * windup;
      pose.tuck = preparation * (kind === "pounce" || kind === "coil" ? .45 : .19) + travel * .09;
      pose.bank = preparation * bank * (kind === "sweep" || kind === "dive" ? .31 : .08);
      pose.wings = (kind === "dive" ? -travel * .72 + preparation * .48 : preparation * .35);
      attacker.attack.current = pose;
    } else attacker.attack.current = null;
  }, -.2);

  useFrame(({ camera, gl }) => {
    const active = motion.current;
    const current = previous.current;
    if (!active?.gesture || !current) return;
    const gesture = active.gesture;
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
    const { kind, contactMs, endMs } = gesture;
    const travel = reducedMotion ? 0 : wildsBattleStrikeTravel(elapsed, kind, contactMs, endMs);
    striking.parent!.getWorldPosition(origin);
    direction.subVectors(target, strike);
    const arc = Math.sin(travel * Math.PI);
    const dart = kind === "dart";
    const thrown = kind === "throw" || dart;
    if (thrown) {
      const recoil = travel * .075 - arc * .10;
      local.copy(origin).addScaledVector(direction, recoil);
      striking.rotation.x = arc * .22 * gesture.arcScale - travel * .12;
      striking.rotation.z = arc * gesture.bank * .12;
    } else {
      local.copy(origin).addScaledVector(direction, travel);
      local.y += arc * gesture.lift * gesture.weight * gesture.arcScale;
      if (kind === "sweep" || kind === "coil" || kind === "dive") {
        const sideArc = arc * (kind === "sweep" ? .46 : kind === "coil" ? .26 : .38) * gesture.bank;
        const span = Math.max(.001, Math.hypot(direction.x, direction.z));
        local.x += direction.z / span * sideArc;
        local.z -= direction.x / span * sideArc;
        striking.rotation.z = sideArc * .72;
      } else striking.rotation.z = arc * gesture.bank * .12;
    }
    striking.position.copy(striking.parent!.worldToLocal(local));
    if (projectile.current) {
      const releaseMs = dart ? 20 : WILDS_THROW_RELEASE_MS;
      projectile.current.visible = thrown && !reducedMotion && elapsed >= releaseMs && elapsed <= contactMs;
      if (projectile.current.visible) {
        const phase = (elapsed - releaseMs) / (contactMs - releaseMs);
        projectile.current.position.copy(strike).lerp(target, phase);
        projectile.current.position.y += Math.sin(phase * Math.PI) * gesture.lift * gesture.weight * gesture.arcScale;
        projectile.current.rotation.set(phase * 6, phase * 4, gesture.spin * phase);
        const size = .13 * gesture.weight;
        if (dart) {
          projectile.current.lookAt(target);
          projectile.current.scale.set(size * .42, size * .42, size * 2.1);
        } else projectile.current.scale.set(size * gesture.shape, size, size / gesture.shape);
      }
    }

    if (elapsed >= contactMs) {
      const recovery = (elapsed - contactMs) / (endMs - contactMs);
      receiving.parent!.getWorldPosition(local);
      direction.subVectors(local, origin);
      direction.y = 0;
      direction.normalize();
      if (!reducedMotion) {
        // Lean into a block, turn aside when focused, or absorb the full
        // impact. Only touch display transforms, after exact contact.
        const force = gesture.weight * (duel?.impact[side] ?? 1);
        const recoil = Math.sin(Math.PI * recovery) * (1 - recovery) * force;
        const distance = active.guarded ? .065 : active.focused ? .085 : .18;
        local.addScaledVector(direction, (1 - recovery) ** 2 * distance * force);
        receiving.rotation.x = recoil * (active.guarded ? .06 : active.focused ? -.05 : -.16);
        receiving.rotation.z = recoil * gesture.bank * (active.focused ? .22 : active.guarded ? .035 : .095);
      }
      receiving.position.copy(receiving.parent!.worldToLocal(local));
      if (flash.current && flashMaterial.current) {
        flash.current.visible = recovery < 1;
        flash.current.position.copy(target);
        flash.current.quaternion.copy(camera.quaternion);
        const size = reducedMotion ? .26 : .18 + recovery * .44;
        flash.current.scale.set(size, size * (active.guarded ? 1.25 : active.focused ? .62 : 1), size);
        flashMaterial.current.opacity = (reducedMotion ? .32 : .78) * (1 - recovery);
      }
      if (!active.contacted) {
        active.contacted = true;
        active.elapsed = Math.min(active.elapsed, contactMs + 48);
        control?.onImpact();
        onDuelImpact?.();
        if (process.env.NODE_ENV !== "production") {
          const separation = thrown && projectile.current?.visible
            ? projectile.current.position.distanceTo(target)
            : attacker.strike.current!.getWorldPosition(strike).distanceTo(target);
          gl.domElement.dataset.wildsBattleContact = `${current.turn}:${active.index}:${side}:${separation.toFixed(3)}`;
        }
      }
    }
    if (elapsed < endMs) return;
    resetActor(attacker);
    resetActor(defender);
    if (flash.current) flash.current.visible = false;
    if (projectile.current) projectile.current.visible = false;
    active.index += 1;
    if (active.index < active.strikes.length) {
      active.elapsed = active.sampled = 0;
      active.contacted = false;
      active.gesture = null;
    } else {
      motion.current = null;
      control?.onPresented(current);
    }
  }, -.12);

  return battle ? <>
    <group ref={flash} name="wilds-battle-contact" visible={false}>
      <mesh>
        <ringGeometry args={[.35, .53, 18]} />
        <meshBasicMaterial ref={flashMaterial} color="#ffe1a0" transparent opacity={0} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
    </group>
    <mesh ref={projectile} name="wilds-battle-thrown-object" visible={false} raycast={() => {}}>
      <dodecahedronGeometry args={[1, 0]} />
      <meshBasicMaterial ref={projectileMaterial} color="#ffe1a0" />
    </mesh>
  </> : null;
}
