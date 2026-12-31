"use client";

import { caveBoundaries } from "./wilds-cave-boundaries";
import { caveDirections } from "./wilds-cave-exterior";
import { advanceWildsTurnStep, wildsFirstPersonBodyYaw, wildsNeckOffset, type WildsPlayerEyePose } from "./wilds-player-view";
import {callMotion,type CallPose} from "./call-pose";
import { CallHandset } from "./CallHandset";
import { WildsHandLight } from "./WildsTrailFire";
import type { TrailLight } from "./wilds-trail-light";
import type { WildsExplorerAppearance } from "./wilds-explorer-appearance";
import { FlightWings, Headwear, Regalia } from "../wardrobe/ExplorerAdornments";
import { textile } from "../wardrobe/textiles";
import { firstPattern, luxury } from "../wardrobe/atelier";
import { dress, type Piece, type Look } from "../wardrobe/styles";
import type {WildsEquipmentControlState} from './wilds-equipment-controls';

import { writeWildsDownwash, writeWildsExplorerDisturbance, writeWildsWaterContacts } from "./wilds-environment-response";
import { foliageWindForScene, wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { playerBodyBreathExpansion } from "./player-breath-energy";

import { projectWildsExplorerAnatomy } from "./wilds-explorer-anatomy";
import { createWildsExplorerHair, projectWildsExplorerHair } from "./wilds-explorer-hair";
import { createWildsExplorerChestMark, createWildsExplorerFace, createWildsExplorerTorso } from "./wilds-explorer-face";
import { createWildsExplorerHand } from "./wilds-explorer-hands";
import { createWildsFaceMaterial } from "./wilds-face-geometry";
import { projectWildsBlinkProfile, sampleWildsBlink } from "./wilds-face-motion";
import { useWildsCharacterTexture } from "./wilds-character-material";
import { useWildsNaturalTexture } from "./wilds-natural-material";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { wildsAirborneReach, wildsFlightArc, wildsRecoveryLift, wildsStrideResponse, wildsLegReach, writeWildsWingClearance, createWildsExplorerGait, recordWildsExplorerStep, wildsStepClearance, wildsWalkingFootLift, writeWildsExplorerGait, writeWildsWalkingShoulder } from "./wilds-explorer-gait";
import { createWildsStance, writeWildsStance, wildsBootHeight, WILDS_EXPLORER_BOOT_SOLE, WILDS_EXPLORER_HIP_HALF_WIDTH, WILDS_EXPLORER_HIP_Y, WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH, writeWildsExplorerFoot, writeWildsRollingFoot, writeWildsStopPose, wildsPlantedLegTilt, wildsPelvisDrop, wildsSoleGap, wildsSeamTilt, wildsAnkleCorrection, wildsLandingApproach, type WildsFootSurface } from "./wilds-explorer-footing";
import { createWildsExplorerTrousers, writeWildsExplorerTrousers } from './wilds-explorer-trousers';
import { createWildsExplorerFin } from "./wilds-explorer-fin";
import { createWildsExplorerSwimPose, writeWildsExplorerSwimPose } from "./wilds-explorer-swim-pose";
import { createWildsExplorerLedgePose, prepareWildsExplorerLedgeHands, stowWildsExplorerLedgeEquipment, writeWildsExplorerLedgeHand, writeWildsExplorerLedgePose } from "./wilds-explorer-ledge-pose";
import { wildsLandingCompression, type WildsLandingContact } from "./wilds-contact-motion";
import { WILDS_CROUCH_EYE_DROP, type WildsPresenceMotion } from "./wilds-presence-motion";
import { createWildsSleepingRigPlacement, sameWildsSleepSupport, wildsSleepBank, type WildsSleepSupport, type WildsRestSurface, type WildsRestFit } from "./wilds-sleep-contact";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { PlayState } from "@/features/play/game-state";
import type { ExplorerVisual } from "./wilds-explorer-appearance";
import { projectWildzExplorerRender } from "@/features/play/wildz-explorer-proof";
import { useWildsReadability } from "@/features/play/WildsReadabilityContext";
import type { WildsAerialTraversalState } from "@/features/play/wilds-aerial-traversal";
import {
  writeWildsExplorerOrientation,
  writeWildsExplorerWingFlightPose
} from "@/features/play/wilds-explorer-flight-pose";

import { writeWildsJumpKick, createWildsExplorerJumpArms, sampleWildsHandPose, wildsHandReachAngles, writeWildsExplorerJumpArms, WILDS_FOREARM_LENGTH, WILDS_UPPER_ARM_LENGTH, type WildsHandAction, type WildsHandActionState } from "./wilds-player-actions";
import { WILDS_JUMP_SPEED, type WildsVerticalTraversalState } from './wilds-vertical-traversal';
import {WildsHeldCreationEquipmentMesh,type WildsHeldCreationEquipment} from './WildsHeldCreationEquipment';
import { createWildsAppleGeometry } from './wilds-nourishment-materials';

type ExplorerStyle = "female" | "male";

const defaultAerialPalette = { primary: "#c9fff0", accent: "#f5d46c", glow: "#76f3cf" };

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
    void (loaded.image as HTMLImageElement).decode?.().catch(() => undefined);
    target.needsUpdate = true;
  } catch { /* A badge request must never hold the world behind Suspense. */ }
  finally { loaded?.dispose(); }
}

export function prepareWildsPackBadge() {
  const texture = getPackBadgeTexture();
  packBadgeLoading ??= loadPackBadgeTexture(texture);
  return packBadgeLoading.then(() => texture);
}

type ExplorerLimbShape = "sleeve" | "forearm" | "calf";
const limbProfiles: Record<ExplorerLimbShape, readonly number[]> = {
  sleeve: [.49, .87, 1, .97, .88, .76, .70],
  forearm: [.73, .89, 1, .91, .76, .62, .51],
  calf: [.76, .89, 1, .92, .73, .60, .52]
};
const limbGeometries = new Map<ExplorerLimbShape, THREE.LatheGeometry>();

function explorerLimbGeometry(shape: ExplorerLimbShape) {
  const shared = limbGeometries.get(shape);
  if (shared) return shared;
  const profile = limbProfiles[shape];
  const rings = [...profile].reverse().map((width, index) => new THREE.Vector2(width, -.48 + index * .96 / (profile.length - 1)));
  const smooth = new THREE.SplineCurve(rings).getPoints(12);
  smooth.unshift(new THREE.Vector2(0, -.5));
  smooth.push(new THREE.Vector2(0, .5));
  const geometry = new THREE.LatheGeometry(smooth, 12);
  geometry.scale(1, 1, shape === 'calf' ? .93 : .88);
  limbGeometries.set(shape, geometry);
  return geometry;
}

function useTextile<T extends THREE.BufferGeometry>(base:T,item?:Piece,color?:string){
  const cloth=useMemo(()=>textile(base,item,color),[base,item,color]);
  useEffect(()=>()=>{if(cloth!==base)cloth.dispose();},[cloth,base]);
  return cloth;
}

const ExplorerHair = memo(function ExplorerHair({ hairRef, detail, anatomy, profile, color, seed, texture, rank=0 }: ReturnType<typeof projectWildsExplorerHair> & {
  hairRef: React.RefObject<THREE.Mesh | null>;
  anatomy: ReturnType<typeof projectWildsExplorerAnatomy>; texture: THREE.Texture; rank?:number; detail?:Piece
}) {
  const geometry = useMemo(() => createWildsExplorerHair(anatomy, profile, seed), [anatomy, profile, seed]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const styled=useTextile(geometry,detail,color);
  return (
    <mesh castShadow name="rearHair" ref={hairRef} geometry={styled}>
      <meshStandardMaterial vertexColors map={texture} color={styled===geometry?color:"#ffffff"} roughness={.74-rank*.10} emissive={rank===2?"#dd7924":color} emissiveIntensity={[0,.02,.095,.16,.24][rank]} />
    </mesh>
  );
});

function LimbSegment({
  fabric, color,
  length,
  radius,
  shape
}: {
  color: string;
  length: number;
  radius: number;
  shape: ExplorerLimbShape;
  fabric?:THREE.BufferGeometry;
}) {
  const skin = shape === "forearm";
  const cloth = useWildsCharacterTexture(skin ? null : "cloth");
  const grain = useWildsNaturalTexture("skin");
  const surface = skin ? grain : cloth;
  return (
    <mesh castShadow position={[0, -length / 2, 0]} scale={[radius, length, radius]}>
      <primitive object={fabric ?? explorerLimbGeometry(shape)} attach="geometry" />
      <meshStandardMaterial key={fabric?"woven":"plain"} vertexColors={!!fabric} map={surface} color={fabric?"#ffffff":color} roughness={skin ? .66 : .84} />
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
    transformedGeometry(new THREE.CapsuleGeometry(.261, .31, 6, 16), [0, .026, .008], [1, 1, .57]),
    transformedGeometry(new RoundedBoxGeometry(.411, .42, .24, 2, .097), [0, -.034, .117], [1, 1, 1]),
    transformedGeometry(new RoundedBoxGeometry(.449, .197, .242, 2, .096), [0, .221, .098], [1, 1, 1], [-.23, 0, 0]),
    transformedGeometry(new THREE.CapsuleGeometry(.079, .144, 4, 12), [-.247, -.109, .053], [1, 1, .92], [0, 0, -.16]),
    transformedGeometry(new THREE.CapsuleGeometry(.079, .144, 4, 12), [.247, -.109, .053], [1, 1, .92], [0, 0, .16]),
    transformedGeometry(new THREE.CapsuleGeometry(.063, .32, 4, 12), [0, -.306, .078], [1, 1, 1], [0, 0, Math.PI / 2])
  ];
  const tints = ['#dfc2a4', '#f3ddbf', '#fff5e5', '#b79f8b', '#b79f8b', '#bca693'];
  for (const [index, part] of parts.entries()) {
    const count = part.getAttribute('position').count;
    if (!part.index) part.setIndex(Array.from({ length: count }, (_, vertex) => vertex));
    const color = new THREE.Color(tints[index]), values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(values, i * 3);
    part.setAttribute('color', new THREE.BufferAttribute(values, 3));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_backpack_geometry_merge_failed");
  return merged;
}

function mergedBackpackHardwareGeometry() {
  const zipper = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.174, .062, .211), new THREE.Vector3(-.131, .122, .239),
    new THREE.Vector3(0, .139, .241), new THREE.Vector3(.131, .122, .239), new THREE.Vector3(.174, .062, .211)
  ]);
  const parts = [
    new THREE.TubeGeometry(zipper, 20, .005, 5),
    transformedGeometry(new THREE.CapsuleGeometry(.010, .029, 3, 7), [.161, .058, .221], [1, 1, .66], [0, 0, .36]),
    transformedGeometry(new THREE.TorusGeometry(.093, .016, 6, 18, Math.PI), [0, .345, .054], [1, .76, 1]),
    transformedGeometry(new THREE.TorusGeometry(.065, .008, 5, 12), [-.144, -.307, .078], [1, 1, 1], [0, Math.PI / 2, 0]),
    transformedGeometry(new THREE.TorusGeometry(.065, .008, 5, 12), [.144, -.307, .078], [1, 1, 1], [0, Math.PI / 2, 0])
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_backpack_hardware_merge_failed");
  merged.computeVertexNormals();
  return merged;
}

// The pack uses the same two shared textures in every avatar. Keep one
// geometry/material set for the scene, independent of multiplayer turnout.
function makeTrailPack(leather: THREE.Texture, badge: THREE.Texture) {
  return {
    shell: mergedBackpackGeometry(),
    hardware: mergedBackpackHardwareGeometry(),
    badge: new RoundedBoxGeometry(.31,.31,.021,1,.01),
    piping: new THREE.CapsuleGeometry(.012,.258,4,10),
    leather: new THREE.MeshStandardMaterial({vertexColors:true,map:leather,bumpMap:leather,bumpScale:.009,color:"#a97851",emissive:"#3c2518",emissiveIntensity:.07,metalness:.02,roughness:.7}),
    brass: new THREE.MeshStandardMaterial({color:"#c1a16a",metalness:.46,roughness:.4}),
    logo: new THREE.MeshStandardMaterial({color:"#ffffff",emissive:"#ffffff",emissiveMap:badge,emissiveIntensity:.35,map:badge,metalness:.04,roughness:.58})
  };
}
let sharedTrailPack: ReturnType<typeof makeTrailPack> | undefined;

