"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { wildsPassingBirdResponse, wildsAmbientResponse, wildsSplashResponse, type WildsEnvironmentResponse } from "./wilds-environment-response";
import type { PlayState } from "./game-state";
import type { WildsQualityProfile } from "./wilds-quality-profile";
import {
  projectWildsAmbientLifeNeighborhood,
  WILDS_AMBIENT_REGION_SIZE,
  WILDS_AMBIENT_CAPACITY,
  type WildsAmbientLifeProjection
} from "./wilds-ambient-life";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { createWildsAmbientBirdGeometry, createWildsAmbientBirdMaterial, writeWildsAmbientBirdPath, type WildsAmbientBirdFlightFrame } from './wilds-ambient-birds';
import { createWildsAmbientFishGeometry, createWildsAmbientFishMaterial } from './wilds-ambient-fish';
import { WILDS_WATERLINE_ELEVATION } from './wilds-terrain-rendering';

type AmbientMember = Readonly<{ life: WildsAmbientLifeProjection; member: number; phase: number; frequency: number }>;
type AmbientView = { frustum: THREE.Frustum; bounds: THREE.Sphere; projection: THREE.Matrix4 };
type AmbientRuntime = {
  field?: WildsEnvironmentResponse;
  matrix: THREE.Matrix4;
  quaternion: THREE.Quaternion;
  rotation: THREE.Euler;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  flight: WildsAmbientBirdFlightFrame;
};

const EMPTY_MEMBERS = Object.freeze([]) as readonly AmbientMember[];

function membersFor(projections: readonly WildsAmbientLifeProjection[], medium: WildsAmbientLifeProjection["medium"]) {
  const members: AmbientMember[] = [];
  for (const life of projections) {
    if (life.medium !== medium) continue;
    for (let member = 0; member < life.members; member += 1) {
      const rate = medium === "aquatic" ? 2 + life.variant * .25 + member * .08 : 2.6 + life.variant * .2 + member * .035;
      members.push(Object.freeze({
        life, member, phase: Math.fround(life.phase * Math.PI * 2 + member * 2.399),
        frequency: Math.fround(rate * Math.PI * 2)
      }));
    }
  }
  return members.length === 0 ? EMPTY_MEMBERS : Object.freeze(members);
}

