"use client";
import type {WildsEquipmentControlState} from './wilds-equipment-controls';

import { playerBodyBreathExpansion } from "./player-breath-energy";

import { projectWildsExplorerAnatomy } from "./wilds-explorer-anatomy";
import { createWildsExplorerFace, createWildsExplorerTorso } from "./wilds-explorer-face";
import { createWildsExplorerHand } from "./wilds-explorer-hands";
import { createWildsFaceMaterial } from "./wilds-face-geometry";
import { projectWildsBlinkProfile, sampleWildsBlink } from "./wilds-face-motion";
import { useWildsCharacterTexture } from "./wilds-character-material";
import { useWildsNaturalTexture } from "./wilds-natural-material";
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { createWildsExplorerGait, recordWildsExplorerStep, writeWildsExplorerGait } from "./wilds-explorer-gait";
import { WILDS_EXPLORER_BOOT_SOLE, WILDS_EXPLORER_HIP_HALF_WIDTH, WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH, writeWildsExplorerFoot } from "./wilds-explorer-footing";
import { wildsLandingCompression, type WildsLandingContact } from "./wilds-contact-motion";
import { WILDS_CROUCH_EYE_DROP, type WildsPresenceMotion } from "./wilds-presence-motion";
import { createWildsSleepingRigPlacement, sameWildsSleepSupport } from "./wilds-sleep-contact";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PlayState } from "@/features/play/game-state";
import type { WildzCharacterGenesis } from "@/features/identity/wildz-genesis";
import { projectWildzExplorerRender } from "@/features/play/wildz-explorer-proof";
import { useWildsReadability } from "@/features/play/WildsReadabilityContext";
import type { WildsAerialTraversalState } from "@/features/play/wilds-aerial-traversal";
import {
  writeWildsExplorerOrientation,
  writeWildsExplorerWingFlightPose
} from "@/features/play/wilds-explorer-flight-pose";

import type { WildsBedSleepPose } from "./wilds-construction-function";
import { sampleWildsHandPose, wildsHandReachAngles, WILDS_FOREARM_LENGTH, WILDS_UPPER_ARM_LENGTH, type WildsHandAction, type WildsHandActionState } from "./wilds-player-actions";
import type {WildsVerticalTraversalState} from './wilds-vertical-traversal';
import {WildsHeldCreationEquipmentMesh,type WildsHeldCreationEquipment} from './WildsHeldCreationEquipment';

type ExplorerStyle = "female" | "male";

const palette = {
  skin: "#b97856",
  hair: "#241a17",
  trousers: "#243747",
  boots: "#5b3d2c",
  leather: "#8d623e",
  gold: "#f0c75e"
};

let packBadgeTexture: THREE.Texture | null = null;
let packBadgeLoading: Promise<void> | null = null;

function getPackBadgeTexture() {
  if (packBadgeTexture) return packBadgeTexture;
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  if (canvas) {
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#10231d";
      context.fillRect(0, 0, 1, 1);
    }
  }
  const texture = new THREE.Texture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (canvas) texture.needsUpdate = true;
  packBadgeTexture = texture;
  return texture;
}

async function loadPackBadgeTexture(target: THREE.Texture) {
  let loaded: THREE.Texture | undefined;
  try {
    loaded = await new THREE.TextureLoader().loadAsync("/brand/explorer-pack-badge.svg");
    target.dispose();
    target.image = loaded.image;
    target.needsUpdate = true;
  } catch { /* A badge request must never hold the world behind Suspense. */ }
  finally { loaded?.dispose(); }
}

type ExplorerLimbShape = "sleeve" | "forearm" | "thigh" | "calf";
const limbProfiles: Record<ExplorerLimbShape, readonly number[]> = {
  sleeve: [.59, .96, 1, .94, .79, .76, .71],
  forearm: [.78, .98, 1, .89, .75, .58, .53],
  thigh: [.89, 1, .96, .87, .77, .72, .68],
  calf: [.81, .87, 1, .96, .74, .62, .56]
};
const limbGeometries = new Map<ExplorerLimbShape, THREE.LatheGeometry>();

function explorerLimbGeometry(shape: ExplorerLimbShape) {
  const shared = limbGeometries.get(shape);
  if (shared) return shared;
  const profile = limbProfiles[shape];
  const rings = [...profile].reverse().map((width, index) => new THREE.Vector2(width, -.5 + index / (profile.length - 1)));
  rings.unshift(new THREE.Vector2(0, -.5));
  rings.push(new THREE.Vector2(0, .5));
  const geometry = new THREE.LatheGeometry(rings, 10);
  geometry.scale(1, 1, .89);
  limbGeometries.set(shape, geometry);
  return geometry;
}

let hairGeometry: THREE.SphereGeometry | undefined;

function ExplorerHair({ long, color, texture }: { long: boolean; color: string; texture: THREE.Texture }) {
  let geometry = hairGeometry;
  if (!geometry) {
    geometry = new THREE.SphereGeometry(.225, 24, 12, 0, Math.PI * 2, 0, Math.PI * .55);
    const positions = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    const colors = new Float32Array(positions.count * 3);
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index), y = positions.getY(index), z = positions.getZ(index);
      const angle = Math.atan2(z, x);
      const front = Math.max(0, -Math.sin(angle));
      const edge = 1 - uv.getY(index);
      const lock = Math.sin(angle * 9 + edge * 3) * .43 + Math.sin(angle * 17 - edge * 4) * .17;
      const thickness = 1 + lock * .075 * edge;
      const hairline = front * (.025 + .034 * Math.abs(Math.cos(angle))) + lock * .022;
      positions.setXYZ(index, x * thickness + edge * edge * lock * .01, y + edge * edge * hairline, z * thickness);
      const shade = .95 + lock * .25 - edge * .13;
      colors.set([shade, shade, shade], index * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    hairGeometry = geometry;
  }
  return (
    <mesh castShadow position={[0, .069, .025]} scale={long ? [1.1, .9, 1.08] : [1.09, .76, 1.07]}>
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial vertexColors map={texture} color={color} roughness={.78} />
    </mesh>
  );
}

