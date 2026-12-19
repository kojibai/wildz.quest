"use client";

import { fieldMotion } from "./field-motion";
import { footworkArc, markOpener, type BattleStick } from "./wilds-footwork";
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { playHapticPattern, wildsReceivedHitPattern } from "./wilds-haptics";
import { createBattleEffects } from "./wilds-battle-effects";
import type { BattleState } from "./battle-engine";
import type { WildsCreaturePose } from "./WildsCreatureActor";
import { projectWildsBattleGesture, WILDS_THROW_RELEASE_MS, wildsBattleStrikes, wildsBattleStrikeTravel, wildsStrikeDamage, type StrikeDamage, type WildsBattleFeedback, type WildsBattleSide } from "./wilds-battle-motion";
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
  stick?:BattleStick;
  feedback: WildsBattleFeedback;
  onPresented: (battle: BattleState | null) => void;
  capsuleMotion?: import("./capture-motion").CaptureMotion;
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
  damage: StrikeDamage;
  force: number;
  launched: boolean;
  contacted: boolean;
  guarded: boolean;
  focused: boolean;
};

function resetActor(actor: WildsBattleActorMount, keepFacing = false) {
  actor.pose.current = null;
  actor.attack.current = null;
  const node = actor.node.current;
  if (node) {
    node.position.set(0, 0, 0);
    node.rotation.set(0, keepFacing ? node.rotation.y : 0, 0);
  }
}

function faceContact(node: Group, target: Vector3, scratch: Vector3, weight: number) {
  node.position.set(0, 0, 0);
  node.parent?.worldToLocal(scratch.copy(target));
  node.rotation.set(0, Math.atan2(scratch.x, scratch.z) * weight, 0);
}

