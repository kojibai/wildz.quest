'use client';

import { Html } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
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
  for (const part of source) {
    const shape = (part.gable ? gable : box).clone();
    shape.scale(part.size.x, part.size.y, part.size.z);
    shape.translate(part.position.x, part.position.y, part.position.z);
    const color = new THREE.Color(building.palette[part.color]);
    const count = shape.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (part.color === 'lamp' || part.color === 'window' ? accents : structural).push(shape);
  }
  const meshes = [mergeGeometries(structural), mergeGeometries(accents)];
  for (const shape of [...structural, ...accents, gable, box]) shape.dispose();
  return meshes;
}

function ShowcaseBuilding({ building, player, elevation }: {
  building: WildsBuildingShowcase; player: Point; elevation: number;
}) {
  const texture = useWildsRockTexture();
  const meshes = useMemo(() => makeShowcaseMesh(building), [building]);
  useEffect(() => () => meshes.forEach(mesh => mesh?.dispose()), [meshes]);
  const distance = Math.hypot(building.entrance.x - player.x, building.entrance.z - player.z);
  const { origin } = building;
  return <group name={building.id} position={[origin.x - player.x, origin.y - elevation, origin.z - player.z]}>
    {meshes[0] ? <mesh geometry={meshes[0]} receiveShadow><meshStandardMaterial vertexColors roughness={.92} map={texture} /></mesh> : null}
    {meshes[1] ? <mesh geometry={meshes[1]}><meshStandardMaterial vertexColors roughness={.35} emissive="#9d763f" emissiveIntensity={.18} /></mesh> : null}
    {distance < 22 ? <Html center position={[0, 3.22, building.entrance.z - origin.z]} zIndexRange={[5, 1]} style={{ pointerEvents: 'none' }}>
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
