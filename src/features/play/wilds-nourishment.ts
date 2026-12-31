import { NUMERIC_SPAN } from "./wilds-world-address";
import { canonicalPortableCardJson } from "./portable-card";
import { KAI_N_DAY_MICRO } from './kai-klok-moment';
import {frameShape} from "./wilds-addressed-terrain";
import {worldDistance,gridCacheKey,gridPoint,worldGridKey,type WorldPoint} from "./wilds-world-frame";
import { WILDS_FLAGSHIP_LANDMARKS } from './wilds-landmarks';
import { wildsTileInReach, WILDS_LANDMARK_BLEND_APRON, WILDS_TERRAIN_TILE_SIZE, withinWildsMajorRoute } from './wilds-terrain-authority';
import { biomeForWorldTile,wildsTerrainObstaclesForTile } from './wilds-terrain-obstacles';
import { PLAYER_BREATH_CAPACITY_MICRO } from './player-breath-energy';
import { wildsAnimalFoodSource, type WildsAnimalFoodReceipt } from './wilds-animal-ecology';
import type { WildsLivestockState } from './wilds-livestock';
import type { WildsWorldProjection } from './wilds-world-state';
import { sameWildzPlayerCoordinate } from '../../lib/receiz/wildz-player-coordinate';

/** These are finite gameplay resources, not Native proofs or authenticated ownership. */
export type WildsFoodKind = 'orchard-fruit' | 'wild-berries' | 'wild-vegetable' | 'wild-eggs' | 'wild-milk' | 'wild-meat';
export type WildsNourishmentPlant = Readonly<{
  sourceId: string;
  kind: 'fruit-tree' | 'berry-bush' | 'wild-vegetable';
  terrainTreeId?: string;
  canopyHeight?: number;
  label: string;
  foodKind: WildsFoodKind;
  position: Readonly<WorldPoint & {y:number}>;
  capacity: number;
  regrowthDays: number;
  fuelBreaths: number;
}>;
export type WildsNourishmentSourceState = Readonly<{
  schema: 'wildz.nourishment-crop.v1';
  sourceId: string;
  cropDay: number;
  harvested: number;
  lastKaiUPulse: number;
}>;
export type WildsNourishmentSources = Readonly<Record<string, WildsNourishmentSourceState>>;
/** Compact frozen portion evidence. Structural validity never grants native title. */
export type WildsClearanceFoodReceipt = Readonly<{
  schema:'wildz.clearance-food.v1';clearanceId:string;pileId:string;sourceHead:string;
  clearanceKaiUPulse:number;pickupHead:string;
}>;
export type WildsFoodItem = Readonly<{
  schema: 'wildz.food-item.v1';
  itemId: string;
  ownerReceizId: string;
  sourceId: string;
  foodKind: WildsFoodKind;
  cropDay: number;
  slot: number;
  gatheredKaiUPulse: number;
  clearance?: WildsClearanceFoodReceipt;
  consumedKaiUPulse?: number;
  consumedFuelMicroBreaths?: number;
}>;
export type WildsImportedFood = Readonly<{packageId:string;receiptId:string;foodItem:WildsFoodItem;nourishment:WildsNourishmentState}>;
export type WildsNourishmentState = Readonly<{
  schema: 'wildz.player-nourishment.v1';
  ownerReceizId: string;
  lastKaiUPulse: number;
  /** Owner's observed checkpoint; multiplayer must supply its admitted shared source map. */
  sources: WildsNourishmentSources;
  items: Readonly<Record<string, WildsFoodItem>>;
  animalFoodSources: Readonly<Record<string, WildsAnimalFoodReceipt>>;
  /** Imported source remains separate from the recipient's own crops and animals. */
  importedItems?: Readonly<Record<string, WildsImportedFood>>;
  /** Derived from admitted custody; source items remain intact for replay/history. */
  unavailableItemIds?: readonly string[];
  /** Owner-bound saved routing only: these exact items may never use local
   * consumption. This marker supplies no native source or custody authority. */
  nativeItemIds?: readonly string[];
  /** Accepted native consumption awaiting local body credit. These portions
   * cannot be eaten or packaged again; a saved ID never authorizes fuel. */
  nativePendingFuelItemIds?: readonly string[];
}>;
export const WILDS_NOURISHMENT_GATHER_REACH = 2.6;
export const WILDS_NOURISHMENT_VERTICAL_REACH = 1.8;
export const WILDS_NOURISHMENT_PACK_CAPACITY = 128;
export const WILDS_NOURISHMENT_DIGESTION_UPULSES = 120_000_000;
export const WILDS_NOURISHMENT_DIGESTION_FUEL_MICRO = Math.round(PLAYER_BREATH_CAPACITY_MICRO * .28);
const MAX_TILE = Math.ceil(NUMERIC_SPAN / WILDS_TERRAIN_TILE_SIZE);
const TILE_CACHE_CAPACITY = 256;
const tileCache = new Map<string, readonly WildsNourishmentPlant[]>();
const integer = (value: unknown, maximum = Number.MAX_SAFE_INTEGER): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= maximum;
const validOwner = (owner: unknown): owner is string => typeof owner === 'string' && owner.length > 0 && owner.length <= 512 && owner.trim() === owner;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const quantize = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
function unit(seed: number, salt: number) {
  let value = Math.imul(seed ^ salt, 0x85ebca6b);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  return (value >>> 0) / 0xffffffff;
}
function cropDayAt(plant: WildsNourishmentPlant, kaiUPulse: number) {
  return Math.floor(Number(BigInt(kaiUPulse) / KAI_N_DAY_MICRO) / plant.regrowthDays) * plant.regrowthDays;
}
function freezePlant(plant: WildsNourishmentPlant) {
  return Object.freeze({ ...plant, position: Object.freeze({ ...plant.position }) });
}

