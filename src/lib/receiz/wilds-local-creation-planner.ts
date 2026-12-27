import { dimensions, type Dimensions } from './creation-measures';
import { composeLayout, layoutParts, metricPrompt } from './creation-layout';
import { canonicalPortableCardJson } from '../../features/play/portable-card';
import { createCreationDefinition, parseCreationDefinition } from '../../features/play/creation/definition';
import { initializeCreationComponents } from '../../features/play/creation/components';
import { applyCreationPatch } from '../../features/play/creation/patch';
import type { CreationPlannerProposal, CreationPlannerRequest } from '../../features/play/creation/planner';
import type { CreationDefinition, CreationNode, CreationPatch, CreationShape } from '../../features/play/creation/types';
import { CREATION_MATERIALS } from '../../features/play/creation/registry';

import { homeClauses, honorsExclusions, readDesignLanguage, unsupported, LocalCreationPlannerError, type DesignLanguage } from './creation-language';
export { LocalCreationPlannerError };

type DesignRequest = CreationPlannerRequest & { design: DesignLanguage };
type Intent = 'chair' | 'pavilion' | 'home' | 'bed' | 'storage' | 'table' | 'bench' | 'garden' | 'tool' | 'weapon' | 'box' | 'cylinder' | 'ellipsoid' | 'arch' | 'shell' | 'extrusion' | 'stone-wall' | 'timber-deck';
const nouns: Readonly<Record<Intent, RegExp>> = {
  chair: /\bchair\b/,
  pavilion: /\bpavilion\b/,
  home: /\b(homes?|shelters?|houses?|rooms?|cabins?|huts?|mansions?|manors?)\b/,
  bed: /\b(bed|mattress)\b/,
  storage: /\b(storage|chest|crate)\b/,
  table: /\btable\b/,
  bench: /\bbench\b/,
  garden: /\b(garden|planter)\b/,
  tool: /\b(tool|hammer|axe|pickaxe|shovel)\b/,
  weapon: /\b(weapon|sword|spear)\b/,
  box: /\b(box|block|cube)\b/,
  cylinder: /\bcylinder\b/,
  ellipsoid: /\b(ellipsoid|sphere|ball)\b/,
  arch: /\barch\b/,
  shell: /\bshell\b/,
  extrusion: /\bextrusion\b/,
  'stone-wall': /\b(?:stone|masonry)\s+(?:wall|rampart)\b/,
  'timber-deck': /\b(?:timber|wooden|wood)\s+(?:deck|platform|boardwalk)\b/,
};
// Aliases and object boundaries have already been resolved. Material
// selection still leaves actual inventory and techniques to the compiler.
function materialFor(text:string, request:DesignRequest, fallback?:string):string {
  const direct=text.match(/\b(timber|stone|hay)\b/);
  if(direct) return direct[1];
  if (fallback && !request.design.excluded.has(fallback)) return fallback;
  const techniques = new Set(request.context.techniques);
  const choices = ['timber','stone','hay'].filter(kind => !request.design.excluded.has(kind));
  return choices.find(kind => (request.context.budget[kind] || 0) > 0 && techniques.has(CREATION_MATERIALS[kind].technique))
    || choices[0] || unsupported('The prompt excludes every registered creation material.');
}
function node(id: string, shape: CreationShape, material: string, position = { x: 0, y: 0, z: 0 }, parentId: string | null = null, supports: readonly string[] = [], behavior?: string): CreationNode {
  return { id, parentId, pose: { position, yaw: 0 }, shape, material, attachments: [], supports, behaviors: behavior ? [{ id: behavior, version: 1, parameters: {} }] : [] };
}
const box = (width: number, height: number, depth: number): CreationShape => ({ kind: 'box', width, height, depth });
const ident = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function withDimensions(shape: CreationShape, dim: Dimensions): CreationShape {
  const next = { ...shape, ...dim };
  if (next.kind === 'shell') {
    const thickness = next.thickness || .1;
    if (next.width < 3 || next.depth < 3.2 || next.height < 2.2 || thickness >= Math.min(next.width, next.depth, next.height) / 2) unsupported('A local shelter needs at least 3m width, 3.2m depth and 2.2m height for a usable bed and clear entrance.');
    if (next.doorway && (next.doorway.width >= next.width || next.doorway.height >= next.height)) unsupported('The doorway must fit inside the room dimensions.');
  }
  return next;
}
// Local x increases to the right when entering through the front door.
function fittedSide(text: string): -1 | 1 | undefined {
  const words = text.replace(/\b(left|right)(?:[ -]hand)?\s+of\b/g, '');
  const left = /\bleft\b/.test(words), right = /\bright\b/.test(words);
  if (!left && !right) return;
  if (left && right) unsupported('Choose one side for each fitted furnishing.');
  if (/\bfront\b/.test(words)) unsupported('Fitted beds and chests use the rear corners to keep the doorway clear.');
  return left ? -1 : 1;
}

