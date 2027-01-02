"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import { createAtlasRenderer } from "./graphics-startup";
import { Canvas, events as pointerEvents, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { nearbyAtlasDiscoveries } from "./wilds-atlas-discoveries";
import type {WildsExplorationAtlas} from "./wilds-exploration-atlas";
import type { SavedPlace } from "./wilds-saved-places";
import { House, Bookmark, Mountain, Waves, Gem, Move } from "lucide-react";
import { Html, MapControls, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { WildsFirstDrawPreparation } from "./WildsFirstDrawPreparation";
import { observeWildsFirstFrame } from "./wilds-first-frame";
import {WildsGraphicsLifecycle} from "../pwa/WildsGraphicsLifecycle";
import { WILDS_REGION_SIZE } from "./multiplayer-core";
import type { WildsCrewMapMarker } from "./wilds-crew-map";
import { wildsAtlasMapBounds, type WildsAtlasProjection } from "./wilds-world-atlas";
import type { WildsQualityProfile } from "./wilds-quality-profile";
import { atlasOverview, atlasOverviewHeights, atlasSurface, atlasSurfaceSteps, type AtlasSurface } from "./wilds-atlas-surface";
import { createAtlasReliefBinding } from "./wilds-atlas-relief";
import { mapHeight, sampleWildsTerrainForMap, type MapMountainCell } from "./wilds-map-terrain";
import { packAtlasMountains, overviewMountainCells, type RidgeUniforms } from "./wilds-atlas-mountains";
import { atlasScenery } from "./wilds-atlas-scenery";
import { createWildsResourcePlacementProjector } from "./wilds-resource-placements";
import { projectWildsTreePart } from "./wilds-tree-structure";
import { scheduleAfterPaint } from "./schedule-after-paint";
import { WILDS_MAJOR_ROUTES, WILDS_NAMED_REGIONS } from "./wilds-world-geography";
import {
  atlasLocalCoordinate,
  atlasWorldCoordinate,
  buildWildsAtlasRenderTiles,
  clipWildsAtlasRouteSegments,
  wildsAtlasContainsWorld,
  wildsAtlasProjectedBounds,
  wildsAtlasProjectedSpan,
} from "./wilds-atlas-render-tiles";
import { atlasScaleBar, atlasCameraFrame, atlasCameraOpeningFrame, atlasCameraOpeningLimits, preserveWildsAtlasCameraLimits, rebaseWildsAtlasCameraPose, resolveWildsAtlasCameraPose, translateWildsAtlasCamera, wildsAtlasCameraFar, wildsAtlasRotateSpeed, wildsAtlasTwistDelta } from "./wilds-atlas-camera";
import { CreationSurfacePreparation, useCreationRenderMaterials, WildsCreationDraftMesh, WildsCreationRenderPages } from "./creation/WildsCreationPreview";
import type { CreationPoint } from "./creation/types";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import type { WildsAtlasBuildPreview } from "./WildsAtlasBuilder";
import { selectWildsAtlasBuildingMeshes, type WildsAtlasBuildingMesh, type WildsAtlasBuildingSource } from "./wilds-atlas-building-meshes";

type AtlasInstruments = (north: number, scale: ReturnType<typeof atlasScaleBar>) => void;

const ATLAS_MAX_TERRAIN_VERTICES = 16_384;
const ATLAS_MAX_TERRAIN_TILES = 96;
const ATLAS_MAX_DETAIL_INSTANCES = 384;
const ATLAS_MAX_ROUTE_SEGMENTS = 64;
const ATLAS_CLICK_DRAG_THRESHOLD = 6;
type AtlasSceneryProps = {
  sceneryClearance?: readonly import("./wilds-build-scenery").WildsBuildSceneryFootprint[];
  harvestedSources?: import("./wilds-world-state").WildsWorldProjection["harvestedSources"];
  kaiUPulse?: number;
};

function atlasTerrainHeightScale(regionUnit: number) {
  // Use the same metre scale on all axes. Exaggerating a high, narrow
  // coastal formation hides the far shore behind a spike.
  return regionUnit / WILDS_REGION_SIZE;
}

export function atlasTerrainHeight(worldX: number, worldZ: number, regionUnit: number, origin?:WildsAtlasProjection["origin"]) {
  return mapHeight(worldX, worldZ,origin) * atlasTerrainHeightScale(regionUnit);
}

type ChartGrid = AtlasSurface & { mountains: Set<MapMountainCell> };

// On a cold open, create the graphics context and sample the surface in
// parallel. Keep partial geometry private. A cancelled request cannot mix
// its mountains with another chart, even when the player changes frames.
function useAtlasSurface(tiles: Parameters<typeof atlasSurface>[0], x: number, z: number, origin: WildsAtlasProjection["origin"]) {
  const request = useMemo(() => ({ tiles, x, z, origin }), [tiles, x, z, origin]);
  const [opening, setOpening] = useState<{ request: typeof request; grid: ChartGrid } | null>(null);
  const ready = opening !== null;
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    const mountains = new Set<MapMountainCell>();
    const work = atlasSurfaceSteps(request.tiles, request.x, request.z, ATLAS_MAX_TERRAIN_VERTICES, request.origin, mountains);
    async function sample() {
      let started = performance.now();
      while (!cancelled) {
        const step = work.next();
        if (step.done) {
          setOpening({ request, grid: { ...step.value, mountains } });
          return;
        }
        if (performance.now() - started >= 2) {
          await yieldWildzForeground();
          started = performance.now();
        }
      }
    }
    void sample().catch(error => {
      if (!cancelled) setOpening(() => { throw error; });
    });
    return () => { cancelled = true; };
  }, [ready, request]);
  // Panning an existing chart must never hide or retain an outdated mesh.
  const current = useMemo(() => {
    if (!opening || opening.request === request) return opening;
    const mountains = new Set<MapMountainCell>();
    const mesh = atlasSurface(request.tiles, request.x, request.z, ATLAS_MAX_TERRAIN_VERTICES, request.origin, mountains);
    return { request, grid: { ...mesh, mountains } };
  }, [opening, request]);
  useEffect(() => { if (current !== opening) setOpening(current); }, [current, opening]);
  return current?.grid;
}