/** Stable terrain identities and dry, traversable ground determine the actual plants. */
export function wildsNourishmentPlantsForTile(tileX: number, tileZ: number,origin?:WorldPoint["origin"]): readonly WildsNourishmentPlant[] {
  if (!Number.isSafeInteger(tileX) || !Number.isSafeInteger(tileZ) || Math.abs(tileX) > MAX_TILE || Math.abs(tileZ) > MAX_TILE) return [];
  const key = gridCacheKey(tileX,tileZ,origin), cached = tileCache.get(key);
  if (cached) return cached;
  const tile=worldGridKey(tileX,tileZ,WILDS_TERRAIN_TILE_SIZE,origin);
  const biome = biomeForWorldTile(tileX, tileZ, origin && tile), plants: WildsNourishmentPlant[] = [];
  for (const tree of wildsTerrainObstaclesForTile(tileX, tileZ,origin)) {
    if (tree.kind !== 'tree') continue;
    const slot = Number(tree.id.split(':').at(-1));
    plants.push(freezePlant({ sourceId: `wildz.nourishment.v1:${tile}:fruit-tree:${slot}`, kind: 'fruit-tree', terrainTreeId: tree.id, canopyHeight: tree.shape.kind === 'cylinder' ? tree.shape.height * .76 : 2.4,
      label: 'Wild fruit', foodKind: 'orchard-fruit', position: tree.position, capacity: 3, regrowthDays: 2, fuelBreaths: 1049.46 }));
  }
  for (let slot = 0; slot < biome.ecology.bushCount; slot++) {
    const x = quantize(tileX * WILDS_TERRAIN_TILE_SIZE + 0.8 + unit(biome.seed, 0x17d4eb2d + slot * 31) * (WILDS_TERRAIN_TILE_SIZE - 1.6));
    const z = quantize(tileZ * WILDS_TERRAIN_TILE_SIZE + 0.8 + unit(biome.seed, 0x61c64e6d + slot * 43) * (WILDS_TERRAIN_TILE_SIZE - 1.6));
    const terrain = frameShape(x,z,origin);
    if (terrain.slope > .55 || !['soil', 'grass'].includes(terrain.surface) || withinWildsMajorRoute(x, z, .85)
      || WILDS_FLAGSHIP_LANDMARKS.some(landmark => Math.hypot(x - landmark.position.x, z - landmark.position.z) < landmark.radius + WILDS_LANDMARK_BLEND_APRON)
      || wildsTerrainObstaclesForTile(tileX, tileZ,origin).some(obstacle => Math.hypot(x - obstacle.position.x, z - obstacle.position.z) < obstacle.radius + .7)) continue;
    const vegetable = slot % 3 === 0;
    plants.push(freezePlant({ sourceId: `wildz.nourishment.v1:${tile}:${vegetable ? 'wild-vegetable' : 'berry-bush'}:${slot}`,
      kind: vegetable ? 'wild-vegetable' : 'berry-bush', label: vegetable ? 'Wild vegetables' : 'Wild berries',
      foodKind: vegetable ? 'wild-vegetable' : 'wild-berries', position: { x, y: terrain.elevation, z, ...(origin ? {origin} : {}) },
      capacity: vegetable ? 2 : 3, regrowthDays: 1, fuelBreaths: vegetable ? 1399.28 : 699.64 }));
  }
  const result = Object.freeze(plants.sort((a, b) => a.sourceId.localeCompare(b.sourceId)));
  tileCache.set(key, result);
  while (tileCache.size > TILE_CACHE_CAPACITY) tileCache.delete(tileCache.keys().next().value!);
  return result;
}
export function wildsNourishmentPlantById(sourceId: unknown): WildsNourishmentPlant | null {
  if (typeof sourceId !== 'string' || sourceId.length > 8280) return null;
  const match = /^wildz\.nourishment\.v1:(-?(?:0|[1-9][0-9]{0,8191})):(-?(?:0|[1-9][0-9]{0,8191})):(fruit-tree|berry-bush|wild-vegetable):([0-9])$/.exec(sourceId);
  if (!match) return null;
  const tile=gridPoint(match[1],match[2],WILDS_TERRAIN_TILE_SIZE);
  return tile ? wildsNourishmentPlantsForTile(tile.x,tile.z,tile.origin).find(plant => plant.sourceId === sourceId) ?? null : null;
}
function validSourceState(value: unknown, plant: WildsNourishmentPlant): value is WildsNourishmentSourceState {
  return record(value) && exactKeys(value, ['schema', 'sourceId', 'cropDay', 'harvested', 'lastKaiUPulse'])
    && value.schema === 'wildz.nourishment-crop.v1' && value.sourceId === plant.sourceId && integer(value.lastKaiUPulse)
    && integer(value.cropDay) && value.cropDay === cropDayAt(plant, value.lastKaiUPulse)
    && integer(value.harvested, plant.capacity);
}

