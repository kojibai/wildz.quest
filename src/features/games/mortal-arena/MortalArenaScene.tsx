"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { stepWeight } from "../../play/timed-footwork";
import { WildsCreatureActor } from "../../play/WildsCreatureActor";
import type { PortableCardAsset } from "../../play/portable-card";
import type { WildsQualityProfile } from "../../play/wilds-quality-profile";
import type { ArenaCampaignOpponent } from "./campaign";
import type { MortalArenaState } from "./types";
import { battleElement } from "../../play/battle-engine";
import { createBattleEffects } from "../../play/wilds-battle-effects";
import { projectWildsBattleGesture } from "../../play/wilds-battle-motion";
import { writeWildsActorTravel } from "../../play/wilds-companion-gait";
import { arenaRivalAppearance, mortalArenaCameraDistance, mortalArenaRivalCreature, type ArenaImpact } from "./presentation";
import { projectCardKaiAppearance } from "../../play/card-kai-appearance";

declare global {
  interface Window {
    __MORTAL_ARENA_DIAGNOSTICS__?: Record<string, unknown>;
  }
}

export function MortalArenaScene({ state, roster, trainerFormId, opponent, qualityProfile, impactTick, hits, onFrameSample }: {
  state: MortalArenaState;
  roster: readonly PortableCardAsset[];
  trainerFormId?: string;
  opponent: ArenaCampaignOpponent;
  qualityProfile: WildsQualityProfile;
  impactTick: number;
  hits?: ArenaImpact[];
  onFrameSample?: (frameMs: number) => void;
}) {
  return (
    <div className="mortal-arena-canvas" aria-label="Live three-dimensional Mortal Arena">
      <Canvas
        camera={{ fov: 43, near: .1, far: 70, position: [0, 8.2, 12.8] }}
        dpr={qualityProfile.dpr}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl, size }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.12;
          gl.transmissionResolutionScale = .5;
          window.__MORTAL_ARENA_DIAGNOSTICS__ = {
            canvas: { cssWidth: size.width, cssHeight: size.height, dpr: qualityProfile.dpr },
            rules: "mortal-arena@1.0.0",
            quality: qualityProfile.tier
          };
        }}
        shadows={{ type: THREE.PCFShadowMap }}
      >
        {onFrameSample ? <MortalArenaFrameReporter onFrameSample={onFrameSample} /> : null}
        <ArenaWorld trainerFormId={trainerFormId} state={state} roster={roster} opponent={opponent} impactTick={impactTick} hits={hits} reducedMotion={qualityProfile.reducedMotion} particleScale={qualityProfile.particles} />
      </Canvas>
    </div>
  );
}

function MortalArenaFrameReporter({ onFrameSample }: { onFrameSample: (frameMs: number) => void }) {
  useFrame((_, delta) => onFrameSample(delta * 1_000));
  return null;
}

function ArenaWorld({ state, roster, trainerFormId, opponent, impactTick, hits, reducedMotion, particleScale }: {
  state: MortalArenaState;
  roster: readonly PortableCardAsset[];
  trainerFormId?: string;
  opponent: ArenaCampaignOpponent;
  impactTick: number;
  hits?: ArenaImpact[];
  reducedMotion: boolean;
  particleScale: number;
}) {
  const player = state.sides[0].fighters[state.sides[0].activeIndex]!;
  const rival = state.sides[1].fighters[state.sides[1].activeIndex]!;
  const rivalForm = mortalArenaRivalCreature(opponent.affinity,trainerFormId);
  const activeCard = roster[state.sides[0].activeIndex] ?? roster[0]!;
  return (
    <>
      <color attach="background" args={["#160b05"]} />
      <fog attach="fog" args={["#160b05", 14, 35]} />
      <ambientLight intensity={.72} color="#ffdca0" />
      <hemisphereLight args={["#8fc8ff", "#2a1008", 1.15]} />
      <directionalLight castShadow color="#fff0c2" intensity={2.2} position={[5, 11, 6]} shadow-mapSize={[512, 512]} />
      <pointLight color="#ff742f" intensity={18} distance={22} position={[0, 3, -8]} />
      <pointLight color="#69dfff" intensity={12} distance={11} position={[-5, 2.5, 3]} />
      <pointLight color="#ffcf62" intensity={14} distance={11} position={[5, 2.5, 3]} />
      <ArenaCamera state={state} impactTick={reducedMotion ? 0 : impactTick} />
      <ArenaArchitecture boss={opponent.kind === "boss"} particleScale={particleScale} />
      <ArenaFighter key={`player-${player.creatureId}`} hits={hits} tick={state.tick} reducedMotion={reducedMotion} card={activeCard} fighter={player} side="player" />
      <ArenaFighter key={`rival-${rival.creatureId}`} hits={hits} tick={state.tick} reducedMotion={reducedMotion} rivalCreature={rivalForm} card={activeCard} fighter={rival} opponent={opponent} side="rival" />
      <ArenaImpactVfx rivalFormId={rivalForm.formId} key={state.matchId} hits={hits} roster={roster} reducedMotion={reducedMotion} />
      <Sparkles count={Math.round(38 * particleScale)} color={opponent.kind === "boss" ? "#ff7045" : "#ffd970"} scale={[18, 4, 18]} size={2.4} speed={.35} />
      <ArenaDiagnostics state={state} />
    </>
  );
}

