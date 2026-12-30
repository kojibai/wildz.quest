"use client";

import { encounterBearing } from "./wilds-landmark-detail";
import { nearbyWildsEcologySites } from "./wilds-nearby-ecology";
import { projectEnvironmentalAftermath } from "./wilds-narrative-memory";
import { migrationGeometry } from "./wilds-migration";
import { foliageWindForScene, wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentProps } from "react";
import { wildsEcologyLoad } from "./wilds-kai-wind";
import * as THREE from "three";
import { WILDS_ECOLOGY_FAMILIES, type WildsEcologyFamilyId } from "./wilds-ecology";
import type { WildsSettlementWorldMode } from "./WildsSettlementEnvironment";
import type { WildsWorldEcologyProjection, WildsWorldProjection } from "./wilds-world-state";
import { useWildsReadability } from "./WildsReadabilityContext";
import { projectWildsTerrainActorPosition } from "./wilds-terrain-rendering";
import { createWildsMovingInstancesRuntime, writeWildsMovingInstances, type WildsMovingInstancesRuntime } from "./wilds-moving-instances";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";

export function WildsEcologyEnvironment({ livingWorld, player, terrainElevation, worldMode, siteRuntime }: {
  livingWorld?: WildsWorldProjection | null;
  player: { x: number; z: number };
  terrainElevation: number;
  worldMode: WildsSettlementWorldMode;
  siteRuntime?: WildsSiteRuntimeProjection;
}) {
  const sites = nearbyWildsEcologySites(livingWorld?.ecologySites, player);
  return sites.length ? <NearbyEcology sites={sites} player={player} terrainElevation={terrainElevation}
    worldMode={worldMode} siteRuntime={siteRuntime} /> : null;
}

function NearbyEcology({ sites, player, terrainElevation, worldMode, siteRuntime }:
  Omit<ComponentProps<typeof WildsEcologyEnvironment>, "livingWorld"> & {
    sites: ReturnType<typeof nearbyWildsEcologySites>;
  }) {
  const materials = useMemo(() => createMaterials(), []);
  const geometry = useMemo(() => createGeometry(), []);

  useEffect(() => () => {
    Object.values(materials).forEach((material) => material.dispose());
    Object.values(geometry).forEach((item) => item.dispose());
  }, [geometry, materials]);

  return <group name="wilds-regional-ecology">
    {sites.map(({ site }) => {
      const mountainY=siteRuntime?wildsSiteRuntimeGroundY(siteRuntime,"wildz.space.outer.v1",site.position.x,site.position.z,Number.NaN):Number.NaN;
      const relative=projectWildsTerrainActorPosition(site.position,player,0,{actorElevation:Number.isFinite(mountainY)?mountainY:undefined,anchorElevation:terrainElevation});
      return (
      <EcologyManifestation
        geometry={geometry}
        key={site.id}
        materials={materials}
        relative={relative}
        groundY={relative[1]+terrainElevation}
        siteRuntime={siteRuntime}
        site={site}
        worldMode={worldMode}
      />
    );})}
  </group>;
}

function createMaterials() {
  return {
    earth: new THREE.MeshStandardMaterial({ color: "#344f43", roughness: .94 }),
    timber: new THREE.MeshStandardMaterial({ color: "#765035", roughness: .82 }),
    stone: new THREE.MeshStandardMaterial({ color: "#879289", roughness: .9 }),
    cloth: new THREE.MeshStandardMaterial({ color: "#dc756a", roughness: .74, side: THREE.DoubleSide }),
    teal: new THREE.MeshStandardMaterial({ color: "#58c9aa", emissive: "#1b7865", emissiveIntensity: .46, roughness: .42 }),
    gold: new THREE.MeshStandardMaterial({ color: "#f2c86b", emissive: "#8f5f16", emissiveIntensity: .5, metalness: .42, roughness: .32 }),
    prism: new THREE.MeshPhysicalMaterial({ color: "#9ddcff", emissive: "#415ee7", emissiveIntensity: .7, metalness: .12, roughness: .18, clearcoat: .55, transparent: true, opacity: .88 }),
    danger: new THREE.MeshStandardMaterial({ color: "#ff826d", emissive: "#a72e2e", emissiveIntensity: .68, roughness: .38 }),
    cloud: new THREE.MeshStandardMaterial({ color: "#4b5368", roughness: .9, transparent: true, opacity: .78 })
  };
}

