"use client";

import { cloudLitGround } from "./wilds-cloud-light";
import { echoStandard } from "./wilds-landmark-detail";
import { prepareArenaCutaway } from "./wilds-arena-cutaway";
import { arenaBase, arenaBowl, arenaDeck } from "./wilds-arena-floor";
import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import { projectWildsTreePart } from "./wilds-tree-structure";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION, wildsTerrainElevation } from "./wilds-terrain-authority";
import { GOLDEN_ANGLE, GROUND_CLEARANCE } from "./wilds-natural-form";
import { createReef, createReefGeometry, reefCapacity } from "./wilds-seabed";
import { createWildsWaterSurface, primeLakeSurface } from "./wilds-water-surface";
import { commitWildsTerrainPatch, raycastWildsSurface } from "./wilds-terrain-geometry";
import { createWildsTerrainPatchStream, type WildsSceneryCenter } from "./wilds-terrain-stream";
import { useWildsGroundTexture } from "./wilds-ground-texture";
import { createWildsFlowerGeometry } from "./wilds-botanical-geometry";
import { useWildsNaturalTexture, wildsBarkRelief } from "./wilds-natural-material";
import { kaiCanopyDay, canopySeason } from "./wilds-kai-season";
import { foliageWindForScene, useWildsFoliageBreeze, wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { createWildsRootShade } from "./wilds-root-shade";
import { createGroundWeather } from "./wilds-ground-weather";
import { createWildsFoliageBatch, createWildsOrganicGeometry } from "./wilds-organic-geometry";
import { useWildsRockTexture, weatherWildsStone } from "./wilds-rock-material";

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PlayState } from "@/features/play/game-state";
import { createWildsSceneryTiles, seededUnit, type SceneryTile as Tile } from "./wilds-scenery-tiles";
import { projectWildsBiome, type WildsBiomeTile } from "@/features/play/wilds-biome";
import type { WildsQualityProfile } from "@/features/play/wilds-quality-profile";
import { WILDS_MAJOR_ROUTES } from "@/features/play/wilds-world-geography";
import { WILDS_FLAGSHIP_LANDMARKS, projectVisibleLandmarkEntrances, visibleArenaDetail, type WildsLandmarkDefinition } from "@/features/play/wilds-landmarks";
import type { WildsWorldProjection } from "@/features/play/wilds-world-state";
import { WildsSettlementEnvironment, type WildsSettlementWorldMode } from "@/features/play/WildsSettlementEnvironment";
import { WAYFINDER_HOLLOW } from "@/features/play/wilds-settlements";
import { useWildsReadability, useWildsCompanionAnchor } from "@/features/play/WildsReadabilityContext";
import { projectWildsEcologyInstance, wildsStonePose } from "@/features/play/wilds-ecology-placement";
import { buildWildsTerrainRibbonProjection, buildWildsTerrainWaterProjection, gradeWildsTerrainWaterProjection, wildsTerrainRelativeElevation, type WildsTerrainWaterLayer } from "@/features/play/wilds-terrain-rendering";
import { wildsConstructionTerrainPadsInBounds, type WildsConstructionTerrainPad } from './wilds-construction-terrain';
import { MEADOW_INSTANCE_CAPACITY, placeMeadowCover } from "./wilds-meadow-cover";
import { filterWildsBuildScenery, wildsBuildSceneryClearedAt, type WildsBuildSceneryFootprint } from './wilds-build-scenery';
import { wildsTerrainObstaclesForTile } from "@/features/play/wilds-terrain-obstacles";
import { createWildsResourcePlacementProjector } from "./wilds-resource-placements";
import { projectWildsHarvestWorkPhase, projectWildsSourceWorkMotion, type WildsActiveWorkSource, type WildsResourceBodyProjection } from "@/features/play/wilds-work-presentation";
import { projectWildsOverlooks, type WildsOverlookId } from "@/features/play/wilds-overlooks";
import { WildsWorldArt } from "@/features/play/WildsWorldArt";
import type { KaiWorldExpression } from "./kai-moment-expression";
import { WildsDiscoverySites } from "@/features/play/WildsDiscoverySites";
import type { WildsMonumentLightState } from './wilds-monument-geometry';
import { WildsClimbingLandmarks } from "./WildsClimbingLandmarks";
import { WILDS_BUILDING_SHOWCASES } from "./wilds-building-showcases";
import { WildsBuildingShowcases } from './WildsBuildingShowcases';
import type { WildsSiteSpaceState } from "@/features/play/wilds-discovery-sites";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "@/features/play/wilds-site-runtime";

export const WILDS_TILE_SIZE = 12;
type Placement = { x: number; z: number; scale: number; variant: number; resourceBody?: WildsResourceBodyProjection; working?: boolean; workStartedAtMs?: number; workSource?: WildsActiveWorkSource };
const EMPTY_TILES = Object.freeze([]) as unknown as Tile[];
const EMPTY_PLACEMENTS = Object.freeze([]) as unknown as Placement[];
const EMPTY_VALUES = Object.freeze([]) as readonly never[];

// Changing an R3F constructor argument destroys the old mesh, including
// its GPU instance buffers. A small amount of spare capacity absorbs local
// changes. Crossing a band in either direction also releases the old buffer.
function instanceCapacity(count: number) {
  return Math.max(16, Math.ceil(count / 32) * 32);
}

function useInstances(
  mesh: React.RefObject<THREE.InstancedMesh | null>,
  items: Placement[],
  player: PlayState["player"],
  terrainElevation: number,
  y: number,
  shape: (item: Placement) => [number, number, number] | { y: number; scale: [number, number, number]; tint?: number },
  clearRadius = 0,
  siteRuntime?: WildsSiteRuntimeProjection,
  siteSpaceId = "wildz.space.outer.v1",
  motionKind?: "timber" | "stone",
  reducedMotion = false,
  sampledGround?: readonly number[],
  paused = false
) {
  // Placement and harvest run in different phases and share this batch's scratch.
  // The instanced mesh already owns the rest pose of every inactive source.
  const scratch = useMemo(() => ({
    matrix: new THREE.Matrix4(), quaternion: new THREE.Quaternion(),
    position: new THREE.Vector3(), scale: new THREE.Vector3(),
    euler: new THREE.Euler(), color: new THREE.Color(), bounds: new THREE.Sphere()
  }), []);
  const work = useRef<{
    index: number; moving: boolean; ground: number;
    position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3;
    offset: THREE.Vector3; tilt: THREE.Quaternion;
  } | null>(null);
  // Only timber and stone have stable, uncompressed slots. A change
  // of anchor, ground authority or shape invalidates the entire batch.
  const layout = useMemo(() => ({ clearRadius, motionKind, player, shape, siteRuntime, siteSpaceId, terrainElevation, y }),
    [clearRadius, motionKind, player, shape, siteRuntime, siteSpaceId, terrainElevation, y]);
  const lastBatch = useRef<{
    layout: typeof layout; items: Placement[]; mesh: THREE.InstancedMesh | null; ground?: readonly number[];
  } | null>(null);
  useLayoutEffect(() => {
    const { matrix, quaternion, scale, position, euler, color } = scratch;
    const batch = lastBatch.current;
    const prior = batch?.items;
    let single = -1;
    if (motionKind && batch?.layout === layout && prior && prior.length === items.length && batch.mesh === mesh.current &&
        mesh.current?.count === items.length) {
      for (let i = 0; i < items.length; i++) {
        if (items[i] === prior[i] && sampledGround?.[i] === batch.ground?.[i]) continue;
        if (single >= 0) { single = -1; break; }
        single = i;
      }
      // Switching targets must also restore the old moving pose.
      if (work.current && work.current.index >= 0 && work.current.index !== single) single = -1;
    }
    if (motionKind) lastBatch.current = { layout, items, ground: sampledGround, mesh: mesh.current };
    else lastBatch.current = null;
    if (work.current) work.current.index = -1;
    let count = single < 0 ? 0 : single;
    const place = (item: Placement, index: number) => {
      const shaped = shape(item);
      const offsetY = Array.isArray(shaped) ? y : shaped.y;
      const projected = projectWildsEcologyInstance(item, player, offsetY, Array.isArray(shaped) ? shaped : shaped.scale, clearRadius, terrainElevation, sampledGround?.[index]);
      if (siteRuntime && !sampledGround) {
        const baseWorldY = terrainElevation + projected.position[1] - offsetY;
        projected.position[1] = offsetY + wildsSiteRuntimeGroundY(siteRuntime, siteSpaceId, item.x, item.z, baseWorldY) - terrainElevation;
      }
      const rooted = !motionKind && siteSpaceId === "wildz.space.outer.v1";
      // Decorative plants have no interaction index. Compact drowned batches
      // before uploading. Harvestable timber and stone keep their exact slots.
      if (rooted && projected.position[1] + terrainElevation - offsetY <= WILDS_TERRAIN_WATER_SURFACE_ELEVATION + .06) return;
      const slot = count++;
      scale.set(...projected.scale);
      quaternion.setFromEuler(euler.set(0, seededUnit(item.x * 73 + item.z * 137, item.variant + 17) * Math.PI * 2, 0));
      matrix.compose(position.set(...projected.position), quaternion, scale);
      mesh.current?.setMatrixAt(slot, matrix);
      if (!Array.isArray(shaped) && shaped.tint !== undefined) mesh.current?.setColorAt(slot, color.setScalar(shaped.tint));
      if (motionKind && item.working && item.workStartedAtMs !== undefined && (!work.current || work.current.index < 0)) {
        const rest = work.current ??= {
          index: -1, moving: false, ground: 0,
          position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(),
          offset: new THREE.Vector3(), tilt: new THREE.Quaternion()
        };
        rest.index = index;
        rest.moving = false;
        rest.ground = position.y - offsetY;
        rest.position.copy(position);
        rest.quaternion.copy(quaternion);
        rest.scale.copy(scale);
      }
    };
    if (single >= 0) {
      place(items[single]!, single);
      count = items.length;
    } else items.forEach(place);
    if (mesh.current) {
      // Only the active prefix may be drawn, hit-tested or used for culling.
      mesh.current.count = count;
      // Shrinking a tree can keep its previous conservative bounds. Regrowth
      // expands them from just this slot. Never walk the forest for one cut.
      const sphere = mesh.current.boundingSphere, local = mesh.current.geometry.boundingSphere;
      if (single >= 0 && sphere && local) {
        mesh.current.getMatrixAt(single, matrix);
        sphere.union(scratch.bounds.copy(local).applyMatrix4(matrix));
      } else mesh.current.boundingSphere = null;
      mesh.current.boundingBox = null;
      const attribute = mesh.current.instanceMatrix;
      // Keep the full placement upload pending even if work starts before
      // this batch re-enters the camera frustum.
      const queue = (buffer: THREE.InstancedBufferAttribute, stride: number) => {
        // The renderer may not have consumed a previous upload yet.
        // Preserve a pending full range, or combine distinct dirty slots.
        if (single < 0) {
          buffer.clearUpdateRanges();
          if (count) buffer.addUpdateRange(0, count * stride);
        } else if (!buffer.updateRanges.some(range => range.start <= single * stride &&
            range.start + range.count >= (single + 1) * stride)) {
          buffer.addUpdateRange(single * stride, stride);
        }
        if (count) buffer.needsUpdate = true;
      };
      queue(attribute, 16);
      if (mesh.current.instanceColor) queue(mesh.current.instanceColor, 3);
    }
  }, [layout, clearRadius, items, mesh, motionKind, player, sampledGround, scratch, shape, siteRuntime, siteSpaceId, terrainElevation, y]);
  useFrame(() => {
    const rest = work.current;
    if (!motionKind || paused || !mesh.current || !rest || rest.index < 0) return;
    const item = items[rest.index]!;
    const now = performance.now();
    const { matrix, position, scale, quaternion, euler } = scratch;
    const active = !reducedMotion && !(motionKind === "timber" && item.resourceBody?.tree.stumpVisible) &&
      (!item.workSource || projectWildsHarvestWorkPhase(item.workSource, now) === "work");
    const motion = active && projectWildsSourceWorkMotion({
      kind: motionKind,
      elapsedMs: now - (item.workSource?.arrival?.atMs ?? item.workStartedAtMs!),
      active: true,
      reducedMotion
    });
    if (!motion || (motion.scale === 1 && !motion.tiltX && !motion.tiltZ && !motion.lift)) {
      if (!rest.moving) return;
      rest.moving = false;
      matrix.compose(rest.position, rest.quaternion, rest.scale);
    } else {
      rest.moving = true;
      position.copy(rest.position);
      rest.tilt.setFromEuler(euler.set(motion.tiltX, 0, motion.tiltZ));
      quaternion.multiplyQuaternions(rest.quaternion, rest.tilt);
      if (motionKind === "timber") {
        rest.offset.set(0, (position.y - rest.ground) * motion.scale, 0).applyQuaternion(quaternion);
        position.y = rest.ground;
        position.add(rest.offset);
      }
      position.y += motion.lift;
      scale.copy(rest.scale).multiplyScalar(motion.scale);
      matrix.compose(position, quaternion, scale);
    }
    mesh.current.setMatrixAt(rest.index, matrix);
    const sphere = mesh.current.boundingSphere, local = mesh.current.geometry.boundingSphere;
    if (sphere && local) sphere.union(scratch.bounds.copy(local).applyMatrix4(matrix));
    const attribute = mesh.current.instanceMatrix;
    const start = rest.index * 16;
    if (!attribute.updateRanges.some(range => range.start <= start && range.start + range.count >= start + 16))
      attribute.addUpdateRange(start, 16);
    attribute.needsUpdate = true;
  });
}

