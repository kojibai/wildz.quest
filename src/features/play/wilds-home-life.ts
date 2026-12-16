import { squaredAddressDistance } from "./wilds-world-address";
import type { WildsJourneyMemory } from "./wilds-journey";
import { pointAddress, worldDistance, projectWorldPoint, type WorldPoint } from "./wilds-world-frame";
import { createNearestWildsHome } from "./wilds-nearest-visible";
import { createWildsHomeRotation } from "./wilds-home-rotation";
import type {PortableCardAsset} from "./portable-card";
/** Home suggestions project admitted structures and owned companions; they grant no resources. */
export type WildsHomeAction = "rest" | "craft" | "storage" | "invite";
export type WildsHomeResident = Readonly<{ id: string; name: string; card?: PortableCardAsset }>;
export type WildsHomeStructure = Readonly<{ structureId: string; blueprint: string; position: WorldPoint }>;
export type WildsHomeLife = Readonly<{
  title: string;
  routine: string;
  companion?: WildsHomeResident;
  activities: readonly Readonly<{ action: WildsHomeAction; label: string; reason: string; structureId: string }>[];
}>;

/** Build a viewer-local index once per frame change. Keep the source next
 * to its projection so navigation and journal writes never save a view. */
export function indexOwnedHomes<T extends WildsHomeStructure>(structures: readonly T[], origin?: WorldPoint["origin"]) {
  const rows = [];
  for (const source of structures) {
    if (source.blueprint !== "trail-shelter") continue;
    const position = projectWorldPoint(source.position, origin);
    if (position) rows.push({source, position});
  }
  return createNearestWildsHome(rows);
}

// For a journal opened beyond render distance. Never run this walk per frame.
export function distantShelter<T extends WildsHomeStructure>(structures: readonly T[], player: WorldPoint) {
  const here = pointAddress(player);
  let best: T | undefined, nearest: bigint | undefined;
  for (const structure of structures) {
    if (structure.blueprint !== "trail-shelter") continue;
    const d = squaredAddressDistance(pointAddress(structure.position), here);
    if (nearest === undefined || d < nearest) { nearest = d; best = structure; }
  }
  return best;
}

export function familiarResidents(home: WildsHomeStructure, journal: readonly WildsJourneyMemory[]) {
  const rested = new Set<string>();
  for (const note of journal) {
    if (note.kind === "home" && note.subjectId === home.structureId && note.companionId &&
        worldDistance(note.position, home.position) <= 6) rested.add(note.companionId);
  }
  return rested;
}

export function wildsHomeSite(shelter: WildsHomeStructure, structures: readonly WildsHomeStructure[]) {
  let bench: WildsHomeStructure | undefined;
  let cache: WildsHomeStructure | undefined;
  for (const item of structures) {
    const workbench = item.blueprint === "steward-workbench";
    const storage = item.blueprint === "trail-cache";
    if (!(workbench && !bench) && !(storage && !cache)) continue;
    if (worldDistance(item.position, shelter.position) <= 24) {
      if (workbench) bench = item;
      else cache = item;
      if (bench && cache) break;
    }
  }
  return { shelter, bench, cache };
}

export function projectWildsHomeLife(input: {
  structures: readonly WildsHomeStructure[];
  companions: readonly WildsHomeResident[];
  activeCompanionId?: string;
  preferredHomeId?: string;
  now: number;
}): WildsHomeLife | null {
  let shelter: WildsHomeStructure | undefined;
  for (const item of input.structures) {
    if (item.blueprint !== "trail-shelter") continue;
    if (item.structureId === input.preferredHomeId) {
      shelter = item;
      break;
    }
    if (!shelter || item.structureId.localeCompare(shelter.structureId) < 0) shelter = item;
  }
  if (!shelter) return null;
  const day = Math.floor(Math.max(0, Number.isFinite(input.now) ? input.now : 0) / 86_400_000);
  const companion = createWildsHomeRotation(input.companions).companion(day, input.activeCompanionId);
  return wildsHomePlan(wildsHomeSite(shelter, input.structures), day, companion, input.activeCompanionId);
}

export function wildsHomePlan({ shelter, bench, cache }: ReturnType<typeof wildsHomeSite>,
  day: number, companion?: WildsHomeResident, activeCompanionId?: string): WildsHomeLife {
  const phase = day % 3;
  const routine = phase === 0 ? "Recover together, then choose a fresh trail." : phase === 1 && bench
    ? "Prepare your tools together before the next expedition." : cache ? "Put away your gathered materials and make room for another discovery." : "Return from the trail and take a quiet moment together.";
  const activities: WildsHomeLife["activities"][number][] = [{ action: "rest", label: "Rest together", reason: "Recover beside your shelter.", structureId: shelter.structureId }];
  if (bench) activities.push({ action: "craft", label: "Prepare tools", reason: "Use your nearby workbench.", structureId: bench.structureId });
  if (cache) activities.push({ action: "storage", label: "Store materials", reason: "Manage the supplies in your nearby cache.", structureId: cache.structureId });
  if (companion && companion.id !== activeCompanionId) activities.push({ action: "invite", label: `Spend time with ${companion.name}`, reason: "Choose this companion for your next journey.", structureId: shelter.structureId });
  return { title: "Life at your shelter", routine, companion, activities };
}