export function WildsAtlasCanvas({
  projection: sourceProjection, discoveries, onOpenCave, savedPlaces, onPlace,
  sceneryClearance, harvestedSources, kaiUPulse,
  crewMarkers = [],
  currentPosition,
  qualityProfile,
  selectedId,
  selectedDrop,
  recenterRequest,
  recenterPosition,
  detailRecenter = false,
  northRequest,
  onInstruments,
  fitRequest,
  reducedMotion,
  active = true,
  preparing = false,
  buildingPreview,
  onDropBuild,
  creationPhysical,
  renderMapLayer,
  onReady,
  onSelectLandmark,
  onSelectTerrain
}: AtlasSceneryProps & {
  discoveries?:WildsExplorationAtlas;
  onOpenCave?:(key:string)=>void;
  savedPlaces?: readonly SavedPlace[];
  onPlace?: (place: SavedPlace)=>void;
  projection: WildsAtlasProjection;
  crewMarkers?: readonly WildsCrewMapMarker[];
  currentPosition: import("./wilds-world-frame").WorldPoint;
  qualityProfile: WildsQualityProfile;
  selectedId: string | null;
  selectedDrop: { x: number; z: number } | null;
  recenterRequest: number;
  recenterPosition?: { x: number; z: number };
  detailRecenter?: boolean;
  northRequest: number;
  onInstruments?: AtlasInstruments;
  fitRequest: number;
  reducedMotion: boolean;
  active?: boolean;
  preparing?: boolean;
  buildingPreview?: WildsAtlasBuildPreview | null;
  onDropBuild?: (position: { x: number; z: number }) => void;
  creationPhysical?: WildsAtlasBuildingSource;
  renderMapLayer?: (projection: WildsAtlasProjection) => ReactNode;
  onReady?: () => void;
  onSelectLandmark: (landmarkId: string) => void;
  onSelectTerrain: (position: { x: number; z: number }) => void;
}) {
  const [graphicsLost, setGraphicsLost] = useState(false);
  // A tap may arrive before the idle mount. Let the same live scene submit
  // its programs once and poll parallel links instead of forcing a GPU wait
  // from the input handler. The first real draw still owns map readiness.
  const [prepared, setPrepared] = useState(false);
  const finishPreparation = useCallback(() => setPrepared(true), []);
  const graphicsChange = useCallback((lost: boolean) => {
    setGraphicsLost(lost);
    if (lost) setPrepared(false);
  }, []);
  const [renderCenterRegion, setRenderCenterRegion] = useState(() => ({
    x: Math.floor(currentPosition.x / WILDS_REGION_SIZE) + .5,
    z: Math.floor(currentPosition.z / WILDS_REGION_SIZE) + .5
  }));
  const projection = useMemo(() => ({ ...sourceProjection, origin:currentPosition.origin, centerRegion: renderCenterRegion }), [sourceProjection, renderCenterRegion,currentPosition.origin]);
  const [surfaceCenter, setSurfaceCenter] = useState(renderCenterRegion);
  const [sceneryCenter,setSceneryCenter]=useState(renderCenterRegion);
  const focusSurface = useCallback((next: { x:number; z:number }) => {
    setSceneryCenter(old => Math.max(Math.abs(old.x-next.x),Math.abs(old.z-next.z)) < .5 ? old : next);
    setSurfaceCenter(old => Math.max(Math.abs(old.x-next.x),Math.abs(old.z-next.z)) < 6 ? old : next);
  }, []);
  const territory = projection.territory ?? projection.nodes;
  const tiles = useMemo(() => buildWildsAtlasRenderTiles(territory, {
    maxTiles: ATLAS_MAX_TERRAIN_TILES, maxSegmentsPerAxis: 1,
    maxVertices: ATLAS_MAX_TERRAIN_VERTICES
  }), [territory]);
  const surface = useAtlasSurface(tiles, surfaceCenter.x, surfaceCenter.z, currentPosition.origin);
  const visiblePlaces = useMemo(() => {
    const markers: {place: SavedPlace; height: number}[] = [];
    if (active && surface && savedPlaces) for (const place of savedPlaces) {
      const ground = surface.ground(place.position.x, place.position.z);
      if (ground) markers.push({place, height: ground.height});
      if (markers.length === 12) break;
    }
    return markers;
  }, [active, savedPlaces, surface]);
  const wonders=useMemo(()=>active && discoveries ? nearbyAtlasDiscoveries(discoveries,{
    x:sceneryCenter.x*WILDS_REGION_SIZE,z:sceneryCenter.z*WILDS_REGION_SIZE,origin:currentPosition.origin
  }) : [],[active,discoveries,sceneryCenter,currentPosition.origin]);
  // A pinch or drag must never also select a destination on release.
  const gesture = useRef({ pointers: new Map<number, { x: number; y: number }>(), moved: false });
  // OrbitControls owns wheel and pan directly. Only a building drag or
  // custom layer needs Fiber to pick geometry as the pointer moves.
  const pickMoves = useRef(false);
  pickMoves.current = Boolean(onDropBuild || renderMapLayer);
  const mapEvents = useCallback<typeof pointerEvents>(store => {
    const manager = pointerEvents(store);
    const handlers = manager.handlers;
    if (handlers) {
      const { onPointerMove, onWheel } = handlers;
      handlers.onPointerMove = event => { if (pickMoves.current) onPointerMove(event); };
      handlers.onWheel = event => { if (pickMoves.current) onWheel(event); };
    }
    return manager;
  }, []);
  const acceptTap = () => !gesture.current.moved;
  const atlasSparkleCount = reducedMotion ? 12 : Math.round(38 * qualityProfile.particles);
  // Drei converts string colors to fresh GPU attributes on each rerender.
  // Supply exactly one RGB triplet per sparkle for the lifetime of the batch.
  const sparkleColors = useMemo(()=>{
    const rgb=new Float32Array(atlasSparkleCount*3), tint=new THREE.Color("#b9fff0");
    for(let i=0;i<atlasSparkleCount;i++) tint.toArray(rgb,i*3);
    return rgb;
  },[atlasSparkleCount]);
  const atlasSpan = useMemo(()=>wildsAtlasProjectedSpan(territory,projection.regionUnit),[territory,projection.regionUnit]);
  const sparkleSpan = Math.max(16, Math.min(40, atlasSpan));
  const { gridCenterRegion, worldAdditions } = sourceProjection;
  const detailX = selectedDrop && detailRecenter ? Math.floor(selectedDrop.x / WILDS_REGION_SIZE) : gridCenterRegion.x;
  const detailZ = selectedDrop && detailRecenter ? Math.floor(selectedDrop.z / WILDS_REGION_SIZE) : gridCenterRegion.z;
  const buildingMeshes = useMemo(() => selectWildsAtlasBuildingMeshes({ gridCenterRegion: { x: detailX, z: detailZ }, worldAdditions }, creationPhysical), [detailX, detailZ, worldAdditions, creationPhysical]);
  const renderedBuildingIds = useMemo(() => new Set(buildingMeshes.map(building => building.id)), [buildingMeshes]);
  const viewBounds = useMemo(
    () => {
      const bounds = wildsAtlasMapBounds(wildsAtlasProjectedBounds(projection.territory ?? projection.nodes), projection.worldAdditions);
      return bounds.count === 0 ? projection.bounds : bounds;
    },
    [projection.bounds, projection.nodes, projection.territory, projection.worldAdditions]
  );
  return (
    <div className="wilds-atlas-canvas"
      onPointerDownCapture={event => {
        const state = gesture.current;
        if (state.pointers.size === 0) state.moved = false;
        state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (state.pointers.size > 1) state.moved = true;
      }}
      onPointerMoveCapture={event => {
        const start = gesture.current.pointers.get(event.pointerId);
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > ATLAS_CLICK_DRAG_THRESHOLD) gesture.current.moved = true;
      }}
      onPointerUpCapture={event => gesture.current.pointers.delete(event.pointerId)}
      onPointerCancelCapture={event => { gesture.current.moved = true; gesture.current.pointers.delete(event.pointerId); }}
    >
      <Canvas
        camera={{ fov: 40, near: 0.1, far: atlasCameraOpeningLimits(projection.regionUnit).far, position: [0, 9.6, 11.5] }}
        dpr={qualityProfile.dpr}
        resize={{ debounce: 0, scroll: false }}
        frameloop={!active || graphicsLost || !prepared ? "never" : reducedMotion ? "demand" : "always"}
        events={mapEvents}
        gl={createAtlasRenderer}
        onCreated={({ gl }) => {
          // Shader log reads synchronize the GPU on first use, as in the world.
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = .96;
        }}
        shadows={false}
      >
        <WildsGraphicsLifecycle surface="atlas" onLossChange={graphicsChange} />
        {surface && <AtlasAssembly active={active} preparing={preparing && !graphicsLost}
          onPrepare={!graphicsLost && !prepared && (active || preparing) ? finishPreparation : undefined}
          terrain={<>
            <color attach="background" args={["#061820"]} />
            {/* Atlas terrain must remain readable at every zoom; gameplay fog does not belong here. */}
            <ambientLight intensity={1.12} />
            <hemisphereLight color="#bffff0" groundColor="#071719" intensity={1.08} />
            <directionalLight color="#fff2a8" intensity={2.35} position={[4, 10, 3]} />
            <pointLight color="#71e8c3" intensity={24} position={[-5, 3, 2]} distance={16} />
            <pointLight color="#ff72bf" intensity={13} position={[6, 2, -5]} distance={13} />
            <ContinuousWorldSurface active={active} surface={surface} onSelectTerrain={position => { if (acceptTap()) onSelectTerrain(position); }} projection={projection} />
            <AtlasTerrainDetails surface={surface} projection={projection} qualityProfile={qualityProfile}
              center={sceneryCenter} localDetail={detailRecenter} sceneryClearance={sceneryClearance} harvestedSources={harvestedSources} kaiUPulse={kaiUPulse} placingBuild={Boolean(onDropBuild)} />
            {visiblePlaces.map(({place, height})=>{
              const {x,z}=place.position;
              const Icon=place.home?House:Bookmark;
              return <Html key={"saved/"+x+"/"+z} center wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[3,2]}
                position={[atlasLocalCoordinate(x,renderCenterRegion.x,projection.regionUnit),height*atlasTerrainHeightScale(projection.regionUnit)+.12,atlasLocalCoordinate(z,renderCenterRegion.z,projection.regionUnit)]}>
                <button className="wilds-atlas-wonder wilds-saved-marker" type="button" title={place.label} aria-label={"Show "+place.label}
                  onClick={e=>{e.stopPropagation();if(!e.detail || acceptTap())onPlace?.(place);}}>
                  <Icon size={16} aria-hidden="true"/>
                </button>
              </Html>;
            })}
            {wonders.map(marker=>{
              const {x,z}=marker.position;
              const ground=surface.ground(x,z);
              if (!ground) return null;
              const Icon=marker.kind==="cave"?Mountain:marker.kind==="falls"?Waves:Gem;
              return <Html key={marker.key} center wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[2,1]}
                position={[atlasLocalCoordinate(x,renderCenterRegion.x,projection.regionUnit),ground.height*atlasTerrainHeightScale(projection.regionUnit)+.04,atlasLocalCoordinate(z,renderCenterRegion.z,projection.regionUnit)]}>
                <button className="wilds-atlas-wonder" type="button" title={marker.name} aria-label={marker.kind==="cave" ? "Explore "+marker.name : "Inspect "+marker.name}
                  onClick={e=>{e.stopPropagation();if(marker.kind==="cave")onOpenCave?.(marker.key);else onSelectTerrain({x,z});}}>
                  <Icon size={16} aria-hidden="true"/>
                </button>
              </Html>;
            })}
            {renderMapLayer?.(projection)}
          </>}
          routes={!currentPosition.origin && (detailRecenter ? <MapRoutes projection={projection} compact /> : <MapRoutes projection={projection} />)}
        >
          {!currentPosition.origin && <RegionNames projection={projection} />}
          {!detailRecenter ? <LandmarkBeacons projection={projection} selectedId={selectedId} onSelect={(id, keyboard) => { if (keyboard || acceptTap()) onSelectLandmark(id); }} /> : null}
          {onDropBuild && !buildingPreview && <CreationSurfacePreparation />}
          {buildingPreview ? <AtlasBuildingPreview preview={buildingPreview} projection={projection} onDropBuild={onDropBuild} />
            : <DropPin surface={surface} position={selectedDrop} projection={projection} compact={detailRecenter} onDropBuild={onDropBuild} />}
          <CrewLights projection={projection} markers={crewMarkers} reducedMotion={reducedMotion} />
          <ExactPlayerLights projection={projection} />
          <PresenceLights projection={projection} />
          <TrainerLights projection={projection} />
          <WorldAdditionMarkers projection={projection} renderedBuildingIds={renderedBuildingIds} />
          {buildingMeshes.length ? <AtlasAdmittedBuildings buildings={buildingMeshes} projection={projection} /> : null}
          <CurrentPositionBeam surface={surface} position={currentPosition} projection={projection} compact={detailRecenter} />
          {/* Resize the group as charted land grows. Drei would otherwise
              replace the position attribute on the live geometry. */}
          <group scale={[sparkleSpan, 1, sparkleSpan]}>
            <Sparkles
              key={`wilds-atlas-sparkles-${atlasSparkleCount}`}
              count={atlasSparkleCount}
              color={sparkleColors}
              opacity={0.45}
              scale={[1, 5, 1]}
              size={1.5}
              speed={reducedMotion ? 0 : 0.2}
            />
          </group>
          <AtlasCameraRig
            preparing={preparing}
            bounds={viewBounds}
            centerRegion={projection.centerRegion}
            currentPosition={currentPosition}
            detailRecenter={detailRecenter}
            fitRequest={fitRequest}
            recenterPosition={recenterPosition}
            recenterRequest={recenterRequest}
            northRequest={northRequest}
            onInstruments={onInstruments}
            regionUnit={projection.regionUnit}
            onSurfaceCenterChange={focusSurface}
            onRenderCenterRegionChange={setRenderCenterRegion}
          />
          {active && !graphicsLost && onReady && <FirstVisibleAtlasFrame onReady={onReady} prepared={prepared} />}
        </AtlasAssembly>}
      </Canvas>
    </div>
  );
}

