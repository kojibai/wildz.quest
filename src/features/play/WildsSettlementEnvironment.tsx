"use client";

import { createHollowBloom, createHollowGlass, slateRoof } from "./wilds-settlement-finish";
import { useWildsNaturalTexture } from "./wilds-natural-material";
import { useWildsRockTexture } from "./wilds-rock-material";
import { useWildsGroundTexture } from "./wilds-ground-texture";
import { blendWildsPath, blendWildsPool } from "./wilds-soft-banks";
import { useFrame } from "@react-three/fiber";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { Html } from "@react-three/drei";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { commonsCompassRose } from "./wilds-landmark-detail";
import { useWildsReadability } from "./WildsReadabilityContext";
import * as THREE from "three";
import type { WildsSettlementDefinition } from "./wilds-settlements";
import type { WildsWorldProjection } from "./wilds-world-state";
import { WILDS_SETTLEMENT_PHYSICAL_DIMENSIONS } from "./wilds-physical-dimensions";

export type WildsSettlementWorldMode = "receiz_live" | "kai_live" | "local_practice" | "connecting";

export function WildsSettlementEnvironment({
  settlement,
  relative,
  livingWorld,
  worldMode,
  includeLight = true
}: {
  includeLight?: boolean;
  settlement: WildsSettlementDefinition;
  relative: { x: number; z: number };
  livingWorld?: WildsWorldProjection | null;
  worldMode: WildsSettlementWorldMode;
}) {
  const timber = useWildsNaturalTexture("bark"), stone = useWildsRockTexture();
  const materials = useMemo(() => ({
    timber: new THREE.MeshStandardMaterial({ map: timber, color: "#86512d", roughness: .88 }),
    timberLight: new THREE.MeshStandardMaterial({ map: timber, color: "#b38451", roughness: .78 }),
    plaster: new THREE.MeshStandardMaterial({ map: stone, color: "#ffefd0", roughness: .84 }),
    roof: Object.assign(new THREE.MeshStandardMaterial({ color: "#306359", roughness: .72, metalness: .08 }), { onBeforeCompile: slateRoof }),
    stone: new THREE.MeshStandardMaterial({ color: "#718177", roughness: .94 }),
    gold: new THREE.MeshStandardMaterial({ color: settlement.accent, emissive: "#8a5a12", emissiveIntensity: .34, metalness: .48, roughness: .3 }),
    moss: new THREE.MeshStandardMaterial({ color: "#5d9b67", roughness: .9 }),
    glass: createHollowGlass(),
    crystal: new THREE.MeshPhysicalMaterial({ color: "#bfefff", emissive: "#2c8f9e", emissiveIntensity: .42, clearcoat: .72, roughness: .16, transparent: true, opacity: .86 }),
    card: new THREE.MeshPhysicalMaterial({ color: "#ffe5a2", emissive: "#d8962b", emissiveIntensity: .72, clearcoat: .7, clearcoatRoughness: .2, roughness: .28 })
  }), [settlement.accent, timber, stone]);
  const geometry = useMemo(() => ({
    post: new THREE.CylinderGeometry(.13, .18, 2.5, 8),
    beam: new THREE.BoxGeometry(1, 1, 1),
    lamp: new THREE.OctahedronGeometry(.13, 0),
    paving: new THREE.CylinderGeometry(1, 1, .1, 32),
    glass: new THREE.OctahedronGeometry(.48, 1)
  }), []);

  useEffect(() => () => {
    Object.values(materials).forEach((material) => material.dispose());
    Object.values(geometry).forEach((item) => item.dispose());
  }, [geometry, materials]);

  return (
    <group name="wayfinder-hollow-settlement" position={[relative.x, 0, relative.z]}>
      <SettlementPaths />
      <TrailGate geometry={geometry} materials={materials} />
      <DawnCommons geometry={geometry} materials={materials} />
      <MosslightAtelier geometry={geometry} materials={materials} includeLight={includeLight} />
      <CartographerHouse materials={materials} />
      <MonumentWalk geometry={geometry} livingWorld={livingWorld} materials={materials} worldMode={worldMode} />
      <SettlementLamps geometry={geometry} materials={materials} />
    </group>
  );
}