function bedNodes(request: DesignRequest, text: string, room?: CreationNode, side = -1): CreationNode[] {
  const base = room?.shape.thickness || 0;
  const double = /\b(double|queen)\b/.test(text);
  const { width = double ? 1.6 : 1, depth = 2.1, height = 0.35 } = dimensions(text);
  if (width < 0.8 || depth < 2 || height < 0.25 || height > 1.15)
    unsupported(
      'A usable bed needs a frame at least 0.8 m wide and 2 m long, with the sleeping surface between 0.25 and 1.15 m high.'
    );
  if (room && (width > room.shape.width - base * 2 - 0.2 || depth > room.shape.depth - base * 2 - 0.8))
    unsupported('The bed must fit in the room and leave the entrance clear.');
  const x = room ? side * (room.shape.width / 2 - (room.shape.thickness || 0.1) - width / 2 - 0.05) : 0;
  const z = room ? room.shape.depth / 2 - (room.shape.thickness || 0.1) - (depth / 2 + 0.1) : 0;
  const frameMaterial = room?.material || materialFor(text, request);
  const beddingMaterial = materialFor(
    text,
    request,
    (request.context.budget.hay || 0) > 0 && !request.design.excluded.has('hay') ? 'hay' : frameMaterial
  );
  const parent = room?.id || null,
    foundation = room ? [room.id] : [];
  const parts = [
    node('bed-frame', box(width, 0.15, depth), frameMaterial, { x, y: base, z }, parent, foundation),
    node(
      'bed',
      box(width - 0.1, Math.max(0.1, height - 0.15), Math.max(1.9, depth - 0.1)),
      beddingMaterial,
      { x, y: base + 0.15, z },
      parent,
      ['bed-frame', ...foundation],
      'bed'
    ),
    node(
      'pillow',
      { kind: 'ellipsoid', width: 0.65, height: 0.09, depth: 0.35 },
      beddingMaterial,
      { x, y: base + height, z: z + depth / 2 - 0.3 },
      parent,
      ['bed']
    ),
  ];
  if (request.design.detailed)
    parts.push(
      node('headboard', box(width, height + 0.23, 0.05), frameMaterial, { x, y: base + 0.15, z: z + depth / 2 - 0.025 }, parent, [
        'bed-frame',
      ])
    );
  return parts;
}
function gardenNodes(request: DesignRequest, text: string, wallEdge?: number): CreationNode[] {
  const material = materialFor(text, request),
    dim = dimensions(text),
    width = dim.width || 2,
    depth = dim.depth || 2;
  if (width < 0.5 || depth < 0.5) unsupported('A local garden bed needs at least 0.5m width and depth.');
  const x = wallEdge === undefined ? 0 : wallEdge + 0.8 + width / 2;
  const parts = [
    node('garden', box(width, 0.05, depth), material, { x, y: 0, z: 0 }, null, [], 'garden'),
    node('garden-left', box(0.08, 0.2, depth), material, { x: -width / 2 + 0.04, y: 0.05, z: 0 }, 'garden', ['garden']),
    node('garden-right', box(0.08, 0.2, depth), material, { x: width / 2 - 0.04, y: 0.05, z: 0 }, 'garden', ['garden']),
    node('garden-front', box(width - 0.16, 0.2, 0.08), material, { x: 0, y: 0.05, z: -depth / 2 + 0.04 }, 'garden', ['garden']),
    node('garden-back', box(width - 0.16, 0.2, 0.08), material, { x: 0, y: 0.05, z: depth / 2 - 0.04 }, 'garden', ['garden']),
  ];
  if (request.design.detailed) {
    for (const side of [-1, 1])
      parts.push(
        node(
          side < 0 ? 'rim-left' : 'rim-right',
          box(0.12, 0.045, depth),
          material,
          { x: side * (width / 2 - 0.04), y: 0.25, z: 0 },
          'garden',
          [side < 0 ? 'garden-left' : 'garden-right']
        )
      );
  }
  return parts;
}
function furnitureNodes(intent: 'storage' | 'table' | 'bench', request: DesignRequest, text: string): CreationNode[] {
  const material = materialFor(text, request),
    dim = dimensions(text);
  if (intent === 'storage') {
    const shape = withDimensions(box(1.2, 0.6, 0.7), dim);
    const parts = [
      node('storage', shape, material, undefined, null, [], 'storage'),
      node('storage-lid', box(shape.width, 0.05, shape.depth), material, { x: 0, y: shape.height, z: 0 }, 'storage', ['storage']),
    ];
    if (request.design.detailed)
      parts.push(
        node(
          'pull',
          box(Math.min(0.24, shape.width * 0.4), Math.min(0.05, shape.height * 0.2), 0.05),
          material,
          { x: 0, y: shape.height * 0.7, z: -shape.depth / 2 - 0.025 },
          'storage',
          ['storage']
        )
      );
    return parts;
  }
  const bench = intent === 'bench';
  const width = dim.width ?? (bench ? 1.4 : 1.2),
    depth = dim.depth ?? (bench ? 0.45 : 0.8);
  const thickness = dim.thickness ?? 0.08,
    height = dim.height ?? (bench ? 0.53 : 0.83);
  const supportHeight = height - thickness,
    supportWidth = Math.min(0.1, width / 4);
  if (supportHeight <= 0.01)
    unsupported(`The ${intent} height needs room for its top and supports. Increase the height or use a thinner top.`);
  const support = box(supportWidth, supportHeight, depth),
    offset = (width - supportWidth) / 2;
  const parts = [
    node(`${intent}-left`, support, material, { x: -offset, y: 0, z: 0 }),
    node(`${intent}-right`, support, material, { x: offset, y: 0, z: 0 }),
    node(intent, box(width, thickness, depth), material, { x: 0, y: supportHeight, z: 0 }, null, [
      `${intent}-left`,
      `${intent}-right`,
    ]),
  ];
  if (request.design.detailed)
    parts.push(
      node(
        intent + '-stretcher',
        box(width - 2 * supportWidth, Math.min(0.085, supportHeight * 0.25), Math.min(depth * 0.35, 0.08)),
        material,
        { x: 0, y: supportHeight * 0.25, z: 0 },
        null,
        [intent + '-left', intent + '-right']
      )
    );
  return parts;
}

