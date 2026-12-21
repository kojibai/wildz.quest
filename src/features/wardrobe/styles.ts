import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import type { WildsExplorerAppearance } from "../play/wilds-explorer-appearance";
import { sha256PortableBasis } from "../play/portable-card";

export const tailor = "wildz.receiz.id";
import { categories, styleSlots, prices, firstPattern, luxury, shapeOf, atelierDesign, type Category } from "./atelier";
export { categories, styleSlots, labels, prices, type Category } from "./atelier";
export const money = (cents: number) => "$" + (cents / 100).toFixed(2);

const designs = {
  outfit: [
    ["Moon tide", "#338cba", "#172d4a", "rift-scout"],
    ["Briar rose", "#cb506c", "#401f38", "trailweaver"],
    ["Evergreen", "#33976d", "#193032", "canopy-guard"],
    ["High sun", "#eca444", "#483122", "grove-runner"],
    ["Amethyst", "#9363cf", "#282043", "pulse-keeper"],
    ["Glacier", "#d0edee", "#334d62", "atlas-rover"]
  ],
  cut: [
    ["Cloud sweep", "#97decf", "", "cloud-sweep"],
    ["River braid", "#96bfdc", "", "river-braid"],
    ["Canopy crop", "#f7ce82", "", "canopy-crop"],
    ["Moss wave", "#8ed695", "", "moss-wave"],
    ["Ember coil", "#ed926f", "", "ember-coil"],
    ["Fern locks", "#d3a7ed", "", "fern-locks"]
  ],
  dye: [
    ["Frost silver", "#dddce7"], ["Amber honey", "#efa441"], ["Rose quartz", "#db668b"],
    ["Midnight", "#182139"], ["Sea glass", "#2bbaa6"], ["Wild copper", "#b34422"]
  ],
  trim: [
    ["Sun thread", "#ffce55"], ["Sea pearl", "#deffff"], ["Fire coral", "#ff6351"],
    ["Ice blue", "#52cbff"], ["Orchid", "#e399fa"], ["Mint leaf", "#6cf5a7"]
  ],
  boots: [
    ["Saddle", "#a0542e"], ["Night trek", "#191828"], ["Snow peak", "#eae1ce"],
    ["Pine trail", "#367360"], ["Oxblood", "#932947"], ["Deep fjord", "#3b64ae"]
  ]
} as const;

// A recipe is not title. The same combination produces the same exact piece
// on every device, including after it leaves its first explorer.
export type Piece = Readonly<{
  id: string; category: Category; origin: string; pattern: number;
  name: string; color: string; contrast?: string; profile?: string;
}>;
// A design's grade is independent of its owner. Use a separate portion
// of the edition digest from the pigment, cut and stitch seeds.
const grades = [
  {name:"Trail",    minimum:1,   multiplier:1,   tone:"#f4cea6", finish:"Signature", rank:0},
  {name:"Uncommon", minimum:501, multiplier:1.5, tone:"#beedff", finish:"Satin", rank:1},
  {name:"Rare",     minimum:801, multiplier:3,   tone:"#ffcf70", finish:"Amber", rank:2},
  {name:"Mythic",   minimum:951, multiplier:6,   tone:"#e4b8ff", finish:"Radiant", rank:3},
  {name:"Eternal",  minimum:991, multiplier:12,  tone:"#99fff9", finish:"Starlight", rank:4}
] as const;

// Collector finishes have explicit prices. Keep all pre-existing grade
// thresholds, the edition digest and legacy settlement totals unchanged.
const collector = [
  {name:"Celestial", multiplier:25, tone:"#9defff", finish:"Prismatic",rank:4},
  {name:"Sovereign", multiplier:50, tone:"#ffda72", finish:"Gilded",rank:4}
] as const;
// Tied to the design's Studio price tier, independent of resale price and
// the visual rank shared by Eternal and both collector finishes.
const wingFlightTimePercent = {1:5,1.5:10,3:15,6:20,12:25,25:35,50:50} as const;
export function craftsmanship(item:Piece) {
  const score = 1 + Math.floor(parseInt(item.id.slice(-8),16) * 1000 / 0x100000000);
  const grade = collector[luxury(item.pattern)-1] ?? grades.reduce((best,entry) => score >= entry.minimum ? entry : best);
  const detail = {cut:"sheen",dye:"highlights",trim:"insignia",boots:"leather",outfit:"weave",head:"crest",frames:"rims",ears:"jewels",wings:"plumes",neck:"pendant",sleeves:"cloth",pants:"fabric",belt:"buckle"}[item.category];
  const flightBonusPercent=item.category==="wings"?wingFlightTimePercent[grade.multiplier]:0;
  return {...grade, score, flightBonusPercent, perk:grade.finish+" "+detail, cents:Math.round(prices[item.category]*grade.multiplier)};
}
export type Look = Partial<Record<Category, Piece>> & { portrait?: import("./face-fit").FaceFit };
export const lookKey = (scope:string) => "wildz:styles:look:" + scope;
export type Selection = Partial<Record<Category, string>>;

function tint(hex: string, seed: string) {
  return "#" + [1,3,5].map((start,i) => {
    const base = parseInt(hex.slice(start,start+2),16);
    const offset = parseInt(seed.slice(i*2,i*2+2),16) / 255 - .5;
    return Math.max(0, Math.min(255, Math.round(base + offset * 42))).toString(16).padStart(2,"0");
  }).join("");
}
export function piece(origin: string, category: Category, pattern: number): Piece {
  if (!/^[a-f0-9]{64}$/.test(origin) || !styleSlots.includes(category) || !Number.isSafeInteger(pattern) || pattern < 0) throw Error("Unknown explorer design.");
  const id = sha256PortableBasis(`wildz:style:1:${origin}:${category}:${pattern}`).slice(7);
  if (pattern >= firstPattern) return {id,origin,category,pattern,...atelierDesign(category,pattern,id)};
  const entry = designs[category as typeof categories[number]]?.[pattern];
  if (!entry) throw Error("Unknown explorer design.");
  const [name, primary, secondary, profile] = entry as readonly string[];
  return { id, origin, category, pattern, name: name!, color: tint(primary!,id),
    ...(secondary ? {contrast: tint(secondary,id.slice(6))} : {}), ...(profile ? {profile} : {}) };
}