/** Calendar Kai crops do not accumulate missed harvests while a player is absent. */
export function wildsNourishmentSourceAt(plant: WildsNourishmentPlant, checkpoint: WildsNourishmentSourceState | undefined, kaiUPulse: number) {
  if (!integer(kaiUPulse)) throw Error('wilds_nourishment_time_invalid');
  const cropDay = cropDayAt(plant, kaiUPulse);
  const valid = checkpoint === undefined || (validSourceState(checkpoint, plant) && checkpoint.lastKaiUPulse <= kaiUPulse);
  const harvested = valid && checkpoint?.cropDay === cropDay ? checkpoint.harvested : 0;
  const remaining = valid ? plant.capacity - harvested : 0;
  // A head is a compare-and-swap gameplay marker, never an authentication claim.
  const head = valid ? `wildz.crop.v1|${plant.sourceId}|${cropDay}|${harvested}` : '';
  return { valid, cropDay, harvested, remaining, head,
    nextRegrowthKaiUPulse: Number(BigInt(cropDay + plant.regrowthDays) * KAI_N_DAY_MICRO) };
}
// Only the untouched crop on a generated, frozen plant is constant between
// regrowth boundaries. Never retain a player's checkpoint, reach or distance.
// The actual gather action always rechecks its source at the action pulse.
const untouchedCrops = new WeakMap<WildsNourishmentPlant, {
  from: number; crop: ReturnType<typeof wildsNourishmentSourceAt>;
}>();
function visibleCrop(plant: WildsNourishmentPlant, checkpoint: WildsNourishmentSourceState | undefined, kaiUPulse: number) {
  if (checkpoint !== undefined) return wildsNourishmentSourceAt(plant, checkpoint, kaiUPulse);
  const prior = untouchedCrops.get(plant);
  if (prior && kaiUPulse >= prior.from && kaiUPulse < prior.crop.nextRegrowthKaiUPulse) return prior.crop;
  const crop = wildsNourishmentSourceAt(plant, undefined, kaiUPulse);
  untouchedCrops.set(plant, { from: kaiUPulse, crop });
  return crop;
}

