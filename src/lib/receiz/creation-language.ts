import type { CreationNode } from '../../features/play/creation/types';

export class LocalCreationPlannerError extends Error {
  constructor(
    message: string,
    readonly allowGeneratedProposal = false
  ) {
    super(message);
  }
}
export function unsupported(reason: string, allowGeneratedProposal = false): never {
  throw new LocalCreationPlannerError(`${reason} Your draft is saved.`, allowGeneratedProposal);
}

const aliases: Record<string, string> = {
  chairs: 'chair',
  benches: 'bench',
  tables: 'table',
  arches: 'arch',
  columns: 'cylinder',
  pillars: 'cylinder',
  cylinders: 'cylinder',
  pedestal: 'box',
  plinth: 'box',
  boxes: 'box',
  blocks: 'box',
  column: 'cylinder',
  pillar: 'cylinder',
  spheres: 'sphere',
  gazebo: 'pavilion',
  pergola: 'pavilion slatted',
  verandah: 'porch',
  veranda: 'porch',
  farmhouse: 'house',
  chalet: 'cabin',
  wooden: 'timber',
  wood: 'timber',
  straw: 'hay',
  cottage: 'cabin',
  cottages: 'cabins',
  lodge: 'cabin',
  planter: 'garden',
  planters: 'garden',
  gardens: 'garden',
  crate: 'storage',
  crates: 'storage',
  chest: 'storage',
  chests: 'storage',
  beds: 'bed',
  mattress: 'bed',
  mattresses: 'bed',
  'door opening': 'doorway',
  entrance: 'doorway',
  door: 'doorway',
  'garden bed': 'garden',
  'garden beds': 'garden',
  'storage chest': 'storage',
  'storage chests': 'storage',
  'storage box': 'storage',
  'storage boxes': 'storage',
  'storage crate': 'storage',
  'storage crates': 'storage',
};
const aliasPattern = new RegExp(
  '\\b(' +
    Object.keys(aliases)
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')\\b',
  'g'
);
const detailPattern =
  /\b(?:(?:ultra|hyper|photo)[ -]?)?realis(?:m|tic)\b|\b(?:true[ -]to[ -]life|life[ -]?like|handcrafted|rustic|weathered|timber[ -]framed|framed|trim|framing|eaves|joinery|casing|jambs|posts|beams|ornate|high[ -]fidelity|detailed|intricate|craftsman)\b/;
const negative =
  /\b(?:no|not(?!\s+(?:only|just)\b)|without|omit|skip|exclude|excluding|avoid|minus|instead of|rather than|leave out|don['’]t|do not|never)\b/g;
const target =
  /^(?:(?:add|use|include|put|build|make|give|place|create|want|any|a|an|the|extra|separate|usable|small|large|additional|built-in|outdoor|indoor|raised|with)\s+)*(?:(?:timber|hay|stone)\s+)?(storage|garden|bed|table|bench|chair|porch|pavilion|timber|stone|hay|detail|details|trim|ornamentation|furniture|furnishings|house|home|cabin|box|arch|sword|spear|axe|tool|weapon|hammer|cylinder|sphere|doorway|roof|stairs)\b/;
const join = /^(?:\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor)\s+)/;
const furnishing = /\b(storage|garden|bed|doorway|porch)\b/;
export type DesignLanguage = { text: string; excluded: Set<string>; detailed: boolean };
export function readDesignLanguage(message: string): DesignLanguage {
  let text = message
    .toLowerCase()
    .replace(/[\u2010-\u2014]/g, '-')
    .replace(/\b(?:zero|no)[ -]+(?:extra )?(storage|beds?|chests?|gardens?)\b/g, 'no $1')
    .replace(/\r?\n[ \t]*(?:[-*][ \t]+)?(?=(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)[ \t]+[^,;\n]*\b(?:chairs?|benches|tables?|pergola|pavilion|planters?|boxes|arches)\b)/g, '; ')
    .replace(/\s+/g, ' ')
    .replace(aliasPattern, (word) => aliases[word]);
  const excluded = new Set<string>();
  // Consume only complete object phrases. A new verb, contrast or measurement
  // ends the list, so “no chest, add a garden” still provisions the garden.
  let start = 0,
    positive = '';
  negative.lastIndex = 0;
  for (let match = negative.exec(text); match; match = negative.exec(text)) {
    positive += text.slice(start, match.index) + ' ';
    let rest = text.slice(negative.lastIndex).trimStart(),
      first = true;
    for (;;) {
      const part = target.exec(rest);
      if (!part) {
        if (first) unsupported('Name the part or material to exclude, for example “without storage”.');
        break;
      }
      const name = part[1];
      if (name === 'furniture' || name === 'furnishings')
        for (const id of ['bed', 'storage', 'table', 'bench', 'chair']) excluded.add(id);
      else excluded.add(name === 'details' || name === 'trim' || name === 'ornamentation' ? 'detail' : name);
      rest = rest.slice(part[0].length);
      const separator = join.exec(rest);
      if (!separator) break;
      const next = rest.slice(separator[0].length);
      if (/^(?:add|use|include|put|build|make|give|place|create|with|want)\b/.test(next)) break;
      rest = next;
      first = false;
    }
    start = text.length - rest.length;
    negative.lastIndex = start;
  }
  if (start) text = positive + text.slice(start);
  for (const id of excluded) {
    if (id === 'detail') continue;
    if (new RegExp('\\b' + id + '\\b').test(text))
      unsupported('The prompt both requests and excludes ' + id + '. Keep one instruction for that part.');
  }
  if (
    /\b(?:home|house|cabin|shelter|mansion|room)s?\b/.test(text) &&
    (excluded.has('roof') ||
      excluded.has('doorway') ||
      (excluded.has('stairs') && /\b(?:storeys|stories|floors|mansion)\b/.test(text)))
  )
    unsupported('The registered home needs a roof and doorway, and upper floors need stairs.');
  const detailed = !excluded.has('detail') && detailPattern.test(text);
  return { text, excluded, detailed };
}

export function honorsExclusions(nodes: readonly CreationNode[], excluded: Set<string>) {
  return nodes.every(
    (n) =>
      !excluded.has(n.material) &&
      !excluded.has(n.shape.kind) &&
      !(n.shape.kind === 'shell' && (excluded.has('roof') || excluded.has('doorway'))) &&
      !n.behaviors.some((b) => excluded.has(b.id)) &&
      !excluded.has(n.id.split('-')[0])
  );
}

// Keep adjacent dimensions and material modifiers with their owner. Numeric
// axis lists stay intact, including commas, decimals and "wide and ... deep".
export function homeClauses(text: string) {
  const parts = { home: '', storage: '', garden: '', bed: '', doorway: '', porch: '', trim: '' };
  text = text.replace(
    /\b(timber|stone)\s+(?:doorway\s+)?(?:trim|casing|jambs|framing|posts|beams)\b/g,
    (_, material: string) => {
      parts.trim = material;
      return ' ';
    }
  );
  let scope: keyof typeof parts = 'home';
  for (const clause of text.split(/(?:\b(?:with|plus|including|add|include|and|also|featuring)\b|[,;]|\.(?!\d))/)) {
    if (!clause.trim()) continue;
    const item = furnishing.exec(clause);
    if (/\b(?:homes?|houses?|shelters?|huts?|rooms?|cabins?|mansions?|manors?|floors?|storeys?|stories)\b/.test(clause))
      scope = 'home';
    else if (item) scope = item[1] as 'storage' | 'garden' | 'bed' | 'doorway' | 'porch';
    parts[scope] += ' ' + clause;
  }
  return parts;
}