function LimbSegment({
  color,
  length,
  radius,
  shape
}: {
  color: string;
  length: number;
  radius: number;
  shape: ExplorerLimbShape;
}) {
  const skin = shape === "forearm";
  const cloth = useWildsCharacterTexture(skin ? null : "cloth");
  const grain = useWildsNaturalTexture("skin");
  const surface = skin ? grain : cloth;
  return (
    <mesh castShadow position={[0, -length / 2, 0]} scale={[radius, length, radius]}>
      <primitive object={explorerLimbGeometry(shape)} attach="geometry" />
      <meshStandardMaterial map={surface} color={color} roughness={skin ? .66 : .84} />
    </mesh>
  );
}

function transformedGeometry(
  geometry: THREE.BufferGeometry,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0]
) {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale)
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function mergedBackpackGeometry() {
  const parts = [
    transformedGeometry(new THREE.CapsuleGeometry(0.27, 0.31, 6, 12), [0, 0.02, 0], [1, 1, 0.48]),
    transformedGeometry(new THREE.BoxGeometry(0.5, 0.16, 0.12), [0, 0.2, 0.08], [1, 1, 1], [-0.18, 0, 0]),
    transformedGeometry(new THREE.BoxGeometry(0.16, 0.27, 0.16), [-0.29, -0.07, 0.01], [1, 1, 1], [0, 0, -0.08]),
    transformedGeometry(new THREE.BoxGeometry(0.16, 0.27, 0.16), [0.29, -0.07, 0.01], [1, 1, 1], [0, 0, 0.08]),
    transformedGeometry(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 10), [0, -0.31, 0.04], [1, 1, 1], [0, 0, Math.PI / 2])
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_backpack_geometry_merge_failed");
  merged.computeVertexNormals();
  return merged;
}

function mergedBackpackHardwareGeometry() {
  const parts = [
    transformedGeometry(new THREE.BoxGeometry(0.055, 0.075, 0.035), [-0.12, -0.08, 0.151], [1, 1, 1]),
    transformedGeometry(new THREE.BoxGeometry(0.055, 0.075, 0.035), [0.12, -0.08, 0.151], [1, 1, 1]),
    transformedGeometry(new THREE.TorusGeometry(0.12, 0.018, 5, 18, Math.PI), [0, 0.34, -0.02], [1, 1, 0.7], [Math.PI / 2, 0, 0])
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_backpack_hardware_merge_failed");
  merged.computeVertexNormals();
  return merged;
}

function ExplorerBackpack({
  accent,
  aerialPalette,
  backpackRef,
  harnessRef,
  leftWingRef,
  rightWingRef
}: {
  accent: string;
  aerialPalette: Readonly<{ primary: string; accent: string; glow: string }>;
  backpackRef: React.RefObject<THREE.Group | null>;
  harnessRef: React.RefObject<THREE.Group | null>;
  leftWingRef: React.RefObject<THREE.Mesh | null>;
  rightWingRef: React.RefObject<THREE.Mesh | null>;
}) {
  const leather = useWildsCharacterTexture("leather");
  const badge = getPackBadgeTexture();
  useEffect(() => { packBadgeLoading ??= loadPackBadgeTexture(badge); }, [badge]);
  const shellGeometry = useMemo(mergedBackpackGeometry, []);
  const hardwareGeometry = useMemo(mergedBackpackHardwareGeometry, []);
  const wingShape = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.18, 0.28, 0.48, 0.67, 0.98, 0.78);
    shape.bezierCurveTo(0.82, 0.48, 0.72, 0.22, 0.74, -0.06);
    shape.bezierCurveTo(0.57, 0.09, 0.45, 0.12, 0.4, -0.17);
    shape.bezierCurveTo(0.25, -0.02, 0.13, 0.02, 0, 0);
    return shape;
  }, []);
  useEffect(() => () => {
    shellGeometry.dispose();
    hardwareGeometry.dispose();
  }, [hardwareGeometry, shellGeometry]);
  return (
    <group name="trail-pack" position={[0, 0.24, 0.2]} ref={backpackRef} rotation={[0.03, 0, 0]}>
      <mesh castShadow geometry={shellGeometry}>
        <meshStandardMaterial map={leather} bumpMap={leather} bumpScale={.012} color="#8a603d" emissive="#3c2518" emissiveIntensity={0.055} metalness={0.03} roughness={0.76} />
      </mesh>
      <mesh castShadow geometry={hardwareGeometry}>
        <meshStandardMaterial color="#c7a85a" metalness={0.66} roughness={0.3} />
      </mesh>
      <mesh castShadow position={[0, 0.035, 0.151]}>
        <boxGeometry args={[0.34, 0.34, 0.022]} />
        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveMap={badge} emissiveIntensity={0.35} map={badge} metalness={0.04} roughness={0.58} />
      </mesh>
      <mesh position={[0, -0.245, 0.147]}>
        <boxGeometry args={[0.31, 0.025, 0.018]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.34} roughness={0.42} />
      </mesh>
      <group name="wilds-aerial-harness" ref={harnessRef} visible={false}>
        <mesh castShadow position={[-0.28, 0.08, 0.04]} ref={leftWingRef} rotation={[0.12, 0.18, -1.42]} scale={[-0.92, 0.92, 1]}>
          <shapeGeometry args={[wingShape, 4]} />
          <meshStandardMaterial color={aerialPalette.primary} emissive={aerialPalette.glow} emissiveIntensity={0.62} metalness={0.08} roughness={0.34} side={THREE.DoubleSide} transparent opacity={0.9} />
        </mesh>
        <mesh castShadow position={[0.28, 0.08, 0.04]} ref={rightWingRef} rotation={[-0.12, -0.18, 1.42]} scale={[0.92, 0.92, 1]}>
          <shapeGeometry args={[wingShape, 4]} />
          <meshStandardMaterial color={aerialPalette.accent} emissive={aerialPalette.glow} emissiveIntensity={0.62} metalness={0.08} roughness={0.34} side={THREE.DoubleSide} transparent opacity={0.9} />
        </mesh>
      </group>
    </group>
  );
}