// A closed map shares the main thread with the live world. Let the browser
// present between creating the context, sampling ridge heights along the
// routes, mounting the remaining meshes and submitting the shader programs.
// Opening at any stage uses all layers immediately, in normal scene order.
function AtlasAssembly({ active, preparing, onPrepare, terrain, routes, children }: {
  onPrepare?: () => void;
  active: boolean;
  preparing: boolean;
  terrain: ReactNode;
  routes: ReactNode;
  children: ReactNode;
}) {
  const [phase, setPhase] = useState<"context" | "routes" | "scene" | "shaders">(active ? "shaders" : "context");
  useLayoutEffect(() => {
    if (phase === "shaders") return;
    if (active) { setPhase("shaders"); return; }
    if (!preparing) return;
    return scheduleAfterPaint(() => setPhase(phase === "context" ? "routes" : phase === "routes" ? "scene" : "shaders"));
  }, [active, preparing, phase]);
  const showScene = active || phase === "scene" || phase === "shaders";
  return <>
    {showScene && terrain}
    {(active || phase !== "context") && routes}
    {showScene && children}
    {onPrepare && phase === "shaders" && <WildsFirstDrawPreparation surface="atlas" suspended={false} onPrepared={onPrepare} />}
  </>;
}

function AtlasBuildingPreview({ preview, projection, onDropBuild }: {
  preview: WildsAtlasBuildPreview;
  projection: WildsAtlasProjection;
  onDropBuild?: (position: { x: number; z: number }) => void;
}) {
  const frame = useRef<THREE.Group>(null);
  return <AtlasBuildingFrame position={preview.pose.position} projection={projection} name="atlas-build-preview" frame={frame}>
    <WildsCreationDraftMesh geometry={preview.geometry} pose={preview.pose} viewer={preview.pose.position} />
    {onDropBuild ? <AtlasBuildDragHandle frame={frame} projection={projection} position={preview.pose.position} drop={onDropBuild} /> : null}
  </AtlasBuildingFrame>;
}

function AtlasAdmittedBuildings({ buildings, projection }: { buildings: readonly WildsAtlasBuildingMesh[]; projection: WildsAtlasProjection }) {
  const library = useCreationRenderMaterials();
  return <>{buildings.map(({ id, pose, chunks }) => <AtlasBuildingFrame key={id} position={pose.position} projection={projection} name={`atlas-built-mesh-${id}`}>
    <group position={[-pose.position.x, -pose.position.y, -pose.position.z]}>
      <WildsCreationRenderPages chunks={chunks} library={library} />
    </group>
  </AtlasBuildingFrame>)}</>;
}

function AtlasBuildDragHandle({ frame, projection, position, drop }: {
  frame: { readonly current: THREE.Group | null };
  projection: WildsAtlasProjection;
  position: { x: number; z: number };
  drop: (position: { x: number; z: number }) => void;
}) {
  const { camera, scene, gl, invalidate } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const drag = useRef<{ id: number; screenX: number; screenY: number; origin: THREE.Vector3; dx: number; dz: number } | null>(null);
  const point = (event: ReactPointerEvent) => {
    const terrain = scene.getObjectByName("continuous-world-map");
    if (!terrain) return null;
    const bounds = gl.domElement.getBoundingClientRect();
    pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObject(terrain, true)[0]?.point ?? null;
  };
  const target = (event: ReactPointerEvent) => {
    const hit = point(event), start = drag.current;
    if (!hit || !start) return null;
    const { centerRegion, regionUnit } = projection;
    const next = {
      x: Number(atlasWorldCoordinate(hit.x + start.dx, centerRegion.x, regionUnit).toFixed(2)),
      z: Number(atlasWorldCoordinate(hit.z + start.dz, centerRegion.z, regionUnit).toFixed(2)),
    };
    return wildsAtlasContainsWorld(projection.territory ?? projection.nodes, next) ? next : null;
  };
  const reset = () => {
    const start = drag.current;
    drag.current = null;
    if (!start || !frame.current) return;
    frame.current.position.copy(start.origin);
    invalidate();
  };

  return <Html center wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[3, 2]}>
    <button type="button" className="wilds-atlas-build-handle" aria-label="Drag build placement" title="Drag build placement"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || !frame.current) return;
        const hit = point(event);
        const origin = frame.current.position.clone();
        drag.current = { id: event.pointerId, origin, screenX: event.clientX, screenY: event.clientY, dx: hit ? origin.x - hit.x : 0, dz: hit ? origin.z - hit.z : 0 };
        event.currentTarget.setPointerCapture(event.pointerId);
        event.stopPropagation();
      }}
      onPointerMove={event => {
        if (event.pointerId !== drag.current?.id || !frame.current) return;
        const next = target(event);
        if (!next) return;
        const { centerRegion, regionUnit } = projection;
        frame.current.position.set(atlasLocalCoordinate(next.x, centerRegion.x, regionUnit),
          atlasTerrainHeight(next.x, next.z, regionUnit,projection.origin) + .015, atlasLocalCoordinate(next.z, centerRegion.z, regionUnit));
        invalidate();
      }}
      onPointerUp={event => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        const next = Math.hypot(event.clientX - start.screenX, event.clientY - start.screenY) > ATLAS_CLICK_DRAG_THRESHOLD ? target(event) : null;
        reset();
        if (next && (next.x !== position.x || next.z !== position.z)) drop(next);
      }}
      onLostPointerCapture={reset} onPointerCancel={reset}
      tabIndex={-1}><Move size={17} aria-hidden="true" /></button>
  </Html>;
}