const ExplorerBackpack = memo(function ExplorerBackpack({
  remote,
  customWings,
  accent,
  aerialPalette,
  backpackRef,
  harnessRef,
  leftWingRef,
  rightWingRef
}: {
  remote: boolean;
  customWings: boolean;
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
  const pack = sharedTrailPack ??= makeTrailPack(leather,badge);
  const wingShape = useMemo(() => {
    if (remote || customWings) return null;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.18, 0.28, 0.48, 0.67, 0.98, 0.78);
    shape.bezierCurveTo(0.82, 0.48, 0.72, 0.22, 0.74, -0.06);
    shape.bezierCurveTo(0.57, 0.09, 0.45, 0.12, 0.4, -0.17);
    shape.bezierCurveTo(0.25, -0.02, 0.13, 0.02, 0, 0);
    return shape;
  }, [remote,customWings]);
  return (
    <group name="trail-pack" position={[0, 0.24, 0.2]} ref={backpackRef} rotation={[0.03, 0, 0]}>
      <mesh castShadow geometry={pack.shell} material={pack.leather} dispose={null} />
      <mesh castShadow={!remote} geometry={pack.hardware} material={pack.brass} dispose={null} />
      <mesh castShadow={!remote} geometry={pack.badge} material={pack.logo} position={[0, -.028, .24]} dispose={null} />
      <mesh position={[0, -.245, .119]} rotation={[0, 0, Math.PI / 2]}>
        <primitive attach="geometry" object={pack.piping} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.34} roughness={0.42} />
      </mesh>
      {wingShape && <group name="wilds-aerial-harness" ref={harnessRef} visible={false}>
        <mesh castShadow position={[-0.28, 0.08, 0.04]} ref={leftWingRef} rotation={[0.12, 0.18, -1.42]} scale={[-0.92, 0.92, 1]}>
          <shapeGeometry args={[wingShape, 4]} />
          <meshStandardMaterial color={aerialPalette.primary} emissive={aerialPalette.glow} emissiveIntensity={0.62} metalness={0.08} roughness={0.34} side={THREE.DoubleSide} transparent opacity={0.9} />
        </mesh>
        <mesh castShadow position={[0.28, 0.08, 0.04]} ref={rightWingRef} rotation={[-0.12, -0.18, 1.42]} scale={[0.92, 0.92, 1]}>
          <shapeGeometry args={[wingShape, 4]} />
          <meshStandardMaterial color={aerialPalette.accent} emissive={aerialPalette.glow} emissiveIntensity={0.62} metalness={0.08} roughness={0.34} side={THREE.DoubleSide} transparent opacity={0.9} />
        </mesh>
      </group>}
    </group>
  );
});

