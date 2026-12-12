import { createWildsKaiWeatherSample } from "./wilds-kai-wind";

/** Transient render inputs. The scene has one weather sample and one local
 * explorer, regardless of how many other players or animals are in view. */
export function createWildsEnvironmentResponse() {
  return {
    weather: createWildsKaiWeatherSample(),
    rain: 0, actorY: 0, disturbance: 0, swimming: false,
    wake: 0, directionX: 0, directionZ: -1
  };
}
export type WildsEnvironmentResponse = ReturnType<typeof createWildsEnvironmentResponse>;

export function writeWildsExplorerDisturbance(
  field: WildsEnvironmentResponse, worldY: number, swimDepth: number | undefined,
  heading: number, effort: number, motion: number
) {
  field.actorY = worldY;
  field.swimming = swimDepth !== undefined;
  field.disturbance = Math.min(1, Math.max(0, effort)) * motion;
  // Fade the surface disturbance as a diver leaves the upper water column.
  field.wake = swimDepth === undefined ? 0 : Math.max(0, 1 - Math.abs(swimDepth) / .85)
    * (field.disturbance * .86 + .14 * motion);
  if (field.wake > 0) {
    field.directionX = -Math.sin(heading);
    field.directionZ = -Math.cos(heading);
  }
}

/** Smoothly weight a member's response, keeping the paths, time and
 * encounter positions unchanged. No proximity scans outside the two draws. */
export function wildsAmbientResponse(
  field: WildsEnvironmentResponse, aquatic: boolean, dx: number, y: number, dz: number
) {
  if (!field.disturbance || aquatic !== field.swimming) return 0;
  const dy = y - field.actorY - (aquatic ? .45 : 1.2);
  const proximity = 1 - (dx * dx + dz * dz + dy * dy) / (aquatic ? 6.25 : 30.25);
  return proximity > 0 ? field.disturbance * proximity * proximity : 0;
}
