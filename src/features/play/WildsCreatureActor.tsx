"use client";

import { createCombatPose, writeCombatPose, type CombatContact } from "./wilds-combat-pose";
import { gestureForCue,sampleCreatureCue } from "./wilds-creature-cue";
import {callMotion,type CallPose} from "./call-pose";
import { CallHandset } from "./CallHandset";
import { useWildsCharacterTexture } from "./wilds-character-material";
import { useWildsNaturalTexture } from "./wilds-natural-material";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { companionFootRows, companionFootStep, writeWildsCompanionAnimation, type WildsCompanionGait } from "./wilds-companion-gait";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { creatureForm } from "./creature-catalog";
import { threeCreatureColor, type CardKaiAppearance } from "./card-kai-appearance";
import { useWildsReadability } from "./WildsReadabilityContext";
import { createPortraitArm, createPortraitTail, createWildsCreatureBody } from "./wilds-creature-coat";
import { createWildsCreatureFace, fallbackWildsCreatureFace } from "./wilds-creature-face";
import { projectPortraitMark } from "./wilds-portrait-mark";
import { createWildsFaceMaterial } from "./wilds-face-geometry";
import { projectWildsBlinkProfile, sampleWildsBlink } from "./wilds-face-motion";
import type { WildsBattleAttackPose } from "./WildsBattleMotion";

export type WildsCreaturePose = "idle" | "curious" | "work" | "attack" | "impact" | "weakened" | "capture" | "coil" | "brace";
export type WildsCreatureLocomotion = "ground" | "swim" | "air";

export type MutableWildsCreatureLocomotionFrame = {
  rootY: number;
  rootPitch: number;
  rootRoll: number;
  limbPitch: number;
  wingAngle: number;
};

export function writeWildsCreatureLocomotionFrame(
  target: MutableWildsCreatureLocomotionFrame,
  locomotion: WildsCreatureLocomotion,
  timeSeconds: number,
  motionScale: number,
  marking: number,
  pose: WildsCreaturePose
): MutableWildsCreatureLocomotionFrame {
  const weakened = pose === "weakened";
  const impact = pose === "impact";
  if (locomotion === "air") {
    target.rootY = .58 + Math.sin(timeSeconds * 1.35 + marking * 2) * .055 * motionScale;
    target.rootPitch = -.3 + Math.sin(timeSeconds * .75 + marking) * .025 * motionScale;
    target.rootRoll = impact ? Math.sin(timeSeconds * 18) * .08 * motionScale : Math.sin(timeSeconds * 1.1 + marking) * .04 * motionScale;
    target.limbPitch = -.18 + Math.sin(timeSeconds * 2.4) * .06 * motionScale;
    target.wingAngle = .14 + Math.sin(timeSeconds * 4.6 + marking * 3) * .42 * motionScale;
    return target;
  }
  const swimming = locomotion === "swim";
  target.rootY = .46 + (weakened ? -.08 : swimming ? Math.sin(timeSeconds * 1.55) * .018 * motionScale : Math.abs(Math.sin(timeSeconds * 1.7)) * .035 * motionScale);
  target.rootPitch = swimming ? -.36 + Math.sin(timeSeconds * 1.25) * .035 * motionScale : 0;
  target.rootRoll = impact ? Math.sin(timeSeconds * 18) * .08 * motionScale : weakened ? -.08 : swimming ? Math.sin(timeSeconds * 1.8) * .055 * motionScale : 0;
  target.limbPitch = pose === "attack" ? Math.sin(timeSeconds * 13) * .22 * motionScale : pose === "work" ? Math.sin(timeSeconds * 8.4) * .34 * motionScale : weakened ? .18 : swimming ? Math.sin(timeSeconds * 3.2) * .18 * motionScale : Math.sin(timeSeconds * 2.4) * .04 * motionScale;
  target.wingAngle = 0;
  return target;
}

export function projectWildsCreatureLocomotionFrame(input: {
  locomotion: WildsCreatureLocomotion;
  timeSeconds: number;
  motionScale: number;
  marking: number;
  pose: WildsCreaturePose;
}) {
  return writeWildsCreatureLocomotionFrame(
    { rootY: 0, rootPitch: 0, rootRoll: 0, limbPitch: 0, wingAngle: 0 },
    input.locomotion,
    input.timeSeconds,
    input.motionScale,
    input.marking,
    input.pose
  );
}

export function wingFinish(trim: THREE.Color): THREE.Material["onBeforeCompile"] {
  return shader => {
    coatFinish(shader);
    shader.uniforms.wildsTrim = {value:trim};
    shader.vertexShader = "varying vec2 vVane;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n vVane = uv;");
    shader.fragmentShader = "varying vec2 vVane; uniform vec3 wildsTrim;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        float edge = smoothstep(.89, .99, max(1. - vVane.y, vVane.x));
        float bar = 1. - smoothstep(.012, .05, abs(vVane.y - .72 + .19 * vVane.x));
        outgoingLight = mix(outgoingLight, wildsTrim, .87 * edge + .38 * bar);
        #include <opaque_fragment>`);
  };
}

export type ActorWingRenderPlan = Readonly<{ kind: "none" | "functional-wing" | "glide-membrane"; pairCount: 0 | 2 }>;
export type ActorGripRenderPlan = Readonly<{ kind: "none" | "functional-grip"; padCount: 0 | 4 }>;

/** The actor accepts wings only from an explicit canonical appendage projection. */
export function projectActorWingRenderPlan(anatomy?: CardKaiAppearance["anatomy"]): ActorWingRenderPlan {
  const wings = anatomy?.appendages.wings;
  if (wings?.presence !== "functional") return { kind: "none", pairCount: 0 };
  if (wings.function === "powered-lift") return { kind: "functional-wing", pairCount: 2 };
  if (wings.function === "glide") return { kind: "glide-membrane", pairCount: 2 };
  return { kind: "none", pairCount: 0 };
}

/** Functional grip pads are rendered from the same canonical appendage that grants climb. */
export function projectActorGripRenderPlan(anatomy?: CardKaiAppearance["anatomy"]): ActorGripRenderPlan {
  const grip = anatomy?.appendages.grip;
  return grip?.presence === "functional" && grip.kind === "grip" && grip.function === "grip"
    ? { kind: "functional-grip", padCount: 4 }
    : { kind: "none", padCount: 0 };
}

/** The portrait determines the visible silhouette. Keep the original skeleton
 * available to the locomotion and traversal code, including underwater. */
export function projectActorBodyPlan(anatomy?: CardKaiAppearance["anatomy"], fallback: CardKaiAppearance["anatomy"]["body"] = "round") {
  const inherited = anatomy?.body ?? fallback;
  const expression = anatomy?.expression;
  const standing = (expression?.hybrid || anatomy?.locomotion === "biped") ? expression?.portraitBody : undefined;
  const body = standing && expression?.hybrid ? "round" : inherited;
  const gait = anatomy?.locomotion ?? (body === "serpentine" ? "serpentine" : body === "winged" ? "flying" : "quadruped");
  return {body, standing, footRows: companionFootRows(standing ? "biped" : gait)};
}

function identityNumber(value: string, salt: number) {
  let hash = 2166136261 ^ salt;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return (hash >>> 0) / 0xffffffff;
}