function mergedScubaKitGeometry() {
  const parts = [
    transformedGeometry(new THREE.TorusGeometry(0.132, 0.015, 6, 24), [0, 1.58, -0.158], [1, 0.43, 1]),
    transformedGeometry(new THREE.CapsuleGeometry(0.093, 0.39, 5, 12), [-.235, 1.15, .233], [1, 1, .95], [0, 0, -.13]),
    transformedGeometry(new THREE.CapsuleGeometry(0.093, 0.39, 5, 12), [.235, 1.15, .233], [1, 1, .95], [0, 0, .13])
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("wildz_scuba_geometry_merge_failed");
  merged.computeVertexNormals();
  return merged;
}

const ExplorerScubaKit = memo(function ExplorerScubaKit({ accent, kitRef }: { accent: string; kitRef: React.RefObject<THREE.Group | null> }) {
  const geometry = useMemo(mergedScubaKitGeometry, []);
  // Reuse the explorer's fine surface grain. The pack and the cylinders
  // now share both mapped programs before the first water crossing.
  const grain = useWildsNaturalTexture("skin");
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group name="wilds-scuba-kit" ref={kitRef} visible={false}>
    <mesh castShadow geometry={geometry}>
      <meshStandardMaterial map={grain} color="#8debd7" emissive={accent} emissiveIntensity={0.24} metalness={0.16} roughness={0.38} />
    </mesh>
  </group>;
});

export function WildsExplorer({
  onCall,
  character,
  look,
  identityKey,
  style,
  worldPosition,
  groundSurfaceAt,
  onBootPlant,
  sceneFloorY = 0,
  remote = false,
  atCounter = false,
  tablePose,
  passageSpace, passageRuntime,
  opensInWater = false,
  detailed = !remote,
  remoteTravel,
  running = false,
  crouched = false,
  presenceMotion,
  sleepPose: restPose,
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
  handLight,
  heldCreationEquipment,
  aerialPalette = defaultAerialPalette
}: {
  onCall?:CallPose;
  character?: ExplorerVisual;
  look?: Look;
  identityKey?:string;
  style: ExplorerStyle;
  worldPosition: PlayState["player"];
  onBootPlant?: (x: number, z: number) => void;
  groundSurfaceAt?: WildsFootSurface;
  sceneFloorY?: number;
  remote?: boolean;
  atCounter?: boolean;
  tablePose?: {x:number; y:number; z:number; signal?:import("./wilds-field-games").FieldGameScene["signal"]};
  passageSpace?: string;
  passageRuntime?:import("./wilds-site-runtime").WildsSiteRuntimeProjection;
  opensInWater?: boolean;
  detailed?: boolean;
  remoteTravel?: MutableRefObject<{moving:boolean; phase?: number}>;
  running?: boolean;
  crouched?: boolean;
  presenceMotion?: WildsPresenceMotion;
  sleepPose?: WildsSleepSupport;
  kaiUPulse?: number;
  bodyReadiness?: number;
  aerialStateRef?: MutableRefObject<WildsAerialTraversalState>;
  verticalTraversalRef?: MutableRefObject<WildsVerticalTraversalState>;
  landingContactRef?: MutableRefObject<WildsLandingContact>;
  handActionsRef?: MutableRefObject<WildsHandActionState>;
  equipmentControlsRef?:MutableRefObject<WildsEquipmentControlState>;
  facingRef?: MutableRefObject<number>;
  eyePoseRef?: MutableRefObject<WildsPlayerEyePose>;
  firstPerson?: boolean;
  handLight?: TrailLight["hand"];
  heldCreationEquipment?: WildsHeldCreationEquipment;
  aerialPalette?: Readonly<{ primary: string; accent: string; glow: string }>;
}) {
  const readability = useWildsReadability();
  const sleeping = Boolean(restPose);
  const breathClock = useRef({ kaiUPulse: kaiUPulse ?? 0, observedAt: 0 });
  useEffect(() => {
    breathClock.current.kaiUPulse = kaiUPulse ?? 0;
    breathClock.current.observedAt = performance.now();
  }, [kaiUPulse]);
  const tiredness = 1 - Math.max(0, Math.min(100, bodyReadiness)) / 100;
  const proofRender = useMemo(() => character ? projectWildzExplorerRender(character) : null, [character]);
  const renderStyle = proofRender?.style ?? style;
  const baseAppearance = useMemo<WildsExplorerAppearance>(() => proofRender?.appearance ?? {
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
  }, [proofRender, renderStyle]);
  const appearance = useMemo(() => look ? dress(baseAppearance, look) : baseAppearance, [look, baseAppearance]);
  const panels=look?.outfit && look.outfit.pattern>=firstPattern ? look.outfit : undefined;
  const brooch=look?.trim && look.trim.pattern>=firstPattern ? look.trim : undefined;
  // Remote looks already contain only the public, bounded proportions.
  const fit=look?.portrait;
  const simplified = !detailed;
  const anatomy=useMemo(()=>projectWildsExplorerAnatomy(identityKey??character?.identityRef??`wildz:explorer:${style}`,fit),[identityKey,character?.identityRef,style,fit]);
  const clothTexture=useWildsCharacterTexture("cloth");
  const skinTexture=useWildsNaturalTexture("skin"),hairTexture=useWildsCharacterTexture("fur");
  const hair = useMemo(() => projectWildsExplorerHair(anatomy.fingerprint, appearance.hair, appearance.hairProfile, proofRender?.character.digest),
    [anatomy.fingerprint, appearance.hair, appearance.hairProfile, proofRender?.character.digest]);
  const faceGeometry=useMemo(()=>createWildsExplorerFace(anatomy,appearance.skin,hair.color,simplified),[anatomy,appearance.skin,hair.color,simplified]);
  const faceSurface=useMemo(()=>createWildsFaceMaterial(skinTexture, .64, simplified ? 0 : .0025),[skinTexture,simplified]);
  const blinkProfile=useMemo(()=>projectWildsBlinkProfile(anatomy.fingerprint,anatomy.detail.blinkMs),[anatomy]);
  const outfitWidth = appearance.outfitProfile === "canopy-guard" ? 1.08 : appearance.outfitProfile === "rift-scout" ? .92 : 1;
  const torsoWidth = outfitWidth * (renderStyle === "female" ? .86 : 1);
  const torsoDepth = renderStyle === "female" ? .72 : .76;
  const slim = renderStyle === 'female';
  const torsoGeometry = useMemo(() => createWildsExplorerTorso(anatomy, torsoWidth, torsoDepth, slim, look?.outfit?.id, appearance.outfitRank),
    [anatomy, torsoWidth, torsoDepth, slim, look?.outfit?.id, appearance.outfitRank]);
  const jacket=useTextile(torsoGeometry,look?.outfit);
  const sleeve=useTextile(explorerLimbGeometry("sleeve"),look?.sleeves);
  const calf=useTextile(explorerLimbGeometry("calf"),look?.pants);
  const shoes=useTextile(wildsExplorerBootGeometry(),look?.boots);
  const trouserColor=appearance.trousers ?? appearance.outfitSecondary;
  const trousers = useMemo(() => createWildsExplorerTrousers(slim), [slim]);
  useLayoutEffect(() => {
    const material = trousers.material;
    if (material.map !== clothTexture) { material.map = clothTexture; material.needsUpdate = true; }
    material.color.set(trouserColor);
    material.emissive.set(trouserColor);
    material.emissiveIntensity = readability.actorEmissive * .6;
    material.roughness = appearance.materialRoughness;
  }, [trousers, clothTexture, trouserColor, appearance.materialRoughness, readability.actorEmissive]);
  useEffect(() => () => { trousers.mesh.skeleton.dispose(); trousers.material.dispose(); }, [trousers]);
  const showMark=detailed || !!look?.trim;
  const chestMark = useMemo(() => !showMark ? null : createWildsExplorerChestMark(torsoGeometry, torsoWidth, torsoDepth, appearance.signatureSeed, appearance.signatureMark),
    [torsoGeometry, torsoWidth, torsoDepth, appearance.signatureSeed, appearance.signatureMark, showMark]);
  useEffect(() => () => chestMark?.dispose(), [chestMark]);
  const handLamp=useRef<THREE.Group>(null);
  const handGeometry=useMemo(()=>({
    left:createWildsExplorerHand(anatomy,appearance.skin,-1,simplified),
    right:createWildsExplorerHand(anatomy,appearance.skin,1,simplified)
  }),[anatomy,appearance.skin,simplified]);
  const handMaterial=useMemo(()=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:.64}),[]);
  useEffect(() => () => faceGeometry.dispose(), [faceGeometry]);
  useEffect(() => () => torsoGeometry.dispose(), [torsoGeometry]);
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
  const leftEquipment = useRef<THREE.Group>(null), rightEquipment = useRef<THREE.Group>(null);
  const leftFruit = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>(null);
  const rightFruit = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>(null);
  const fruitGeometry = useMemo(() => remote ? null : createWildsAppleGeometry(), [remote]);
  useEffect(() => () => fruitGeometry?.dispose(), [fruitGeometry]);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);
  const leftShin = useRef<THREE.Group>(null);
  const rightShin = useRef<THREE.Group>(null);
  const leftBoot = useRef<THREE.Group>(null);
  const rightBoot = useRef<THREE.Group>(null);
  const scubaKit = useRef<THREE.Group>(null);
  const fins = useRef<THREE.InstancedMesh>(null);
  const climbing = useMemo(() => remote ? null : createWildsExplorerLedgePose(), [remote]);
  const swim = useMemo(createWildsExplorerSwimPose, []);
  const jumpArms = useMemo(createWildsExplorerJumpArms, []);
  const swimPivot = useMemo(() => new THREE.Vector3(), []);
  const finGeometry = useMemo(() => remote ? null : createWildsExplorerFin(), [remote]);
  const finFrame = useMemo(() => finGeometry ? { inverse: new THREE.Matrix4(), matrix: new THREE.Matrix4(), flex: new THREE.Mesh(finGeometry) } : null, [finGeometry]);
  // Establish the instanced morph layout before shader preparation. A
  // swimmer can enter directly on a cold restore, before the first kick.
  useLayoutEffect(() => {
    const mesh = fins.current;
    if (!mesh || !finFrame) return;
    mesh.setMorphAt(0, finFrame.flex);
    mesh.setMorphAt(1, finFrame.flex);
  }, [finFrame]);
  useEffect(() => () => finGeometry?.dispose(), [finGeometry]);
  const hairRef = useRef<THREE.Mesh>(null);
  const satchel = useRef<THREE.Group>(null);
  const scarf = useRef<THREE.Mesh>(null);
  const aerialHarness = useRef<THREE.Group>(null);
  const leftWing = useRef<THREE.Mesh>(null);
  const rightWing = useRef<THREE.Mesh>(null);
  const customWingTime = useRef(0);
  const flightWings = aerialStateRef && !remote ? look?.wings : undefined;
  const previousPosition = useRef(worldPosition);
  const previousSpace=useRef(passageSpace);
  const movingUntil = useRef(0);
  const groundGait = useMemo(createWildsExplorerGait, []);
  const support = useMemo(createWildsStance, []);
  const gaitPose = useRef({ stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0 });
  const bodyLoad = useRef({ flight: 0, rest: 0, plant: 0, slope: 0, drive: 0, turn: 0, crouch: 0, armSwing: 0, forearmSwing: 0, lateral: 0, bounce: 0, stride: 0, sway: 0 });
  const footing = useRef({ sample: groundSurfaceAt, loam: undefined as ((x:number,z:number)=>number) | undefined, surface: undefined as WildsFootSurface | undefined, reach: NaN, grade: 0, bank: 0, x: NaN, z: NaN, heading: NaN, floor: NaN, slope: 0, left: 0, right: 0 });
  const stopPose = useRef({ active: false, elapsed: 0, lead: 0, impulse: 0, stagger: 0, lift: 0, sink: 0 });
  const footPose = useRef({ leftReach: NaN, rightReach: NaN, rollWeight: NaN, grade: NaN, leftDrop: NaN, rightDrop: NaN, reach: NaN, sway: NaN, running: false });
  const upperBody = useRef({yaw:0, bank:0, pitch:0, hips:0});
  const turnStep = useRef({phase:1, turn:0, lead:0});
  const facing = useRef(0);
  const eyePoint = useMemo(() => new THREE.Vector3(), []);
  const headAnchor = useMemo(() => new THREE.Vector3(), []);
  const handset=useRef<THREE.Group>(null);
  const reach=useRef(0);
  const handPoint = useMemo(() => new THREE.Vector3(), []);
  const placeSleepingRig = useRef<ReturnType<typeof createWildsSleepingRigPlacement> | null>(null);
  const sleepTerrain = useRef<{ source: WildsSleepSupport; loam: (x:number,z:number) => number; pose: WildsRestSurface } | null>(null);
  const sleepContact = useRef<{ pose: WildsRestSurface; height: number; fit: WildsRestFit; anatomy: typeof anatomy; look: typeof look } | null>(null);

  useLayoutEffect(() => {
    // The two spaces have separate coordinates. A crossing is not a long
    // stride backwards through the chamber or an impulse on the torso.
    if (passageRuntime && passageSpace && previousSpace.current!==passageSpace) {
      const entering=passageSpace!=="wildz.space.outer.v1";
      const room=caveBoundaries(passageRuntime.physical,entering ? passageSpace : previousSpace.current!);
      const door=room.exits[0];
      if (door && room.portal && !firstPerson) {
        const [x,z]=entering ? [door.axis==="x"?door.sign:0,door.axis==="z"?door.sign:0]
          : caveDirections[room.portal.requiresSubmersion ? 1 : room.portal.turns ?? 0]!;
        facing.current=Math.atan2(-x,-z);
        if (facingRef) facingRef.current=facing.current;
      }
      previousSpace.current=passageSpace;
      previousPosition.current=worldPosition;
      bodyLoad.current.turn=0;
      return;
    }
    const dx = worldPosition.x - previousPosition.current.x;
    const dz = worldPosition.z - previousPosition.current.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.001) {
      const now = performance.now();
      // Strafe and backpedal relative to the gaze. Feeding a sideways step
      // back into camera yaw would spin the explorer on every movement tick.
      const heading = firstPerson && !remote && eyePoseRef?.current.viewYaw!==undefined
        ? eyePoseRef.current.viewYaw : Math.atan2(-dx, -dz);
      if (remote) {
        movingUntil.current = now + 280;
      } else if (distance <= 2.2 && now - groundGait.at <= 100) {
        const turn = heading - facing.current;
        const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
        bodyLoad.current.turn = THREE.MathUtils.clamp(bodyLoad.current.turn + angle * .09, -.14, .14);
      } else {
        bodyLoad.current.turn = 0;
      }
      if (!remote) {
        recordWildsExplorerStep(groundGait, distance, now, running, presenceMotion?.padMs);
        if (aerialStateRef && aerialStateRef.current.mode !== "ground") {
          // Only accepted travel starts the lean. A held stick sustains it
          // between commits. Keyboard steps have no pointer release signal.
          // A final stick step can commit after pointerup. Keep its position
          // and heading without pitching forward again during the release.
          const held = presenceMotion?.steeringRef.current;
          if (held || !presenceMotion?.flightStickStep) {
            bodyLoad.current.flight = 1;
            movingUntil.current = held ? now : now + 120;
          }
        }
      }
      facing.current = heading;
      if (facingRef) facingRef.current = facing.current;
    }
    previousPosition.current = worldPosition;
  }, [passageRuntime,passageSpace,worldPosition, facingRef, groundGait, remote, running, firstPerson, eyePoseRef, aerialStateRef, presenceMotion]);

  useFrame(({ scene }, delta) => {
    if (!root.current) return;
    const now = performance.now();
    const elapsed = now / 1_000;
    faceSurface.blink.value = sampleWildsBlink(blinkProfile, now, sleeping, readability.motionScale);
    const gait = gaitPose.current;
    if (!remote) writeWildsExplorerGait(gait, groundGait, now);
    const aerialMode = aerialStateRef?.current.mode ?? "ground";
    const vertical = verticalTraversalRef?.current;
    const swimming = !sleeping && vertical?.layer === "water";
    const ledge = !sleeping ? vertical?.ledge : undefined;
    const ledgePose = ledge && climbing ? writeWildsExplorerLedgePose(climbing, ledge, now, readability.motionScale, root.current.scale.x) : null;
    const droppingGrip = climbing?.attached && !ledgePose;
    if (droppingGrip) climbing.attached = false;
    const jumpVelocity = vertical?.jumpVelocity;
    const jumping = !ledge && jumpVelocity !== undefined;
    const approaching = jumping && !sleeping && !swimming && groundSurfaceAt !== undefined
      && wildsLandingApproach(jumpVelocity, vertical!.offset);
    const jumpPhase = jumping ? THREE.MathUtils.clamp((WILDS_JUMP_SPEED - jumpVelocity) / (2 * WILDS_JUMP_SPEED), 0, 1) : 0;
    const launch = jumping ? (1 - THREE.MathUtils.smoothstep(jumpPhase, 0, .19)) * readability.motionScale : 0;
    const jumpTuck = jumping ? (1 - THREE.MathUtils.smoothstep(jumpPhase, .54, .88)) * (1 - .42 * launch) : 0;
    const grounded = !sleeping && !jumping && !swimming && aerialMode === "ground" && !ledge;
    const slide = grounded ? THREE.MathUtils.clamp(presenceMotion?.slide ?? 0, 0, 1) : 0;
    const load = bodyLoad.current;
    const motion = readability.motionScale;
    const landing = landingContactRef?.current;
    const compression = grounded && landing ? wildsLandingCompression(landing, now) * motion : 0;
    const dt = Math.min(delta, .05);
    const airborne = aerialMode !== "ground" && !ledge;
    // The boot plant clock can expire between two steering samples.
    // Settle only the flight rig on release, never the world position.
    if (!remote) {
      if (!airborne) {
        load.flight = 0;
        movingUntil.current = 0;
      } else if (!presenceMotion?.steeringRef.current && now >= movingUntil.current) {
        load.flight = motion && load.flight > .001 ? THREE.MathUtils.damp(load.flight, 0, 15, dt) : 0;
      }
    }
    const moving = remote ? (remoteTravel?.current.moving ?? (now < movingUntil.current))
      : airborne ? load.flight > 0 : gait.moving;
    const drive = grounded && !remote ? gait.weight * (1 - slide) : 0;
    const stanceTarget = Number(grounded && !slide && (presenceMotion?.crouched ?? crouched));
    load.crouch = motion > 0 ? THREE.MathUtils.damp(load.crouch, stanceTarget, 22, dt) : stanceTarget;
    const stance = load.crouch;
    // The feet follow accepted travel immediately. The torso carries the previous
    // load into the first moment of braking, then settles independently.
    const runMix = remote ? Number(running) : groundGait.runMix;
    const braking = Math.max(0, load.drive - drive) * motion;
    load.drive = THREE.MathUtils.damp(load.drive, drive, 14, dt);
    load.turn *= Math.exp(-13 * dt);
    writeWildsExplorerSwimPose(swim, swimming ? vertical.worldY : undefined, groundGait.step, now - groundGait.at, load.turn, motion, delta);
    const wet = sleeping ? 0 : swim.blend;
    if (vertical && !remote && motion && !sleeping) {
      const field = wildsFieldForScene(scene);
      if (field) writeWildsDownwash(field,worldPosition,vertical.worldY,grounded,
        airborne && aerialMode==="flight" && vertical.layer==="air",motion);
      if (field && presenceMotion) writeWildsWaterContacts(field, presenceMotion.contact, now, motion);
      if (field) writeWildsExplorerDisturbance(field, vertical.worldY,
        swimming ? vertical.safeMax - vertical.offset : undefined,
        facing.current, swimming ? swim.thrust : Math.max(compression, load.drive * (.64 + .36 * runMix) * (1 - stance * .75)), motion);
    }
    // Keep the weight transfer continuous across control ticks. Only the rig
    // settles on release. Facing, body position and input remain immediate.
    const walking = grounded && !remote && motion > 0 && !slide && !wet && Number.isFinite(groundGait.at);
    const peerPhase = remoteTravel?.current.phase ?? elapsed * 11.5;
    const stride = grounded && moving ? (remote ? Math.sin(peerPhase) : gait.stride) : 0;
    const response = wildsStrideResponse(moving);
    const grade = walking && moving && !firstPerson ? footing.current.slope : 0;
    load.slope = THREE.MathUtils.damp(load.slope, grade, 14, dt);
    const incline = walking && !firstPerson ? load.slope : 0;
    if (!walking || !moving || !onBootPlant) load.plant = 0;
    load.stride = walking ? THREE.MathUtils.damp(load.stride, stride, response, dt) : 0;
    load.sway = walking ? THREE.MathUtils.damp(load.sway, gait.sway, response, dt) : 0;
    if (!moving && Math.abs(load.stride) + Math.abs(load.sway) < .001) load.stride = load.sway = 0;
    const sway = load.sway * motion;
    const legTravel = (remote ? stride : load.stride) * motion;
    const stop = stopPose.current;
    if (walking || stop.active || stop.stagger) writeWildsStopPose(stop, dt, walking && !firstPerson && !stanceTarget,
      moving, load.stride, load.sway, load.drive * motion, running);
    const footPlant = grounded ? (remote && moving ? Math.max(0, Math.cos(peerPhase * 2)) : 1 - legTravel * legTravel) * (1 - slide) : 0;
    load.armSwing = motion ? THREE.MathUtils.damp(load.armSwing, legTravel, 29, dt) : 0;
    load.forearmSwing = motion ? THREE.MathUtils.damp(load.forearmSwing, load.armSwing, 16, dt) : 0;
    // Positive sway lifts the right foot. Load the left leg during that swing.
    load.lateral = motion ? THREE.MathUtils.damp(load.lateral, -sway, 32, dt) : 0;
    load.bounce = motion ? THREE.MathUtils.damp(load.bounce, remote ? Math.abs(legTravel) : sway * sway, 34, dt) : 0;
    const effort = walking && moving ? Math.min(1, runMix / 1.42) * motion * (1 - stance) * (1 - compression) : 0;
    const flightArc = effort ? wildsFlightArc(sway, effort) : 0;
    // One continuous rise per push-off. Using the narrow toe-off window
    // for the whole body made the hips dip twice as each leg straightened.
    const runningRise = effort * (.070 * (1 - sway * sway) - .065);
    // Lower the pelvis gradually into double support before the longer
    // walking leg reaches its limit. Keep the run's flight curve intact.
    const walkWeight = walking ? Math.max(0, 1 - runMix * 2) : 0;
    const walkDrop = .034 * legTravel * legTravel * walkWeight;
    const armFreedom = (1 - stance * .52) * (1 - slide);
    const swing = load.armSwing * (.48 + .28 * runMix) * armFreedom;
    const forearmSwing = load.forearmSwing * (.42 + .21 * runMix) * armFreedom;
    // A settled explorer gradually shifts weight between planted boots.
    // Use the character-specific blink offset so bodies do not move in unison.
    const canShift = grounded && !remote && !firstPerson && !slide && !wet && motion;
    load.rest = canShift ? THREE.MathUtils.damp(load.rest, moving ? 0 : 1, moving ? 19 : 3.5, dt) : 0;
    const idle = load.rest * motion * (1 - load.drive) * (1 - stance) * (1 - compression);
    const personalTime = firstPerson ? elapsed : elapsed + blinkProfile.phaseMs * .001;
    const restShift = idle ? .38 * idle * Math.sin(personalTime * .82 + .42 * Math.sin(personalTime * .49)) : 0;
    const counter = load.lateral + restShift;
    const pump = load.drive * motion * Math.min(1, runMix) * armFreedom;
    const elbowRest = .095 + load.drive * (.096 + .274 * runMix) * motion + .26 * pump;
    const looseArm = grounded ? Math.sin(personalTime * 1.42) * .021 * (1 - load.drive) * motion : 0;
    const equipmentControl=equipmentControlsRef?.current;
    const aiming=!sleeping&&!ledge&&!!heldCreationEquipment&&Boolean(equipmentControl&&(equipmentControl.aiming||now-equipmentControl.shotAt<180)||equipmentControl?.drawingAt!==null&&equipmentControl?.drawingAt!==undefined);
    if(aiming&&equipmentControl){facing.current=Math.atan2(-equipmentControl.aimDirection.x,-equipmentControl.aimDirection.z);if(facingRef)facingRef.current=facing.current;}
    const leftAction = handActionsRef?.current.left ?? null, rightAction = handActionsRef?.current.right ?? null;
    const leftPose = sampleWildsHandPose(sleeping || ledge ? null : leftAction, now), rightPose = sampleWildsHandPose(sleeping || ledge ? null : rightAction, now);
    const gather = leftAction?.gather && leftPose.weight ? leftAction : rightAction?.gather && rightPose.weight ? rightAction : null;
    const lowerForFruit = gather?.gather?.low ? Math.max(leftPose.weight, rightPose.weight) : 0;
    const verticalVelocity = aerialStateRef?.current.verticalVelocity ?? 0;
    const breath = (playerBodyBreathExpansion(breathClock.current.kaiUPulse, Math.max(0, now - breathClock.current.observedAt)) - .5) * .036 * (1 + tiredness * .5) * readability.motionScale;
    const flightDrive = remote ? Number(moving) : load.flight;
    // A restored sleeper can mount before the first ground patch. Refit
    // once when those actual triangles arrive or the patch is replaced.
    let sleepPose: WildsRestSurface | undefined = restPose;
    const loamAtRest = restPose?.onTerrain && wildsFieldForScene(scene)?.visibleLoam;
    if (loamAtRest && restPose?.onTerrain) {
      if (sleepTerrain.current?.source !== restPose || sleepTerrain.current.loam !== loamAtRest) {
        sleepTerrain.current = { source: restPose, loam: loamAtRest, pose: restPose.onTerrain(loamAtRest) };
      }
      sleepPose = sleepTerrain.current.pose;
    } else if (sleepTerrain.current) sleepTerrain.current = null;
    const bodyPitch = sleepPose ? sleepPose.pitch : airborne
      ? aerialMode === "glide" ? -1.12 : THREE.MathUtils.lerp(verticalVelocity < -.2 ? -.32 : 0, -1.12, flightDrive)
      : 0;
    const nextPitch = remote && readability.motionScale !== 0
      ? THREE.MathUtils.damp(root.current.rotation.x, bodyPitch, 7, delta)
      : THREE.MathUtils.lerp(bodyPitch, swim.pitch, wet);
    const turnBlend = remote ? 1 - Math.exp(-9 * dt) : wet && motion ? 1 - Math.exp(-12 * dt) : 1;
    let pivot = 0;
    if (eyePoseRef) {
      const eye=eyePoseRef.current;
      eye.fixedBody=Boolean(ledge || gather || sleeping);
      if (firstPerson && !eye.fixedBody && !aiming && eye.viewYaw!==undefined) {
        const previousYaw = facing.current;
        facing.current=wildsFirstPersonBodyYaw(previousYaw,eye.viewYaw);
        if(facingRef)facingRef.current=facing.current;
        if (grounded && !moving && !slide && !wet && motion) {
          pivot = advanceWildsTurnStep(turnStep.current, facing.current - previousYaw, dt) * motion * (1 - stance * .55);
        } else {
          turnStep.current.phase = 1;
          turnStep.current.turn = 0;
        }
      } else if (turnStep.current.phase !== 1 || turnStep.current.turn) {
        turnStep.current.phase = 1;
        turnStep.current.turn = 0;
      }
    }
    const contactHeading = ledge?.heading ?? gather?.heading;
    if (contactHeading !== undefined) {
      facing.current = contactHeading;
      if (facingRef) facingRef.current = facing.current;
    }
    writeWildsExplorerOrientation(root.current.rotation, sleepPose?.heading ?? facing.current, nextPitch, gather ? 1 - Math.exp(-22 * dt) : turnBlend);
    if (sleepPose) root.current.rotateY(wildsSleepBank(sleepPose));
    root.current.position.x = sleepPose?.position[0] ?? 0;
    root.current.position.z = sleepPose?.position[2] ?? 0;
    root.current.position.y = sleepPose ? sleepContact.current?.height ?? sleepPose.position[1] : ledge ? 0 : (load.bounce * .016 * (1 - effort) + runningRise - walkDrop) * (firstPerson ? .4 : 1) - (firstPerson ? 0 : compression * .044);
    if (wet) {
      swimPivot.set(0, .72, 0).applyEuler(root.current.rotation).multiplyScalar(root.current.scale.x * wet);
      root.current.position.sub(swimPivot);
      root.current.position.y += (.52 + swim.lift) * root.current.scale.x * wet;
    } else if (slide) {
      // Keep the seat behind the heels while collision follows the normal player origin.
      swimPivot.set(0, 0, .12 * slide).applyEuler(root.current.rotation);
      root.current.position.add(swimPivot);
    }
    // Momentum from both thumbs stays in the body. It cannot steer the
    // camera, move the collision body or carry the feet off their contacts.
    const sweep = handActionsRef?.current.motion;
    const age = sweep ? now - sweep.at : Infinity;
    const follow = sweep && age >= 0 && age < 420 && !aiming && !ledge && !sleeping && !gather && !wet
      ? Math.sin(Math.PI*age/420) ** 2 * motion * sweep.strength : 0;
    const strokeTwist = wet * swim.leftArm.reach * .105;
    const bankFlight = airborne && !sleeping ? load.turn * flightDrive * motion : 0;
    const toolDrive = aiming || ledge || sleeping || gather ? 0 :
      (rightPose.weight * (rightAction?.cross ? 1.42 : 1) - leftPose.weight * (leftAction?.cross ? 1.42 : 1)) * motion;
    if (hips.current) {
      hips.current.rotation.y = grounded ? legTravel * .125 * armFreedom + toolDrive * .085 : -strokeTwist * .48;
      hips.current.rotation.z = ledgePose?.lean ?? (counter * .051 - slide * .071);
      hips.current.position.x = ledgePose ? 0 : counter * .037;
      hips.current.position.y = ledgePose?.hipY ?? (0.72 + footPlant * 0.012 - launch * .052 - stop.sink - (firstPerson ? 0 : .021 * legTravel * legTravel + .035 * Math.abs(incline)) - compression * .022 - stance * .32 - lowerForFruit * .21 - slide * .36);
    }
    if (spine.current) {
      // Banking the pitched root feeds roll back into the next frame's steering yaw.
      spine.current.rotation.y = grounded ? -load.armSwing * .20 * armFreedom - load.turn * .39 + toolDrive * .22 : swim.bank * wet + strokeTwist;
      spine.current.position.x = ledgePose ? 0 : counter * .020;
      spine.current.position.y = ledgePose?.spineY ?? (.92 + .012 * legTravel * legTravel * walkWeight - launch * .064 - stop.sink * .86 - stance * (WILDS_CROUCH_EYE_DROP / root.current.scale.x - .033) - lowerForFruit * .33 - slide * .36);
      spine.current.position.z = ledgePose?.spineZ ?? 0;
      spine.current.rotation.x = ledgePose?.spinePitch ?? (grounded ? tiredness * .09 - load.drive * motion * (.055 + .07 * runMix) + braking * .105 - stop.sink * 1.55 - incline * .25 - compression * .19 - stance * .32 - lowerForFruit * .70 + slide * .19 : jumping ? -.13 * (1 - jumpTuck) - .14 * launch
          : airborne ? motion * THREE.MathUtils.clamp(verticalVelocity * .035, -.12, .09) : 0);
      spine.current.rotation.z = ledgePose ? -ledgePose.lean : grounded ? -counter * .041 + load.turn * motion + looseArm * .33 : bankFlight * 1.38;
      const pose = upperBody.current;
      if (sweep && age >= 0 && age < 650 && !aiming && !ledge && !sleeping && !gather && !wet && motion) {
        const blend = 1-Math.exp(-29*dt);
        pose.yaw += (follow*(.27*sweep.turn + .14*sweep.across*sweep.x)-pose.yaw)*blend;
        pose.bank += (follow*(.14*sweep.lean + .06*sweep.turn)-pose.bank)*blend;
        pose.pitch += (follow*(.14*sweep.drive + .12*sweep.lift)-pose.pitch)*blend;
        pose.hips += (follow*.09*sweep.turn-pose.hips)*blend;
        spine.current.rotation.y += pose.yaw;
        spine.current.rotation.z -= pose.bank;
        spine.current.rotation.x -= pose.pitch;
        if (hips.current) hips.current.rotation.y -= pose.hips;
      } else if (pose.yaw || pose.bank || pose.pitch || pose.hips) {
        pose.yaw = pose.bank = pose.pitch = pose.hips = 0;
      }
      const recoil = handActionsRef?.current.recoil;
      if (recoil && now >= recoil.at && now-recoil.at < 350 && !sleeping && !ledge && !gather && !wet) {
        const t=(now-recoil.at)/350;
        const response=motion*recoil.strength*Math.sin(Math.PI*t)*(1-t)**2*2;
        spine.current.rotation.x += .27*response;
        spine.current.rotation.z -= .15*recoil.side*response;
        spine.current.position.z += .065*response;
      }
      spine.current.scale.y = sleeping || ledgePose ? 1 : 1 + breath;
      spine.current.scale.z = sleeping ? 1 + breath * .4 : 1;
    }
    if (leftShoulder.current) leftShoulder.current.rotation.x = THREE.MathUtils.lerp(grounded ? swing + looseArm : airborne ? -.42 : 0, swim.leftArm.shoulder, wet);
    if (rightShoulder.current) rightShoulder.current.rotation.x = THREE.MathUtils.lerp(grounded ? -swing - looseArm * .71 : airborne ? -.42 : 0, swim.rightArm.shoulder, wet);
    if (leftElbow.current) leftElbow.current.rotation.set(THREE.MathUtils.lerp(grounded ? elbowRest + Math.max(0, forearmSwing) * .67 : .08, swim.leftArm.elbow, wet), 0, 0);
    if (rightElbow.current) rightElbow.current.rotation.set(THREE.MathUtils.lerp(grounded ? elbowRest + Math.max(0, -forearmSwing) * .67 : .08, swim.rightArm.elbow, wet), 0, 0);
    if (jumping) {
      writeWildsExplorerJumpArms(jumpArms, jumpPhase, swing, motion);
      if (leftShoulder.current) leftShoulder.current.rotation.x = jumpArms.leftShoulder;
      if (rightShoulder.current) rightShoulder.current.rotation.x = jumpArms.rightShoulder;
      if (leftElbow.current) leftElbow.current.rotation.x = jumpArms.leftElbow;
      if (rightElbow.current) rightElbow.current.rotation.x = jumpArms.rightElbow;
    } else if (slide) {
      if (leftShoulder.current) leftShoulder.current.rotation.x = THREE.MathUtils.lerp(leftShoulder.current.rotation.x, .39, slide);
      if (rightShoulder.current) rightShoulder.current.rotation.x = THREE.MathUtils.lerp(rightShoulder.current.rotation.x, .19, slide);
      if (leftElbow.current) leftElbow.current.rotation.x = THREE.MathUtils.lerp(leftElbow.current.rotation.x, .46, slide);
      if (rightElbow.current) rightElbow.current.rotation.x = THREE.MathUtils.lerp(rightElbow.current.rotation.x, .28, slide);
    }
    if (hips.current && leftKnee.current && leftShin.current && leftBoot.current
      && rightKnee.current && rightShin.current && rightBoot.current) {
      const pose = footPose.current;
      if (!grounded || remote || firstPerson || wet || slide) {
        support.side = 0;
        leftKnee.current.rotation.z = rightKnee.current.rotation.z = 0;
        leftBoot.current.rotation.z = rightBoot.current.rotation.z = 0;
      }
      if (ledgePose) {
        pose.reach = NaN;
        writeWildsExplorerFoot(leftKnee.current.rotation, leftShin.current.rotation, leftBoot.current.rotation, ledgePose.leftDrop, ledgePose.leftReach);
        writeWildsExplorerFoot(rightKnee.current.rotation, rightShin.current.rotation, rightBoot.current.rotation, ledgePose.rightDrop, ledgePose.rightReach);
        leftBoot.current.rotation.x += .29 * (1 - ledgePose.crest);
        rightBoot.current.rotation.x += .19 * (1 - ledgePose.crest);
      } else if (slide) {
        pose.reach = NaN;
        const drop = hips.current.position.y + WILDS_EXPLORER_HIP_Y - WILDS_EXPLORER_BOOT_SOLE;
        writeWildsExplorerFoot(leftKnee.current.rotation, leftShin.current.rotation, leftBoot.current.rotation, drop, .43 * slide);
        writeWildsExplorerFoot(rightKnee.current.rotation, rightShin.current.rotation, rightBoot.current.rotation, drop, .23 * slide);
        leftBoot.current.rotation.x += .18 * slide;
        rightBoot.current.rotation.x -= .055 * slide;
      } else if (!remote && !firstPerson && (grounded || approaching) && !wet) {
        const scale = root.current.scale.x;
        const contact = footing.current;
        const { x, z } = worldPosition;
        const heading = root.current.rotation.y;
        // AerialPlayerFrame places the grounded rig at the scene origin.
        // Collision can follow a slightly buried ridge at a soil seam.
        // Keep the target heights in the same frame as the shoe matrices.
        const floor = sceneFloorY;
        const field = wildsFieldForScene(scene);
        if (field && grounded && !sleeping) {
          field.leftBoot = leftBoot.current.matrixWorld.elements;
          field.rightBoot = rightBoot.current.matrixWorld.elements;
        }
        const loam = groundSurfaceAt && field?.visibleLoam;
        if (contact.loam !== loam || contact.x !== x || contact.z !== z || contact.heading !== heading || contact.floor !== floor || contact.sample !== groundSurfaceAt) {
          const distance = Math.hypot(x - contact.x, z - contact.z);
          if (distance > .001 && distance <= 2.2 && Math.abs(floor - contact.floor) < .55) {
            contact.slope = THREE.MathUtils.clamp((floor - contact.floor) / distance, -.45, .45);
          } else if (!Number.isFinite(distance) || distance > 2.2 || contact.floor !== floor) contact.slope = 0;
          contact.x = x; contact.z = z; contact.heading = heading; contact.floor = floor; contact.sample = groundSurfaceAt;
          contact.left = contact.right = 0;
          contact.loam = loam;
          contact.surface = undefined;
          contact.reach = NaN;
          // Separate floors (e.g. a deck above a trail) retain the height
          // provided by traversal. Determine support per sole at seams.
          if (loam && groundSurfaceAt && Math.abs(groundSurfaceAt(x,z) - floor) < .0001) {
            contact.surface = groundSurfaceAt;
          }
        }
        const hipY = hips.current.position.y + WILDS_EXPLORER_HIP_Y + root.current.position.y / scale;
        const rollHeight = WILDS_EXPLORER_HIP_HALF_WIDTH * Math.sin(hips.current.rotation.z);
        const reach = stop.stagger + wildsLegReach(legTravel, groundGait, running, scale) * (1 - stance * .5 - Math.abs(incline) * .24);
        const planted = !flightArc;
        writeWildsStance(support, x, z, floor, heading, scale, reach, sway, walking && moving && planted && !stanceTarget && !gather);
        const leftReach = wildsAirborneReach(support.left, flightArc);
        const rightReach = wildsAirborneReach(support.right, flightArc);
        const clearance = ((.106 + .054 * runMix) + Math.max(0, incline) * .07) * (1 - stance * .48);
        // Sway changes sign at double support. The new load-bearing boot
        // drives presentation only. Wildlife still hears actual travelled distance.
        if (onBootPlant && moving && motion && planted && Math.abs(sway) > .025) {
          const side = sway > 0 ? -1 : 1;
          if (side !== load.plant) {
            const across = side * WILDS_EXPLORER_HIP_HALF_WIDTH * scale;
            const forward = (side < 0 ? leftReach : rightReach) * scale;
            const cos = Math.cos(heading), sin = Math.sin(heading);
            onBootPlant(x + across * cos - forward * sin, z - across * sin - forward * cos);
            load.plant = side;
          }
        }
        // Sample the two ankle targets on the displayed ground rather than
        // estimating their heights from the previous walking direction.
        let grade = incline * motion, bank = 0;
        let left = contact.left - grade*reach, right = contact.right + grade*reach;
        const surface = contact.surface;
        if (surface) {
          if (contact.reach !== reach || pose.leftReach !== leftReach || pose.rightReach !== rightReach) {
            const cos = Math.cos(heading), sin = Math.sin(heading);
            const acrossX = scale * WILDS_EXPLORER_HIP_HALF_WIDTH * cos;
            const acrossZ = -scale * WILDS_EXPLORER_HIP_HALF_WIDTH * sin;
            const l = surface(x-acrossX-scale*leftReach*sin, z-acrossZ-scale*leftReach*cos, loam, floor);
            const r = surface(x+acrossX-scale*rightReach*sin, z+acrossZ-scale*rightReach*cos, loam, floor);
            const front = surface(x-.1*sin,z-.1*cos,loam,floor), back = surface(x+.1*sin,z+.1*cos,loam,floor);
            if (Number.isFinite(l+r+front+back)) {
              contact.reach = reach;
              contact.left = THREE.MathUtils.clamp((l-floor)/scale,-.21,.21);
              contact.right = THREE.MathUtils.clamp((r-floor)/scale,-.21,.21);
              const along = (front-back)*5;
              // Remove the front-to-back stride from the height difference
              // before banking the ankles across a hillside.
              const across = ((r-l)/scale - (rightReach-leftReach)*along) / (2*WILDS_EXPLORER_HIP_HALF_WIDTH);
              contact.bank = THREE.MathUtils.clamp(Math.atan(across), -.33, .33);
              contact.grade = THREE.MathUtils.clamp(along,-.78,.78);
            }
          }
          if (contact.reach === reach) {
            left = contact.left;
            right = contact.right;
            grade = contact.grade;
            bank = contact.bank;
          }
        }
        if (approaching) {
          // The parent already includes this air gap. Only bend the leg
          // whose support protrudes into the descending pose.
          const air = vertical!.offset / scale;
          left = Math.max(0, left - air);
          right = Math.max(0, right - air);
        }
        // Keep the swinging toe clear until the heel reaches its landing.
        const lift = wildsStepClearance(sway, clearance, stop.lead, stop.lift)
          + .049 * sway * (1 - Math.abs(sway)) * walkWeight;
        // Let the heel follow through behind the hip while the opposite
        // knee drives forward. Release the tilt before the sole is loaded.
        const airLift = .068 * flightArc + .14 * Math.sqrt(flightArc * effort);
        const leftTrail = flightArc * Math.max(0, legTravel);
        const rightTrail = flightArc * Math.max(0, -legTravel);
        const leftLift = Math.max(0, -lift) + airLift + .158 * leftTrail + (moving ? wildsRecoveryLift(-sway, -legTravel, effort) : 0);
        const rightLift = Math.max(0, lift) + airLift + .158 * rightTrail + (moving ? wildsRecoveryLift(sway, legTravel, effort) : 0);
        let leftTarget = hipY - rollHeight - WILDS_EXPLORER_BOOT_SOLE - left - leftLift;
        let rightTarget = hipY + rollHeight - WILDS_EXPLORER_BOOT_SOLE - right - rightLift;
        const shift = hips.current.position.x;
        const roll = hips.current.rotation.z;
        const soleAngle = Math.atan(grade);
        const rollWeight = moving || approaching ? 1 : stop.active ? 1 - stop.elapsed : 0;
        const pelvisY = hips.current.position.y;
        let settle = 0, seamTilt = 0;
        // Only a steep or split contact can need a second correction.
        // Recheck the posed sole there after pelvis and ankle rotation.
        const recheck = approaching || Math.abs(grade) > .45 || Math.abs(bank) > .24 || Math.abs(left - right) > .12;
        for (let pass = 0; pass < 3; pass++) {
          // Each ankle has its own reach. The folded rear leg must never
          // lower the pelvis as if the front foot were that far away.
          settle = flightArc
            ? Math.max(wildsPelvisDrop(leftTarget, leftTarget, leftReach), wildsPelvisDrop(rightTarget, rightTarget, rightReach))
            : wildsPelvisDrop(leftTarget, rightTarget, Math.max(Math.abs(leftReach), Math.abs(rightReach)));
          hips.current.position.y = pelvisY - settle;
          const leftDrop = leftTarget - settle, rightDrop = rightTarget - settle;
          const changed = pose.rollWeight !== rollWeight || pose.leftReach !== leftReach || pose.rightReach !== rightReach || pose.reach !== reach || pose.sway !== sway || pose.running !== running || pose.grade !== grade;
          if (changed || pose.leftDrop !== leftDrop) {
            writeWildsRollingFoot(leftKnee.current.rotation, leftShin.current.rotation, leftBoot.current.rotation, leftDrop, leftReach, -sway, running, rollWeight);
            leftBoot.current.rotation.x += soleAngle * (1 - Math.max(0, -sway)) - .46 * leftTrail;
          }
          if (changed || pose.rightDrop !== rightDrop) {
            writeWildsRollingFoot(rightKnee.current.rotation, rightShin.current.rotation, rightBoot.current.rotation, rightDrop, rightReach, sway, running, rollWeight);
            rightBoot.current.rotation.x += soleAngle * (1 - Math.max(0, sway)) - .46 * rightTrail;
          }
          const leftTilt = wildsPlantedLegTilt(shift, roll, leftDrop, -sway) + Math.max(0, seamTilt);
          const rightTilt = wildsPlantedLegTilt(shift, roll, rightDrop, sway) + Math.min(0, seamTilt);
          leftKnee.current.rotation.z = leftTilt;
          rightKnee.current.rotation.z = rightTilt;
          leftBoot.current.rotation.z = -roll - leftTilt + bank * (1 - Math.max(0, -sway));
          rightBoot.current.rotation.z = -roll - rightTilt + bank * (1 - Math.max(0, sway));
          pose.leftReach = leftReach; pose.rightReach = rightReach;
          pose.grade = grade;
          pose.rollWeight = rollWeight;
          pose.sway = sway; pose.running = running;
          pose.leftDrop = leftDrop; pose.rightDrop = rightDrop; pose.reach = reach;
          if (pass === 2 || (pass === 1 && !recheck)) break;
          if (!surface && (moving || !grounded)) break;
          leftBoot.current.updateWorldMatrix(true, false);
          rightBoot.current.updateWorldMatrix(true, false);
          let l = wildsSoleGap(leftBoot.current.matrixWorld.elements, x, z, sceneFloorY, surface, loam);
          let r = wildsSoleGap(rightBoot.current.matrixWorld.elements, x, z, sceneFloorY, surface, loam);
          if (!Number.isFinite(l+r)) break;
          const candidate = pass || approaching ? 0 : wildsSeamTilt(l, r, grade, bank, sway);
          if (candidate) {
            // Test the narrower stance on the posed chain. The next pass
            // rewrites both rotations even if the candidate is rejected.
            const knee = candidate > 0 ? leftKnee.current : rightKnee.current;
            const boot = candidate > 0 ? leftBoot.current : rightBoot.current;
            knee.rotation.z += candidate;
            boot.rotation.z -= candidate;
            boot.updateWorldMatrix(true, false);
            const gap = wildsSoleGap(boot.matrixWorld.elements, x, z, sceneFloorY, surface, loam);
            if (Math.abs(gap) < -Math.min(l, r)) {
              seamTilt = candidate;
              if (candidate > 0) l = gap;
              else r = gap;
            }
          }
          // Allow 2 mm of sole compression at rest and up to 5 mm in stride.
          // Limit the correction at a dropoff beyond the leg's reach.
          const compressionY = .002 + (moving ? .003 * motion : 0);
          // On a split bank the second pelvis solve can lift the opposite
          // heel. Let only a stationary, loaded leg take up that last gap.
          const plantLeft = !moving && !approaching && !leftLift && l > .001;
          const plantRight = !moving && !approaching && !rightLift && r > .001;
          if (pass && !plantLeft && !plantRight && Math.min(l, r) >= -compressionY - .0005) break;
          if (!pass || plantLeft || l < -compressionY) leftTarget += wildsAnkleCorrection(l, compressionY, scale, leftLift, leftTarget, approaching);
          if (!pass || plantRight || r < -compressionY) rightTarget += wildsAnkleCorrection(r, compressionY, scale, rightLift, rightTarget, approaching);
        }
        // Take up small leg-extension corrections through the waist. Keep
        // the full pelvis and sole solution, including on split terrain.
        if (spine.current) spine.current.position.y -= settle - effort * Math.min(.012, settle * .72);
      } else {
        pose.reach = NaN;
        leftBoot.current.rotation.x = swim.left.ankle * wet;
        rightBoot.current.rotation.x = swim.right.ankle * wet;
        const airHip = airborne ? THREE.MathUtils.lerp(.08, .46, flightDrive) : .08;
        const leftHip = sleeping ? 0 : jumping ? .12 + jumpTuck * .37
          : grounded ? -legTravel * .7 + compression * .30 + stance * .95 : airHip;
        const rightHip = sleeping ? 0 : jumping ? .12 + jumpTuck * .22
          : grounded ? legTravel * .7 + compression * .30 + stance * .95 : airHip;
        const kneeTuck = sleeping ? 0 : jumping ? -.2 - jumpTuck * .47 : airborne ? -.28 : -compression * .61 - stance * 1.75;
        const swingPhase = grounded && moving ? (remote ? Math.cos(peerPhase) : gait.sway) * motion : 0;
        leftKnee.current.rotation.x = THREE.MathUtils.lerp(leftHip, swim.left.hip, wet);
        rightKnee.current.rotation.x = THREE.MathUtils.lerp(rightHip, swim.right.hip, wet);
        leftShin.current.rotation.x = THREE.MathUtils.lerp(kneeTuck - wildsWalkingFootLift(swingPhase, -1, .91), swim.left.knee, wet);
        rightShin.current.rotation.x = THREE.MathUtils.lerp(kneeTuck - wildsWalkingFootLift(swingPhase, 1, .91), swim.right.knee, wet);
        if (jumping && !approaching && (leftAction?.kick || rightAction?.kick)) {
          const left = !!leftAction?.kick && (!rightAction?.kick || leftAction.startedAt > rightAction.startedAt);
          const kick = left ? leftAction! : rightAction!;
          const weight = writeWildsJumpKick((left ? leftKnee : rightKnee).current!.rotation,
            (left ? leftShin : rightShin).current!.rotation, (left ? leftBoot : rightBoot).current!.rotation,
            (left ? rightKnee : leftKnee).current!.rotation, (left ? rightShin : leftShin).current!.rotation,
            now-kick.startedAt,jumpPhase,motion * (sweep && Math.abs(sweep.at-kick.startedAt)<50 ? sweep.strength : 1));
          if (spine.current) {
            spine.current.rotation.x += .24*weight;
            spine.current.rotation.y += (left ? .29 : -.29)*weight;
          }
          if (leftShoulder.current) leftShoulder.current.rotation.x += (left ? -.58 : .57)*weight;
          if (rightShoulder.current) rightShoulder.current.rotation.x += (left ? .57 : -.58)*weight;
        }
        if (pivot) {
          // Flex one leg at a time and keep the sole level. No root or eye bob.
          const lift = Math.abs(pivot);
          (pivot > 0 ? leftKnee : rightKnee).current!.rotation.x += .33 * lift;
          (pivot > 0 ? leftShin : rightShin).current!.rotation.x -= .62 * lift;
          (pivot > 0 ? leftBoot : rightBoot).current!.rotation.x += .29 * lift;
        }
      }
    }
    if (scubaKit.current) scubaKit.current.visible = swimming;
    const finMesh = fins.current;
    if (finMesh) {
      finMesh.visible = swimming;
      if (swimming && finFrame && leftBoot.current && rightBoot.current) {
        root.current.updateWorldMatrix(true, false);
        finFrame.inverse.copy(root.current.matrixWorld).invert();
        const weights = finFrame.flex.morphTargetInfluences!;
        leftBoot.current.updateWorldMatrix(true, false);
        rightBoot.current.updateWorldMatrix(true, false);
        finMesh.setMatrixAt(0, finFrame.matrix.multiplyMatrices(finFrame.inverse, leftBoot.current.matrixWorld));
        finMesh.setMatrixAt(1, finFrame.matrix.multiplyMatrices(finFrame.inverse, rightBoot.current.matrixWorld));
        weights[0] = Math.max(0, swim.left.flex);
        weights[1] = Math.max(0, -swim.left.flex);
        finMesh.setMorphAt(0, finFrame.flex);
        weights[0] = Math.max(0, swim.right.flex);
        weights[1] = Math.max(0, -swim.right.flex);
        finMesh.setMorphAt(1, finFrame.flex);
        finMesh.instanceMatrix.needsUpdate = true;
        finMesh.morphTexture!.needsUpdate = true;
      }
    }
    if (!sleeping) {
      if(leftShoulder.current)leftShoulder.current.rotation.x=THREE.MathUtils.lerp(leftShoulder.current.rotation.x,leftPose.shoulderX,leftPose.weight);
      if(rightShoulder.current)rightShoulder.current.rotation.x=THREE.MathUtils.lerp(rightShoulder.current.rotation.x,rightPose.shoulderX,rightPose.weight);
      if(leftElbow.current)leftElbow.current.rotation.x=THREE.MathUtils.lerp(leftElbow.current.rotation.x,leftPose.elbowX,leftPose.weight);
      if(rightElbow.current)rightElbow.current.rotation.x=THREE.MathUtils.lerp(rightElbow.current.rotation.x,rightPose.elbowX,rightPose.weight);
    }
    const shoulderTravel = grounded && !aiming ? (1 - wet) * (1 - slide) : 0;
    if (leftShoulder.current) {
      writeWildsWalkingShoulder(leftShoulder.current.position, -1, swing, counter, shoulderTravel * (1 - leftPose.weight));
      leftShoulder.current.rotation.y = grounded ? THREE.MathUtils.lerp(.04 + swing * .13, leftPose.yaw, leftPose.weight) : -swim.leftArm.yaw * wet * (1 - leftPose.weight);
    }
    if (rightShoulder.current) {
      writeWildsWalkingShoulder(rightShoulder.current.position, 1, swing, counter, shoulderTravel * (1 - rightPose.weight));
      rightShoulder.current.rotation.y = grounded ? THREE.MathUtils.lerp(-.04 + swing * .13, rightPose.yaw, rightPose.weight) : swim.rightArm.yaw * wet * (1 - rightPose.weight);
    }
    // Let the loaded clavicle advance with the hand. Keep the support
    // shoulder back so a cross still reads while the legs are running.
    if (grounded && !aiming && !gather && !sleeping && !ledge && leftShoulder.current && rightShoulder.current) {
      const left=leftShoulder.current.position,right=rightShoulder.current.position;
      const reachLeft=leftPose.weight*motion, reachRight=rightPose.weight*motion;
      left.z += .022*reachRight*(1-reachLeft)-.057*reachLeft;
      right.z += .022*reachLeft*(1-reachRight)-.057*reachRight;
      left.y += .024*reachLeft;
      right.y += .024*reachRight;
      left.x += .018*reachLeft;
      right.x -= .018*reachRight;
    }
    if (grounded && look?.wings && !sleeping && !ledge && !aiming && !firstPerson && !gather) {
      const layered = luxury(look.wings.pattern) > 0;
      if (leftShoulder.current) writeWildsWingClearance(leftShoulder.current, layered);
      if (rightShoulder.current) writeWildsWingClearance(rightShoulder.current, layered);
    }
    if (wet && !aiming) {
      // Reach along the pitched torso without rotating the camera or the
      // traversal frame. A hand action can take either arm independently.
      if (leftShoulder.current) leftShoulder.current.position.y += .052*wet*swim.leftArm.reach*(1-leftPose.weight);
      if (rightShoulder.current) rightShoulder.current.position.y += .052*wet*swim.rightArm.reach*(1-rightPose.weight);
    }
    if (sleeping) {
      if (leftShoulder.current) leftShoulder.current.rotation.set(-.154, 0, -.22);
      if (rightShoulder.current) rightShoulder.current.rotation.set(-.145, 0, .18);
      if (leftElbow.current) leftElbow.current.rotation.x = .095;
      if (rightElbow.current) rightElbow.current.rotation.x = .085;
    } else {
      const relaxedSpread = grounded ? .076 + Math.abs(swing) * .045 : jumping ? jumpArms.spread : 0;
      if (leftShoulder.current) leftShoulder.current.rotation.z = -(relaxedSpread + swing * .08 * shoulderTravel + swim.leftArm.sweep * wet + .57 * slide) * (1 - leftPose.weight);
      if (rightShoulder.current) rightShoulder.current.rotation.z = (relaxedSpread - swing * .08 * shoulderTravel + swim.rightArm.sweep * wet + .46 * slide) * (1 - rightPose.weight);
    }
    const torso = spine.current;
    if (!aiming && !sleeping && torso && (leftAction?.target && leftPose.weight || rightAction?.target && rightPose.weight)) {
      torso.rotation.x -= Math.max(leftPose.weight, rightPose.weight) * .11;
      const reachTarget = (target: NonNullable<WildsHandAction["target"]>, weight: number, shoulder: THREE.Group, elbow: THREE.Group, picking: boolean) => {
        handPoint.set(target.x - worldPosition.x, target.y - sceneFloorY, target.z - worldPosition.z);
        torso.worldToLocal(handPoint).sub(shoulder.position);
        if (picking) handPoint.multiplyScalar(Math.max(.7, 1 - .118 / Math.max(.118, handPoint.length())));
        const reach = wildsHandReachAngles(handPoint.x, handPoint.y, handPoint.z);
        shoulder.rotation.y = reach.yaw * weight;
        shoulder.rotation.x = THREE.MathUtils.lerp(shoulder.rotation.x, reach.pitch, weight);
        elbow.rotation.x = THREE.MathUtils.lerp(elbow.rotation.x, reach.elbow, weight);
      };
      if (leftShoulder.current && leftElbow.current && leftAction?.target && leftPose.weight) {
        reachTarget(leftAction.target, leftPose.weight, leftShoulder.current, leftElbow.current, !!leftAction.gather);
      }
      if (rightShoulder.current && rightElbow.current && rightAction?.target && rightPose.weight) {
        reachTarget(rightAction.target, rightPose.weight, rightShoulder.current, rightElbow.current, !!rightAction.gather);
      }
    }
    // The free arm keeps its gait. Hand actions, travel and first person
    // always take precedence, even mid-raise.
    const farewell=onCall && onCall!==true && motion ? callMotion(onCall,now) : null;
    const calling=(onCall===true || (!!farewell && !!reach.current && farewell.lift>0)) && grounded && !firstPerson && !remote && !aiming && !heldCreationEquipment &&
      !rightPose.weight && !gather && !slide;
    if (calling || reach.current) {
      const mix=!calling ? 0 : farewell ? Math.min(reach.current,farewell.lift) :
        motion ? THREE.MathUtils.damp(reach.current,1,13,dt) : 1;
      reach.current=mix;
      if (handset.current) {
        handset.current.visible=mix>.12;
        handset.current.rotation.x=-Math.PI+.16+(farewell?.tap ?? 0)*.21;
      }
      if (mix && rightShoulder.current && rightElbow.current) {
        const shoulder=rightShoulder.current.rotation;
        shoulder.x=THREE.MathUtils.lerp(shoulder.x,1.06+swing*.043,mix);
        shoulder.y=THREE.MathUtils.lerp(shoulder.y,.24-(spine.current?.rotation.y ?? 0)*.76,mix);
        shoulder.z=THREE.MathUtils.lerp(shoulder.z,.085,mix);
        rightElbow.current.rotation.x=THREE.MathUtils.lerp(rightElbow.current.rotation.x,1.34-swing*.035+(farewell?.tap ?? 0)*.12,mix);
      }
    }
    if(handLamp.current && leftShoulder.current && leftElbow.current){
      const carrying = !sleeping && !aiming && !swimming && !ledgePose && !leftAction && !heldCreationEquipment;
      handLamp.current.visible = carrying;
      if(carrying){
        // Hold the flame clear of the head and backpack in the rear view.
        if (handLight==="torch") leftShoulder.current.rotation.set(.31+swing*.075, .68, -.48);
        else leftShoulder.current.rotation.set(.31+swing*.075, .06, -.29);
        leftElbow.current.rotation.x = 1.19;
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
    }
    // Preserve inward palms at rest; each active wrist turns independently.
    if(leftWrist.current)leftWrist.current.rotation.set(0,aiming&&heldCreationEquipment?.hand==='left'?0:Math.PI/2-leftPose.wristY + swing * .17 * (1 - leftPose.weight),0);
    if (calling && rightWrist.current) rightWrist.current.rotation.set(.74*reach.current,0,0);
    else if(rightWrist.current)rightWrist.current.rotation.set(0,aiming&&heldCreationEquipment?.hand==='right'?0:-Math.PI/2+rightPose.wristY + swing * .17 * (1 - rightPose.weight),0);
    if (wet && !aiming) {
      if (leftWrist.current) {
        const free = wet * (1 - leftPose.weight);
        leftWrist.current.rotation.x = swim.leftArm.wrist * free;
        leftWrist.current.rotation.y -= swim.leftArm.palm * free;
      }
      if (rightWrist.current) {
        const free = wet * (1 - rightPose.weight);
        rightWrist.current.rotation.x = swim.rightArm.wrist * free;
        rightWrist.current.rotation.y += swim.rightArm.palm * free;
      }
    }
    writeExplorerFruitGrip(leftWrist.current, leftFruit.current, leftAction?.gather, leftPose.weight);
    writeExplorerFruitGrip(rightWrist.current, rightFruit.current, rightAction?.gather, rightPose.weight);
    const leftCurl=leftWrist.current?.morphTargetInfluences;
    const rightCurl=rightWrist.current?.morphTargetInfluences;
    if (leftCurl && leftCurl.length>1) leftCurl[1]=0;
    if (rightCurl && rightCurl.length>1) rightCurl[1]=0;
    if (!ledge && !sleeping) {
      const leftGrip = leftWrist.current?.morphTargetInfluences;
      const rightGrip = rightWrist.current?.morphTargetInfluences;
      if (leftGrip && !leftAction?.gather) leftGrip[0] = heldCreationEquipment?.hand === "left" ? .78 : leftPose.weight * leftPose.grip;
      if (rightGrip && !rightAction?.gather) rightGrip[0] = heldCreationEquipment?.hand === "right" ? .78 : calling ? reach.current * .59 : rightPose.weight * rightPose.grip;
      // The rounded equipment grip and the closed fist are distinct shapes.
      // During running, relax the fingers a little on each backswing.
      if (leftGrip && leftGrip.length>1 && !leftAction?.gather && !handLight && heldCreationEquipment?.hand!=="left") {
        const punch=leftAction?.intent==="strike" && !leftAction.kick;
        if (punch) leftGrip[0]=0;
        leftGrip[1]=(punch ? leftPose.weight : 0) + pump*(.32+.08*swing)*(1-leftPose.weight);
      }
      if (rightGrip && rightGrip.length>1 && !rightAction?.gather && !calling && heldCreationEquipment?.hand!=="right") {
        const punch=rightAction?.intent==="strike" && !rightAction.kick;
        if (punch) rightGrip[0]=0;
        rightGrip[1]=(punch ? rightPose.weight : 0) + pump*(.32-.08*swing)*(1-rightPose.weight);
      }
    }
    if (ledge && ledgePose && torso) {
      prepareWildsExplorerLedgeHands(ledgePose, torso, ledge.heading);
      if (leftShoulder.current && leftElbow.current && leftWrist.current) {
        writeWildsExplorerLedgeHand(ledgePose, ledge, -1, worldPosition, sceneFloorY, root.current.scale.x, leftShoulder.current, leftElbow.current, leftWrist.current);
      }
      if (rightShoulder.current && rightElbow.current && rightWrist.current) {
        writeWildsExplorerLedgeHand(ledgePose, ledge, 1, worldPosition, sceneFloorY, root.current.scale.x, rightShoulder.current, rightElbow.current, rightWrist.current);
      }
      if (leftEquipment.current) stowWildsExplorerLedgeEquipment(ledgePose, root.current, leftEquipment.current, -1);
      if (rightEquipment.current) stowWildsExplorerLedgeEquipment(ledgePose, root.current, rightEquipment.current, 1);
    } else if (droppingGrip) {
      if (leftEquipment.current) { leftEquipment.current.position.set(0,-WILDS_FOREARM_LENGTH,0); leftEquipment.current.quaternion.identity(); }
      if (rightEquipment.current) { rightEquipment.current.position.set(0,-WILDS_FOREARM_LENGTH,0); rightEquipment.current.quaternion.identity(); }
    }
    // Pose the real arm chain. Both palms stay on the near rail between
    // signals, and a sweep turns from the shoulder instead of sliding a mesh.
    if (tablePose && torso && !ledge && !sleeping && grounded) {
      const {x,y,z,signal}=tablePose;
      root.current.position.set(x,0,z+.665);
      root.current.rotation.set(0,0,0);
      torso.rotation.set(-.16,0,0);
      const stand=signal?.gesture==="stand";
      const t=signal && motion ? Math.min(1,Math.max(0,(performance.now()-signal.at)/(stand?680:520))) : 0;
      const arc=Math.sin(t*Math.PI);
      const press=stand?0:Math.max(0,1-Math.min(Math.abs(t-.36),Math.abs(t-.64))*8);
      const sweep=stand ? arc*arc*(.135-.115*Math.sin(2*Math.PI*t)) : 0;
      const reach=arc*arc*(stand?.16:.135);
      for (let side=-1;side<=1;side+=2) {
        const arm=side>0?rightShoulder.current:leftShoulder.current;
        const elbow=side>0?rightElbow.current:leftElbow.current;
        const palm=side>0?rightWrist.current:leftWrist.current;
        if (!arm || !elbow || !palm) continue;
        const lift=side>0 ? (stand?.105:.047)*arc-.054*press : 0;
        handPoint.set(x+side*.233-(side>0?sweep:0),y+.058+lift,z+.397-(side>0?reach:0));
        torso.worldToLocal(handPoint).sub(arm.position);
        const pose=wildsHandReachAngles(handPoint.x,handPoint.y,handPoint.z);
        arm.rotation.set(pose.pitch,pose.yaw,0,"YXZ");
        elbow.rotation.set(pose.elbow,0,0);
        palm.rotation.set(Math.PI/2+.16-pose.pitch-pose.elbow-(side>0?.18*press:0),0,0);
      }
    }
    if (!sleepPose && hips.current && spine.current && leftKnee.current && rightKnee.current) {
      writeWildsExplorerTrousers(trousers, hips.current, spine.current, leftKnee.current, rightKnee.current);
    }
    if (head.current && spine.current) {
      // The neck extends forward from the collar as the torso folds. Its base
      // remains inside the collar while the jaw clears the shoulder line.
      headAnchor.set(0, .65 + stance * .05, -.01 - stance * .014)
        .applyEuler(spine.current.rotation).add(spine.current.position);
      head.current.position.copy(headAnchor);
      head.current.rotation.x = ledgePose ? .16 * (1 - ledgePose.stage) - spine.current.rotation.x * .58
        : grounded ? tiredness * .07 + spine.current.rotation.x * (.24 - stance * .08) : 0;
      // Follow a change of direction with the eyes and neck while the
      // shoulders are still counter-rotating. Keep first-person pose exact.
      if (grounded && !firstPerson && !aiming && !remote && !gather) {
        head.current.rotation.x += .29 * incline * motion - breath * .6 + restShift * .028;
      }
      head.current.rotation.z = spine.current.rotation.z * (moving && !firstPerson ? .18 : .3);
      head.current.rotation.y = ledgePose ? 0 : sleeping ? .12 : (Math.sin(personalTime * .72) * (moving ? .035 : .09) + (grounded && !firstPerson && !aiming ? load.turn * 1.09 : 0)) * motion;
      if (calling) {
        const glance=reach.current*(moving ? .48 : .86)*(.84+.16*Math.sin(personalTime*1.27));
        head.current.rotation.y=THREE.MathUtils.lerp(head.current.rotation.y,-.22,glance);
        head.current.rotation.x=THREE.MathUtils.lerp(head.current.rotation.x,-.19-(farewell?.nod ?? 0)*.24,glance);
      }
      if (eyePoseRef) {
        const eye=eyePoseRef.current;
        eye.bodyYaw=root.current.rotation.y;
        if(firstPerson && eye.viewYaw!==undefined){
          head.current.rotation.y=wildsNeckOffset(eye.viewYaw,eye.bodyYaw);
          head.current.rotation.x=(eye.viewPitch??0)-root.current.rotation.x;
        } else {
          eyePoint.set(0,0,-1).applyQuaternion(head.current.quaternion).applyQuaternion(root.current.quaternion);
          eye.gazeYaw=Math.atan2(-eyePoint.x,-eyePoint.z);
          eye.gazePitch=Math.asin(THREE.MathUtils.clamp(eyePoint.y,-1,1));
        }
        eyePoint.set(0, .018, -.205).multiplyScalar(.85).applyEuler(head.current.rotation).add(head.current.position)
          .multiplyScalar(root.current.scale.x).applyEuler(root.current.rotation).add(root.current.position);
        eyePoseRef.current.x = eyePoint.x; eyePoseRef.current.y = eyePoint.y; eyePoseRef.current.z = eyePoint.z;
      }
    }
    if (hairRef.current && !remote) {
      // Keep the hairline attached. The tips settle after turns and impacts.
      const hair = hairRef.current.rotation;
      const settle = motion && !sleeping ? 1 - Math.exp(-16 * dt) : 1;
      const pull = sleeping ? 0 : motion * (load.drive * .025 - compression * .066 - launch * .038);
      hair.x += (pull - hair.x) * settle;
      hair.z += ((sleeping ? 0 : -load.turn * motion * .31) - hair.z) * settle;
    }
    if (satchel.current) {
      satchel.current.rotation.z = grounded ? load.forearmSwing * -.075 - load.turn * motion : 0;
      satchel.current.rotation.x = .03 + (grounded ? braking * .085 - compression * .09 : 0);
      satchel.current.position.y = .24 + (grounded ? load.bounce * .012 - compression * .029 : 0);
      satchel.current.visible = !sleeping;
    }
    if (scarf.current) {
      // Let the shoulder wrap fall forward instead of lying under the back.
      scarf.current.position.z = sleeping ? -.12 : .13;
      const wind = motion && !remote && !wet && !sleeping ? foliageWindForScene(scene) : undefined;
      const crosswind = wind ? wind.x * Math.cos(facing.current) - wind.y * Math.sin(facing.current) : 0;
      scarf.current.rotation.x = .18 + (Math.sin(elapsed * 5.5) * (moving ? .12 : .035) + load.drive * .06) * motion;
      scarf.current.rotation.z = -crosswind * 7 - load.turn * motion * .4;
    }
    if (aerialHarness.current) aerialHarness.current.visible = airborne && !remote;
    // Keep the beat on the same capped frame step as the hinged meshes.
    // A delayed frame must not skip ahead to a different part of the stroke.
    if (flightWings && airborne && aerialMode === "flight" && motion) customWingTime.current += dt;
    if (leftWing.current && rightWing.current) writeWildsExplorerWingFlightPose(
      leftWing.current,
      rightWing.current,
      airborne,
      aerialMode === "glide",
      flightWings ? customWingTime.current : elapsed,
      readability.motionScale,
      verticalVelocity,
      !!flightWings,
      dt
    );
    if (airborne && leftWing.current && rightWing.current && vertical && motion && verticalVelocity < 0) {
      const flare = (1 - THREE.MathUtils.smoothstep(vertical.offset, .12, 1.5)) * Math.min(1, -verticalVelocity) * motion;
      leftWing.current.rotation.x += flare * .23;
      rightWing.current.rotation.x -= flare * .23;
    }
    if (airborne && leftWing.current && rightWing.current && bankFlight) {
      // Bank at the shoulder, leaving root yaw and wingbeat phase intact.
      leftWing.current.rotation.x -= bankFlight * .7;
      rightWing.current.rotation.x += bankFlight * .7;
    }
    if (sleepPose) {
      let contact = sleepContact.current;
      if (!contact || !sameWildsSleepSupport(contact.pose, sleepPose) || contact.pose.groundAt !== sleepPose.groundAt ||
          contact.anatomy !== anatomy || contact.look !== look) {
        if (hips.current && spine.current && leftKnee.current && rightKnee.current) {
          writeWildsExplorerTrousers(trousers, hips.current, spine.current, leftKnee.current, rightKnee.current);
        }
        const place = placeSleepingRig.current ??= createWildsSleepingRigPlacement();
        const fit = { back: 0, head: 0, leftHeel: 0, rightHeel: 0 };
        const height = place(root.current, sleepPose, fit);
        contact = sleepContact.current = { pose: sleepPose, height, fit, anatomy, look };
      }
      root.current.position.y = contact.height;
      const { fit } = contact;
      // Local +Z points into the support. Keep the waist skinned to the
      // spine and lower the heels by rotating each leg from the hip.
      if (spine.current) spine.current.position.z = fit.back;
      if (head.current) head.current.position.z += fit.head;
      if (hips.current && spine.current && leftKnee.current && rightKnee.current) {
        const reach = WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN;
        leftKnee.current.rotation.x = -Math.asin(fit.leftHeel / reach);
        rightKnee.current.rotation.x = -Math.asin(fit.rightHeel / reach);
        writeWildsExplorerTrousers(trousers, hips.current, spine.current, leftKnee.current, rightKnee.current);
      }
    } else if (sleepContact.current) sleepContact.current = null;
    // Read only active limbs, after IK, and only within the contact window.
    if (leftAction?.spar || rightAction?.spar) {
      const sample = (swing: WildsHandAction | null, end: THREE.Object3D | null) => {
        if (!swing?.spar || !end || now-swing.startedAt < 80) return;
        if (now-swing.startedAt > 230 || sleeping || ledge || wet || !motion || (swing.kick && (!jumping || approaching))) {
          swing.spar=false;
          return;
        }
        const tip = swing.tip ??= new THREE.Vector3();
        end.getWorldPosition(tip as THREE.Vector3);
      };
      sample(leftAction,leftAction?.kick ? leftBoot.current : leftWrist.current);
      sample(rightAction,rightAction?.kick ? rightBoot.current : rightWrist.current);
    }
  // Resolve the local eye anchor before the camera projects this frame.
  }, eyePoseRef ? -.4 : 0);


  // The frame callbacks above own movement, contact, breathing and gestures.
  // An accepted step alone does not change any mesh, binding or material.
  return useMemo(() => (
    <group name={sleeping ? "wilds-explorer-sleeping" : `wilds-explorer-${renderStyle}`} ref={root} scale={.82*anatomy.height}>
      <group name="hips" position={[0, 0.72, 0]} ref={hips}>
        <primitive object={trousers.mesh} />
        <Leg shoes={shoes} calf={look?.pants?calf:undefined} rank={appearance.bootRank} boots={appearance.boots ?? appearance.outfitSecondary} side={-1} knee={leftKnee} shin={leftShin} boot={leftBoot} trousers={trouserColor} />
        <Leg shoes={shoes} calf={look?.pants?calf:undefined} rank={appearance.bootRank} boots={appearance.boots ?? appearance.outfitSecondary} side={1} knee={rightKnee} shin={rightShin} boot={rightBoot} trousers={trouserColor} />
      </group>

      <group name="spine" position={[0, 0.92, 0]} ref={spine}>
        <mesh castShadow position={[0, 0.2, 0]} scale={[torsoWidth, 1, torsoDepth]}>
          <primitive object={jacket} attach="geometry" />
          <meshStandardMaterial key={look?.outfit?"woven":"plain"} vertexColors={!!look?.outfit} map={clothTexture} color={jacket===torsoGeometry?appearance.outfitPrimary:"#ffffff"} emissive={appearance.outfitPrimary} emissiveIntensity={readability.actorEmissive} roughness={appearance.materialRoughness} />
        </mesh>
        {!sleeping && !firstPerson && look && ((!flightWings && look.wings) || look.neck || look.belt || panels || brooch) &&
          <Regalia slim={slim} trim={brooch} outfit={panels} wings={flightWings?undefined:look.wings} neck={look.neck} belt={look.belt}/>}
        {!sleeping && !firstPerson && flightWings && <FlightWings piece={flightWings} left={leftWing} right={rightWing}/>}
        {!atCounter && <ExplorerBackpack remote={remote} customWings={!!flightWings} accent={appearance.trim ?? appearance.outfitPrimary} aerialPalette={aerialPalette}
          backpackRef={satchel} harnessRef={aerialHarness} leftWingRef={leftWing} rightWingRef={rightWing} />}
        {showMark ? (
          <>
            <mesh castShadow name={appearance.accessory} position={[-0.13, 0.37, 0.13]} ref={scarf} rotation={[0.18, 0, 0.08]}>
              <capsuleGeometry args={[0.045, 0.23, 5, 8]} />
              <meshStandardMaterial map={clothTexture} color={appearance.trim ?? appearance.outfitPrimary} emissive={appearance.trim ?? appearance.outfitPrimary} emissiveIntensity={0.08} roughness={0.82} />
            </mesh>
            {chestMark && <mesh name={`signature-${appearance.signatureMark}`} geometry={chestMark}>
              <meshStandardMaterial map={clothTexture} color={appearance.trim ?? appearance.outfitPrimary} emissive={appearance.trim ?? appearance.outfitPrimary} emissiveIntensity={.14+(appearance.trimRank??0)*.34} roughness={.8-(appearance.trimRank??0)*.13} metalness={(appearance.trimRank??0)*.15} />
            </mesh>}
          </>
        ) : null}
        <Arm fabric={look?.sleeves?sleeve:undefined} lamp={handLight ? <group ref={handLamp}><WildsHandLight kind={handLight}/></group> : null} equipment={heldCreationEquipment?.hand==='left'?heldCreationEquipment:undefined} equipmentRef={leftEquipment} wrist={leftWrist} fruitRef={leftFruit} fruitGeometry={fruitGeometry} elbow={leftElbow} shoulder={leftShoulder} side={-1} skin={appearance.skin} sleeve={appearance.sleeves ?? appearance.outfitSecondary} handGeometry={handGeometry.left} handMaterial={handMaterial} />
        <Arm fabric={look?.sleeves?sleeve:undefined} phone={onCall ? <group ref={handset} visible={false} position={[0,-.055,-.026]} rotation={[-Math.PI+.16,-.12,0]}><CallHandset/></group> : null} equipment={heldCreationEquipment?.hand==='right'?heldCreationEquipment:undefined} equipmentRef={rightEquipment} wrist={rightWrist} fruitRef={rightFruit} fruitGeometry={fruitGeometry} elbow={rightElbow} shoulder={rightShoulder} side={1} skin={appearance.skin} sleeve={appearance.sleeves ?? appearance.outfitSecondary} handGeometry={handGeometry.right} handMaterial={handMaterial} />
      </group>

      <group name="head" visible={!firstPerson || sleeping} position={[0, 1.57, -0.01]} ref={head} scale={[.70, .85, .85]}>
        <mesh castShadow geometry={faceGeometry} name="identity-bound-face">
          <primitive attach="material" object={faceSurface.material} emissive={appearance.skin} emissiveIntensity={readability.actorEmissive * .48}/>
        </mesh>
        {!sleeping && (look?.head || look?.frames || look?.ears) &&
          <Headwear anatomy={anatomy} head={look.head} frames={look.frames} ears={look.ears}/>}
        <ExplorerHair hairRef={hairRef} detail={look?.dye && look.dye.pattern>=firstPattern?look.dye:look?.cut} anatomy={anatomy} {...hair} rank={appearance.hairRank} seed={appearance.cutSeed ?? hair.seed} texture={hairTexture} />
      </group>
      {sleeping && !remote ? <Html center position={[.09, 1.66, -.36]} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
        <span aria-hidden="true" className="wilds-sleep-cue" data-still={readability.motionScale === 0}><i>z</i><i>z</i></span>
      </Html> : null}
      {!remote ? <ExplorerScubaKit accent={appearance.outfitPrimary} kitRef={scubaKit} /> : null}
      {finGeometry ? <instancedMesh name="wilds-scuba-fins" ref={fins} args={[finGeometry, undefined, 2]} frustumCulled={false} visible={opensInWater}>
        <meshStandardMaterial vertexColors roughness={.51} metalness={.05} />
      </instancedMesh> : null}
    </group>
  ), [atCounter, sleeping, renderStyle, anatomy, trousers.mesh, shoes, calf, look, appearance, trouserColor,
    torsoWidth, torsoDepth, jacket, clothTexture, torsoGeometry, readability.actorEmissive,
    readability.motionScale, firstPerson, flightWings, panels, brooch, slim, remote, aerialPalette,
    showMark, chestMark, sleeve, handLight, heldCreationEquipment, fruitGeometry, handGeometry,
    handMaterial, onCall, faceGeometry, faceSurface.material, hair, hairTexture, finGeometry, opensInWater]);
}

