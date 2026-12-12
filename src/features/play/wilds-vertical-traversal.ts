import { WILDS_PLAYER_BODY_HEIGHT } from "./wilds-player-body";
import type { WildsLedgeTraversal } from './wilds-ledge-traversal';

export type WildsVerticalTraversalLayer = "ground" | "water" | "air";
export type WildsVerticalTraversalIntent = -1 | 0 | 1;

export type WildsVerticalTraversalState = {
  layer: WildsVerticalTraversalLayer;
  offset: number;
  worldY: number;
  intent: WildsVerticalTraversalIntent;
  safeMin: number;
  safeMax: number;
  /** A tapped dive continues toward this bounded depth across animation frames. */
  targetWorldY?: number;
  /** Transient ballistic jump; never a companion flight capability. */
  jumpVelocity?: number;
  passiveFall?: boolean;
  ledge?: WildsLedgeTraversal;
  ledgeRelease?: Readonly<{ x: number; z: number; startY: number }>;
};

export type WildsVerticalTraversalStep = {
  layer: WildsVerticalTraversalLayer;
  deltaSeconds: number;
  intent: WildsVerticalTraversalIntent;
  terrainElevation: number;
  waterSurfaceY?: number;
  pressurePotential?: number;
  liftPotential?: number;
  stamina: number;
  powered?: boolean;
  assistedGlide?: boolean;
  obstacleTopY?: number;
  ceilingY?: number;
  initialOffset?: number;
  steppedOff?: boolean;
};

const WATER_FLOOR_CLEARANCE = .32;
export const WILDS_SWIM_SURFACE_CLEARANCE = 1.35;
const AIR_GROUND_CLEARANCE = .35;
const AIR_OBSTACLE_CLEARANCE = .35;
const AIR_CEILING_CLEARANCE = .45;
export const WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE = 6;
export const WILDS_GLIDE_CRUISE_CLEARANCE = 5.25;
const POWERED_TAKEOFF_SPEED = 2.15;
const POWERED_ASCENT_BASE_SPEED = 1.2;
const POWERED_ASCENT_LIFT_SPEED = .7;
const POWERED_DESCENT_SPEED = 1.05;
const GLIDE_TAKEOFF_SPEED = 2.0;
const GLIDE_ASCENT_SPEED = 1.0;