// Broad, rounded bases sit inside the skull. Share the tapered ear and
// its inner fold across both sides and every actor with ears.
let earGeometry: THREE.BufferGeometry | undefined;
function creatureEarGeometry() {
  if (earGeometry) return earGeometry;
  const ear=new THREE.SphereGeometry(1, 16, 10);
  const p=ear.getAttribute("position");
  const colors=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const inner=THREE.MathUtils.smoothstep(z, .39, .78);
    p.setXYZ(i,x*.15*(1-.42*y),y*.15,z*.15-.041*inner);
    colors.set([1+inner*.4,1-inner*.54,1-inner*.16],i*3);
  }
  ear.setAttribute("color",new THREE.BufferAttribute(colors,3));
  ear.computeVertexNormals();
  earGeometry=ear;
  return ear;
}

// A single indexed batch for each leg. The curved hock flows into a
// planted heel, three overlapping toes and their recessed underside pads.
// Both shapes are shared across the party, including on cold offline starts.
const paws = new Map<boolean, THREE.BufferGeometry>();
export function creaturePawGeometry(plush = false) {
  const existing = paws.get(plush);
  if (existing) return existing;
  const pieces: THREE.BufferGeometry[] = [];
  const width = plush ? 1 : .81;
  const shade = new THREE.Color();
  function tint(geometry: THREE.BufferGeometry, pad = false) {
    const position = geometry.getAttribute("position");
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      const value = .61 + .43 * THREE.MathUtils.smoothstep(y, -.179, -.091);
      (pad ? shade.setRGB(1.5,.55,.68) : shade.setRGB(value,value,value)).toArray(colors, i*3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors,3));
    pieces.push(geometry);
  }
  // Section radii from sole to thigh, with a rearward bend above the paw.
  const profile = [[0,-.169],[.067,-.163],[.093,-.138],[.1,-.103],[.085,-.072],
    [.071,-.049],[.068,-.016],[.076,.028],[.094,.083],[.106,.132],[.095,.179],[.06,.216],[0,.23]];
  const leg = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r*width,y)), 14);
  const p = leg.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), foot = 1 - THREE.MathUtils.smoothstep(y, -.113, -.023);
    const haunch = THREE.MathUtils.smoothstep(y, .015, .21);
    p.setX(i, p.getX(i) * (1 + haunch*.13));
    p.setZ(i, p.getZ(i)*(1 + .23*foot) + .045*foot - .022*Math.exp(-((y/.067)**2)) - .058*haunch);
  }
  leg.computeVertexNormals();
  tint(leg);
  for (const toe of [-1, 0, 1]) {
    const x = toe * .057 * width, z = (.159 - Math.abs(toe)*.018) * width;
    tint(new THREE.SphereGeometry(1,8,5).scale(.046*width,.046,.058*width).translate(x,-.12,z));
    tint(new THREE.SphereGeometry(1,7,4).scale(.029*width,.012,.035*width).translate(x,-.16,z), true);
  }
  tint(new THREE.SphereGeometry(1,9,5).scale(.061*width,.012,.062*width).translate(0,-.16,.032), true);
  const paw = mergeGeometries(pieces, false);
  pieces.forEach(piece => piece.dispose());
  paws.set(plush,paw);
  return paw;
}

const wingGeometries = new Map<ActorWingRenderPlan["kind"], THREE.BufferGeometry>();

// The shared texture provides grain and relief. Its neutral grey exposure
// must not multiply away the portrait's pigment under the world lights.
export function coatFinish(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <map_fragment>", `
      #ifdef USE_MAP
        diffuseColor.rgb *= .76 + .68 * texture2D(map, vMapUv).rgb;
      #endif`)
    .replace("#include <opaque_fragment>", `
      float rim = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
      outgoingLight += diffuseColor.rgb * (.105 + rim * rim * .35);
      #include <opaque_fragment>`);
}

// The shoulder follows torso motion, including tuck and bank. Seat the
// hinge inside the body even on narrow, long and standing forms.
export function creatureWingSocket(body: CardKaiAppearance["anatomy"]["body"], scale: readonly number[], side: number): [number,number,number] {
  return [side * (body === "serpentine" ? .125 : .21) * scale[0], .09 * scale[1], .026 * scale[2]];
}