function AtlasBuildingFrame({ position, projection, name, children, frame }: {
  position: CreationPoint; projection: WildsAtlasProjection; name: string; children: ReactNode;
  frame?: { readonly current: THREE.Group | null };
}) {
  const { x, z } = position;
  const { centerRegion, regionUnit } = projection;
  const worldScale = regionUnit / WILDS_REGION_SIZE;
  const terrainY = atlasTerrainHeight(x, z, regionUnit,projection.origin);
  return <group ref={frame} position={[atlasLocalCoordinate(x, centerRegion.x, regionUnit), terrainY + .01, atlasLocalCoordinate(z, centerRegion.z, regionUnit)]}
    scale={[worldScale, worldScale, worldScale]} name={name}>
    {children}
  </group>;
}

function FirstVisibleAtlasFrame({onReady, prepared}: {onReady: () => void; prepared: boolean}) {
  const get = useThree(state => state.get);
  const ready = useRef(onReady);
  const preparedAtOpen = useRef(prepared);
  ready.current = onReady;
  useLayoutEffect(() => {
    const root = get();
    const stop = observeWildsFirstFrame(root.scene, () => ready.current());
    // On a prepared root the canvas commit can present the live view now.
    // A new root still owns its normal first frame. Never advance the world.
    if (preparedAtOpen.current && root.internal.active && !root.gl.getContext().isContextLost()) {
      root.advance(root.clock.elapsedTime, false);
    }
    return stop;
  }, [get]);
  return null;
}

function AtlasCameraRig({
  preparing,
  bounds,
  centerRegion,
  currentPosition,
  detailRecenter,
  fitRequest,
  recenterRequest,
  recenterPosition,
  northRequest,
  onInstruments,
  regionUnit,
  onSurfaceCenterChange,
  onRenderCenterRegionChange
}: {
  preparing: boolean;
  bounds: WildsAtlasProjection["bounds"];
  centerRegion: WildsAtlasProjection["centerRegion"];
  currentPosition: import("./wilds-world-frame").WorldPoint;
  detailRecenter: boolean;
  fitRequest: number;
  recenterRequest: number;
  recenterPosition?: { x: number; z: number };
  northRequest: number;
  onInstruments?: AtlasInstruments;
  regionUnit: number;
  onSurfaceCenterChange: (center: { x: number; z: number }) => void;
  onRenderCenterRegionChange: (center: { x: number; z: number }) => void;
}) {
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const rebasing = useRef(false);
  const lastRecenterRequest = useRef(recenterRequest);
  const lastNorthRequest = useRef(northRequest);
  const lastFitRequest = useRef<number | null>(null);
  const { camera, invalidate, size, gl } = useThree();
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || !onInstruments || !(camera instanceof THREE.PerspectiveCamera)) return;
    const update = () => {
      const azimuth = orbit.getAzimuthalAngle();
      const north = Math.atan2(Math.sin(azimuth), Math.cos(azimuth) * Math.cos(orbit.getPolarAngle()));
      onInstruments(north, atlasScaleBar(camera.position.distanceTo(orbit.target), camera.getEffectiveFOV(), size.height, regionUnit));
    };
    update();
    orbit.addEventListener("change", update);
    return () => orbit.removeEventListener("change", update);
  }, [camera, onInstruments, regionUnit, size.height]);
  // Native map gestures: drag to pan, pinch to zoom, twist to turn. OrbitControls'
  // DOLLY_ROTATE rotates from the fingers' midpoint, not their angle.
  useEffect(() => {
    const element = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let previousAngle: number | null = null;
    const angle = () => {
      if (pointers.size !== 2) return null;
      const [a, b] = [...pointers.values()];
      return Math.hypot(b.x - a.x, b.y - a.y) < 24 ? null : Math.atan2(b.y - a.y, b.x - a.x);
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      previousAngle = angle();
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const nextAngle = angle();
      const orbit = controls.current;
      if (orbit && nextAngle !== null && previousAngle !== null && nextAngle !== previousAngle) {
        const delta = wildsAtlasTwistDelta(previousAngle, nextAngle);
        // Apply the exact finger angle; damping here would swallow small twists.
        const damping = orbit.enableDamping;
        orbit.enableDamping = false;
        orbit.setAzimuthalAngle(orbit.getAzimuthalAngle() + delta);
        orbit.enableDamping = damping;
        invalidate();
      }
      previousAngle = nextAngle;
    };
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      previousAngle = angle();
    };
    element.addEventListener("pointerdown", down);
    element.ownerDocument.addEventListener("pointermove", move);
    element.ownerDocument.addEventListener("pointerup", up);
    element.ownerDocument.addEventListener("pointercancel", up);
    element.addEventListener("lostpointercapture", up);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.ownerDocument.removeEventListener("pointermove", move);
      element.ownerDocument.removeEventListener("pointerup", up);
      element.ownerDocument.removeEventListener("pointercancel", up);
      element.removeEventListener("lostpointercapture", up);
    };
  }, [gl, invalidate]);
  const frame = useMemo(
    () => atlasCameraFrame({ bounds, centerRegion, regionUnit }, size),
    [bounds, centerRegion, regionUnit, size]
  );
  const openingFrame = useMemo(
    () => atlasCameraOpeningFrame({ centerRegion, currentPosition, regionUnit }, size),
    [centerRegion, currentPosition, regionUnit, size]
  );
  const limits = useRef<{ minDistance: number; maxDistance: number; far: number }>(atlasCameraOpeningLimits(regionUnit, frame));
  // Discovery expands scroll/pinch zoom immediately without moving the current view.
  limits.current = preserveWildsAtlasCameraLimits(limits.current, frame);
  const activeLimits = limits.current;
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.fov = frame.fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, frame.fov, invalidate]);
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !controls.current) return;
    const pose = resolveWildsAtlasCameraPose({
      current: {
        position: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.current.target.x, controls.current.target.y, controls.current.target.z]
      },
      frame,
      openingFrame,
      lastFitRequest: lastFitRequest.current,
      fitRequest
    });
    if (!preparing) lastFitRequest.current = fitRequest;
    if (!pose.fitted) return;
    const floating = rebaseWildsAtlasCameraPose({ centerRegion, current: pose, regionUnit, threshold: 96 });
    camera.position.set(...floating.position);
    controls.current.target.set(...floating.target);
    if (floating.rebased) onRenderCenterRegionChange({ ...floating.centerRegion });
    controls.current.update();
    invalidate();
  }, [camera, centerRegion, preparing, fitRequest, frame, invalidate, onRenderCenterRegionChange, openingFrame, regionUnit]);
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !controls.current) return;
    if (lastRecenterRequest.current === recenterRequest) return;
    lastRecenterRequest.current = recenterRequest;
    const focus = recenterPosition ?? { x: currentPosition.x, z: currentPosition.z };
    onSurfaceCenterChange({ x:focus.x/WILDS_REGION_SIZE,z:focus.z/WILDS_REGION_SIZE });
    const nextTarget = Object.freeze([
      atlasLocalCoordinate(focus.x, centerRegion.x, regionUnit),
      atlasTerrainHeight(focus.x, focus.z, regionUnit,currentPosition.origin),
      atlasLocalCoordinate(focus.z, centerRegion.z, regionUnit)
    ]) as readonly [number, number, number];
    const translated = translateWildsAtlasCamera({
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.current.target.x, controls.current.target.y, controls.current.target.z],
      nextTarget
    });
    let desired = translated;
    if (detailRecenter) {
      const target = new THREE.Vector3(...translated.target);
      const offset = new THREE.Vector3(...translated.position).sub(target);
      const detailDistance = THREE.MathUtils.clamp(regionUnit, limits.current.minDistance, limits.current.maxDistance);
      if (offset.length() > detailDistance) desired = { ...translated, position: offset.setLength(detailDistance).add(target).toArray() };
    }
    const floating = rebaseWildsAtlasCameraPose({ centerRegion, current: desired, regionUnit, threshold: 96 });
    camera.position.set(...floating.position);
    controls.current.target.set(...floating.target);
    if (floating.rebased) onRenderCenterRegionChange({ ...floating.centerRegion });
    controls.current.update();
    invalidate();
  }, [camera, centerRegion, currentPosition.x, currentPosition.z, currentPosition.origin, detailRecenter, invalidate, onRenderCenterRegionChange, onSurfaceCenterChange, recenterRequest, recenterPosition, regionUnit]);
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || lastNorthRequest.current === northRequest) return;
    lastNorthRequest.current = northRequest;
    // Consume residual gesture inertia before applying the explicit heading.
    const damping = orbit.enableDamping;
    orbit.enableDamping = false;
    orbit.update();
    orbit.enableDamping = damping;
    const radius = Math.hypot(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z);
    camera.position.x = orbit.target.x;
    camera.position.z = orbit.target.z + radius;
    orbit.update();
    invalidate();
  }, [camera, invalidate, northRequest]);
  useFrame(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const far = wildsAtlasCameraFar({
      position: [camera.position.x, camera.position.y, camera.position.z],
      bounds, centerRegion, regionUnit
    });
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  });
  useFrame(() => {
    if (rebasing.current || !(camera instanceof THREE.PerspectiveCamera) || !controls.current) return;
    if (Math.abs(controls.current.target.x) <= 96 && Math.abs(controls.current.target.z) <= 96) return;
    const floating = rebaseWildsAtlasCameraPose({
      centerRegion,
      current: {
        position: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.current.target.x, controls.current.target.y, controls.current.target.z]
      },
      regionUnit,
      threshold: 96
    });
    if (!floating.rebased) return;
    rebasing.current = true;
    camera.position.set(...floating.position);
    controls.current.target.set(...floating.target);
    onRenderCenterRegionChange({ ...floating.centerRegion });
    controls.current.update();
    rebasing.current = false;
    invalidate();
  });
  // Drei reconnects MapControls when its onEnd prop changes. Disposing during
  // a pinch drops the document pointerup listener and strands its active IDs.
  // Refresh only our observer when the floating render origin changes.
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    const finish = () => onSurfaceCenterChange({
      x: centerRegion.x + orbit.target.x / regionUnit,
      z: centerRegion.z + orbit.target.z / regionUnit
    });
    orbit.addEventListener("end", finish);
    return () => orbit.removeEventListener("end", finish);
  }, [centerRegion, onSurfaceCenterChange, regionUnit]);
  return <MapControls
    enableDamping={false}
    enablePan
    enableRotate
    makeDefault
    maxDistance={activeLimits.maxDistance}
    maxPolarAngle={Math.PI / 2 - .06}
    minDistance={activeLimits.minDistance}
    minPolarAngle={.05}
    mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
    panSpeed={1}
    ref={controls}
    rotateSpeed={wildsAtlasRotateSpeed(size)}
    screenSpacePanning={false}
    touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }}
    zoomSpeed={1}
    zoomToCursor
  />;
}

