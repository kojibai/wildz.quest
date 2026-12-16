"use client";

import {wildsBuildSceneryClearedAt} from './wilds-build-scenery';
import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { WildsResourceSource } from "./wilds-resource-authority";
import { createWildsResourceCapacityReader } from "./wilds-resource-placements";
import type { WildsWorldProjection } from "./wilds-world-state";
import type { WildsStructureV1 } from "./wilds-steward-construction";
import { projectWildsTerrainActorPosition } from "./wilds-terrain-rendering";
import { sampleWildsTerrain } from "./wilds-terrain-authority";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { projectWildsResourceAffordance } from "./wilds-resource-affordance";
import { projectWildsHarvestWorkPhase, projectWildsWorkPresentation, type WildsActiveWorkSource } from "./wilds-work-presentation";
import { useWildsReadability } from "./WildsReadabilityContext";
import { constructionSourcesNear, type WildsStewardPlacement } from "./wilds-steward-craft";
import { createWildsProximityIndex } from "./wilds-proximity-index";
import type { WildsConstructionSiteV1 } from "./wilds-construction-site";
import { wildsConstructionOccludesCamera } from "./wilds-construction-camera";

function createGeometry() {
  return {
    timberRing: new THREE.TorusGeometry(.62, .055, 7, 24),
    stoneRing: new THREE.TorusGeometry(.62, .055, 7, 24),
    hayTuft: new THREE.ConeGeometry(.12, .7, 5),
    sourceHit: new THREE.CylinderGeometry(.72, .72, 3.8, 10),
    capacityPip: new THREE.SphereGeometry(.065, 6, 5),
    workChip: new THREE.OctahedronGeometry(.09, 0),
    foundation: new THREE.BoxGeometry(5.6, .4, 4.8),
    post: new THREE.CylinderGeometry(.16, .2, 2.5, 8),
    beam: new THREE.BoxGeometry(5.4, .22, .28),
    roof: new THREE.ConeGeometry(4.2, 1.25, 4),
    bridgeDeck: new THREE.BoxGeometry(3, .24, 8),
    bridgePlank: new THREE.BoxGeometry(2.86, .1, .62),
    bridgeRail: new THREE.BoxGeometry(.14, .14, 7.8),
    bridgePost: new THREE.CylinderGeometry(.1, .13, 1.05, 8),
    bridgeFooting: new THREE.CylinderGeometry(.22, .3, 1.2, 8),
    benchTop: new THREE.BoxGeometry(3.2, .24, 1.35),
    benchLeg: new THREE.BoxGeometry(.24, 1.25, .24),
    toolRack: new THREE.BoxGeometry(2.5, .12, .12),
    cacheBody: new THREE.BoxGeometry(2.5, 1.3, 1.65),
    cacheLid: new THREE.BoxGeometry(2.7, .2, 1.85),
    cacheBand: new THREE.BoxGeometry(.16, 1.38, 1.72),
    ghostMarker: new THREE.TorusGeometry(3.5, .045, 7, 48),
    siteMarker: new THREE.TorusGeometry(2.7, .065, 7, 48)
  };
}