function equipmentNodes(intent: 'tool' | 'weapon', request: DesignRequest, text: string): CreationNode[] {
  const material = materialFor(text, request), gripMaterial = (request.context.budget.timber || 0) > 0 && !request.design.excluded.has('timber') ? 'timber' : material;
  const spear = /\bspear\b/.test(text), sword = /\bsword\b/.test(text), shovel = /\bshovel\b/.test(text), axe = /\baxe\b/.test(text), pickaxe = /\bpickaxe\b/.test(text);
  const gripHeight = spear ? 1.5 : sword ? .22 : .7;
  const nodes = [node('grip', { kind: 'cylinder', width: .06, height: gripHeight, depth: .06 }, gripMaterial)];
  const shape: CreationShape = spear ? { kind: 'ellipsoid', width: .1, height: .25, depth: .1 } : sword ? box(.1, .85, .05) : shovel ? { kind: 'ellipsoid', width: .25, height: .35, depth: .06 } : pickaxe ? { kind: 'arch', width: .5, height: .15, depth: .08, thickness: .04 } : axe ? box(.32, .35, .07) : box(.35, .2, .18);
  nodes.push(node('working-part', withDimensions(shape, dimensions(text)), material, { x: 0, y: gripHeight, z: 0 }, 'grip', ['grip'], intent));
  if (request.design.detailed) nodes.push(node('pommel', {kind:'cylinder',width:.08,depth:.08,height:.035},gripMaterial,
    {x:0,y:-.035,z:0},'grip',['grip']));
  if (sword) nodes.push(node('guard', box(.25, .04, .05), material, { x: 0, y: gripHeight, z: 0 }, 'grip', ['grip']));
  return nodes;
}
function intentFor(text: string): Intent | null {
  // A garden bed is a planter, not a sleeping bed.
  return (['home', 'pavilion', 'garden', 'tool', 'weapon', 'storage', 'table', 'bench', 'chair', 'bed', 'stone-wall', 'timber-deck', 'cylinder', 'ellipsoid', 'arch', 'shell', 'extrusion', 'box'] as Intent[]).find(intent => nouns[intent].test(text)) || null;
}
const smallCounts: Readonly<Record<string, number>> = Object.freeze({ zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 });
const countTens: Readonly<Record<string, number>> = Object.freeze({ twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 });
const countWords = `(?:${Object.keys(countTens).join('|')})(?:[ -](?:${Object.keys(smallCounts).filter(word => smallCounts[word] > 0 && smallCounts[word] < 10).join('|')}))?|${Object.keys(smallCounts).join('|')}`;
function readPartCount(text: string, label: string, subject: string) {
  const match = text.match(new RegExp(`(?<![\\w.])-?(?:\\d+(?:\\.\\d+)?|\\.\\d+|${countWords})[ -]*(?:${label})\\b`));
  if (!match) return undefined;
  const token = match[0].replace(new RegExp(`[ -]*(?:${label})$`), '').trim();
  const normalized = token.replace(/-/g, ' '), [tens, unit] = normalized.split(' ');
  const count = smallCounts[normalized] ?? (countTens[tens] !== undefined ? countTens[tens] + (smallCounts[unit] || 0) : Number(token));
  if (!Number.isSafeInteger(count) || count < 1) unsupported(subject + ' counts must be positive whole numbers.');
  return count;
}
function buildingCounts(text: string) {
  const read = (label: string) => readPartCount(text, label, 'Room and floor');
  const mansion = /\b(mansions?|manors?)\b/.test(text);
  const floors = read('floors?|storeys?|stories|story') ?? (/\b(?:multiple|multi)[ -]*(?:floors?|storeys?|stories|story)\b/.test(text) || mansion ? 2 : 1);
  const rooms = read('rooms?') ?? (mansion ? 10 : floors > 1 ? floors * 2 : /\bmultiple rooms\b/.test(text) ? 4 : 1);
  if (rooms > 24 || floors > 4 || /\b(?:hundreds?|thousands?|millions?|billions?)\b[^.,;]*(?:rooms?|floors?|storeys?|stories?)\b/.test(text)) unsupported('A local building supports up to 24 rooms across up to 4 floors. Use an explicit connected graph for a larger project.');
  if (rooms < floors) unsupported('Provide at least one room per requested floor.');
  return { rooms, floors };
}

// Raised casing faces outwards, clear of both the doorway and the gallery floor.
// Use the same registered surface so the page can batch the wood/stone together.
function frameEntrance(room: CreationNode, material: string, gallery: boolean): CreationNode[] {
  const { doorway, width, depth, height, thickness } = room.shape;
  if (!doorway || width - doorway.width < 0.8 || height - doorway.height < 0.14)
    unsupported('Framing needs at least 0.4 m of wall beside each jamb and 0.14 m above the opening.');
  const y = gallery ? thickness || 0.1 : 0,
    post = 0.12,
    offset = (doorway.width + post) / 2;
  const posts = [-1, 1].map((side) =>
    node(
      side < 0 ? 'jamb-left' : 'jamb-right',
      box(post, doorway.height - y, 0.09),
      material,
      { x: side * offset, y, z: -depth / 2 - 0.045 },
      room.id,
      [room.id]
    )
  );
  const fascia = Math.min(0.16, (height - doorway.height) / 2);
  const cap = node(
    'lintel',
    box(doorway.width + post * 3, fascia, 0.26),
    material,
    { x: 0, y: doorway.height, z: -depth / 2 - 0.13 },
    room.id,
    posts.map((p) => p.id)
  );
  const corners = [-1, 1].map((side) =>
    node(
      side < 0 ? 'corner-left' : 'corner-right',
      box(0.18, height - y - fascia, 0.16),
      material,
      { x: side * (width / 2 - 0.09), y, z: -depth / 2 - 0.08 },
      room.id,
      [room.id]
    )
  );
  const eave = node(
    'eave',
    box(width, fascia, 0.46),
    material,
    { x: 0, y: height - fascia, z: -depth / 2 - 0.23 },
    room.id,
    corners.map((p) => p.id)
  );
  return [...posts, cap, ...corners, eave];
}

type Furnishings = ReturnType<typeof homeClauses>;
function openingSize(text: string, current: { width: number; height: number }, floor: number) {
  // The shell stores the lintel relative to its base. An explicit clear
  // height starts at the walking surface, above the floor thickness.
  const clear = /\b(?:headroom|clear (?:height|opening)|height above (?:the )?floor)\b/.test(text);
  const opening = dimensions(text.replace(/\b(?:of )?(?:clear )?headroom\b/g,'height').replace(/\bclear height\b/g,'height'));
  const requestedHeight = opening.height ?? opening.depth;
  if(clear && requestedHeight === undefined) unsupported('Give the doorway headroom as a height, for example 2.1 m of clear headroom.');
  const wide = /\b(wide|broad|double)\b/.test(text);
  // A planar opening “1.4 x 2.2” uses width x height.
  return {
    width: opening.width ?? (/\bwider\b/.test(text) ? current.width * 1.25 : wide ? 1.6 : current.width),
    height: requestedHeight !== undefined ? (clear ? requestedHeight + floor : requestedHeight) : (/\b(taller|higher)\b/.test(text) ? current.height * 1.25 : current.height),
  };
}
function checkDoorway(shell: CreationShape) {
  const { doorway } = shell;
  if (!doorway) return;
  if (
    doorway.width < 0.8 ||
    doorway.height - (shell.thickness || 0.1) < 1.8 ||
    doorway.width > shell.width - 2 * (shell.thickness || 0.1) ||
    doorway.height > shell.height - (shell.thickness || 0.1)
  )
    unsupported('The entrance needs 0.8 m of clear width and 1.8 m of headroom between the floor and roof.');
}
function roomShape(clauses: Furnishings, multiple: boolean) {
  const spacious = /\b(spacious|roomy|large|expansive)\b/.test(clauses.home);
  const shellSize = dimensions(clauses.home);
  const doorway = openingSize(clauses.doorway, multiple ? { width: 1.4, height: 2.4 } : { width: 1.1, height: 2.05 }, shellSize.thickness ?? .1);
  const shell = withDimensions(
    {
      kind: 'shell',
      width: spacious ? 5.4 : multiple ? 4.2 : 3.4,
      depth: spacious ? 6 : multiple ? 5 : 4.2,
      height: multiple || spacious ? 3.2 : 2.6,
      thickness: 0.1,
      doorway,
    },
    shellSize
  );
  checkDoorway(shell);
  return shell;
}

