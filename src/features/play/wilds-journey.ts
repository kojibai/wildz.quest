/** Personal recollections only: this journal never grants resources, ownership, or growth. */
export const WILDS_JOURNEY_LIMIT = 80;
export type WildsJourneyKind = "met" | "harvest" | "built" | "discovered" | "home" | "camp" | "summit" | "summit-rest";
export type WildsJourneyInput = {
  kind: WildsJourneyKind;
  subjectId: string;
  companionId?: string;
  companionName?: string;
  label: string;
  position: { x: number; z: number };
};
export type WildsJourneyMemory = WildsJourneyInput & { id: string; timestamp: number };
const kinds = new Set<WildsJourneyKind>(["met", "harvest", "built", "discovered", "home", "camp", "summit", "summit-rest"]);
const shortString = (value: unknown, limit: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : undefined;

export function wildsJourneyStorageKey(ownerId: string): string {
  return `wildz:journey:v1:${encodeURIComponent(ownerId)}`;
}

export function sanitizeWildsJourneyInput(value: unknown): WildsJourneyInput | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (!kinds.has(row.kind as WildsJourneyKind)) return null;
  const subjectId = shortString(row.subjectId, 256);
  const label = shortString(row.label, 240);
  const companionId = shortString(row.companionId, 256);
  const companionName = companionId ? shortString(row.companionName, 80) : undefined;
  const position = row.position as { x?: unknown; z?: unknown } | undefined;
  if (!subjectId || !label || !position || typeof position.x !== "number" || typeof position.z !== "number"
    || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return null;
  if ((row.kind === "met" || row.kind === "summit" || row.kind === "summit-rest") && !companionId) return null;
  return { kind: row.kind as WildsJourneyKind, subjectId, label,
    ...(companionId ? { companionId } : {}), ...(companionName ? { companionName } : {}),
    position: { x: position.x, z: position.z } };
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
    if (!previous || row.timestamp < previous.timestamp) memories.set(id, { ...input, id, timestamp: row.timestamp });
  }
  return [...memories.values()].sort((a, b) => a.timestamp - b.timestamp).slice(-WILDS_JOURNEY_LIMIT);
}

export function rememberWildsJourney(
  memories: readonly WildsJourneyMemory[], input: WildsJourneyInput, timestamp = Date.now()
): readonly WildsJourneyMemory[] {
  const clean = sanitizeWildsJourneyInput(input);
  if (!clean || !Number.isFinite(timestamp) || timestamp < 0) return memories;
  const id = wildsJourneyMemoryId(clean);
  if (memories.some((memory) => memory.id === id)) return memories;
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
  position?:Readonly<{x:number;z:number}>) {
  if (!asksAboutJourney(question) && !/remember|memory|memories|together|home|met|built|explor|camp|bonfire|\b(?:summit|peak|mountain)s?\b/i.test(question)) return null;
  const shared = sanitizeWildsJourney(memories).filter(memory => memory.companionId === companionId);
  if (asksAboutJourney(question)) return shared.at(-1);
  const nearby = position ? shared.filter(memory => !isSummitMemory(memory) && Math.hypot(memory.position.x - position.x, memory.position.z - position.z) <= 8) : [];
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
  position?: Readonly<{ x: number; z: number }>
): string | null {
  return describeJourneyMemory(selectJourneyMemory(memories,companionId,question,position),position);
}

export function describeJourneyMemory(memory:WildsJourneyMemory|null|undefined,position?:Readonly<{x:number;z:number}>) {
  if (memory === null) return null;
  if (!memory) return "Your explorer journal has no matching shared memory yet. A new adventure together can change that.";
  const action: Record<WildsJourneyKind, string> = {
    summit: "you reached a summit together", "summit-rest": "you fell asleep on the summit with this companion beside you",
    met: "you first met this companion", harvest: "you gathered resources with this companion",
    built: "you completed construction with this companion", discovered: "you discovered a place with this companion",
    camp: "you lit a bonfire with this companion", home: "you rested at home with this companion"
  };
  const here = position && !isSummitMemory(memory) && Math.hypot(memory.position.x - position.x, memory.position.z - position.z) <= 8;
  return `Your explorer journal remembers that ${action[memory.kind]} near (${Math.round(memory.position.x)}, ${Math.round(memory.position.z)}).${here ? " You are back near that shared place." : ""}`;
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
    const key=JSON.stringify([note.subjectId,note.position.x,note.position.z]);
    const present=fires.get(key)??new Set<string>();
    present.add(id);
    fires.set(key,present);
  }
  for(const group of fires.values()) if(group.has(leader)) {
    for(const id of group) if(id!==leader) counts.set(id,(counts.get(id)??0)+1);
  }
  return counts;
}