function createMaterials() {
  return {
    sourceReady: new THREE.MeshStandardMaterial({ color: "#7ff0c5", emissive: "#287b5f", emissiveIntensity: .65 }),
    sourceApproach: new THREE.MeshStandardMaterial({ color: "#f1d676", emissive: "#8b6822", emissiveIntensity: .48 }),
    sourceCompanion: new THREE.MeshStandardMaterial({ color: "#bda6ff", emissive: "#5d3a9b", emissiveIntensity: .48 }),
    sourceRest: new THREE.MeshStandardMaterial({ color: "#8fdcff", emissive: "#286d89", emissiveIntensity: .44 }),
    sourceWorking: new THREE.MeshStandardMaterial({ color: "#efffbf", emissive: "#65a450", emissiveIntensity: .75 }),
    sourceRecovering: new THREE.MeshStandardMaterial({ color: "#617a72", emissive: "#1d3932", emissiveIntensity: .18, transparent: true, opacity: .56 }),
    sourceHit: new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: .001, depthWrite: false }),
    timberChip: new THREE.MeshStandardMaterial({ color: "#d59b61", emissive: "#78512d", emissiveIntensity: .32, roughness: .82 }),
    stoneChip: new THREE.MeshStandardMaterial({ color: "#b9ccc1", emissive: "#526b60", emissiveIntensity: .22, roughness: .96 }),
    hayBlade: new THREE.MeshStandardMaterial({ color: "#d9c76c", emissive: "#746522", emissiveIntensity: .3, roughness: .9 }),
    foundation: new THREE.MeshStandardMaterial({ color: "#68766e", roughness: .95 }),
    wood: new THREE.MeshStandardMaterial({ color: "#73513b", roughness: .88 }),
    roof: new THREE.MeshStandardMaterial({ color: "#275947", roughness: .78, side: THREE.DoubleSide }),
    bridgeWood: new THREE.MeshStandardMaterial({ color: "#8c6746", roughness: .9 }),
    bridgeEdge: new THREE.MeshStandardMaterial({ color: "#4f392c", roughness: .94 }),
    workshopWood: new THREE.MeshStandardMaterial({ color: "#6e4934", roughness: .82 }),
    workshopMetal: new THREE.MeshStandardMaterial({ color: "#77d9c4", emissive: "#1d584d", emissiveIntensity: .22, roughness: .58 }),
    cacheWood: new THREE.MeshStandardMaterial({ color: "#496153", roughness: .9 }),
    ghostValid: new THREE.MeshStandardMaterial({ color: "#87f4ce", emissive: "#34b98d", emissiveIntensity: .5, transparent: true, opacity: .38, depthWrite: false }),
    ghostInvalid: new THREE.MeshStandardMaterial({ color: "#ff887f", emissive: "#b83b38", emissiveIntensity: .42, transparent: true, opacity: .34, depthWrite: false }),
    sitePlaced: new THREE.MeshStandardMaterial({ color: "#79e6c0", emissive: "#277a61", emissiveIntensity: .52, roughness: .72 }),
    siteReady: new THREE.MeshStandardMaterial({ color: "#e5e889", emissive: "#807d28", emissiveIntensity: .62, roughness: .68 })
  };
}

type Geometry = ReturnType<typeof createGeometry>;
type Materials = ReturnType<typeof createMaterials>;

function writeConstructionStage(group: THREE.Group | null, progress: number, start: number, end: number) {
  if (!group) return;
  const local = Math.max(0, Math.min(1, (progress - start) / Math.max(.001, end - start)));
  const eased = 1 - Math.pow(1 - local, 3);
  group.visible = local > 0;
  group.scale.set(1, Math.max(.035, eased), 1);
}

import type { WorldPoint } from "./wilds-world-frame";
import { visibleBuildings } from "./wilds-construction-frame";

