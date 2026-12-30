"use client";

import { WildsSiteWildlife } from "./WildsSiteWildlife";
import { sightingRange } from "./wilds-sightings";
import { blendWildsPool, cavePoolSurface } from "./wilds-soft-banks";
import { WILDS_CAVE_EXTERIOR } from "./wilds-cave-exterior";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, type ReactElement } from "react";
import { createPortal } from 'react-dom';
import * as THREE from "three";
import { createWildsDiscoveryMountainGeometry, blendWildsFoothills } from "./wilds-mountain-geometry";
import { useWildsRockTexture, applyWildsRockUV, weatherWildsStone } from "./wilds-rock-material";
import { caveFloor, isCaveGround, type CaveFloor } from "./wilds-cave-floor";
import { createCaveGroundGeometry, createWildsCaveMouth, createWildsCaveBatch, naturalWildsCaveWalls } from "./wilds-cave-geometry";
import type { PlayState } from "./game-state";
import { createWildsSiteVisualReader, type WildsDiscoveryMountainSurface, type WildsDiscoveryWaterSurface } from "./wilds-discovery-site-visuals";
import { projectWildsDiscoverySiteApproach, type WildsDiscoverySiteProjection, type WildsSiteSpaceState } from "./wilds-discovery-sites";
import { projectWildsSitePortalCue, WILDS_SITE_PORTAL_INTERACTION_RADIUS, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { projectWildsMonuments, projectVisibleWildsMonuments, projectWildsWaterfallChute, WILDS_MONUMENT_DETAIL_RADIUS, type WildsMonumentDescriptor } from "./wilds-discovery-monuments";
import { createWildsMonumentBatches, createWildsWaterfallBatches, createWildsFlowMaterial, createWildsMonumentStoneMaterial, type WildsDiscoveryBatch, type WildsMonumentLightState } from "./wilds-monument-geometry";
import type { WildsQualityTier } from "./wilds-quality-profile";
import { wildsSpillwaySite } from "./wilds-discovery-sites";
import { projectWildsWaterfallCrossing, WILDS_WATERFALL_CROSSING_NAME } from './wilds-waterfall-crossing';
import { createWildsWaterfallCrossingGeometry } from './wilds-waterfall-crossing-geometry';

function mountainMaterials(texture: THREE.Texture) {
  const rock = new THREE.MeshStandardMaterial({
    map: texture, vertexColors: true, roughness: .98, side: THREE.DoubleSide,
    transparent: true, forceSinglePass: true, alphaTest: .001
  });
  // Match the directional shadow flags before a distant ridge enters the
  // shadow frustum, so the real material can retain its prepared program.
  const shadow = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, side: rock.side, map: rock.map, alphaTest: rock.alphaTest
  });
  rock.onBeforeCompile = shadow.onBeforeCompile = blendWildsFoothills;
  return { rock, shadow };
}

type DiscoveryMaterials = ReturnType<typeof mountainMaterials> & Readonly<{ stone: THREE.MeshStandardMaterial; bronze: THREE.MeshStandardMaterial; light: THREE.MeshStandardMaterial; alignedLight: THREE.MeshStandardMaterial; water: THREE.MeshStandardMaterial }>;

