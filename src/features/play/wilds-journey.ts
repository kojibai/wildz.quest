import { readWorldPoint, worldCoordinate, worldDistance, type WorldPoint } from "./wilds-world-frame";

/** Personal recollections only: this journal never grants resources, ownership, or growth. */
export const WILDS_JOURNEY_LIMIT = 80;
export type WildsJourneyKind = "met" | "harvest" | "built" | "discovered" | "home" | "camp" | "summit" | "summit-rest";
export type WildsJourneyInput = {
  kind: WildsJourneyKind;
  subjectId: string;
  companionId?: string;
  companionName?: string;
  label: string;
  position: WorldPoint;
  /** Cumulative gate times for one complete lap. Only guides the local pace light. */
  bestLapMs?: readonly number[];
};
export type WildsJourneyMemory = WildsJourneyInput & { id: string; timestamp: number };
const kinds = new Set<WildsJourneyKind>(["met", "harvest", "built", "discovered", "home", "camp", "summit", "summit-rest"]);
const shortString = (value: unknown, limit: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : undefined;

export function wildsJourneyStorageKey(ownerId: string): string {
  return `wildz:journey:v1:${encodeURIComponent(ownerId)}`;
}

export function validTrailLap(value: unknown): value is readonly number[] {
  if (!Array.isArray(value) || value.length !== 5 || value[0] !== 0) return false;
  for (let i = 1; i < value.length; i++) {
    if (!Number.isSafeInteger(value[i]) || value[i] <= value[i-1]) return false;
  }
  return true;
}

// A single real lap, never a combination of the fastest legs from different runs.
// Use earlier gate times to break ties consistently when merging two devices.
function fasterLap(current: readonly number[] | undefined, candidate: readonly number[] | undefined) {
  if (!candidate || !current) return candidate ?? current;
  if (current[4] !== candidate[4]) return current[4]! < candidate[4]! ? current : candidate;
  for (let i = 1; i < 4; i++) {
    if (current[i] !== candidate[i]) return current[i]! < candidate[i]! ? current : candidate;
  }
  return current;
}

export function sanitizeWildsJourneyInput(value: unknown): WildsJourneyInput | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (!kinds.has(row.kind as WildsJourneyKind)) return null;
  const subjectId = shortString(row.subjectId, 256);
  const label = shortString(row.label, 240);
  const companionId = shortString(row.companionId, 256);
  const companionName = companionId ? shortString(row.companionName, 80) : undefined;
  const position = readWorldPoint(row.position as WorldPoint);
  if (!subjectId || !label || !position) return null;
  if ((row.kind === "met" || row.kind === "summit" || row.kind === "summit-rest") && !companionId) return null;
  return { kind: row.kind as WildsJourneyKind, subjectId, label,
    ...(companionId ? { companionId } : {}), ...(companionName ? { companionName } : {}),
    position,
    ...(row.kind === "discovered" && companionId && subjectId.startsWith("circuit:") && validTrailLap(row.bestLapMs)
      ? { bestLapMs: [...row.bestLapMs] } : {}) };
}

export function wildsJourneyMemoryId(input: WildsJourneyInput): string {
  // A first meeting remains the same memory even if the creature moves or is renamed.
  return JSON.stringify(input.kind === "met"
    ? [input.kind, input.companionId]
    : [input.kind, input.subjectId, input.companionId ?? ""]);
}

export function sanitizeWildsJourney(value: unknown): WildsJourneyMemory[] {
  if (!Array.isArray(value)) return [];
  const memories = new Map<string, WildsJourneyMemory>();
  // Bound work as well as output when storage is malformed or from an unknown version.
  for (const row of value.slice(-WILDS_JOURNEY_LIMIT * 4)) {
    const input = sanitizeWildsJourneyInput(row);
    if (!input || typeof row.timestamp !== "number" || !Number.isFinite(row.timestamp) || row.timestamp < 0) continue;
    const id = wildsJourneyMemoryId(input);
    const previous = memories.get(id);
    const first = !previous || row.timestamp < previous.timestamp ? { ...input, id, timestamp: row.timestamp } : previous;
    const bestLapMs = fasterLap(previous?.bestLapMs, input.bestLapMs);
    memories.set(id, bestLapMs && bestLapMs !== first.bestLapMs ? { ...first, bestLapMs } : first);
  }
  return [...memories.values()].sort((a, b) => a.timestamp - b.timestamp).slice(-WILDS_JOURNEY_LIMIT);
}