export function WildsStewardEnvironment({ activeWorkSource, placementPreview, livingWorld, player, terrainElevation, kaiUPulse, onInteractSource, companionWorkFamilies = [], companionReady = true, pending = false, siteRuntime, siteSpaceId }: {
  activeWorkSource?: WildsActiveWorkSource | null;
  placementPreview?: WildsStewardPlacement | null;
  livingWorld?: WildsWorldProjection | null;
  player: Readonly<WorldPoint>;
  terrainElevation: number;
  kaiUPulse: number;
  onInteractSource?: (source: WildsResourceSource) => void;
  companionWorkFamilies?: readonly string[];
  companionReady?: boolean;
  pending?: boolean;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpaceId: string;
}) {
  // The cell cache returns the same array throughout fractional movement.
  // Depend on that projection without closing over the moving player object.
  const nearbySources = siteSpaceId === "wildz.space.outer.v1" ? constructionSourcesNear(player) : null;
  const retired=useMemo(()=>new Set(Object.values(livingWorld?.buildingClearances??{}).flatMap(clearance=>clearance.sources.map(source=>source.sourceId))),[livingWorld?.buildingClearances]);
  const capacityAt = useMemo(createWildsResourceCapacityReader, []);
  const sources = useMemo(() => {
    const projected: Array<{ source: WildsResourceSource; availableCapacity: number }> = [];
    if (!nearbySources) return projected;
    for (const source of nearbySources) {
      if(retired.has(source.sourceId)||wildsBuildSceneryClearedAt(siteRuntime.physical.sceneryClearance??[],source.position.x,source.position.z,.7))continue;
      projected.push({ source, availableCapacity: capacityAt(source, livingWorld?.harvestedSources[source.sourceId], kaiUPulse) });
    }
    return projected;
  }, [capacityAt, kaiUPulse, livingWorld?.harvestedSources, nearbySources, retired, siteRuntime.physical.sceneryClearance]);
  const structureIndex = useMemo(() => createWildsProximityIndex(
    visibleBuildings(Object.values(livingWorld?.structures ?? {}),player.origin), (structure) => structure.structureId
  ), [livingWorld?.structures, player.origin]);
  const siteIndex = useMemo(() => createWildsProximityIndex(
    visibleBuildings(Object.values(livingWorld?.constructionSites ?? {}).filter((site) => site.stage !== "complete"),player.origin), (site) => site.siteId
  ), [livingWorld?.constructionSites, player.origin]);
  const structures = useMemo(() => structureIndex.near({ x: player.x, z: player.z }), [structureIndex, player.x, player.z]);
  const constructionSites = useMemo(() => siteIndex.near({ x: player.x, z: player.z }), [siteIndex, player.x, player.z]);
  const geometry = useMemo(createGeometry, []);
  const materials = useMemo(createMaterials, []);
  useEffect(() => () => {
    Object.values(geometry).forEach((item) => item.dispose());
    Object.values(materials).forEach((item) => item.dispose());
  }, [geometry, materials]);
  return <group name="wilds-steward-world">
    {placementPreview && siteSpaceId === "wildz.space.outer.v1" ? <StewardPlacementGhost geometry={geometry} materials={materials} player={player} preview={placementPreview} terrainElevation={terrainElevation} /> : null}
    {sources.map(({ source, availableCapacity }) => {
      const work = activeWorkSource?.sourceId === source.sourceId ? activeWorkSource : null;
      return <MemoResourceManifestation activeWorkSource={work} availableCapacity={availableCapacity} companionQualified={companionWorkFamilies.includes(source.requirements.creature)} companionReady={companionReady} geometry={geometry} key={source.sourceId} materials={materials} onInteract={onInteractSource} pending={pending && Boolean(work)} player={player} siteRuntime={siteRuntime} siteSpaceId={siteSpaceId} source={source} terrainElevation={terrainElevation} />;
    })}
    {constructionSites.map((site) => <PartialConstructionSite geometry={geometry} key={site.siteId} materials={materials} player={player} site={site} terrainElevation={terrainElevation} />)}
    {structures.map((structure) => structure.blueprint === "trail-bridge"
      ? <TrailBridge geometry={geometry} key={structure.structureId} materials={materials} player={player} structure={structure} terrainElevation={terrainElevation} />
      : structure.blueprint === "steward-workbench"
        ? <StewardWorkbench geometry={geometry} key={structure.structureId} materials={materials} player={player} structure={structure} terrainElevation={terrainElevation} />
        : structure.blueprint === "trail-cache"
          ? <TrailCache geometry={geometry} key={structure.structureId} materials={materials} player={player} structure={structure} terrainElevation={terrainElevation} />
          : <TrailShelter geometry={geometry} key={structure.structureId} materials={materials} player={player} structure={structure} terrainElevation={terrainElevation} />)}
  </group>;
}

function PartialConstructionSite({ geometry, materials, player, site, terrainElevation }: {
  geometry: Geometry;
  materials: Materials;
  player: Readonly<WorldPoint>;
  site: WildsConstructionSiteV1;
  terrainElevation: number;
}) {
  const position = projectWildsTerrainActorPosition(site.position, player, .03, { actorElevation: site.position.y, anchorElevation: terrainElevation });
  const rotation = site.rotationQuarterTurns * Math.PI / 2;
  const material = site.stage === "materials-ready" ? materials.siteReady : materials.sitePlaced;
  const scaleZ = site.blueprint === "trail-bridge" ? 1.45 : .9;
  return <group name={`construction-site-${site.siteId}`} position={position} rotation={[0, rotation, 0]} userData={{ interactable: "construction-site", siteId: site.siteId, stage: site.stage }}>
    <mesh geometry={geometry.siteMarker} material={material} position={[0, .05, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, scaleZ, 1]} />
    {[[-2.15, .62, -1.7], [2.15, .62, -1.7], [-2.15, .62, 1.7], [2.15, .62, 1.7]].map((point, index) => <mesh castShadow geometry={geometry.post} key={index} material={material} position={point as [number, number, number]} scale={[.62, .48, .62]} />)}
    {site.contributedLots.map((entry, index) => <mesh geometry={entry.kind === "timber" ? geometry.workChip : geometry.capacityPip} key={entry.lotId}
      material={entry.kind === "timber" ? materials.timberChip : materials.stoneChip} position={[-.75 + index % 3 * .75, .18 + Math.floor(index / 3) * .16, 0]} scale={[1.7, 1.7, 1.7]} />)}
  </group>;
}