type Materials = Record<"timber" | "timberLight" | "plaster" | "roof" | "stone" | "gold" | "moss" | "glass" | "crystal" | "card", THREE.Material> & {glass: THREE.MeshStandardMaterial; crystal: THREE.MeshPhysicalMaterial};
type Geometry = Record<"post" | "beam" | "lamp" | "paving" | "glass", THREE.BufferGeometry>;

function SharedMesh({ geometry, material, ...props }: { geometry: THREE.BufferGeometry; material: THREE.Material } & React.ComponentProps<"mesh">) {
  return <mesh {...props}><primitive attach="geometry" object={geometry} /><primitive attach="material" object={material} /></mesh>;
}

const SettlementPaths = memo(function SettlementPaths() {
  const grain = useWildsGroundTexture();
  const [commons, trail] = useMemo(() => [blendWildsPool, blendWildsPath].map((blend, index) => {
    const paving = new THREE.MeshStandardMaterial({
      map: grain, color: new THREE.Color(1.62, 1.44, 1.16), roughness: .94,
      opacity: .86, transparent: true, alphaTest: .001
    });
    paving.onBeforeCompile = blend;
    paving.customProgramCacheKey = () => "wilds-paving-" + index;
    return paving;
  }), [grain]);
  useEffect(() => () => { commons.dispose(); trail.dispose(); }, [commons, trail]);
  return <group name="settlement-path-network">
    <mesh position={[0, .015, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[3.25, 40]} /><primitive attach="material" object={commons} /></mesh>
    {[
      { position: [3.8, .02, 4.2] as const, rotation: -Math.PI / 4, length: 11 },
      { position: [-3.2, .02, -1.4] as const, rotation: Math.PI / 2.7, length: 7.4 },
      { position: [3.2, .02, -1.6] as const, rotation: -Math.PI / 2.7, length: 7.2 },
      { position: [0, .02, -4.5] as const, rotation: 0, length: 9 }
    ].map((path, index) => <mesh key={index} position={path.position} rotation={[-Math.PI / 2, 0, path.rotation]}><planeGeometry args={[1.42, path.length]} /><primitive attach="material" object={trail} /></mesh>)}
  </group>;
});

const TrailGate = memo(function TrailGate({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  const dimensions = WILDS_SETTLEMENT_PHYSICAL_DIMENSIONS.trailGate;
  return <group name="district-trail-gate" position={dimensions.local} rotation={[0, Math.PI / 4, 0]}>
    {[-1, 1].map((side) => <SharedMesh castShadow geometry={geometry.post} key={side} material={materials.timber} position={[side * 1.45, 1.25, 0]} />)}
    <SharedMesh castShadow geometry={geometry.beam} material={materials.timberLight} position={[0, dimensions.beamCenterY, 0]} scale={dimensions.beamScale} />
    <SharedMesh geometry={geometry.beam} material={materials.gold} position={[0, 2.5, .24]} rotation={[0, 0, Math.PI / 4]} scale={[.72, .12, .08]} />
    <SharedMesh geometry={geometry.beam} material={materials.gold} position={[0, 2.5, .25]} rotation={[0, 0, -Math.PI / 4]} scale={[.72, .12, .08]} />
    <mesh castShadow position={[-1.45, 2.65, 0]}><coneGeometry args={[.34, .8, 6]} /><primitive attach="material" object={materials.roof} /></mesh>
    <mesh castShadow position={[1.45, 2.65, 0]}><coneGeometry args={[.34, .8, 6]} /><primitive attach="material" object={materials.roof} /></mesh>
  </group>;
});

const DawnCommons = memo(function DawnCommons({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  return <group name="district-dawn-commons" position={[0, 0, 1]}>
    <SharedMesh geometry={geometry.paving} material={materials.plaster} position={[0, .05, 0]} scale={[3.1, 1, 3.1]} />
    <TimberHall materials={materials} />
    <CompassGarden materials={materials} />
  </group>;
});

const TimberHall = memo(function TimberHall({ materials }: { materials: Materials }) {
  const dimensions = WILDS_SETTLEMENT_PHYSICAL_DIMENSIONS.timberHall;
  const joinery = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const frame = joinery.current;
    if (!frame) return;
    let i = 0;
    const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
    const beam = (x:number,y:number,z:number,w:number,h:number,d:number,angle=0) => {
      matrix.makeRotationZ(angle).scale(scale.set(w,h,d)).setPosition(x,y,z);
      frame.setMatrixAt(i++,matrix);
    };
    // Eaves, corner posts, braces, lintel, threshold and window sills stay
    // within the existing roof overhang. One batch also casts their shadows.
    beam(0,2.48,0,4.56,.2,2.98);
    beam(0,1.97,1.48,1.26,.16,.18);
    beam(0,.15,1.5,1.24,.11,.32);
    for (const side of [-1,1]) {
      beam(side*1.65,1.3,1.43,.2,2.6,.18);
      beam(side*2.15,1.28,1.37,.14,2.56,.16);
      beam(side*1.33,2.18,1.46,.81,.1,.115,-side*.67);
      beam(side*.51,1.05,1.48,.1,1.9,.14);
      beam(side*1.22,1.02,1.49,.82,.1,.26);
      beam(side*1.22,1.83,1.47,.79,.085,.16);
    }
    frame.count = i;
    frame.instanceMatrix.needsUpdate = true;
  }, []);
  return <group name="wayfinder-timber-hall" position={dimensions.districtLocal}>
    <mesh castShadow receiveShadow position={[0, dimensions.bodyCenterY, 0]}><boxGeometry args={dimensions.bodySize} /><primitive attach="material" object={materials.plaster} /></mesh>
    <instancedMesh ref={joinery} args={[undefined,materials.timber,15]} castShadow receiveShadow>
      <boxGeometry />
    </instancedMesh>
    <mesh castShadow position={[0, dimensions.roofCenterY, 0]} rotation={[0, Math.PI / 4, 0]} scale={dimensions.roofScale}><octahedronGeometry args={[1, 0]} /><primitive attach="material" object={materials.roof} /></mesh>
    <mesh receiveShadow position={[0, 1.08, 1.47]}><boxGeometry args={[.92, 1.72, .12]} /><primitive attach="material" object={materials.timberLight} /></mesh>
    <mesh position={[.31,1.04,1.56]}><torusGeometry args={[.064,.017,5,12]} /><primitive attach="material" object={materials.gold} /></mesh>
    {[-1.22, 1.22].map((x) => <mesh key={x} position={[x, 1.42, 1.47]}><boxGeometry args={[.62, .72, .1]} /><primitive attach="material" object={materials.glass} /></mesh>)}
  </group>;
});

const CompassGarden = memo(function CompassGarden({ materials }: { materials: Materials }) {
  const rose = useMemo(commonsCompassRose, []);
  useEffect(() => () => rose.dispose(), [rose]);
  return <group name="commons-compass-garden" position={[0, .15, -2.05]}>
    <mesh rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[.92, .11, 8, 36]} /><primitive attach="material" object={materials.gold} /></mesh>
    <mesh geometry={rose}><meshStandardMaterial vertexColors metalness={.27} roughness={.55} /></mesh>
    <mesh position={[0,.16,0]}><octahedronGeometry args={[.12]} /><primitive attach="material" object={materials.card} /></mesh>
  </group>;
});