export function writeExplorerFruitGrip(wrist: THREE.Mesh | null, fruit: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null,
  gather: WildsHandAction['gather'], weight: number) {
  if (wrist?.morphTargetInfluences) wrist.morphTargetInfluences[0] = gather?.held && weight > .03 ? .92 : gather ? weight * .25 : 0;
  if (!fruit) return;
  fruit.visible = !!gather?.held && weight > .055;
  if (fruit.visible && gather?.held) {
    fruit.scale.setScalar(gather.held.size / .82);
    fruit.material.color.set(gather.held.tone);
  }
}

const Arm = memo(function Arm({
  fabric, phone,
  lamp,
  equipment,
  equipmentRef,
  wrist,
  elbow,
  shoulder,
  side,
  skin,
  sleeve,
  handGeometry,
  handMaterial,
  fruitRef,
  fruitGeometry
}: {
  fabric?:THREE.BufferGeometry;
  phone?: React.ReactNode;
  lamp?: React.ReactNode;
  equipment?:WildsHeldCreationEquipment;
  equipmentRef: React.RefObject<THREE.Group | null>;
  wrist: React.RefObject<THREE.Mesh | null>;
  elbow: React.RefObject<THREE.Group | null>;
  shoulder: React.RefObject<THREE.Group | null>;
  side: -1 | 1;
  skin: string;
  sleeve: string;
  handGeometry: THREE.BufferGeometry;
  handMaterial: THREE.Material;
  fruitRef: React.RefObject<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null>;
  fruitGeometry: THREE.BufferGeometry | null;
}) {
  return (
    <group name={side < 0 ? "leftShoulder" : "rightShoulder"} position={[side * 0.25, 0.43, 0]} rotation={[0, 0, 0, "YXZ"]} ref={shoulder}>
      <LimbSegment shape="sleeve" fabric={fabric} color={sleeve} length={0.335} radius={0.085} />
      <group name={side < 0 ? "leftElbow" : "rightElbow"} position={[0, -WILDS_UPPER_ARM_LENGTH, 0]} ref={elbow}>
        <LimbSegment shape="forearm" color={skin} length={0.32} radius={0.068} />
        <mesh ref={wrist} args={[handGeometry, handMaterial]} castShadow name={side < 0 ? "leftHand" : "rightHand"} position={[0, -WILDS_FOREARM_LENGTH, 0]} rotation={[0, -side * Math.PI / 2, 0]}>
          {phone}
          {fruitGeometry && <mesh ref={fruitRef} name="gathered-fruit-in-hand" geometry={fruitGeometry} position={[0, -.096, .055]} visible={false}>
            <meshStandardMaterial roughness={.48} />
          </mesh>}
        </mesh>
        {lamp && <group position={[0,-WILDS_FOREARM_LENGTH,0]}>{lamp}</group>}
        {equipment?<group ref={equipmentRef} position={[0,-WILDS_FOREARM_LENGTH,0]}><WildsHeldCreationEquipmentMesh equipment={equipment}/></group>:null}
      </group>
    </group>
  );
});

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
    positions.setXYZ(index, x * (1 + .12 * toe), wildsBootHeight(y) + instep * .36, z);
    const shade = 1 - sole * .42 - THREE.MathUtils.smoothstep(toe, .51, .87) * .13;
    colors.set([shade, shade, shade], index * 3);
  }
  boot.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  boot.computeVertexNormals();
  boot.computeBoundingSphere();
  bootGeometry = boot;
  return boot;
}

