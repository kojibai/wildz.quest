import type {WildzMarketListingViewV128} from './wildz-market-service-v128';
import type {WildzMarketOwnedCard} from '../../lib/receiz/wildz-market-collection';
import type {CreatureRarity} from '../play/creature-catalog';
import {sameWildzPlayerCoordinate} from '../../lib/receiz/wildz-player-coordinate';

export type WildzMarketCategory = 'all' | 'creatures' | 'resources';
export type WildzMarketRarity = 'all' | CreatureRarity;
export type WildzMarketSort = 'featured' | 'price-low' | 'price-high' | 'name' | 'rarity-high' | 'rarity-low';
export type WildzMarketDiscovery = Readonly<{
 shop?:string;query:string;category:WildzMarketCategory;sort:WildzMarketSort;maxPriceUsdCents:string|null;availableOnly:boolean;rarity?:WildzMarketRarity;
}>;
export const initialMarketDiscovery:WildzMarketDiscovery={query:'',category:'all',sort:'featured',maxPriceUsdCents:null,availableOnly:false,rarity:'all'};
const creatureRarities=['trail','uncommon','rare','mythic','eternal'] as const;
export const wildzMarketRarityOptions=['all',...creatureRarities] as const;

// Rarity is a separate word in the search string. An unrelated term can
// never match that word, so it needs neither seller lookup nor card metadata.
const searchesRarity=(words:string[])=>words.some(word=>creatureRarities.some(rarity=>rarity.includes(word)));
// Plain ASCII needs no decomposition. Keep locale-sensitive I (e.g.
// Turkish) and all other scripts on the original normalization path.
const searchable=(value:string)=>/^[\x20-\x48\x4a-\x7e]*$/.test(value)?value.toLowerCase():value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();

/** Collection admission verifies embedded cards. Require that same sealed asset,
 * rather than accepting a loose rarity field on the public gallery row. */
export function wildzMarketCardRarity(card:WildzMarketOwnedCard|undefined):CreatureRarity|null{
 const asset=card?.asset;
 if(!asset||asset.id!==card.assetId||asset.manifest?.assetId!==card.assetId||asset.proof?.digest!==card.proofDigest)return null;
 if(!(asset.manifest.schema==='receiz.wilds_card_manifest.v1'&&asset.proof.kind==='receiz.wilds_local_seal.v1')
  &&!(asset.manifest.schema==='receiz.wilds_living_card_manifest.v2'&&asset.proof.kind==='receiz.wilds_living_seal.v2'))return null;
 const rarity=asset.manifest.rarity;
 return creatureRarities.includes(rarity)?rarity:null;
}

export function wildzMarketListingRarity(listing:WildzMarketListingViewV128,collection:readonly WildzMarketOwnedCard[]=[]):CreatureRarity|null{
 if(listing.kind!=='creature'||listing.asset.kind!=='creature')return null;
 const assetId=listing.asset.assetId;
 return wildzMarketCardRarity(collection.find(card=>card.assetId===assetId&&sameWildzPlayerCoordinate(card.ownerHandle,listing.sellerHandle)));
}

/** Unknown creature rarity and resources follow known rarities in both directions. */
export function compareWildzMarketRarity(first:CreatureRarity|null,second:CreatureRarity|null,sort:'rarity-high'|'rarity-low'){
 if(first===null)return second===null?0:1;
 if(second===null)return -1;
 const comparison=wildzMarketRarityOptions.indexOf(first)-wildzMarketRarityOptions.indexOf(second);
 return sort==='rarity-high'?-comparison:comparison;
}

/** Index the current display snapshot once. Preserve first matching seller
 * order even when an asset has claims from more than one owner. */
export function indexWildzListingCards(collection:readonly WildzMarketOwnedCard[]){
 const byId=new Map<string,WildzMarketOwnedCard[]>();
 for(const card of collection){
  const group=byId.get(card.assetId);
  if(group)group.push(card);else byId.set(card.assetId,[card]);
 }
 const listingCard=(listing:WildzMarketListingViewV128)=>listing.asset.kind==='creature'
  ?byId.get(listing.asset.assetId)?.find(card=>sameWildzPlayerCoordinate(card.ownerHandle,listing.sellerHandle))
  :undefined;
 // Reuse the same buckets for refreshed artwork, but require the exact
 // revision and owner even if a listing for this asset has changed hands.
 function revision(card:WildzMarketOwnedCard,keyFor:(card:WildzMarketOwnedCard)=>string){
  const group=byId.get(card.assetId);
  if(!group)return;
  const key=keyFor(card);
  return group.find(current=>keyFor(current)===key);
 }
 return Object.assign(listingCard,{revision});
}