const MosslightAtelier = memo(function MosslightAtelier({ geometry, materials, includeLight }: { geometry: Geometry; materials: Materials; includeLight: boolean }) {
  return <group name="district-mosslight-atelier" position={[-6, 0, -3]} rotation={[0, .55, 0]}>
    <mesh castShadow position={[0, 1.05, 0]}><cylinderGeometry args={[1.65, 1.9, 2.1, 10]} /><primitive attach="material" object={materials.timberLight} /></mesh>
    <mesh castShadow position={[0, 2.42, 0]}><coneGeometry args={[2.05, 1.3, 10]} /><primitive attach="material" object={materials.moss} /></mesh>
    <mesh position={[0, 1.42, 1.78]} rotation={[0, 0, .08]} scale={[.72, .98, .12]}><primitive attach="geometry" object={geometry.beam} /><primitive attach="material" object={materials.card} /></mesh>
    <mesh position={[0, 1.42, 1.86]}><torusGeometry args={[.24, .04, 6, 24]} /><primitive attach="material" object={materials.gold} /></mesh>
    {includeLight ? <pointLight color="#8ff0a4" distance={6} intensity={1.5} position={[0, 2.2, 1.2]} /> : null}
  </group>;
});

const CartographerHouse = memo(function CartographerHouse({ materials }: { materials: Materials }) {
  return <group name="district-cartographer-house" position={[6, 0, -4]} rotation={[0, -.42, 0]}>
    <mesh castShadow position={[0, 1.55, 0]}><cylinderGeometry args={[1.15, 1.42, 3.1, 8]} /><primitive attach="material" object={materials.plaster} /></mesh>
    <mesh castShadow position={[0, 3.28, 0]}><coneGeometry args={[1.62, 1.52, 8]} /><primitive attach="material" object={materials.roof} /></mesh>
    {[-.48, .48].map((x) => <mesh key={x} position={[x, 1.9, 1.2]}><boxGeometry args={[.42, .82, .12]} /><primitive attach="material" object={materials.glass} /></mesh>)}
    <mesh position={[0, 4.24, 0]}><sphereGeometry args={[.22, 12, 8]} /><primitive attach="material" object={materials.gold} /></mesh>
    <mesh position={[0, 4.58, 0]} rotation={[0, 0, -.28]}><coneGeometry args={[.14, .72, 4]} /><primitive attach="material" object={materials.card} /></mesh>
  </group>;
});