export function projectWildsNourishmentPlants(input: {
  player: Readonly<WorldPoint & {y?:number}>;
  radius: number;
  kaiUPulse: number;
  sourceStates?: WildsNourishmentSources;
  spaceId?: string;
}) {
  if (!Number.isFinite(input.player.x) || !Number.isFinite(input.player.z) || !Number.isFinite(input.radius) || input.radius < 0 || !integer(input.kaiUPulse)) return [];
  if (input.spaceId && input.spaceId !== 'wildz.space.outer.v1') return [];
  const radius = Math.min(input.radius, 96), result: (WildsNourishmentPlant & ReturnType<typeof wildsNourishmentSourceAt> & { distance: number; canGather: boolean })[] = [];
  const minX = Math.floor((input.player.x - radius) / WILDS_TERRAIN_TILE_SIZE), maxX = Math.floor((input.player.x + radius) / WILDS_TERRAIN_TILE_SIZE);
  const minZ = Math.floor((input.player.z - radius) / WILDS_TERRAIN_TILE_SIZE), maxZ = Math.floor((input.player.z + radius) / WILDS_TERRAIN_TILE_SIZE);
  for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
    if (!wildsTileInReach(x, z, input.player, radius)) continue;
    for (const plant of wildsNourishmentPlantsForTile(x, z,input.player.origin)) {
      const distance = worldDistance(input.player,plant.position);
      if (distance > radius) continue;
      const crop = visibleCrop(plant, input.sourceStates?.[plant.sourceId], input.kaiUPulse);
      const verticalReach = input.player.y === undefined || (Number.isFinite(input.player.y) && Math.abs(input.player.y - plant.position.y) <= WILDS_NOURISHMENT_VERTICAL_REACH);
      result.push({ ...plant, ...crop, distance, canGather: crop.remaining > 0 && distance <= WILDS_NOURISHMENT_GATHER_REACH && verticalReach });
    }
  }
  return result.sort((a, b) => a.distance - b.distance || a.sourceId.localeCompare(b.sourceId));
}
export function createWildsNourishmentState(ownerReceizId: string): WildsNourishmentState {
  if (!validOwner(ownerReceizId)) throw Error('wilds_nourishment_owner_invalid');
  return { schema: 'wildz.player-nourishment.v1', ownerReceizId, lastKaiUPulse: 0, sources: {}, items: {}, animalFoodSources: {} };
}
function foodItemId(owner: string, sourceId: string, cropDay: number, slot: number) {
  return `wildz.food.v1|${encodeURIComponent(owner)}|${sourceId}|${cropDay}|${slot}`;
}
export function createWildsClearanceFoodItem(input:Readonly<{ownerReceizId:string;clearanceId:string;pileId:string;sourceId:string;sourceHead:string;cropDay:number;slot:number;clearanceKaiUPulse:number;kaiUPulse:number;pickupHead:string}>):WildsFoodItem {
  const plant=wildsNourishmentPlantById(input.sourceId),parts=input.sourceHead.split('|'),harvested=Number(parts.at(-1));
  if(!plant||!validOwner(input.ownerReceizId)||!integer(input.kaiUPulse)||!integer(input.clearanceKaiUPulse,input.kaiUPulse)
    ||!/^wildz:clearance:[a-f0-9]{64}$/.test(input.clearanceId)||!/^wildz:clearance-pile:[a-f0-9]{64}$/.test(input.pileId)
    ||!/^sha256:[a-f0-9]{64}$/.test(input.pickupHead)||!integer(input.slot,plant.capacity)||input.slot<1
    ||input.cropDay!==cropDayAt(plant,input.clearanceKaiUPulse)||!integer(harvested,plant.capacity)||input.slot<=harvested
    ||input.sourceHead!==`wildz.crop.v1|${plant.sourceId}|${input.cropDay}|${harvested}`)throw Error('wilds_clearance_food_source_invalid');
  return {schema:'wildz.food-item.v1',itemId:`wildz.food.clearance.v1|${encodeURIComponent(input.ownerReceizId)}|${input.pileId}|${input.slot}`,
    ownerReceizId:input.ownerReceizId,sourceId:plant.sourceId,foodKind:plant.foodKind,cropDay:input.cropDay,slot:input.slot,gatheredKaiUPulse:input.kaiUPulse,
    clearance:{schema:'wildz.clearance-food.v1',clearanceId:input.clearanceId,pileId:input.pileId,sourceHead:input.sourceHead,clearanceKaiUPulse:input.clearanceKaiUPulse,pickupHead:input.pickupHead}};
}
function validItem(value: unknown, owner: string, sources: WildsNourishmentSources, lastKaiUPulse: number, animalSources: Readonly<Record<string, WildsAnimalFoodReceipt>> = {}, importedItems: Readonly<Record<string, WildsImportedFood>> = {}, plants?: ReadonlyMap<string, WildsNourishmentPlant>): value is WildsFoodItem {
  if (record(value) && typeof value.itemId === "string" && importedItems[value.itemId]) {
    const imported=importedItems[value.itemId]!;
    if (!validImportedFood(imported)) return false;
    const {consumedKaiUPulse,consumedFuelMicroBreaths,...sourceItem}=value;
    if(canonicalPortableCardJson(sourceItem)!==canonicalPortableCardJson(imported.foodItem))return false;
    return validItem(value,imported.foodItem.ownerReceizId,imported.nourishment.sources,lastKaiUPulse,imported.nourishment.animalFoodSources);
  }
  if (!record(value) || !exactKeys(value, ['schema', 'itemId', 'ownerReceizId', 'sourceId', 'foodKind', 'cropDay', 'slot', 'gatheredKaiUPulse', ...(value.clearance===undefined?[]:['clearance']), ...(value.consumedKaiUPulse === undefined ? [] : ['consumedKaiUPulse']), ...(value.consumedFuelMicroBreaths === undefined ? [] : ['consumedFuelMicroBreaths'])])) return false;
  if(value.clearance!==undefined){
    try{
      const item=value as unknown as WildsFoodItem,receipt=item.clearance!;
      const expected=createWildsClearanceFoodItem({ownerReceizId:owner,sourceId:item.sourceId,cropDay:item.cropDay,slot:item.slot,kaiUPulse:item.gatheredKaiUPulse,...receipt});
      const {consumedKaiUPulse,consumedFuelMicroBreaths,...unspent}=item,plant=wildsNourishmentPlantById(item.sourceId)!;
      return canonicalPortableCardJson(unspent)===canonicalPortableCardJson(expected)&&integer(item.gatheredKaiUPulse,lastKaiUPulse)
        &&(consumedKaiUPulse===undefined||integer(consumedKaiUPulse,lastKaiUPulse)&&consumedKaiUPulse>=item.gatheredKaiUPulse)
        &&(consumedFuelMicroBreaths===undefined||consumedKaiUPulse!==undefined&&integer(consumedFuelMicroBreaths,Math.round(plant.fuelBreaths*1_000_000)));
    }catch{return false;}
  }
  const plant = (typeof value.sourceId === "string" ? plants?.get(value.sourceId) : undefined) ?? wildsNourishmentPlantById(value.sourceId);
  const animalReceipt = typeof value.sourceId === 'string' ? animalSources[value.sourceId] : undefined;
  const animalFood = animalReceipt ? wildsAnimalFoodSource(animalReceipt) : null;
  const food = plant ?? animalFood;
  if (!food || value.schema !== 'wildz.food-item.v1' || value.ownerReceizId !== owner || value.foodKind !== food.foodKind
    || !integer(value.gatheredKaiUPulse, lastKaiUPulse) || !integer(value.cropDay)
    || !integer(value.slot, plant?.capacity ?? 1) || value.slot < 1 || value.itemId !== foodItemId(owner, String(value.sourceId), value.cropDay, value.slot)
    || (value.consumedFuelMicroBreaths !== undefined && (value.consumedKaiUPulse === undefined || !integer(value.consumedFuelMicroBreaths, Math.round(food.fuelBreaths * 1_000_000))))
    || (value.consumedKaiUPulse !== undefined && (!integer(value.consumedKaiUPulse, lastKaiUPulse) || value.consumedKaiUPulse < value.gatheredKaiUPulse))) return false;
  if (animalFood && animalReceipt) return value.cropDay === animalReceipt.cycle && value.gatheredKaiUPulse === animalReceipt.kaiUPulse;
  if (!plant || value.cropDay !== cropDayAt(plant, value.gatheredKaiUPulse)) return false;
  const source = sources[plant.sourceId];
  return Boolean(source && source.lastKaiUPulse >= value.gatheredKaiUPulse && source.cropDay >= value.cropDay
    && (source.cropDay > value.cropDay || source.harvested >= value.slot));
}

function validImportedFood(value:unknown):value is WildsImportedFood {
  if(!record(value) || !exactKeys(value,["packageId","receiptId","foodItem","nourishment"]) || typeof value.packageId!=="string" || !value.packageId
    || typeof value.receiptId!=="string" || !value.receiptId || !record(value.foodItem) || !record(value.nourishment)
    || value.nourishment.importedItems!==undefined || typeof value.foodItem.ownerReceizId!=="string")return false;
  const source=restoreWildsNourishmentState(value.nourishment,value.foodItem.ownerReceizId);
  return Boolean(source && value.foodItem.consumedKaiUPulse===undefined && source.items[String(value.foodItem.itemId)]
    && canonicalPortableCardJson(source)===canonicalPortableCardJson(value.nourishment)
    && canonicalPortableCardJson(source.items[String(value.foodItem.itemId)])===canonicalPortableCardJson(value.foodItem));
}