const Leg = memo(function Leg({ shoes, calf, boots, side, knee, shin, boot, trousers, rank=0 }: { shoes:THREE.BufferGeometry; calf?:THREE.BufferGeometry; boots: string; rank?:number; side: -1 | 1; knee: React.RefObject<THREE.Group | null>; shin: React.RefObject<THREE.Group | null>; boot: React.RefObject<THREE.Group | null>; trousers: string }) {
  const leather = useWildsCharacterTexture("leather");
  return (
    <group name={side < 0 ? "leftKnee" : "rightKnee"} position={[side * WILDS_EXPLORER_HIP_HALF_WIDTH, WILDS_EXPLORER_HIP_Y, 0]} ref={knee}>
      <group name={side < 0 ? "leftShin" : "rightShin"} position={[0, -WILDS_EXPLORER_THIGH, 0]} ref={shin}>
        <LimbSegment shape="calf" fabric={calf} color={trousers} length={0.35} radius={0.078} />
        <group name={side < 0 ? "leftBoot" : "rightBoot"} ref={boot} position={[0, -WILDS_EXPLORER_SHIN, 0]}>
          <mesh castShadow position={[0, 0, -0.055]} scale={[.09,.07,.17]}>
            <primitive object={shoes} attach="geometry" />
            <meshStandardMaterial vertexColors map={leather} color={shoes===wildsExplorerBootGeometry()?boots:"#ffffff"} roughness={.83-rank*.13} metalness={rank*.09} emissive={rank===2?"#c67533":boots} emissiveIntensity={rank*.045} />
          </mesh>
        </group>
      </group>
    </group>
  );
});