export function WildsEnvironment({
  sceneryCenter,
  monumentLightState,
  constructionTerrainPads = EMPTY_VALUES,
  activeWorkSource,
  kaiUPulse, sky,
  player,
  missionProgress,
  worldMastery,
  qualityProfile,
  terrainElevation,
  livingWorld,
  worldMode,
  siteRuntime,
  siteSpace,
  onSitePortal,
  onSelectOverlook
}: {
  sceneryCenter: WildsSceneryCenter;
  constructionTerrainPads?: readonly WildsConstructionTerrainPad[];
  monumentLightState?: WildsMonumentLightState | null;
  activeWorkSource?: WildsActiveWorkSource | null;
  kaiUPulse: number;
  sky: KaiWorldExpression["sky"];
  player: PlayState["player"];
  missionProgress: number;
  worldMastery: number;
  qualityProfile: WildsQualityProfile;
  terrainElevation: number;
  livingWorld?: WildsWorldProjection | null;
  worldMode: WildsSettlementWorldMode;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpace: WildsSiteSpaceState;
  onSitePortal: (siteKey: string, direction: "enter" | "exit") => void;
  onSelectOverlook: (overlookId: WildsOverlookId) => void;
}) {
  const outer = siteSpace.spaceId === "wildz.space.outer.v1";
  // Keep one entrance patch, never a cache per cave. Its actual buffers and
  // programs can be drawn on the first frame back. A cold cave restore
  // mounts none of these resources. No outdoor interaction below ground.
  const doorway = useRef<{
    ground: React.ComponentProps<typeof GroundField>;
    ecology: React.ComponentProps<typeof EcologyInstances>;
    trail: WildsBiomeTile["trail"];
  } | null>(null);
  // Keep the inputs for that same patch stable as well. Switching to
  // empty tiles here discarded all the placement memoization at each door.
  const held = outer ? null : doorway.current;
  const hasPatch = outer || !!held;
  const centerX = held ? held.ground.centerX : sceneryCenter.x;
  const centerZ = held ? held.ground.centerZ : sceneryCenter.z;
  const origin = held ? held.ground.player.origin : player.origin;
  const terrainPads = useMemo(() => Object.freeze(wildsConstructionTerrainPadsInBounds(constructionTerrainPads,
    (centerX - 4) * WILDS_TILE_SIZE, (centerZ - 4) * WILDS_TILE_SIZE,
    (centerX + 5) * WILDS_TILE_SIZE, (centerZ + 5) * WILDS_TILE_SIZE)), [constructionTerrainPads, centerX, centerZ]);
  const projectTiles = useMemo(() => createWildsSceneryTiles(missionProgress, worldMastery, qualityProfile.foliage, projectWildsBiome),
    [missionProgress, worldMastery, qualityProfile.foliage]);
  const tiles = useMemo(() => hasPatch ? projectTiles(centerX, centerZ) : EMPTY_TILES,
    [projectTiles, hasPatch, centerX, centerZ]);

  const readability = useWildsReadability();
  const foliageBreeze = useWildsFoliageBreeze(player, readability.motionScale === 0, kaiUPulse,
    centerX * WILDS_TILE_SIZE, centerZ * WILDS_TILE_SIZE, outer, terrainElevation);
  const rootShade = useMemo(createWildsRootShade, []);
  useEffect(() => () => rootShade.map.dispose(), [rootShade]);
  const sceneryClearance = held?.ground.sceneryClearance ?? siteRuntime.physical.sceneryClearance ?? EMPTY_VALUES;
  const physicalObstacles = useMemo(() => {
    if (hasPatch) return filterWildsBuildScenery(tiles.flatMap(tile=>wildsTerrainObstaclesForTile(tile.tileX,tile.tileZ,origin)),sceneryClearance);
    // Cold restoration underground has no retained outdoor patch. Read only
    // the nine nearby obstacle tiles for the same harvested tree placements.
    const portal=siteRuntime.physical.portals.find(p=>p.toSpaceId===siteSpace.spaceId);
    if (!portal) return EMPTY_VALUES;
    const mouth=portal.threshold ?? portal.position;
    const x=Math.floor(mouth.x/WILDS_TILE_SIZE),z=Math.floor(mouth.z/WILDS_TILE_SIZE);
    return filterWildsBuildScenery(Array.from({length:9},(_,i)=>wildsTerrainObstaclesForTile(
      x+i%3-1,z+Math.floor(i/3)-1,origin)).flat(),sceneryClearance);
  }, [hasPatch,tiles,sceneryClearance,origin,siteRuntime.physical.portals,siteSpace.spaceId]);
  const projectResourcePlacements = useMemo(createWildsResourcePlacementProjector, []);
  const resourcePulse = held?.ecology.kaiUPulse ?? kaiUPulse;
  const { trees, rocks } = useMemo(() => projectResourcePlacements(physicalObstacles, livingWorld?.harvestedSources, resourcePulse, activeWorkSource),
    [projectResourcePlacements, physicalObstacles, livingWorld?.harvestedSources, resourcePulse, activeWorkSource]);
  const bushes = useMemo(() => hasPatch ? tiles.flatMap(tile => tile.bushes).filter(p=>!wildsBuildSceneryClearedAt(sceneryClearance,p.x,p.z,p.scale)) : EMPTY_PLACEMENTS, [hasPatch, tiles,sceneryClearance]);
  const flowers = useMemo(() => hasPatch ? tiles.flatMap(tile => tile.flowers).filter(p=>!wildsBuildSceneryClearedAt(sceneryClearance,p.x,p.z,.2)) : EMPTY_PLACEMENTS, [hasPatch, tiles,sceneryClearance]);

  const patch = outer ? {
    ground: {centerX,centerZ,rootShade,foliageBreeze,sceneryClearance,color:tiles[12]?.ground.base ?? "#4f9254",player,qualityProfile,terrainElevation,terrainPads},
    ecology: {centerX,centerZ,rootShade,foliageBreeze,kaiUPulse,bushes,flowers,palette:tiles[12]?.canopy,player,qualityProfile,rocks,
      siteRuntime,siteSpaceId:siteSpace.spaceId,terrainElevation,trees},
    trail: tiles[12]?.trail ?? {base:"#cbb778",edge:"#9b8b56"}
  } : doorway.current;
  useLayoutEffect(()=>{doorway.current=patch;});
  return (
    <group>
      <group name="world-layer-play" visible={outer} raycast={outer ? THREE.Group.prototype.raycast : stopHiddenGroundRay}>
        {patch ? <>
          <GroundField {...patch.ground} paused={!outer} />
          <WorldWatercourses player={patch.ground.player} qualityProfile={patch.ground.qualityProfile} terrainElevation={patch.ground.terrainElevation} paused={!outer} />
        </> : null}
      </group>
      <group name="world-layer-mid">
        <WildsDiscoverySites sky={sky} trees={trees} lightState={monumentLightState} elevation={terrainElevation} onPortal={onSitePortal} player={player} runtime={siteRuntime} space={siteSpace} qualityTier={qualityProfile.tier} reducedMotion={qualityProfile.reducedMotion} />
        {outer && siteRuntime.physical.climbingLandmarks?.length ? <WildsClimbingLandmarks landmarks={siteRuntime.physical.climbingLandmarks} player={player} elevation={terrainElevation} /> : null}
        {outer && siteRuntime.physical.buildingShowcases?.length ? <WildsBuildingShowcases buildings={siteRuntime.physical.buildingShowcases}
          player={player} elevation={terrainElevation} /> : null}
        <group visible={outer} raycast={outer ? THREE.Group.prototype.raycast : stopHiddenGroundRay}>
          {patch && <EcologyInstances {...patch.ecology} paused={!outer}/>}
        </group>
        {outer ? <>
        <FlagshipLandmarkEntrances detail={qualityProfile.tier !== "low"} livingWorld={livingWorld} player={player} terrainElevation={terrainElevation} worldMode={worldMode} />
        <LivingWorldSites player={player} terrainElevation={terrainElevation} world={livingWorld} />
        <AuthoredOverlooks onSelect={onSelectOverlook} player={player} terrainElevation={terrainElevation} />
        {tiles.filter((tile) => tile.landmark.kind !== "none" && tile.landmark.kind !== "hearttree-sanctum" && tile.landmark.kind !== "mortal-arena").map((tile) => (
          <Landmark key={`landmark:${tile.key}`} player={player} terrainElevation={terrainElevation} tile={tile} />
        ))}</> : null}
      </group>
      <group name="world-layer-far" visible={outer} raycast={outer ? THREE.Group.prototype.raycast : stopHiddenGroundRay}>
        {patch && <WildsWorldArt player={patch.ground.player} qualityProfile={patch.ground.qualityProfile}
          terrainElevation={patch.ground.terrainElevation} trail={patch.trail}/>}
      </group>
    </group>
  );
}