// One curved surface per wing, shared by all actors with the same appendage.
// Bone ridges or overlapping flight feathers are baked into the existing batch.
export function wildsCreatureWingGeometry(kind: Exclude<ActorWingRenderPlan["kind"], "none">) {
  const shared = wingGeometries.get(kind);
  if (shared) return shared;
  const geometry = new THREE.PlaneGeometry(1, 1, 24, 8);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const tint = new Float32Array(position.count * 3);
  const powered = kind === "functional-wing";
  for (let index = 0; index < position.count; index++) {
    const span = uv.getX(index), chord = uv.getY(index);
    const scallop = Math.sin(span * Math.PI * (powered ? 6 : 3)) ** 2;
    const width = (.086 + .074 * THREE.MathUtils.smoothstep(span, 0, .22) + .29 * Math.sin(span * Math.PI)) * (1 - span * .94);
    const trailing = width * (1 - (powered ? .18 : .26) * scallop * chord);
    position.setXYZ(index, .87 * span, .13 * Math.sin(Math.PI * span) + .07 * span
      + Math.sin(chord * Math.PI) * trailing * .37 - chord * trailing * (powered ? .87 : .47),
      -.23 * span * span - chord * trailing);
    const shade = .8 + .52 * (1 - chord) - .35 * chord * scallop;
    tint.set([shade, shade, shade], index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  wingGeometries.set(kind, geometry);
  return geometry;
}

// Like the paw and wing templates, these shapes never depend on a card.
// A mesh can unmount without throwing away its shared vertex buffers.
const detailShapes = {
  tail: () => new THREE.CapsuleGeometry(.06, .42, 5, 8),
  fin: () => new THREE.SphereGeometry(.31, 10, 8),
  shell: () => new THREE.SphereGeometry(.28, 12, 9),
  armor: () => new THREE.ConeGeometry(.075, .28, 5),
  segment: () => new THREE.SphereGeometry(.2, 12, 9),
  pad: () => new THREE.SphereGeometry(1, 10, 7),
  horn: () => new THREE.ConeGeometry(.055, .26, 7),
  gem: () => new THREE.OctahedronGeometry(1, 0),
  crest: () => new THREE.OctahedronGeometry(.14, 0)
};
const detailBuffers: Partial<Record<keyof typeof detailShapes, THREE.BufferGeometry>> = {};
export function creatureDetailGeometry(part: keyof typeof detailShapes) {
  return detailBuffers[part] ??= detailShapes[part]();
}

// Per mounted leader, never per Vault. Only the generated meshes and their
// materials live here. Textures, wing/paw templates and gameplay are separate.
type CreatureSurfaces = {
  key: string;
  bodyGeometry: THREE.BufferGeometry;
  armGeometry: THREE.BufferGeometry | null;
  tailGeometry: THREE.BufferGeometry | null;
  faceGeometry: THREE.BufferGeometry;
  faceSurface: ReturnType<typeof createWildsFaceMaterial>;
  torsoMaterial: THREE.MeshStandardMaterial;
  wingMaterial: THREE.MeshStandardMaterial | null;
};

export function disposeSurfaces(model: CreatureSurfaces) {
  model.bodyGeometry.dispose();
  model.armGeometry?.dispose();
  model.tailGeometry?.dispose();
  model.faceGeometry.dispose();
  model.faceSurface.material.dispose();
  model.torsoMaterial.dispose();
  model.wingMaterial?.dispose();
}

export function createCreatureSurfaceWindow() {
  const recent = new Map<string, CreatureSurfaces>();
  return {
    get: (key: string) => recent.get(key),
    // Only committed renders can evict a model still on screen.
    retain(model: CreatureSurfaces) {
      const prior = recent.get(model.key);
      if (prior && prior !== model) disposeSurfaces(prior);
      recent.delete(model.key);
      recent.set(model.key, model);
      if (recent.size > 3) {
        const oldest = recent.values().next().value!;
        recent.delete(oldest.key);
        disposeSurfaces(oldest);
      }
    },
    clear() {
      recent.forEach(disposeSurfaces);
      recent.clear();
    }
  };
}

// Frame callbacks read live gait, expression and battle refs. A HUD update
// with the same actor inputs need not reconcile the rig and its materials.
export const WildsCreatureActor = memo(function WildsCreatureActor({
  fieldExpression, viewer, onCall, injuryCount = 0, leaderId,
  formId,
  familyId,
  primary,
  secondary,
  accent,
  glow,
  identityToken,
  morphology,
  anatomy,
  face,
  cadenceMs,
  contact, attackDrive, reducedMotion,
  pose = "idle",
  locomotion = "ground",
  gait,
  attentionYaw,
  poseRef,
  battleAnchors,
  grounded = false
}: {
  formId: string;
  familyId: string;
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
  identityToken?: string;
  leaderId?: string;
  morphology?: { head: number; torso: number; limb: number; symmetry: number };
  anatomy?: CardKaiAppearance["anatomy"];
  face?: CardKaiAppearance["face"];
  cadenceMs?: number;
  contact?: CombatContact;
  attackDrive?: number;
  reducedMotion?: boolean;
  pose?: WildsCreaturePose;
  poseRef?: RefObject<WildsCreaturePose | null>;
  battleAnchors?: { strike: RefObject<THREE.Group | null>; target: RefObject<THREE.Group | null>; attack: RefObject<WildsBattleAttackPose | null> };
  locomotion?: WildsCreatureLocomotion;
  gait?: RefObject<WildsCompanionGait>;
  attentionYaw?: RefObject<number>;
  onCall?: CallPose;
  viewer?: RefObject<import("../wardrobe/face-direction").Gaze|null>;
  fieldExpression?: import("./WildsFieldCompanion").FieldExpression;
  injuryCount?: number;
  grounded?: boolean;
}) {
  const readability = useWildsReadability();
  const grainTexture=useWildsNaturalTexture("skin");
  const scaled = anatomy?.surface === "scale" || anatomy?.surface === "shell";
  const detailedTexture = useWildsCharacterTexture(anatomy?.surface === "energy" ? null : scaled ? "scales" : "fur");
  const skinTexture = detailedTexture ?? grainTexture;
  const skinRoughness = scaled ? .54 : anatomy?.surface === "energy" ? .58 : .79;
  const skinRelief = detailedTexture ? (scaled ? .011 : .004) : 0;
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const bodyMotion = useRef<THREE.Group>(null);
  const limbs = useRef<THREE.Group>(null);
  const wings = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Group>(null);
  const form = creatureForm(formId) ?? creatureForm(`${familyId}-1`);
  const {body, standing, footRows} = projectActorBodyPlan(anatomy, form?.anatomy.body);
  const upright = !!standing;
  // Keep the inherited skeleton for runners and flyers. Their portrait still
  // supplies the same eye sockets, muzzle, coat, paws and plume as the card.
  const plush = anatomy?.expression?.portraitBody?.build === "plush";
  const tuckedFeet = anatomy?.locomotion === "flying" && !!anatomy.expression?.portraitBody && !upright;
  const legged = footRows.length > 0;
  const stanceZ = upright ? .065 : .2;
  const detail = anatomy?.detail ?? form?.anatomy.detail ?? "ears";
  const expression = anatomy?.expression;
  const iris = expression?.iris ?? glow;
  const auraKind = expression?.aura ?? form?.anatomy.aura ?? "prism";
  const intensity = expression?.intensity ?? .78;
  const wingPlan = projectActorWingRenderPlan(anatomy);
  const wingGeometry = wingPlan.kind === "none" ? null : wildsCreatureWingGeometry(wingPlan.kind);
  const gripPlan = projectActorGripRenderPlan(anatomy);
  const hasFins = anatomy ? anatomy.appendages.fins.presence === "functional" : false;
  const hasFrills = anatomy ? anatomy.appendages.frills.presence === "functional" : false;
  const hasVoltrayCrown = familyId === "voltray" && !hasFrills && !anatomy;
  const hasEars = anatomy ? anatomy.appendages.ears.presence === "functional" : detail === "ears" || familyId === "mintcub";
  const hasHorns = anatomy ? anatomy.appendages.horns.presence === "functional" : detail === "horns" || familyId === "titanseal";
  const hasTail = anatomy ? anatomy.appendages.tail.presence === "functional" : detail === "tail" || body === "long" || familyId === "ledgerfox";
  const hasCrest = anatomy ? anatomy.appendages.crest.presence === "functional" : detail === "crest";
  const hasShell = anatomy ? anatomy.surface === "shell" : detail === "shell" || body === "armored";
  const identity = useMemo(() => {
    const token = identityToken ?? formId;
    return {
      width: morphology?.torso ?? 0.9 + identityNumber(token, 11) * 0.32,
      height: morphology?.limb ?? 0.88 + identityNumber(token, 17) * 0.3,
      head: morphology?.head ?? 0.88 + identityNumber(token, 23) * 0.24,
      marking: identityNumber(token, 31),
      asymmetry: morphology?.symmetry ?? identityNumber(token, 37) * 0.18
    };
  }, [formId, identityToken, morphology?.head, morphology?.limb, morphology?.symmetry, morphology?.torso]);
  // Projections are copied when world state changes. Reuse the mesh while the
  // sealed facial traits remain identical instead of uploading it every update.
  const hasSealedFace = Boolean(face);
  const fallbackFace = useMemo(() => hasSealedFace ? null : fallbackWildsCreatureFace(identityToken ?? formId, familyId), [hasSealedFace, identityToken, formId, familyId]);
  const traits = face ?? fallbackFace!;
  const portrait = expression?.portraitFace;
  const faceTraits = useMemo(() => ({
    geometry: { head: traits.geometry.head, cheek: portrait?.cheek ?? traits.geometry.cheek, forehead: traits.geometry.forehead,
      jaw: traits.geometry.jaw, muzzle: portrait?.muzzle ?? traits.geometry.muzzle, eyeSize: portrait?.eyeSize ?? traits.geometry.eyeSize,
      eyeSpacing: portrait?.eyeSpacing ?? traits.geometry.eyeSpacing, eyeHeight: traits.geometry.eyeHeight, eyeTilt: portrait?.eyeTilt ?? traits.geometry.eyeTilt,
      pupil: portrait?.pupil ?? traits.geometry.pupil, brow: traits.geometry.brow, highlight: portrait?.highlight ?? traits.geometry.highlight, signature: traits.geometry.signature },
    irisScale: portrait?.irisScale, blush: portrait?.blush, catchlights: portrait?.catchlights,
    eye: portrait?.pupil === "round" ? "round" as const : traits.eye,
    hybrid: expression?.hybrid, portraitSmile: portrait?.mouth === "smile", mouth: traits.mouth, blinkMs: traits.blinkMs
  }), [expression?.hybrid, portrait?.cheek, portrait?.muzzle, portrait?.eyeSpacing, portrait?.mouth, portrait?.irisScale, portrait?.pupil, portrait?.eyeSize, portrait?.eyeTilt, portrait?.highlight, portrait?.blush, portrait?.catchlights, traits.geometry.head, traits.geometry.cheek, traits.geometry.forehead, traits.geometry.jaw,
    traits.geometry.muzzle, traits.geometry.eyeSize, traits.geometry.eyeSpacing, traits.geometry.eyeHeight,
    traits.geometry.eyeTilt, traits.geometry.pupil, traits.geometry.brow, traits.geometry.highlight, traits.geometry.signature,
    traits.eye, traits.mouth, traits.blinkMs]);
  const { pattern, topology, density, asymmetry, build, shoulder, hip, paw, chest, limb, tail: tailMark, eye, cheek, forehead } = anatomy?.coat ?? {};
  const {placement, motif, density: inkDensity, topology: inkTopology} = anatomy?.coat?.discovery ?? {};
  const markings = useMemo(() => topology && pattern !== undefined ? {
    discovery: placement ? {placement, motif: motif!, density: inkDensity!, topology: inkTopology!} : undefined,
    pattern, topology, density: density!, asymmetry: asymmetry!, build: build!, shoulder: shoulder!, hip: hip!,
    paw: paw!, chest: !!chest, limb: !!limb, tail: !!tailMark, eye: !!eye, cheek: !!cheek, forehead: !!forehead
  } : undefined, [placement, motif, inkDensity, inkTopology, pattern, topology, density, asymmetry, build, shoulder, hip, paw, chest, limb, tailMark, eye, cheek, forehead]);
  const forepaw=upright || (!!onCall && footRows.length===1 && !hasFins);
  const pawWidth = (upright ? 1.12 : 1) * (1 + ((markings?.paw ?? 1) - 1) * .6) * (expression?.paw ?? 1);
  const reuse = leaderId !== undefined;
  const recent = useMemo(() => reuse ? createCreatureSurfaceWindow() : null, [reuse]);
  const model = useMemo(() => {
    // Use the actual render inputs. An evolution, new markings or a changed
    // surface on the same card must never resurrect an older appearance.
    const key = recent ? JSON.stringify([body, markings, primary, secondary, accent, glow, iris,
      anatomy?.surface, upright, forepaw, hasTail, plush, faceTraits, identityToken ?? formId,
      !!viewer, wingPlan.kind, skinTexture?.uuid, detailedTexture?.uuid, placement, limb, tailMark,
      forehead, chest, topology, density]) : "";
    const prior = recent?.get(key);
    if (prior) return prior;
    const bodyGeometry = createWildsCreatureBody(body, markings, threeCreatureColor(primary),
      threeCreatureColor(secondary), threeCreatureColor(accent), anatomy?.surface, upright);
    const armGeometry = forepaw ? createPortraitArm(threeCreatureColor(primary), threeCreatureColor(secondary),
      limb ? threeCreatureColor(glow) : undefined) : null;
    const tailGeometry = hasTail && (upright || plush) ? createPortraitTail(threeCreatureColor(primary),
      threeCreatureColor(accent), tailMark ? threeCreatureColor(glow) : undefined) : null;
    const faceGeometry = createWildsCreatureFace(faceTraits, threeCreatureColor(primary), threeCreatureColor(accent),
      threeCreatureColor(iris), identityToken ?? formId, markings, anatomy?.surface, !!viewer);
    const faceSurface = createWildsFaceMaterial(skinTexture, skinRoughness, skinRelief * .55, !!viewer, true);
    if (forehead && topology) projectPortraitMark(faceSurface.material, topology, threeCreatureColor(glow), "forehead", density);
    let wingMaterial: THREE.MeshStandardMaterial | null = null;
    if (wingGeometry) {
      wingMaterial = new THREE.MeshStandardMaterial({
        side: THREE.DoubleSide, vertexColors: true, map: skinTexture, color: threeCreatureColor(secondary),
        roughness: wingPlan.kind === "glide-membrane" ? .48 : .74
      });
      const trim = new THREE.Color(threeCreatureColor(placement?.includes("wings") ? accent : glow));
      wingMaterial.onBeforeCompile = wingFinish(trim);
    }
    const torsoMaterial = new THREE.MeshStandardMaterial({vertexColors:true, map:skinTexture, bumpMap:detailedTexture,
      bumpScale:skinRelief, roughness:skinRoughness});
    torsoMaterial.onBeforeCompile = coatFinish;
    if (chest && topology) projectPortraitMark(torsoMaterial, topology, threeCreatureColor(glow), "chest", density);
    return {key, bodyGeometry, armGeometry, tailGeometry, faceGeometry, faceSurface, torsoMaterial, wingMaterial};
  }, [recent, body, markings, primary, secondary, accent, glow, iris, anatomy?.surface, upright, forepaw, hasTail,
    plush, faceTraits, identityToken, formId, viewer, wingPlan.kind, wingGeometry, skinTexture, detailedTexture,
    skinRoughness, skinRelief, placement, limb, tailMark, forehead, chest, topology, density]);
  useEffect(() => () => recent?.clear(), [recent]);
  useEffect(() => {
    if (recent) recent.retain(model);
    else return () => disposeSurfaces(model);
  }, [recent, model]);
  const {bodyGeometry, armGeometry, tailGeometry, faceGeometry, faceSurface, torsoMaterial, wingMaterial} = model;
  const strikeZ = useMemo(() => {
    if (!battleAnchors) return 0;
    if (!faceGeometry.boundingBox) faceGeometry.computeBoundingBox();
    return faceGeometry.boundingBox?.max.z ?? .22;
  }, [battleAnchors, faceGeometry]);
  const blinkProfile = useMemo(() => projectWildsBlinkProfile(identityToken ?? formId, faceTraits.blinkMs), [identityToken, formId, faceTraits.blinkMs]);
  const faceMesh = useRef<THREE.Mesh>(null);
  const locomotionFrame = useRef<MutableWildsCreatureLocomotionFrame>({ rootY: 0, rootPitch: 0, rootRoll: 0, limbPitch: 0, wingAngle: 0 });

  const acceptedPose = useRef<{ pose: WildsCreaturePose; locomotion: WildsCreatureLocomotion; grounded: boolean; height: number } | null>(null);
  const groundFlightActive = useRef(false);
  const walking = useRef({ distance: 0, sourceDistance: 0, weight: 0 });
  const combat = useMemo(() => ({ ...createCombatPose(), identityToken, leaderId }), [identityToken, leaderId]);
  const swimPhase = useRef(0);
  const swimTrim = useRef(0);
  const fins = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Mesh>(null);
  const ear = useRef<THREE.Mesh>(null);
  const raisedPaw=useRef<THREE.Mesh>(null);
  const handset=useRef<THREE.Group>(null);
  const hold=useRef(0);
  const headY = upright ? .49 + (standing.headToBody - 1) * .09 : plush ? .35 : .31;
  const headZ = upright ? .156 : body === "long" ? .365 : .27;
  const footStep = useRef({ z: 0, lift: 0 });
  const viewPoint = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => {
    if (leaderId === undefined) return;
    acceptedPose.current = null;
    groundFlightActive.current = false;
    walking.current = { distance: 0, sourceDistance: 0, weight: 0 };
    swimPhase.current = swimTrim.current = hold.current = 0;
  }, [leaderId]);
  useFrame(({ camera }, delta) => {
    if (!root.current) return;
    // Only background walkers may skip bone writes. Keep navigation,
    // voice, pose requests, combat anchors and the active card live.
    if (grounded && gait && camera && !battleAnchors && !fieldExpression && !poseRef && !viewer && !onCall) {
      root.current.getWorldPosition(viewPoint);
      if (viewPoint.distanceToSquared(camera.position) > 144) {
        viewPoint.project(camera);
        if (Math.abs(viewPoint.x) > 1.65 || Math.abs(viewPoint.y) > 1.65 || viewPoint.z > 1.05) {
          writeWildsCompanionAnimation(walking.current, gait.current, delta);
          return;
        }
      }
    }
    const framePose = poseRef?.current ?? pose;
    const strike = battleAnchors?.attack.current;
    writeWildsCompanionAnimation(walking.current, gait?.current ?? null, delta);
    const now = performance.now();
    const time = now / 1_000;
    const speaking = fieldExpression && now < fieldExpression.end && (framePose === "curious" || framePose === "brace" || framePose === "weakened") ? fieldExpression : null;
    const emphasis = speaking ? Math.sin(Math.PI * Math.min(1,(now-speaking.start)/730)) * readability.motionScale : 0;
    const call=viewer && fieldExpression?.call;
    faceSurface.speech.value = (call?.mouth ?? speaking?.mouth ?? 0)*readability.motionScale;
    if (call) faceSurface.expression?.value.set(call.spread*readability.motionScale,Math.max(call.brow,fieldExpression?.listening?.brow ?? 0)*readability.motionScale);
    faceSurface.blink.value = sampleWildsBlink(blinkProfile, now, false, readability.motionScale);
    // As the leader turns back from the familiar spot, soften the eyes
    // and dip the head once. Ignore audio-buffer extensions to the caption.
    const elapsed = speaking?.recognition ? now-speaking.start : 0;
    const nod = speaking?.recognition && elapsed>1490 && elapsed<2250
      ? Math.sin(Math.PI*(elapsed-1490)/760)**2 * speaking.recognition * readability.motionScale : 0;
    // A quick, quiet response to an accepted bond or a familiar place.
    // Use the existing expression clock. Never move the collision body.
    const recognition = !call && speaking?.recognition && elapsed>0 && elapsed<600
      ? emphasis * speaking.recognition * (1-elapsed/600) : 0;
    if (nod) faceSurface.blink.value = Math.max(faceSurface.blink.value, nod*.74);
    // Pose refs are authoritative during active work/battle, without React updates.
    if (faceMesh.current) faceMesh.current.scale.y = framePose === "weakened" ? .86 : framePose === "attack" ? .94 : 1;
    const cadence = cadenceMs ? Math.max(0.7, Math.min(3.4, 3_000 / cadenceMs)) : 2.1;
    const motion = reducedMotion ? 0 : readability.motionScale;
    const cycle = time * cadence + identity.marking * 4;
    const inhale = Math.sin(cycle);
    const breath = inhale * .025 * motion * (expression?.breath ?? 1);
    const attack = framePose === "attack";
    const drive = attackDrive ?? (attack ? strike ? Math.max(-1, Math.min(1, -strike.head * 3 + strike.tuck)) : .66 : 0);
    if (drive || contact || combat.active || combat.hit || combat.last || framePose === "impact") {
      writeCombatPose(combat, delta, drive, framePose === "impact", contact, motion);
    }
    const work = framePose === "work";
    // Snapshot-driven stop/start must not flip a winged creature between air and ground every frame.
    const movingWeight = walking.current.weight;
    if (movingWeight > .35) groundFlightActive.current = true;
    else if (movingWeight < .08) groundFlightActive.current = false;
    const motionMode = locomotion === "ground" && anatomy?.locomotion === "flying" && wingPlan.pairCount > 0 && groundFlightActive.current ? "air" : locomotion;
    const frame = writeWildsCreatureLocomotionFrame(locomotionFrame.current, motionMode, time, motion, identity.marking, framePose);
    const swimming = motionMode === "swim";
    // Only a free forelimb can carry a phone on the move. A four-footed
    // companion plants the other three feet first and tucks it away to walk.
    const farewell=onCall && onCall!==true && motion ? callMotion(onCall,now,true) : null;
    const canHold=(onCall===true || (farewell && hold.current>0 && farewell.lift>0)) && motionMode==="ground" && !strike && (framePose==="curious" || framePose==="idle") &&
      (forepaw || (footRows.length===2 && movingWeight<.08));
    if (canHold || hold.current) {
      const lift=!canHold ? 0 : farewell ? Math.min(hold.current,farewell.lift) :
        motion ? THREE.MathUtils.damp(hold.current,1,12,Math.min(delta,.05)) : 1;
      hold.current=lift;
      if (handset.current) {
        handset.current.visible=lift>.25;
        handset.current.rotation.x=(forepaw?.87:.48)-(farewell?.tap ?? 0)*.15;
      }
      if (raisedPaw.current) {
        if (!upright) {
          raisedPaw.current.position.x=bodyScale[0]*(.13+.225*lift);
          raisedPaw.current.position.y=.045+.045*lift;
          raisedPaw.current.position.z=.08+.13*lift;
        }
        raisedPaw.current.rotation.set(-.18-lift*(1.28+breath),-.23*lift,
          (standing?.posture==="cuddly" ? .42 : .23)*(1-lift));
      }
    }
    swimTrim.current = motion ? THREE.MathUtils.damp(swimTrim.current, Number(swimming), 10, Math.min(.05, delta)) : Number(swimming);
    const trim = swimming ? swimTrim.current : 0;
    // Blend out display gestures as soon as movement, work or combat takes over.
    const resting = expression && motionMode === "ground" && !strike && (framePose === "idle" || framePose === "curious")
      ? (1 - movingWeight) * motion : 0;
    const warmth=resting*(fieldExpression?.settle??0);
    const weather = motion && (framePose === "curious" || framePose === "idle") && !strike && motionMode === "ground" ? fieldExpression?.weather : undefined;
    if (weather) faceSurface.blink.value = Math.max(faceSurface.blink.value, weather.squint);
    const cue = speaking?.cue;
    // A carried phone, fatigue, injuries, and locomotion take priority. Drop
    // an interrupted gesture instead of replaying it when the player stops.
    if (cue && (!resting || onCall || call || injuryCount || movingWeight>.35 || now-cue.started>=1350)) {
      speaking.cue=undefined;
    }
    const response=speaking?.cue;
    const gesture=response && expression ? gestureForCue(response,expression) : undefined;
    const accentMotion=response && expression
      ? sampleCreatureCue(response,now,expression,cadenceMs ?? 1400)*resting*(response.kind==="attention"?.36:1)
      : 0;
    const flourish=response?.kind==="celebration" ? expression?.celebration : undefined;
    if (ear.current) ear.current.rotation.z = .36 - recognition * .16 - (gesture === "ear-flick" ? accentMotion * .42 : 0);
    const swimEffort = swimming ? .2 + .8 * movingWeight : 0;
    if (swimming) swimPhase.current = (swimPhase.current + Math.min(delta, .05) * (2.3 + swimEffort * 5.5)) % (2 * Math.PI);
    const paddle = swimming ? Math.sin(swimPhase.current + identity.marking * 3) * swimEffort * motion : 0;
    if (swimming) {
      frame.rootPitch = trim * (body === 'long' || body === 'serpentine' ? .14 : .52) + paddle * .12;
      frame.rootRoll = paddle * .07;
      frame.limbPitch = legged ? .38 * trim + paddle * .16 : 0;
    }
    const hop = gesture === "tiny-hop" ? accentMotion * .085 : 0;
    const rootY = hop + (grounded && motionMode === "ground" ? (legged ? .48 * identity.height : body === "serpentine" ? .56 : .4 * identity.height * .9) : frame.rootY);
    const previous = acceptedPose.current;
    const changed = !previous || previous.pose !== framePose || previous.locomotion !== motionMode || previous.grounded !== grounded || previous.height !== identity.height;
    // Show accepted battle/locomotion state immediately; the continuing breath,
    // impact, swimming and wing animation retains its original cadence.
    const blend = changed ? 1 : 1 - Math.exp(-18 * Math.min(.1, delta));
    root.current.position.y += (rootY - root.current.position.y) * blend;
    root.current.rotation.x += (frame.rootPitch - root.current.rotation.x) * blend;
    root.current.rotation.z += (frame.rootRoll - root.current.rotation.z) * blend;
    if (changed) acceptedPose.current = { pose: framePose, locomotion: motionMode, grounded, height: identity.height };
    root.current.scale.setScalar(framePose === "capture" ? 0.9 + Math.sin(time * 5) * 0.035 * motion : 1);
    const groundedGait = motionMode === "ground" && gait ? movingWeight * motion : 0;
    const stepPhase = walking.current.distance * Math.PI * 2 / .65;
    // Evaluate one diagonal pair once per frame. Paws and their pads
    // share the same step. The opposite diagonal is half a cycle away.
    const stepSide = groundedGait && legged ? Math.sin(stepPhase) * groundedGait : 0;
    const stride = groundedGait && legged
      ? companionFootStep(walking.current.distance, 1, 1, true, footStep.current).z * groundedGait
        * (.88 + .22 * movingWeight) * (expression?.stride ?? 1) : 0;
    const support = groundedGait && legged ? Math.cos(stepPhase * 2) * groundedGait : 0;
    if (bodyMotion.current) {
      const wave = !legged && groundedGait ? Math.sin(walking.current.distance * 7) * .10 * groundedGait : 0;
      // Shift weight above the supporting feet while the ground anchor stays put.
      bodyMotion.current.position.x = stepSide * .021 + resting * (expression?.balance ?? 0) * .22;
      bodyMotion.current.position.y = -warmth * .024 -support * .024 - (framePose === "coil" ? .076 : framePose === "brace" ? .032 : 0) * motion;
      bodyMotion.current.rotation.x = -groundedGait * .052 + support * .043;
      bodyMotion.current.rotation.y = wave * 1.8 + paddle * (hasTail ? .24 : .07) + (flourish==="spin" ? .68*accentMotion : 0);
      bodyMotion.current.rotation.z = identity.asymmetry * .08 - stepSide * .067 + resting * inhale * (expression?.sway ?? 0);
      bodyMotion.current.rotation.x += combat.chest.angle;
      bodyMotion.current.rotation.y += combat.twist + stepSide * (standing ? .104 : .046);
      bodyMotion.current.rotation.z += combat.bank.angle;
      bodyMotion.current.scale.set(1 + trim * .025, 1 - trim * .12, 1 + trim * .14);
      if (weather) bodyMotion.current.rotation.z += weather.lean - weather.shake * .35;
      if (strike) {
        bodyMotion.current.position.y -= strike.tuck * .13 * motion;
        bodyMotion.current.rotation.z += strike.bank * motion;
      }
    }
    if (head.current) {
      const previousYaw=head.current.rotation.y;
      head.current.rotation.x = attack ? strike ? strike.head * motion : -.22 : work ? -.14 + Math.sin(time * 4.2) * .08 * motion : framePose === "weakened" ? 0.16
        : framePose === "coil" ? .23 * motion : framePose === "brace" ? -.16 * motion : Math.sin(time * 0.9) * 0.045 * motion - support * .035;
      head.current.rotation.x += combat.head.angle - frame.rootPitch * trim * .64;
      head.current.rotation.x += .16*nod - .18*recognition + warmth*(.11+.027*inhale);
      const attention = Math.max(-.85, Math.min(.85, attentionYaw?.current ?? 0));
      head.current.rotation.y = attention || (framePose === "curious" ? Math.sin(time * 1.4) * 0.18 * motion : 0);
      head.current.rotation.z = combat.bank.angle * .59 + resting * (expression?.tilt ?? 0) + .21*recognition + emphasis * (speaking?.tone === "wonder" ? .16 : .045);
      if (weather) {
        head.current.rotation.x += weather.pitch;
        head.current.rotation.y += weather.shake;
        head.current.rotation.z -= weather.lean * .6;
      }
      if (speaking) head.current.rotation.x += emphasis * (speaking.tone === "alert" ? -.15 : .08) + faceSurface.speech.value * .04;
      if (injuryCount && framePose === "curious") {
        head.current.rotation.x += Math.min(.13,injuryCount*.04) + .025*support;
        if (bodyMotion.current) bodyMotion.current.rotation.z += .035*groundedGait*(1 + stepSide);
      }
      if (expression) {
        head.current.rotation.x += resting * expression.pitch + (gesture === "proud-nod" ? .17 * accentMotion : 0);
        if (!attention) head.current.rotation.y += resting * (expression.gaze + inhale * expression.scan);
        if (framePose === "brace") head.current.rotation.x += expression.brace * motion;
      }
      // Blend attention back into the creature's idle scan without a head snap.
      if (gait && attentionYaw && motion && motionMode==="ground" && framePose==="curious" && !strike && !onCall) {
        head.current.rotation.y=THREE.MathUtils.damp(previousYaw,head.current.rotation.y,14,Math.min(.1,delta));
      }
      if (hold.current) {
        const attention=hold.current*(.78+inhale*.08*motion);
        head.current.rotation.x=THREE.MathUtils.lerp(head.current.rotation.x,upright?.23:.38,attention);
        head.current.rotation.y=THREE.MathUtils.lerp(head.current.rotation.y,upright?.39:.48,attention);
      }
      if (farewell && !strike && (framePose==="curious" || framePose==="idle")) {
        head.current.rotation.x+=farewell.nod*.27;
        head.current.rotation.z-=farewell.nod*.09;
        faceSurface.blink.value=Math.max(faceSurface.blink.value,Math.pow(farewell.nod,7)*.85);
      }
      if (call) {
        // Slower than the jaw. Follow stressed syllables and lift the
        // chin at the audible end of a question while retaining eye contact.
        head.current.rotation.x+=(.085*call.accent-.115*call.lift+(fieldExpression?.listening?.nod ?? 0))*motion;
        head.current.rotation.z+=((identity.marking>.5 ? 1 : -1)*call.lift*.105+(fieldExpression?.listening?.incline ?? 0))*motion;
        faceSurface.blink.value=Math.max(faceSurface.blink.value,Math.max(0,-call.lift)*.19*motion);
      }
      if (viewer?.current) {
        head.current.rotation.x += viewer.current.y * .24 * motion;
        head.current.rotation.z -= viewer.current.tilt * .4 * motion;
      }
      head.current.position.y = headY + (expression?.neck ?? 0) + breath - support * .015 - .10 * trim;
      head.current.position.z = headZ + .11 * trim;
    }
    if (limbs.current) {
      limbs.current.rotation.y = -combat.twist * .65;
      limbs.current.rotation.x = strike ? -.55 * strike.tuck * motion : grounded && motionMode === "ground" ? 0 : frame.limbPitch;
      limbs.current.rotation.x += combat.limbs.angle;
      const pawHeight = motionMode === "ground" && !strike && !onCall && (framePose === "idle" || framePose === "curious")
        ? gait?.current?.pawHeight : undefined;
      if ((grounded || gait) && (motionMode === "ground" || swimming)) for (const limb of limbs.current.children) {
        if (!limb.userData.walkFoot) continue;
        const {side, front, pad} = limb.userData;
        const diagonal = side * front;
        const lift = Math.max(0, stepSide * diagonal) * .075;
        const wave = gesture === "paw-wave" && side === 1 && front === 1 ? accentMotion : 0;
        limb.position.z = front * (pad ? .2 : stanceZ) + wave * .12 + stride * diagonal - trim * .06 + paddle * side * front * .075;
        limb.position.y = (pad ? -.43 : -.3) * identity.height + wave * .19 + lift + trim * .075;
        if (pawHeight) limb.position.y += pawHeight(limb.position.x, limb.position.z);
        limb.rotation.x = (pad ? 0 : front * .14 * groundedGait) - wave * 1.6 - lift * 2.4 + paddle * .52 * side * front;
        limb.rotation.z = pad ? 0 : side * (-.05 - trim * .26);
        if (!forepaw && hold.current && front===1 && side===1) {
          const t=hold.current;
          limb.rotation.x=THREE.MathUtils.lerp(limb.rotation.x,pad ? 0 : -1.34,t);
          limb.position.y=THREE.MathUtils.lerp(limb.position.y,(pad ? -.176 : -.113)*identity.height,t);
          limb.position.z=THREE.MathUtils.lerp(limb.position.z,.2+(pad?.31:.16)*identity.height,t);
        }
      }
    }
    if (fins.current) for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1, fin = fins.current.children[i];
      if (!fin) continue;
      fin.rotation.set(trim * .37 + paddle * side * .43, trim * side * -.32, side * (-.85 - trim * .39) + paddle * .28);
    }
    if (tail.current) {
      tail.current.position.z = (tailGeometry ? -.21 : -.33) - trim * .13;
      // Counterbalance the hips with a slight phase lag on each step.
      const balance = groundedGait ? Math.sin(stepPhase - .55) * groundedGait : 0;
      tail.current.rotation.set(.15 - trim * .38 + breath * 1.4, paddle * -.68 - balance * .28 - combat.twist * .76, (tailGeometry ? .32 : -.68) + trim * .44 + balance * .12 + (gesture === "tail-heart" ? accentMotion * .72 : 0));
    }
    if (wings.current) {
      const lift = motionMode === "air" && wingPlan.kind === "glide-membrane"
        ? .12 + Math.sin(time * 1.35 + identity.marking) * .07 * motion
        : frame.wingAngle;
      const angle = lift + (flourish==="flutter" ? Math.sin(time*19)*accentMotion*.28 : 0) + (strike?.wings ?? 0) * motion + (gesture === "wing-bow" ? accentMotion * .38 : 0);
      const sweep = motionMode === "air" ? movingWeight * .21 * motion : 0;
      wings.current.children[0]!.rotation.y = -sweep;
      wings.current.children[1]!.rotation.y = sweep;
      wings.current.children[0]!.rotation.z = -.55 + angle;
      wings.current.children[1]!.rotation.z = .55 - angle;
    }
    if (aura.current) {
      aura.current.visible = !viewer && (!swimming || framePose === 'capture');
      const celebrating = framePose === "capture";
      const celebration = celebrating ? expression?.celebration : undefined;
      aura.current.rotation.y = (expression?.phase ?? 0) + time * (celebration === "spin" ? 3.5 : celebrating ? 2.4 : .7) * motion;
      if (!celebrating) aura.current.scale.setScalar(flourish==="glow" ? 1+.28*accentMotion : 1);
      if (celebrating || changed) {
        aura.current.position.y = (legged ? -.448 * identity.height : tuckedFeet ? -.47 * identity.height : -.35) + (celebration === "leap" ? .12 * (1 + inhale) * motion : 0);
        aura.current.rotation.x = (celebration === "bow" ? .22 : celebration === "flutter" ? .17 * inhale : 0) * motion;
        aura.current.scale.setScalar(celebration === "glow" ? 1 + .12 * inhale * motion : 1);
      }
    }
  }, battleAnchors ? -.16 : 0);

  const bodyScale: [number, number, number] = body === "long" || body === "serpentine"
    ? [identity.width * 0.78, identity.height * 0.72, 1.32]
    : body === "winged"
      ? [identity.width * 0.88, identity.height * 0.9, 0.82]
      : body === "armored"
        ? [identity.width * 1.08, identity.height * 0.9, 1]
        : [identity.width, identity.height, 0.94];
  if (standing) {
    bodyScale[0] *= .83 + (standing.torso - 1) * .12;
    bodyScale[2] *= .94;
  }
  bodyScale[2] *= expression?.trunk ?? 1;
  const bodyColorFloor = pose === "capture" ? 0.2 : 0.11;
  const readableBodyColorFloor = Math.max(bodyColorFloor, readability.actorEmissive);
  const renderedPrimary = threeCreatureColor(primary);
  const renderedSecondary = threeCreatureColor(secondary);
  const renderedAccent = threeCreatureColor(accent);
  const renderedGlow = threeCreatureColor(glow);
  const sparkRadius = .022 + intensity * .025 + identity.marking * .008;

  return (
    <group name={`wilds-creature-${familyId}`} ref={root}>
      <group ref={bodyMotion} name="wilds-creature-body" rotation={[0, 0, identity.asymmetry * 0.08]}>
        {battleAnchors ? <group ref={battleAnchors.target} position={[0, .06, (body === "serpentine" ? .25 : .4) * bodyScale[2]]} /> : null}
        <mesh castShadow scale={bodyScale}>
          <primitive object={bodyGeometry} attach="geometry" />
          <primitive object={torsoMaterial} attach="material" emissive={renderedPrimary} emissiveIntensity={readableBodyColorFloor} />
        </mesh>
        {wingGeometry && wingMaterial ? <group name={wingPlan.kind} ref={wings}>{[-1, 1].map((side) => (
          <mesh castShadow key={side} position={creatureWingSocket(body,bodyScale,side)} rotation={[.15, 0, side * .55]} scale={[side * (expression?.wings ?? 1), 1, 1]}>
            <primitive object={wingGeometry} attach="geometry" />
            <primitive object={wingMaterial} attach="material" />
          </mesh>
        ))}</group> : null}
        {armGeometry && (upright ? [-1, 1] : [1]).map(side => (
          <mesh key={side} ref={side===1 ? raisedPaw : undefined} name="portrait-forepaw" castShadow geometry={armGeometry}
            position={upright ? [side * bodyScale[0] * .36, .13, .13] : [.13,.045,.08]} rotation={[-.18, 0, side * (standing?.posture === "cuddly" ? .42 : .23)]}
            scale={[1, .8 + (standing?.limb ?? 1) * .2, 1]}>
            <meshStandardMaterial onBeforeCompile={coatFinish} vertexColors map={skinTexture} roughness={skinRoughness} />
            {onCall && side===1 && <group ref={handset} visible={false} position={[0,-.32,.113]} rotation={[.87,-2.68,0,"XYZ"]} scale={1.14}><CallHandset/></group>}
          </mesh>
        ))}
        {hasTail && <mesh name="balance-tail" ref={tail} scale={[1, expression?.tail ?? 1, 1]} castShadow
          position={tailGeometry ? [.12, -.04, -.21] : [.22, .03, -.33]}>
          {tailGeometry ? <primitive object={tailGeometry} attach="geometry"/> : <primitive object={creatureDetailGeometry("tail")} attach="geometry" />}
          <meshStandardMaterial onBeforeCompile={coatFinish} map={skinTexture} vertexColors={!!tailGeometry} color={tailGeometry ? "#ffffff" : tailMark || placement?.includes("tail") ? renderedAccent : renderedSecondary} roughness={.72}/>
        </mesh>}
        {hasFins ? <group ref={fins}>{[-1, 1].map((side) => <mesh castShadow key={`fin-${side}`} name="fin" position={[side * bodyScale[0] * .34, .04, -.12]} rotation={[0, 0, side * -0.85]} scale={[0.22, 0.42, 0.12]}><primitive object={creatureDetailGeometry("fin")} attach="geometry" /><meshStandardMaterial map={skinTexture} color={renderedSecondary} roughness={0.48} /></mesh>)}</group> : null}
        {hasShell ? <mesh castShadow position={[0, .07, -.4 * bodyScale[2] + .03]} scale={[1.05, 0.82, 0.36]}><primitive object={creatureDetailGeometry("shell")} attach="geometry" /><meshStandardMaterial map={skinTexture} color={renderedSecondary} roughness={0.8} /></mesh> : null}
        {body === "armored" ? [-0.22, 0, 0.22].map((x) => <mesh castShadow key={x} position={[x, 0.31, -0.06]} rotation={[0, 0, x * 0.6]}><primitive object={creatureDetailGeometry("armor")} attach="geometry" /><meshStandardMaterial color={renderedAccent} roughness={0.46} /></mesh>) : null}
        {body === "serpentine" ? [0, 1, 2].map((index) => <mesh castShadow key={index} position={[0.12 + index * 0.15, -0.12 - index * 0.055, -0.3 - index * 0.18]} rotation={[0.5, 0, -0.5]} scale={1 - index * 0.14}><primitive object={creatureDetailGeometry("segment")} attach="geometry" /><meshStandardMaterial map={skinTexture} color={renderedPrimary} roughness={0.62} /></mesh>) : null}
      </group>

      <group name="wilds-creature-limbs" ref={limbs}>
        {tuckedFeet && [-1,1].map(side => (
          <mesh key={side} name="tucked-foot" castShadow position={[side * bodyScale[0] * .16,-.298 * bodyScale[1],-.063]}
            rotation={[.35, side*.18, side*.17]} scale={[pawWidth*.84,.81,pawWidth*.82]}>
            <primitive object={creaturePawGeometry(plush)} attach="geometry" />
            <meshStandardMaterial onBeforeCompile={coatFinish} vertexColors map={skinTexture} color={renderedSecondary} roughness={skinRoughness} />
          </mesh>
        ))}
        {legged ? [-1, 1].flatMap((side) => footRows.map((front) => (
          <mesh castShadow key={`${side}:${front}`} userData={{ walkFoot: true, side, front }} scale={[pawWidth, identity.height, pawWidth]}
            position={[side * (upright ? .16 : Math.min(.225, bodyScale[0] * .208)), -.3 * identity.height, front * stanceZ]} rotation={[0, 0, side * -.05]}>
            {onCall && !upright && footRows.length===2 && side===1 && front===1 &&
              <group ref={handset} visible={false} position={[0,-.165,.078]} rotation={[.48,-2.55,0,"XYZ"]} scale={1.06}><CallHandset/></group>}
            <primitive object={creaturePawGeometry(upright || plush)} attach="geometry" />
            <meshStandardMaterial onBeforeCompile={coatFinish} vertexColors map={skinTexture} color={!upright && (markings?.limb || placement?.includes("paws")) ? renderedSecondary : renderedPrimary} roughness={skinRoughness} />
          </mesh>
        ))) : null}
        {gripPlan.padCount ? [-1, 1].flatMap((side) => [-1, 1].map((front) => <mesh castShadow key={`grip:${side}:${front}`} userData={{walkFoot:true,side,front,pad:true}} name="functional-grip-pad" position={[side * 0.27, -0.43 * identity.height, front * 0.2]} scale={[0.09, 0.035, 0.11]}><primitive object={creatureDetailGeometry("pad")} attach="geometry" /><meshStandardMaterial color={renderedAccent} roughness={0.82} /></mesh>)) : null}
      </group>

      <group name="wilds-creature-face" position={[0, headY, headZ]} ref={head} scale={identity.head * (expression?.headRatio ?? 1) * (upright ? 1.22 : plush ? 1.19 : 1.10)}>
        {battleAnchors ? <group ref={battleAnchors.strike} position={[0, -.055, strikeZ]} /> : null}
        <mesh castShadow ref={faceMesh} geometry={faceGeometry} name="genome-bound-face">
          <primitive object={faceSurface.material} attach="material" emissive={renderedPrimary} emissiveIntensity={0.07 + readability.actorEmissive * 0.45} />
        </mesh>
        <CreatureIdentityDetail ear={ear} expression={expression} texture={skinTexture} accent={renderedAccent} glow={renderedGlow} hasCrest={hasCrest} hasEars={hasEars} hasFrills={hasFrills} hasHorns={hasHorns} hasVoltrayCrown={hasVoltrayCrown} secondary={renderedSecondary} />
      </group>

      <group visible={!viewer} name={`wilds-creature-aura-${auraKind}`} ref={aura} position={[0, -0.43, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[0.48, 0.025, 7, 30]} /><meshStandardMaterial color={renderedGlow} emissive={renderedGlow} emissiveIntensity={0.52} transparent opacity={.38 + intensity * .4} /></mesh>
        {[0, 1, 2].map((index) => <mesh key={index} position={[Math.cos(index * 2.1) * 0.38, 0.08 + index * 0.045, Math.sin(index * 2.1) * 0.38]} rotation={[0, index, 0]} scale={[sparkRadius, sparkRadius * (expression?.aspect ?? 1), sparkRadius]}><primitive object={creatureDetailGeometry("gem")} attach="geometry" /><meshBasicMaterial color={index === 1 ? renderedAccent : renderedGlow} /></mesh>)}
      </group>
    </group>
  );
});

function CreatureIdentityDetail({ ear, expression, texture, accent, glow, hasCrest, hasEars, hasFrills, hasHorns, hasVoltrayCrown, secondary }: { ear: React.RefObject<THREE.Mesh | null>; expression: CardKaiAppearance["anatomy"]["expression"]; texture: THREE.Texture; accent: string; glow: string; hasCrest: boolean; hasEars: boolean; hasFrills: boolean; hasHorns: boolean; hasVoltrayCrown: boolean; secondary: string}) {
  return <>
    {hasEars ? [-1, 1].map((side) => <mesh castShadow key={`ear-${side}`} ref={side === 1 ? ear : undefined} position={[side * 0.205, 0.219, -0.03]} rotation={[0, 0, side * -0.36]} scale={[0.7, 1.1 * (expression?.ears ?? 1), 0.5]}><primitive object={creatureEarGeometry()} attach="geometry" /><meshStandardMaterial onBeforeCompile={coatFinish} vertexColors map={texture} color={secondary} roughness={0.66} /></mesh>) : null}
    {hasHorns ? [-1, 1].map((side) => <mesh castShadow key={`horn-${side}`} scale={[1, expression?.horns ?? 1, 1]} position={[side * 0.2, 0.25, 0]} rotation={[0.2, 0, side * -0.22]}><primitive object={creatureDetailGeometry("horn")} attach="geometry" /><meshStandardMaterial color={glow} roughness={0.44} /></mesh>) : null}
    {hasFrills ? <mesh name="frill" position={[0, 0.33, -0.05]} rotation={[0, Math.PI / 4, 0]} scale={[0.22, 0.22, 0.12]}><primitive object={creatureDetailGeometry("gem")} attach="geometry" /><meshStandardMaterial color={accent} roughness={0.42} /></mesh> : null}
    {hasVoltrayCrown ? <mesh name="voltray-crown" position={[0, 0.38, -0.08]} rotation={[0, Math.PI / 4, 0]} scale={[0.1, 0.18, 0.1]}><primitive object={creatureDetailGeometry("gem")} attach="geometry" /><meshStandardMaterial color={glow} emissive={glow} emissiveIntensity={0.18} /></mesh> : null}
    {hasCrest ? <mesh scale={[1, expression?.crest ?? 1, 1]} position={[0, 0.3, -0.03]}><primitive object={creatureDetailGeometry("crest")} attach="geometry" /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.12} /></mesh> : null}
  </>;
}