function mergedScubaKitGeometry() {
  const parts = [
    transformedGeometry(new THREE.TorusGeometry(0.19, 0.026, 6, 18), [0, 1.58, -0.205], [1, 0.72, 1], [Math.PI / 2, 0, 0]),
    transformedGeometry(new THREE.CylinderGeometry(0.12, 0.12, 0.62, 10), [0, 1.04, 0.27], [1, 1, 0.72]),
    transformedGeometry(new THREE.ConeGeometry(0.17, 0.48, 4), [-0.12, 0.14, -0.16], [0.7, 1, 0.22], [-Math.PI / 2, 0, 0]),
    transformedGeometry(new THREE.ConeGeometry(0.17, 0.48, 4), [0.12, 0.14, -0.16], [0.7, 1, 0.22], [-Math.PI / 2, 0, 0])
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_scuba_geometry_merge_failed");
  merged.computeVertexNormals();
  return merged;
}

function ExplorerScubaKit({ accent, visible }: { accent: string; visible: boolean }) {
  const geometry = useMemo(mergedScubaKitGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group name="wilds-scuba-kit" visible={visible}>
    <mesh castShadow geometry={geometry}>
      <meshStandardMaterial color="#8debd7" emissive={accent} emissiveIntensity={0.24} metalness={0.16} roughness={0.38} />
    </mesh>
  </group>;
}

export function WildsExplorer({
  character,
  identityKey,
  style,
  worldPosition,
  groundSurfaceAt,
  sceneFloorY = 0,
  remote = false,
  crouched = false,
  presenceMotion,
  locomotion = "ground",
  scubaVisible = false,
  sleepPose,
  kaiUPulse,
  bodyReadiness = 100,
  aerialStateRef,
  verticalTraversalRef,
  landingContactRef,
  handActionsRef,
  equipmentControlsRef,
  facingRef,
  eyePoseRef,
  firstPerson = false,
  heldCreationEquipment,
  aerialPalette = { primary: "#c9fff0", accent: "#f5d46c", glow: "#76f3cf" }
}: {
  character?: WildzCharacterGenesis;
  identityKey?:string;
  style: ExplorerStyle;
  worldPosition: PlayState["player"];
  groundSurfaceAt?: (x: number, z: number) => number;
  sceneFloorY?: number;
  remote?: boolean;
  crouched?: boolean;
  presenceMotion?: WildsPresenceMotion;
  locomotion?: "ground" | "swim";
  scubaVisible?: boolean;
  sleepPose?: WildsBedSleepPose;
  kaiUPulse?: number;
  bodyReadiness?: number;
  aerialStateRef?: MutableRefObject<WildsAerialTraversalState>;
  verticalTraversalRef?: MutableRefObject<WildsVerticalTraversalState>;
  landingContactRef?: MutableRefObject<WildsLandingContact>;
  handActionsRef?: MutableRefObject<WildsHandActionState>;
  equipmentControlsRef?:MutableRefObject<WildsEquipmentControlState>;
  facingRef?: MutableRefObject<number>;
  eyePoseRef?: MutableRefObject<{x:number;y:number;z:number}>;
  firstPerson?: boolean;
  heldCreationEquipment?: WildsHeldCreationEquipment;
  aerialPalette?: Readonly<{ primary: string; accent: string; glow: string }>;
}) {
  const readability = useWildsReadability();
  const sleeping = Boolean(sleepPose);
  const breathClock = useRef({ kaiUPulse: kaiUPulse ?? 0, observedAt: 0 });
  useEffect(() => {
    breathClock.current.kaiUPulse = kaiUPulse ?? 0;
    breathClock.current.observedAt = performance.now();
  }, [kaiUPulse]);
  const tiredness = 1 - Math.max(0, Math.min(100, bodyReadiness)) / 100;
  const proofRender = useMemo(() => character ? projectWildzExplorerRender(character) : null, [character]);
  const renderStyle = proofRender?.style ?? style;
  const appearance = proofRender?.appearance ?? {
    skin: palette.skin,
    hair: palette.hair,
    hairProfile: renderStyle === "female" ? "river-braid" : "canopy-crop",
    outfitProfile: "trailweaver",
    outfitPrimary: renderStyle === "female" ? "#9F5272" : "#376B8D",
    outfitSecondary: renderStyle === "female" ? "#593348" : "#21465E",
    materialRoughness: 0.68,
    accessory: "trail-satchel",
    trail: "mint-ripple",
    signatureMark: "sprout",
    signatureSeed: 0.5
  };
  const anatomy=useMemo(()=>projectWildsExplorerAnatomy(identityKey??character?.identityRef??`wildz:explorer:${style}`),[identityKey,character?.identityRef,style]);
  const clothTexture=useWildsCharacterTexture("cloth");
  const skinTexture=useWildsNaturalTexture("skin"),hairTexture=useWildsNaturalTexture("bark");
  const faceGeometry=useMemo(()=>createWildsExplorerFace(anatomy,appearance.skin,appearance.hair,remote),[anatomy,appearance.skin,appearance.hair,remote]);
  const faceSurface=useMemo(()=>createWildsFaceMaterial(skinTexture, .64, remote ? 0 : .0025),[skinTexture,remote]);
  const blinkProfile=useMemo(()=>projectWildsBlinkProfile(anatomy.fingerprint,anatomy.detail.blinkMs),[anatomy]);
  const torsoGeometry=useMemo(()=>createWildsExplorerTorso(anatomy),[anatomy]);
  const handGeometry=useMemo(()=>({
    left:createWildsExplorerHand(anatomy,appearance.skin,-1,remote),
    right:createWildsExplorerHand(anatomy,appearance.skin,1,remote)
  }),[anatomy,appearance.skin,remote]);
  const handMaterial=useMemo(()=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:.64}),[]);
  useEffect(()=>()=>{faceGeometry.dispose();torsoGeometry.dispose();},[faceGeometry,torsoGeometry]);
  useEffect(()=>()=>{handGeometry.left.dispose();handGeometry.right.dispose();},[handGeometry]);
  useEffect(()=>()=>handMaterial.dispose(),[handMaterial]);
  useEffect(()=>()=>faceSurface.material.dispose(),[faceSurface]);
  const root = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const spine = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const leftShoulder = useRef<THREE.Group>(null);
  const rightShoulder = useRef<THREE.Group>(null);
  const leftElbow = useRef<THREE.Group>(null);
  const rightElbow = useRef<THREE.Group>(null);
  const leftWrist = useRef<THREE.Mesh>(null), rightWrist = useRef<THREE.Mesh>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);
  const leftShin = useRef<THREE.Group>(null);
  const rightShin = useRef<THREE.Group>(null);
  const leftBoot = useRef<THREE.Group>(null);
  const rightBoot = useRef<THREE.Group>(null);
  const satchel = useRef<THREE.Group>(null);
  const scarf = useRef<THREE.Mesh>(null);
  const aerialHarness = useRef<THREE.Group>(null);
  const leftWing = useRef<THREE.Mesh>(null);
  const rightWing = useRef<THREE.Mesh>(null);
  const previousPosition = useRef(worldPosition);
  const movingUntil = useRef(0);
  const groundGait = useMemo(createWildsExplorerGait, []);
  const gaitPose = useRef({ stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 });
  const bodyLoad = useRef({ drive: 0, turn: 0, crouch: 0 });
  const footing = useRef({ sample: groundSurfaceAt, x: NaN, z: NaN, heading: NaN, floor: NaN, left: 0, right: 0 });
  const footPose = useRef({ leftDrop: NaN, rightDrop: NaN, reach: NaN });
  const facing = useRef(0);
  const eyePoint = useMemo(() => new THREE.Vector3(), []);
  const headAnchor = useMemo(() => new THREE.Vector3(), []);
  const handPoint = useMemo(() => new THREE.Vector3(), []);
  const placeSleepingRig = useRef<ReturnType<typeof createWildsSleepingRigPlacement> | null>(null);
  const sleepContact = useRef<{ pose: WildsBedSleepPose; height: number } | null>(null);

  useLayoutEffect(() => {
    const dx = worldPosition.x - previousPosition.current.x;
    const dz = worldPosition.z - previousPosition.current.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.001) {
      const now = performance.now();
      const heading = Math.atan2(-dx, -dz);
      if (remote) {
        movingUntil.current = now + 280;
      } else if (distance <= 2.2 && now - groundGait.at <= 100) {
        const turn = heading - facing.current;
        const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
        bodyLoad.current.turn = THREE.MathUtils.clamp(bodyLoad.current.turn + angle * .09, -.14, .14);
      } else {
        bodyLoad.current.turn = 0;
      }
      if (!remote) recordWildsExplorerStep(groundGait, distance, now);
      facing.current = heading;
      if (facingRef) facingRef.current = facing.current;
    }
    previousPosition.current = worldPosition;
  }, [worldPosition, facingRef, groundGait, remote]);

  useFrame((_, delta) => {
    if (!root.current) return;
    const now = performance.now();
    const elapsed = now / 1_000;
    faceSurface.blink.value = sampleWildsBlink(blinkProfile, now, sleeping, readability.motionScale);
    const gait = gaitPose.current;
    if (!remote) writeWildsExplorerGait(gait, groundGait, now);
    const moving = remote ? now < movingUntil.current : gait.moving;
    const aerialMode = aerialStateRef?.current.mode ?? "ground";
    const jumpVelocity = verticalTraversalRef?.current.jumpVelocity;
    const jumping = jumpVelocity !== undefined;
    const jumpTuck = jumping ? THREE.MathUtils.clamp((jumpVelocity + 5) / 7.5, 0, 1) : 0;
    const grounded = !sleeping && !jumping && locomotion === "ground" && aerialMode === "ground";
    const load = bodyLoad.current;
    const motion = readability.motionScale;
    const landing = landingContactRef?.current;
    const compression = grounded && landing ? wildsLandingCompression(landing, now) * motion : 0;
    const dt = Math.min(delta, .05);
    const drive = grounded && !remote ? gait.weight : 0;
    const stanceTarget = Number(grounded && (presenceMotion?.crouched ?? crouched));
    load.crouch = motion > 0 ? THREE.MathUtils.damp(load.crouch, stanceTarget, 22, dt) : stanceTarget;
    const stance = load.crouch;
    // The feet follow accepted travel immediately. The torso carries the previous
    // load into the first moment of braking, then settles independently.
    const braking = Math.max(0, load.drive - drive) * motion;
    load.drive = THREE.MathUtils.damp(load.drive, drive, 14, dt);
    load.turn *= Math.exp(-13 * dt);
    const sway = grounded && !remote ? gait.sway * motion : 0;
    const stride = grounded && moving ? (remote ? Math.sin(elapsed * 11.5) : gait.stride) * motion : 0;
    const footPlant = grounded && moving ? (remote ? Math.max(0, Math.cos(elapsed * 23)) : gait.footPlant) : grounded ? 1 : 0;
    const swimStroke = locomotion === "swim" ? Math.sin(elapsed * 3.8) * readability.motionScale : 0;
    const airborne = aerialMode !== "ground";
    const equipmentControl=equipmentControlsRef?.current;
    const aiming=!sleeping&&!!heldCreationEquipment&&Boolean(equipmentControl&&(equipmentControl.aiming||now-equipmentControl.shotAt<180)||equipmentControl?.drawingAt!==null&&equipmentControl?.drawingAt!==undefined);
    if(aiming&&equipmentControl){facing.current=Math.atan2(-equipmentControl.aimDirection.x,-equipmentControl.aimDirection.z);if(facingRef)facingRef.current=facing.current;}
    const leftAction = handActionsRef?.current.left ?? null, rightAction = handActionsRef?.current.right ?? null;
    const leftPose = sampleWildsHandPose(sleeping ? null : leftAction, now), rightPose = sampleWildsHandPose(sleeping ? null : rightAction, now);
    const verticalVelocity = aerialStateRef?.current.verticalVelocity ?? 0;
    const breath = (playerBodyBreathExpansion(breathClock.current.kaiUPulse, Math.max(0, now - breathClock.current.observedAt)) - .5) * .036 * (1 + tiredness * .5) * readability.motionScale;
    const bodyPitch = sleepPose ? sleepPose.pitch : locomotion === "swim"
      ? moving ? -1.42 : -0.78
      : airborne
        ? aerialMode === "glide" || moving ? -1.12 : verticalVelocity < -0.2 ? -0.32 : 0
        : 0;
    const nextPitch = remote && readability.motionScale !== 0
      ? THREE.MathUtils.damp(root.current.rotation.x, bodyPitch, 7, delta)
      : bodyPitch;
    writeWildsExplorerOrientation(root.current.rotation, sleepPose?.heading ?? facing.current, nextPitch, remote ? 0.11 : 1);
    root.current.position.x = sleepPose?.position[0] ?? 0;
    root.current.position.z = sleepPose?.position[2] ?? 0;
    root.current.position.y = sleepPose ? sleepContact.current?.height ?? sleepPose.position[1] : Math.abs(stride) * .026 - (firstPerson ? 0 : compression * .044);
    if (hips.current) {
      hips.current.rotation.y = grounded ? stride * 0.08 : 0;
      hips.current.rotation.z = sway * .042;
      hips.current.position.y = 0.72 + footPlant * 0.012 - compression * .022 - stance * .32;
    }
    if (spine.current) {
      spine.current.rotation.y = grounded ? -stride * 0.06 : 0;
      spine.current.position.y = .92 - stance * (WILDS_CROUCH_EYE_DROP / root.current.scale.x - .033);
      spine.current.rotation.x = grounded ? tiredness * .09 - drive * motion * .077 + braking * .105 - compression * .19 - stance * .32 : 0;
      spine.current.rotation.z = grounded ? -sway * .058 + load.turn * motion : 0;
      spine.current.scale.y = sleeping ? 1 : 1 + breath;
      spine.current.scale.z = sleeping ? 1 + breath * .4 : 1;
    }
    if (leftShoulder.current) leftShoulder.current.rotation.x = locomotion === "swim" ? -0.55 + swimStroke * 0.72 : grounded ? stride * 0.52 : airborne ? -0.42 : 0;
    if (rightShoulder.current) rightShoulder.current.rotation.x = locomotion === "swim" ? -0.55 - swimStroke * 0.72 : grounded ? -stride * 0.52 : airborne ? -0.42 : 0;
    if (leftElbow.current) leftElbow.current.rotation.x = locomotion === "swim" ? -0.22 - swimStroke * 0.34 : grounded ? Math.max(0, -stride) * 0.22 - 0.08 : -0.08;
    if (rightElbow.current) rightElbow.current.rotation.x = locomotion === "swim" ? -0.22 + swimStroke * 0.34 : grounded ? Math.max(0, stride) * 0.22 - 0.08 : -0.08;
    if (jumping) {
      if (leftShoulder.current) leftShoulder.current.rotation.x = -.18 - jumpTuck * .32;
      if (rightShoulder.current) rightShoulder.current.rotation.x = -.24 - jumpTuck * .18;
    }
    if (hips.current && leftKnee.current && leftShin.current && leftBoot.current
      && rightKnee.current && rightShin.current && rightBoot.current) {
      const pose = footPose.current;
      if (!remote && !firstPerson && grounded) {
        const scale = root.current.scale.x;
        const contact = footing.current;
        const { x, z } = worldPosition;
        const heading = facing.current;
        const floor = verticalTraversalRef?.current.worldY ?? 0;
        if (contact.x !== x || contact.z !== z || contact.heading !== heading || contact.floor !== floor || contact.sample !== groundSurfaceAt) {
          const width = WILDS_EXPLORER_HIP_HALF_WIDTH * scale;
          const dx = width * Math.cos(heading), dz = -width * Math.sin(heading);
          contact.x = x; contact.z = z; contact.heading = heading; contact.floor = floor; contact.sample = groundSurfaceAt;
          contact.left = contact.right = 0;
          if (groundSurfaceAt && Math.abs(groundSurfaceAt(x, z) - floor) < .06) {
            // Follow the admitted terrain under each foot. Elevated supports
            // already supply a separate floor through vertical traversal.
            contact.left = THREE.MathUtils.clamp((groundSurfaceAt(x - dx, z - dz) - floor) / scale, -.065, .13);
            contact.right = THREE.MathUtils.clamp((groundSurfaceAt(x + dx, z + dz) - floor) / scale, -.065, .13);
          }
        }
        const hipY = hips.current.position.y - .06 + root.current.position.y;
        const reach = stride * .19 * (1 - stance * .5);
        const swing = (1 - footPlant) * .095 * motion * (1 - stance * .38);
        const leftDrop = hipY - WILDS_EXPLORER_BOOT_SOLE - contact.left - Math.max(0, -gait.sway) * swing;
        const rightDrop = hipY - WILDS_EXPLORER_BOOT_SOLE - contact.right - Math.max(0, gait.sway) * swing;
        if (pose.leftDrop !== leftDrop || pose.reach !== reach) {
          writeWildsExplorerFoot(leftKnee.current.rotation, leftShin.current.rotation, leftBoot.current.rotation, leftDrop, -reach);
        }
        if (pose.rightDrop !== rightDrop || pose.reach !== reach) {
          writeWildsExplorerFoot(rightKnee.current.rotation, rightShin.current.rotation, rightBoot.current.rotation, rightDrop, reach);
        }
        pose.leftDrop = leftDrop; pose.rightDrop = rightDrop; pose.reach = reach;
      } else {
        pose.reach = NaN;
        leftBoot.current.rotation.x = rightBoot.current.rotation.x = 0;
        leftKnee.current.rotation.x = jumping ? .12 + jumpTuck * .37 : locomotion === "swim" ? .18 + swimStroke * .28
          : grounded ? -stride * .7 + compression * .30 + stance * .95 : airborne && moving ? .46 : .08;
        rightKnee.current.rotation.x = jumping ? .12 + jumpTuck * .22 : locomotion === "swim" ? .18 - swimStroke * .28
          : grounded ? stride * .7 + compression * .30 + stance * .95 : airborne && moving ? .46 : .08;
        const kneeTuck = sleeping ? 0 : jumping ? -.2 - jumpTuck * .47 : airborne ? -.28 : -compression * .61 - stance * 1.75;
        leftShin.current.rotation.x = kneeTuck - (grounded ? Math.max(0, stride) * .53 : Math.max(0, swimStroke) * .22);
        rightShin.current.rotation.x = kneeTuck - (grounded ? Math.max(0, -stride) * .53 : Math.max(0, -swimStroke) * .22);
      }
    }
    if (!sleeping) {
      if(leftShoulder.current)leftShoulder.current.rotation.x=THREE.MathUtils.lerp(leftShoulder.current.rotation.x,leftPose.shoulderX,leftPose.weight);
      if(rightShoulder.current)rightShoulder.current.rotation.x=THREE.MathUtils.lerp(rightShoulder.current.rotation.x,rightPose.shoulderX,rightPose.weight);
      if(leftElbow.current)leftElbow.current.rotation.x+=leftPose.elbowX;
      if(rightElbow.current)rightElbow.current.rotation.x+=rightPose.elbowX;
    }
    if (leftShoulder.current) leftShoulder.current.rotation.y = 0;
    if (rightShoulder.current) rightShoulder.current.rotation.y = 0;
    if (sleeping) {
      if (leftShoulder.current) leftShoulder.current.rotation.set(.03, 0, -.15);
      if (rightShoulder.current) rightShoulder.current.rotation.set(.08, 0, .12);
      if (leftElbow.current) leftElbow.current.rotation.x = -.21;
      if (rightElbow.current) rightElbow.current.rotation.x = -.14;
    } else {
      if (leftShoulder.current) leftShoulder.current.rotation.z = 0;
      if (rightShoulder.current) rightShoulder.current.rotation.z = 0;
    }
    const torso = spine.current;
    if (!aiming && !sleeping && torso && (leftAction?.target && leftPose.weight || rightAction?.target && rightPose.weight)) {
      torso.rotation.x -= Math.max(leftPose.weight, rightPose.weight) * .11;
      const reachTarget = (target: NonNullable<WildsHandAction["target"]>, weight: number, shoulder: THREE.Group, elbow: THREE.Group) => {
        handPoint.set(target.x - worldPosition.x, target.y - sceneFloorY, target.z - worldPosition.z);
        torso.worldToLocal(handPoint).sub(shoulder.position);
        const reach = wildsHandReachAngles(handPoint.x, handPoint.y, handPoint.z);
        shoulder.rotation.y = reach.yaw * weight;
        shoulder.rotation.x = THREE.MathUtils.lerp(shoulder.rotation.x, reach.pitch, weight);
        elbow.rotation.x = THREE.MathUtils.lerp(elbow.rotation.x, reach.elbow, weight);
      };
      if (leftShoulder.current && leftElbow.current && leftAction?.target && leftPose.weight) {
        reachTarget(leftAction.target, leftPose.weight, leftShoulder.current, leftElbow.current);
      }
      if (rightShoulder.current && rightElbow.current && rightAction?.target && rightPose.weight) {
        reachTarget(rightAction.target, rightPose.weight, rightShoulder.current, rightElbow.current);
      }
    }
    if(aiming){
      // Bring the real hands into a narrow portrait eye view, without a second rig.
      if(leftShoulder.current)leftShoulder.current.position.x=firstPerson?-.12:-.25;
      if(rightShoulder.current)rightShoulder.current.position.x=firstPerson?.12:.25;
      const recoil=equipmentControl?Math.max(0,1-(now-equipmentControl.shotAt)/160)*.15:0;
      if(leftShoulder.current)leftShoulder.current.rotation.x=Math.PI/2+.12+Math.asin(Math.max(-1,Math.min(1,equipmentControl?.aimDirection.y??0)))-recoil;
      if(rightShoulder.current)rightShoulder.current.rotation.x=Math.PI/2+.12+Math.asin(Math.max(-1,Math.min(1,equipmentControl?.aimDirection.y??0)))-recoil;
      if(leftElbow.current)leftElbow.current.rotation.x=-.12;
      if(rightElbow.current)rightElbow.current.rotation.x=-.12-(equipmentControl?.drawingAt!==null&&equipmentControl?.drawingAt!==undefined?Math.min(1,(now-equipmentControl.drawingAt)/700)*.4:0);
    }else{if(leftShoulder.current)leftShoulder.current.position.x=-.25;if(rightShoulder.current)rightShoulder.current.position.x=.25;}
    // Preserve inward palms at rest; each active wrist turns independently.
    if(leftWrist.current)leftWrist.current.rotation.y=aiming&&heldCreationEquipment?.hand==='left'?0:Math.PI/2-leftPose.wristY;
    if(rightWrist.current)rightWrist.current.rotation.y=aiming&&heldCreationEquipment?.hand==='right'?0:-Math.PI/2+rightPose.wristY;
    if (head.current && spine.current) {
      // The neck extends forward from the collar as the torso folds. Its base
      // remains inside the collar while the jaw clears the shoulder line.
      headAnchor.set(0, .65 + stance * .05, -.01 - stance * .014)
        .applyEuler(spine.current.rotation).add(spine.current.position);
      head.current.position.copy(headAnchor);
      head.current.rotation.x = grounded ? tiredness * .07 + spine.current.rotation.x * (.24 - stance * .08) : 0;
      head.current.rotation.z = spine.current.rotation.z * .3;
      head.current.rotation.y = sleeping ? .12 : Math.sin(elapsed * .72) * (moving ? .035 : .09) * motion;
      if (eyePoseRef) {
        eyePoint.set(0, .018, -.205).multiplyScalar(.85).applyEuler(head.current.rotation).add(head.current.position)
          .multiplyScalar(root.current.scale.x).applyEuler(root.current.rotation).add(root.current.position);
        eyePoseRef.current.x = eyePoint.x; eyePoseRef.current.y = eyePoint.y; eyePoseRef.current.z = eyePoint.z;
      }
    }
    if (satchel.current) { satchel.current.rotation.z = grounded ? stride * -0.09 - load.turn * motion : 0; satchel.current.visible = !sleeping; }
    if (scarf.current) scarf.current.rotation.x = 0.18 + Math.sin(elapsed * 5.5) * (moving ? 0.12 : 0.035) * readability.motionScale;
    if (aerialHarness.current) aerialHarness.current.visible = airborne && !remote;
    if (leftWing.current && rightWing.current) writeWildsExplorerWingFlightPose(
      leftWing.current,
      rightWing.current,
      airborne,
      aerialMode === "glide",
      elapsed,
      readability.motionScale,
      verticalVelocity
    );
    if (sleepPose && !sameWildsSleepSupport(sleepContact.current?.pose, sleepPose)) {
      const place = placeSleepingRig.current ??= createWildsSleepingRigPlacement();
      const height = place(root.current, sleepPose);
      sleepContact.current = { pose: sleepPose, height };
      root.current.position.y = height;
    } else if (!sleepPose) sleepContact.current = null;
  // Resolve the local eye anchor before the camera projects this frame.
  }, eyePoseRef ? -.4 : 0);

  const hairLength = appearance.hairProfile === "river-braid" || appearance.hairProfile === "fern-locks" ? 1.2 : 0.82;
  const outfitWidth = appearance.outfitProfile === "canopy-guard" ? 1.08 : appearance.outfitProfile === "rift-scout" ? 0.92 : 1;

  return (
    <group name={sleeping ? "wilds-explorer-sleeping" : `wilds-explorer-${renderStyle}`} ref={root} scale={.82*anatomy.height}>
      <group name="hips" position={[0, 0.72, 0]} ref={hips}>
        <mesh castShadow scale={[0.98, 0.7, 0.72]}>
          <capsuleGeometry args={[0.18, 0.2, 6, 12]} />
          <meshStandardMaterial map={clothTexture} color={appearance.outfitSecondary} emissive={appearance.outfitSecondary} emissiveIntensity={readability.actorEmissive * 0.6} roughness={appearance.materialRoughness} />
        </mesh>
        <Leg boots={appearance.outfitSecondary} side={-1} knee={leftKnee} shin={leftShin} boot={leftBoot} trousers={appearance.outfitSecondary} />
        <Leg boots={appearance.outfitSecondary} side={1} knee={rightKnee} shin={rightShin} boot={rightBoot} trousers={appearance.outfitSecondary} />
      </group>

      <group name="spine" position={[0, 0.92, 0]} ref={spine}>
        <mesh castShadow position={[0, 0.2, 0]} scale={[outfitWidth * (renderStyle === "female" ? 0.86 : 1), 1, renderStyle === "female" ? 0.72 : 0.76]}>
          <primitive object={torsoGeometry} attach="geometry" />
          <meshStandardMaterial map={clothTexture} bumpMap={remote ? null : clothTexture} bumpScale={.009} color={appearance.outfitPrimary} emissive={appearance.outfitPrimary} emissiveIntensity={readability.actorEmissive} roughness={appearance.materialRoughness} />
        </mesh>
        {remote ? <mesh castShadow position={[0, 0.24, 0.2]} scale={[0.78, 0.88, 0.52]}>
          <boxGeometry args={[0.42, 0.45, 0.22]} />
          <meshStandardMaterial color="#9a7845" roughness={0.82} />
        </mesh> : <ExplorerBackpack accent={appearance.outfitPrimary} aerialPalette={aerialPalette} backpackRef={satchel} harnessRef={aerialHarness} leftWingRef={leftWing} rightWingRef={rightWing} />}
        {!remote ? (
          <>
            <mesh castShadow name={appearance.accessory} position={[-0.13, 0.37, 0.13]} ref={scarf} rotation={[0.18, 0, 0.08]}>
              <capsuleGeometry args={[0.045, 0.23, 5, 8]} />
              <meshStandardMaterial map={clothTexture} color={appearance.outfitPrimary} emissive={appearance.outfitPrimary} emissiveIntensity={0.08} roughness={0.82} />
            </mesh>
            <mesh name={`signature-${appearance.signatureMark}`} position={[0, 0.24, -0.225]} rotation={[0, 0, appearance.signatureSeed * Math.PI]}>
              <torusGeometry args={[0.055, 0.012, 6, 10]} />
              <meshStandardMaterial map={clothTexture} color={appearance.outfitSecondary} emissive={appearance.outfitPrimary} emissiveIntensity={0.28} />
            </mesh>
          </>
        ) : null}
        <Arm equipment={heldCreationEquipment?.hand==='left'?heldCreationEquipment:undefined} wrist={leftWrist} elbow={leftElbow} shoulder={leftShoulder} side={-1} skin={appearance.skin} sleeve={appearance.outfitSecondary} handGeometry={handGeometry.left} handMaterial={handMaterial} />
        <Arm equipment={heldCreationEquipment?.hand==='right'?heldCreationEquipment:undefined} wrist={rightWrist} elbow={rightElbow} shoulder={rightShoulder} side={1} skin={appearance.skin} sleeve={appearance.outfitSecondary} handGeometry={handGeometry.right} handMaterial={handMaterial} />
      </group>

      <group name="head" visible={!firstPerson || sleeping} position={[0, 1.57, -0.01]} ref={head} scale={.85}>
        <mesh castShadow geometry={faceGeometry} name="identity-bound-face">
          <primitive attach="material" object={faceSurface.material}/>
        </mesh>
        <ExplorerHair long={hairLength > 1} color={appearance.hair} texture={hairTexture} />
        <mesh
          castShadow
          name="rearHair"
          position={[0, renderStyle === "female" ? -0.045 : -0.005, 0.135]}
          scale={[renderStyle === "female" ? 1.12 : 1.08, hairLength, renderStyle === "female" ? 0.8 : 0.72]}
        >
          <sphereGeometry args={[0.205, 16, 12]} />
          <meshStandardMaterial map={hairTexture} color={appearance.hair} roughness={0.9} />
        </mesh>
        {renderStyle === "female" ? (
          <mesh castShadow position={[0, -0.13, 0.19]} rotation={[-0.22, 0, 0]}>
            <capsuleGeometry args={[0.075, 0.3, 5, 9]} />
            <meshStandardMaterial map={hairTexture} color={appearance.hair} roughness={0.9} />
          </mesh>
        ) : null}

      </group>
      {sleeping && !remote ? <Html center position={[.09, 1.66, -.36]} style={{ pointerEvents: "none" }}>
        <span aria-hidden="true" className="wilds-sleep-cue" data-still={readability.motionScale === 0}><i>z</i><i>z</i></span>
      </Html> : null}
      {!remote ? <ExplorerScubaKit accent={appearance.outfitPrimary} visible={scubaVisible && !sleeping} /> : null}
    </group>
  );
}