function createGeometry() {
  return {
    beam: new THREE.BoxGeometry(1, 1, 1),
    post: new THREE.CylinderGeometry(.1, .14, 1, 7),
    ring: new THREE.TorusGeometry(1, .12, 8, 30),
    shard: new THREE.OctahedronGeometry(.3, 0),
    canopy: new THREE.ConeGeometry(1, .55, 6),
    creature: new THREE.DodecahedronGeometry(.28, 0),
    cloud: new THREE.DodecahedronGeometry(.65, 1)
  };
}

type Materials = ReturnType<typeof createMaterials>;
type Geometry = ReturnType<typeof createGeometry>;

function EcologyManifestation({ geometry, materials, relative, site, worldMode, siteRuntime, groundY }: {
  geometry: Geometry;
  materials: Materials;
  relative: [number, number, number];
  site: WildsWorldEcologyProjection;
  worldMode: WildsSettlementWorldMode;
  siteRuntime?: WildsSiteRuntimeProjection;
  groundY: number;
}) {
  const bearing = useMemo(() => encounterBearing(site.seedDigest), [site.seedDigest]);
  const groundAt = useMemo(() => {
    if (!siteRuntime?.physical.mountainFields.length) return;
    const c = Math.cos(bearing), s = Math.sin(bearing);
    return (x:number,z:number) => {
      const y = wildsSiteRuntimeGroundY(siteRuntime,"wildz.space.outer.v1",
        site.position.x + c*x + s*z, site.position.z - s*x + c*z, Number.NaN);
      return Number.isFinite(y) ? y-groundY : 0;
    };
  }, [siteRuntime,site.position.x,site.position.z,groundY,bearing]);
  return <group name={`ecology-${site.familyId}`} position={relative} rotation={[0,bearing,0]}>
    <mesh position={[0, .04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[site.radius * .66, site.radius * .66, 1]}>
      <circleGeometry args={[1, 32]} />
      <primitive attach="material" object={materials.earth} />
    </mesh>
    {site.phase === "aftermath" ? (
      <EcologyAftermath site={site} geometry={geometry} materials={materials} groundAt={groundAt} />
    ) : <>
      <FamilyKit bearing={bearing} familyId={site.familyId} geometry={geometry} materials={materials} groundAt={groundAt} />
      <SignalInstances geometry={geometry} materials={materials} site={site} groundAt={groundAt} />
    </>}
    <Html center distanceFactor={11} occlude={false} position={[0, 3.55, 0]} zIndexRange={[8, 1]}>
      <div className="wilds-ecology-world-label"><strong>{site.name}</strong><span>{worldMode === "receiz_live" ? site.phase : `Practice · ${site.phase}`}</span></div>
    </Html>
  </group>;
}

function FamilyKit({ bearing, familyId, geometry, materials, groundAt }: { bearing:number; familyId: WildsEcologyFamilyId; geometry: Geometry; materials: Materials; groundAt?: (x:number,z:number)=>number }) {
  if (!WILDS_ECOLOGY_FAMILIES.includes(familyId)) return null;
  switch (familyId) {
    case "wandering-market": return <MarketKit geometry={geometry} materials={materials} />;
    case "echo-ruin": return <RuinKit geometry={geometry} materials={materials} />;
    case "unstable-portal": return <PortalKit geometry={geometry} materials={materials} />;
    case "convergence-festival": return <FestivalKit geometry={geometry} materials={materials} />;
    case "creature-migration": return <MigrationKit bearing={bearing} groundAt={groundAt} />;
    case "resource-bloom": return <BloomKit geometry={geometry} materials={materials} groundAt={groundAt} />;
    case "stormfront": return <StormKit geometry={geometry} materials={materials} />;
    case "settlement-distress": return <DistressKit geometry={geometry} materials={materials} />;
  }
}

function Shared({ geometry, material, ...props }: { geometry: THREE.BufferGeometry; material: THREE.Material } & ComponentProps<"mesh">) {
  return <mesh {...props}><primitive attach="geometry" object={geometry} /><primitive attach="material" object={material} /></mesh>;
}

function MarketKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  return <group name="wandering-market">
    {[-2.1, 0, 2.1].map((x, index) => <group key={x} position={[x, 0, index % 2 ? -.5 : .5]}>
      <Shared geometry={geometry.post} material={materials.timber} position={[-.7, .85, 0]} scale={[1, 1.7, 1]} />
      <Shared geometry={geometry.post} material={materials.timber} position={[.7, .85, 0]} scale={[1, 1.7, 1]} />
      <Shared geometry={geometry.canopy} material={index === 1 ? materials.gold : materials.cloth} position={[0, 1.85, 0]} scale={[1.15, 1, 1.15]} />
      <Shared geometry={geometry.beam} material={materials.timber} position={[0, .62, 0]} scale={[1.65, .18, 1.05]} />
    </group>)}
  </group>;
}

function RuinKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  return <group name="echo-ruin">
    {[-1.5, 1.5].map((x) => <Shared castShadow geometry={geometry.beam} key={x} material={materials.stone} position={[x, 1.4, 0]} scale={[.6, 2.8, .7]} />)}
    <Shared castShadow geometry={geometry.beam} material={materials.stone} position={[0, 2.65, 0]} rotation={[0, 0, .08]} scale={[3.5, .55, .7]} />
    <Shared geometry={geometry.shard} material={materials.prism} position={[0, .72, 0]} scale={[1.35, 2.1, 1.35]} />
  </group>;
}

function PortalKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  const root = useRef<THREE.Group>(null);
  const {motionScale} = useWildsReadability();
  useFrame(({ clock }) => { if (root.current && motionScale) root.current.rotation.y = clock.elapsedTime * .22; });
  return <group name="unstable-portal" position={[0, 1.85, 0]} ref={root}>
    {[0, 1, 2].map((index) => <Shared geometry={geometry.ring} key={index} material={index === 1 ? materials.gold : materials.prism} rotation={[index * .7, index * .45, 0]} scale={1 + index * .34} />)}
    <pointLight color="#809cff" distance={8} intensity={1.5} />
  </group>;
}

function FestivalKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  return <group name="convergence-festival">
    <Shared geometry={geometry.post} material={materials.gold} position={[0, 1.7, 0]} scale={[1.35, 3.4, 1.35]} />
    {[1.2, 2.1, 3].map((radius, index) => <Shared geometry={geometry.ring} key={radius} material={index % 2 ? materials.cloth : materials.teal} position={[0, 1.2 + index * .55, 0]} rotation={[-Math.PI / 2, 0, index * .4]} scale={radius} />)}
    <Shared geometry={geometry.canopy} material={materials.cloth} position={[0, 3.45, 0]} scale={[.68, 1.15, .68]} />
  </group>;
}

function MigrationKit({ bearing, groundAt }: { bearing:number; groundAt?: (x:number,z:number)=>number }) {
  const geometry = useMemo(migrationGeometry, []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76}), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); },[geometry,material]);
  return <group name="creature-migration" position-y={-.34}>
    <MovingInstances count={9} geometry={geometry} material={material} groundAt={groundAt} phase={bearing} />
  </group>;
}

function BloomKit({ geometry, materials, groundAt }: { geometry: Geometry; materials: Materials; groundAt?: (x:number,z:number)=>number }) {
  return <group name="resource-bloom"><MovingInstances count={11} geometry={geometry.shard} material={materials.gold} vertical groundAt={groundAt} /></group>;
}

function StormKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  const readability = useWildsReadability();
  return <group name="stormfront">
    {[-2.2, 0, 2.2].map((x) => <group key={x} position={[x, 0, 0]}>
      <Shared geometry={geometry.post} material={materials.danger} position={[0, 1.35, 0]} scale={[1.6, 2.7, 1.6]} />
      <Shared geometry={geometry.shard} material={materials.prism} position={[0, 2.85, 0]} scale={[1.1, 1.7, 1.1]} />
    </group>)}
    {[-1.2, 0, 1.2].map((x) => <Shared geometry={geometry.cloud} key={x} material={materials.cloud} position={[x, 4.05 + Math.abs(x) * .2, 0]} scale={[1.8, .72, 1.15]} />)}
    <pointLight castShadow={false} color="#8ca8ff" distance={7} intensity={readability.threatEmissive * 1.4} position={[0, 3.2, 0]} />
  </group>;
}

