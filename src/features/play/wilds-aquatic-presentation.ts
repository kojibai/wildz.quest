import { sampleWildsTerrainAtGroundElevation, type WildsTerrainSample } from "./wilds-terrain-authority";
import { WILDS_WATERLINE_ELEVATION } from "./wilds-terrain-rendering";

export { WILDS_WATERLINE_ELEVATION } from "./wilds-terrain-rendering";

export type WildsAquaticPresentation = Readonly<{
  mode: "land" | "wade" | "blocked" | "swim";
  terrainElevation: number;
  waterSurfaceY: number;
  waterDepth: number;
  actorLocalY: number;
  actorWorldY: number;
  cameraSubmersionAllowed: boolean;
  scubaVisible: boolean;
}>;

export type WildsAquaticPresentationInput = Readonly<{
  terrain: WildsTerrainSample;
  canSwim: boolean;
  airborne: boolean;
}>;

export type WildsAquaticPositionInput = Readonly<{
  x: number;
  z: number;
  canSwim: boolean;
  airborne: boolean;
  groundElevation?: number | null;
  supportElevation?: number | null;
  /** Inside a separate space the terrain at the same outdoor X/Z is unrelated. */
  interiorFloorY?: number;
  siteWater?: Readonly<{ floorY: number; waterSurfaceY: number }>;
}>;

export const WILDS_SITE_SWIM_DEPTH = 1.35;

let terrainProjections = 0;

function quantize(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function projectWildsAquaticPresentation(input: WildsAquaticPresentationInput): WildsAquaticPresentation {
  const aquatic = input.terrain.surface === "shallow-water" || input.terrain.surface === "deep-water";
  const waterDepth = aquatic ? quantize(Math.max(0, WILDS_WATERLINE_ELEVATION - input.terrain.elevation)) : 0;
  const mode = input.airborne
    ? "land" as const
    : input.terrain.surface === "deep-water"
      ? input.canSwim ? "swim" as const : "blocked" as const
      : input.terrain.surface === "shallow-water"
        ? "wade" as const
        : "land" as const;
  const actorWorldY = mode === "swim"
    ? quantize(WILDS_WATERLINE_ELEVATION - Math.min(2.1, Math.max(1.35, waterDepth * 0.42)))
    : input.terrain.elevation;

  return Object.freeze({
    mode,
    terrainElevation: input.terrain.elevation,
    waterSurfaceY: WILDS_WATERLINE_ELEVATION,
    waterDepth,
    actorLocalY: mode === "swim" ? quantize(actorWorldY - input.terrain.elevation) : 0,
    actorWorldY,
    // A non-swimmer dropped into deep water still physically sinks below its surface.
    cameraSubmersionAllowed: mode === "swim" || mode === "blocked",
    scubaVisible: mode === "swim"
  });
}

export function projectWildsAquaticPresentationAtPosition(input: WildsAquaticPositionInput) {
  if (input.siteWater && (input.supportElevation ?? -Infinity) < input.siteWater.waterSurfaceY) {
    const { floorY, waterSurfaceY } = input.siteWater;
    const terrainElevation = Math.max(floorY, input.supportElevation ?? -Infinity);
    const waterDepth = Math.max(0, waterSurfaceY - terrainElevation);
    const mode = input.airborne || waterDepth <= .05 ? 'land' : waterDepth <= WILDS_SITE_SWIM_DEPTH ? 'wade' : input.canSwim ? 'swim' : 'blocked';
    const actorLocalY = mode === 'swim' ? Math.max(.32, waterDepth - Math.min(2.1, Math.max(1.35, waterDepth * .42))) : 0;
    return Object.freeze({ mode, terrainElevation, waterSurfaceY, waterDepth, actorLocalY, actorWorldY: terrainElevation + actorLocalY,
      cameraSubmersionAllowed: mode === 'swim' || mode === 'blocked', scubaVisible: mode === 'swim' });
  }
  const floor = Number.isFinite(input.supportElevation) ? input.supportElevation! : input.interiorFloorY;
  if (floor === undefined) {
    terrainProjections += 1;
    return projectWildsAquaticPresentation({
      terrain: sampleWildsTerrainAtGroundElevation(input.x, input.z, input.groundElevation),
      canSwim: input.canSwim,
      airborne: input.airborne
    });
  }
  const elevation = quantize(floor);
  return Object.freeze({
    mode: "land" as const,
    terrainElevation: elevation,
    waterSurfaceY: input.interiorFloorY === undefined ? WILDS_WATERLINE_ELEVATION : elevation,
    waterDepth: 0,
    actorLocalY: 0,
    actorWorldY: elevation,
    cameraSubmersionAllowed: false,
    scubaVisible: false
  });
}

export function wildsAquaticPresentationDiagnostics() {
  return Object.freeze({ terrainProjections });
}
