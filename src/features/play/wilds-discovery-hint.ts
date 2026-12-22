import { cardinalForDegrees } from "./world-heading-compass";
import type { ActiveEncounterState, EncounterState } from "./encounter-state";

export type WildsDiscoveryHintMedium = "ground" | "water" | "air";

function discoveryMedium({ placement }: ActiveEncounterState): WildsDiscoveryHintMedium {
  return placement?.layer === "air"
    ? "air"
    : placement?.layer === "surface" || placement?.layer === "water-column" || placement?.layer === "seabed"
      ? "water"
      : "ground";
}

export function projectWildsDiscoveryHint(encounter: EncounterState) {
  if (encounter.phase !== "hint") return null;
  const placement = encounter.placement;
  const medium = discoveryMedium(encounter);
  const point = medium === "air" && placement
    ? Object.freeze({ x: placement.x, z: placement.z, ...(placement.origin ? { origin: placement.origin } : {}), surfaceWorldY: placement.worldY })
    : Object.freeze({ ...encounter.searchPoint });
  return Object.freeze({
    medium,
    point,
    showHabitatCover: medium !== "air",
    activateOnSignal: medium === "air"
  });
}

const signs = {
  grass: ["Grass bends against the wind", "A trail parts the grass"],
  flowers: ["Petals scatter", "The flowers tremble"],
  tree: ["A branch dips", "Leaves stir"],
  rock: ["Pebbles shift", "Something scrapes the stone"],
  cave: ["A footfall echoes", "A hollow knock answers"],
  water: ["Ripples spread", "Bubbles rise"],
  ruin: ["Dust slips between the stones", "A loose stone rocks"],
  energy: ["A spark flickers", "A soft glow pulses"],
  air: ["A shadow passes overhead", "A glint hangs in the air"]
} as const;

/** Reuse the admitted direction from the tap, never the hidden creature's identity. */
export function describeWildsTrail(encounter: ActiveEncounterState,
  leader: string | undefined, beat: number) {
  const medium = discoveryMedium(encounter);
  const cover = medium === "ground" ? encounter.cover ?? "grass" : medium;
  const direction = encounter.direction;
  const bearing = medium !== "air" && direction && cardinalForDegrees(Math.atan2(direction.x, -direction.z) * 180 / Math.PI);
  const sign = signs[cover][beat % 2];
  const clue = bearing ? sign + " " + bearing + " of the ring" : sign;
  if (medium === "air") return sign + ". Tap the ring.";
  if (encounter.trend === "farther") return "Back a little. " + clue + ".";
  if (encounter.proximity === "hot" || encounter.trend === "steady") return clue + ". Tap there.";
  if (encounter.trend === "closer") return "Almost there. " + clue + ".";
  return leader ? leader + " pauses. " + clue + "." : clue + ".";
}
