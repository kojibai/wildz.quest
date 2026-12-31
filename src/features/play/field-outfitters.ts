import type { WildsBuildingShowcase } from "./wilds-building-showcases";
import type { FieldTable } from "./wilds-field-games";

const staff: Record<string, readonly [string, string]> = {
  "wildz.showcase:alderspan-manor": ["Mira", "Alden"],
  "wildz.showcase:reedglass-cottage": ["Finn", "Reed"],
  "wildz.showcase:cinderwatch-lodge": ["Ember", "Ash"]
};

export function hallStaff(building: WildsBuildingShowcase) {
  const names = staff[building.id];
  const counter = building.solids.find(s => s.id.endsWith(":far-counter"));
  if (!names || !counter) return;
  const shop: FieldTable = { ...counter.center, id: building.id + ":outfitters", name: names[1],
    y: counter.center.y + counter.halfExtents.y };
  return { dealer: names[0], shop, floor: building.origin.y };
}

export const toolStock = [
  { kind:"steward-axe", name:"Steward Axe", stone:1, use:"Cut timber", icon:"axe" },
  { kind:"quarry-pick", name:"Quarry Pick", stone:2, use:"Break stone", icon:"pick" }
] as const;
export type ShopTool = typeof toolStock[number]["kind"];
type Material = { lotId:string; head:string; kind:string };
export function toolReview(tool: ShopTool, lots: readonly Material[], station?: {structureId:string; head:string}) {
  const item = toolStock.find(t => t.kind === tool)!;
  const timber = lots.find(l => l.kind === "timber");
  const stones = lots.filter(l => l.kind === "stone").slice(0, item.stone);
  const selected = timber ? [timber, ...stones] : stones;
  const ids = selected.map(l => l.lotId);
  const ready = !!station && !!timber && stones.length === item.stone && new Set(ids).size === ids.length;
  return { item, ids, timber: Number(!!timber), stone:stones.length,
    key: ready ? JSON.stringify([station.structureId, station.head, tool, selected.map(l => [l.lotId,l.head])]) : null };
}
