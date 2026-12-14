import { WILDS_INTERACTION_DISTANCE, type WildsPresence } from "./multiplayer-core";
import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import type { WildsRoamingCreaturePresence } from "./wilds-roaming-presence";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

type Point = { x: number; z: number };
type Encounter = { owner: WildsPresence; creature: WildsRoamingCreaturePresence };

// Keep the closest few in stable atlas order on ties. Avoid allocating a
// sorted copy of the crowd on every joystick tick, even in a packed plaza.
function nearest<T>(values: readonly T[], at: (value: T) => Point, rankBy: (value: T) => Point,
  radius: number, limit: number) {
  const candidates = indexWildsPoints(values, at);
  return (center: Point) => {
    const result: T[] = [];
    const distances: number[] = [];
    for (const entry of candidates(center, radius)) {
      const point = at(entry);
      if (!(Math.hypot(point.x - center.x, point.z - center.z) <= radius)) continue;
      const owner = rankBy(entry);
      const distance = (owner.x - center.x) ** 2 + (owner.z - center.z) ** 2;
      if (result.length === limit && distance >= distances[limit - 1]!) continue;
      let i = Math.min(result.length, limit - 1);
      while (i > 0 && distances[i - 1]! > distance) {
        result[i] = result[i - 1]!;
        distances[i] = distances[i - 1]!;
        i--;
      }
      result[i] = entry;
      distances[i] = distance;
    }
    return result;
  };
}

export function indexWildsExplorers(players: readonly WildsPresence[]) {
  return nearest(players, player => player, player => player, 28, 12);
}

export function indexWildsChallenges(players: readonly WildsPresence[], selfId: string) {
  const eligible: Encounter[] = [];
  for (const owner of players) {
    if (!owner.roamingCreatures?.length || owner.practice || owner.status === "private" ||
      sameWildzPlayerCoordinate(owner.playerId, selfId)) continue;
    for (const creature of owner.roamingCreatures) {
      if (!creature.returning && (creature.phase === "roaming" || creature.phase === "observing")) {
        eligible.push({ owner, creature });
      }
    }
  }
  // A creature may be far from its owner. Check range at its physical
  // location and retain the original owner-distance order for challenges.
  return nearest(eligible, pair => pair.creature, pair => pair.owner, WILDS_INTERACTION_DISTANCE, 6);
}
