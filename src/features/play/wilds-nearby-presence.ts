import { WILDS_INTERACTION_DISTANCE, type WildsPresence } from "./multiplayer-core";
import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import type { WildsRoamingCreaturePresence } from "./wilds-roaming-presence";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

type Point = { x: number; z: number };
type Encounter = { owner: WildsPresence; creature: WildsRoamingCreaturePresence };

// Keep the closest few in stable atlas order on ties. Avoid allocating a
// sorted copy of the crowd on every joystick tick, even in a packed plaza.
function nearest<T>(values: readonly T[], at: (value: T) => Point, rankBy: (value: T) => Point,
  radius: number, limit: number, id?: (value:T) => string, detailRadius = radius) {
  const candidates = indexWildsPoints(values, at);
  return (center: Point, shown?: ReadonlySet<string>, meet?: string, selected?: string | null) => {
    const result: T[] = [];
    const distances: number[] = [];
    for (const entry of candidates(center, radius + (shown?.size ? 2 : 0))) {
      const point = at(entry);
      // Hold an existing actor through small range and ranking changes.
      // Never keep an absent actor or add extra meshes to the draw budget.
      const key = id?.(entry);
      const held = key !== undefined && shown?.has(key);
      const range = Math.hypot(point.x - center.x, point.z - center.z);
      const priority = key !== undefined && (key === meet || key === selected);
      if (!(range <= (priority ? radius : detailRadius) + (held ? 2 : 0))) continue;
      const owner = rankBy(entry);
      // Explicit meetups and selections come first. Existing companions
      // inside interaction range cannot be evicted by a closer passerby.
      const distance = id ? range - (priority ? 4 * radius :
        held && range <= WILDS_INTERACTION_DISTANCE ? 2 * radius : held ? 1.5 : 0)
        : (owner.x - center.x) ** 2 + (owner.z - center.z) ** 2;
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

export function indexWildsExplorers(players: readonly WildsPresence[], detailRadius = 28) {
  return nearest(players, player => player, player => player, 28, 12, player => player.playerId, detailRadius);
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

/** Sort only the selected detail set. Keep the roster's distance ranking intact. */
export function orderFieldActors<T extends Pick<WildsPresence, "playerId">>(actors: readonly T[]): readonly T[] {
  for (let i=1;i<actors.length;i++) {
    if (actors[i-1]!.playerId > actors[i]!.playerId) {
      return actors.slice().sort((a,b) => a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0);
    }
  }
  return actors;
}