export const WildsDiscoverySites = memo(function WildsDiscoverySites({ runtime, player, space, elevation = space.position.y, onPortal, qualityTier = "medium", reducedMotion = false, lightState = null }: {
  runtime: WildsSiteRuntimeProjection;
  player: PlayState["player"];
  space: WildsSiteSpaceState;
  elevation?: number;
  onPortal: (siteKey: string, direction: "enter" | "exit") => void;
  qualityTier?: WildsQualityTier;
  reducedMotion?: boolean;
  lightState?: WildsMonumentLightState | null;
}) {
  const texture = useWildsRockTexture();
  const flowTime = useMemo(() => ({ value: 0 }), []);
  const poolAnchor = useMemo(() => ({value: new THREE.Vector2()}), []);
  const cavePool = useMemo(() => cavePoolSurface(flowTime, poolAnchor), [flowTime, poolAnchor]);
  const materials = useMemo<DiscoveryMaterials>(() => ({
    ...mountainMaterials(texture),
    stone: createWildsMonumentStoneMaterial(texture),
    bronze: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: .6, metalness: .68, side: THREE.DoubleSide }),
    light: createMonumentLightMaterial(flowTime, .18),
    alignedLight: createMonumentLightMaterial(flowTime, .8),
    water: createWildsFlowMaterial(flowTime)
  }), [flowTime, texture]);
  useEffect(() => () => { for (const material of Object.values(materials)) material.dispose(); }, [materials]);
  // One shared uniform drives water and prism glow. No objects or geometry are rebuilt in frame work.
  useFrame(({ clock }) => {
    flowTime.value = reducedMotion ? 0 : clock.elapsedTime;
    if (interior) poolAnchor.value.set(player.x, player.z);
  });
  const monuments = useMemo(() => projectWildsMonuments(runtime.sites), [runtime.sites]);
  const nearbyMonuments = useMemo(() => projectVisibleWildsMonuments(monuments, player), [monuments, player]);
  const portalsBySite = useMemo(() => new Map(runtime.physical.portals.map((portal) => [portal.siteKey, portal])), [runtime]);
  const readVisuals = useMemo(createWildsSiteVisualReader, []);
  const visualsBySite = useMemo(() => readVisuals(runtime.physical), [readVisuals, runtime.physical]);
  // Distant sites have no active cues or water. Translate the whole site
  // layer as the player moves and reuse the same distant JSX while the
  // underlying site, surface projections and materials are unchanged.
  const distantSites = useMemo(() => ({
    materials, visualsBySite, elements: new WeakMap<WildsDiscoverySiteProjection, ReactElement>()
  }), [materials, visualsBySite]);
  const interiorGeometry = useMemo(() => ({
    walls: Object.freeze(runtime.physical.solids.filter(s=>s.spaceId===space.spaceId && s.id.startsWith("burrow-wall:"))),
    floors: Object.freeze(runtime.physical.surfaces.filter((surface) => surface.spaceId === space.spaceId && !surface.id.startsWith("wildz.support.component:"))),
    ceilings: Object.freeze(runtime.physical.ceilings.filter((ceiling) => ceiling.spaceId === space.spaceId)),
    waters: Object.freeze(runtime.physical.waterVolumes.filter((water) => water.spaceId === space.spaceId)),
    portal: runtime.physical.portals.find((candidate) => candidate.toSpaceId === space.spaceId) ?? null
  }), [runtime, space.spaceId]);
  const ground = space.spaceId === "wildz.space.outer.v1" ? null : caveFloor(runtime.physical, space.spaceId);
  const separateFloors = useMemo(() => ground ? interiorGeometry.floors.filter(s => !isCaveGround(s)) : interiorGeometry.floors,
    [ground, interiorGeometry.floors]);
  const naturalWalls = useMemo(()=>interiorGeometry.walls.length || space.spaceId==="wildz.space.outer.v1" ? [] : naturalWildsCaveWalls(interiorGeometry.floors,interiorGeometry.ceilings),[interiorGeometry,space.spaceId]);
  const interior = space.spaceId !== "wildz.space.outer.v1";
  if (interior) {
    const upper = interiorGeometry.portal?.returnPassage;
    const crossing = interiorGeometry.portal?.requiresSubmersion;
    const nearUpper = upper && Math.hypot(upper.position.x - space.position.x, upper.position.z - space.position.z) <= WILDS_SITE_PORTAL_INTERACTION_RADIUS
      && Math.abs(upper.position.y - space.position.y) <= 1.25;
    const lower = interiorGeometry.portal;
    const exit = nearUpper ? upper.position : lower && Math.hypot(lower.position.x - space.position.x, lower.position.z - space.position.z) <= WILDS_SITE_PORTAL_INTERACTION_RADIUS
      ? { ...lower.position, y: interiorGeometry.floors.find(floor => Math.abs(floor.center.x - lower.position.x) <= floor.halfExtents.x && Math.abs(floor.center.z - lower.position.z) <= floor.halfExtents.z)?.center.y ?? space.position.y }
      : null;
    return <group name="wilds-discovery-interior">
      {/* Same keyed pool, no habitat or visitors underground. */}
      <WildsSiteWildlife key="visitors" runtime={runtime} player={player} elevation={elevation} reducedMotion={reducedMotion}/>
      <CaveSurfaces boxes={interiorGeometry.walls.length?interiorGeometry.walls:naturalWalls} role="wall" player={player} elevation={elevation} />
      {ground && <CaveSurfaces boxes={interiorGeometry.floors} ground={ground} role="floor" player={player} elevation={elevation} />}
      {!!separateFloors.length && <CaveSurfaces boxes={separateFloors} role="floor" player={player} elevation={elevation} />}
      <CaveSurfaces boxes={interiorGeometry.ceilings} role="ceiling" player={player} elevation={elevation} />
      {interiorGeometry.waters.map((water) => <mesh key={water.id} name={water.id} position={[water.center.x - player.x, water.center.y + water.halfExtents.y - elevation, water.center.z - player.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[water.halfExtents.x * 2, water.halfExtents.z * 2]} />
        <meshPhysicalMaterial onBeforeCompile={cavePool} color="#197c9d" emissive="#12617a" emissiveIntensity={.26} opacity={.59} roughness={.22} side={THREE.DoubleSide} transparent forceSinglePass />
      </mesh>)}
      {exit && lower ? <>
        <group position={[exit.x - player.x + (crossing ? nearUpper ? -.67 : 1.53 : 0), exit.y - elevation + 1, exit.z - player.z]} rotation={[0, crossing ? nearUpper ? Math.PI / 2 : -Math.PI / 2 : 0, 0]}>
          <CaveEntrance interior ringOnly={crossing} />
        </group>
      </> : null}
      {lower && crossing ? <FernveilPassageAction label={nearUpper ? 'Emerge on the cliff' : exit ? 'Return outside' : 'Leave cave'} onActivate={() => onPortal(lower.siteKey, 'exit')} />
        : lower ? <FernveilPassageAction leaving label="Leave cave" onActivate={() => onPortal(lower.siteKey, "exit")} /> : null}
    </group>;
  }
  // The existing approach pass already computes distance. Keep the closest
  // open habitat and never mark hidden waterfall doors or player burrows.
  let habitat:WildsDiscoverySiteProjection|undefined;
  let range=sightingRange;
  return <group name="wilds-discovery-sites">
    <group position={[-player.x, -elevation, -player.z]}>
    {runtime.sites.map((site) => {
      const x = site.entrance.x - player.x;
      const z = site.entrance.z - player.z;
      const distance = Math.hypot(x, z);
      const approach = projectWildsDiscoverySiteApproach(site, distance);
      if (approach.lod === "distant") {
        const existing = distantSites.elements.get(site);
        if (existing) return existing;
      }
      const portal = portalsBySite.get(site.key);
      const portalDistance = portal ? Math.hypot(portal.position.x - player.x, portal.position.z - player.z) : Number.POSITIVE_INFINITY;
      const portalCue = projectWildsSitePortalCue(portalDistance);
      const crossing = site.crossing;
      const dug = site.key.startsWith("wildz.burrow.site.v1:");
      if(distance<range && !dug && !site.waterfall?.hiddenEntrance && !site.crossing){
        habitat=site;range=distance;
      }
      const visuals = distantSites.visualsBySite.get(site.key)!;
      const element = <group key={site.key} name={`discovery-site:${site.key}`} position={[site.entrance.x, site.entrance.y, site.entrance.z]} userData={{ lod: approach.lod, physical: approach.physical, siteKey: approach.siteKey }}>
        {site.mountain ? visuals.mountainSurfaces.map((surface) => <MountainSurface materials={distantSites.materials} distant={approach.lod === "distant"} key={surface.id} site={site} surface={surface} />) : approach.lod === "distant" ? <mesh name={`discovery-site-beacon:${site.key}`} position={[0, 2.4, 0]}>
          <ringGeometry args={[.32, .48, 20]} /><meshBasicMaterial color="#7fe8c4" opacity={.58} side={2} transparent /></mesh> : null}
        {crossing && distance < 118 ? <FernveilCrossing site={site} physical={runtime.physical} material={materials.stone} /> : null}
        {crossing && !portalCue && distance >= 13 && distance <= 72 ? <Html center position={[2.2, 7.45, 1.8]} zIndexRange={[6, 0]} pointerEvents="none">
          <span className="wilds-cave-entrance-cue">{WILDS_WATERFALL_CROSSING_NAME}</span>
        </Html> : null}
        {approach.lod !== "distant" ? visuals.waterSurfaces.map((water) => site.waterfall && water.id === `water:${site.key}:pool` ?
          <group key={water.id} name={`waterfall:${site.key}`}>
            <WaterfallFlow site={wildsSpillwaySite(site, runtime.physical)} pool={water} materials={materials} qualityTier={qualityTier} physical={runtime.physical} />
          </group> : <mesh key={water.id} name={water.id} position={[water.x - site.entrance.x, water.y - site.entrance.y, water.z - site.entrance.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[water.width, water.depth]} />
          <meshPhysicalMaterial onBeforeCompile={blendWildsPool} alphaTest={.001} color="#2395ad" emissive="#155c73" emissiveIntensity={.18} opacity={.58} roughness={.14} side={2} transparent />
        </mesh>) : null}
        {portal && approach.lod !== "distant" ? <>
          <group position={[portal.position.x - site.entrance.x - (crossing ? 1.4 : 0), (portal.threshold ?? portal.position).y - site.entrance.y + (crossing ? .34 : 1), portal.position.z - site.entrance.z]} rotation={[0, crossing ? Math.PI / 2 : (portal.turns ?? 0)*Math.PI/2, 0]}>
            {portal.threshold && !dug && !crossing ? <CaveMouth siteKey={site.key} /> : <CaveEntrance dug={dug} ringOnly={crossing} />}
            {portalCue && !crossing && portalCue.action !== "enter" ? <Html center zIndexRange={[20,0]}><span className="wilds-cave-entrance-cue">{portalCue.label}</span></Html> : null}
          </group>
          {!crossing && portalCue?.action === "enter" ? <FernveilPassageAction label={`Enter ${site.family.replaceAll('-', ' ')}`} onActivate={() => onPortal(site.key, "enter")} /> : null}
          {crossing && portalCue ? portalCue.action === 'enter'
            ? <FernveilPassageAction label="Enter submerged passage" onActivate={() => onPortal(site.key, 'enter')} />
            : <FernveilPassageAction label="Swim behind the falls" distance={Math.ceil(portalDistance)} />
            : null}
        </> : null}
      </group>;
      if (approach.lod === "distant") distantSites.elements.set(site, element);
      return element;
    })}
    </group>
    <WildsSiteWildlife key="visitors" site={habitat} runtime={runtime} player={player} elevation={elevation} reducedMotion={reducedMotion}/>
    {nearbyMonuments.map(({ monument, distance }) => <DiscoveryMonument key={monument.id} monument={monument} materials={materials} player={player} elevation={elevation} qualityTier={distance <= WILDS_MONUMENT_DETAIL_RADIUS ? qualityTier : "low"} lightState={lightState?.id === monument.id ? lightState : null} reducedMotion={reducedMotion} />)}
  </group>;
});