function ArenaCamera({ state, impactTick }: { state: MortalArenaState; impactTick: number }) {
  const { camera, size } = useThree();
  const shakeRef = useRef(0);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const shakeOffset = useMemo(() => new THREE.Vector3(), []);
  const desiredShake = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => { shakeRef.current = impactTick > 0 ? .16 : 0; }, [impactTick]);
  useFrame((_, delta) => {
    const left = state.sides[0].fighters[state.sides[0].activeIndex]!;
    const right = state.sides[1].fighters[state.sides[1].activeIndex]!;
    const centerX = (left.position.x + right.position.x) / 2_000;
    const centerZ = (left.position.z + right.position.z) / 2_000;
    const separationX = Math.abs(left.position.x - right.position.x) / 1_000;
    const separationZ = Math.abs(left.position.z - right.position.z) / 1_000;
    const distance = mortalArenaCameraDistance({
      separationX,
      separationZ,
      aspect: size.width / Math.max(1, size.height),
      verticalFovDegrees: camera instanceof THREE.PerspectiveCamera ? camera.fov : 43
    });
    if (camera instanceof THREE.PerspectiveCamera) {
      // Frame close exchanges tighter, with extra clearance for aerial attacks.
      const separation = Math.hypot(separationX,separationZ);
      const lift = Math.max(left.position.y ?? 0,right.position.y ?? 0)/1000;
      const zoom = 1 + .56 * (1-THREE.MathUtils.smoothstep(separation,1.6,6)) *
        (1-THREE.MathUtils.smoothstep(lift,.4,2.3));
      if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
    }
    desired.set(centerX, 6.4 + distance * .13, centerZ + distance);
    desiredShake.set(0, 0, 0);
    if (shakeRef.current > .003) {
      desiredShake.x = Math.sin(impactTick * 2.17) * shakeRef.current;
      desiredShake.y = Math.cos(impactTick * 1.31) * shakeRef.current * .45;
      shakeRef.current *= Math.pow(.045, delta);
    }
    // Preserve the authored shake envelope while following accepted movement immediately.
    shakeOffset.lerp(desiredShake, 1 - Math.pow(.0008, delta));
    desired.add(shakeOffset);
    camera.position.copy(desired);
    camera.lookAt(centerX, .72, centerZ);
  });
  return null;
}