function TrainerLights({ projection }: { projection: WildsAtlasProjection }) {
  return <group name="atlas-trainers">{projection.trainers.map((trainer) => {
    const x = atlasLocalCoordinate(trainer.position[0], projection.centerRegion.x, projection.regionUnit);
    const z = atlasLocalCoordinate(trainer.position[2], projection.centerRegion.z, projection.regionUnit);
    return <group key={trainer.id} position={[x, .44, z]}>
      <mesh><capsuleGeometry args={[.11, .28, 4, 8]} /><meshStandardMaterial color="#fff2b0" emissive="#d9982b" emissiveIntensity={1.65} /></mesh>
      <mesh position={[0, -.17, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.22, .025, 6, 20]} /><meshBasicMaterial color="#f7d25b" /></mesh>
      {projection.zoom === "world" ? null : <Html center position={[0, .55, 0]} wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[2, 1]}><span className="wilds-atlas-trainer-label">{trainer.name} · Trainer</span></Html>}
    </group>;
  })}</group>;
}

function WorldAdditionMarkers({ projection, renderedBuildingIds }: { projection: WildsAtlasProjection; renderedBuildingIds: ReadonlySet<string> }) {
  return <group name="atlas-player-world-additions">{projection.worldAdditions.map((addition) => {
    const x = atlasLocalCoordinate(addition.position.x, projection.centerRegion.x, projection.regionUnit);
    const z = atlasLocalCoordinate(addition.position.z, projection.centerRegion.z, projection.regionUnit);
    const complete = addition.phase === "complete";
    const accent = complete ? "#71e8c3" : "#f7d25b";
    const label = addition.name ? `${addition.name} · ${addition.pieceCount ?? 0} pieces` : addition.blueprint.split("-").map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ");
    return <group key={addition.id} name={`atlas-world-addition-${addition.id}`} position={[x, atlasTerrainHeight(addition.position.x, addition.position.z, projection.regionUnit,projection.origin) + .12, z]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[.22, .025, 7, 24]} />
        <meshBasicMaterial color={accent} transparent opacity={complete ? .9 : .62} />
      </mesh>
      {addition.blueprint === "trail-bridge" ? <mesh position={[0, .13, 0]} scale={[.48, .08, .16]}>
        <boxGeometry />
        <meshStandardMaterial color={complete ? "#bf9a67" : "#9b814f"} emissive={accent} emissiveIntensity={complete ? .35 : .18} wireframe={!complete} />
      </mesh> : addition.blueprint === "trail-shelter" ? <group position={[0, .13, 0]}>
        <mesh scale={[.25, .18, .22]}><boxGeometry /><meshStandardMaterial color={complete ? "#8bbf99" : "#755f45"} emissive={accent} emissiveIntensity={complete ? .28 : .18} wireframe={!complete} /></mesh>
        <mesh position={[0, .2, 0]} rotation={[0, Math.PI / 4, 0]} scale={[.22, .16, .22]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color={complete ? "#d8c486" : "#8a7449"} emissive={accent} emissiveIntensity={.2} wireframe={!complete} /></mesh>
      </group> : renderedBuildingIds.has(addition.id) ? null : <mesh position={[0, .16, 0]} scale={addition.blueprint === "steward-workbench" ? [.34, .12, .2] : [.22, .22, .22]}>
        <boxGeometry />
        <meshStandardMaterial color={complete ? "#74b9a5" : "#8a7449"} emissive={accent} emissiveIntensity={complete ? .4 : .2} wireframe={!complete} />
      </mesh>}
      {projection.zoom === "world" ? null : <Html center position={[0, .58, 0]} wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[2, 1]}>
        <span className="wilds-atlas-trainer-label">{label}{complete ? "" : ` · ${Math.round(addition.progress * 100)}%`}</span>
      </Html>}
    </group>;
  })}</group>;
}

function ContinuousWorldSurface({ active, projection, surface, onSelectTerrain }: { active:boolean; surface: AtlasSurface & {mountains:Set<MapMountainCell>}; projection: WildsAtlasProjection; onSelectTerrain: (position: { x: number; z: number }) => void }) {
  const invalidate = useThree(state=>state.invalidate);
  const expanded = useRef("");
  const ridges = useMemo(() => {
    const {texture,mask} = packAtlasMountains(surface.mountains);
    return {ridgeGrid:{value:texture},ridgeMask:{value:mask}};
  },[surface]);
  useEffect(()=>{
    let cancel: (()=>void) | undefined;
    if (active && surface.distant.length && expanded.current!==ridges.ridgeGrid.value.uuid) {
      const cells = new Set(surface.mountains);
      const remaining = overviewMountainCells(surface,cells);
      const extend = () => {
        const until = performance.now()+3;
        do {
          const next = remaining.next();
          if (next.done) {
            if (cells.size === surface.mountains.size) return;
            const {texture,mask} = packAtlasMountains(cells);
            cells.clear();
            ridges.ridgeGrid.value.dispose();
            expanded.current=texture.uuid;
            ridges.ridgeGrid.value=texture;
            ridges.ridgeMask.value=mask;
            invalidate();
            return;
          }
          cells.add(next.value);
        } while(performance.now()<until);
        cancel = scheduleAfterPaint(extend);
      };
      cancel = scheduleAfterPaint(extend);
    }
    return ()=>cancel?.();
  },[active,surface,ridges,invalidate]);
  useEffect(()=>()=>ridges.ridgeGrid.value.dispose(),[ridges]);
  const relief = useMemo(() => surface.distant.length && surface.origin ? atlasOverviewHeights(surface) : null,[surface]);
  const nodesByRegion = useMemo(() => new Map(projection.nodes.map((node) => [`${node.regionX}:${node.regionZ}`, node])), [projection.nodes]);
  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > ATLAS_CLICK_DRAG_THRESHOLD) return;
    const destination = {
      x: Number(atlasWorldCoordinate(event.point.x, projection.centerRegion.x, projection.regionUnit).toFixed(2)),
      z: Number(atlasWorldCoordinate(event.point.z, projection.centerRegion.z, projection.regionUnit).toFixed(2))
    };
    if (!wildsAtlasContainsWorld(projection.territory ?? projection.nodes, destination)) return;
    onSelectTerrain(destination);
  };
  return <group name="continuous-world-map">
    {surface.vertices.length > 0 && <AtlasTerrainTile ridges={ridges} relief={relief} handleClick={handleClick} nodesByRegion={nodesByRegion} projection={projection} grid={surface} />}
    {surface.distant.length > 0 && <AtlasInstancedCellFallback ridges={ridges} relief={relief} handleClick={handleClick} surface={surface} projection={projection} />}
  </group>;
}

