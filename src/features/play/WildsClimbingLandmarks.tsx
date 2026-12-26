'use client';

import { useEffect, useMemo } from 'react';
import type { Texture } from 'three';
import type { WildsClimbingLandmark } from './wilds-climbing-landmarks';
import { useWildsRockTexture, weatherWildsStone } from './wilds-rock-material';
import { WILDS_TERRAIN_TILE_SIZE } from './wilds-terrain-authority';
import { createWildsWaterfallCrossingGeometry } from './wilds-waterfall-crossing-geometry';

type Horizontal = Readonly<{ x: number; z: number }>;

function Formation({ landmark, player, elevation, texture }: {
  landmark: WildsClimbingLandmark; player: Horizontal; elevation: number; texture: Texture;
}) {
  const { origin } = landmark;
  const geometry = useMemo(() => createWildsWaterfallCrossingGeometry(landmark.solids, landmark.ledges, origin, landmark.kind, landmark.ridge), [landmark, origin]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name={landmark.id} castShadow receiveShadow geometry={geometry}
    position={[origin.x - player.x, origin.y - elevation, origin.z - player.z]}>
    <meshStandardMaterial map={texture} onBeforeCompile={weatherWildsStone} vertexColors roughness={.94} />
  </mesh>;
}

export function WildsClimbingLandmarks({ landmarks, player, elevation }: {
  landmarks: readonly WildsClimbingLandmark[]; player: Horizontal; elevation: number;
}) {
  const texture = useWildsRockTexture();
  const x = (Math.floor(player.x / WILDS_TERRAIN_TILE_SIZE) + .5) * WILDS_TERRAIN_TILE_SIZE;
  const z = (Math.floor(player.z / WILDS_TERRAIN_TILE_SIZE) + .5) * WILDS_TERRAIN_TILE_SIZE;
  const nearby = useMemo(() => landmarks.filter(value => Math.hypot(value.origin.x - x, value.origin.z - z) < 69), [landmarks, x, z]);
  return <>{nearby.map(landmark =>
    <Formation key={landmark.id} landmark={landmark} player={player} elevation={elevation} texture={texture} />
  )}</>;
}