function AuthoredOverlooks({ onSelect, player, terrainElevation }: { onSelect: (overlookId: WildsOverlookId) => void; player: PlayState["player"]; terrainElevation: number }) {
  const overlooks = projectWildsOverlooks(player);
  return <group name="world-authored-overlooks">
    {overlooks.map((overlook) => <group
      key={overlook.id}
      name={`world-overlook-${overlook.id}`}
      position={[overlook.relative.x, wildsTerrainRelativeElevation(overlook.position.x, overlook.position.z, player, { actorElevation: overlook.elevation, anchorElevation: terrainElevation }), overlook.relative.z]}
      rotation={[0, overlook.viewHeading, 0]}
    >
      <mesh receiveShadow position={[0, .07, 0]}>
        <cylinderGeometry args={[1.3, 1.46, .14, 18]} />
        <meshStandardMaterial color="#405d54" emissive="#6edab5" emissiveIntensity={.16} roughness={.9} />
      </mesh>
      <mesh name="overlook-compass-inlay" position={[0, .1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.02, .045, 8, 40]} />
        <meshStandardMaterial color="#d8f5bf" emissive="#74d99c" emissiveIntensity={.72} />
      </mesh>
      <group name="overlook-sightglass" position={[0, .86, -.76]}>
        <mesh position={[0, -.12, 0]}><cylinderGeometry args={[.055, .09, 1.48, 7]} /><meshStandardMaterial color="#c9d9c7" metalness={.24} roughness={.56} /></mesh>
        <mesh position={[0, .5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[.31, .075, 8, 28]} />
          <meshStandardMaterial color="#d8f5bf" emissive="#73d99b" emissiveIntensity={.42} metalness={.18} roughness={.4} />
        </mesh>
        <mesh name="overlook-sightglass-lens" position={[0, .5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <circleGeometry args={[.265, 24]} />
          <meshPhysicalMaterial color="#83e4cc" emissive="#2c7e68" emissiveIntensity={.3} opacity={.62} roughness={.16} side={THREE.DoubleSide} transparent forceSinglePass clearcoat={.55} />
        </mesh>
      </group>
      {overlook.distance <= 12 ? <Html center className="wilds-overlook-label" distanceFactor={8} occlude={false} position={[0, 1.72, 0]} zIndexRange={[10, 0]}>
        <button aria-label={overlook.distance <= 2.2 ? `Open ${overlook.name} vista` : `Approach ${overlook.name} overlook`} disabled={overlook.distance > 2.2} onClick={(event) => { event.stopPropagation(); onSelect(overlook.id); }} type="button"><span>{overlook.name}</span><small>{overlook.distance <= 2.2 ? "Overlook · open vista" : "Overlook · step onto the ring"}</small></button>
      </Html> : null}
    </group>)}
  </group>;
}

function LivingWorldSites({ player, terrainElevation, world }: { player: PlayState["player"]; terrainElevation: number; world?: WildsWorldProjection | null }) {
  const query = useMemo(() => indexWildsPoints(Object.values(world?.sites ?? {})
    .filter(site => site.phase !== "expired"), site => site.position), [world?.sites]);
  if (!world) return null;
  const sites = query(player, 30).filter((site) => Math.hypot(site.position.x - player.x, site.position.z - player.z) <= 30);
  return <group name="world-living-sites">
    {sites.map((site) => {
      const boss = site.bossId ? world.bosses[site.bossId] : null;
      const memorial = site.phase === "memorialized";
      return <group key={site.id} name={`world-site-${site.id}`} position={[site.position.x - player.x, wildsTerrainRelativeElevation(site.position.x, site.position.z, player, { anchorElevation: terrainElevation }), site.position.z - player.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <torusGeometry args={[site.radius * 0.58, 0.18, 10, 48]} />
          <meshStandardMaterial color={memorial ? "#8edcff" : "#9f6cff"} emissive={memorial ? "#2582a8" : "#5624a8"} emissiveIntensity={0.8} />
        </mesh>
        <mesh position={[0, memorial ? 1.2 : 0.42, 0]}>
          {memorial ? <octahedronGeometry args={[1.15, 1]} /> : <cylinderGeometry args={[1.8, 2.7, 0.8, 20]} />}
          <meshStandardMaterial color={memorial ? "#d8f7ff" : "#291846"} emissive={memorial ? "#4cc8ef" : "#17052e"} emissiveIntensity={0.45} />
        </mesh>
        {boss && boss.phase !== "defeated" ? <group name={`world-boss-${boss.id}`} position={[0, 1.65, 0]}>
          <mesh><dodecahedronGeometry args={[1.35, 0]} /><meshStandardMaterial color="#6f4b91" emissive="#6d25ad" emissiveIntensity={0.65} /></mesh>
          <Html center distanceFactor={9} occlude={false}><span className="wilds-world-boss-label">{Math.ceil((boss.health / boss.maxHealth) * 100)}% · Shared boss</span></Html>
        </group> : null}
      </group>;
    })}
  </group>;
}

// Landmarks are farther apart than their 26-unit visibility radius, so two
// shared lights cover every entrance without compiling new light-count variants.
function FlagshipLights({ detail, player, terrainElevation, landmark, floor }: { landmark?: WildsLandmarkDefinition; floor: number; detail: boolean; player: PlayState["player"]; terrainElevation: number }) {
  const distance = landmark ? Math.hypot(landmark.position.x - player.x, landmark.position.z - player.z) : Infinity;
  const near = detail && distance <= 18;
  let color = "#ffffff", intensity = 0, range = 0, x = 0, y = 0, z = 0;
  let color2 = "#ffffff", intensity2 = 0, range2 = 0, x2 = 0, y2 = 0, z2 = 0;
  if (landmark?.id === "arena-of-echoes") {
    color = "#f7c948"; intensity = near ? 5.2 : 3.2; range = 18; y = 4.8;
    color2 = "#ff4f37"; intensity2 = near ? 2.4 : 1.2; range2 = 10; y2 = 2.4; z2 = -7;
  } else if (landmark?.id === "prism-arcade") {
    color = "#ff72bf"; intensity = 6; range = 14; y = 3.8;
    color2 = "#72dfff"; intensity2 = 4; range2 = 10; x2 = -2.5; y2 = 2; z2 = -2.5;
  } else if (landmark?.id === "hearttree-sanctum") {
    const scale = distance < landmark.radius + 2 ? .44 : 1;
    color = "#8ef2a7"; intensity = .45; range = 4.2;
    x = scale === 1 ? 0 : 2.6; y = 1.4 * scale; z = .52 * scale + (scale === 1 ? 0 : -2.4);
  } else if (landmark?.id === "wayfinder-hollow") {
    color = "#8ff0a4"; intensity = 1.5; range = 6;
    x = -6 + Math.sin(.55) * 1.2; y = 2.2; z = -3 + Math.cos(.55) * 1.2;
  }
  // Share the existing pair of lights with the hall. Crossing the threshold
  // never changes the renderer's light count or the outdoor clock.
  for (const house of WILDS_BUILDING_SHOWCASES) {
    const dx = house.origin.x - player.x, dz = house.origin.z - player.z;
    if (Math.abs(dx)>10 || Math.abs(dz)>10) continue;
    const fade = Math.min(1, Math.max(0, (10-Math.hypot(dx,dz))/3));
    if (fade === 0) continue;
    const counter = house.solids.find(box => box.id.endsWith(":rear-counter"))!;
    const lx = (landmark?.position.x ?? player.x)-player.x;
    const ly = landmark ? floor - terrainElevation : 0;
    const lz = (landmark?.position.z ?? player.z)-player.z;
    color2 = "#ffce88"; intensity2 = 5.5 * fade; range2 = 6.5;
    x2 = counter.center.x-player.x-lx; y2 = house.origin.y+1.86-terrainElevation-ly; z2 = counter.center.z+.5-player.z-lz;
    if (!landmark || intensity === 0) {
      color = "#ffc584"; intensity = 3.6 * fade; range = 5.8;
      x = house.entrance.x-player.x-lx; y = house.origin.y+2.2-terrainElevation-ly; z = house.entrance.z-player.z-lz;
    }
    break;
  }
  return <group name="world-flagship-lights" position={landmark ? [landmark.position.x - player.x, floor - terrainElevation, landmark.position.z - player.z] : [0, 0, 0]}>
    <pointLight color={color} distance={range} intensity={intensity} position={[x, y, z]} />
    <pointLight color={color2} distance={range2} intensity={intensity2} position={[x2, y2, z2]} />
  </group>;
}

function FlagshipLandmarkEntrances({ detail, livingWorld, player, terrainElevation, worldMode }: { detail: boolean; livingWorld?: WildsWorldProjection | null; player: PlayState["player"]; terrainElevation: number; worldMode: WildsSettlementWorldMode }) {
  // Entrance meshes and lights use the same immutable authored locations.
  const floors = useMemo(() => new Map(WILDS_FLAGSHIP_LANDMARKS.map(l => [
    l.id, wildsTerrainElevation(l.position.x, l.position.z)
  ] as const)), []);
  const entrances = projectVisibleLandmarkEntrances(player);
  const lit = entrances.find(entry => entry.distance <= 26)?.landmark;
  return <group name="world-flagship-landmarks">
    <FlagshipLights landmark={lit} floor={lit ? floors.get(lit.id)! : 0} detail={detail} player={player} terrainElevation={terrainElevation} />
    {entrances.map(({ landmark, relative, distance }) => {
      if (distance > 30) return null;
      const arenaDetail = landmark.id === "arena-of-echoes" && visibleArenaDetail(distance, detail);
      return <group key={landmark.id} name={`world-entrance-${landmark.id}`} position={[relative.x, wildsTerrainRelativeElevation(landmark.position.x, landmark.position.z, player, { actorElevation: floors.get(landmark.id), anchorElevation: terrainElevation }), relative.z]}>
        {landmark.id === "hearttree-sanctum" && distance <= 26 ? (
          <group position={distance < landmark.radius + 2 ? [2.6, 0, -2.4] : [0, 0, 0]} scale={distance < landmark.radius + 2 ? 0.44 : 1}>
            <HearttreeSanctum />
          </group>
        ) : null}
        {arenaDetail ? <ArenaOfEchoes detail={arenaDetail === "detailed"} /> : null}
        {landmark.id === "prism-arcade" && distance <= 26 ? <PrismArcade /> : null}
        {landmark.id === "wayfinder-hollow" && distance <= 26 ? <WildsSettlementEnvironment livingWorld={livingWorld} relative={{ x: 0, z: 0 }} settlement={WAYFINDER_HOLLOW} worldMode={worldMode} includeLight={false} /> : null}
        <LandmarkEntranceBeacon distance={distance} landmark={landmark} />
      </group>;
    })}
  </group>;
}

function LandmarkEntranceBeacon({ landmark, distance }: { landmark: WildsLandmarkDefinition; distance: number }) {
  return <group name={`entrance-beacon-${landmark.id}`}>
    <mesh position={[0, .035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[Math.min(2.2, landmark.radius * .32), .022, 7, 48]} />
      <meshStandardMaterial color="#59705b" emissive={landmark.accent} emissiveIntensity={.22} transparent opacity={.34} />
    </mesh>
    <mesh position={[0, 4.3, 0]}>
      <cylinderGeometry args={[.035, .16, 8.4, 10]} />
      <meshBasicMaterial color={landmark.accent} transparent opacity={.2} />
    </mesh>
    <group name="landmark-approach-crown" position={[0, 2.2, 0]}>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[.72, .075, 8, 32, Math.PI]} />
        <meshStandardMaterial color="#667b6b" emissive={landmark.accent} emissiveIntensity={.34} metalness={.14} roughness={.68} />
      </mesh>
      <mesh position={[0, .72, 0]} rotation={[0, Math.PI / 4, 0]}>
        <octahedronGeometry args={[.18, 0]} />
        <meshStandardMaterial color={landmark.accent} emissive={landmark.accent} emissiveIntensity={.84} roughness={.28} />
      </mesh>
    </group>
    <Html center distanceFactor={9} occlude={false} position={[0, 6.15, 0]} zIndexRange={[14, 1]}>
      <div className="wilds-landmark-wayfinder" style={{ "--landmark-accent": landmark.accent } as React.CSSProperties}>
        <span>{Math.max(0, Math.round(distance - landmark.radius))}m</span>
        <strong>{landmark.name}</strong>
        <small>Entrance ahead</small>
      </div>
    </Html>
  </group>;
}

function terrainRibbonGeometry(points: readonly { x: number; z: number }[], width: number, verticalOffset: number) {
  const projection = buildWildsTerrainRibbonProjection(points, width, verticalOffset);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(projection.positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(projection.uvs, 2));
  // The ribbon projection winds toward the bed. Light its top face.
  const indices = Array.from(projection.indices);
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function mergeDisposableGeometries(parts: THREE.BufferGeometry[]) {
  try {
    return mergeGeometries(parts, false)!;
  } finally {
    parts.forEach((part) => part.dispose());
  }
}

function stopHiddenGroundRay(){return false;}
function WorldWatercourses({ player, qualityProfile, terrainElevation, paused }: { paused:boolean; player: PlayState["player"]; qualityProfile: WildsQualityProfile; terrainElevation: number }) {
  const river = useMemo(() => createWildsWaterSurface(true), []);
  useFrame(({ clock, scene }) => !paused && river.update(0, 0, qualityProfile.reducedMotion ? 0 : clock.elapsedTime, scene, foliageWindForScene(scene), wildsFieldForScene(scene), player));
  const geometry = useMemo(() => terrainRibbonGeometry([
    { x: 148, z: -118 }, { x: 116, z: -88 }, { x: 82, z: -61 }, { x: 48, z: -34 },
    { x: 18, z: -12 }, { x: 4, z: 2 }, { x: -21, z: 31 }, { x: -55, z: 66 },
    { x: -86, z: 96 }, { x: -122, z: 126 }
  ], qualityProfile.tier === "low" ? .72 : .92, .028), [qualityProfile.tier]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group name="world-watercourses" position={[-player.x, -terrainElevation, -player.z]}>
    <mesh geometry={geometry} receiveShadow>
      <meshPhysicalMaterial transparent alphaTest={.001} onBeforeCompile={river.compile} color="#2c8790" emissive="#143f43" emissiveIntensity={.18} roughness={.22} metalness={.02} clearcoat={qualityProfile.tier === "low" ? .2 : .72} />
    </mesh>
  </group>;
}

function GroundField({ centerX, centerZ, color, player, qualityProfile, terrainElevation, terrainPads, paused, rootShade, foliageBreeze, sceneryClearance }: {
  rootShade: ReturnType<typeof createWildsRootShade>;
  foliageBreeze: ReturnType<typeof useWildsFoliageBreeze>;
  sceneryClearance: readonly WildsBuildSceneryFootprint[];
  paused?:boolean; centerX: number; centerZ: number; color: string; player: PlayState["player"]; qualityProfile: WildsQualityProfile; terrainElevation: number; terrainPads: readonly WildsConstructionTerrainPad[] }) {
  const readability = useWildsReadability();
  const terrainRadius = qualityProfile.tier === "low" ? 2 : qualityProfile.tier === "medium" ? 3 : 4;
  const buildWildsTerrainPatchProjection = useMemo(createWildsTerrainPatchStream, []);
  const projection = useMemo(() => {
    const segments = qualityProfile.tier === "low" ? 4 : qualityProfile.tier === "medium" ? 6 : 8;
    return buildWildsTerrainPatchProjection(centerX, centerZ, terrainRadius, segments, terrainPads, player.origin);
  }, [buildWildsTerrainPatchProjection, centerX, centerZ, qualityProfile.tier, terrainRadius, terrainPads, player.origin]);
  const { indices, visibleLoam } = projection;
  const geometry = useMemo(() => new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(indices, 1)), [indices]);
  useLayoutEffect(() => commitWildsTerrainPatch(geometry, projection), [geometry, projection]);
  useLayoutEffect(() => {
    if (paused) return;
    foliageBreeze.field.visibleLoam = visibleLoam;
    return () => { foliageBreeze.field.visibleLoam = undefined; };
  }, [foliageBreeze, visibleLoam, paused]);
  const cover = useRef<THREE.InstancedMesh>(null);
  const blades = useMemo(() => createWildsFoliageBatch("grass"), []);
  const grassMap = useWildsNaturalTexture("grass");
  useEffect(() => () => blades.dispose(), [blades]);
  useLayoutEffect(() => {
    if (cover.current) placeMeadowCover(cover.current,geometry,centerX,centerZ,terrainRadius,sceneryClearance);
  }, [centerX,centerZ,geometry,projection,terrainRadius,sceneryClearance]);
  const terrainMap = useWildsGroundTexture();
  const groundWeather = useMemo(() => createGroundWeather(WILDS_MAJOR_ROUTES, rootShade, foliageBreeze.field), [rootShade, foliageBreeze]);
  const terrainLight = useMemo(() => cloudLitGround(groundWeather.compile), [groundWeather]);
  const loam = useRef<THREE.MeshStandardMaterial>(null);
  const terrainTint = useMemo(() => {
    const biome = new THREE.Color(color).convertLinearToSRGB();
    biome.setRGB(.55 + biome.r * .45, .55 + biome.g * .45, .55 + biome.b * .45, THREE.SRGBColorSpace);
    // The loam map and the biome both contain dark pigment. Preserve the
    // texture contrast under indirect light instead of crushing the shadows.
    return biome.multiply(new THREE.Color("#d5efe0")).multiplyScalar(2.1);
  }, [color]);
  useFrame(({ scene }) => {
    if (paused) return;
    const material = loam.current;
    if (!material) return;
    const field = wildsFieldForScene(scene);
    if (field) groundWeather.update(field.visualPulse, (centerX - terrainRadius) * WILDS_TILE_SIZE, (centerZ - terrainRadius) * WILDS_TILE_SIZE);
    groundWeather.tide.value = field && !qualityProfile.reducedMotion ? field.visualSeconds % (Math.PI * 200) : 0;
    groundWeather.pathLight.value = readability.pathEmissive;
    const wetness = field?.rain ?? 0;
    const roughness = .96 - .37 * wetness;
    if (material.roughness !== roughness) {
      material.roughness = roughness;
      material.color.copy(terrainTint).multiplyScalar(1 - .12 * wetness);
    }
  });
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <>
    <mesh
      name="world-major-routes"
      geometry={geometry}
      raycast={raycastWildsSurface}
      receiveShadow
      position={[(centerX - terrainRadius) * WILDS_TILE_SIZE - player.x, -terrainElevation - GROUND_CLEARANCE, (centerZ - terrainRadius) * WILDS_TILE_SIZE - player.z]}
    >
      <meshStandardMaterial ref={loam} onBeforeCompile={terrainLight} onBeforeRender={groundWeather.contact} color={terrainTint} emissive="#183d28" emissiveIntensity={.06 + readability.darkness * .16} map={terrainMap} vertexColors roughness={0.96} />
    </mesh>
    {qualityProfile.tier !== "low" && <instancedMesh ref={cover} name="meadow-understory" raycast={() => {}}
      args={[blades, undefined, MEADOW_INSTANCE_CAPACITY]} receiveShadow
      position={[centerX * WILDS_TILE_SIZE - player.x, -terrainElevation, centerZ * WILDS_TILE_SIZE - player.z]}>
      <meshStandardMaterial vertexColors map={grassMap} alphaTest={.36} onBeforeCompile={foliageBreeze.cover} customProgramCacheKey={() => "wilds-grass"}
        side={THREE.DoubleSide} color="#89ae56" roughness={.96} />
    </instancedMesh>}
    <TerrainWaterField paused={paused} ground={geometry} groundPositions={projection.positions} centerX={centerX} centerZ={centerZ} player={player}
      qualityProfile={qualityProfile} terrainElevation={terrainElevation} terrainPads={terrainPads} />
  </>;
}

function TerrainWaterField({ centerX, centerZ, player, qualityProfile, terrainElevation, terrainPads, ground, groundPositions, paused }: {
  paused?:boolean;
  ground: THREE.BufferGeometry;
  groundPositions: Float32Array;
  centerX: number;
  centerZ: number;
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  terrainElevation: number;
  terrainPads: readonly WildsConstructionTerrainPad[];
}) {
  const terrainRadius = qualityProfile.tier === "low" ? 2 : qualityProfile.tier === "medium" ? 3 : 4;
  const projection = useMemo(() => gradeWildsTerrainWaterProjection(buildWildsTerrainWaterProjection(
    centerX,
    centerZ,
    terrainRadius,
    qualityProfile.tier === "low" ? 4 : qualityProfile.tier === "medium" ? 6 : 8,
    terrainPads, "indexed", player.origin, groundPositions, "visible"
  ), terrainPads), [groundPositions, centerX, centerZ, qualityProfile.tier, terrainRadius, terrainPads, player.origin]);
  const shallowGeometry = useMemo(() => waterLayerGeometry(projection.shallow), [projection]);
  const deepGeometry = useMemo(() => waterLayerGeometry(projection.deep), [projection]);
  const water = useMemo(() => createWildsWaterSurface(), []);
  const scene = useThree(state => state.scene);
  const shallow = useRef<THREE.Mesh>(null);
  const deep = useRef<THREE.Mesh>(null);
  useLayoutEffect(() => {
    if (!paused && qualityProfile.tier !== "low" && shallow.current && deep.current)
      return water.mirror.attach(scene, shallow.current, deep.current);
  }, [scene, water, qualityProfile.tier, paused]);
  const material = useMemo(() => {
    const surface = new THREE.MeshPhysicalMaterial({
      emissive: "#12373f", emissiveIntensity: .08, metalness: .04, roughness: .1,
      side: THREE.DoubleSide, transparent: true, forceSinglePass: true,
      clearcoat: .94, clearcoatRoughness: .12
    });
    surface.onBeforeCompile = water.compile;
    return surface;
  }, [water]);
  // Both finishes use the same clearcoat program. Only the uniform changes.
  useLayoutEffect(() => { material.clearcoat = qualityProfile.tier === "low" ? .48 : .94; }, [material, qualityProfile.tier]);
  useEffect(() => () => material.dispose(), [material]);
  const reef = useMemo(createReef, []);
  const plants = useRef<THREE.InstancedMesh>(null);
  const wet = projection.deep.indices.length > 0 || projection.shallow.indices.length > 0;
  const submitted = useRef<THREE.Material | null>(null);
  useLayoutEffect(() => {
    if (paused || !wet || submitted.current === material || !shallow.current || !deep.current) return;
    return primeLakeSurface(shallow.current, deep.current, () => { submitted.current = material; });
  }, [material, wet, paused, shallowGeometry, deepGeometry]);
  useEffect(() => () => water.mirror.dispose(), [water]);
  const kelp = useMemo(() => wet ? createReefGeometry() : null, [wet]);
  useEffect(() => () => kelp?.dispose(), [kelp]);
  useLayoutEffect(() => {
    if (plants.current) reef.place(plants.current, groundPositions, projection.origin.x,
      projection.origin.z, (terrainRadius * 2 + 1) * WILDS_TILE_SIZE);
  }, [reef, groundPositions, projection, terrainRadius]);
  useFrame(({ clock, scene, gl, camera }, dt) => {
    if (paused) return;
    const field = wildsFieldForScene(scene);
    const reflect = wet && qualityProfile.tier !== "low" && (ground.index?.count ?? 0) <= 36_000;
    water.mirror.prepare(reflect ? ground : undefined, clock.elapsedTime, dt, gl, camera);
    if (plants.current?.count) reef.update(field, qualityProfile.reducedMotion);
    water.update(projection.origin.x, projection.origin.z,
      qualityProfile.reducedMotion ? 0 : clock.elapsedTime, scene, foliageWindForScene(scene), field, player);
  });
  useEffect(()=>()=>{shallowGeometry.dispose();deepGeometry.dispose();},[shallowGeometry,deepGeometry]);
  const position: [number, number, number] = [
    projection.origin.x - player.x,
    -terrainElevation,
    projection.origin.z - player.z
  ];
  return <group name="world-physical-water" position={position}>
    {kelp && <instancedMesh name="reef-gardens" ref={plants} args={[kelp, undefined, reefCapacity]} frustumCulled={false}>
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} onBeforeCompile={reef.compile} />
    </instancedMesh>}
    <mesh ref={shallow} geometry={shallowGeometry} name="world-shallow-water" raycast={raycastWildsSurface} visible={projection.shallow.indices.length > 0} receiveShadow material={material} />
    <mesh ref={deep} geometry={deepGeometry} name="world-deep-water" raycast={raycastWildsSurface} visible={projection.deep.indices.length > 0} receiveShadow material={material} />
  </group>;
}

function waterLayerGeometry(layer: WildsTerrainWaterLayer) {
  const geometry = new THREE.BufferGeometry();
  if (layer.shore) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(layer.shore, 2));
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(layer.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(layer.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(layer.positions.length > 65535 * 3 ? new Uint32Array(layer.indices) : new Uint16Array(layer.indices), 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function EcologyInstances({
  rootShade, foliageBreeze, paused,
  centerX, centerZ,
  kaiUPulse,
  bushes,
  flowers,
  palette,
  player,
  qualityProfile,
  rocks,
  siteRuntime,
  siteSpaceId,
  terrainElevation,
  trees
}: {
  rootShade: ReturnType<typeof createWildsRootShade>;
  foliageBreeze: ReturnType<typeof useWildsFoliageBreeze>;
  paused?: boolean;
  centerX: number;
  centerZ: number;
  kaiUPulse: number;
  bushes: Placement[];
  flowers: Placement[];
  palette?: WildsBiomeTile["canopy"];
  player: PlayState["player"];
  qualityProfile: WildsQualityProfile;
  rocks: Placement[];
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpaceId: string;
  terrainElevation: number;
  trees: Placement[];
}) {
  const readability = useWildsReadability();
  const rockTexture = useWildsRockTexture();
  const grassMap = useWildsNaturalTexture("grass");
  const petalMap = useWildsNaturalTexture("petal");
  const barkTexture = useWildsNaturalTexture("trunk"), leafTexture = useWildsNaturalTexture("canopy");
  const organic = useMemo(() => ({
    grass: createWildsFoliageBatch("grass"),
    flower: createWildsFlowerGeometry(),
    trunk: createWildsOrganicGeometry("trunk"),
    lower: createWildsFoliageBatch("canopy").scale(.72, .72, .72),
    upper: createWildsFoliageBatch("canopy").rotateY(2.399963).scale(.56, .56, .56),
    crown: createWildsFoliageBatch("crown").scale(.52, .52, .52),
    shrub: createWildsFoliageBatch("shrub"),
    stone: createWildsOrganicGeometry("stone")
  }), []);
  useEffect(() => () => Object.values(organic).forEach((geometry) => geometry.dispose()), [organic]);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const lowerCrowns = useRef<THREE.InstancedMesh>(null);
  const upperCrowns = useRef<THREE.InstancedMesh>(null);
  const middleCrowns = useRef<THREE.InstancedMesh>(null);
  const shrubMesh = useRef<THREE.InstancedMesh>(null);
  const rockMesh = useRef<THREE.InstancedMesh>(null);
  const flowerMesh = useRef<THREE.InstancedMesh>(null);
  const grassMesh = useRef<THREE.InstancedMesh>(null);
  const treeScale = useMemo(() => (item: Placement) => projectWildsTreePart(item, "trunk"), []);
  const crownScale = useMemo(() => (item: Placement) => projectWildsTreePart(item, "lower"), []);
  const upperCrownScale = useMemo(() => (item: Placement) => projectWildsTreePart(item, "upper"), []);
  const middleCrownScale = useMemo(() => (item: Placement) => projectWildsTreePart(item, "crown"), []);
  const shrubScale = useMemo(() => (item: Placement): [number, number, number] => [item.scale * 0.56, item.scale * 0.38, item.scale * 0.52], []);
  const flowerScale = useMemo(() => (item: Placement): [number, number, number] => [item.scale * 0.09, item.scale * 0.22, item.scale * 0.09], []);
  const grassScale = useMemo(() => (item: Placement): [number, number, number] => [item.scale * .46, item.scale * (qualityProfile.tier === "low" ? .29 : .36), item.scale * .46], [qualityProfile.tier]);
  // Instance transforms belong to a terrain tile, not each walking sample.
  // Translate their common parent as the player moves; rebuild buffers only
  // when the tile, resource state, or physical ground actually changes.
  // Anchor the batch to its source tiles. An urgent step across a seam
  // only translates the group until the next tile set actually arrives.
  const anchorX = centerX * WILDS_TILE_SIZE;
  const anchorZ = centerZ * WILDS_TILE_SIZE;
  const instanceAnchor = useMemo(() => ({ x: anchorX, z: anchorZ, origin:player.origin }), [anchorX, anchorZ, player.origin]);
  // Trunk and crown batches share one physical ground sample per tree. This
  // also keeps their work animation rooted on the same construction grade.
  const day = kaiCanopyDay(kaiUPulse);
  const leaves = useMemo(() => {
    const {season,progress} = canopySeason(day);
    // Blend at the day boundary without refreshing terrain or instance buffers.
    const spring = new THREE.Color("#a6dd68"), summer = new THREE.Color("#2b9850");
    const amber = new THREE.Color("#da8036"), frost = new THREE.Color("#b6d4d2");
    const tint = season==="spring" ? frost.lerp(spring,progress) :
      season==="summer" ? spring.lerp(summer,progress) :
      season==="autumn" ? summer.lerp(amber,progress) : amber.lerp(frost,progress);
    return {
      deep:new THREE.Color(palette?.deep ?? "#246b46").lerp(tint,.17),
      mid:new THREE.Color(palette?.mid ?? "#3d9250").lerp(tint,.34),
      crown:new THREE.Color(palette?.highlight ?? "#4f9f58").lerp(tint,.54),
      shrub:new THREE.Color(palette?.mid ?? "#468743").lerp(tint,.42),
      grass:new THREE.Color(palette?.highlight ?? "#5da857").lerp(tint,.25)
    };
  }, [day,palette?.deep,palette?.mid,palette?.highlight]);
  const meadowGround = useMemo(() => flowers.map(({ x, z }) => wildsSiteRuntimeGroundY(siteRuntime, siteSpaceId, x, z,
    wildsTerrainRelativeElevation(x, z, instanceAnchor, { anchorElevation: 0 }))), [flowers, siteRuntime, siteSpaceId, instanceAnchor]);
  const groundForTree = useMemo(() => {
    const samples = new WeakMap<Placement, number>();
    return (tree: Placement) => {
      const known = samples.get(tree);
      if (known !== undefined) return known;
      const { x, z } = tree;
      const height = wildsSiteRuntimeGroundY(siteRuntime, siteSpaceId, x, z,
        wildsTerrainRelativeElevation(x, z, instanceAnchor, { anchorElevation: 0 }));
      samples.set(tree, height);
      return height;
    };
  }, [siteRuntime, siteSpaceId, instanceAnchor]);
  const treeGround = useMemo(() => trees.map(groundForTree), [trees, groundForTree]);
  const treeClearRadius = 13.6;
  useInstances(trunks, trees, instanceAnchor, 0, .64, treeScale, treeClearRadius, siteRuntime, siteSpaceId, "timber", readability.motionScale === 0, treeGround, paused);
  useInstances(lowerCrowns, trees, instanceAnchor, 0, 1.65, crownScale, treeClearRadius, siteRuntime, siteSpaceId, "timber", readability.motionScale === 0, treeGround, paused);
  useInstances(upperCrowns, trees, instanceAnchor, 0, 2.16, upperCrownScale, treeClearRadius, siteRuntime, siteSpaceId, "timber", readability.motionScale === 0, treeGround, paused);
  useInstances(middleCrowns, trees, instanceAnchor, 0, 2.68, middleCrownScale, treeClearRadius, siteRuntime, siteSpaceId, "timber", readability.motionScale === 0, treeGround, paused);
  useInstances(shrubMesh, bushes, instanceAnchor, 0, 0.23, shrubScale, 1.45, siteRuntime, siteSpaceId);
  useInstances(rockMesh, rocks, instanceAnchor, 0, 0, wildsStonePose, 1.2, siteRuntime, siteSpaceId, "stone", readability.motionScale === 0, undefined, paused);
  useInstances(flowerMesh, flowers, instanceAnchor, 0, 0.15, flowerScale, 0, siteRuntime, siteSpaceId, undefined, false, meadowGround);
  useInstances(grassMesh, flowers, instanceAnchor, 0, -GROUND_CLEARANCE - .025, grassScale, .8, siteRuntime, siteSpaceId, undefined, false, meadowGround);

  const shadeLayout = useMemo(() => ({rootShade, instanceAnchor, bushes, flowers, siteRuntime, siteSpaceId, tier: qualityProfile.tier}),
    [rootShade, instanceAnchor, bushes, flowers, siteRuntime, siteSpaceId, qualityProfile.tier]);
  const shaded = useRef<{layout: typeof shadeLayout; trees: Placement[]; rocks: Placement[]} | null>(null);
  useLayoutEffect(() => {
    const previous = shaded.current;
    shaded.current = {layout: shadeLayout, trees, rocks};
    const radius = shadeLayout.tier === "low" ? 2 : shadeLayout.tier === "medium" ? 3 : 4;
    let change: {mesh: THREE.InstancedMesh; index: number} | undefined;
    function oneSite(before: Placement[], after: Placement[], mesh: THREE.InstancedMesh) {
      if (before === after) return true;
      if (before.length !== after.length) return false;
      for (let i=0; i<before.length; i++) {
        const a=before[i], b=after[i];
        if (a === b || a.resourceBody && a.resourceBody === b.resourceBody) continue;
        if (change || a.x !== b.x || a.z !== b.z) return false;
        change = {mesh, index:i};
      }
      return true;
    }
    if (previous?.layout === shadeLayout && oneSite(previous.trees, trees, trunks.current!) &&
        oneSite(previous.rocks, rocks, rockMesh.current!)) {
      if (!change) return;
    } else change = undefined;
    rootShade.place(radius, trunks.current!, lowerCrowns.current!, shrubMesh.current!, rockMesh.current!, grassMesh.current!, change);
  }, [shadeLayout, rootShade, trees, rocks]);

  // Only the parent translates on a step. Placement changes still update
  // the same eight refs above, without reconciling every material per step.
  const meshes = useMemo(() => (
    <>
      <instancedMesh args={[undefined, undefined, instanceCapacity(trees.length)]} castShadow geometry={organic.trunk} name="ecology-trunk" ref={trunks}>
        <meshStandardMaterial vertexColors map={barkTexture} onBeforeCompile={wildsBarkRelief} color="#aa835b" roughness={0.94} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(trees.length)]} castShadow geometry={organic.lower} name="ecology-lower" ref={lowerCrowns}>
        <meshStandardMaterial side={THREE.DoubleSide} alphaTest={.42} onBeforeCompile={foliageBreeze.canopy} vertexColors map={leafTexture} color={leaves.deep} emissive="#123c27" emissiveIntensity={.05 + readability.darkness * .15} roughness={0.82} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(trees.length)]} geometry={organic.upper} name="ecology-upper" ref={upperCrowns}>
        <meshStandardMaterial side={THREE.DoubleSide} alphaTest={.42} onBeforeCompile={foliageBreeze.canopy} vertexColors map={leafTexture} color={leaves.mid} emissive="#174c2d" emissiveIntensity={.05 + readability.darkness * .16} roughness={0.78} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(trees.length)]} geometry={organic.crown} name="ecology-crown" ref={middleCrowns}>
        <meshStandardMaterial side={THREE.DoubleSide} alphaTest={.42} onBeforeCompile={foliageBreeze.canopy} vertexColors map={leafTexture} color={leaves.crown} emissive="#1b512d" emissiveIntensity={.04 + readability.darkness * .14} roughness={.8} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(bushes.length)]} geometry={organic.shrub} name="ecology-shrub" ref={shrubMesh}>
        <meshStandardMaterial side={THREE.DoubleSide} alphaTest={.42} onBeforeCompile={foliageBreeze.canopy} vertexColors map={leafTexture} color={leaves.shrub} emissive="#174329" emissiveIntensity={.04 + readability.darkness * .12} roughness={0.88} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(rocks.length)]} receiveShadow geometry={organic.stone} name="ecology-stone" ref={rockMesh}>
        <meshStandardMaterial vertexColors map={rockTexture} onBeforeCompile={weatherWildsStone} color="#b8bcb0" roughness={0.98} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(flowers.length)]} ref={flowerMesh} geometry={organic.flower}>
        <meshStandardMaterial vertexColors map={petalMap} alphaTest={.36} side={THREE.DoubleSide} onBeforeCompile={foliageBreeze.flower} customProgramCacheKey={() => "wilds-grass"} color="#ffd66f" emissive="#ff8da6" emissiveIntensity={0.12} roughness={0.7} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, instanceCapacity(flowers.length)]} ref={grassMesh} geometry={organic.grass}>
        <meshStandardMaterial vertexColors map={grassMap} alphaTest={.36} onBeforeCompile={foliageBreeze.grass} customProgramCacheKey={() => "wilds-grass"} side={THREE.DoubleSide} color={leaves.grass} roughness={.96} />
      </instancedMesh>
    </>
  ), [barkTexture, bushes.length, flowers.length, foliageBreeze, grassMap, petalMap, leafTexture, leaves, organic,
    readability.darkness, rockTexture, rocks.length, trees.length]);
  return <group position={[anchorX - player.x, -terrainElevation, anchorZ - player.z]}>{meshes}</group>;
}