function AtlasTerrainTile({handleClick,nodesByRegion,projection,grid,relief,ridges}: {
  ridges: Omit<RidgeUniforms,"ridgeAnchor">;
  relief: ReturnType<typeof atlasOverviewHeights> | null;
  handleClick: (event: ThreeEvent<MouseEvent>) => void;
  nodesByRegion: ReadonlyMap<string, WildsAtlasProjection["nodes"][number]>;
  projection: WildsAtlasProjection;
  grid: AtlasSurface;
}) {
  const geometry = useMemo(() => {
    const count = grid.vertices.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const samples = new Float32Array(count * 4);
    const lowland = new THREE.Color("#457754");
    const highland = new THREE.Color("#9caa68");
    const scree = new THREE.Color("#b3ad94");
    const color = new THREE.Color();
    const biome = new THREE.Color();
    const edges = new Float32Array(count);
    const verticalScale = atlasTerrainHeightScale(projection.regionUnit);
    let i = 0;
    let regionX = NaN, regionZ = NaN;
    for (const vertex of grid.vertices) {
      const {x,z,elevation,slope,sun} = vertex;
      const rx = grid.left+Math.floor(x), rz = grid.top+Math.floor(z);
      if (rx !== regionX || rz !== regionZ) {
        regionX = rx;
        regionZ = rz;
        biome.set(nodesByRegion.get(`${rx}:${rz}`)?.biome.ground.base ?? "#3f8a50");
      }
      edges[i] = vertex.edge;
      color.copy(lowland).lerp(highland, THREE.MathUtils.smoothstep(elevation, 1, 11))
        .lerp(biome, .16)
        .lerp(scree, Math.max(THREE.MathUtils.smoothstep(slope, .24, .68), THREE.MathUtils.smoothstep(elevation, 10, 17)))
        .multiplyScalar(.48 + Math.max(0, sun) * .98);
      samples[4*i] = x * WILDS_REGION_SIZE;
      samples[4*i+1] = z * WILDS_REGION_SIZE;
      samples[4*i+2] = relief ? relief.rimElevation(grid.left-grid.focusX+x,grid.top-grid.focusZ+z,elevation) : elevation;
      samples[4*i+3] = slope >= .62 ? 1 : 0;
      positions[3*i] = x * projection.regionUnit;
      positions[3*i+1] = vertex.height * verticalScale;
      positions[3*i+2] = z * projection.regionUnit;
      color.toArray(colors, 3*i);
      i++;
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    next.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    next.setIndex(new THREE.BufferAttribute(grid.indices,1));
    next.setAttribute("atlasEdge",new THREE.BufferAttribute(edges,1));
    next.setAttribute("atlasSample", new THREE.BufferAttribute(samples, 4));
    return next;
  }, [nodesByRegion, projection.regionUnit, grid, relief]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const [binding] = useState(() => createAtlasReliefBinding(ridges));
  const mode = grid.origin ? "addressed" : "numeric";
  useLayoutEffect(() => {
    binding.update(ridges, grid.left * WILDS_REGION_SIZE, grid.top * WILDS_REGION_SIZE);
  }, [binding, ridges, grid.left, grid.top]);
  return <mesh position={[(grid.left - projection.centerRegion.x) * projection.regionUnit, 0, (grid.top - projection.centerRegion.z) * projection.regionUnit]} geometry={geometry} name="continuous-world-surface" onClick={handleClick} receiveShadow>
    <meshBasicMaterial vertexColors toneMapped={false} key={mode} onBeforeCompile={binding[mode]} customProgramCacheKey={() => mode} />
  </mesh>;
}

function AtlasInstancedCellFallback({
  relief, ridges,
  handleClick,
  projection,
  surface
}: {
  handleClick: (event: ThreeEvent<MouseEvent>) => void;
  projection: WildsAtlasProjection;
  surface: AtlasSurface;
  ridges: Omit<RidgeUniforms,"ridgeAnchor">;
  relief: ReturnType<typeof atlasOverviewHeights> | null;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  // Hold samples fixed through a pinch or floating-origin rebase. Move
  // the batch as one until a new detail window actually settles.
  const { distant: cells, focusX, focusZ } = surface;
  const { regionUnit, centerRegion } = projection;
  const overview = useMemo(() => atlasOverview(cells, focusX, focusZ), [cells, focusX, focusZ]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const position = new THREE.Vector3(), scale = new THREE.Vector3();
    overview.forEach((cell, index) => {
      const worldX = (cell.regionX + (cell.spanX ?? 1) / 2) * WILDS_REGION_SIZE;
      const worldZ = (cell.regionZ + (cell.spanZ ?? 1) / 2) * WILDS_REGION_SIZE;
      matrix.compose(
        position.set(
          atlasLocalCoordinate(worldX, focusX, regionUnit),
          0,
          atlasLocalCoordinate(worldZ, focusZ, regionUnit)
        ),
        rotation,
        scale.set(regionUnit * (cell.spanX ?? 1), regionUnit * (cell.spanZ ?? 1), 1)
      );
      mesh.current!.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [overview, focusX, focusZ, regionUnit]);
  const heights = useMemo(() => {
    if(!relief) return;
    const { data, width, growth, levels } = relief;
    const map = new THREE.DataTexture(data,width,width*levels,THREE.RedFormat);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return { map, growth };
  }, [relief]);
  useEffect(() => () => heights?.map.dispose(), [heights]);
  const [binding] = useState(() => createAtlasReliefBinding(ridges));
  const mode = heights ? "overviewAddressed" : "overviewNumeric";
  useLayoutEffect(() => {
    binding.update(ridges, focusX * WILDS_REGION_SIZE, focusZ * WILDS_REGION_SIZE, heights?.growth, regionUnit);
  }, [binding, ridges, focusX, focusZ, heights, regionUnit]);
  return <instancedMesh position={[(focusX-centerRegion.x)*regionUnit,0,(focusZ-centerRegion.z)*regionUnit]}
    args={[undefined, undefined, overview.length]} name="continuous-world-surface" onClick={handleClick} ref={mesh}>
    <planeGeometry args={[1, 1]} />
    <meshBasicMaterial key={mode} map={heights?.map ?? null} toneMapped={false} onBeforeCompile={binding[mode]} customProgramCacheKey={() => mode} />
  </instancedMesh>;
}

function AtlasTerrainDetails({ surface, projection, qualityProfile, center, localDetail, placingBuild, sceneryClearance,
  harvestedSources, kaiUPulse=0 }: AtlasSceneryProps & {
  surface: AtlasSurface; projection: WildsAtlasProjection; qualityProfile: WildsQualityProfile;
  center: {x:number;z:number}; localDetail: boolean; placingBuild: boolean;
}) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const understory = useRef<THREE.InstancedMesh>(null);
  const rocks = useRef<THREE.InstancedMesh>(null);
  const budget = ATLAS_MAX_DETAIL_INSTANCES / (qualityProfile.tier==="low" ? 3 : qualityProfile.tier==="medium" ? 2 : 1);
  const detail = useMemo(()=> localDetail ? projection.nodes.filter(node =>
    Math.abs(node.regionX - projection.gridCenterRegion.x) <= 1 &&
    Math.abs(node.regionZ - projection.gridCenterRegion.z) <= 1
  ) : undefined,[localDetail,projection.gridCenterRegion,projection.nodes]);
  const obstacles = useMemo(()=>atlasScenery(surface,center.x*WILDS_REGION_SIZE,center.z*WILDS_REGION_SIZE,
    budget,sceneryClearance,detail),[surface,center.x,center.z,budget,sceneryClearance,detail]);
  const place = useMemo(createWildsResourcePlacementProjector,[]);
  const {trees,rocks:stones} = useMemo(()=>place(obstacles,harvestedSources,kaiUPulse,null),
    [place,obstacles,harvestedSources,kaiUPulse]);
  const {centerRegion,regionUnit}=projection;
  useLayoutEffect(()=>{
    const pose=new THREE.Object3D(), tint=new THREE.Color();
    const metres=regionUnit/WILDS_REGION_SIZE;
    let standing=0, leafy=0, stoneCount=0;
    function root(x:number,z:number) {
      const ground=surface.ground(x,z);
      if(!ground)return false;
      const terrain=sampleWildsTerrainForMap(x,z,surface.origin);
      if(terrain.surface === "deep-water" || terrain.surface === "shallow-water")return false;
      pose.position.set(atlasLocalCoordinate(x,centerRegion.x,regionUnit),ground.height*metres,
        atlasLocalCoordinate(z,centerRegion.z,regionUnit));
      return true;
    }
    for(const tree of trees){
      if(!root(tree.x,tree.z))continue;
      const floor=pose.position.y;
      const size=placingBuild ? metres*.68 : metres;
      const trunk=projectWildsTreePart(tree,"trunk");
      pose.position.y=floor+trunk.y*size;
      pose.scale.fromArray(trunk.scale).multiplyScalar(size);
      pose.updateMatrix();
      trunks.current?.setMatrixAt(standing++,pose.matrix);
      if(tree.resourceBody.tree.stumpVisible)continue;
      const top=projectWildsTreePart(tree,"crown");
      pose.position.y=floor+top.y*size;
      pose.scale.fromArray(top.scale).multiplyScalar(size);
      pose.updateMatrix();
      crowns.current?.setColorAt(leafy,tint.set(tree.variant===1 ? "#458457" : "#669852"));
      crowns.current?.setMatrixAt(leafy,pose.matrix);
      const lower=projectWildsTreePart(tree,"lower");
      pose.position.y=floor+lower.y*size;
      pose.scale.fromArray(lower.scale).multiplyScalar(size);
      pose.updateMatrix();
      understory.current?.setColorAt(leafy,tint.multiplyScalar(.7));
      understory.current?.setMatrixAt(leafy++,pose.matrix);
    }
    for(const rock of stones){
      if(!root(rock.x,rock.z))continue;
      const size=rock.scale*rock.resourceBody.rock.scale*metres;
      pose.position.y+=size*.16;
      pose.scale.set(.32*size,.21*size,.38*size);
      pose.rotation.y=rock.variant*GOLDEN_ANGLE;
      pose.updateMatrix();
      rocks.current?.setMatrixAt(stoneCount++,pose.matrix);
    }
    for(const mesh of [trunks.current,crowns.current,understory.current,rocks.current]){
      if(!mesh)continue;
      mesh.count=mesh===rocks.current ? stoneCount : mesh===trunks.current ? standing : leafy;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
  },[surface,centerRegion.x,centerRegion.z,regionUnit,trees,stones,placingBuild,budget]);
  if (!obstacles.length) return null;
  return <group name="atlas-instanced-terrain-detail">
    <instancedMesh args={[undefined, undefined, budget]} ref={trunks}><cylinderGeometry args={[.14,.22,1.2,6]} /><meshStandardMaterial color="#604a33" roughness={1} /></instancedMesh>
    <instancedMesh args={[undefined, undefined, budget]} ref={crowns}><icosahedronGeometry args={[1,0]} /><meshStandardMaterial flatShading roughness={.9} /></instancedMesh>
    <instancedMesh args={[undefined, undefined, budget]} ref={understory}><dodecahedronGeometry args={[1,0]} /><meshStandardMaterial flatShading roughness={.92} /></instancedMesh>
    <instancedMesh args={[undefined, undefined, budget]} ref={rocks}><icosahedronGeometry args={[1,0]} /><meshStandardMaterial color="#92988b" roughness={.99} /></instancedMesh>
  </group>;
}

function MapRoutes({ projection, compact = false }: { projection: WildsAtlasProjection; compact?: boolean }) {
  const territory = projection.territory ?? projection.nodes;
  const routes = useMemo(() => {
    const curves: THREE.CatmullRomCurve3[] = [];
    for (const route of WILDS_MAJOR_ROUTES) {
      for (const segment of clipWildsAtlasRouteSegments(route.points, territory)) {
        curves.push(new THREE.CatmullRomCurve3(segment.map(point => {
          const x = atlasLocalCoordinate(point.x, projection.centerRegion.x, projection.regionUnit);
          const z = atlasLocalCoordinate(point.z, projection.centerRegion.z, projection.regionUnit);
          return new THREE.Vector3(x, atlasTerrainHeight(point.x, point.z, projection.regionUnit, projection.origin) + (compact ? .019 : .045), z);
        })));
        if (curves.length === ATLAS_MAX_ROUTE_SEGMENTS) return curves;
      }
    }
    return curves;
  }, [compact, projection.origin, projection.centerRegion.x, projection.centerRegion.z, territory, projection.regionUnit]);
  return <group name="atlas-routes">{routes.map((route, index) => <mesh key={index} renderOrder={1}>
    <tubeGeometry args={[route, 32, compact ? .009 : .018, 6, false]} />
    <meshBasicMaterial color="#ffe1a1" toneMapped={false} depthWrite={false} depthTest={false} transparent opacity={.9} />
  </mesh>)}</group>;
}

function DropPin({ surface, position, projection, compact, onDropBuild }: {
  surface: AtlasSurface;
  position: { x: number; z: number } | null; projection: WildsAtlasProjection; compact: boolean;
  onDropBuild?: (position: { x: number; z: number }) => void;
}) {
  const frame = useRef<THREE.Group>(null);
  if (!position) return null;
  const x = atlasLocalCoordinate(position.x, projection.centerRegion.x, projection.regionUnit);
  const z = atlasLocalCoordinate(position.z, projection.centerRegion.z, projection.regionUnit);
  return <group ref={frame} name="atlas-drop-pin" position={[x, (surface.ground(position.x,position.z)?.height ?? 0) * atlasTerrainHeightScale(projection.regionUnit) + (compact ? .015 : .10), z]} scale={compact ? .18 : 1}>
    <mesh position={[0, .24, 0]}><sphereGeometry args={[.16, 16, 12]} /><meshStandardMaterial color="#fff3a0" emissive="#f7c948" emissiveIntensity={2.2} depthTest={false} /></mesh>
    <mesh position={[0, .06, 0]}><cylinderGeometry args={[.035, .055, .32, 10]} /><meshStandardMaterial color="#f7d25b" roughness={.44} /></mesh>
    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.38, .03, 8, 32]} /><meshBasicMaterial color="#fff3a0" /></mesh>
    {onDropBuild ? <AtlasBuildDragHandle frame={frame} projection={projection} position={position} drop={onDropBuild} /> : null}
  </group>;
}

function LandmarkBeacons({
  projection,
  selectedId,
  onSelect
}: {
  projection: WildsAtlasProjection;
  selectedId: string | null;
  onSelect: (landmarkId: string, keyboard?: boolean) => void;
}) {
  return projection.landmarks.map((landmark, landmarkIndex) => {
    const x = atlasLocalCoordinate(landmark.position.x, projection.centerRegion.x, projection.regionUnit);
    const z = atlasLocalCoordinate(landmark.position.z, projection.centerRegion.z, projection.regionUnit);
    const active = landmark.id === selectedId;
    return (
      <group
        key={landmark.id}
        name={`atlas-${landmark.id}`}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(landmark.id);
        }}
        position={[x, 0.38, z]}
        scale={active ? 1.18 : 1}
      >
        <LandmarkMiniature icon={landmark.icon} accent={landmark.accent} active={active} />
        <mesh>
          <octahedronGeometry args={[active ? 0.34 : 0.27, 0]} />
          <meshStandardMaterial
            color={landmark.discovered ? landmark.accent : "#6d8290"}
            emissive={landmark.discovered ? landmark.accent : "#263945"}
            emissiveIntensity={active ? 2.4 : 1.2}
            metalness={0.35}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0, -0.25, 0]}>
          <cylinderGeometry args={[0.025, 0.08, 0.55, 10]} />
          <meshBasicMaterial color={landmark.accent} transparent opacity={0.7} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[active ? 0.48 : 0.4, 0.025, 8, 30]} />
          <meshBasicMaterial color={landmark.accent} transparent opacity={active ? 0.92 : 0.5} />
        </mesh>
        <Html center position={[Math.cos(landmarkIndex * GOLDEN_ANGLE) * .22, 0.86 + (landmarkIndex % 2) * .11, Math.sin(landmarkIndex * GOLDEN_ANGLE) * .22]} wrapperClass="wilds-atlas-interactive-label" zIndexRange={[2, 1]}>
          <button
            type="button"
            aria-label={`Inspect ${landmark.name}`}
            aria-pressed={active}
            className={`wilds-atlas-map-label${active ? " is-active" : ""}`}
            onClick={event => {
              event.stopPropagation();
              onSelect(landmark.id, event.detail === 0);
            }}
          >
            <span style={{ background: landmark.accent, borderRadius: "50%", height: 6, width: 6 }} />
            {landmark.name}
          </button>
        </Html>
      </group>
    );
  });
}

