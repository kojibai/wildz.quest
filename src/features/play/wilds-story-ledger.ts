import type { WildsActivityEntry } from "./wallet/wilds-activity-history";

export const WILDS_STORY_LEDGER_PAGE_SIZE = 12;

// Reducers replace history on append. Keep only display order and pointers
// under the exact held array, never a second copy of any entry or proof.
type Entries = readonly WildsActivityEntry[];
const indexes = new WeakMap<Entries, {ordered:Entries; latest:WildsActivityEntry|null; vision:WildsActivityEntry|null}>();
export function storyIndex(entries: Entries) {
  const held = indexes.get(entries);
  if (held) return held;
  let latest:WildsActivityEntry|null = null;
  let vision:WildsActivityEntry|null = null;
  let ordered: Entries | undefined;
  for (const row of entries) {
    if (!latest || row.uPulse >= latest.uPulse) latest = row;
    if (row.title === "Astral vision" && row.id.startsWith("dream:")) vision = row;
  }
  const index = {
    latest, vision,
    // Mission and personal previews need only the two pointers.
    get ordered() {
      return ordered ??= Object.freeze([...entries].sort((left, right) =>
        right.uPulse - left.uPulse || left.id.localeCompare(right.id)));
    }
  };
  indexes.set(entries, index);
  return index;
}

export function indexWildsStoryLedger(entries: Entries) {
  return storyIndex(entries).ordered;
}

const terms = new WeakMap<WildsActivityEntry,string>();
export function filterStory(entries: Entries, query:string, authority:"all"|WildsActivityEntry["authority"]) {
  const search = query.trim().toLocaleLowerCase();
  if (!search && authority === "all") return entries;
  return entries.filter(entry => {
    if (authority !== "all" && entry.authority !== authority) return false;
    if (!search) return true;
    let text = terms.get(entry);
    if (text === undefined) {
      text = `${entry.title} ${entry.detail} ${entry.id}`.toLocaleLowerCase();
      terms.set(entry,text);
    }
    return text.includes(search);
  });
}

export function pageWildsStoryLedger(entries: readonly WildsActivityEntry[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(entries.length / WILDS_STORY_LEDGER_PAGE_SIZE));
  const page = Math.max(0, Math.min(pageCount - 1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0));
  const offset = page * WILDS_STORY_LEDGER_PAGE_SIZE;
  return { page, pageCount, total: entries.length, start: entries.length ? offset + 1 : 0,
    end: Math.min(entries.length, offset + WILDS_STORY_LEDGER_PAGE_SIZE),
    entries: entries.slice(offset, offset + WILDS_STORY_LEDGER_PAGE_SIZE) };
}