/** Restores local evidence structurally; it provides no Native admission or cross-player authenticity. */
export function restoreWildsNourishmentState(value: unknown, ownerReceizId: string | undefined): WildsNourishmentState | undefined {
  if (!validOwner(ownerReceizId) || !record(value) || !exactKeys(value, ['schema', 'ownerReceizId', 'lastKaiUPulse', 'sources', 'items', ...(value.animalFoodSources === undefined ? [] : ['animalFoodSources']), ...(value.importedItems === undefined ? [] : ['importedItems']), ...(value.unavailableItemIds===undefined?[]:['unavailableItemIds']), ...(value.nativeItemIds===undefined?[]:['nativeItemIds']), ...(value.nativePendingFuelItemIds===undefined?[]:['nativePendingFuelItemIds'])])
    || value.schema !== 'wildz.player-nourishment.v1' || value.ownerReceizId !== ownerReceizId || !integer(value.lastKaiUPulse) || !record(value.sources) || !record(value.items)
    || value.nativeItemIds !== undefined && !Array.isArray(value.nativeItemIds)
    || value.nativePendingFuelItemIds !== undefined && !Array.isArray(value.nativePendingFuelItemIds)) return undefined;
  const sources: Record<string, WildsNourishmentSourceState> = {}, items: Record<string, WildsFoodItem> = {};
  const animalFoodSources: Record<string, WildsAnimalFoodReceipt> = {};
  const importedItems: Record<string, WildsImportedFood> = {};
  if (record(value.importedItems)) for (const [key,entry] of Object.entries(value.importedItems)) {
    if(validImportedFood(entry) && key===entry.foodItem.itemId && entry.foodItem.gatheredKaiUPulse<=value.lastKaiUPulse)importedItems[key]=entry;
  }
  if (record(value.animalFoodSources)) for (const [key, receipt] of Object.entries(value.animalFoodSources)) {
    if (record(receipt) && exactKeys(receipt, ['sourceId', 'animalId', 'action', 'cycle', 'kaiUPulse']) && key === receipt.sourceId
      && integer(receipt.kaiUPulse, value.lastKaiUPulse) && wildsAnimalFoodSource(receipt as WildsAnimalFoodReceipt)) animalFoodSources[key] = { ...receipt } as WildsAnimalFoodReceipt;
  }
  // Reuse this restore's canonical terrain lookups for all items from
  // the same crop. Do not retain player sources between restores.
  const plants = new Map<string, WildsNourishmentPlant>();
  for (const [key, source] of Object.entries(value.sources)) {
    const plant = wildsNourishmentPlantById(key);
    if (plant && validSourceState(source, plant) && source.lastKaiUPulse <= value.lastKaiUPulse) {
      sources[key] = { ...source };
      plants.set(key, plant);
    }
  }
  for (const [key, item] of Object.entries(value.items)) {
    if (validItem(item, ownerReceizId, sources, value.lastKaiUPulse, animalFoodSources, importedItems, plants) && key === item.itemId) items[key] = { ...item };
  }
  const unavailableItemIds=Array.isArray(value.unavailableItemIds)?[...new Set(value.unavailableItemIds.filter((id):id is string=>typeof id==='string' && Boolean(items[id])))].sort():[];
  const nativeItemIds=Array.isArray(value.nativeItemIds)?[...new Set(value.nativeItemIds.filter((id):id is string=>typeof id==='string' && Boolean(items[id])))].sort():[];
  const nativePendingFuelItemIds=Array.isArray(value.nativePendingFuelItemIds)?[...new Set(value.nativePendingFuelItemIds.filter((id):id is string=>typeof id==='string' && nativeItemIds.includes(id) && Boolean(items[id]) && items[id].consumedKaiUPulse===undefined))].sort():[];
  return { schema: 'wildz.player-nourishment.v1', ownerReceizId, lastKaiUPulse: value.lastKaiUPulse, sources, items, animalFoodSources, ...(value.importedItems===undefined?{}:{importedItems}),...(value.unavailableItemIds===undefined?{}:{unavailableItemIds}),...(value.nativeItemIds===undefined?{}:{nativeItemIds}),...(value.nativePendingFuelItemIds===undefined?{}:{nativePendingFuelItemIds}) };
}
export type WildsNourishmentRejection = 'owner-mismatch' | 'stale-time' | 'unknown-source' | 'invalid-source' | 'out-of-reach' | 'wrong-space' | 'stale-source' | 'depleted' | 'pack-full' | 'already-gathered' | 'missing-item' | 'already-consumed' | 'fuel-full' | 'digesting';
function reject(state: WildsNourishmentState, reason: WildsNourishmentRejection) {
  return { ok: false as const, state, reason };
}

/**
 * An adapter may supply an admitted shared-world source map. It must atomically
 * admit sourceState against previousSourceHead before crediting returned food.
 * Without that adapter this is explicitly an owner-local gameplay checkpoint.
 */