function Arm({
  equipment,
  wrist,
  elbow,
  shoulder,
  side,
  skin,
  sleeve,
  handGeometry,
  handMaterial
}: {
  equipment?:WildsHeldCreationEquipment;
  wrist: React.RefObject<THREE.Mesh | null>;
  elbow: React.RefObject<THREE.Group | null>;
  shoulder: React.RefObject<THREE.Group | null>;
  side: -1 | 1;
  skin: string;
  sleeve: string;
  handGeometry: THREE.BufferGeometry;
  handMaterial: THREE.Material;
}) {
  return (
    <group name={side < 0 ? "leftShoulder" : "rightShoulder"} position={[side * 0.25, 0.43, 0]} rotation={[0, 0, 0, "YXZ"]} ref={shoulder}>
      <LimbSegment shape="sleeve" color={sleeve} length={0.35} radius={0.09} />
      <group name={side < 0 ? "leftElbow" : "rightElbow"} position={[0, -WILDS_UPPER_ARM_LENGTH, 0]} ref={elbow}>
        <LimbSegment shape="forearm" color={skin} length={0.32} radius={0.068} />
        <mesh ref={wrist} castShadow name={side < 0 ? "leftHand" : "rightHand"} position={[0, -WILDS_FOREARM_LENGTH, 0]} rotation={[0, -side * Math.PI / 2, 0]} geometry={handGeometry} material={handMaterial} />
        {equipment?<group position={[0,-WILDS_FOREARM_LENGTH,0]}><WildsHeldCreationEquipmentMesh equipment={equipment}/></group>:null}
      </group>
    </group>
  );
}