export function rememberWildsJourney(
  memories: readonly WildsJourneyMemory[], input: WildsJourneyInput, timestamp = Date.now()
): readonly WildsJourneyMemory[] {
  const clean = sanitizeWildsJourneyInput(input);
  if (!clean || !Number.isFinite(timestamp) || timestamp < 0) return memories;
  const id = wildsJourneyMemoryId(clean);
  const previous = memories.find(memory => memory.id === id);
  if (previous) {
    const bestLapMs = fasterLap(previous.bestLapMs, clean.bestLapMs);
    if (!bestLapMs || bestLapMs === previous.bestLapMs) return memories;
    return memories.map(memory => memory === previous ? { ...memory, bestLapMs } : memory);
  }
  return [...memories.slice(-(WILDS_JOURNEY_LIMIT - 1)), { ...clean, id, timestamp }];
}

export function parseWildsJourney(serialized: string | null): WildsJourneyMemory[] {
  if (!serialized || serialized.length > 300_000) return [];
  try { return sanitizeWildsJourney(JSON.parse(serialized)); } catch { return []; }
}

/** Portable explorer notes. These are not creature proofs or reward receipts. */
export type WildsJourneyJournal = { version: 1; ownerId: string; memories: readonly WildsJourneyMemory[] };

export function sanitizeWildsJourneyJournal(value: unknown, ownerId?: string): WildsJourneyJournal | undefined {
  if (!ownerId || !value || typeof value !== "object") return undefined;
  const journal = value as Partial<WildsJourneyJournal>;
  if (journal.version !== 1 || journal.ownerId !== ownerId) return undefined;
  return { version: 1, ownerId, memories: sanitizeWildsJourney(journal.memories) };
}

export function mergeWildsJourneyJournal(
  ownerId: string, local: readonly WildsJourneyMemory[], portable: unknown
): WildsJourneyJournal {
  const imported = sanitizeWildsJourneyJournal(portable, ownerId);
  return { version: 1, ownerId, memories: sanitizeWildsJourney([...local, ...(imported?.memories ?? [])]) };
}

export function isSummitMemory(memory: WildsJourneyInput): memory is WildsJourneyInput & {kind:"summit"|"summit-rest"} {
  return memory.kind === "summit" || memory.kind === "summit-rest";
}

// Track only the current stop. The journal owns all durable recollections.
// Test the follower's local position relative to the player's floor, including
// the drop behind a ledge. Do this independently of speech and its previews.
export function createSummitVisit() {
  let stop: { id:string; first:boolean; rested:boolean } | undefined;
  return (id:string | undefined, follower:{x:number;y:number;z:number} | undefined, sleeping:boolean,
    shared:readonly WildsJourneyMemory[], record:(kind:"summit"|"summit-rest",id:string)=>void) => {
    if (!id || !follower || Math.abs(follower.y)>1.25 || follower.x*follower.x + follower.z*follower.z > 9) {
      stop = undefined;
      return;
    }
    if (stop?.id !== id) {
      const rested = shared.some(m => m.kind==="summit-rest" && m.subjectId===id);
      const first = !rested && !shared.some(m => m.kind==="summit" && m.subjectId===id);
      stop = {id,first,rested};
      if (first) record("summit",id);
    }
    if (sleeping && !stop.rested) {
      stop.rested = true;
      record("summit-rest",id);
    }
    return stop;
  };
}

export const asksAboutJourney = (question:string) =>
  /\b(?:where we went|where did we go|our last (?:trip|stop|adventure)|where have we been)\b/i.test(question);