// Both states share the stage so the camera cannot carry the approach cue
// through the wallet. Only the action accepts input.
type FernveilPassageProps = { label: string; leaving?: boolean } & ({ onActivate: () => void; distance?: never } | { distance: number; onActivate?: never });
function FernveilPassageAction(props: FernveilPassageProps) {
  const stage = useThree(({ gl }) => gl.domElement.closest('.wilds-stage'));
  return stage ? <Html>
    <FernveilPassageContent stage={stage} {...props} />
  </Html> : null;
}

function FernveilPassageContent({ stage, label, onActivate, distance, leaving }: { stage: Element } & FernveilPassageProps) {
  return createPortal(
    <div className="wilds-site-portal-control wilds-fernveil-passage-action" data-leaving={leaving || undefined} data-approach={onActivate ? undefined : ""}>
      {onActivate ? <button aria-label={leaving ? "Leave cave and return outside" : undefined} type="button" onClick={(event) => { event.stopPropagation(); onActivate(); }}>{label}</button>
        : <span className="wilds-cave-entrance-cue"><span role="status">{label}</span><b>{distance} m</b></span>}
    </div>, stage);
}

const FernveilCrossing = memo(function FernveilCrossing({ site, physical, material }: {
  site: WildsDiscoverySiteProjection;
  physical: WildsSiteRuntimeProjection['physical'];
  material: DiscoveryMaterials['stone'];
}) {
  const geometry = useMemo(() => {
    const crossing = projectWildsWaterfallCrossing(site);
    const admitted = new Set(physical.solids.map(solid => solid.id));
    const admittedLedges = new Set(physical.climbLedges?.map(ledge => ledge.id));
    return createWildsWaterfallCrossingGeometry(crossing.solids.filter(solid => admitted.has(solid.id)),
      crossing.ledges.filter(ledge => admittedLedges.has(ledge.id)), site.entrance, "waterfall", undefined, projectWildsWaterfallChute(site) ?? undefined);
  }, [physical,site]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="fernveil-falls-limestone" geometry={geometry} material={material} castShadow receiveShadow />;
});

const MountainSurface = memo(function MountainSurface({ distant, site, surface, materials }: {
  materials: DiscoveryMaterials;
  distant: boolean;
  site: WildsDiscoverySiteProjection;
  surface: WildsDiscoveryMountainSurface;
}) {
  const geometry = useMemo(() => createWildsDiscoveryMountainGeometry(surface, site.entrance), [site, surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh renderOrder={-2} customDepthMaterial={materials.shadow} material={materials.rock}
    castShadow={!distant} geometry={geometry} name={surface.id} receiveShadow />;
});

const WaterfallFlow = memo(function WaterfallFlow({ site, pool, materials, qualityTier,physical }: { pool: WildsDiscoveryWaterSurface; site: WildsDiscoverySiteProjection; materials: DiscoveryMaterials; qualityTier: WildsQualityTier;physical:WildsSiteRuntimeProjection['physical'] }) {
  const batches = useMemo(() => {
    const chute=projectWildsWaterfallChute(site)!;
    if (!physical.sceneryClearance?.length) return createWildsWaterfallBatches(chute, site.entrance, qualityTier, pool);
    const ids = new Set(physical.solids.filter(solid => solid.siteKey === site.key).map(solid => solid.id));
    return createWildsWaterfallBatches({...chute,parts:chute.parts.filter(part=>!physical.sceneryClearance?.length||ids.has(part.solidId!))},site.entrance,qualityTier,pool);
  }, [site, pool, qualityTier, physical]);
  useEffect(() => () => disposeBatches(batches), [batches]);
  return <>{batches.map(batch => <mesh key={batch.material} name={`waterfall-${batch.material}:${site.key}`} geometry={batch.geometry} material={materials[batch.material]} receiveShadow={batch.material === "stone"} />)}</>;
});

function DiscoveryMonument({ monument, materials, player, elevation, qualityTier, lightState, reducedMotion }: { monument: WildsMonumentDescriptor; materials: DiscoveryMaterials; player: { x: number; z: number }; elevation: number; qualityTier: WildsQualityTier; lightState: WildsMonumentLightState | null; reducedMotion: boolean }) {
  const light0 = lightState?.lights[0] ?? 0, light1 = lightState?.lights[1] ?? 0, light2 = lightState?.lights[2] ?? 0;
  const aligned = lightState?.aligned ?? false;
  const batches = useMemo(() => createWildsMonumentBatches(monument, qualityTier, { id: monument.id, lights: [light0, light1, light2], aligned }), [monument, qualityTier, light0, light1, light2, aligned]);
  useEffect(() => () => disposeBatches(batches), [batches]);
  return <group name={`discovery-monument:${monument.type}:${monument.siteKey}`} position={[monument.position.x - player.x, monument.position.y - elevation, monument.position.z - player.z]}>
    {batches.map(batch => <mesh key={batch.material} name={`${monument.id}:${batch.material}`} geometry={batch.geometry} material={batch.material === "light" && aligned ? materials.alignedLight : materials[batch.material]} receiveShadow={batch.material === "stone"} />)}
    {monument.type === 'prism' && aligned && <PrismResonance light={materials.alignedLight}
      activationAtMs={lightState?.activationAtMs} reducedMotion={reducedMotion} />}
  </group>;
}

function PrismResonance({ light, activationAtMs, reducedMotion }: { light: THREE.MeshStandardMaterial; activationAtMs?: number; reducedMotion: boolean }) {
  const ripple = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null);
  const progress = useMemo(() => ({ value: 0 }), []);
  const uniforms = useMemo(() => ({ progress }), [progress]);
  useEffect(() => () => { light.emissiveIntensity = .8; }, [light]);
  useFrame(() => {
    if (progress.value === 1) return;
    const t = reducedMotion || activationAtMs === undefined ? 1 : Math.min(1, (performance.now() - activationAtMs) / 1_850);
    progress.value = t;
    light.emissiveIntensity = reducedMotion ? 1.05 : .88 + (1 - t) ** 2 * 1.65;
    if (ripple.current) {
      ripple.current.material.uniforms.progress.value = t;
      ripple.current.visible = t < 1;
    }
  });
  return reducedMotion ? null : <mesh ref={ripple} visible={false} name="prism-alignment-ripple" position={[0, .058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[12, 12]} />
    <shaderMaterial uniforms={uniforms} transparent blending={THREE.AdditiveBlending} depthWrite={false}
      vertexShader={`varying vec2 vDisc;
       void main() { vDisc = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
      fragmentShader={`varying vec2 vDisc;
       uniform float progress;
       void main() {
         float radius = length(vDisc);
         float travel = .11 + .77 * progress;
         float outer = 1.0 - smoothstep(.012, .046, abs(radius - travel));
         float inner = 1.0 - smoothstep(.014, .040, abs(radius - max(.075, travel - .11)));
         vec3 violet = vec3(.57, .39, .98);
         vec3 cyan = vec3(.28, .92, .94);
         vec3 amber = vec3(1.0, .74, .34);
         float fade = (1.0 - progress) * (.75 + .25 * smoothstep(0.0, .11, progress));
         gl_FragColor = vec4(mix(mix(violet, cyan, smoothstep(.07, .43, progress)), amber, smoothstep(.5, .87, progress)), (outer + inner * .41) * fade);
       }`} />
  </mesh>;
}

function disposeBatches(batches: readonly WildsDiscoveryBatch[]) { for (const batch of batches) batch.geometry.dispose(); }

function createMonumentLightMaterial(time: { value: number }, intensity: number) {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, emissive: "#ffffff", emissiveIntensity: intensity, roughness: .32, metalness: .12, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.uWildsFlowTime = time;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWildsFlowTime;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor * (.93 + .07 * sin(uWildsFlowTime * 1.4));");
  };
  material.customProgramCacheKey = () => "wilds-prism-glow-v1";
  return material;
}

function CaveSurfaces({boxes,role,player,elevation,ground}:{ground?:CaveFloor;boxes:Parameters<typeof createWildsCaveBatch>[0];role:"wall"|"floor"|"ceiling";player:{x:number;z:number};elevation:number}) {
  const texture=useWildsRockTexture();
  const batch=useMemo(()=>ground ? createCaveGroundGeometry(ground) : createWildsCaveBatch(role==="floor"?boxes.map(box=>({...box,center:{...box.center,y:box.center.y-.08},halfExtents:{...box.halfExtents,y:.08}})):boxes,role),[boxes,role,ground]);
  useEffect(()=>()=>batch.geometry.dispose(),[batch]);
  return boxes.length?<mesh name={`cave-${role}-batch`} geometry={batch.geometry} position={[batch.origin.x-player.x,batch.origin.y-elevation,batch.origin.z-player.z]} receiveShadow>
    <meshStandardMaterial map={texture} onBeforeCompile={weatherWildsStone} color={texture?"#c9c3b6":"#675d4e"} vertexColors roughness={role==="floor"?.92:.97} />
  </mesh>:null;
}


const CaveMouth = memo(function CaveMouth({siteKey}:{siteKey:string}){
  const texture=useWildsRockTexture();
  const geometry=useMemo(()=>applyWildsRockUV(createWildsCaveMouth(siteKey)),[siteKey]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="cave-rock-threshold" geometry={geometry}>
    <meshStandardMaterial map={texture} onBeforeCompile={weatherWildsStone} vertexColors roughness={.98}/>
  </mesh>;
});

const CaveEntrance = memo(function CaveEntrance({ interior = false, dug = false, ringOnly = false }: { interior?: boolean; dug?: boolean; ringOnly?: boolean }) {
  const texture = useWildsRockTexture();
  const geometry = useMemo(() => {
    const arch = new THREE.TorusGeometry(1.05, .34, 5, 12);
    const positions = arch.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const relief = 1 + Math.sin(x * 8.1 + y * 5.3 + z * 4.7) * .085;
      positions.setXYZ(i, x * relief, y * relief, z * relief);
    }
    arch.computeVertexNormals();
    const flat = arch.toNonIndexed();
    arch.dispose();
    return applyWildsRockUV(flat);
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group name="cave-rock-threshold">
    {!interior && !ringOnly ? <group name="cave-solid-exterior">
      {WILDS_CAVE_EXTERIOR.map((box, index) => <mesh key={index}
        position={[box.center.x, box.center.y - 1, box.center.z]}
        scale={[box.halfExtents.x * 1.25, box.halfExtents.y * 1.25, box.halfExtents.z * 1.25]}>
        <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial map={texture} color={dug ? "#735d42" : "#70685a"} roughness={1} />
      </mesh>)}
    </group> : null}
    <mesh geometry={geometry}><meshStandardMaterial map={texture} color="#70685a" roughness={.98} /></mesh>
    {!ringOnly && !interior ? <mesh position={[0, 0, -.12]}><circleGeometry args={[1.01, 16]} /><meshBasicMaterial color="#020304" side={THREE.FrontSide} /></mesh> : null}
  </group>;
});