function fittedStorage(request: DesignRequest, text: string, room: CreationNode, existing: readonly CreationNode[]) {
  const storage = furnitureNodes('storage', request, text);
  const { shape } = room;
  const { width: w, depth: d, height: h } = storage[0].shape,
    t = shape.thickness || 0.1;
  const bed = existing.find((n) => n.id === 'bed-frame' && n.parentId === room.id);
  const bedWidth = bed?.shape.width || 0;
  const side = fittedSide(text) ?? (bed && bed.pose.position.x > 0 ? -1 : 1);
  if (bed && side * bed.pose.position.x > 0) unsupported('The bed and chest need separate rear corners. Choose opposite sides.');
  if (w > shape.width - 2 * t - bedWidth - 0.2 || d > shape.depth - 2 * t - 1 || h + 0.05 > shape.height - 2 * t)
    unsupported('The chest needs to fit inside the room with space for the entrance and other furnishings.');
  if (existing.some((n) => n.parentId === room.id && n.behaviors.some((b) => b.id === 'storage')))
    unsupported('The fitted storage corner is occupied. Specify another position in a graph patch.');
  const position = { x: side * (shape.width / 2 - w / 2 - t - 0.1), y: t, z: shape.depth / 2 - d / 2 - t - 0.2 };
  storage[0] = { ...storage[0], parentId: room.id, supports: [room.id], pose: { position, yaw: 0 } };
  return storage;
}

// All offsets are base-relative. Only the deck has a world-level pose.
// The roof, beams, posts and rails are costed, supported physical parts.
function coveredDeck(
  id: 'porch' | 'pavilion',
  material: string,
  width: number,
  depth: number,
  height: number,
  floor: number,
  room?: CreationNode,
  finish?: { base?: string; rafters?: number }
): CreationNode[] {
  const attached = !!room;
  if (width < 2.4 || depth < (attached ? 1.1 : 2.4) || height - floor < 2.25 || width > 16 || depth > 16 || height > 8)
    unsupported(
      'The deck needs clear headroom and a supported span. Use a width of 2.4–16 m, depth up to 16 m and height up to 8 m.'
    );
  const z = room ? -(room.shape.depth + depth) / 2 : 0;
  const deck = node(id, box(width, floor, depth), material, { x: 0, y: 0, z }, room?.id ?? null, room ? [room.id] : []);
  const parts = [deck];
  const rafters = finish?.rafters;
  const beamY = height - (rafters ? 0.36 : 0.3);
  const beams: string[] = [];
  for (const end of attached ? [-1] : [-1, 1]) {
    const prefix = id + (end < 0 ? '-front' : '-rear'),
      innerZ = end * (depth / 2 - 0.16);
    const posts: string[] = [];
    for (const side of [-1, 1]) {
      const post = prefix + (side < 0 ? '-left' : '-right');
      const x = side * (width / 2 - 0.16);
      const base = finish?.base;
      const foot = base ? floor + 0.24 : floor;
      if (base) parts.push(node(post + '-base', box(0.28, 0.24, 0.28), base, { x, y: floor, z: innerZ }, id, [id]));
      parts.push(
        node(post, box(0.16, beamY - foot, 0.16), material, { x, y: foot, z: innerZ }, id, [base ? post + '-base' : id])
      );
      posts.push(post);
      parts.push(node(post + '-cap', box(0.24, 0.1, 0.24), material, { x, y: beamY, z: innerZ }, id, [post]));
    }
    const beam = prefix + '-beam';
    parts.push(
      node(
        beam,
        box(width, 0.12, 0.2),
        material,
        { x: 0, y: beamY + 0.1, z: innerZ },
        id,
        posts.map((p) => p + '-cap')
      )
    );
    beams.push(beam);
  }
  // Leave the front and rear walkways open. Stop the porch rails short
  // of the wall so that they never occupy the door casing.
  if (attached)
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.16),
        label = id + (side < 0 ? '-left' : '-right');
      const post = label + '-newel';
      parts.push(node(post, box(0.1, 0.85, 0.1), material, { x, y: floor, z: depth / 2 - 0.28 }, id, [id]));
      for (const [suffix, h] of [
        ['rail', 0.85],
        ['lower', 0.25],
      ] as const) {
        const run = depth - (suffix === 'rail' ? 0.47 : 0.57);
        parts.push(
          node(label + '-' + suffix, box(0.09, 0.075, run), material, { x, y: floor + h, z: -depth / 2 + 0.24 + run / 2 }, id, [
            post,
            id + '-front' + (side < 0 ? '-left' : '-right'),
          ])
        );
      }
    }
  if (rafters) {
    // Each open rafter spans both transverse beams. No hidden solid roof.
    const spacing = (width - 0.32) / (rafters - 1);
    for (let i = 0; i < rafters; i++) {
      const x = (i - (rafters - 1) / 2) * spacing;
      parts.push(
        node(
          'pavilion-rafter-' + (i + 1),
          box(Math.min(0.11, spacing * 0.55), 0.14, depth + 0.46),
          material,
          { x, y: beamY + 0.22, z: 0 },
          id,
          beams
        )
      );
    }
    return parts;
  }
  if (room) beams.push(room.id);
  parts.push(
    node(
      id + '-roof',
      box(width + 0.24, 0.08, depth + (attached ? 0.18 : 0.36)),
      material,
      { x: 0, y: height - 0.08, z: attached ? -0.09 : 0 },
      id,
      beams
    )
  );
  return parts;
}