export function collection(character: {digest:string; traits:Pick<WildzCharacterGenesis["traits"],"hair">}) {
  const styles: Piece[] = [];
  for (const [index, category] of categories.entries()) {
    const start = parseInt(character.digest.slice(index*4,index*4+4),16) % designs[category].length;
    const choices = designs[category].map((_, i) => piece(character.digest,category,(i+start)%designs[category].length))
      .filter(option => category !== "cut" || option.profile !== character.traits.hair);
    styles.push(...choices.slice(0,4));
  }
  return styles;
}

export function selectedIds(look: Look): Selection {
  const ids: Selection = {};
  for (const slot of styleSlots) if (look[slot]) ids[slot] = look[slot]!.id;
  return ids;
}
export function resolveLook(selection: Selection, pieces: readonly Piece[]) {
  const look: Look = {};
  for (const item of pieces) if (selection[item.category] === item.id) look[item.category] = item;
  return look;
}
export function randomLook(pool: readonly Piece[], current: Look, sample = Math.random) {
  const next = {...current};
  for (const slot of styleSlots) {
    const available = pool.filter(item => item.category === slot && item.id !== current[slot]?.id);
    if (available.length) next[slot] = available[Math.floor(sample()*available.length)]!;
  }
  return next;
}
export function priceLook(look: Look, owned: readonly Piece[]) {
  const ids = new Set(owned.map(entry => entry.id));
  const items = styleSlots.flatMap(slot => {
    const item = look[slot];
    return item && !ids.has(item.id) ? [item] : [];
  });
  return { items, total: items.reduce((sum,item) => sum + craftsmanship(item).cents,0) };
}

export function dress(base: WildsExplorerAppearance, look?: Look): WildsExplorerAppearance {
  if (!look || (!look.portrait && !styleSlots.some(slot=>look[slot]))) return base;
  const {cut, dye, outfit, trim, boots} = look;
  const grade = (item?:Piece) => item ? craftsmanship(item).rank : 0;
  const hairRank = Math.max(grade(cut), grade(dye));
  const outfitRank = grade(outfit);
  return {
    ...base,
    ...(look.portrait && {skin:look.portrait.skin}),
    hairRank, outfitRank, bootRank:grade(boots), trimRank:grade(trim),
    ...(cut && {hairProfile: cut.profile!, cutSeed: cut.id}),
    ...(dye && {hair: dye.color}),
    ...(outfit && {outfitPrimary: outfit.color, outfitSecondary: outfit.contrast!, outfitProfile: outfit.profile!,
      materialRoughness: [.52,.76,.88,.68,.39,.48][shapeOf(outfit.pattern)]!}),
    ...(trim && {trim: trim.color, signatureSeed: parseInt(trim.id.slice(0,8),16)/0xffffffff,
      signatureMark: ["star-seed","crescent","spiral","river","mountain","sprout"][shapeOf(trim.pattern)]!}),
    ...(boots && {boots: boots.color}),
    ...(look.pants && {trousers:look.pants.color}),
    ...(look.sleeves && {sleeves:look.sleeves.color}),
    ...(look.head && {headwear:look.head}),
    ...(look.frames && {frames:look.frames}),
    ...(look.ears && {earrings:look.ears})
  };
}

// Resolve a primary review strictly against this explorer's finite collection.
// Already issued designs never rotate back into the primary rack after resale.
export function reviewPrimary(character: WildzCharacterGenesis, requested: readonly string[], issued: ReadonlySet<string>, codes: readonly string[] = []) {
  if (!requested.length || requested.length > styleSlots.length) throw Error("Choose up to one piece per category.");
  if (!Array.isArray(codes) || codes.length > requested.length) throw Error("Invalid explorer designs.");
  // Each accepted code names one distinct requested piece. Only mixed or
  // legacy orders need the original collection to resolve remaining IDs.
  const available:Piece[] = codes.length===requested.length ? [] : collection(character);
  const seen = new Set<string>();
  for (const code of codes) {
    const item = fromDesignCode(code);
    if (item.origin !== character.digest || item.pattern < firstPattern || seen.has(item.id) || !requested.includes(item.id))
      throw Error("Wrong explorer design.");
    seen.add(item.id);
    available.push(item);
  }
  const look: Look = {};
  for (const id of requested) {
    const item = available.find(candidate => candidate.id === id);
    if (!item || issued.has(id) || look[item.category]) throw Error("This piece is not available for this explorer.");
    look[item.category] = item;
  }
  return {seller: tailor, ...priceLook(look, [])};
}

// A shareable recipe for a preview. No identity secrets, payment or ownership.
export const designCode = (item: Piece) => ["WZ1",item.origin,item.category,item.pattern].join(".");
export const extendedCodes = (items: readonly Piece[]) => items.filter(item=>item.pattern>=firstPattern).map(designCode);
export function fromDesignCode(code: string): Piece {
  if (typeof code !== "string" || code.length>100) throw Error("Invalid design code.");
  const [,origin,category,pattern] = code.split(".");
  const item = piece(origin!,category as Category,Number(pattern));
  if (designCode(item) !== code) throw Error("Invalid design code.");
  return item;
}