function StewardPlacementGhost({ geometry, materials, player, preview, terrainElevation }: {
  geometry: Geometry;
  materials: Materials;
  player: Readonly<WorldPoint>;
  preview: WildsStewardPlacement;
  terrainElevation: number;
}) {
  const terrain = sampleWildsTerrain(preview.point.x, preview.point.z);
  const position = projectWildsTerrainActorPosition(
    { x: preview.point.x, z: preview.point.z },
    player,
    .04,
    { actorElevation: terrain.elevation, anchorElevation: terrainElevation }
  );
  const material = preview.valid ? materials.ghostValid : materials.ghostInvalid;
  const rotation = preview.rotationQuarterTurns * Math.PI / 2;
  return <group name={`steward-placement-ghost-${preview.blueprintId}`} position={position} rotation={[0, rotation, 0]} userData={{ previewOnly: true, valid: preview.valid }}>
    <mesh geometry={geometry.ghostMarker} material={material} position={[0, .04, 0]} rotation={[-Math.PI / 2, 0, 0]} />
    {preview.blueprintId === "trail-bridge" ? <>
      <mesh geometry={geometry.bridgeDeck} material={material} position={[0, .28, 0]} />
      {[-1.42, 1.42].map((x) => <mesh geometry={geometry.bridgeRail} key={x} material={material} position={[x, 1.05, 0]} />)}
    </> : preview.blueprintId === "steward-workbench" ? <>
      <mesh geometry={geometry.benchTop} material={material} position={[0, 1.35, 0]} />
      {[[-1.25, .65, -.48], [1.25, .65, -.48], [-1.25, .65, .48], [1.25, .65, .48]].map((point, index) => <mesh geometry={geometry.benchLeg} key={index} material={material} position={point as [number, number, number]} />)}
    </> : preview.blueprintId === "trail-cache" ? <>
      <mesh geometry={geometry.cacheBody} material={material} position={[0, .68, 0]} />
      <mesh geometry={geometry.cacheLid} material={material} position={[0, 1.43, 0]} />
    </> : <>
      <mesh geometry={geometry.foundation} material={material} position={[0, .24, 0]} />
      {[[-2.45, 1.55, -1.95], [2.45, 1.55, -1.95], [-2.45, 1.55, 1.95], [2.45, 1.55, 1.95]].map((point, index) => <mesh geometry={geometry.post} key={index} material={material} position={point as [number, number, number]} />)}
      <mesh geometry={geometry.roof} material={material} position={[0, 3.25, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1, 1, .82]} />
    </>}
  </group>;
}

function StewardWorkbench({ geometry, materials, player, structure, terrainElevation }: {
  geometry: Geometry; materials: Materials; player: Readonly<WorldPoint>;
  structure: Extract<WildsStructureV1, { blueprint: "steward-workbench" }>; terrainElevation: number;
}) {
  const position = projectWildsTerrainActorPosition(structure.position, player, 0, { actorElevation: structure.position.y, anchorElevation: terrainElevation });
  const rotation = structure.rotationQuarterTurns * Math.PI / 2;
  return <group name={`steward-workbench-${structure.structureId}`} position={position} rotation={[0, rotation, 0]} userData={{ interactable: "workbench", structureId: structure.structureId }}>
    <mesh castShadow receiveShadow geometry={geometry.benchTop} material={materials.workshopWood} position={[0, 1.35, 0]} />
    {[[-1.25, .65, -.48], [1.25, .65, -.48], [-1.25, .65, .48], [1.25, .65, .48]].map((point, index) => <mesh castShadow geometry={geometry.benchLeg} key={index} material={materials.workshopWood} position={point as [number, number, number]} />)}
    <mesh geometry={geometry.toolRack} material={materials.workshopMetal} position={[0, 1.62, 0]} />
  </group>;
}