export function selectJourneyMemory(memories:readonly WildsJourneyMemory[],companionId:string,question:string,
  position?:Readonly<WorldPoint>) {
  if (!asksAboutJourney(question) && !/remember|memory|memories|together|home|met|built|explor|camp|bonfire|\b(?:summit|peak|mountain)s?\b/i.test(question)) return null;
  const shared = sanitizeWildsJourney(memories).filter(memory => memory.companionId === companionId);
  if (asksAboutJourney(question)) return shared.at(-1);
  const nearby = position ? shared.filter(memory => !isSummitMemory(memory) && worldDistance(memory.position,position) <= 8) : [];
  const memory = /\b(?:summit|peak|mountain)s?\b/i.test(question)
    ? [...shared].reverse().find(isSummitMemory)
    : /meet|met|first/i.test(question)
    ? shared.find(memory => memory.kind === "met")
    : /camp|bonfire/i.test(question) ? [...shared].reverse().find(memory=>memory.kind==="camp")
    : /home|built/i.test(question)
      ? [...shared].reverse().find(memory => memory.kind === "home" || memory.kind === "built")
      : nearby.at(-1) ?? shared.at(-1);
  return memory;
}

/** Fixed templates never interpret imported journal text as model instructions. */
export function recallWildsJourney(
  memories: readonly WildsJourneyMemory[], companionId: string, question: string,
  position?: Readonly<WorldPoint>
): string | null {
  return describeJourneyMemory(selectJourneyMemory(memories,companionId,question,position),position);
}

// A game at home and a rest both belong to the home journal. Keep
// the finer distinction for conversation without changing stored records.
export function journeyScene(memory:WildsJourneyMemory) {
  if (memory.kind==="home" || memory.kind==="discovered") {
    if (memory.subjectId.startsWith("lantern:")) return "lantern";
    if (memory.subjectId.startsWith("river:")) return "river";
    if (memory.subjectId.startsWith("higher:")) return "higher";
  }
  if (memory.kind==="discovered" && memory.subjectId.startsWith("circuit:")) return "circuit";
  return memory.kind;
}
export type JourneyScene=ReturnType<typeof journeyScene>;

export function describeJourneyMemory(memory:WildsJourneyMemory|null|undefined,position?:Readonly<WorldPoint>) {
  if (memory === null) return null;
  if (!memory) return "Your explorer journal has no matching shared memory yet. A new adventure together can change that.";
  const action: Record<JourneyScene, string> = {
    river:"you won River 31 with this companion", higher:"you called five cards in Higher or lower with this companion",
    lantern:"you won a hand of Lantern 21 with this companion", circuit:"you finished a race with this companion",
    summit: "you reached a summit together", "summit-rest": "you fell asleep on the summit with this companion beside you",
    met: "you first met this companion", harvest: "you gathered resources with this companion",
    built: "you completed construction with this companion", discovered: "you discovered a place with this companion",
    camp: "you lit a bonfire with this companion", home: "you rested at home with this companion"
  };
  const here = position && !isSummitMemory(memory) && worldDistance(memory.position,position) <= 8;
  return `Your explorer journal remembers that ${action[journeyScene(memory)]} near (${worldCoordinate(memory.position,"x")}, ${worldCoordinate(memory.position,"z")}).${here ? " You are back near that shared place." : ""}`;
}

// Count only shared fires recorded for both members of the current pack.
// No proximity guesses, imported labels, ownership or stat changes.
export function sharedCampCounts(memories:readonly WildsJourneyMemory[], leader:string, supports:readonly string[]) {
  const fires=new Map<string,Set<string>>();
  const counts=new Map<string,number>();
  for(const note of memories) {
    if(note.kind!=="camp" || !note.companionId) continue;
    const id=note.companionId;
    if(id!==leader && !supports.includes(id)) continue;
    const key=JSON.stringify([note.subjectId,worldCoordinate(note.position,"x",true),worldCoordinate(note.position,"z",true)]);
    const present=fires.get(key)??new Set<string>();
    present.add(id);
    fires.set(key,present);
  }
  for(const group of fires.values()) if(group.has(leader)) {
    for(const id of group) if(id!==leader) counts.set(id,(counts.get(id)??0)+1);
  }
  return counts;
}