export function WildsBattleMotion({ battle, player, wild, playerFormId, wildFormId, reducedMotion, suspended, control, stick = control?.stick, duel, onDuelImpact }: {
  battle: BattleState | null;
  player: WildsBattleActorMount;
  wild: WildsBattleActorMount;
  playerFormId?: string;
  wildFormId?: string;
  reducedMotion: boolean;
  suspended: boolean;
  control?: WildsBattleMotionControl;
  stick?:BattleStick;
  duel?: Pick<ReturnType<typeof import("./wilds-duel").projectFieldDuel>, "strikes" | "slots" | "impact" | "damage" | "guards" | "flanks" | "steps" | "live">;
  onDuelImpact?: () => void;
}) {
  const inBattle = !!battle;
  const renderField=useMemo(fieldMotion,[]);
  const liveFrame=useRef<import("./field-driver").FieldDriver|null>(null);
  const worldMeters = !!control;
  const effects = useMemo(() => inBattle ? createBattleEffects(!worldMeters) : null, [inBattle, worldMeters]);
  useLayoutEffect(() => () => effects?.dispose(), [effects]);
  const previous = useRef<BattleState | null>(null);
  const motion = useRef<BattleMotion | null>(null);
  const attackPose = useRef<WildsBattleAttackPose>({ head: 0, tuck: 0, bank: 0, wings: 0 });
  const flash = useRef<Group>(null);
  const flashMaterial = useRef<MeshBasicMaterial>(null);
  const projectile = useRef<Mesh>(null);
  const projectileMaterial = useRef<MeshBasicMaterial>(null);
  const scratch = useMemo(() => ({ launch: new Vector3(), origin: new Vector3(), target: new Vector3(), strike: new Vector3(), direction: new Vector3(), local: new Vector3() }), []);

  useLayoutEffect(() => {
    if (!suspended) return;
    effects?.reset();
    previous.current = control ? control.feedback.getSnapshot().battle : battle;
    motion.current = null;
    resetActor(player);
    resetActor(wild);
    if (flash.current) flash.current.visible = false;
    if (projectile.current) projectile.current.visible = false;
    control?.onPresented(previous.current);
  }, [battle, control, effects, player, suspended, wild]);

  useFrame(({ gl, camera }, delta) => {
    if (suspended) return;
    // The HTML commit can reach the render loop before Canvas reconciles it.
    const feedback = control?.feedback.getSnapshot();
    const current = feedback ? feedback.battle : battle;
    // The HUD can release input one commit before the knockout is painted.
    // Keep both mounts at the actual contact point for the result.
    const finish=current && previous.current?.encounterSeed===current.encounterSeed &&
      (!current.player.hp || !current.wild.hp) && liveFrame.current;
    if(finish)finish.finish(duel?.live);
    const live=finish||stick?.live;
    if(current && live && live.duel===!!duel && effects){
      motion.current=null;
      liveFrame.current=live;
      renderField(live,current,player,wild,playerFormId,wildFormId,camera,delta,reducedMotion,effects,control?.onImpact??onDuelImpact,stick?.flash);
      if(previous.current!==current){previous.current=current;control?.onPresented(current);}
      return;
    }
    if (!duel && current && (control?.capsuleMotion || current.phase === "captured")) {
      // Preserve the actual capture position, even after the HUD releases
      // its stick. The capsule is mounted on this transform.
      if (previous.current !== current) {
        liveFrame.current = null;
        motion.current = null;
        effects?.reset();
        wild.pose.current = "capture";
        wild.attack.current = null;
        previous.current = current;
        control?.onPresented(current);
      }
      return;
    }
    if(liveFrame.current){
      liveFrame.current=null;
      resetActor(player);
      resetActor(wild);
      effects?.reset();
    }
    // A refreshed challenge may supply the missing look mid-strike.
    // Rebind the actor without restarting or truncating the accepted beat.
    if (duel && current && previous.current?.encounterSeed === current.encounterSeed &&
        previous.current.turn === current.turn && previous.current.transcript.length === current.transcript.length) {
      previous.current = current;
    }
    if (current !== previous.current) {
      if (current !== battle && current?.player.id !== previous.current?.player.id) return;
      const strikes = duel?.strikes ?? feedback?.strikes ?? wildsBattleStrikes(previous.current, current);
      const damage = duel?.damage ?? feedback?.damage ?? wildsStrikeDamage(previous.current, current);
      if (motion.current || current?.encounterSeed !== previous.current?.encounterSeed ||
          current?.player.id !== previous.current?.player.id || current?.wild.id !== previous.current?.wild.id) effects?.reset();
      if (motion.current || !current) {
        resetActor(player);
        resetActor(wild);
        if (flash.current) flash.current.visible = false;
        if (projectile.current) projectile.current.visible = false;
      }
      wild.attack.current = null;
      player.pose.current = null;
      if (stick && duel && current && stick.windup && (stick.windup.seed!==current.encounterSeed ||
          (current.transcript.length && stick.windup.turn<=current.turn))) stick.windup=null;
      previous.current = current;
      motion.current = strikes.length ? { strikes, playerSlot: duel?.slots.player ?? feedback?.playerSlot ?? 0, wildSlot: duel?.slots.wild ?? feedback?.wildSlot ?? 0,
        gesture: null, index: 0, elapsed: 0, sampled: 0, damage, force: 1, launched:false, contacted: false,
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
      // Stay squared up between turns. Offsetting the mount, rather than
      // the follower, leaves navigation and post-battle facing untouched.
      const left = player.node.current, right = wild.node.current;
      if (current && !duel && left?.parent && right?.parent) {
        left.parent.getWorldPosition(scratch.origin);
        right.parent.getWorldPosition(scratch.target);
        faceContact(left,scratch.target,scratch.local,1);
        faceContact(right,scratch.origin,scratch.local,1);
      }
      if (current && stick && left?.parent && !reducedMotion) {
        // Body-relative footwork stays inside the encounter. It never writes
        // the explorer's persistent position or changes a submitted turn.
        if (duel) left.position.set(0,0,0);
        // Anticipate the local choice on the next rendered frame, even
        // while the opponent is deciding. Never predict contact or HP.
        const load = duel && stick.windup?.seed===current.encounterSeed ? stick.windup : null;
        const lean = load ? Math.max(0,1-(performance.now()-load.began)/320) : 0;
        if (duel) {
          left.rotation.z = -(load?.side ?? 0)*.16*lean;
          if (load && lean>0) player.pose.current = load.guard ? "brace" : "coil";
        }
        if (stick.x || stick.z || lean) {
          const axis = camera.matrixWorld.elements;
          left.parent.getWorldPosition(scratch.local);
          scratch.local.x += axis[0]! * stick.x * .44 + axis[8]! * stick.z * .52;
          scratch.local.z += axis[2]! * stick.x * .44 + axis[10]! * stick.z * .52;
          if (load && lean>0) {
            const slide = load.side*lean*(load.dodge ? .42 : .13);
            scratch.local.x += axis[0]! * slide;
            scratch.local.z += axis[2]! * slide;
            scratch.local.y -= (load.guard ? .12 : .065) * lean;
          }
          left.position.copy(left.parent.worldToLocal(scratch.local));
        }
      }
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
      effects?.reset();
      resetActor(player);
      resetActor(wild);
      if (flash.current) flash.current.visible = false;
      if (projectile.current) projectile.current.visible = false;
      control?.onPresented(current);
      return;
    }

    const first = active.elapsed === 0;
    if (!active.gesture) {
      // Both seats derive the same variation for the same actor and beat.
      const beat = current.encounterSeed + "/" + current.turn;
      active.gesture = side === "player"
        ? projectWildsBattleGesture(current.player, active.playerSlot, beat, playerFormId)
        : projectWildsBattleGesture(current.wild, active.wildSlot, beat, wildFormId);
      const target = side === "player" ? current.wild : current.player;
      if (duel) active.guarded = duel.guards[side === "player" ? "wild" : "player"];
      const fraction = active.damage[side] / Math.max(1, target.maxHp);
      active.force = active.gesture.weight * (duel?.impact[side] ?? (target.hp === 0 ? 1.32 : .8 + Math.min(.45, fraction * 2)));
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
    const weight = duel ? Math.min(1, travel * 2) : 1;
    striking.parent.getWorldPosition(scratch.origin);
    receiving.parent.getWorldPosition(scratch.target);
    faceContact(striking, scratch.target, scratch.local, weight);
    faceContact(receiving, scratch.origin, scratch.local, weight);
    const finished = active.sampled >= endMs;
    attacker.pose.current = finished ? null : "attack";
    const dodging = duel ? duel.steps[side === "wild" ? "player" : "wild"] : current.transcript.at(-1)?.action === "dodge";
    defender.pose.current = finished ? null : dodging && !active.damage[side] ? "coil" : active.guarded ? "brace" : active.focused ? "coil"
      : active.sampled >= contactMs ? "impact" : side === "player" ? "idle" : null;
    if (!finished && !reducedMotion) {
      const pose = attackPose.current;
      const wind = Math.min(1, active.sampled / contactMs);
      const preparation = wind < 1 ? Math.sin(Math.PI * (1 - (1 - wind) ** 2)) : 0;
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
    const last = current.transcript.at(-1);
    const step = duel ? duel.steps[side === "wild" ? "player" : "wild"] : last?.action === "dodge" ? last.flank : 0;
    const miss = !!step && active.damage[side] === 0;
    const flank = duel ? duel.flanks[side] : side === "player" ? last?.flank : 0;
    const travel = reducedMotion ? 0 : wildsBattleStrikeTravel(elapsed, kind, contactMs, endMs);
    striking.parent!.getWorldPosition(origin);
    direction.subVectors(target, strike);
    const arc = Math.sin(travel * Math.PI);
    const dart = kind === "dart";
    const thrown = kind === "throw" || dart;
    if (!active.launched && !thrown) {
      effects?.launch(side, gesture, strike, active.force);
      active.launched = true;
    }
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
    // Bank off-axis and drive back through the actual contact anchor.
    if (flank && !reducedMotion) {
      const span = Math.max(.001, Math.hypot(direction.x,direction.z));
      const cross = flank * arc * (thrown ? .29 : .5) * (elapsed <= contactMs ? 1 : -.55);
      local.x += direction.z / span * cross;
      local.z -= direction.x / span * cross;
      striking.rotation.z += cross * .58;
    }
    striking.position.copy(striking.parent!.worldToLocal(local));
    if (!thrown && !active.contacted && !reducedMotion) {
      effects?.trace(side, attacker.strike.current!.getWorldPosition(strike), travel);
    }
    if (projectile.current) {
      const releaseMs = dart ? 20 : WILDS_THROW_RELEASE_MS;
      projectile.current.visible = thrown && !reducedMotion && elapsed >= releaseMs && elapsed <= contactMs;
      if (projectile.current.visible) {
        const phase = (elapsed - releaseMs) / (contactMs - releaseMs);
        // Release from the posed muzzle once. Recoil cannot move a bolt in flight.
        if (!active.launched) {
          attacker.strike.current!.getWorldPosition(scratch.launch);
          effects?.launch(side, gesture, scratch.launch, active.force);
          active.launched = true;
        }
        projectile.current.position.copy(scratch.launch).lerp(target, phase);
        if (gesture.element !== "Prism") projectile.current.position.y += Math.sin(phase * Math.PI) * gesture.lift * gesture.weight * gesture.arcScale;
        effects?.trace(side, projectile.current.position, phase);
        projectile.current.rotation.set(phase * 6, phase * 4, gesture.spin * phase);
        const size = .13 * active.force;
        if (dart) {
          projectile.current.lookAt(target);
          projectile.current.scale.set(size * .42, size * .42, size * 2.1);
        } else projectile.current.scale.set(size * gesture.shape, size, size / gesture.shape);
      }
    }

    // The attack travels to the original mark. Move off its line before
    // contact, then plant and settle. Never manufacture a hit on a miss.
    if (step && !reducedMotion) {
      const phase = elapsed <= contactMs ? elapsed/contactMs : (endMs-elapsed)/(endMs-contactMs);
      const lean = footworkArc(phase) * step * (miss ? 1 : .18);
      const span = Math.max(.001, Math.hypot(direction.x,direction.z));
      receiving.parent!.getWorldPosition(local);
      local.x += direction.z / span * lean;
      local.z -= direction.x / span * lean;
      local.y += .11 * Math.sin(Math.PI * phase);
      receiving.position.copy(receiving.parent!.worldToLocal(local));
      receiving.rotation.z = lean * .29;
    }
    if (miss && elapsed >= contactMs && !active.contacted) {
      active.contacted = true;
      if (process.env.NODE_ENV !== "production") gl.domElement.dataset.wildsBattleDodge = String(current.turn);
    }
    if (!miss && elapsed >= contactMs) {
      const recovery = (elapsed - contactMs) / (endMs - contactMs);
      receiving.parent!.getWorldPosition(local);
      direction.subVectors(local, origin);
      direction.y = 0;
      direction.normalize();
      if (!reducedMotion) {
        // Lean into a block, turn aside when focused, or absorb the full
        // impact. Only touch display transforms, after exact contact.
        const force = active.force;
        const recoil = Math.sin(Math.PI * recovery) * (1 - recovery) * force;
        const hit = side === "wild" && active.damage.wild > 0 && !active.guarded && !active.focused;
        const distance = active.guarded ? .065 : active.focused ? .085 : hit ? .24 : .18;
        if (hit) local.y -= .07 * force * (1 - recovery) ** 3;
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
        if (!active.launched) effects?.launch(side, gesture, target, active.force);
        effects?.contact(side, target, active.damage[side], active.guarded, active.focused);
        active.contacted = true;
        active.elapsed = Math.min(active.elapsed, contactMs + 48);
        if (side === "wild" && !reducedMotion) {
          const pattern = wildsReceivedHitPattern(active.damage.wild, current.player.maxHp, active.guarded, current.player.hp === 0);
          if (pattern) playHapticPattern(pattern);
        }
        if (stick && side==="player" && active.playerSlot===0 && active.damage.player>0 &&
            current.wild.hp>0 && current.player.hp>0 && (duel || current.player.energy>=18)) {
          markOpener(stick,current.encounterSeed,duel ? current.turn+1 : current.turn,
            duel?.flanks.player ?? current.transcript.at(-1)?.flank ?? 0,performance.now());
        }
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
    // Field mounts face each other even at rest. Preserve that yaw on
    // the final recovery frame before the idle pose takes over.
    resetActor(attacker, !duel);
    resetActor(defender, !duel);
    if (flash.current) flash.current.visible = false;
    if (projectile.current) projectile.current.visible = false;
    active.index += 1;
    if (active.index < active.strikes.length) {
      active.elapsed = active.sampled = 0;
      active.launched = active.contacted = false;
      active.gesture = null;
    } else {
      motion.current = null;
      control?.onPresented(current);
    }
  }, -.12);

  // Impact tails outlive the pose, without holding the next input.
  useFrame(({ camera, size }, delta) => {
    if (!suspended) effects?.frame(camera, delta, reducedMotion, size.height);
  }, -.11);

  return battle ? <>
    {effects && <primitive object={effects.group} />}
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