function TrailCache({ geometry, materials, player, structure, terrainElevation }: {
  geometry: Geometry; materials: Materials; player: Readonly<WorldPoint>;
  structure: Extract<WildsStructureV1, { blueprint: "trail-cache" }>; terrainElevation: number;
}) {
  const position = projectWildsTerrainActorPosition(structure.position, player, 0, { actorElevation: structure.position.y, anchorElevation: terrainElevation });
  const rotation = structure.rotationQuarterTurns * Math.PI / 2;
  return <group name={`trail-cache-${structure.structureId}`} position={position} rotation={[0, rotation, 0]} userData={{ interactable: "trail-cache", structureId: structure.structureId }}>
    <mesh castShadow receiveShadow geometry={geometry.cacheBody} material={materials.cacheWood} position={[0, .68, 0]} />
    <mesh castShadow geometry={geometry.cacheLid} material={materials.workshopWood} position={[0, 1.43, 0]} />
    {[-.85, .85].map((x) => <mesh geometry={geometry.cacheBand} key={x} material={materials.workshopMetal} position={[x, .7, 0]} />)}
  </group>;
}

function ResourceManifestation({ activeWorkSource, geometry, materials, onInteract, player, source, terrainElevation, availableCapacity, companionQualified, companionReady, pending, siteRuntime, siteSpaceId }: {
  activeWorkSource?: WildsActiveWorkSource | null;
  geometry: Geometry;
  materials: Materials;
  onInteract?: (source: WildsResourceSource) => void;
  player: Readonly<WorldPoint>;
  source: WildsResourceSource;
  terrainElevation: number;
  availableCapacity: number;
  companionQualified: boolean;
  companionReady: boolean;
  pending: boolean;
  siteRuntime: WildsSiteRuntimeProjection;
  siteSpaceId: string;
}) {
  const timber = source.kind === "timber";
  const hay = source.kind === "hay";
  const actorElevation = useMemo(() => wildsSiteRuntimeGroundY(siteRuntime, siteSpaceId, source.position.x, source.position.z, source.position.y), [siteRuntime, siteSpaceId, source.position.x, source.position.y, source.position.z]);
  const position = projectWildsTerrainActorPosition(source.position, player, .05, { actorElevation, anchorElevation: terrainElevation });
  const distance = Math.hypot(source.position.x - player.x, source.position.z - player.z);
  const affordance = projectWildsResourceAffordance({ kind: timber ? "timber" : hay ? "hay" : "stone", distance, availableCapacity, pending, companionQualified, companionReady });
  const material = affordance.state === "ready" ? materials.sourceReady
    : affordance.state === "approach" ? materials.sourceApproach
      : affordance.state === "companion" ? materials.sourceCompanion
        : affordance.state === "rest" ? materials.sourceRest
          : affordance.state === "working" ? materials.sourceWorking
            : materials.sourceRecovering;
  const ratio = Math.max(0, Math.min(1, availableCapacity / source.capacity));
  return <group name={`steward-source-${source.sourceId}`} onClick={(event) => {
    if (!onInteract) return;
    // Invisible resource proxies widen touch targets, but visible food/wildlife
    // under the same touch owns its action rather than harvesting through it.
    if (event.object.name === "resource-tap-proxy" && event.intersections.some(hit => hit.object.userData.nourishment)) return;
    event.stopPropagation(); if (!pending) onInteract?.(source);
  }} position={position} userData={{ affordance: affordance.state, availableCapacity, capacity: source.capacity }}>
    <ResourceMarker geometry={geometry} materials={materials} material={material} timber={timber} hay={hay} ratio={ratio} />
    {activeWorkSource ? <ResourceWorkFragments activeWorkSource={activeWorkSource} geometry={geometry.workChip}
      material={timber ? materials.timberChip : hay ? materials.hayBlade : materials.stoneChip} height={timber ? .78 : .34} /> : null}
    <mesh name="resource-tap-proxy" geometry={geometry.sourceHit} material={materials.sourceHit} position={[0, timber ? 1.8 : hay ? .45 : .38, 0]} scale={timber ? [1, 1, 1] : [.72, hay ? .22 : .2, .72]} />
  </group>;
}

const MemoResourceManifestation = memo(ResourceManifestation);

