'use client';

import { Html } from '@react-three/drei';
import { useFrame } from "@react-three/fiber";
import { wildsConstructionOccludesCamera } from "./wilds-construction-camera";
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WildsBuildingShowcase, WildsBuildingShowcasePart } from './wilds-building-showcases';
import { useWildsRockTexture } from './wilds-rock-material';

type Point = Readonly<{ x: number; z: number }>;
const RANGE = 70;

function makeShowcaseMesh(building: WildsBuildingShowcase) {
  const wedge = new THREE.Shape().moveTo(-.5, -.5).lineTo(.5, -.5).lineTo(0, .5).closePath();
  const gable = new THREE.ExtrudeGeometry(wedge, { depth: 1, bevelEnabled: false });
  gable.translate(0, 0, -.5);
  const indexedBox = new THREE.BoxGeometry();
  const box = indexedBox.toNonIndexed();
  indexedBox.dispose();
  const source: WildsBuildingShowcasePart[] = [...building.parts];
  const plans = building.plans;
  if (plans) {
    const x = plans.x - building.origin.x, y = plans.y - building.origin.y, z = plans.z - building.origin.z;
    source.push({ position: { x, y: y + .018, z }, size: { x: .58, y: .034, z: .38 }, color: 'lamp' },
      { position: { x, y: y + .038, z: z - .15 }, size: { x: .57, y: .027, z: .035 }, color: 'trim' });
  }
  const structural: THREE.BufferGeometry[] = [], accents: THREE.BufferGeometry[] = [];
  const roof = building.solids.find(box => box.id.endsWith(":ceiling"))!;
  const width = roof.halfExtents.x - .22, depth = roof.halfExtents.z - .22;
  const top = roof.center.y - building.origin.y - roof.halfExtents.y;
  const zones = [new Array<number>(), new Array<number>()] as const;
  // Keep both original draws. Only their index ranges change on a wall crossing.
  for (const part of source) {
    const shape = (part.gable ? gable : box).clone();
    shape.scale(part.size.x, part.size.y, part.size.z);
    shape.translate(part.position.x, part.position.y, part.position.z);
    const color = new THREE.Color(building.palette[part.color]);
    const count = shape.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const accent = part.color === "lamp" || part.color === "window";
    const {x,y,z} = part.position;
    const zone = y >= top ? 1 : y <= 0 ? 0 : z >= depth - .2 ? 2 : z <= -depth + .2 ? 4
      : Math.abs(Math.abs(x)-width+.12)<.03 ? (x < 0 ? 8 : 16) : 0;
    zones[accent ? 1 : 0].push(zone);
    (accent ? accents : structural).push(shape);
  }
  const meshes = [structural, accents].map((parts, i) => {
    const geometry = mergeGeometries(parts);
    const index = new THREE.BufferAttribute(new Uint16Array(geometry.getAttribute("position").count), 1);
    geometry.setIndex(index);
    const sizes = parts.map(part => part.getAttribute("position").count);
    const update = (mask:number) => {
      let vertex = 0, count = 0;
      for (let k=0; k<sizes.length; k++) {
        const end = vertex + sizes[k]!;
        if (zones[i]![k]! & mask) vertex = end;
        else while (vertex < end) index.array[count++] = vertex++;
      }
      geometry.setDrawRange(0, count);
      index.needsUpdate = true;
    };
    update(0);
    return {geometry, update};
  });
  for (const shape of [...structural, ...accents, gable, box]) shape.dispose();
  const walls = building.solids.filter(box => /:(ceiling|wall-front-1|wall-back|wall-side-1|wall-side--1)$/.test(box.id)).map(box => {
    const label = box.id.split(":").at(-1);
    const mask = label === "ceiling" ? 1 : label === "wall-front-1" ? 2 : label === "wall-back" ? 4 : label === "wall-side--1" ? 8 : 16;
    return {mask, box: mask === 2 ? {center:{...box.center,x:building.origin.x},halfExtents:{...box.halfExtents,x:width}} : box};
  });
  return {meshes, walls};
}

function ShowcaseBuilding({ building, player, elevation }: {
  building: WildsBuildingShowcase; player: Point; elevation: number;
}) {
  const texture = useWildsRockTexture();
  const {meshes, walls} = useMemo(() => makeShowcaseMesh(building), [building]);
  useEffect(() => () => meshes.forEach(mesh => mesh.geometry.dispose()), [meshes]);
  const distance = Math.hypot(building.entrance.x - player.x, building.entrance.z - player.z);
  const { origin } = building;
  const root = useRef<THREE.Group>(null);
  const mask = useRef(0);
  const eye = useMemo(() => new THREE.Vector3(), []);
  const focus = useMemo(() => new THREE.Vector3(), []);
  useFrame(({camera}) => {
    let hidden = 0;
    if (distance < 16 && root.current) {
      root.current.getWorldPosition(eye);
      focus.set(origin.x-eye.x, origin.y-eye.y+.9, origin.z-eye.z);
      eye.copy(camera.position).add(focus);
      eye.y -= .9;
      for (const wall of walls) {
        if (wildsConstructionOccludesCamera(wall.box,eye,focus)) hidden |= wall.mask;
      }
      if (hidden) hidden |= 1;
    }
    if (mask.current !== hidden) {
      for (const mesh of meshes) mesh.update(hidden);
      mask.current = hidden;
    }
  });
  return <group ref={root} name={building.id} position={[origin.x - player.x, origin.y - elevation, origin.z - player.z]}>
    {meshes[0] ? <mesh geometry={meshes[0].geometry} receiveShadow><meshStandardMaterial vertexColors roughness={.92} map={texture} /></mesh> : null}
    {meshes[1] ? <mesh geometry={meshes[1].geometry}><meshStandardMaterial vertexColors roughness={.35} emissive="#9d763f" emissiveIntensity={.18} /></mesh> : null}
    {distance < 22 && distance > 4.5 ? <Html center position={[0, 3.22, building.entrance.z - origin.z]} zIndexRange={[5, 1]} style={{ pointerEvents: 'none' }}>
      <span className="wilds-cave-entrance-cue">{building.name}</span>
    </Html> : null}
  </group>;
}

export function WildsBuildingShowcases({ buildings, player, elevation }: {
  buildings: readonly WildsBuildingShowcase[]; player: Point; elevation: number;
}) {
  return <>{buildings.filter(site => Math.hypot(site.origin.x - player.x, site.origin.z - player.z) <= RANGE).map(building =>
    <ShowcaseBuilding key={building.id} building={building} player={player} elevation={elevation} />
  )}</>;
}
