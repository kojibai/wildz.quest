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
const normalizedHistories = new WeakSet<object>();
export const retainedHistory = (history: unknown) => Array.isArray(history) && normalizedHistories.has(history);
function retainHistory(entries: WildsActivityEntry[]) {
  Object.freeze(entries);
  normalizedHistories.add(entries);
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
  if (!Array.isArray(value)) return [];
  if (retainedHistory(value)) return value;
  const entries = new Map<string, WildsActivityEntry>();
  let immutable = true;
  for (const entry of value) {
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
  const row = normalizeWildsActivityHistory([entry])[0];
  if (!row) return history as WildsActivityEntry[];
  // Coalesced travel replaces the last entry. Keep insertion order for
  // duplicate events from other sources, without normalizing their neighbors.
  const at = history.at(-1)?.id === row.id ? history.length - 1 : history.findIndex(event => event.id === row.id);
  const result = [...history];
  result[at < 0 ? result.length : at] = row;
  return retainedActivity(row) ? retainHistory(result) : result;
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
