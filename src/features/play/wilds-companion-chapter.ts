import { carryWorldPoint, worldCoordinate, worldDistance, type WorldPoint } from "./wilds-world-frame";
import { isSummitMemory, sanitizeWildsJourney, type WildsJourneyMemory } from "./wilds-journey";

export type WildsCompanionChapter = Readonly<{
  companionName: string;
  sharedPlaces: number;
  firstMeeting?: Readonly<{ text: string; position: WorldPoint }>;
  revisit?: Readonly<{ memoryId: string; text: string }>;
  opportunity?: Readonly<{ siteKey: string; text: string; position: WorldPoint }>;
}>;

const actions = {
  summit: "You reached this summit together.",
  "summit-rest": "You fell asleep on this peak with your companion beside you.",
  camp: "You lit a bonfire here together.",
  met: "This is near the place where you first met.",
  home: "You have rested together at this shelter before.",
  built: "You completed construction together here.",
  discovered: "You discovered this place together.",
  harvest: "You have gathered resources together here."
} as const;

/** Journal facts and current route capabilities only. No invented feelings or progression. */
export function projectWildsCompanionChapter(input: {
  companion: Readonly<{ id: string; name: string }> | undefined;
  memories: readonly WildsJourneyMemory[];
  position: Readonly<WorldPoint>;
  inOuterWorld: boolean;
  summitId?: string;
  capabilities: readonly string[];
  discovery?: Readonly<{
    key: string;
    entrance: Readonly<{ x: number; z: number }>;
    routes: readonly Readonly<{ safe: boolean; requirements: readonly string[] }>[];
  }>;
}): WildsCompanionChapter | null {
  if (!input.companion) return null;
  const shared = sanitizeWildsJourney(input.memories).filter(memory => memory.companionId === input.companion?.id);
  const first = shared.find(memory => memory.kind === "met");
  // Existing journal coordinates are outer-world coordinates. Never match an interior at the same X/Z.
  const nearby = input.inOuterWorld ? shared.filter(memory => isSummitMemory(memory) ? memory.subjectId === input.summitId : worldDistance(memory.position,input.position) <= 8) : [];
  const priority = { "summit-rest": -2, summit: -1, met: 0, home: 1, built: 2, discovered: 3, harvest: 4, camp: 5 };
  nearby.sort((a,b) => priority[a.kind]-priority[b.kind] || b.timestamp-a.timestamp);
  const revisit = nearby[0];
  const supported = new Set(input.capabilities);
  const routes = input.inOuterWorld ? input.discovery?.routes.filter(route => route.requirements.length > 0 && route.requirements.every(requirement => supported.has(requirement))) ?? [] : [];
  const route = routes.find(route => route.safe) ?? routes[0];
  return {
    companionName: input.companion.name,
    sharedPlaces: new Set(shared.map(memory => isSummitMemory(memory) ? memory.subjectId : `${worldCoordinate(memory.position,"x",true)},${worldCoordinate(memory.position,"z",true)}`)).size,
    ...(first ? { firstMeeting: { text: `Your first meeting is recorded near X ${worldCoordinate(first.position,"x")} · Z ${worldCoordinate(first.position,"z")}.`, position: first.position } } : {}),
    ...(revisit ? { revisit: { memoryId: revisit.id, text: actions[revisit.kind] } } : {}),
    ...(route && input.discovery ? { opportunity: { siteKey: input.discovery.key, position: carryWorldPoint(input.position,{x:input.discovery.entrance.x,z:input.discovery.entrance.z}),
      text: `${input.companion.name}'s ${[...new Set(route.requirements)].map(value => value.replaceAll("-", " ")).join(" + ")} abilities match a route at your next discovery. Check the route conditions when you arrive.` } } : {})
  };
}
