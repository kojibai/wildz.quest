import { pointAddress, projectWorldPoint, readWorldPoint, worldDistance, type WorldPoint } from "./wilds-world-frame";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";

// Private explorer preferences. A bookmark never adds to surveyed territory
// and grants neither travel nor shelter privileges.
export type SavedPlace = { position: WorldPoint; label: string; home?: boolean };
export type SavedPlaces = { owner: string; places: readonly SavedPlace[] };

export function placeKey(position: WorldPoint) {
  const {regionX,regionZ,localX,localZ} = pointAddress(position);
  return [regionX,regionZ,localX,localZ].join("/");
}

export function restorePlaces(value: SavedPlaces | undefined, owner: string): SavedPlaces | undefined {
  if (!value || typeof value.owner !== "string" || !sameWildzPlayerCoordinate(value.owner, owner)
    || !Array.isArray(value.places)) return;
  const places: SavedPlace[] = [], seen = new Set<string>();
  let home = false;
  for (const row of value.places) {
    if (!row?.position || typeof row.label !== "string") continue;
    const label = row.label.trim().slice(0,48);
    const position = readWorldPoint(row.position);
    if (!position || !label) continue;
    const key = placeKey(position);
    if (seen.has(key)) continue;
    seen.add(key);
    const firstHome: boolean = row.home === true && !home;
    places.push({position,label,...(firstHome ? { home:true } : {})});
    home ||= firstHome;
  }
  return {owner, places};
}

export function editPlaces(value: SavedPlaces | undefined, owner: string, place: SavedPlace, remove = false): SavedPlaces {
  const key = placeKey(place.position);
  const previous = value && sameWildzPlayerCoordinate(value.owner,owner) ? value.places : [];
  const places = previous.filter(row => placeKey(row.position)!==key)
    .map(row => !remove && place.home && row.home ? {position:row.position,label:row.label} : row);
  if (!remove) places.unshift(place);
  return {owner,places};
}

export function localPlaces(value: SavedPlaces | undefined, owner: string | undefined, origin: WorldPoint["origin"]) {
  if (!owner || !value || !sameWildzPlayerCoordinate(owner,value.owner)) return [];
  const places: SavedPlace[] = [];
  for (const row of value.places) {
    const position = projectWorldPoint(row.position,origin);
    if (position) places.push({...row,position});
  }
  return places.sort((a,b) => Number(!!b.home)-Number(!!a.home));
}

// Read only the farm and forage projections already available to the player.
// Keep the selected home distinct from any physical shelter with rest rights.
export function homeVisit(
  saved: SavedPlaces | undefined,
  owner: string,
  player: WorldPoint & { y: number },
  plants: readonly {sourceId: string; label: string; position: WorldPoint; remaining: number; canGather: boolean}[],
  livestock: readonly {animalId: string; label: string; position: WorldPoint & {y: number}; spaceId: string; canProduce: boolean; product?: string | null}[],
) {
  if (!saved || !sameWildzPlayerCoordinate(owner, saved.owner)) return null;
  const home = saved.places.find(place => place.home);
  if (!home || !projectWorldPoint(home.position, player.origin)) return null;
  const distance = worldDistance(player, home.position);
  const nearby = distance <= 24;
  const tasks: {id: string; label: string; position: WorldPoint; inReach: boolean}[] = [];
  if (nearby) {
    const farm = livestock.find(row => row.canProduce && row.spaceId === "wildz.space.outer.v1"
      && worldDistance(home.position, row.position) <= 24);
    if (farm) tasks.push({
      id: farm.animalId, label: farm.product === "wild-eggs" ? "Eggs" : "Milk", position: farm.position,
      inReach: worldDistance(player, farm.position) <= 4 && Math.abs(player.y - farm.position.y) <= 1.8,
    });
    const plant = plants.find(row => row.remaining > 0 && worldDistance(home.position, row.position) <= 24);
    if (plant) tasks.push({id: plant.sourceId, label: plant.label, position: plant.position, inReach: plant.canGather});
  }
  return { home, distance, nearby, tasks };
}