function ArenaFighter({ card, fighter, opponent, side, rivalCreature, tick = 0, reducedMotion, hits }: {
  hits?: ArenaImpact[];
  tick?: number;
  reducedMotion?: boolean;
  rivalCreature?: ReturnType<typeof mortalArenaRivalCreature>;
  card: PortableCardAsset;
  fighter: MortalArenaState["sides"][number]["fighters"][number];
  opponent?: ArenaCampaignOpponent;
  side: "player" | "rival";
}) {
  const group = useRef<THREE.Group>(null);
  const target = useMemo(() => new THREE.Vector3(), []);
  const gait = useRef({ x: NaN, z: NaN, distance: 0, speed: 0 });
  const hit = hits?.find(h => h.receiving === (side === "player" ? 0 : 1) && h.defender.creatureId === fighter.creatureId);
  const contact = useMemo(() => {
    if (!hit) return;
    const dx = hit.defender.position.x - hit.attacker.position.x;
    const dz = hit.defender.position.z - hit.attacker.position.z;
    return { damage: hit.damage / Math.max(1, hit.defender.maxVitality),
      lateral: hit.defender.facing * dz / Math.max(1, Math.hypot(dx, dz)) };
  }, [hit]);
  useFrame((_, delta) => {
    target.set(fighter.position.x / 1_000, fighter.position.y / 1_000 + .46, fighter.position.z / 1_000);
    if (!group.current) return;
    writeWildsActorTravel(gait.current, target.x, target.z, delta);
    const step = fighter.footwork;
    const weight = reducedMotion ? 0 : stepWeight(step, tick);
    const drive = step?.direction === "up" ? weight : step?.direction === "back" ? -weight : 0;
    const bank = step?.direction === "left" ? weight : step?.direction === "right" ? -weight : 0;
    target.y -= .06 * weight;
    group.current.position.copy(target);
    group.current.rotation.set(.28 * drive, fighter.facing * Math.PI / 2, .32 * bank, "YXZ");
  });
  const primary = side === "player" ? card.manifest.variant.traits.palette.primary : opponent?.kind === "boss" ? "#ad2f28" : "#e29a2f";
  const accent = side === "player" ? card.manifest.variant.traits.palette.accent : opponent?.kind === "boss" ? "#ffcc58" : "#fff0a0";

  const familyId = rivalCreature?.familyId ?? card.manifest.familyId;
  const formId = rivalCreature?.formId ?? card.manifest.formId;
  const appearance = useMemo(() => side === "player" ? projectCardKaiAppearance(card)
    : arenaRivalAppearance(formId,fighter.definitionDigest), [side,card,formId,fighter.definitionDigest]);
  const action = fighter.action;
  const striking = action && (action.kind === "heavy" || action.kind === "light" || action.kind === "ability");
  const drive = striking ? (tick < action.activeFrom ? -.44 : tick <= action.activeUntil ? 1 :
    Math.max(0, (action.recoverUntil - tick) / Math.max(1, action.recoverUntil - action.activeUntil))) : undefined;
  const pose = fighter.vitality <= fighter.maxVitality * .15 ? "weakened" : fighter.guarding ? "brace" : (action ? striking && tick <= action.recoverUntil : fighter.recoveryTicks > 10) ? "attack" : "idle";
  return (
    <group ref={group} name={`mortal-arena-${side}`} scale={opponent?.kind === "boss" ? 1.28 : 1}>
      <WildsCreatureActor
        contact={contact} attackDrive={drive} reducedMotion={reducedMotion} gait={gait}
        injuryCount={Math.floor((1-fighter.vitality/fighter.maxVitality)*4)}
        accent={appearance?.palette.accent ?? accent}
        anatomy={appearance?.anatomy}
        cadenceMs={appearance?.cadenceMs} face={appearance?.face}
        familyId={familyId}
        formId={formId}
        glow={appearance?.palette.glow ?? accent}
        identityToken={appearance?.fingerprint ?? opponent?.id ?? card.id}
        morphology={appearance?.morphology}
        pose={pose}
        primary={appearance?.palette.primary ?? primary}
        secondary={appearance?.palette.secondary ?? primary}
      />
      <mesh position={[0, -.43, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[.5, .035, 8, 40]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={fighter.guarding ? 2.2 : .65} transparent opacity={.9} />
      </mesh>
      {fighter.focus > 0 ? <mesh position={[0, .65, 0]}><sphereGeometry args={[.72, 18, 12]} /><meshBasicMaterial color="#fff1a3" transparent opacity={Math.min(.22, fighter.focus / 4_000)} wireframe /></mesh> : null}
    </group>
  );
}

function ArenaImpactVfx({ hits, roster, rivalFormId, reducedMotion }: {
  rivalFormId: string;
  hits?: ArenaImpact[]; roster: readonly PortableCardAsset[]; reducedMotion: boolean;
}) {
  const effects = useMemo(createBattleEffects, []);
  const point = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => () => effects.dispose(), [effects]);
  useLayoutEffect(() => {
    if (!hits) { effects.reset(); return; }
    for (const { receiving, attacker, defender, damage } of hits) {
      const side = receiving === 0 ? "wild" : "player";
      const formId = side === "wild" ? rivalFormId
        : roster.find(card => card.id === attacker.creatureId)?.manifest.formId;
      const slot = attacker.action?.abilitySlot ?? (attacker.action?.kind === "heavy" ? 1 : 0);
      const gesture = projectWildsBattleGesture({ id:attacker.creatureId, element:battleElement(attacker.affinity),
        guard:attacker.guard, speed:attacker.speed }, slot, "", formId);
      const kind = attacker.action?.kind;
      if (kind === "light" || kind === "heavy") gesture.kind = kind === "light" ? "lunge" : "slam";
      const force = gesture.weight * (defender.vitality === 0 ? 1.35 : .88 + Math.min(.42, damage/defender.maxVitality*2));
      const from = attacker.position, to = defender.position;
      point.set(from.x/1000,from.y/1000+.86,from.z/1000);
      effects.launch(side,gesture,point,force);
      point.set(to.x/1000,to.y/1000+.86,to.z/1000);
      effects.trace(side,point,1);
      effects.contact(side,point,damage,defender.guarding,false);
    }
  }, [effects, hits, point, roster, rivalFormId]);
  useFrame(({ camera, size }, delta) => effects.frame(camera,delta,reducedMotion,size.height));
  return <primitive object={effects.group}/>;
}

function ArenaArchitecture({ boss, particleScale }: { boss: boolean; particleScale: number }) {
  const crowd = useMemo(() => Array.from({ length: Math.max(20, Math.round(48 * particleScale)) }, (_, index) => {
    const angle = index / Math.max(1, Math.round(48 * particleScale)) * Math.PI * 2;
    return [Math.cos(angle) * 12.5, .55 + (index % 3) * .18, Math.sin(angle) * 12.5] as const;
  }), [particleScale]);
  return (
    <group name="mortal-arena-authored-stage">
      <mesh receiveShadow>
        <cylinderGeometry args={[10.6, 11.2, .48, 72, 1, false]} />
        <meshStandardMaterial color="#392414" roughness={.72} metalness={.08} />
      </mesh>
      <mesh receiveShadow position={[0, -.36, 0]}>
        <cylinderGeometry args={[11.5, 12.8, .28, 48]} />
        <meshStandardMaterial color="#160d09" metalness={.22} roughness={.82} />
      </mesh>
      {Array.from({ length: 12 }, (_, index) => {
        const angle = index / 12 * Math.PI * 2;
        return <mesh key={`spoke:${index}`} position={[Math.cos(angle) * 5.7, .255, Math.sin(angle) * 5.7]} rotation={[0, -angle, 0]}>
          <boxGeometry args={[.075, .025, 10.2]} />
          <meshStandardMaterial color={index % 3 === 0 ? "#f2be4d" : "#70421f"} emissive={index % 3 === 0 ? "#8e4316" : "#1b0904"} emissiveIntensity={.5} />
        </mesh>;
      })}
      {[0, 1, 2].map((ring) => <mesh key={ring} position={[0, .27, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[2.5 + ring * 2.7, .035 + ring * .01, 8, 72]} /><meshStandardMaterial color={ring === 2 && boss ? "#ff5b36" : "#e8ba45"} emissive={ring === 2 && boss ? "#ff3c21" : "#9a5a12"} emissiveIntensity={boss ? 1.8 : .75} /></mesh>)}
      {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((angle) => <group key={angle} position={[Math.cos(angle) * 10.8, 0, Math.sin(angle) * 10.8]} rotation={[0, -angle, 0]}><mesh castShadow position={[-.72, 1.7, 0]} rotation={[0, 0, -.18]}><boxGeometry args={[.65, 3.6, .8]} /><meshStandardMaterial color="#51321b" roughness={.68} /></mesh><mesh castShadow position={[.72, 1.7, 0]} rotation={[0, 0, .18]}><boxGeometry args={[.65, 3.6, .8]} /><meshStandardMaterial color="#51321b" roughness={.68} /></mesh><mesh position={[0, 3.22, 0]}><boxGeometry args={[1.9, .42, .7]} /><meshStandardMaterial color="#d99f31" emissive="#7a3c10" emissiveIntensity={.5} /></mesh></group>)}
      {crowd.map((position, index) => <mesh key={index} position={position}><sphereGeometry args={[.12, 6, 5]} /><meshBasicMaterial color={index % 5 === 0 ? "#ffd66a" : "#6c4020"} /></mesh>)}
    </group>
  );
}

function ArenaDiagnostics({ state }: { state: MortalArenaState }) {
  const { gl } = useThree();
  useFrame(() => {
    if (!window.__MORTAL_ARENA_DIAGNOSTICS__) return;
    window.__MORTAL_ARENA_DIAGNOSTICS__ = {
      ...window.__MORTAL_ARENA_DIAGNOSTICS__,
      tick: state.tick,
      phase: state.phase,
      fighters: state.sides.reduce((sum, side) => sum + side.fighters.length, 0),
      renderer: { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures }
    };
  });
  return null;
}
