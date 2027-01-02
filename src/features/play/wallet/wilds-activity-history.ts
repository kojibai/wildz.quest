import { pinPlainProofData } from "../immutable-proof-data";
import type { ConstitutionalDecision } from "../wilds-constitution";
import { deriveKaiKlokMoment, deriveKaiKlokMomentFromUPulse } from "../kai-klok-moment";

export type WildsActivityEntry = Readonly<{
  id: string;
  kind: "activity";
  title: string;
  detail: string;
  uPulse: number;
  authority: "local" | "world";
  constitution?: ConstitutionalDecision;
}>;

// Only reuse the exact immutable result of normalization. A copied or
// changed row must pass the same field and duplicate checks as before.
// Only arrays created here share a prefix. The opaque key holds no player
// data and never points back at a previous array or a superseded movement.
const normalizedHistories = new WeakMap<object,object>();
// A new tail can carry the complete previous list. Keep no strong chain of
// superseded arrays. Replacing the tail keeps the same completed prefix.
const appendedTo = new WeakMap<object,WeakRef<object>>();
export function extendsActivityHistory(previous:object, next:object) {
  const prefix = activityPrefixKey(next);
  return !!prefix && appendedTo.get(prefix)?.deref() === previous;
}
export function activityPrefixKey(history: object) {
  return normalizedHistories.get(history);
}
export const retainedHistory = (history: unknown) => Array.isArray(history) && normalizedHistories.has(history);
function retainHistory(entries: WildsActivityEntry[], prefix: object = {}) {
  Object.freeze(entries);
  normalizedHistories.set(entries,prefix);
  return entries;
}
const normalizedEntries = new WeakSet<object>();
export const retainedActivity = (entry:WildsActivityEntry) => normalizedEntries.has(entry);
function normalizedEntry(entry:WildsActivityEntry) {
  if (retainedActivity(entry)) return entry;
  const row = { ...entry, constitution: entry.constitution?.schema === "wildz.constitutional-decision.v1"
    && Array.isArray(entry.constitution.rulesApplied) ? entry.constitution : undefined };
  // Do not freeze any nested caller-owned data.
  const copy = Object.values(row).some(v=>v && typeof v==="object") ? structuredClone(row) : row;
  if (pinPlainProofData(copy)) normalizedEntries.add(copy);
  return copy;
}

export function normalizeWildsActivityHistory(value: unknown): WildsActivityEntry[] {
  const steps = normalizeWildsActivityHistorySteps(value);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// Keep the same ordered map across opening slices. In particular the last
// occurrence of an ID replaces its value without moving the original slot.
export function* normalizeWildsActivityHistorySteps(value: unknown): Generator<void, WildsActivityEntry[]> {
  if (!Array.isArray(value)) return [];
  if (retainedHistory(value)) return value;
  const entries = new Map<string, WildsActivityEntry>();
  let immutable = true;
  let visited = 0;
  for (const entry of value) {
    if (++visited % 256 === 0) yield;
    if (!entry || typeof entry.id !== "string" || entry.kind !== "activity" || typeof entry.title !== "string"
      || typeof entry.detail !== "string" || !Number.isSafeInteger(entry.uPulse)
      || (entry.authority !== "local" && entry.authority !== "world")) continue;
    const row = normalizedEntry(entry);
    if (!retainedActivity(row)) immutable = false;
    entries.set(row.id, row);
  }
  const result = [...entries.values()];
  return immutable ? retainHistory(result) : result;
}

export function appendWildsActivity(history: readonly WildsActivityEntry[] | undefined, entry: WildsActivityEntry): WildsActivityEntry[] {
  if (!history || !retainedHistory(history)) return normalizeWildsActivityHistory([...(history ?? []), entry]);
  const row = retainedActivity(entry) ? entry : normalizeWildsActivityHistory([entry])[0];
  if (!row) return history as WildsActivityEntry[];
  // Coalesced travel replaces the last entry. Keep insertion order for
  // duplicate events from other sources, without normalizing their neighbors.
  const at = history.at(-1)?.id === row.id ? history.length - 1 : history.findIndex(event => event.id === row.id);
  const result = [...history];
  result[at < 0 ? result.length : at] = row;
  if (!retainedActivity(row)) return result;
  const prefix = at >= 0 && at === history.length - 1 ? activityPrefixKey(history)! : {};
  if (at < 0 && typeof WeakRef !== "undefined") appendedTo.set(prefix,new WeakRef(history));
  return retainHistory(result,prefix);
}

// O(1) for repeated saves and coalesced travel, exact reference comparison
// for independent immutable inputs. Mutable or deserialized rows never match.
export function sharedActivityCount(previous: WildsActivityEntry[], next: WildsActivityEntry[]) {
  const prefix = activityPrefixKey(previous);
  if (prefix && prefix === activityPrefixKey(next)) {
    return previous === next ? previous.length : Math.max(0,previous.length - 1);
  }
  if (extendsActivityHistory(previous,next)) return previous.length;
  let i = 0;
  while (i < next.length && i < previous.length && previous[i] === next[i] && retainedActivity(next[i]!)) i++;
  return i;
}

// Both workers validate the owner and base version before calling this.
export function restoreActivityTail(previous: WildsActivityEntry[], count: number, tail: WildsActivityEntry[]) {
  if (count === previous.length && tail.length === 0) return previous;
  if (tail.length === 1 && retainedHistory(previous) && (count === previous.length
      || (count === previous.length - 1 && count >= 0 && tail[0]?.id === previous[count]!.id))) {
    const row = normalizeWildsActivityHistory(tail)[0];
    if (row) return appendWildsActivity(previous,row);
  }
  return normalizeWildsActivityHistory(previous.slice(0,count).concat(tail));
}

/** Retain each device's records and the newest version of coalesced travel. */
export function mergeWildsActivityHistories(left: unknown, right: unknown, preferLeft = false): WildsActivityEntry[] {
  const entries = new Map(normalizeWildsActivityHistory(left).map(entry => [entry.id, entry]));
  for (const entry of normalizeWildsActivityHistory(right)) {
    const existing = entries.get(entry.id);
    if (!existing || entry.uPulse > existing.uPulse || (entry.uPulse === existing.uPulse && !preferLeft)) entries.set(entry.id, entry);
  }
  return [...entries.values()].sort((a, b) => a.uPulse - b.uPulse || a.id.localeCompare(b.id));
}

/** Missing historical coordinates stay unknown; never substitute the current clock. */
export function ledgerKaiTime(input: { uPulse?: number; occurredAt?: string }): { timing: string; uPulse: number | null } {
  try {
    const moment = input.uPulse !== undefined
      ? deriveKaiKlokMomentFromUPulse({ uPulse: input.uPulse, authority: "admitted" })
      : deriveKaiKlokMoment({ occurredAt: input.occurredAt ?? "", authority: "admitted" });
    return { timing: `Kai Klok ${moment.latticeCoordinate}`, uPulse: moment.uPulse };
  } catch {
    return { timing: "Kai Klok unavailable · source has no valid time", uPulse: null };
  }
}