function MonumentWalk({ geometry, livingWorld, materials, worldMode }: { geometry: Geometry; livingWorld?: WildsWorldProjection | null; materials: Materials; worldMode: WildsSettlementWorldMode }) {
  const monumentIds = livingWorld?.defeatedBossIds.slice(-6) ?? [];
  const canonical = worldMode === "receiz_live";
  return <group name="district-monument-walk" position={[0, 0, -8]}>
    <mesh position={[0, .12, 0]}><boxGeometry args={[6.4, .24, 1.55]} /><primitive attach="material" object={materials.stone} /></mesh>
    {(monumentIds.length ? monumentIds : ["awaiting-first-victory"]).map((bossId, index, list) => {
      const x = (index - (list.length - 1) / 2) * .92;
      return <group key={bossId} name={`world-memory-${bossId}`} position={[x, .68, 0]}>
        <SharedMesh geometry={geometry.glass} material={materials.crystal} scale={monumentIds.length ? 1 : .72} />
        <mesh position={[0, -.52, 0]}><cylinderGeometry args={[.32, .42, .3, 10]} /><primitive attach="material" object={materials.gold} /></mesh>
      </group>;
    })}
    <Html center distanceFactor={10} occlude={false} position={[0, 2, 0]} zIndexRange={[10, 1]}>
      <div className="wilds-settlement-memory-label"><strong>{canonical ? "Canonical world memory" : "Practice memory"}</strong><span>{canonical ? `${monumentIds.length} shared victories remembered` : "Not shared world truth"}</span></div>
    </Html>
  </group>;
}