function writeAmbientInstances(
  mesh: THREE.InstancedMesh | null,
  members: readonly AmbientMember[],
  timeSeconds: number,
  playerX: number,
  playerZ: number,
  terrainElevation: number,
  siteRuntime: WildsSiteRuntimeProjection,
  runtime: AmbientRuntime,
  view?: AmbientView
) {
  if (!mesh) return;
  const animation = mesh.geometry.getAttribute(members[0]?.life.medium === "aquatic" ? "fishSwim" : "birdFlight");
  const field = runtime.field;
  const shower = field?.weather.precipitation ?? 0;
  const heat = Math.max(0, (field?.weather.temperature ?? .5) - .68);
  let count = 0, changed = false;
  for (let index = 0; index < members.length; index += 1) {
    const entry = members[index]!;
    const path = entry.life.path;
    const progress = (entry.life.phase + entry.member * .137 + timeSeconds * entry.life.speed) % 1;
    const scaled = progress * path.length;
    const pointIndex = Math.floor(scaled) % path.length;
    const nextIndex = (pointIndex + 1) % path.length;
    const amount = scaled - Math.floor(scaled);
    const point = path[pointIndex]!;
    const next = path[nextIndex]!;
    const separation = (entry.member - (entry.life.members - 1) / 2) * .13 * (1 - shower * .18);
    const flight=entry.life.medium==='aerial'?writeWildsAmbientBirdPath(runtime.flight,path,progress):null;
    const directionX = flight?.directionX ?? next.x - point.x;
    const directionZ = flight?.directionZ ?? next.z - point.z;
    let worldX = (flight?.x ?? point.x + directionX * amount) - directionZ * separation;
    let worldZ = (flight?.z ?? point.z + directionZ * amount) + directionX * separation;
    if (flight && field) {
      // Small crosswind drift relative to the fixed shared path. Follow the
      // existing floor check at the displaced point before banking away.
      worldX += field.weather.windX * .062;
      worldZ += field.weather.windZ * .062;
    }
    const rawWorldY = (flight?.y ?? point.y + (next.y - point.y) * amount) + (entry.life.medium === "aerial" ? separation * .24 : separation * .08);
    let size = entry.life.medium === "aquatic" ? .16 + entry.life.variant * .025 : .19 + entry.life.variant * .025;
    const pathFloorY = (point.floorY ?? rawWorldY - size) + ((next.floorY ?? rawWorldY - size) - (point.floorY ?? rawWorldY - size)) * amount;
    const floorY = wildsSiteRuntimeGroundY(siteRuntime, "wildz.space.outer.v1", worldX, worldZ, entry.life.medium === "aerial" ? rawWorldY : pathFloorY);
    if (entry.life.medium === "aquatic") size = Math.max(0, Math.min(size, (WILDS_WATERLINE_ELEVATION - floorY - .01) / 1.1));
    const passing = field && field.disturbance > 0
      ? wildsAmbientResponse(field, !flight, worldX - playerX, rawWorldY, worldZ - playerZ) : 0;
    let startle = passing;
    let origin;
    if (flight && field) {
      for (let i=0; i<field.passages.length; i++) {
        const passage = field.passages[i]!;
        const lift = wildsPassingBirdResponse(passage, worldX, rawWorldY, worldZ);
        if (lift > startle) { startle=lift; origin=passage; }
      }
    }
    if (!flight && field?.nowMs && field.newestRing.impulse) {
      const recent = wildsSplashResponse(field, worldX, rawWorldY, worldZ, WILDS_WATERLINE_ELEVATION);
      const prior = field.olderRing.impulse
        ? wildsSplashResponse(field, worldX, rawWorldY, worldZ, WILDS_WATERLINE_ELEVATION, field.olderRing) : 0;
      startle = Math.max(passing, recent, prior);
      if (startle > passing) origin = recent > prior ? field.newestRing : field.olderRing;
    }
    // Fish dive within their own water column. Birds climb away. Neither
    // changes the projected path or the underlying position of an encounter.
    const worldY = entry.life.medium === "aerial"
      ? Math.max(rawWorldY, floorY + .65, WILDS_WATERLINE_ELEVATION + .65) + startle * 1.35
      : THREE.MathUtils.clamp(rawWorldY - .42 * startle - .22 * shower - .7 * heat, floorY + size * .55 + .005, WILDS_WATERLINE_ELEVATION - size * .55 - .005);
    runtime.position.set(
      worldX - playerX,
      worldY - terrainElevation,
      worldZ - playerZ
    );
    // Keep paths on the shared clock even offscreen. Allow space for wing
    // tips, tail motion and the camera moving between frame callbacks.
    if (view) {
      view.bounds.center.copy(runtime.position);
      view.bounds.radius = 1 + size * 3;
      if (size <= 0 || !view.frustum.intersectsSphere(view.bounds)) continue;
    }
    // Packing visible transforms must move the corresponding per-member
    // animation too. Preserve the existing two draws and shader attributes.
    if (animation && (animation.getX(count) !== entry.phase || animation.getY(count) !== entry.frequency)) {
      animation.setXY(count, entry.phase, entry.frequency);
      changed = true;
    }
    const away = startle * THREE.MathUtils.clamp(
      directionZ * (worldX - (origin?.x ?? playerX)) - directionX * (worldZ - (origin?.z ?? playerZ)), -1, 1);
    runtime.rotation.set(
      entry.life.medium === "aquatic" ? Math.sin(progress * Math.PI * 2) * .08 + startle * .13 : flight!.pitch - startle * .23,
      Math.atan2(directionX, directionZ) + away * .43,
      entry.life.medium === "aerial" ? flight!.bank - away * .43 : 0
    );
    runtime.quaternion.setFromEuler(runtime.rotation);
    runtime.scale.set(size, size, size);
    runtime.matrix.compose(runtime.position, runtime.quaternion, runtime.scale);
    mesh.setMatrixAt(count++, runtime.matrix);
  }
  mesh.count = count;
  if (changed) animation.needsUpdate = true;
  if (count) {
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, count * 16);
    mesh.instanceMatrix.needsUpdate = true;
  }
}