export function gatherWildsNourishment(input: {
  state: WildsNourishmentState;
  ownerReceizId: string;
  sourceId: string;
  expectedSourceHead: string;
  kaiUPulse: number;
  player: Readonly<WorldPoint & {y:number}>;
  spaceId: string;
  sourceStates?: WildsNourishmentSources;
}) {
  const { state } = input;
  if (!validOwner(input.ownerReceizId) || state.ownerReceizId !== input.ownerReceizId) return reject(state, 'owner-mismatch');
  if (!integer(input.kaiUPulse) || input.kaiUPulse < state.lastKaiUPulse) return reject(state, 'stale-time');
  const plant = wildsNourishmentPlantById(input.sourceId);
  if (!plant) return reject(state, 'unknown-source');
  if (input.spaceId !== 'wildz.space.outer.v1') return reject(state, 'wrong-space');
  if (![input.player.x, input.player.y, input.player.z].every(Number.isFinite)
    || worldDistance(input.player,plant.position) > WILDS_NOURISHMENT_GATHER_REACH
    || Math.abs(input.player.y - plant.position.y) > WILDS_NOURISHMENT_VERTICAL_REACH) return reject(state, 'out-of-reach');
  const crop = wildsNourishmentSourceAt(plant, (input.sourceStates ?? state.sources)[plant.sourceId], input.kaiUPulse);
  if (!crop.valid) return reject(state, 'invalid-source');
  if (input.expectedSourceHead !== crop.head) return reject(state, 'stale-source');
  if (!crop.remaining) return reject(state, 'depleted');
  if (availableWildsFood(state).length >= WILDS_NOURISHMENT_PACK_CAPACITY) return reject(state, 'pack-full');
  const slot = crop.harvested + 1, itemId = foodItemId(input.ownerReceizId, plant.sourceId, crop.cropDay, slot);
  if (state.items[itemId]) return reject(state, 'already-gathered');
  const sourceState: WildsNourishmentSourceState = { schema: 'wildz.nourishment-crop.v1', sourceId: plant.sourceId,
    cropDay: crop.cropDay, harvested: slot, lastKaiUPulse: input.kaiUPulse };
  const item: WildsFoodItem = { schema: 'wildz.food-item.v1', itemId, ownerReceizId: input.ownerReceizId,
    sourceId: plant.sourceId, foodKind: plant.foodKind, cropDay: crop.cropDay, slot, gatheredKaiUPulse: input.kaiUPulse };
  return { ok: true as const, reason: undefined, plant, item, sourceState, previousSourceHead: crop.head,
    state: { ...state, lastKaiUPulse: input.kaiUPulse, sources: { ...state.sources, [plant.sourceId]: sourceState }, items: { ...state.items, [itemId]: item } } };
}
export function consumeWildsNourishment(input: { state: WildsNourishmentState; ownerReceizId: string; itemId: string; kaiUPulse: number; reserveMicroBreaths: number; fuelMicroBreathLimit?: number }) {
  const { state } = input;
  if (!validOwner(input.ownerReceizId) || state.ownerReceizId !== input.ownerReceizId) return reject(state, 'owner-mismatch');
  if (!integer(input.kaiUPulse) || input.kaiUPulse < state.lastKaiUPulse) return reject(state, 'stale-time');
  const item = state.items[input.itemId];
  if (!item || state.unavailableItemIds?.includes(input.itemId) || !validItem(item, input.ownerReceizId, state.sources, state.lastKaiUPulse, state.animalFoodSources, state.importedItems)) return reject(state, 'missing-item');
  if (item.consumedKaiUPulse !== undefined) return reject(state, 'already-consumed');
  const plant = describeWildsFoodItem(item, state)!;
  if (!integer(input.reserveMicroBreaths, PLAYER_BREATH_CAPACITY_MICRO) || input.fuelMicroBreathLimit!==undefined && !integer(input.fuelMicroBreathLimit, PLAYER_BREATH_CAPACITY_MICRO)) return reject(state, 'invalid-source');
  const amount = Math.min(PLAYER_BREATH_CAPACITY_MICRO - input.reserveMicroBreaths, Math.round(plant.fuelBreaths * 1_000_000), input.fuelMicroBreathLimit ?? PLAYER_BREATH_CAPACITY_MICRO);
  if (!amount) return reject(state, 'fuel-full');
  if (wildsNourishmentDigestionAt(state, input.kaiUPulse).consumedFuelMicroBreaths + amount > WILDS_NOURISHMENT_DIGESTION_FUEL_MICRO) return reject(state, 'digesting');
  return { ok: true as const, reason: undefined, item, plant, fuelBreaths: amount / 1_000_000,
    state: { ...state, lastKaiUPulse: input.kaiUPulse, items: { ...state.items, [item.itemId]: { ...item, consumedKaiUPulse: input.kaiUPulse, consumedFuelMicroBreaths: amount } } } };
}

export function describeWildsFoodItem(item: WildsFoodItem, state: WildsNourishmentState) {
  const evidence=state.importedItems?.[item.itemId]?.nourishment ?? state;
  return wildsNourishmentPlantById(item.sourceId) ?? (evidence.animalFoodSources[item.sourceId] ? wildsAnimalFoodSource(evidence.animalFoodSources[item.sourceId]) : null);
}
export function wildsNourishmentDigestionAt(state: WildsNourishmentState | undefined, kaiUPulse: number) {
  const recent = state && integer(kaiUPulse) ? Object.values(state.items).filter(item => item.consumedKaiUPulse !== undefined
    && item.consumedKaiUPulse <= kaiUPulse && item.consumedKaiUPulse > kaiUPulse - WILDS_NOURISHMENT_DIGESTION_UPULSES) : [];
  const consumedFuelMicroBreaths = recent.reduce((sum, item) => sum + (item.consumedFuelMicroBreaths
    ?? Math.round((describeWildsFoodItem(item, state!)?.fuelBreaths ?? 0) * 1_000_000)), 0);
  return { consumedFuelMicroBreaths, fullnessPercent: Math.min(100, consumedFuelMicroBreaths / WILDS_NOURISHMENT_DIGESTION_FUEL_MICRO * 100),
    remainingFuelMicroBreaths: Math.max(0, WILDS_NOURISHMENT_DIGESTION_FUEL_MICRO - consumedFuelMicroBreaths),
    nextDigestionKaiUPulse: recent.length ? Math.min(...recent.map(item => item.consumedKaiUPulse!)) + WILDS_NOURISHMENT_DIGESTION_UPULSES : null };
}