let bootGeometry: THREE.SphereGeometry | undefined;

function wildsExplorerBootGeometry() {
  if (bootGeometry) return bootGeometry;
  const boot = new THREE.SphereGeometry(1, 12, 8);
  const positions = boot.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), y = positions.getY(index), z = positions.getZ(index);
    const toe = -z;
    const sole = THREE.MathUtils.smoothstep(-y, .34, .68);
    const instep = Math.max(0, y) * (1 - THREE.MathUtils.smoothstep(toe, 0, .8));
    positions.setXYZ(index, x * (1 + .12 * toe), Math.max(-.61, y * .65 + instep * .36), z);
    const shade = 1 - sole * .42 - THREE.MathUtils.smoothstep(toe, .51, .87) * .13;
    colors.set([shade, shade, shade], index * 3);
  }
  boot.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  boot.computeVertexNormals();
  boot.computeBoundingSphere();
  bootGeometry = boot;
  return boot;
}

function Leg({ boots, side, knee, shin, boot, trousers }: { boots: string; side: -1 | 1; knee: React.RefObject<THREE.Group | null>; shin: React.RefObject<THREE.Group | null>; boot: React.RefObject<THREE.Group | null>; trousers: string }) {
  const leather = useWildsCharacterTexture("leather");
  return (
    <group name={side < 0 ? "leftKnee" : "rightKnee"} position={[side * WILDS_EXPLORER_HIP_HALF_WIDTH, -0.06, 0]} ref={knee}>
      <LimbSegment shape="thigh" color={trousers} length={0.39} radius={0.095} />
      <group name={side < 0 ? "leftShin" : "rightShin"} position={[0, -WILDS_EXPLORER_THIGH, 0]} ref={shin}>
        <LimbSegment shape="calf" color={trousers} length={0.35} radius={0.078} />
        <group ref={boot} position={[0, -WILDS_EXPLORER_SHIN, 0]}>
          <mesh castShadow position={[0, 0, -0.055]} scale={[.09,.07,.17]}>
            <primitive object={wildsExplorerBootGeometry()} attach="geometry" />
            <meshStandardMaterial vertexColors map={leather} color={boots} roughness={.83} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