const SettlementLamps = memo(function SettlementLamps({ geometry, materials }: { geometry: Geometry; materials: Materials }) {
  const { darkness } = useWildsReadability();
  const bloom = useMemo(createHollowBloom, []);
  const panes = useRef<THREE.InstancedMesh>(null);
  useEffect(() => () => bloom.material.dispose(), [bloom]);
  const lamp = useRef<THREE.MeshBasicMaterial>(null);
  // The atelier starts glowing in a shower, followed by the street lamps.
  // Reuse the existing materials without adding any light passes.
  useFrame(({scene},dt)=>{
    if (!lamp.current) return;
    const field=wildsFieldForScene(scene);
    const rain=field?.weather.precipitation ?? 0;
    const light=1+Math.max(darkness,.66*THREE.MathUtils.smoothstep(rain,.36,.82));
    const windows=.42+Math.max(darkness,.52*THREE.MathUtils.smoothstep(rain,.22,.65));
    const step=Math.min(.1,dt);
    lamp.current.color.setScalar(THREE.MathUtils.damp(lamp.current.color.r,light,2,step));
    materials.glass.emissiveIntensity=THREE.MathUtils.damp(materials.glass.emissiveIntensity,windows,3,step);
    materials.crystal.emissiveIntensity = materials.glass.emissiveIntensity;
    bloom.intensity.value = .24 * materials.glass.emissiveIntensity;
  });
  const posts = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<THREE.InstancedMesh>(null);
  const positions = useMemo(() => [[5.2, 5.6], [2.5, 2.7], [-2.5, 2.3], [-4.2, -1.8], [3.9, -2.3], [-1.8, -5.7], [1.8, -5.7]] as const, []);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    if (panes.current) {
      const hall = WILDS_SETTLEMENT_PHYSICAL_DIMENSIONS.timberHall.settlementLocal;
      const house = new THREE.Matrix4().makeRotationY(-.42).setPosition(6,0,-4);
      for (const [i, side] of [-1,1].entries()) {
        panes.current.setMatrixAt(i,matrix.makeTranslation(1.22*side,1.42,hall[2]+1.54)
          .scale(new THREE.Vector3(1.65,1.75,1)));
        panes.current.setMatrixAt(i+2,matrix.makeTranslation(.48*side,1.9,1.28)
          .scale(new THREE.Vector3(1.18,1.75,1)).premultiply(house));
      }
      panes.current.instanceMatrix.needsUpdate = true;
    }
    positions.forEach(([x, z], index) => {
      matrix.compose(new THREE.Vector3(x, .8, z), new THREE.Quaternion(), new THREE.Vector3(.42, .62, .42));
      posts.current?.setMatrixAt(index, matrix);
      matrix.compose(new THREE.Vector3(x, 1.62, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      lights.current?.setMatrixAt(index, matrix);
      // Cool atelier lanterns, warm archive lamps, green trail markers.
      lights.current?.setColorAt(index, new THREE.Color(z < -5 ? "#88ffd2" : x < 0 ? "#85ddff" : "#ffcf77"));
    });
    if (posts.current) posts.current.instanceMatrix.needsUpdate = true;
    if (lights.current) {
      lights.current.instanceMatrix.needsUpdate = true;
      if (lights.current.instanceColor) lights.current.instanceColor.needsUpdate = true;
    }
  }, [positions]);
  return <group name="settlement-lamp-kit">
    <instancedMesh name="hollow-window-bloom" ref={panes} args={[undefined, bloom.material, 4]} raycast={() => {}}>
      <planeGeometry />
    </instancedMesh>
    <instancedMesh args={[geometry.post, materials.timber, positions.length]} castShadow ref={posts} />
    <instancedMesh args={[geometry.lamp, undefined, positions.length]} ref={lights}>
      <meshBasicMaterial ref={lamp} />
    </instancedMesh>
  </group>;
});