function furnishHome(request: DesignRequest, clauses: Furnishings, room: CreationNode, width: number, gallery = false) {
  const { design } = request,
    { shape } = room;
  const parts: CreationNode[] = [];
  if (!design.excluded.has('bed')) {
    const side = fittedSide(clauses.bed) ?? (fittedSide(clauses.storage) === -1 ? 1 : -1);
    parts.push(...bedNodes(request, clauses.bed, room, side));
  }
  if (clauses.garden) parts.push(...gardenNodes(request, clauses.garden, width / 2));
  if (clauses.storage) parts.push(...fittedStorage(request, clauses.storage, room, parts));
  if (clauses.porch) {
    if (gallery) unsupported('A porch needs a single room at ground level. Larger homes already have connected galleries.');
    const dim = dimensions(clauses.porch);
    const w = dim.width ?? width;
    if (w > width || w < (room.shape.doorway?.width || 1.1) + 0.7 || (dim.height && dim.height !== shape.height))
      unsupported('Fit the porch within the facade width, with a clear doorway and the same roofline as the house.');
    const material = materialFor(clauses.porch, request, clauses.trim || room.material);
    const frame = frameEntrance(room, clauses.trim || material, true);
    parts.push(...frame.slice(0, 3));
    parts.push(...coveredDeck('porch', material, w, dim.depth ?? 1.8, shape.height, shape.thickness || 0.1, room));
  } else if (design.detailed) parts.push(...frameEntrance(room, clauses.trim || room.material, gallery));
  return parts;
}

/** Open galleries and external switchback stairs leave each shell's single
 * doorway accessible without inventing an unregistered multi-door shape. */
function buildingNodes(request: DesignRequest, clauses: Furnishings, counts: { rooms: number; floors: number }): CreationNode[] {
  const text = clauses.home;
  const material = materialFor(text, request);
  const shape = roomShape(clauses,true);
  const columns = Math.ceil(counts.rooms / counts.floors), width = columns * shape.width;
  if (width > 128 || shape.depth + 6 > 128 || shape.height * counts.floors > 32 || (shape.thickness || .1) > .2) unsupported('Keep a composed building within 128m width and depth, 32m total height, and 0.2m floor thickness so its rooms and stairs stay usable.');
  const thickness = shape.thickness || .1, galleryDepth = 2.4, galleryZ = -shape.depth / 2 - galleryDepth / 2;
  const steps = Math.ceil(shape.height / .2), stairWidth = 1.6, stairRun = counts.floors > 1 ? steps * .4 : 6.4, landingX = stairRun / 2 + stairWidth / 2;
  const stairZ = [galleryZ - galleryDepth / 2 - stairWidth / 2, galleryZ - galleryDepth / 2 - stairWidth * 1.5 - .4];
  const landingNear = -shape.depth / 2, landingFar = stairZ[1] - stairWidth / 2;
  const nodes: CreationNode[] = [], floorRooms: CreationNode[][] = [];
  let roomIndex = 0;
  for (let floor = 0; floor < counts.floors; floor++) {
    const count = Math.floor(counts.rooms / counts.floors) + Number(floor < counts.rooms % counts.floors);
    const rooms: CreationNode[] = [];
    for (let column = 0; column < count; column++) {
      const id = roomIndex++ === 0 ? 'room' : `room-${roomIndex}`;
      const below = floorRooms[floor - 1]?.[column];
      const room = node(id, shape, material, { x: (column - (columns - 1) / 2) * shape.width, y: floor * shape.height, z: 0 }, null, below ? [below.id] : [], 'habitat');
      rooms.push(room); nodes.push(room);
    }
    floorRooms.push(rooms);
    const galleryId = `gallery-${floor + 1}`;
    nodes.push(node(galleryId, box(Math.max(width, stairRun + stairWidth * 2), thickness, galleryDepth), material, { x: 0, y: floor * shape.height, z: galleryZ }, null, rooms.map(room => room.id)));
    const side = floor % 2 ? 1 : -1;
    const landingId = `landing-${floor + 1}`;
    nodes.push(node(landingId, box(stairWidth, thickness, landingNear - landingFar), material, { x: side * landingX, y: floor * shape.height, z: (landingNear + landingFar) / 2 }, null, [galleryId, ...(floor ? [`stair-${floor}-step-${steps}`] : [])]));
    if (floor === counts.floors - 1) continue;
    for (let step = 0; step < steps; step++) {
      const rise = shape.height / steps, tread = stairRun / steps;
      nodes.push(node(`stair-${floor + 1}-step-${step + 1}`, box(tread, rise, stairWidth), material,
        { x: side * (stairRun / 2 - (step + .5) * tread), y: floor * shape.height + thickness + step * rise, z: stairZ[floor % 2] }, null,
        [step ? `stair-${floor + 1}-step-${step}` : landingId]));
    }
  }
  nodes.push(...furnishHome(request,clauses,floorRooms[0][0],width,true));
  if (nodes.length > 128) unsupported('This room and floor layout exceeds 128 connected parts. Reduce the counts or floor height, or provide a smaller explicit graph.');
  // Generated shells, boxes and bedding have zero local yaw; include parent
  // offsets so optional attachments cannot escape the composed size ceiling.
  const origins = new Map<string, CreationNode['pose']['position']>();
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const n of nodes) {
    const parent = n.parentId ? origins.get(n.parentId)! : { x: 0, y: 0, z: 0 };
    const p = { x: parent.x + n.pose.position.x, y: parent.y + n.pose.position.y, z: parent.z + n.pose.position.z };
    origins.set(n.id, p);
    min.x = Math.min(min.x, p.x - n.shape.width / 2); max.x = Math.max(max.x, p.x + n.shape.width / 2);
    min.y = Math.min(min.y, p.y); max.y = Math.max(max.y, p.y + n.shape.height);
    min.z = Math.min(min.z, p.z - n.shape.depth / 2); max.z = Math.max(max.z, p.z + n.shape.depth / 2);
  }
  if (max.x - min.x > 128 || max.z - min.z > 128 || max.y - min.y > 32) unsupported('Keep the complete building and its attachments within 128m width and depth and 32m height.');
  return nodes;
}
function composition(intent: Intent, request: DesignRequest, text: string): CreationNode[] {
  if (intent === 'chair') {
    const { width = 0.48, depth = 0.5, height = 0.94 } = dimensions(text);
    if (width < 0.32 || depth < 0.32 || height < 0.68 || width > 1.2 || depth > 1.2 || height > 1.8)
      unsupported('Use a chair width and depth between 0.32 and 1.2 metres and a back height between 0.68 and 1.8 metres.');
    const material = materialFor(text, request);
    const legs = [-1, 1].flatMap((x) =>
      [-1, 1].map((z) =>
        node('chair-' + (x < 0 ? 'left' : 'right') + (z < 0 ? '-front' : '-back'), box(0.055, 0.42, 0.055), material, {
          x: x * (width / 2 - 0.05),
          y: 0,
          z: z * (depth / 2 - 0.05),
        })
      )
    );
    const seat = node(
      'chair',
      box(width, 0.05, depth),
      material,
      { x: 0, y: 0.42, z: 0 },
      null,
      legs.map((p) => p.id)
    );
    const z = depth / 2 - 0.03;
    if (!request.design.detailed && !/\bslatted\b/.test(text))
      return [
        ...legs,
        seat,
        node('chair-back', box(width - 0.04, height - 0.47, 0.045), material, { x: 0, y: 0.47, z }, null, ['chair']),
      ];
    const uprights = [-1, 0, 1].map((side, i) =>
      node(
        'chair-upright-' + (i + 1),
        box(side ? 0.05 : 0.065, height - 0.54, 0.042),
        material,
        { x: side * (width / 2 - 0.05), y: 0.47, z },
        null,
        ['chair']
      )
    );
    const rail = node(
      'chair-back',
      box(width - 0.02, 0.07, 0.06),
      material,
      { x: 0, y: height - 0.07, z },
      null,
      uprights.map((p) => p.id)
    );
    return [...legs, seat, ...uprights, rail];
  }
  if (intent === 'pavilion') {
    const dim = dimensions(text);
    const width = dim.width ?? 5;
    const footing = /\b(?:(stone|timber|hay)\s+)?(?:post )?(?:bases?|footings?|shoes?)\b/.exec(text);
    const material = materialFor(footing ? text.replace(footing[0], '') : text, request);
    const base = footing?.[1] ?? (request.design.detailed || footing ? material : undefined);
    const rafters = /\b(?:slatted|slats|rafters)\b/.test(text)
      ? (readPartCount(text, '(?:evenly spaced )?(?:roof )?(?:slats|rafters)', 'Roof rafter') ??
        Math.min(24, Math.ceil(width / 0.52) + 1))
      : undefined;
    if (rafters !== undefined && (rafters < 2 || rafters > 24))
      unsupported('Choose between 2 and 24 rafters for the open roof.');
    return coveredDeck('pavilion', material, width, dim.depth ?? 4.5, dim.height ?? 3, 0.12, undefined, { base, rafters });
  }
  if (intent === 'stone-wall' || intent === 'timber-deck') {
    const wall = intent === 'stone-wall',
      { width, height, depth, thickness } = dimensions(text);
    const shape: CreationShape = wall
      ? { kind: 'catalog', piece: 'solid-wall', width: width ?? 3, height: height ?? 2.5, depth: depth ?? thickness ?? 0.3 }
      : { kind: 'catalog', piece: 'platform', width: width ?? 3, height: height ?? thickness ?? 0.24, depth: depth ?? 3 };
    return [node(intent, shape, wall ? 'stone' : 'timber')];
  }
  if (intent === 'home') {
    const clauses = homeClauses(text);
    text = clauses.home;
    const counts = buildingCounts(text);
    if (counts.rooms > 1 || counts.floors > 1) return buildingNodes(request, clauses, counts);
    const material = materialFor(text, request),
      shape = roomShape(clauses, false);
    const room = node('room', shape, material, undefined, null, [], 'habitat');
    return [room, ...furnishHome(request, clauses, room, shape.width)];
  }
  if (intent === 'bed') return bedNodes(request, text);
  if (intent === 'garden') return gardenNodes(request, text);
  if (intent === 'tool' || intent === 'weapon') return equipmentNodes(intent, request, text);
  if (intent === 'storage' || intent === 'table' || intent === 'bench') return furnitureNodes(intent, request, text);
  const material = materialFor(text, request),
    shape: CreationShape =
      intent === 'shell'
        ? { kind: 'shell', width: 3.4, height: 2.6, depth: 4.2, thickness: 0.1, doorway: { width: 1.1, height: 2.05 } }
        : intent === 'arch'
          ? { kind: 'arch', width: 2, height: 2.6, depth: 0.4, thickness: 0.15 }
          : { kind: intent, width: 1, height: 1, depth: 1 };
  return [node(intent, withDimensions(shape, dimensions(text)), material)];
}