export function WildsAmbientLife({
  compactBirds = false,
  enabled,
  player,
  qualityProfile,
  siteRuntime,
  terrainElevation
}: {
  compactBirds?: boolean;
  enabled: boolean;
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  siteRuntime: WildsSiteRuntimeProjection;
  terrainElevation: number;
}) {
  const regionX = Math.floor(player.x / WILDS_AMBIENT_REGION_SIZE);
  const regionZ = Math.floor(player.z / WILDS_AMBIENT_REGION_SIZE);
  const projections = useMemo(() => enabled
    ? projectWildsAmbientLifeNeighborhood({ x: regionX * WILDS_AMBIENT_REGION_SIZE, z: regionZ * WILDS_AMBIENT_REGION_SIZE }, qualityProfile.tier)
    : Object.freeze([]) as readonly WildsAmbientLifeProjection[], [enabled, qualityProfile.tier, regionX, regionZ]);
  const aquatic = useMemo(() => membersFor(projections, "aquatic"), [projections]);
  const aerial = useMemo(() => membersFor(projections, "aerial"), [projections]);
  const birdTime=useMemo(()=>({value:0}),[]);
  const birdMaterial=useMemo(()=>createWildsAmbientBirdMaterial(birdTime),[birdTime]);
  const birdGeometry=useMemo(()=>createWildsAmbientBirdGeometry(compactBirds),[compactBirds]);
  const fishMaterial=useMemo(()=>createWildsAmbientFishMaterial(birdTime),[birdTime]);
  const fishGeometry=useMemo(createWildsAmbientFishGeometry,[]);
  const view = useMemo(() => ({
    frustum: new THREE.Frustum(), bounds: new THREE.Sphere(), projection: new THREE.Matrix4()
  }), []);
  // Three releases only the attributes still attached at disposal. Give
  // each owned geometry one fixed animation buffer across all region changes.
  useLayoutEffect(() => {
    fishGeometry.setAttribute("fishSwim", new THREE.InstancedBufferAttribute(new Float32Array(WILDS_AMBIENT_CAPACITY * 2), 2));
  }, [fishGeometry]);
  useLayoutEffect(() => {
    birdGeometry.setAttribute("birdFlight", new THREE.InstancedBufferAttribute(new Float32Array(WILDS_AMBIENT_CAPACITY * 2), 2));
  }, [birdGeometry]);
  useEffect(()=>()=>birdGeometry.dispose(),[birdGeometry]);
  useEffect(()=>()=>birdMaterial.dispose(),[birdMaterial]);
  useEffect(()=>()=>fishGeometry.dispose(),[fishGeometry]);
  useEffect(()=>()=>fishMaterial.dispose(),[fishMaterial]);
  const aquaticMesh = useRef<THREE.InstancedMesh>(null);
  const aerialMesh = useRef<THREE.InstancedMesh>(null);
  const playerRef = useRef(player);
  const terrainElevationRef = useRef(terrainElevation);
  const runtimeRef = useRef<AmbientRuntime | null>(null);
  playerRef.current = player;
  terrainElevationRef.current = terrainElevation;
  if (!runtimeRef.current) runtimeRef.current = {
    matrix: new THREE.Matrix4(),
    quaternion: new THREE.Quaternion(),
    rotation: new THREE.Euler(),
    position: new THREE.Vector3(),
    scale: new THREE.Vector3(),
    flight: {x:0,y:0,z:0,directionX:0,directionZ:0,pitch:0,bank:0}
  };

  useLayoutEffect(() => {
    aquaticMesh.current?.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    aerialMesh.current?.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }, [enabled,birdGeometry]);

  useFrame(({ clock, camera, scene }) => {
    if (!enabled) return;
    if (camera) {
      camera.updateMatrixWorld();
      view.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      view.frustum.setFromProjectionMatrix(view.projection, camera.coordinateSystem);
    }
    const currentPlayer = playerRef.current;
    const runtime = runtimeRef.current!;
    runtime.field = scene && !qualityProfile.reducedMotion ? wildsFieldForScene(scene) : undefined;
    // Absolute path time keeps each group in place across a quick reopen.
    // Keep the fine wing animation in small, GPU-friendly local seconds.
    birdTime.value = qualityProfile.reducedMotion ? 0 : clock.elapsedTime;
    const timeSeconds = runtime.field?.visualSeconds ?? birdTime.value;
    writeAmbientInstances(aquaticMesh.current, aquatic, timeSeconds, currentPlayer.x, currentPlayer.z, terrainElevationRef.current, siteRuntime, runtime, camera ? view : undefined);
    writeAmbientInstances(aerialMesh.current, aerial, timeSeconds, currentPlayer.x, currentPlayer.z, terrainElevationRef.current, siteRuntime, runtime, camera ? view : undefined);
  });

  if (!enabled) return null;
  return <group name="wilds-ambient-life">
    <instancedMesh args={[fishGeometry, fishMaterial, WILDS_AMBIENT_CAPACITY]} frustumCulled={false} name="ambient-aquatic-school" ref={aquaticMesh} />
    <instancedMesh args={[birdGeometry, birdMaterial, WILDS_AMBIENT_CAPACITY]} frustumCulled={false} name="ambient-aerial-flock" ref={aerialMesh} />
  </group>;
}