/** Only call after the finite animal reducer succeeds; this handoff is gameplay evidence. */
export function creditWildsAnimalFood(state: WildsNourishmentState, receipt: WildsAnimalFoodReceipt) {
  const food = wildsAnimalFoodSource(receipt);
  if (!food || receipt.kaiUPulse < state.lastKaiUPulse) return reject(state, 'invalid-source');
  const itemId = foodItemId(state.ownerReceizId, receipt.sourceId, receipt.cycle, 1);
  if (state.items[itemId] || state.animalFoodSources[receipt.sourceId]) return reject(state, 'already-gathered');
  if (availableWildsFood(state).length >= WILDS_NOURISHMENT_PACK_CAPACITY) return reject(state, 'pack-full');
  const item: WildsFoodItem = { schema: 'wildz.food-item.v1', itemId, ownerReceizId: state.ownerReceizId, sourceId: receipt.sourceId,
    foodKind: food.foodKind, cropDay: receipt.cycle, slot: 1, gatheredKaiUPulse: receipt.kaiUPulse };
  return { ok: true as const, reason: undefined, item,
    state: { ...state, lastKaiUPulse: receipt.kaiUPulse, animalFoodSources: { ...state.animalFoodSources, [receipt.sourceId]: receipt }, items: { ...state.items, [itemId]: item } } };
}
/** A food save must retain the corresponding finite hunt or husbandry source checkpoint. */
export function retainWildsAnimalFoodSources(state: WildsNourishmentState | undefined, livestock: WildsLivestockState | undefined) {
  if (!state) return undefined;
  const animalFoodSources = Object.fromEntries(Object.entries(state.animalFoodSources).filter(([, receipt]) => {
    const source = livestock?.ownerReceizId === state.ownerReceizId ? livestock.animals[receipt.animalId] : undefined;
    if (!source) return false;
    if (receipt.action === 'hunt') return source.status === 'hunted' && source.settledKaiUPulse === receipt.kaiUPulse;
    return source.status === 'captured' && source.capturedKaiUPulse! + Number(KAI_N_DAY_MICRO) <= receipt.kaiUPulse
      && source.lastProductDay !== null && receipt.cycle <= source.lastProductDay && receipt.cycle === Number(BigInt(receipt.kaiUPulse) / KAI_N_DAY_MICRO);
  }));
  const items = Object.fromEntries(Object.entries(state.items).filter(([, item]) => Boolean(state.importedItems?.[item.itemId]) || !item.sourceId.startsWith('wildz.animal-food.v1|') || animalFoodSources[item.sourceId]));
  return { ...state, animalFoodSources, items };
}
export function availableWildsFood(state: WildsNourishmentState | undefined) {
  const excluded=new Set([...(state?.unavailableItemIds??[]),...(state?.nativePendingFuelItemIds??[])]);
  return state ? Object.values(state.items).filter(item => item.consumedKaiUPulse === undefined && !excluded.has(item.itemId))
    .sort((a, b) => a.gatheredKaiUPulse - b.gatheredKaiUPulse || a.itemId.localeCompare(b.itemId)) : [];
}

/** Call only after the authenticated package-use response has admitted custody.
 * Restoring this checkpoint preserves evidence; it does not regrant native title. */
export function creditWildsImportedPackageFood(state:WildsNourishmentState,members:readonly unknown[],receipt:{packageId:string;receiptId:string},kaiUPulse:number):WildsNourishmentState {
  if(!integer(kaiUPulse) || kaiUPulse<state.lastKaiUPulse || !receipt.packageId || !receipt.receiptId)throw Error("wilds_imported_food_admission_invalid");
  const items={...state.items},importedItems={...state.importedItems};
  for(const value of members){
    if(!record(value) || value.kind!=="food")continue;
    const source={packageId:receipt.packageId,receiptId:receipt.receiptId,foodItem:value.foodItem,nourishment:value.nourishment};
    if(!validImportedFood(source) || source.foodItem.gatheredKaiUPulse>kaiUPulse || value.id!==source.foodItem.itemId)throw Error("wilds_imported_food_source_invalid");
    const id=source.foodItem.itemId;
    if(items[id]) {
      const {consumedKaiUPulse,consumedFuelMicroBreaths,...original}=items[id]!;
      if(canonicalPortableCardJson(original)!==canonicalPortableCardJson(source.foodItem))throw Error("wilds_imported_food_replay_invalid");
      continue;
    }
    if(availableWildsFood({...state,items}).length>=WILDS_NOURISHMENT_PACK_CAPACITY)throw Error("wilds_imported_food_pack_full");
    items[id]=JSON.parse(canonicalPortableCardJson(source.foodItem)) as WildsFoodItem;
    importedItems[id]=JSON.parse(canonicalPortableCardJson(source)) as WildsImportedFood;
  }
  return {...state,lastKaiUPulse:kaiUPulse,items,importedItems};
}

/** Keeps finite gather evidence while packed, spent or foreign-custody food
 * occupies no carried-food capacity. This projection grants no new title. */