function LandmarkMiniature({ icon, accent, active }: { icon: "tree" | "trophy" | "sparkles" | "compass"; accent: string; active: boolean }) {
  if (icon === "tree") return <group name="map-building-hearttree" position={[0, .2, 0]}>
    <mesh position={[0, .2, 0]}><cylinderGeometry args={[.07, .11, .52, 10]} /><meshStandardMaterial color="#8a583e" roughness={.8} /></mesh>
    <mesh position={[0, .56, 0]}><icosahedronGeometry args={[active ? .34 : .28, 1]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} roughness={.68} /></mesh>
  </group>;
  if (icon === "trophy") return <group name="map-building-arena" position={[0, .2, 0]}>
    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.34, .1, 9, 28]} /><meshStandardMaterial color="#c5a852" emissive={accent} emissiveIntensity={.55} roughness={.52} /></mesh>
    {[0, 1, 2, 3].map((index) => <mesh key={index} position={[Math.cos(index * Math.PI / 2) * .29, .2, Math.sin(index * Math.PI / 2) * .29]}><cylinderGeometry args={[.035, .05, .42, 8]} /><meshStandardMaterial color="#e9d48b" /></mesh>)}
  </group>;
  if (icon === "compass") return <group name="map-building-wayfinder-hollow" position={[0, .22, 0]}>
    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.32, .32, .08, 24]} /><meshStandardMaterial color="#183e43" emissive={accent} emissiveIntensity={active ? 1.2 : .7} metalness={.42} roughness={.3} /></mesh>
    <mesh position={[0, .18, 0]} rotation={[0, Math.PI / 4, -.18]} scale={[.12, .48, .08]}><octahedronGeometry args={[1, 0]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.4} /></mesh>
    <mesh position={[0, .05, 0]}><sphereGeometry args={[.07, 12, 8]} /><meshBasicMaterial color="#fff6c8" /></mesh>
  </group>;
  return <group name="map-building-prism" position={[0, .26, 0]}>
    {[-.18, 0, .18].map((x, index) => <mesh key={x} position={[x, index === 1 ? .28 : .16, 0]} rotation={[0, 0, index === 1 ? 0 : x]}><octahedronGeometry args={[index === 1 ? .2 : .14]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.34} metalness={.22} roughness={.3} /></mesh>)}
  </group>;
}