/** Display selection only. Availability and every transaction remain service-owned. */
export function discoverWildzMarketListings(listings:readonly WildzMarketListingViewV128[],selection:WildzMarketDiscovery,collection:readonly WildzMarketOwnedCard[]=[],resolveRarity=wildzMarketCardRarity,lookup?:ReturnType<typeof indexWildzListingCards>):readonly WildzMarketListingViewV128[]{
 const words=searchable(selection.query.trim()).split(/\s+/).filter(Boolean);
 const maximum=selection.maxPriceUsdCents&&/^[0-9]+$/.test(selection.maxPriceUsdCents)?BigInt(selection.maxPriceUsdCents):null;
 const selectedRarity=selection.rarity??'all',rarities=new Map<WildzMarketListingViewV128,CreatureRarity|null>();
 const sortByRarity=selection.sort==='rarity-high'||selection.sort==='rarity-low';
 const needsRarity=sortByRarity||selectedRarity!=='all'||searchesRarity(words);
 const sortByPrice=selection.sort==='price-high'||selection.sort==='price-low';
 let canonicalPrices=true;
 const matches=listings.filter(listing=>{
  if(listing.status!=='active')return false;
  if(selection.shop && !sameWildzPlayerCoordinate(listing.sellerHandle,selection.shop))return false;
  if(selection.category==='creatures'&&listing.kind!=='creature'||selection.category==='resources'&&listing.kind==='creature')return false;
  if(selection.availableOnly&&!listing.canBuy)return false;
  if(maximum!==null && BigInt(listing.priceUsdCents)>maximum)return false;
  if(sortByPrice && canonicalPrices && !/^(0|[1-9][0-9]*)$/.test(listing.priceUsdCents))canonicalPrices=false;
  if(!needsRarity && !words.length)return true;
  let rarity:CreatureRarity|null=null;
  if(needsRarity && listing.asset.kind==='creature'){
   lookup??=indexWildzListingCards(collection);
   rarity=resolveRarity(lookup(listing));
  }
  if(selectedRarity!=='all'&&rarity!==selectedRarity)return false;
  if(sortByRarity)rarities.set(listing,rarity);
  if(!words.length)return true;
  const haystack=searchable(`${listing.title} ${listing.sellerHandle} ${listing.kind==='creature'?'creature':'resources package'} ${rarity??''}`);
  return words.every(word=>haystack.includes(word));
 });
 if(selection.sort==='featured')return matches;
 return matches.sort((a,b)=>{
  if(selection.sort==='rarity-high'||selection.sort==='rarity-low')return compareWildzMarketRarity(rarities.get(a)??null,rarities.get(b)??null,selection.sort)
   ||a.title.localeCompare(b.title)||a.listingId.localeCompare(b.listingId);
  if(selection.sort==='name')return a.title.localeCompare(b.title);
  // Canonical unsigned cents sort exactly by digit count then lexical
  // order, including values beyond Number precision. Keep legacy inputs exact.
  const x=a.priceUsdCents,y=b.priceUsdCents;
  const first=canonicalPrices?x:BigInt(x),second=canonicalPrices?y:BigInt(y);
  const comparison=(canonicalPrices && x.length-y.length) || (first<second?-1:first>second?1:0);
  return selection.sort==='price-high'?-comparison:comparison;
 });
}

export function discoverWildzOwnedCards(cards:readonly WildzMarketOwnedCard[],listings:readonly WildzMarketListingViewV128[],selection:WildzMarketDiscovery,resolveRarity=wildzMarketCardRarity){
 if(selection.shop||selection.category==='resources'||selection.availableOnly||selection.maxPriceUsdCents)return [];
 const listed=new Set<string>();
 for(const l of listings)if((l.status==='active'||l.status==='reserved')&&l.asset.kind==='creature')listed.add(l.asset.assetId);
 const words=searchable(selection.query.trim()).split(/\s+/).filter(Boolean);
 const selectedRarity=selection.rarity??'all';
 const needsRarity=selectedRarity!=='all'||searchesRarity(words);
 const result=cards.filter(card=>{
  if(listed.has(card.assetId))return false;
  if(selectedRarity==='all'&&!words.length)return true;
  const rarity=needsRarity?resolveRarity(card):null;
  if(selectedRarity!=='all'&&rarity!==selectedRarity)return false;
  if(!words.length)return true;
  const haystack=searchable(`${card.title} ${card.ownerHandle} creature ${rarity??''}`);
  return words.every(word=>haystack.includes(word));
 });
 if(selection.sort==='rarity-high'||selection.sort==='rarity-low'){
  const sort=selection.sort;
  return result.sort((a,b)=>compareWildzMarketRarity(resolveRarity(a),resolveRarity(b),sort)
   ||a.title.localeCompare(b.title)||a.assetId.localeCompare(b.assetId)||a.ownerHandle.localeCompare(b.ownerHandle));
 }
 return selection.sort==='name'?result.sort((a,b)=>a.title.localeCompare(b.title)):result;
}