function Landmark({ player, terrainElevation, tile }: { player: PlayState["player"]; terrainElevation: number; tile: Tile }) {
  const worldX = tile.tileX * WILDS_TILE_SIZE + WILDS_TILE_SIZE * 0.7;
  const worldZ = tile.tileZ * WILDS_TILE_SIZE + WILDS_TILE_SIZE * 0.72;
  const floor = useMemo(() => wildsTerrainElevation(worldX, worldZ), [worldX, worldZ]);
  const position: [number, number, number] = [
    worldX - player.x,
    wildsTerrainRelativeElevation(worldX, worldZ, player, { actorElevation: floor, anchorElevation: terrainElevation }),
    worldZ - player.z
  ];
  return (
    <group position={position} rotation={[0, tile.landmark.rotation, 0]} scale={tile.landmark.scale}>
      {tile.landmark.kind === "hearttree-sanctum" ? <HearttreeSanctum /> : null}
      {tile.landmark.kind === "root-arch" ? <RootArch /> : null}
      {tile.landmark.kind === "spring" ? <SpringLandmark /> : null}
    </group>
  );
}

const HearttreeSanctum = memo(function HearttreeSanctum() {
  const bark = useWildsNaturalTexture("trunk"), leaves = useWildsNaturalTexture("canopy");
  const crown = useMemo(() => createWildsFoliageBatch("canopy").scale(.9,.9,.9), []);
  useEffect(() => () => crown.dispose(),[crown]);
  return (
    <group name="hearttree-sanctum">
      {[-1, -0.5, 0, 0.5, 1].map((side) => (
        <mesh key={side} position={[side * 0.7, 0.18, 0]} rotation={[0.1, side * 0.22, side * -0.72]}>
          <capsuleGeometry args={[0.16, 1.15 - Math.abs(side) * 0.25, 6, 10]} />
          <meshStandardMaterial map={bark} onBeforeCompile={wildsBarkRelief} color="#946b4a" roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[0, 1.72, 0]}>
        <cylinderGeometry args={[0.46, 0.78, 3.1, 10]} />
        <meshStandardMaterial map={bark} onBeforeCompile={wildsBarkRelief} color="#9a7954" roughness={0.93} />
      </mesh>
      <mesh position={[0, 1.38, 0.43]} scale={[0.54, 0.8, 0.24]}>
        <torusGeometry args={[0.42, 0.15, 10, 28]} />
        <meshStandardMaterial color="#23452f" emissive="#75e59c" emissiveIntensity={0.2} roughness={0.66} />
      </mesh>
      {([[-0.66, 3.08, 0], [0.6, 3.12, 0.05], [0, 3.52, -0.08]] as const).map((position, index) => (
        <mesh key={index} position={position} scale={[1.45, 0.86, 1.18]}>
          <primitive attach="geometry" object={crown} />
          <meshStandardMaterial map={leaves} vertexColors side={THREE.DoubleSide} alphaTest={.42} color={index === 2 ? "#4d9e51" : "#287149"} roughness={0.76} />
        </mesh>
      ))}
    </group>
  );
});

const ArenaOfEchoes = memo(function ArenaOfEchoes({ detail }: { detail: boolean }) {
  const rockTexture=useWildsRockTexture();
  const standard = useMemo(() => detail ? echoStandard() : null,[detail]);
  const crowd = useMemo(() => mergeDisposableGeometries([
    new THREE.CylinderGeometry(.92,.69,2.6,6).translate(0,-.55,0),
    new THREE.SphereGeometry(.69,7,5).translate(0,1.42,0)
  ]),[]);
  useEffect(() => () => standard?.dispose(), [standard]);
  useEffect(() => () => crowd.dispose(), [crowd]);
  const spectators = useRef<THREE.InstancedMesh>(null);
  const proofSeams = useRef<THREE.InstancedMesh>(null);
  const floorStones = useRef<THREE.InstancedMesh>(null);
  const archColumns = useRef<THREE.InstancedMesh>(null);
  const archCrowns = useRef<THREE.InstancedMesh>(null);
  const archEmblems = useRef<THREE.InstancedMesh>(null);
  const archBanners = useRef<THREE.InstancedMesh>(null);
  const companion = useWildsCompanionAnchor();
  const cutaways = useRef<ReturnType<typeof prepareArenaCutaway>[]>([]);
  const line = useMemo(() => ({
    origin: new THREE.Vector3(), eye: new THREE.Vector3(), target: new THREE.Vector3(),
    lastEye: new THREE.Vector3(NaN, 0, 0), lastTarget: new THREE.Vector3(),
    friend: new THREE.Vector3(), lastFriend: new THREE.Vector3(), hadFriend: false
  }), []);
  useFrame(({camera}) => {
    if (!spectators.current) return;
    // All arena batches share an untranslated local frame inside the landmark.
    const {origin, eye, target, lastEye, lastTarget} = line;
    spectators.current.getWorldPosition(origin);
    eye.copy(camera.position).sub(origin);
    camera.getWorldDirection(target);
    const horizontal = Math.hypot(target.x, target.z);
    const reach = horizontal > .001 ? Math.hypot(camera.position.x, camera.position.z) / horizontal : 0;
    target.multiplyScalar(reach).add(eye);
    const actor = companion?.current;
    const visible = !!actor?.visible && actor.position.lengthSq() < 81;
    if (visible) {
      actor.getWorldPosition(line.friend).sub(origin);
      line.friend.y += .42;
    }
    if (eye.equals(lastEye) && target.equals(lastTarget) && visible === line.hadFriend &&
        (!visible || line.friend.equals(line.lastFriend))) return;
    lastEye.copy(eye);
    lastTarget.copy(target);
    line.hadFriend = visible;
    if (visible) line.lastFriend.copy(line.friend);
    for (const update of cutaways.current) update(eye, target, visible ? line.friend : undefined);
  });
  const arenaStoneMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    map: rockTexture,
    color: "#778075",
    emissive: "#163b29",
    emissiveIntensity: .04,
    metalness: 0,
    roughness: .94
  }), [rockTexture]);
  useEffect(()=>()=>arenaStoneMaterial.dispose(),[arenaStoneMaterial]);
  const arenaRingsGeometry = useMemo(() => mergeDisposableGeometries([7.5, 8.6, 10.35].map((radius, index) => {
    const geometry = new THREE.TorusGeometry(radius, index === 2 ? .34 : .16, 8, 72);
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    // Recess the decorative bands into their tier so they can't cross legs.
    geometry.scale(1, .06, 1);
    geometry.translate(0, index === 0 ? arenaDeck : arenaBase.height, 0);
    const color = new THREE.Color(index === 2 ? "#17312d" : "#bfae67");
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count }, () => color.toArray()).flat(), 3));
    return geometry;
  })), []);
  useEffect(() => () => arenaRingsGeometry.dispose(), [arenaRingsGeometry]);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    const spectatorCount = detail ? 48 : 24;
    for (let index = 0; index < spectatorCount; index += 1) {
      const angle = index / spectatorCount * Math.PI * 2;
      const tier = index % 3;
      const build = .185 + .025 * Math.sin(index * 2.37);
      scale.set(build, (.54 + tier * .12) * (1 + .09 * Math.cos(index*4.73)), build);
      const section = Math.floor(index * 4 / spectatorCount);
      spectators.current?.setColorAt(index, new THREE.Color(section % 2 ? "#5d3246" : "#1e4c52").multiplyScalar(.65 + tier*.23));
      quaternion.setFromEuler(new THREE.Euler(0, -angle, (index % 5 - 2) * .025));
      matrix.compose(new THREE.Vector3(Math.cos(angle) * (9 + tier * .48), 1.12 + tier * .42, Math.sin(angle) * (9 + tier * .48)), quaternion, scale);
      spectators.current?.setMatrixAt(index, matrix);
    }
    if (spectators.current) {
      spectators.current.instanceMatrix.needsUpdate = true;
      if (spectators.current.instanceColor) spectators.current.instanceColor.needsUpdate = true;
    }
    for (let index = 0; index < 20; index += 1) {
      const angle = index / 20 * Math.PI * 2;
      scale.set(.055, .016, 2.2);
      quaternion.setFromEuler(new THREE.Euler(0, -angle, 0));
      matrix.compose(new THREE.Vector3(Math.cos(angle) * 3.9, .47, Math.sin(angle) * 3.9), quaternion, scale);
      proofSeams.current?.setMatrixAt(index, matrix);
    }
    proofSeams.current && (proofSeams.current.instanceMatrix.needsUpdate = true);
    const floorStoneCount = detail ? 36 : 20;
    for (let index = 0; index < floorStoneCount; index += 1) {
      const angle = index * GOLDEN_ANGLE;
      const radius = 1.7 + Math.sqrt((index + .5) / floorStoneCount) * 4.9;
      quaternion.setFromEuler(new THREE.Euler(0, angle + index * .17, 0));
      scale.set(.38 + index % 3 * .08, .016, .58 + index % 4 * .08);
      matrix.compose(new THREE.Vector3(Math.cos(angle) * radius, arenaDeck, Math.sin(angle) * radius), quaternion, scale);
      floorStones.current?.setMatrixAt(index, matrix);
    }
    floorStones.current && (floorStones.current.instanceMatrix.needsUpdate = true);

    const rotations = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    const root = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const child = new THREE.Matrix4();
    rotations.forEach((rotation, archIndex) => {
      root.makeRotationY(rotation);
      [-1, 1].forEach((side, sideIndex) => {
        const instanceIndex = archIndex * 2 + sideIndex;
        quaternion.setFromEuler(new THREE.Euler(0, 0, side * -.14));
        local.compose(position.set(side * 2.25, 2.25, -8.15), quaternion, scale.set(1, 1, 1));
        matrix.copy(root).multiply(local);
        archColumns.current?.setMatrixAt(instanceIndex, matrix);

        quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, side * .32));
        child.compose(position.set(side * -.42, 2.1, 0), quaternion, scale.set(1, 1, 1));
        matrix.copy(root).multiply(local).multiply(child);
        archCrowns.current?.setMatrixAt(instanceIndex, matrix);

        quaternion.identity();
        child.compose(position.set(0, -.55, .39), quaternion, scale.set(.55, 1.1, .12));
        matrix.copy(root).multiply(local).multiply(child);
        archEmblems.current?.setMatrixAt(instanceIndex, matrix);
        archEmblems.current?.setColorAt(instanceIndex, new THREE.Color(archIndex % 2 ? "#ff724f" : "#f7c948"));
      });

      quaternion.identity();
      local.compose(position.set(0, 3.35, -9), quaternion, scale.set(1, 1, 1));
      matrix.copy(root).multiply(local);
      archBanners.current?.setMatrixAt(archIndex, matrix);
      archBanners.current?.setColorAt(archIndex, new THREE.Color(archIndex % 2 ? "#f09c72" : "#67ecd2"));
    });
    [archColumns, archCrowns, archEmblems, archBanners].forEach((ref) => {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    });
    if (archEmblems.current?.instanceColor) archEmblems.current.instanceColor.needsUpdate = true;
    if (archBanners.current?.instanceColor) archBanners.current.instanceColor.needsUpdate = true;
    cutaways.current = [];
    for (const ref of [spectators, archColumns, archCrowns, archEmblems, archBanners]) {
      if (ref.current) cutaways.current.push(prepareArenaCutaway(ref.current));
    }
    line.lastEye.x = NaN;
  }, [detail, line]);
  return <group name="mortal-arena-world-anchor">
    <mesh receiveShadow position={[0, arenaBase.height / 2, 0]} name="arena-foundation"><cylinderGeometry args={[arenaBase.topRadius, arenaBase.bottomRadius, arenaBase.height, 64]} /><primitive attach="material" object={arenaStoneMaterial} /></mesh>
    <mesh receiveShadow position={[0, arenaBowl.centerY, 0]} name="arena-open-bowl"><cylinderGeometry args={[arenaBowl.topRadius, arenaBowl.bottomRadius, arenaBowl.height, 64]} /><meshStandardMaterial map={rockTexture} color="#81917b" emissive="#1c4930" emissiveIntensity={.06} metalness={.03} roughness={.92} /></mesh>
    <mesh position={[0, .455, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.25, 7.1, 64]} /><meshStandardMaterial map={rockTexture} color="#8a9a80" emissive="#205037" emissiveIntensity={.06} roughness={.84} /></mesh>
    <instancedMesh args={[undefined, undefined, detail ? 36 : 20]} ref={floorStones} name="arena-floor-stones">
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial map={rockTexture} color="#a5afa2" emissive="#1b3528" emissiveIntensity={.04} roughness={.99} />
    </instancedMesh>
    <instancedMesh args={[undefined, undefined, 20]} ref={proofSeams} name="arena-proof-seams"><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#ffe288" emissive="#f7c948" emissiveIntensity={1.6} metalness={.4} roughness={.28} /></instancedMesh>
    <mesh geometry={arenaRingsGeometry} name="arena-merged-tier-rings">
      <meshStandardMaterial color="#ffffff" emissive="#f7c948" emissiveIntensity={.16} metalness={.24} roughness={.66} vertexColors />
    </mesh>
    <instancedMesh args={[undefined, undefined, 8]} name="arena-split-arch-columns" ref={archColumns}>
      <cylinderGeometry args={[.42, .72, 4.5, 7]} />
      <primitive attach="material" object={arenaStoneMaterial} />
    </instancedMesh>
    <instancedMesh args={[undefined, undefined, 8]} name="arena-arch-crowns" ref={archCrowns}>
      <torusGeometry args={[1.48, .36, 7, 28, Math.PI * .58]} />
      <meshStandardMaterial color="#8f8357" emissive="#f7c948" emissiveIntensity={.2} metalness={.22} roughness={.62} />
    </instancedMesh>
    <instancedMesh args={[undefined, undefined, 8]} name="arena-arch-emblems" ref={archEmblems}>
      <octahedronGeometry args={[.7, 0]} />
      <meshStandardMaterial color="#ffffff" emissive="#f7c948" emissiveIntensity={.76} roughness={.34} vertexColors />
    </instancedMesh>
    {standard ? <instancedMesh args={[standard, undefined, 4]} name="arena-arch-banners" ref={archBanners}>
      <meshStandardMaterial color="#ffffff" emissive="#f7c948" emissiveIntensity={.22} side={THREE.DoubleSide} roughness={.72} vertexColors />
    </instancedMesh> : null}
    <instancedMesh args={[crowd, undefined, detail ? 48 : 24]} ref={spectators} name="arena-spectator-silhouettes"><meshStandardMaterial color="#ffffff" emissive="#1e5941" emissiveIntensity={.22} roughness={.92} /></instancedMesh>
    <mesh position={[0, arenaDeck, 0]} scale={[1, 1, .14]} rotation={[-Math.PI / 2, 0, 0]} name="arena-canonical-seal"><torusGeometry args={[1.1, .095, 8, 48]} /><meshStandardMaterial color="#fff0a8" emissive="#f7c948" emissiveIntensity={1.8} metalness={.46} roughness={.22} /></mesh>
  </group>;
});