function DistressKit({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  return <group name="settlement-distress">
    {[-2.4, 0, 2.4].map((x) => <group key={x} position={[x, 0, 0]}>
      <Shared geometry={geometry.beam} material={materials.stone} position={[0, .55, 0]} scale={[1.35, 1.1, .75]} />
      <Shared geometry={geometry.shard} material={materials.danger} position={[0, 1.65, 0]} scale={[.8, 1.3, .8]} />
    </group>)}
    <Shared geometry={geometry.beam} material={materials.gold} position={[0, .22, 0]} rotation={[0, .28, 0]} scale={[4.8, .22, .38]} />
  </group>;
}

function SignalInstances({ geometry, materials, site, groundAt }: {
  geometry: Geometry; materials: Materials; site: WildsWorldEcologyProjection; groundAt?: (x:number,z:number)=>number
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { radius, intensity, phase, seedDigest } = site;
  useLayoutEffect(() => {
    const group = mesh.current;
    if (!group) return;
    const marker = new THREE.Object3D();
    const active = phase === "active";
    const tint = new THREE.Color(intensity === "high" ? "#ff9568" : intensity === "social" ? "#ffd977" : "#87ffca");
    const reach = Math.min(4.2, radius * .46);
    for (let index = 0; index < 6; index++) {
      const variation = (parseInt(seedDigest.slice(7+index*2,9+index*2),16) || 0) / 255;
      const angle = index * Math.PI / 3 + (variation-.5)*.29;
      const r = reach * (.72 + variation*.28);
      const x = Math.cos(angle)*r, z = Math.sin(angle)*r;
      const h = (.56 + variation*.65) * (active ? 1.3 : .85);
      marker.position.set(x, (groundAt?.(x,z) ?? 0) + .28*h, z);
      marker.rotation.set(0,-angle,.1+variation*.19);
      marker.scale.set(.43,h,.43);
      marker.updateMatrix();
      group.setMatrixAt(index,marker.matrix);
      group.setColorAt(index,tint);
    }
    group.instanceMatrix.needsUpdate = true;
    if (group.instanceColor) group.instanceColor.needsUpdate = true;
    group.computeBoundingSphere();
  }, [radius, intensity, phase, seedDigest, groundAt]);
  return <instancedMesh args={[geometry.shard, materials.prism, 6]} ref={mesh} />;
}

function MovingInstances({ count, geometry, material, vertical = false, groundAt, phase = 0 }: { phase?:number; count: number; geometry: THREE.BufferGeometry; material: THREE.Material; vertical?: boolean; groundAt?: (x:number,z:number)=>number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const {motionScale} = useWildsReadability();
  const runtime = useRef<WildsMovingInstancesRuntime | null>(null);
  if (!runtime.current) runtime.current = createWildsMovingInstancesRuntime();
  const staticLoad = useRef(-1);
  useLayoutEffect(() => { staticLoad.current = -1; }, [motionScale,count,vertical,groundAt,phase]);
  useFrame(({ scene, clock }) => {
    const field = wildsFieldForScene(scene);
    const weather = field?.weather;
    const time = field?.visualSeconds ?? clock.elapsedTime;
    const load = weather ? wildsEcologyLoad(weather) : 0;
    if (!motionScale) {
      // Reflect weather changes in a still pose without walking or bobbing.
      const pose = load >= .4 ? 1 : 0;
      if (staticLoad.current === pose) return;
      staticLoad.current = pose;
      writeWildsMovingInstances(runtime.current!, mesh.current, count, 0, vertical, groundAt, pose, phase);
    } else writeWildsMovingInstances(runtime.current!, mesh.current, count, time, vertical, groundAt, load, phase);
  });
  return <instancedMesh args={[geometry, material, count]} ref={mesh} />;
}

type AftermathBatch = {
  shape: keyof Geometry;
  finish: keyof Materials;
  transforms: THREE.Matrix4[];
};

/** One placement pass per resolved site. Reuse the site's existing meshes and
 * materials, with at most three instanced draws and no lights or pickup actors. */
function buildAftermath(site: WildsWorldEcologyProjection, groundAt?: (x: number, z: number) => number) {
  const { visualKit } = projectEnvironmentalAftermath({ familyId: site.familyId, eventId: site.id });
  const batches: AftermathBatch[] = [];
  const rotation = new THREE.Euler();
  const orientation = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const size = new THREE.Vector3();
  function place(shape: keyof Geometry, finish: keyof Materials) {
    const transforms: THREE.Matrix4[] = [];
    batches.push({ shape, finish, transforms });
    return (x: number, y: number, z: number, sx: number, sy: number, sz: number, pitch = 0, yaw = 0, roll = 0) => {
      position.set(x, y + (groundAt?.(x, z) ?? 0), z);
      orientation.setFromEuler(rotation.set(pitch, yaw, roll));
      transforms.push(new THREE.Matrix4().compose(position, orientation, size.set(sx, sy, sz)));
    };
  }
  switch (visualKit) {
    case "new-beacons": {
      const stone = place("beam", "stone");
      const cap = place("beam", "gold");
      const beacon = place("shard", "teal");
      for (const x of [-2.4, 0, 2.4]) {
        stone(x, .55, 0, 1.35, 1.1, .75);
        stone(x, .13, 0, 1.62, .26, .96);
        cap(x, 1.14, 0, 1.44, .12, .82);
        cap(x, .83, .38, .24, .24, .05, 0, 0, Math.PI / 4);
        beacon(x, 1.55, 0, .92, 1.25, .92);
      }
      break;
    }
    case "warm-lanterns": {
      const stand = place("beam", "timber");
      const lamp = place("creature", "gold");
      const shade = place("canopy", "cloth");
      for (let i = 0; i < 5; i++) {
        const x = i - 2, z = 1.1 * Math.sin(i * 1.37), h = 1.12 + .24 * (i % 2);
        stand(x, h / 2, z, .12, h, .12);
        stand(x, h, z, .53, .08, .53);
        lamp(x, h + .26, z, .77, .95, .77);
        shade(x, h + .6, z, .38, .48, .38);
      }
      break;
    }
    case "soft-tracks": {
      const nest = place("ring", "timber");
      const egg = place("creature", "gold");
      const tracks = place("creature", "stone");
      for (const x of [-1.1, 1.1]) {
        nest(x, .13, -.5, .73, .65, 1.5, Math.PI / 2);
        nest(x, .24, -.5, .65, .6, .92, Math.PI / 2, .08);
        for (let i = 0; i < 3; i++) {
          egg(x + .23 * Math.sin(i * 2.094), .24, -.5 + .23 * Math.cos(i * 2.094), .63, .86, .63, 0, 0, .14 * (i - 1));
        }
      }
      for (let i = 0; i < 7; i++) {
        const x = 1.1 - i * .14 + (i % 2 ? .14 : -.14), z = .45 + i * .33;
        tracks(x, .06, z, .29, .06, .36);
        tracks(x - .04, .06, z - .13, .1, .06, .15);
        tracks(x + .04, .06, z - .13, .1, .06, .15);
      }
      break;
    }
    case "lumen-meadow": {
      const shoot = place("post", "teal");
      const leaves = place("shard", "teal");
      const bud = place("creature", "gold");
      for (let i = 0; i < 19; i++) {
        const angle = 2.39996 * i, radius = .61 * Math.sqrt(i);
        const x = radius * Math.sin(angle), z = radius * Math.cos(angle), h = .48 + .12 * (i % 5);
        shoot(x, h / 2, z, .31, h, .31);
        for (const side of [-1, 1]) leaves(x + .11 * side, h * .58, z, .22, .68, .28, 0, 0, -.83 * side);
        bud(x, h, z, .48, .57, .48);
      }
      break;
    }
    case "remembering-stones": {
      const slab = place("beam", "stone");
      const etching = place("beam", "teal");
      for (let i = -3; i <= 3; i++) {
        const x = i * .76, z = .16 * i * i - 1, h = 1.95 - .32 * Math.abs(i);
        slab(x, h / 2, z, .69, h, .49);
        slab(x, h + .06, z, .75, .15, .61);
        for (let line = 0; line < 3; line++) {
          etching(x, h - .19 - line * .16, z, .37 - .09 * line, .045, .5);
        }
      }
      break;
    }
    case "quiet-prism": {
      const fracture = place("beam", "teal");
      const crystal = place("shard", "prism");
      for (let i = -4; i <= 4; i++) {
        const x = i * .61, z = Math.sin(i * 1.4) * .21;
        fracture(x, .073, z, .77, .054, .14, 0, -.45 * Math.cos(i * 1.4));
        crystal(x, .14, z, .56, 2.5 - .5 * Math.abs(i), .57, .18, 0, -.1 * i);
      }
      break;
    }
    case "rain-glass": {
      const glass = place("shard", "prism");
      const base = place("creature", "stone");
      for (let i = 0; i < 21; i++) {
        const angle = i * 2.4, radius = .68 * Math.sqrt(i);
        const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
        base(x, .09, z, 1.28, .53, .9);
        glass(x, .21, z, .76, 1.15 + (i % 5) * .78, .81, .38 * Math.cos(angle), 0, .38 * Math.sin(angle));
      }
      break;
    }
    case "ribbons-in-wind": {
      const pole = place("beam", "timber");
      const ribbon = place("beam", "cloth");
      const cord = place("beam", "gold");
      for (const x of [-1.8, 0, 1.8]) {
        pole(x, 1.35, 0, .12, 2.7, .12);
        cord(x, 2.46, 0, 1.44, .09, .1);
        for (const i of [-2, -1, 1, 2]) {
          const h = 1.2 - .22 * Math.abs(i);
          ribbon(x + i * .25, 2.45 - h * .5, 0, .15, h, .035);
        }
      }
      break;
    }
  }
  return { visualKit, batches };
}

function EcologyAftermath({ site, geometry, materials, groundAt }: {
  site: WildsWorldEcologyProjection; geometry: Geometry; materials: Materials;
  groundAt?: (x: number, z: number) => number;
}) {
  const { visualKit, batches } = useMemo(() => buildAftermath(site, groundAt), [site, groundAt]);
  return <group name={`ecology-aftermath-${visualKit}`}>
    {batches.map(batch => <AftermathInstances key={batch.shape + batch.finish} batch={batch}
      geometry={geometry[batch.shape]} material={materials[batch.finish]} moving={visualKit === "ribbons-in-wind" && batch.finish === "cloth"} />)}
  </group>;
}

function AftermathInstances({ batch, geometry, material, moving }: {
  batch: AftermathBatch; geometry: THREE.BufferGeometry; material: THREE.Material; moving: boolean;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { motionScale } = useWildsReadability();
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    if (moving) target.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.transforms.forEach((matrix, index) => target.setMatrixAt(index, matrix));
    target.instanceMatrix.needsUpdate = true;
    target.computeBoundingSphere();
    if (moving && target.boundingSphere) target.boundingSphere.radius += .55;
  }, [batch, moving, motionScale]);
  useFrame(({ scene, clock }) => {
    const target = mesh.current;
    if (!moving || !target || !motionScale) return;
    const wind = foliageWindForScene(scene);
    if (!wind) return;
    const values = target.instanceMatrix.array;
    // Bend the free tip while retaining the top edge at its original peg.
    for (let i = 0; i < batch.transforms.length; i++) {
      const base = batch.transforms[i].elements, offset = i * 16;
      const wave = (11 + 6 * Math.sin(clock.elapsedTime * 3.4 + i)) * motionScale;
      const x = wind.x * wave, z = wind.y * wave;
      values[offset + 4] = -x;
      values[offset + 6] = -z;
      values[offset + 12] = base[12] + x * .5;
      values[offset + 14] = base[14] + z * .5;
    }
    target.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh args={[geometry, material, batch.transforms.length]} ref={mesh} />;
}
