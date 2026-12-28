import type { CreationNode } from '../../features/play/creation/types';
import { unsupported } from './creation-language';

const counts: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
const measurement =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\s+(?:by|x|metres?|meters?|m|feet|foot|inches|wide|deep|long|high|tall|thick)\b)/g;
const magnitude = /\d+(?:\.\d+)?|\.\d+/g;
const scalar = `(?:${magnitude.source})`;
// A trailing unit covers adjacent bare axes only. An explicit unit or a
// clause boundary ends the group before the next measurement starts.
const conversion = new RegExp(
  String.raw`((?:${scalar}\s*(?:[x×]|by)\s*){0,2}${scalar})\s*(centimetres?|centimeters?|cm|millimetres?|millimeters?|mm|feet|foot|ft|inches|inch)\b`,
  'g'
);
const fraction = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[ -]+and[ -]+(?:(?:a|one)[ -]+(half|quarter)|three[ -]+(quarters))|(?:\s+(?=[13]\/)|\s*(?=[½¼¾]))(½|¼|¾|1\/2|1\/4|3\/4))(?=[ -]*(?:m|meters?|metres?|feet|foot|ft|inches|inch|wide|tall|deep|long|thick|high|by|x)\b)/g;
const feetAndInches = /(?<![\w.])(\d+)\s*(?:feet\b|foot\b|ft\b|['′])\s*(?:and\s+)?(\d+(?:\.\d+)?)\s*(?:inches\b|inch\b|in\b|["″])/g;
export function metricPrompt(text: string) {
  // Reduce a compound length before splitting clauses on "and". Restrict
  // shorthand to measurements so counts and relative phrases stay intact.
  if (/(?:half|quarter|[½¼¾/])/.test(text)) {
    text = text.replace(fraction, (_, whole:string, part:string, three:string, mark:string) => {
      const add = three || mark==='¾' || mark==='3/4' ? .75 : part==='quarter' || mark==='¼' || mark==='1/4' ? .25 : .5;
      return String((counts[whole] ?? Number(whole))+add);
    });
  }
  if (/['′"″]/.test(text)) {
    text = text.replace(feetAndInches, compoundMetres)
      .replace(/(\d+(?:\.\d+)?)['′](?=\s|$|[,;])/g, '$1 feet')
      .replace(/(\d+(?:\.\d+)?)["″](?=\s|$|[,;])/g, '$1 inches');
  }
  // Only numeric measures change. "Two floors" and "two benches" are counts.
  if (
    !/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|feet|foot|ft|inches|inch)\b|\d\s*(?:cm|mm|centimet|millimet|feet|foot|ft|inch)/.test(
      text
    )
  )
    return text;
  return text
    .replace(measurement, (word) => String(counts[word]))
    .replace(
      /\b(\d+(?:\.\d+)?)\s+(by|x)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      (_, value: string, separator: string, word: string) => value + ' ' + separator + ' ' + counts[word]
    )
    .replace(feetAndInches, compoundMetres)
    .replace(conversion, (_, axes: string, unit: string) => {
      const multiplier = unit[0] === 'f' ? 0.3048 : unit[0] === 'i' ? 0.0254 : unit[0] === 'c' ? 0.01 : 0.001;
      return axes.replace(magnitude, amount => Number((Number(amount) * multiplier).toFixed(6)) + 'm');
    });
}

function compoundMetres(_match:string, feet:string, inches:string) {
  return Number(((Number(feet)*12+Number(inches))*.0254).toFixed(6))+'m';
}

const object =
  /\b(pavilion|table|chair|bench|garden|box|arch|cylinder|ellipsoid|sphere|storage|bed|cabin|house|home|shelter|mansion|room|deck|wall)\b/;
const relation =
  /\b(?:to (?:the )?)?(left of|right of|behind|in front of|beside|next to|on top of|atop|on|inside|under)\s+(?:the |my |that )?(it|this|table|chair|bench|box|cylinder|pavilion|cabin|house|home|shelter|room|deck|arch|porch|wall|storage)\b/;
const repeated =
  /(?<![\w.\-])(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|pair of)\s+(?:(?:small|large|long|slatted|matching|identical|timber|stone|raised|wooden|garden|dining|picnic)\s+)*(?:bench|chair|table|garden|box|arch|cylinder|ellipsoid|sphere|storage|bed)\b/;
const either = /\b(?:flanking|(?:either|each|both) side[s]?)\b/;
const home = /\b(?:house|home|cabin|shelter|room|mansion|hut|manor)s?\b/;
type Part = { text: string; kind: string; count: number; minimumWidth?: number; direction?: string; reference?: string };
function phrase(text: string): Part | undefined {
  const match = relation.exec(text);
  if (match) text = text.replace(match[0], ' ');
  const kind = object.exec(text)?.[1];
  if (!kind) return;
  const countWord = repeated.exec(text.replace(/(?:\d+(?:\.\d+)?\s*m?\s*(?:by|x|×)\s*){1,2}\d+(?:\.\d+)?\s*m?/g, ' '))?.[1];
  let count = countWord ? (countWord === 'pair of' ? 2 : (counts[countWord] ?? Number(countWord))) : either.test(text) ? 2 : 1;
  if (countWord && /\b(?:each|either) (?:long )?side\b/.test(text)) count *= 2;
  if (!Number.isInteger(count) || count < 1 || count > 12)
    unsupported('Use up to 12 copies per group and positive whole counts.');
  return { kind, count, text, direction: match?.[1], reference: match?.[2] };
}

// Only an indefinite article introduces a new anchor. Definite references
// ("on the table", "behind it") still resolve against earlier groups.
const introduced =
  /\b(?:to (?:the )?)?(around|on top of|atop|on|inside|under|beside|next to|behind|in front of|left of|right of|on each side of|flanking)\s+(?=an?\s)/;
const seating =
  /\btable\s+(?:for|seating|that seats|to seat)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/;
function expandClause(clause: string): Part[] {
  const pair = /\b(between|flanked by|surrounded by)\b/.exec(clause);
  if (pair) {
    const center = phrase(clause.slice(0, pair.index));
    const sides = phrase(clause.slice(pair.index + pair[0].length));
    if (!center || !sides || (pair[1] !== 'surrounded by' && sides.count !== 2))
      unsupported('Describe a center object and two matching objects on opposite sides.');
    if (pair[1] === 'surrounded by' && (center.kind !== 'table' || sides.kind !== 'chair'))
      unsupported('For surrounding seating, specify a table and the number of chairs.');
    if (pair[1] !== 'surrounded by') sides.text += ' flanking';
    sides.reference = center.kind;
    return [center, sides];
  }
  const parts: Part[] = [];
  for (let match = introduced.exec(clause); match; match = introduced.exec(clause)) {
    const part = phrase(clause.slice(0, match.index));
    if (!part) break;
    const relation = match[1];
    if (relation === 'on each side of') part.count *= 2;
    if (part.count > 12) unsupported('Use up to 12 copies per group.');
    if (!['around', 'flanking', 'on each side of'].includes(relation)) part.direction = relation;
    if (relation === 'flanking') part.text += ' flanking';
    parts.push(part);
    if (parts.length > 24) unsupported('Use up to 24 objects per layout.');
    clause = clause.slice(match.index + match[0].length);
  }
  const base = phrase(clause);
  if (!parts.length) return base ? [base] : [];
  if (!base) unsupported('Describe the object supporting this group.');
  parts.push(base);
  for (let i = 0; i < parts.length - 1; i++) parts[i].reference = parts[i + 1].kind;
  return parts.reverse();
}

function fitSeating(parts: Part[]) {
  const table = parts.find((p) => p.kind === 'table');
  if (!table) return;
  // These relations name the table without choosing a side. Use its facing
  // seating rows so multiple chairs do not all land at the same offset.
  for (const part of parts) {
    if (part.kind === 'chair' && part.reference === 'table' &&
        (part.direction === 'beside' || part.direction === 'next to')) part.direction = undefined;
  }
  const places = seating.exec(table.text)?.[1];
  let chairs = parts.find((p) => p.kind === 'chair' && !p.direction);
  if (places) {
    const count = counts[places] ?? Number(places);
    if (count < 1 || count > 12) unsupported('Specify a seating count from one to twelve.');
    if (chairs && chairs.count !== count) unsupported('The table capacity and chair count disagree.');
    if (!chairs && !parts.some((p) => p.kind === 'bench')) {
      chairs = { kind: 'chair', count, text: 'matching chair', reference: 'table' };
      parts.splice(parts.indexOf(table) + 1, 0, chairs);
    }
  }
  // Allow room for the requested settings only when the user left the
  // table width open. Explicit widths still go through the clearance check.
  if (chairs && chairs.count > 4) {
    table.minimumWidth = Math.max(/\blong\b/.test(table.text) ? 2.4 : 0, Math.ceil(chairs.count / 2) * 0.65);
  }
}

// The ordinary single-object path retains its grammar and does no layout work.
export function layoutParts(text: string): Part[] | undefined {
  if (
    !/\b(?:table|chair|bench|pavilion|arch|box|cylinder|ellipsoid|sphere|flanking|beside|atop|behind|either|each side|both sides|left of|right of|in front of)\b/.test(
      text
    ) &&
    !repeated.test(text)
  )
    return;
  const hasHouse = home.test(text);
  const parts: Part[] = [];
  for (const clause of text.split(
    /\b(?:and then|then|and|with|plus|including|also|featuring|include|add|put|place)\b|[,;]|\.(?!\d)/
  )) {
    if (!clause.trim()) continue;
    const expanded = expandClause(clause);
    if (expanded.length > 1) {
      parts.push(...expanded);
      continue;
    }
    const item = expanded[0];
    const last = parts[parts.length - 1];
    // Ordinary home fittings stay scoped to the room. Exterior groupings
    // and repeated objects are placed individually.
    const fitted = hasHouse && item && ['storage', 'garden', 'bed'].includes(item.kind) && item.count === 1 && !item.direction;
    if (item && !fitted && !(hasHouse && home.test(item.text) && parts.some((p) => home.test(p.text)))) {
      parts.push(item);
    } else if (fitted || (hasHouse && /\b(?:porch|doorway|trim|rooms?|floors?)\b/.test(clause) && !either.test(clause))) {
      const shell = parts.find((p) => home.test(p.text));
      if (shell) shell.text += ', ' + clause;
      else if (last) last.text += ', ' + clause;
    } else if (last) {
      const ref = relation.exec(clause);
      if (ref) {
        last.direction = ref[1];
        last.reference = ref[2];
      }
      last.text += ' ' + clause;
    }
  }
  fitSeating(parts);
  if (!parts.length || (parts.length === 1 && parts[0].count === 1)) return;
  if (parts.filter((p) => p.kind === 'pavilion' || home.test(p.text)).length > 1)
    unsupported('Place one main structure per layout. Add individual furnishings or a separate building next.', true);
  if (parts.reduce((n, p) => n + p.count, 0) > 24)
    unsupported('Use up to 24 objects per layout or add another group in a later edit.');
  return parts;
}

type Bounds = { x: number; z: number; w: number; d: number };
type Group = Bounds & { kind: string; root: CreationNode; floor?: CreationNode };
function bounds(nodes: readonly CreationNode[]): Bounds {
  let left = Infinity,
    right = -Infinity,
    front = Infinity,
    back = -Infinity;
  for (const n of nodes) {
    if (n.parentId) continue;
    const { x, z } = n.pose.position;
    left = Math.min(left, x - n.shape.width / 2);
    right = Math.max(right, x + n.shape.width / 2);
    front = Math.min(front, z - n.shape.depth / 2);
    back = Math.max(back, z + n.shape.depth / 2);
  }
  return { x: (left + right) / 2, z: (front + back) / 2, w: right - left, d: back - front };
}
function group(kind: string, nodes: readonly CreationNode[]): Group {
  const root = nodes.find((n) => n.id === kind) ?? nodes[0];
  return { kind, root, ...bounds(nodes), floor: nodes.find((n) => n.id === 'pavilion') };
}
const intersects = (a: Bounds, b: Bounds) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 0.035 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + 0.035;
type Factory = (text: string, material?: string, width?: number, emptyBed?: boolean) => CreationNode[];
type Rename = (nodes: CreationNode[], existing: readonly CreationNode[]) => CreationNode[];

export function composeLayout(
  parts: Part[],
  make: Factory,
  rename: Rename,
  selected: readonly CreationNode[] = []
): CreationNode[] {
  const result: CreationNode[] = [];
  const placed: Group[] = [];
  const fixed: Bounds[] = [];
  const repeatedBeds = parts.some((p) => p.kind === 'bed');
  if (selected.length) {
    const table = selected.find((n) => n.id === 'table' && !n.parentId);
    if (!table || selected.some((n) => !n.id.startsWith('table') || n.pose.yaw !== 0))
      unsupported('Select a standalone table for a matched seating addition.');
    placed.push(group('table', selected));
  }
  for (const part of parts) {
    const ref = part.reference;
    const named = ref && ref !== 'it' && ref !== 'this';
    const anchor = named
      ? placed.find((p) => p.kind === ref || p.root.id === ref || (home.test(ref) && p.root.shape.kind === 'shell'))
      : ref
        ? placed.at(-1)
        : part.kind === 'bench' || part.kind === 'chair'
          ? (placed.find((p) => p.kind === 'table') ?? placed[0])
          : placed[0];
    if (ref && !anchor) unsupported('Describe the supporting or reference object before the objects placed relative to it.');
    if (part.kind === 'bed' && part.count > 2 && anchor?.root.shape.kind === 'shell')
      unsupported('This room fits up to two beds on opposite walls.');
    const matching = /\bmatching\b/.test(part.text);
    const namedWidth = part.text.match(
      /\b(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)\s+(?:(?:timber|stone|dining|picnic|matching)\s+)*(?:table|chair|bench|box|garden|arch|storage)\b/
    );
    const template = make(
      part.text,
      matching ? anchor?.root.material : undefined,
      namedWidth ? Number(namedWidth[1]) : matching && part.kind === 'bench' ? anchor?.root.shape.width : part.minimumWidth,
      repeatedBeds
    );
    if (result.length + template.length * part.count > 128)
      unsupported('This layout exceeds the 128 part limit. Add another group in a later edit.');
    const size = bounds(template);
    for (let i = 0; i < part.count; i++) {
      const existing = selected.length ? [...selected, ...result] : result;
      let nodes = existing.length ? rename(template, existing) : template;
      const pos = { ...size, x: 0, z: 0 };
      let support: CreationNode | undefined;
      let reversed = false;
      const dir = part.direction;
      const stack = dir === 'on top of' || dir === 'atop' || (dir === 'on' && anchor?.kind !== 'pavilion');
      if (stack && anchor) {
        support = anchor.root;
        if (
          !['box', 'catalog'].includes(support.shape.kind) ||
          !['box', 'table', 'bench', 'deck', 'wall'].includes(anchor.kind) ||
          support.parentId ||
          part.count !== 1 ||
          size.w > support.shape.width ||
          size.d > support.shape.depth ||
          placed.some((p) => p.root.parentId === support!.id)
        )
          unsupported('A stacked part needs a clear flat supported surface large enough for its entire base.');
        pos.x = support.pose.position.x;
        pos.z = support.pose.position.z;
      } else {
        const floor = anchor?.floor;
        const house = floor?.shape.kind === 'shell';
        const outside = /\b(?:outside|outdoors|exterior)\b/.test(part.text);
        const furniture = /^(?:table|chair|bench|bed|storage)$/.test(part.kind);
        const interior =
          !!floor &&
          !outside &&
          (!house || furniture || dir === 'inside') &&
          !/^(?:left of|right of|behind|in front of|beside|next to)$/.test(dir || '');
        if ((dir === 'inside' || dir === 'under') && !interior)
          unsupported('Specify a supported room or pavilion for interior placement.');
        if (interior) support = floor;

        if (anchor?.kind === 'table' && part.kind === 'chair' && !dir) {
          const rowCount = i % 2 ? Math.floor(part.count / 2) : Math.ceil(part.count / 2);
          const spacing = Math.max(0.65, size.w + 0.12);
          if ((rowCount - 1) * spacing + size.w > anchor.w + 0.08)
            unsupported('The chairs need a longer table. Allow at least 0.65 m per setting on each side.');
          reversed = i % 2 === 0;
          pos.x = anchor.x + (Math.floor(i / 2) - (rowCount - 1) / 2) * spacing;
          pos.z = anchor.z + (reversed ? -1 : 1) * (anchor.d / 2 + size.d / 2 + 0.16);
        } else if (anchor && !(interior && anchor.root === floor)) {
          const seat = anchor.kind === 'table' && part.kind === 'bench' && !dir;
          const paired = part.count === 2 && !dir;
          const sign = dir === 'left of' || dir === 'in front of' || (paired && i === 0) ? -1 : 1;
          const alongZ = seat || dir === 'behind' || dir === 'in front of';
          pos.x = anchor.x + (alongZ ? 0 : sign * ((anchor.w + size.w) / 2 + 0.45));
          pos.z = anchor.z + (alongZ ? sign * ((anchor.d + size.d) / 2 + (seat ? 0.23 : 0.45)) : 0);
          if (anchor.root.shape.kind === 'shell' && dir === 'in front of')
            pos.z -= (result.find((n) => n.id === 'porch')?.shape.depth ?? 0) + 1;
          if (anchor.root.shape.kind === 'shell' && either.test(part.text)) {
            pos.x = sign * (anchor.w / 2 + size.w / 2 + 0.12);
            const porch = result.find((n) => n.id === 'porch');
            pos.z = -anchor.d / 2 - (porch?.shape.depth ?? 0) + size.d / 2;
          }
        } else if (!anchor && part.count > 1) pos.x = (i - (part.count - 1) / 2) * (size.w + 0.45);
        // Keep the first metre inside the entry open. Beds go against
        // opposite side walls. Tables and seats share the same centre line.
        if (interior && floor && house && anchor?.root === floor) {
          if (part.kind === 'bed') {
            pos.x = (i % 2 ? 1 : -1) * (floor.shape.width / 2 - size.w / 2 - 0.2);
            pos.z = floor.shape.depth / 2 - size.d / 2 - 0.2;
          } else pos.z = 0.45;
        }
        let attempts = 0;
        while (
          placed.some((p) => p.root !== support && intersects(p, pos)) ||
          (interior && fixed.some((p) => intersects(p, pos)))
        ) {
          if ((interior && house) || part.kind === 'chair')
            unsupported('The furnishings overlap in this room. Widen it or choose fewer pieces.');
          if (++attempts > 24) unsupported('The requested groups need more clear space.');
          if (dir === 'behind' || dir === 'in front of') pos.x += size.w + 0.35;
          else pos.x += (dir === 'left of' ? -1 : 1) * (size.w + 0.35);
        }
        if (interior && floor) {
          const inset = house ? (floor.shape.thickness || 0.1) + 0.035 : 0.38;
          const roof = result.find((n) => n.id === 'pavilion-roof' || n.id === 'pavilion-rafter-1');
          const clearance = house ? floor.shape.height - 2 * inset : (roof?.pose.position.y ?? 0) - floor.shape.height - 0.23;
          if (
            Math.abs(pos.x) + size.w / 2 > floor.shape.width / 2 - inset ||
            Math.abs(pos.z) + size.d / 2 > floor.shape.depth / 2 - inset ||
            (house && pos.z - size.d / 2 < -floor.shape.depth / 2 + 1) ||
            template.some((n) => !n.parentId && n.pose.position.y + n.shape.height > clearance)
          )
            unsupported('These objects do not fit the clear interior. Enlarge the structure or reduce the furnishings.');
        }
      }
      if (Math.abs(pos.x) + size.w / 2 > 128 || Math.abs(pos.z) + size.d / 2 > 128)
        unsupported('The layout exceeds the local site limit.');
      nodes = nodes.map((n) => {
        if (n.parentId) return n;
        const p = n.pose.position,
          origin = support?.pose.position;
        return {
          ...n,
          parentId: support?.id ?? null,
          supports: support && !n.supports.length ? [support.id] : n.supports,
          pose: {
            yaw: reversed ? Math.PI : n.pose.yaw,
            position: {
              x: pos.x + (reversed ? -1 : 1) * (p.x - size.x) - (origin?.x ?? 0),
              y: p.y + (support?.shape.kind === 'shell' ? support.shape.thickness || 0.1 : (support?.shape.height ?? 0)),
              z: pos.z + (reversed ? -1 : 1) * (p.z - size.z) - (origin?.z ?? 0),
            },
          },
        };
      });
      const root = nodes[template.findIndex((n) => n.id === part.kind)] ?? nodes[0];
      const shell = root.shape.kind === 'shell';
      if (shell) {
        if (nodes.some((n) => n.id === 'gallery-1'))
          unsupported(
            'Place separate furniture in a single room or pavilion. For a multi-room layout specify a connected graph.',
            true
          );
        for (const n of nodes)
          if (n.id === 'bed-frame' || n.id === 'storage')
            fixed.push({ x: n.pose.position.x, z: n.pose.position.z, w: n.shape.width, d: n.shape.depth });
      }
      placed.push({
        ...pos,
        kind: part.kind,
        root,
        floor: root.id === 'pavilion' || shell ? root : support === anchor?.floor ? support : undefined,
      });
      result.push(...nodes);
    }
  }
  return result;
}