function uniqueAddition(nodes: readonly CreationNode[], existing: readonly CreationNode[]): CreationNode[] {
  const used = new Set(existing.map(n => n.id)), names = new Map<string, string>();
  for (const n of nodes) { let name = n.id, index = 2; while (used.has(name)) name = `${n.id}-${index++}`; used.add(name); names.set(n.id, name); }
  const ref = (id: string) => names.get(id) || id;
  return nodes.map(n => ({ ...n, id: ref(n.id), parentId: n.parentId ? ref(n.parentId) : null, supports: n.supports.map(ref), attachments: n.attachments.map(ref) }));
}
function arrange(
  request: DesignRequest,
  parts: NonNullable<ReturnType<typeof layoutParts>>,
  selected: readonly CreationNode[] = []
) {
  return composeLayout(
    parts,
    (clause, material, width, emptyBed) => {
      const type = intentFor(clause);
      if (!type) unsupported('Name each part to place, such as a bench, arch, table or planter.', true);
      if (material && !/\b(timber|stone|hay)\b/.test(clause)) clause = material + ' ' + clause;
      if (type === 'bench' || type === 'table') {
        // A specified length describes the seating run when no separate
        // width was given. A bare "long" is still only a preference.
        if (!/\b(?:width|wide)\b/.test(clause)) clause = clause.replace(/(\d(?:\s*(?:m|metres?|meters?))?\s+)long\b/, '$1wide');
        if (!dimensions(clause).width) {
          if (width) clause += ' ' + width + ' m wide';
          else if (/\blong\b/.test(clause)) clause += ' 2.4 m wide';
        }
      }
      if (type === 'home' && emptyBed) {
        const design = { ...request.design, excluded: new Set([...request.design.excluded, 'bed']) };
        return composition(type, { ...request, design }, clause);
      }
      return composition(type, request, clause);
    },
    uniqueAddition,
    selected
  );
}