function bounded(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function quantize(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function createWildsVerticalTraversalState(): WildsVerticalTraversalState {
  return { layer: "ground", offset: 0, worldY: 0, intent: 0, safeMin: 0, safeMax: 0 };
}

export function resetWildsVerticalTraversalState(state: WildsVerticalTraversalState) {
  state.layer = "ground";
  state.offset = 0;
  state.worldY = 0;
  state.intent = 0;
  state.safeMin = 0;
  state.safeMax = 0;
  delete state.targetWorldY;
  delete state.jumpVelocity;
  delete state.passiveFall;
  delete state.ledge;
  delete state.ledgeRelease;
  return state;
}

/** Ease the body back over its admitted foothold during the ballistic release. */
export function wildsLedgeReleaseBlend(state: WildsVerticalTraversalState) {
  if (!state.ledgeRelease) return 0;
  const floor = state.worldY - state.offset;
  const height = state.ledgeRelease.startY - floor;
  const standing = bounded(state.offset / Math.max(.02, height), 0, 1);
  return standing * standing * (3 - 2 * standing);
}

export const WILDS_JUMP_SPEED = 6.1;
export const WILDS_JUMP_GRAVITY = 14;
export function requestWildsJump(state: WildsVerticalTraversalState, stamina: number) {
  if (state.layer !== "ground" || state.jumpVelocity !== undefined || state.ledge) return {ok: false as const, reason: "Land before jumping again."};
  if (!Number.isFinite(stamina) || stamina <= 0) return {ok: false as const, reason: "Rest before jumping."};
  state.jumpVelocity = WILDS_JUMP_SPEED;
  state.layer = "air";
  return {ok: true as const};
}

export function requestWildsDive(state: WildsVerticalTraversalState) {
  if (state.layer !== "water") return { ok: false as const, reason: "Enter deep water with a swimming companion first, then tap Dive." };
  const floorY = state.worldY - state.offset + state.safeMin;
  if (state.worldY <= floorY + .05) return { ok: false as const, reason: "You are at the safe depth limit here. Move to deeper water, or use a companion with stronger diving ability." };
  state.targetWorldY = Math.max(floorY, state.worldY - 2);
  return { ok: true as const, targetWorldY: state.targetWorldY };
}

export function writeWildsVerticalTraversalStep(
  state: WildsVerticalTraversalState,
  input: WildsVerticalTraversalStep
) {
  if (!Number.isFinite(input.deltaSeconds)
    || !Number.isFinite(input.terrainElevation)
    || !Number.isFinite(input.stamina)) throw new Error("wilds_vertical_traversal_input_invalid");

  const priorLayer = state.layer;
  const delta = bounded(input.deltaSeconds, 0, .1);
  state.layer = input.layer;
  state.intent = input.intent;

  if (state.ledge && input.layer !== 'water' && !input.powered && !input.assistedGlide) {
    state.layer = 'air';
    state.worldY = state.ledge.worldY;
    state.offset = state.worldY - input.terrainElevation;
    state.safeMin = 0;
    state.safeMax = state.ledge.y - input.terrainElevation;
    return state;
  }
  delete state.ledge;

  // The camera can already be above a swimming column while the feet are
  // still metres above it. Keep gravity until physical contact with the water.
  const aboveWater = input.layer === "water" && Number.isFinite(input.waterSurfaceY) && state.worldY > input.waterSurfaceY!;
  if (input.steppedOff && priorLayer === "ground" && (input.layer === "ground" || aboveWater) && state.jumpVelocity === undefined
    && state.worldY > (aboveWater ? input.waterSurfaceY! : input.terrainElevation) + .62) {
    state.jumpVelocity = 0;
    state.passiveFall = true;
  }

  if (state.jumpVelocity !== undefined && (input.layer !== "water" || aboveWater) && input.powered !== true && input.assistedGlide !== true) {
    const floor = aboveWater ? input.waterSurfaceY! : input.terrainElevation;
    const ceiling = Number.isFinite(input.ceilingY) ? Math.max(floor, input.ceilingY! - WILDS_PLAYER_BODY_HEIGHT - .06) : Infinity;
    let remaining = delta;
    // Small deterministic substeps bound collision travel even after a stalled frame.
    while (remaining > .000001) {
      const dt = Math.min(remaining, 1/120);
      const nextY = state.worldY + state.jumpVelocity * dt - WILDS_JUMP_GRAVITY * dt * dt / 2;
      state.jumpVelocity -= WILDS_JUMP_GRAVITY * dt;
      state.worldY = Math.min(ceiling, Math.max(floor, nextY));
      if (nextY >= ceiling) state.jumpVelocity = Math.min(0, state.jumpVelocity);
      if (state.worldY <= floor && state.jumpVelocity <= 0) {
        if (aboveWater) {
          state.layer = "water";
          delete state.jumpVelocity;
          delete state.passiveFall;
          delete state.ledgeRelease;
          break;
        }
        resetWildsVerticalTraversalState(state); state.worldY = quantize(floor); return state;
      }
      remaining -= dt;
    }
    if (state.jumpVelocity !== undefined) {
      state.layer = "air";
      state.worldY = quantize(state.worldY);
      state.offset = quantize(state.worldY - input.terrainElevation);
      state.safeMin = 0;
      state.safeMax = quantize(Math.min(WILDS_JUMP_SPEED ** 2 / (2 * WILDS_JUMP_GRAVITY), ceiling - floor));
      return state;
    }
  }
  delete state.jumpVelocity;
  delete state.passiveFall;

  if (input.layer === "ground") {
    resetWildsVerticalTraversalState(state);
    state.worldY = quantize(input.terrainElevation);
    return state;
  }

  if (input.layer === "water") {
    if (!Number.isFinite(input.waterSurfaceY)) throw new Error("wilds_vertical_waterline_invalid");
    const column = Math.max(0, input.waterSurfaceY! - input.terrainElevation);
    const pressure = bounded(input.pressurePotential ?? 0, 0, 1);
    const admittedDepth = Math.min(column - WATER_FLOOR_CLEARANCE, 2.25 + pressure * 8);
    state.safeMin = quantize(Math.max(WATER_FLOOR_CLEARANCE, column - Math.max(0, admittedDepth)));
    state.safeMax = quantize(Math.max(state.safeMin, column - WILDS_SWIM_SURFACE_CLEARANCE));
    if (priorLayer !== "water") {
      state.offset = quantize(bounded(input.initialOffset ?? state.safeMax, state.safeMin, state.safeMax));
    } else {
      state.offset = quantize(bounded(state.worldY - input.terrainElevation, state.safeMin, state.safeMax));
    }
    const exhausted = input.stamina <= 0;
    if (input.intent !== 0 || exhausted) delete state.targetWorldY;
    if (state.targetWorldY !== undefined) state.targetWorldY = bounded(state.targetWorldY, input.terrainElevation + state.safeMin, input.terrainElevation + state.safeMax);
    const targetDirection = state.targetWorldY !== undefined && state.worldY > state.targetWorldY + .005 ? -1 : 0;
    const direction = exhausted ? 1 : input.intent || targetDirection;
    const speed = direction > 0 ? 1.35 : .9 + pressure * .85;
    state.offset = quantize(bounded(state.offset + direction * speed * delta, state.safeMin, state.safeMax));
    state.worldY = quantize(input.terrainElevation + state.offset);
    if (state.targetWorldY !== undefined && state.worldY <= state.targetWorldY + .005) {
      state.worldY = quantize(state.targetWorldY); state.offset = quantize(state.worldY - input.terrainElevation); delete state.targetWorldY;
    }
    return state;
  }

  const lift = bounded(input.liftPotential ?? 0, 0, 1);
  if (priorLayer === "air") state.offset = quantize(state.worldY - input.terrainElevation);
  const obstacleFloor = Number.isFinite(input.obstacleTopY)
    ? input.obstacleTopY! - input.terrainElevation + AIR_OBSTACLE_CLEARANCE
    : AIR_GROUND_CLEARANCE;
  const aboveObstacle = priorLayer === "air" && state.offset >= obstacleFloor - .000001;
  const assistedGlide = input.assistedGlide === true && input.powered !== true && input.stamina > 0;
  const baseLiftCeiling = input.powered === true ? 10 + lift * 10 : assistedGlide ? 6 + lift * 2 : 2 + lift * 10;
  const liftCeiling = input.powered !== true && priorLayer === "air"
    ? Math.max(baseLiftCeiling, state.offset)
    : baseLiftCeiling;
  const physicalCeiling = Number.isFinite(input.ceilingY)
    ? input.ceilingY! - input.terrainElevation - WILDS_PLAYER_BODY_HEIGHT - AIR_CEILING_CLEARANCE
    : liftCeiling;
  const admittedCeiling = Math.max(AIR_GROUND_CLEARANCE, Math.min(liftCeiling, physicalCeiling));
  const ceilingIntersectsActor = priorLayer === "air"
    && Number.isFinite(input.ceilingY)
    && input.terrainElevation + state.offset + WILDS_PLAYER_BODY_HEIGHT > input.ceilingY! + .000001;
  if (ceilingIntersectsActor) {
    state.safeMin = state.offset;
    state.safeMax = state.offset;
    state.worldY = quantize(input.terrainElevation + state.offset);
    return state;
  }
  const continuousCeiling = priorLayer === "air" ? Math.max(admittedCeiling, state.offset) : admittedCeiling;
  const poweredCruiseActive = input.powered === true && input.stamina > 0;
  const assistedCruiseActive = assistedGlide || poweredCruiseActive;
  const cruiseTarget = assistedCruiseActive
    ? Math.min(poweredCruiseActive ? WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE : WILDS_GLIDE_CRUISE_CLEARANCE, admittedCeiling)
    : AIR_GROUND_CLEARANCE;
  const reachedCruise = assistedCruiseActive
    && priorLayer === "air"
    && state.offset >= cruiseTarget - .000001;
  const flightFloor = poweredCruiseActive && reachedCruise ? cruiseTarget : AIR_GROUND_CLEARANCE;
  state.safeMax = quantize(continuousCeiling);
  state.safeMin = quantize(Math.min(
    state.safeMax,
    aboveObstacle ? Math.max(flightFloor, obstacleFloor) : flightFloor
  ));
  if (priorLayer !== "air") {
    state.offset = quantize(bounded(input.initialOffset ?? state.safeMin, state.safeMin, state.safeMax));
  } else {
    state.offset = quantize(bounded(state.offset, state.safeMin, state.safeMax));
  }
  const canClimb = (input.powered === true || input.assistedGlide === true) && input.stamina > 0;
  const actorFootY = input.terrainElevation + state.offset;
  const blockedBelowObstacle = Number.isFinite(input.obstacleTopY)
    && actorFootY < input.obstacleTopY! + AIR_OBSTACLE_CLEARANCE - .000001;
  const risingToCruise = canClimb && state.offset < cruiseTarget - .000001 && (input.powered === true || input.intent >= 0);
  const aboveGlideCeiling = assistedGlide && state.offset > baseLiftCeiling + .000001;
  const direction = aboveGlideCeiling
    ? -1
    : canClimb
    ? (input.intent > 0 || risingToCruise) && blockedBelowObstacle
      ? 0
      : risingToCruise
        ? 1
        : input.intent
    : -1;
  const speed = direction > 0
    ? risingToCruise
      ? input.powered === true ? POWERED_TAKEOFF_SPEED : GLIDE_TAKEOFF_SPEED
      : input.powered === true ? POWERED_ASCENT_BASE_SPEED + lift * POWERED_ASCENT_LIFT_SPEED : GLIDE_ASCENT_SPEED + lift * .35
    : direction < 0
      ? input.powered === true ? POWERED_DESCENT_SPEED : 1.25
      : 0;
  const cruiseCeiling = risingToCruise
    ? cruiseTarget
    : state.safeMax;
  state.offset = quantize(bounded(state.offset + direction * speed * delta, state.safeMin, cruiseCeiling));
  state.worldY = quantize(input.terrainElevation + state.offset);
  return state;
}