export function reconcileWildsNourishmentCustody(state:WildsNourishmentState|undefined,world:WildsWorldProjection|null|undefined,ownerReceizId:string):WildsNourishmentState|undefined {
  if(!state || !world || state.ownerReceizId!==ownerReceizId)return state;
  const unavailableItemIds=Object.keys(state.items).filter(id=>{
    const custody=world.foodCustody?.[id];
    return Boolean(world.reservedFoodItems?.[id] || world.consumedFoodItems?.[id] || custody && custody.ownerReceizId!==ownerReceizId && !sameWildzPlayerCoordinate(custody.ownerReceizId,ownerReceizId));
  }).sort();
  if(canonicalPortableCardJson(unavailableItemIds)===canonicalPortableCardJson(state.unavailableItemIds??[]))return state;
  return {...state,unavailableItemIds};
}

/** Call after accepting an authenticated source snapshot. A successful unpack
 * can outlive a lost client response; its preserved members allow later credit. */
export function recoverWildsUnpackedPackageFood(state:WildsNourishmentState,world:WildsWorldProjection,kaiUPulse:number):WildsNourishmentState {
  let result=reconcileWildsNourishmentCustody(state,world,state.ownerReceizId)!;
  for(const packageRecord of Object.values(world.resourcePackages??{})) {
    if(packageRecord.status!=="unpacked" || !packageRecord.receiptId || !packageRecord.subjectId || !packageRecord.subjectHead
      || !sameWildzPlayerCoordinate(packageRecord.ownerReceizId,state.ownerReceizId))continue;
    for(const member of packageRecord.package.members){
      if(member.kind!=="food" || result.items[member.id] || world.reservedFoodItems?.[member.id] || world.consumedFoodItems?.[member.id]
        || world.foodCustody?.[member.id]?.receiptId!==packageRecord.receiptId || availableWildsFood(result).length>=WILDS_NOURISHMENT_PACK_CAPACITY)continue;
      result=creditWildsImportedPackageFood(result,[member],{packageId:packageRecord.package.packageId,receiptId:packageRecord.receiptId},Math.max(kaiUPulse,result.lastKaiUPulse,member.foodItem.gatheredKaiUPulse));
    }
  }
  return result;
}

/** Imported provenance and its consumption survive competing owner saves.
 * The preferred checkpoint continues to supply the owner's crop/animal state. */
export function mergeWildsImportedNourishment(preferred:WildsNourishmentState|undefined,other:WildsNourishmentState|undefined):WildsNourishmentState|undefined {
  if(!preferred || !other)return preferred??other;
  if(preferred.ownerReceizId!==other.ownerReceizId)return preferred;
  const items={...preferred.items},importedItems={...other.importedItems,...preferred.importedItems};
  for(const [id,source] of Object.entries(importedItems)){
    const current=items[id],alternate=other.items[id];
    if(!current && alternate)items[id]=alternate;
    else if(current && alternate?.consumedKaiUPulse!==undefined){
      const original=(item:WildsFoodItem)=>{const value={...item};delete value.consumedKaiUPulse;delete value.consumedFuelMicroBreaths;return value;};
      if(canonicalPortableCardJson(original(current))===canonicalPortableCardJson(source.foodItem) && canonicalPortableCardJson(original(alternate))===canonicalPortableCardJson(source.foodItem)
        && (current.consumedKaiUPulse===undefined || alternate.consumedKaiUPulse>current.consumedKaiUPulse))items[id]=alternate;
    }
  }
  const nativeItemIds=[...new Set([...(preferred.nativeItemIds??[]),...(other.nativeItemIds??[])])].filter(id=>Boolean(items[id])).sort();
  let nativeConsumptionChanged=false;
  for(const id of nativeItemIds){
    const current=items[id],alternate=other.items[id];
    if(!current || alternate?.consumedKaiUPulse===undefined)continue;
    const original=(item:WildsFoodItem)=>{const value={...item};delete value.consumedKaiUPulse;delete value.consumedFuelMicroBreaths;return value;};
    if(canonicalPortableCardJson(original(current))===canonicalPortableCardJson(original(alternate))
      && (current.consumedKaiUPulse===undefined || alternate.consumedKaiUPulse>current.consumedKaiUPulse)){
      items[id]=alternate;nativeConsumptionChanged=true;
    }
  }
  const nativeClassification=nativeItemIds.length || preferred.nativeItemIds!==undefined || other.nativeItemIds!==undefined ? {nativeItemIds}:{};
  const nativePendingFuelItemIds=[...new Set([...(preferred.nativePendingFuelItemIds??[]),...(other.nativePendingFuelItemIds??[])])].filter(id=>nativeItemIds.includes(id) && Boolean(items[id]) && items[id].consumedKaiUPulse===undefined).sort();
  const nativePending=nativePendingFuelItemIds.length || preferred.nativePendingFuelItemIds!==undefined || other.nativePendingFuelItemIds!==undefined ? {nativePendingFuelItemIds}:{};
  if(!Object.keys(importedItems).length)return !nativeConsumptionChanged && canonicalPortableCardJson(nativeItemIds)===canonicalPortableCardJson(preferred.nativeItemIds??[]) && canonicalPortableCardJson(nativePendingFuelItemIds)===canonicalPortableCardJson(preferred.nativePendingFuelItemIds??[]) ? preferred : {...preferred,lastKaiUPulse:nativeConsumptionChanged?Math.max(preferred.lastKaiUPulse,other.lastKaiUPulse):preferred.lastKaiUPulse,items,...nativeClassification,...nativePending};
  return {...preferred,lastKaiUPulse:Math.max(preferred.lastKaiUPulse,other.lastKaiUPulse),items,importedItems,
    unavailableItemIds:[...new Set([...(preferred.unavailableItemIds??[]),...(other.unavailableItemIds??[])])].sort(),...nativeClassification,...nativePending};
}