function patchFor(request: DesignRequest, text: string): CreationPatch {
  const selected = request.selected!,
    intent = intentFor(text);
  if (/\b(remove|delete|demolish|replace)\b/.test(text))
    unsupported('Local evolution preserves existing nodes. Removal and demolition require their separate admitted operations.');
  if (/\b(add|attach|include)\b/.test(text) && intent) {
    if (intent === 'home') unsupported('Add a bed, storage, table, bench or garden to this object, or begin a separate home.');
    const grouping=layoutParts(text);
    if(grouping){
      const additions=arrange(request,grouping,selected.nodes);
      return {baseDigest:selected.digest,operations:additions.map(node=>({op:'add' as const,node}))};
    }
    const room = selected.nodes.find((n) => n.shape.kind === 'shell');
    const leftOccupied = intent === 'bed' && room && selected.nodes.some(n =>
      n.parentId===room.id && n.pose.position.x<0 && n.behaviors.some(b=>b.id==='storage'));
    const additions = uniqueAddition(
      intent === 'storage' && room
        ? fittedStorage(request, text, room, selected.nodes)
        : intent === 'bed'
          ? bedNodes(request, text, room, fittedSide(text) ?? (leftOccupied ? 1 : -1))
          : intent === 'garden'
            ? gardenNodes(request, text, room ? room.shape.width / 2 : 1.5)
            : composition(intent, request, text),
      selected.nodes
    );
    return { baseDigest: selected.digest, operations: additions.map((n) => ({ op: 'add' as const, node: n })) };
  }
  const explicit = selected.nodes.filter((n) => new RegExp(`(?:^|\\W)${ident(n.id)}(?:$|\\W)`).test(text));
  const candidates = explicit.length
    ? explicit
    : intent
      ? selected.nodes.filter(
          (n) => n.behaviors.some((b) => b.id === (intent === 'home' ? 'habitat' : intent)) || n.shape.kind === intent
        )
      : [];
  const target = candidates[0] || selected.nodes.find((n) => n.parentId === null) || selected.nodes[0];
  const scoped = target.shape.kind === 'shell' ? homeClauses(text) : undefined;
  const dimensionsText = scoped?.home ?? text;
  const dim = dimensions(dimensionsText);
  let shape = { ...target.shape, ...dim };
  if (scoped?.doorway && shape.doorway) shape.doorway = openingSize(scoped.doorway, shape.doorway, shape.thickness ?? .15);
  if (!Object.keys(dim).length) {
    if (/\bwider\b/.test(dimensionsText)) shape.width *= 1.25;
    if (/\b(?:taller|higher)\b/.test(dimensionsText)) shape.height *= 1.25;
    if (/\b(?:deeper|longer)\b/.test(dimensionsText)) shape.depth *= 1.25;
    if (/\b(?:bigger|larger)\b/.test(dimensionsText))
      shape = { ...shape, width: shape.width * 1.25, depth: shape.depth * 1.25, height: shape.height * 1.25 };
  }
  shape = withDimensions(shape, {});
  if (shape.kind === 'shell') checkDoorway(shape);
  const material = materialFor(dimensionsText, request, target.material);
  if (shape.kind === 'shell' && target.shape.kind === 'shell') {
    const existing = selected.nodes.find((n) => n.parentId === target.id && n.id === 'lintel');
    if(selected.nodes.some(n=>n.id==='porch'&&n.parentId===target.id))
      unsupported('This shell has an attached porch. Keep the deck, doorway and roof aligned with an explicit connected patch.');
    if (existing || request.design.detailed) {
      const trim = scoped?.trim || existing?.material || material;
      const gallery = selected.nodes.some((n) => n.id === 'gallery-1' && n.supports.includes(target.id));
      const frame = frameEntrance({ ...target, shape }, trim, gallery);
      const operations: CreationPatch['operations'][number][] = [];
      if (JSON.stringify(shape) !== JSON.stringify(target.shape) || material !== target.material)
        operations.push({ op: 'update', id: target.id, changes: { shape, material } });
      for (const part of frame) {
        const prior = selected.nodes.find((n) => n.id === part.id);
        if (!prior) operations.push({ op: 'add', node: part });
        else if (!existing || prior.parentId !== target.id)
          unsupported('This entrance already has custom parts. Keep them or use an explicit graph patch.');
        else if (
          canonicalPortableCardJson(prior.shape) !== canonicalPortableCardJson(part.shape) ||
          canonicalPortableCardJson(prior.pose) !== canonicalPortableCardJson(part.pose) ||
          prior.material !== part.material
        )
          operations.push({
            op: 'update',
            id: part.id,
            changes: { shape: part.shape, pose: part.pose, material: part.material },
          });
      }
      if (!operations.length) unsupported('This entrance already has detailed framing.');
      return { baseDigest: selected.digest, operations };
    }
  }
  if (JSON.stringify(shape) === JSON.stringify(target.shape) && material === target.material)
    unsupported(
      'For this selected object, ask to add a supported component, name dimensions in meters, use hay, timber or stone, or provide an explicit graph patch.',
      true
    );
  return { baseDigest: selected.digest, operations: [{ op: 'update', id: target.id, changes: { shape, material } }] };
}