const ResourceMarker = memo(function ResourceMarker({ geometry, materials, material, timber, hay, ratio }: {
  geometry: Geometry; materials: Materials; material: THREE.Material; timber: boolean; hay: boolean; ratio: number;
}) {
  return <>
    <mesh geometry={timber ? geometry.timberRing : geometry.stoneRing} material={material} position={[0, .055, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[.82 + ratio * .18, .82 + ratio * .18, 1]} />
    {hay ? <group name="hay-source-manifestation">
      {Array.from({ length: 9 }, (_, index) => { const angle = index / 9 * Math.PI * 2; return <mesh castShadow geometry={geometry.hayTuft} key={index} material={materials.hayBlade} position={[Math.cos(angle) * (.18 + index % 3 * .12), .34, Math.sin(angle) * (.18 + index % 3 * .12)]} rotation={[0, angle, (index % 2 ? 1 : -1) * .12]} />; })}
    </group> : null}
    {Array.from({ length: Math.ceil(ratio * 4) }, (_, index) => {
      const angle = index / 4 * Math.PI * 2;
      return <mesh geometry={geometry.capacityPip} key={index} material={material} position={[Math.cos(angle) * .78, .08, Math.sin(angle) * .78]} />;
    })}
  </>;
});

function ResourceWorkFragments({ activeWorkSource, geometry, material, height }: {
  activeWorkSource: WildsActiveWorkSource; geometry: THREE.BufferGeometry; material: THREE.Material; height: number;
}) {
  const readability = useWildsReadability();
  const impact = useRef<THREE.Group>(null);
  useFrame(() => {
    const group = impact.current;
    if (!group) return;
    const now = performance.now();
    if (projectWildsHarvestWorkPhase(activeWorkSource, now) !== "work") {
      group.visible = false;
      return;
    }
    const elapsedMs = now - (activeWorkSource.arrival?.atMs ?? activeWorkSource.startedAtMs);
    const work = projectWildsWorkPresentation({
      sourceId: activeWorkSource.sourceId, activeSourceId: activeWorkSource.sourceId, commandPending: true,
      commandSettled: false, elapsedMs: elapsedMs + 280, reducedMotion: readability.motionScale === 0
    });
    group.visible = work.impact > .02;
    group.rotation.y = elapsedMs * .006;
    group.scale.setScalar(.35 + work.impact * .9);
  });
  return <group name="work-impact-fragments" position={[0, height, 0]} ref={impact} visible={false}>
    {Array.from({ length: 6 }, (_, index) => {
      const angle = index / 6 * Math.PI * 2;
      return <mesh geometry={geometry} key={index} material={material} position={[Math.cos(angle) * (.2 + index * .035), .06 + (index % 3) * .08, Math.sin(angle) * (.2 + index * .035)]} rotation={[angle, angle * .5, 0]} />;
    })}
  </group>;
}

function TrailShelter({ geometry, materials, player, structure, terrainElevation }: {
  geometry: Geometry;
  materials: Materials;
  player: Readonly<WorldPoint>;
  structure: WildsStructureV1;
  terrainElevation: number;
}) {
  const foundation = useRef<THREE.Group>(null);
  const frame = useRef<THREE.Group>(null);
  const finish = useRef<THREE.Group>(null);
  const roof = useRef<THREE.Mesh>(null);
  const cameraPoint = useRef(new THREE.Vector3()), targetPoint = useRef(new THREE.Vector3());
  const roofBox = useMemo(() => {
    if (!geometry.roof.boundingBox) geometry.roof.computeBoundingBox();
    const box = geometry.roof.boundingBox!, center = box.getCenter(new THREE.Vector3()), halfExtents = box.getSize(new THREE.Vector3()).multiplyScalar(.5);
    return { center, halfExtents };
  }, [geometry]);
  const progress = useRef(0);
  useFrame(({ camera, controls }, delta) => {
    if (progress.current < 1) {
      progress.current = Math.min(1, progress.current + Math.min(delta, .05) * .9);
      writeConstructionStage(foundation.current, progress.current, 0, .28);
      writeConstructionStage(frame.current, progress.current, .2, .72);
      writeConstructionStage(finish.current, progress.current, .62, 1);
    }
    if (!roof.current) return;
    cameraPoint.current.copy(camera.position); roof.current.worldToLocal(cameraPoint.current);
    const target = (controls as { target?: THREE.Vector3 } | null)?.target;
    targetPoint.current.set(target?.x ?? 0, target?.y ?? .9, target?.z ?? 0); roof.current.worldToLocal(targetPoint.current);
    roof.current.visible = !wildsConstructionOccludesCamera(roofBox, cameraPoint.current, targetPoint.current);
  });
  const position = projectWildsTerrainActorPosition(structure.position, player, 0, { actorElevation: structure.position.y, anchorElevation: terrainElevation });
  const rotation = structure.rotationQuarterTurns * Math.PI / 2;
  return <group name={`trail-shelter-${structure.structureId}`} position={position} rotation={[0, rotation, 0]}>
    <group name="construction-stage-foundation" ref={foundation} scale={[1, .035, 1]}>
      <mesh castShadow receiveShadow geometry={geometry.foundation} material={materials.foundation} position={[0, .2, 0]} />
    </group>
    <group name="construction-stage-frame" ref={frame} scale={[1, .035, 1]} visible={false}>
      {[[-2.45, 1.55, -1.95], [2.45, 1.55, -1.95], [-2.45, 1.55, 1.95], [2.45, 1.55, 1.95]].map((point, index) => <mesh castShadow geometry={geometry.post} key={index} material={materials.wood} position={point as [number, number, number]} />)}
      <mesh castShadow geometry={geometry.beam} material={materials.wood} position={[0, 2.65, -1.95]} />
      <mesh castShadow geometry={geometry.beam} material={materials.wood} position={[0, 2.65, 1.95]} />
    </group>
    <group name="construction-stage-finish" ref={finish} scale={[1, .035, 1]} visible={false}>
      <mesh ref={roof} castShadow geometry={geometry.roof} material={materials.roof} position={[0, 3.25, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1, 1, .82]} />
    </group>
  </group>;
}

function TrailBridge({ geometry, materials, player, structure, terrainElevation }: {
  geometry: Geometry;
  materials: Materials;
  player: Readonly<WorldPoint>;
  structure: Extract<WildsStructureV1, { blueprint: "trail-bridge" }>;
  terrainElevation: number;
}) {
  const foundation = useRef<THREE.Group>(null);
  const frame = useRef<THREE.Group>(null);
  const finish = useRef<THREE.Group>(null);
  const progress = useRef(0);
  useFrame((_, delta) => {
    if (progress.current >= 1) return;
    progress.current = Math.min(1, progress.current + Math.min(delta, .05) * 1.1);
    writeConstructionStage(foundation.current, progress.current, 0, .25);
    writeConstructionStage(frame.current, progress.current, .18, .76);
    writeConstructionStage(finish.current, progress.current, .62, 1);
  });
  const position = projectWildsTerrainActorPosition(structure.position, player, 0, {
    actorElevation: structure.physical.deckY,
    anchorElevation: terrainElevation
  });
  const rotation = structure.rotationQuarterTurns * Math.PI / 2;
  const plankSlots = [-3.55, -2.85, -2.15, -1.45, -.75, -.05, .65, 1.35, 2.05, 2.75, 3.45];
  return <group name={`trail-bridge-${structure.structureId}`} position={position} rotation={[0, rotation, 0]}>
    <group name="construction-stage-foundation" ref={foundation} scale={[1, .035, 1]}>
      {[-1.12, 1.12].flatMap((x) => [-3.65, 3.65].map((z) => <mesh castShadow geometry={geometry.bridgeFooting} key={`footing-${x}-${z}`} material={materials.foundation} position={[x, -.62, z]} />))}
    </group>
    <group name="construction-stage-frame" ref={frame} scale={[1, .035, 1]} visible={false}>
      <mesh castShadow receiveShadow geometry={geometry.bridgeDeck} material={materials.bridgeEdge} position={[0, -.13, 0]} />
      {plankSlots.map((z, index) => <mesh castShadow receiveShadow geometry={geometry.bridgePlank} key={index} material={materials.bridgeWood} position={[0, .035, z]} />)}
    </group>
    <group name="construction-stage-finish" ref={finish} scale={[1, .035, 1]} visible={false}>
      {[-1.42, 1.42].map((x) => <mesh castShadow geometry={geometry.bridgeRail} key={`rail-${x}`} material={materials.bridgeEdge} position={[x, .72, 0]} />)}
      {[-1.42, 1.42].flatMap((x) => [-3.7, -1.25, 1.25, 3.7].map((z) => <mesh castShadow geometry={geometry.bridgePost} key={`post-${x}-${z}`} material={materials.bridgeEdge} position={[x, .48, z]} />))}
    </group>
  </group>;
}