function RegionNames({ projection }: { projection: WildsAtlasProjection }) {
  if (projection.zoom !== "world") return null;
  return <group name="atlas-region-names">{WILDS_NAMED_REGIONS.filter((region) => (
    wildsAtlasContainsWorld(projection.territory ?? projection.nodes, region.position)
  )).map((region, index) => {
    const x = atlasLocalCoordinate(region.position.x, projection.centerRegion.x, projection.regionUnit);
    const z = atlasLocalCoordinate(region.position.z, projection.centerRegion.z, projection.regionUnit);
    return <Html center key={region.id} position={[x + Math.cos(index * GOLDEN_ANGLE) * .16, atlasTerrainHeight(region.position.x, region.position.z, projection.regionUnit,projection.origin) + .38 + (index % 2) * .08, z + Math.sin(index * GOLDEN_ANGLE) * .16]} wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[1, 0]}><span className="wilds-atlas-region-name">{region.name}</span></Html>;
  })}</group>;
}

function PresenceLights({ projection }: { projection: WildsAtlasProjection }) {
  const clusters = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  useLayoutEffect(() => {
    if (!clusters.current) return;
    projection.playerClusters.forEach((cluster, index) => {
      const x = atlasLocalCoordinate((cluster.regionX + .5) * WILDS_REGION_SIZE, projection.centerRegion.x, projection.regionUnit);
      const z = atlasLocalCoordinate((cluster.regionZ + .5) * WILDS_REGION_SIZE, projection.centerRegion.z, projection.regionUnit);
      const size = 0.08 + Math.min(0.2, cluster.count * 0.012);
      matrix.compose(new THREE.Vector3(x, 0.36, z), new THREE.Quaternion(), new THREE.Vector3(size, size, size));
      clusters.current!.setMatrixAt(index, matrix);
    });
    clusters.current.instanceMatrix.needsUpdate = true;
  }, [matrix, projection]);
  return (
    <instancedMesh args={[undefined, undefined, projection.playerClusters.length]} ref={clusters}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshBasicMaterial color="#72dfff" transparent opacity={0.88} />
    </instancedMesh>
  );
}

function ExactPlayerLights({ projection }: { projection: WildsAtlasProjection }) {
  const players = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  useLayoutEffect(() => {
    projection.exactPlayers.forEach((player, index) => {
      const x = atlasLocalCoordinate(player.x, projection.centerRegion.x, projection.regionUnit);
      const z = atlasLocalCoordinate(player.z, projection.centerRegion.z, projection.regionUnit);
      matrix.compose(new THREE.Vector3(x, .48, z), new THREE.Quaternion(), new THREE.Vector3(.14, .14, .14));
      players.current?.setMatrixAt(index, matrix);
      matrix.compose(new THREE.Vector3(x, .32, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(.2, .2, .2));
      halos.current?.setMatrixAt(index, matrix);
    });
    if (players.current) players.current.instanceMatrix.needsUpdate = true;
    if (halos.current) halos.current.instanceMatrix.needsUpdate = true;
  }, [matrix, projection]);
  return <group name="atlas-live-players">
    <instancedMesh args={[undefined, undefined, projection.exactPlayers.length]} ref={players}>
      <capsuleGeometry args={[.42, .7, 4, 8]} />
      <meshStandardMaterial color="#f5ffff" emissive="#72dfff" emissiveIntensity={1.8} roughness={.3} />
    </instancedMesh>
    <instancedMesh args={[undefined, undefined, projection.exactPlayers.length]} ref={halos}>
      <torusGeometry args={[1, .12, 6, 20]} />
      <meshBasicMaterial color="#72dfff" transparent opacity={.78} />
    </instancedMesh>
  </group>;
}

function CurrentPositionBeam({ surface, position, projection, compact }: { surface: AtlasSurface; position: { x: number; z: number }; projection: WildsAtlasProjection; compact: boolean }) {
  const x = atlasLocalCoordinate(position.x, projection.centerRegion.x, projection.regionUnit);
  const z = atlasLocalCoordinate(position.z, projection.centerRegion.z, projection.regionUnit);
  // Stick to the displayed triangle, including the flat distant overview.
  const y = (surface.ground(position.x,position.z)?.height ?? 0) * atlasTerrainHeightScale(projection.regionUnit);
  if (compact) return <mesh name="atlas-current-position" position={[x, y + .035, z]}>
    <sphereGeometry args={[.033, 12, 8]} />
    <meshBasicMaterial color="#cdffe2" />
  </mesh>;
  return (
    <group name="atlas-current-position" position={[x, y + .015, z]}>
      <Html center position={[0, 1.9, 0]} wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[3, 2]}>
        <span className="wilds-atlas-you-are-here">You are here</span>
      </Html>
      <mesh position={[0, .21, 0]} renderOrder={4}>
        <capsuleGeometry args={[0.1, 0.22, 4, 10]} />
        <meshStandardMaterial color="#ffffff" emissive="#71e8c3" emissiveIntensity={2} depthTest={false} />
      </mesh>
      <mesh position={[0, 1.10, 0]}>
        <cylinderGeometry args={[0.012, 0.05, 1.65, 8]} />
        <meshBasicMaterial color="#71e8c3" transparent opacity={0.45} />
      </mesh>
    </group>
  );
}

function CrewLights({ projection, markers, reducedMotion }: { projection: WildsAtlasProjection; markers: readonly WildsCrewMapMarker[]; reducedMotion: boolean }) {
  return <group name="atlas-owned-roaming-creatures">{markers.map(marker =>
    <CrewLight key={`${marker.ownerId ?? "self"}:${marker.assetId}`} projection={projection} marker={marker} reducedMotion={reducedMotion} />
  )}</group>;
}

function CrewLight({ projection, marker, reducedMotion }: { projection: WildsAtlasProjection; marker: WildsCrewMapMarker; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null);
  const targetY = atlasTerrainHeight(marker.position.x, marker.position.z, projection.regionUnit,projection.origin) + .25;
  const displayed = useRef({ ...marker.position, y: targetY });
  const x = atlasLocalCoordinate(marker.position.x, projection.centerRegion.x, projection.regionUnit);
  const z = atlasLocalCoordinate(marker.position.z, projection.centerRegion.z, projection.regionUnit);
  const initialPosition = useRef<[number, number, number]>([x, targetY, z]);
  useFrame((_, delta) => {
    if (!group.current) return;
    const position = displayed.current;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-14 * Math.min(.1, delta));
    position.x += (marker.position.x - position.x) * blend;
    position.z += (marker.position.z - position.z) * blend;
    position.y += (targetY - position.y) * blend;
    group.current.position.set(
      atlasLocalCoordinate(position.x, projection.centerRegion.x, projection.regionUnit),
      position.y,
      atlasLocalCoordinate(position.z, projection.centerRegion.z, projection.regionUnit)
    );
  });
  const color = marker.returning ? "#ffdc87" : marker.remote ? "#65e4ff" : "#ad8bff";
  return <group ref={group} name={`atlas-crew-${marker.assetId}`} position={initialPosition.current}>
    <mesh raycast={() => {}}><octahedronGeometry args={[.14, 0]} /><meshBasicMaterial color={color} depthTest={false} /></mesh>
    <Html center position={[0, .3, 0]} wrapperClass="wilds-atlas-pass-through-label" zIndexRange={[2, 1]}>
      <span className="wilds-atlas-trainer-label" style={{ color, pointerEvents: "none" }}>{marker.name}{marker.ownerHandle ? ` · ${marker.ownerHandle}` : ""} · {marker.status}</span>
    </Html>
  </group>;
}