const PrismArcade = memo(function PrismArcade() {
  return <group name="prism-arcade-building">
    <mesh receiveShadow position={[0, .22, 0]}><cylinderGeometry args={[4.2, 4.6, .44, 8]} /><meshStandardMaterial color="#26384c" metalness={.28} roughness={.52} /></mesh>
    {([-1.8, 0, 1.8] as const).map((x, index) => <group key={x} position={[x, 0, index === 1 ? 0 : .45]}>
      <mesh position={[0, 2.25 + (index === 1 ? .8 : 0), 0]} rotation={[0, index * .45, 0]}>
        <octahedronGeometry args={[index === 1 ? 1.15 : .88, 1]} />
        <meshPhysicalMaterial color={index === 1 ? "#ff72bf" : "#72dfff"} emissive={index === 1 ? "#ff72bf" : "#72dfff"} emissiveIntensity={1.15} metalness={.18} roughness={.22} clearcoat={.7} transparent opacity={.92} />
      </mesh>
      <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[.3, .48, 2.1, 8]} /><meshStandardMaterial color="#1d2637" emissive="#7b4fc4" emissiveIntensity={.34} /></mesh>
    </group>)}
    <mesh position={[-2.55, 1.65, -2.55]} rotation={[0, Math.PI / 4, 0]}><torusGeometry args={[1.25, .2, 10, 38]} /><meshStandardMaterial color="#ff72bf" emissive="#ff72bf" emissiveIntensity={1.4} metalness={.35} roughness={.25} /></mesh>
  </group>;
});