function checkComponents(definition: CreationDefinition): void {
  try { initializeCreationComponents(definition, 0); }
  catch { unsupported('These dimensions or mechanics do not have a usable registered component law. Beds and habitats need human clearances; tools need a light timber or stone assembly. Sensor, logic and joint graphs need their exact registered parameters.'); }
}
function explicitGraph(request: CreationPlannerRequest, message: string): CreationPlannerProposal | null {
  const text = message.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (!text.startsWith('{')) return null;
  try {
    const value = JSON.parse(text) as { requestId?: string; definition?: CreationDefinition; patch?: CreationPatch; schema?: string; baseDigest?: string };
    if (value.requestId !== undefined && value.requestId !== request.requestId) unsupported('The graph request identifier is stale.');
    const patch = value.patch || (value.baseDigest ? value as unknown as CreationPatch : undefined);
    if (patch) {
      if (!request.selected) unsupported('Select the existing object before providing its graph patch.');
      if (patch.operations.some(op => op.op === 'remove')) unsupported('Local evolution preserves existing nodes. Use the separate demolition operation to remove physical parts.');
      checkComponents(applyCreationPatch(request.selected, patch));
      return { requestId: request.requestId, reply: 'Parsed your explicit graph patch faithfully. The compiler will check placement, techniques and material costs; nothing has been built or spent.', patch };
    }
    const supplied = value.definition || (value.schema ? value as unknown as CreationDefinition : null);
    if (!supplied) unsupported('Provide a creation definition or a patch with its current baseDigest.');
    const definition = supplied.digest ? parseCreationDefinition(supplied) : createCreationDefinition(supplied);
    if (definition.nodes.length > 128) unsupported('Provide at most 128 nodes at a time and grow a larger project through patches.');
    if (definition.creatorId !== (request.selected?.creatorId || request.actorId)) unsupported('The graph must retain the original creator.');
    checkComponents(definition);
    if (request.selected) {
      if (definition.seed !== request.selected.seed || JSON.stringify(definition.assets) !== JSON.stringify(request.selected.assets) || request.selected.nodes.some(n => !definition.nodes.some(next => next.id === n.id))) unsupported('An evolution graph must preserve the selected seed, assets and existing node identities.');
      const old = new Map(request.selected.nodes.map(n => [n.id, n]));
      const operations: CreationPatch['operations'] = definition.nodes.flatMap<CreationPatch['operations'][number]>(n => {
        if (!old.has(n.id)) return [{ op: 'add' as const, node: n }];
        if (JSON.stringify(old.get(n.id)) === JSON.stringify(n)) return [];
        const { id, ...changes } = n;
        return [{ op: 'update' as const, id, changes }];
      });
      if (!operations.length) unsupported('That graph is unchanged. Change a supported dimension, material or component.');
      return { requestId: request.requestId, reply: 'Parsed your explicit evolution graph into a patch that retains its seed and creator. The compiler determines the actual costs and checks.', patch: { baseDigest: request.selected.digest, operations } };
    }
    return { requestId: request.requestId, reply: 'Parsed your explicit creation graph faithfully. The compiler will check placement, techniques and material costs; nothing has been built or spent.', definition };
  } catch (error) {
    if (error instanceof LocalCreationPlannerError) throw error;
    unsupported('The explicit graph is invalid. Use the creation definition schema or a patch bound to the selected digest, with registered shapes, materials and component parameters.');
  }
}
export function proposeLocalCreation(input: CreationPlannerRequest, signal: AbortSignal): CreationPlannerProposal {
  if (signal.aborted) throw Error('creation_generation_cancelled');
  const explicit = explicitGraph(input, input.message.trim());
  if (explicit) return explicit;
  const design = readDesignLanguage(input.message);
  design.text = metricPrompt(design.text);
  const request = { ...input, design }, { text, excluded } = design;
  if (/\b(firearms?|guns?|pistols?|rifles?|shotguns?|revolvers?|ammunition|bullets?)\b/.test(text)) unsupported('Firearms need ranged attacks, projectiles and ammunition, which are not available in creation yet. Current functional weapons support close-range strikes.');
  if (/\b(teleport\w*|portal\w*|fly\w*|flying|infinite|unlimited|electric\w*|motor\w*|engine\w*|robot\w*|computer\w*|laser\w*|magic\w*|fire|heat|water|sensor|logic|joint)\b/.test(text)) unsupported('That mechanic is outside the local intent grammar. Local proposals support homes with beds, storage, tables, benches, garden beds, timber or stone tools and weapons, and basic shapes. Exact supported sensor, logic or joint mechanics require an explicit graph; portals, water and heat are not currently usable component laws.');
  if (/\b(metal|steel|iron|gold|glass|plastic|concrete|brick|clay|marble|silver|copper)\b/.test(text)) unsupported('Only hay, timber and stone are registered creation materials. Choose one of those materials or keep this draft for a future material law.');
  if (/\bsweep\b/.test(text)) unsupported('A sweep needs an explicit graph with a finite horizontal points path.');
  const intent = intentFor(text);
  if (excluded.size && !intent && !request.selected) unsupported('Specify a supported object to build as well as what to exclude.');
  if (!intent && !request.selected) unsupported('I could not map that prompt to a supported local intent. Ask for a home, bed, covered porch, pavilion, storage chest, table, bench, chair, garden bed, hammer, axe, shovel, sword, spear, box, cylinder, ellipsoid or arch, with dimensions in meters and hay, timber or stone. An explicit graph can compose supported parts more precisely.', true);
  if (request.selected) {
    const patch = patchFor(request, text);
    const next = applyCreationPatch(request.selected, patch);
    if (excluded.size) {
      const changed = new Set(patch.operations.map(op => op.op === 'add' ? op.node.id : op.id));
      if (!honorsExclusions(next.nodes.filter(n => changed.has(n.id)), excluded))
        unsupported('The requested edit conflicts with an exclusion.');
    }
    checkComponents(next);
    return { requestId: request.requestId, reply: 'Here’s a local preview of your changes. Your original stays in place until you confirm.', patch };
  }
  const groups=layoutParts(text);
  const nodes = groups ? arrange(request,groups) : composition(intent!, request, text);
  if (excluded.size && !honorsExclusions(nodes, excluded)) unsupported('This design conflicts with an exclusion. Specify another part or material.');
  const definition = createCreationDefinition({ schema: 'wildz.creation-definition.v1', grammarVersion: 1, seed: `local:${request.requestId}`, creatorId: request.actorId, nodes, assets: [] });
  checkComponents(definition);
  const rooms = nodes.filter(n => n.behaviors.some(b => b.id === 'habitat'));
  const summary:string[]=[];
  if(rooms.length===1){
    const {shape,material}=rooms[0];
    summary.push('Your '+material+' room is '+shape.width+' m wide, '+shape.depth+' m deep and '+shape.height+' m tall.');
    if(shape.doorway){
      const clear=Number((shape.doorway.height-(shape.thickness??.15)).toFixed(6));
      summary.push('The doorway is '+shape.doorway.width+' m wide with '+clear+' m of headroom above the floor.');
    }
    for(const part of nodes){
      if(part.parentId!==rooms[0].id || (part.id!=='bed'&&part.id!=='storage'))continue;
      summary.push('The '+(part.id==='bed'?'bed':'chest')+' is on the '+(part.pose.position.x<0?'left':'right')+' as you enter.');
    }
  }else if(rooms.length>1){
    const floors=new Set(rooms.map(room=>room.pose.position.y)).size;
    summary.push(rooms.length+' rooms across '+floors+(floors===1?' floor':' floors')+' with front galleries'+(nodes.some(n=>n.id.startsWith('stair-'))?' and connecting stairs.':'.'));
  }else if(groups){
    summary.push('Your layout includes '+groups.map(g=>g.count+' × '+g.kind).join(', ')+'.');
  }else{
    summary.push('Your '+intent+' uses '+[...new Set(nodes.map(n=>n.material))].join(' and ')+'.');
  }
  if(nodes.some(n=>n.id==='porch'))summary.push('A covered porch frames the entrance.');
  if(intent==='garden')summary.push('Plant seeds and add water to start growing.');
  summary.push('This is a local preview. No materials have been spent.');
  return {requestId:request.requestId,reply:summary.join(' '),definition};
}