const RootArch = memo(function RootArch() {
  const bark = useWildsNaturalTexture("trunk");
  const leaf = useWildsNaturalTexture("leaf");
  const wood = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(1.18, .22, 10, 32, Math.PI).translate(0, 1.14, 0)];
    for (const side of [-1, 1]) {
      parts.push(new THREE.CylinderGeometry(.18, .3, 1.3, 8).translate(side * 1.17, .54, 0));
    }
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((part) => part.dispose());
    return merged;
  }, []);
  useEffect(() => () => wood.dispose(), [wood]);
  return <group name="root-arch">
    <mesh geometry={wood}>
      <meshStandardMaterial map={bark} onBeforeCompile={wildsBarkRelief} color="#91775a" roughness={.94} />
    </mesh>
    {[-1, 1].map((side) => <mesh key={side} position={[side * 1.25, .82, .18]}>
      <dodecahedronGeometry args={[.28, 0]} />
      <meshStandardMaterial map={leaf} color="#78965a" roughness={.86} />
    </mesh>)}
  </group>;
});

const SpringLandmark = memo(function SpringLandmark() {
  const stone = useWildsRockTexture();
  const pebbles = useMemo(() => createWildsOrganicGeometry("stone").scale(.52,.52,.52),[]);
  useEffect(() => () => pebbles.dispose(), [pebbles]);
  const springStones = useRef<THREE.InstancedMesh>(null);
  const springReeds = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const stoneScale = new THREE.Vector3(0.34, 0.22, 0.48);
    for (let index = 0; index < 11; index += 1) {
      const angle = (index / 11) * Math.PI * 2;
      quaternion.setFromEuler(new THREE.Euler(0, angle, 0));
      matrix.compose(new THREE.Vector3(Math.cos(angle) * 1.05, 0.14, Math.sin(angle) * 1.05), quaternion, stoneScale);
      springStones.current?.setMatrixAt(index, matrix);
    }
    [-0.72, -0.48, 0.58, 0.82].forEach((x, index) => {
      quaternion.setFromEuler(new THREE.Euler(0, 0, x * 0.15));
      matrix.compose(new THREE.Vector3(x, 0.38, 0.76), quaternion, new THREE.Vector3(1, 1, 1));
      springReeds.current?.setMatrixAt(index, matrix);
    });
    if (springStones.current) springStones.current.instanceMatrix.needsUpdate = true;
    if (springReeds.current) springReeds.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group name="spring-landmark">
      <mesh receiveShadow position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.08, 28]} />
        <meshPhysicalMaterial color="#57b8c8" roughness={0.18} metalness={0.02} clearcoat={0.8} />
      </mesh>
      <instancedMesh args={[undefined, undefined, 11]} ref={springStones}>
        <primitive attach="geometry" object={pebbles} />
        <meshStandardMaterial vertexColors map={stone} onBeforeCompile={weatherWildsStone} color="#adbbae" roughness={.92} />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, 4]} ref={springReeds}>
        <capsuleGeometry args={[.045, .62, 3, 6]} />
        <meshStandardMaterial color="#4a9852" roughness={0.83} />
      </instancedMesh>
    </group>
  );
});
