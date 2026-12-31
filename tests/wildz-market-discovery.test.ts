import {wildzMarketCardKey} from '../src/features/market/wildz-market-card-preparation';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {discoverWildzMarketListings,discoverWildzOwnedCards,indexWildzListingCards,initialMarketDiscovery,type WildzMarketDiscovery} from '../src/features/market/wildz-market-discovery';
import type {WildzMarketListingViewV128} from '../src/features/market/wildz-market-service-v128';
import type {WildzMarketOwnedCard} from '../src/lib/receiz/wildz-market-collection';
import {sealCollectedCard} from '../src/features/play/portable-card';

function owned(formId:string,title:string,encounterId=title,ownerHandle='seller.receiz.id'):WildzMarketOwnedCard{
 const asset=sealCollectedCard({formId,ownerReceizId:ownerHandle,encounterId:`market-discovery:${encounterId}`,capturedAt:'2026-08-23T22:45:39.818Z'});
 return {assetId:asset.id,title,proofDigest:asset.proof.digest,ownerHandle,claimKaiUPulse:null,claimHead:null,asset};
}
function listing(listingId:string,title:string,card?:WildzMarketOwnedCard,overrides:Partial<WildzMarketListingViewV128>={}):WildzMarketListingViewV128{
 return {listingId,title,kind:card?'creature':'package',sellerHandle:card?.ownerHandle??'seller.receiz.id',
  asset:card?{kind:'creature',assetId:card.assetId}:{kind:'package',packageId:`package:${listingId}`},priceUsdCents:'500',status:'active',canBuy:true,canCancel:false,...overrides};
}
const select=(overrides:Partial<WildzMarketDiscovery>={}):WildzMarketDiscovery=>({...initialMarketDiscovery,...overrides});

test('existing discovery calls retain category, price, availability and query selection without collection assets',()=>{
 const creature=owned('mintcub-1','Café companion');
 const cards=[listing('creature','Café companion',creature),listing('food','Forest provisions'),listing('closed','Closed stock',undefined,{status:'sold'}),listing('pending','Pending stock',undefined,{canBuy:false}),listing('expensive','Large stock',undefined,{priceUsdCents:'900'})];
 assert.deepEqual(discoverWildzMarketListings(cards,select()).map(row=>row.listingId),['creature','food','pending','expensive']);
 assert.deepEqual(discoverWildzMarketListings(cards,select({category:'creatures',query:'cafe seller'})).map(row=>row.listingId),['creature']);
 assert.deepEqual(discoverWildzMarketListings(cards,select({category:'resources',availableOnly:true,maxPriceUsdCents:'600'})).map(row=>row.listingId),['food']);
 const {rarity:omitted,...legacySelection}=initialMarketDiscovery;
 assert.deepEqual(discoverWildzMarketListings(cards,legacySelection).map(row=>row.listingId),['creature','food','pending','expensive']);
 void omitted;
});

test('listed rarity comes only from the exact creature and seller in the public collection',()=>{
 const rare=owned('aerobeak-1','Sky companion'),trail=owned('mintcub-1','Trail companion');
 const cards=[listing('rare','Sky companion',rare),listing('trail','Trail companion',trail),listing('other-owner','Different seller',rare,{sellerHandle:'other.receiz.id'}),listing('unknown','Unknown creature',undefined,{kind:'creature',asset:{kind:'creature',assetId:'wilds:missing'}}),listing('resources','Supplies')];
 assert.deepEqual(discoverWildzMarketListings(cards,select({rarity:'rare'}),[rare,trail]).map(row=>row.listingId),['rare']);
 assert.deepEqual(discoverWildzMarketListings(cards,select({rarity:'rare'})).map(row=>row.listingId),[]);
 assert.deepEqual(discoverWildzMarketListings(cards,select({rarity:'all'}),[rare,trail]).map(row=>row.listingId),['rare','trail','other-owner','unknown','resources']);
 assert.deepEqual(discoverWildzMarketListings(cards,select({category:'resources',rarity:'rare'}),[rare,trail]),[]);
});

test('rarity is searchable on listed and unlisted creatures without inventing rarity for resources',()=>{
 const mythic=owned('ledgerfox-1','Moon companion'),trail=owned('mintcub-1','Field companion');
 const cards=[listing('mythic','Moon companion',mythic),listing('resources','Supplies')];
 assert.deepEqual(discoverWildzMarketListings(cards,select({query:'MYTHIC seller'}),[mythic]).map(row=>row.listingId),['mythic']);
 assert.deepEqual(discoverWildzOwnedCards([mythic,trail],[],select({query:'mythic creature'})).map(row=>row.assetId),[mythic.assetId]);
});

test('owned rarity selection excludes missing seals and arbitrary metadata',()=>{
 const rare=owned('aerobeak-1','Sky companion'),trail=owned('mintcub-1','Trail companion');
 const {asset:removed,...withoutAsset}=rare;
 const metadataOnly={...withoutAsset,assetId:'wilds:metadata',rarity:'rare'} as WildzMarketOwnedCard;
 const mismatchedDigest={...rare,proofDigest:'unverified'};
 const mismatchedAsset={...rare,assetId:'wilds:other'};
 assert.deepEqual(discoverWildzOwnedCards([metadataOnly,mismatchedDigest,mismatchedAsset,trail,rare],[],select({rarity:'rare'})).map(row=>row.assetId),[rare.assetId]);
 assert.equal(discoverWildzOwnedCards([metadataOnly],[],select({rarity:'all'})).length,1);
 void removed;
});

test('the all-filter sentinel is never accepted as a creature manifest rarity',()=>{
 const trail=owned('mintcub-1','Trail'),malformed=structuredClone(owned('aerobeak-1','Unknown creature'));
 (malformed.asset!.manifest as unknown as {rarity:string}).rarity='all';
 assert.deepEqual(discoverWildzOwnedCards([malformed],[],select({query:'all'})),[]);
 assert.deepEqual(discoverWildzOwnedCards([malformed,trail],[],select({sort:'rarity-low'})).map(row=>row.title),['Trail','Unknown creature']);
});

test('rarity sorting uses all five ranks and keeps unknown assets and resources last in either direction',()=>{
 const trail=owned('mintcub-1','Trail'),uncommon=owned('voltray-1','Uncommon'),rare=owned('aerobeak-1','Rare'),mythic=owned('ledgerfox-1','Mythic'),eternal=owned('echobeak-1','Eternal');
 const collection=[trail,uncommon,rare,mythic,eternal];
 const cards=[listing('unknown','Unknown',undefined,{kind:'creature',asset:{kind:'creature',assetId:'wilds:missing'}}),listing('rare','Rare',rare),listing('resources','Supplies'),listing('eternal','Eternal',eternal),listing('trail','Trail',trail),listing('mythic','Mythic',mythic),listing('uncommon','Uncommon',uncommon)];
 assert.deepEqual(discoverWildzMarketListings(cards,select({sort:'rarity-high'}),collection).map(row=>row.listingId),['eternal','mythic','rare','uncommon','trail','resources','unknown']);
 assert.deepEqual(discoverWildzMarketListings(cards,select({sort:'rarity-low'}),collection).map(row=>row.listingId),['trail','uncommon','rare','mythic','eternal','resources','unknown']);
 const {asset:removed,...unknown}=owned('mintcub-1','Unknown');
 assert.deepEqual(discoverWildzOwnedCards([unknown,rare,eternal,trail,mythic,uncommon],[],select({sort:'rarity-high'})).map(row=>row.title),['Eternal','Mythic','Rare','Uncommon','Trail','Unknown']);
 assert.deepEqual(discoverWildzOwnedCards([unknown,rare,eternal,trail,mythic,uncommon],[],select({sort:'rarity-low'})).map(row=>row.title),['Trail','Uncommon','Rare','Mythic','Eternal','Unknown']);
 void removed;
});

test('rarity ties use title and stable identity without mutating source arrays',()=>{
 const zed=owned('aerobeak-1','Zed'),alpha=owned('aerobeak-1','Alpha'),sameA=owned('aerobeak-1','Same','same:a'),sameB=owned('aerobeak-1','Same','same:b');
 const cards=[listing('z','Zed',zed),listing('same:b','Same',sameB),listing('same:a','Same',sameA),listing('a','Alpha',alpha)];
 const selection=select({sort:'rarity-high'}),collection=[zed,sameB,sameA,alpha];
 assert.deepEqual(discoverWildzMarketListings(cards,selection,collection).map(row=>row.listingId),['a','same:a','same:b','z']);
 assert.deepEqual(discoverWildzMarketListings([...cards].reverse(),selection,collection).map(row=>row.listingId),['a','same:a','same:b','z']);
 assert.deepEqual(cards.map(row=>row.listingId),['z','same:b','same:a','a']);
 const expected=[alpha.assetId,...[sameA.assetId,sameB.assetId].sort(),zed.assetId];
 assert.deepEqual(discoverWildzOwnedCards(collection,[],selection).map(row=>row.assetId),expected);
 assert.deepEqual(discoverWildzOwnedCards([...collection].reverse(),[],selection).map(row=>row.assetId),expected);
 assert.deepEqual(collection.map(row=>row.title),['Zed','Same','Same','Alpha']);
});

test('rarity selection keeps listing exclusion and existing owned-only constraints',()=>{
 const listed=owned('aerobeak-1','Listed'),reserved=owned('aerobeak-1','Reserved'),unlisted=owned('aerobeak-1','Unlisted');
 const cards=[listing('active','Listed',listed),listing('reserved','Reserved',reserved,{status:'reserved'})];
 assert.deepEqual(discoverWildzOwnedCards([listed,reserved,unlisted],cards,select({rarity:'rare'})).map(row=>row.assetId),[unlisted.assetId]);
 assert.deepEqual(discoverWildzOwnedCards([unlisted],[],select({rarity:'rare',availableOnly:true})),[]);
 assert.deepEqual(discoverWildzOwnedCards([unlisted],[],select({rarity:'rare',maxPriceUsdCents:'1000'})),[]);
 assert.deepEqual(discoverWildzOwnedCards([unlisted],[],select({rarity:'rare',category:'resources'})),[]);
});

test('featured prices skip metadata and rarity lookup preserves first matching owner and exact cents',()=>{
 const rare=owned('aerobeak-1','Sky'),another={...rare,ownerHandle:'other.receiz.id'};
 const sale=listing('a','Sky',rare,{sellerHandle:'@Seller',priceUsdCents:'9007199254740993'});
 const low=listing('b','Food',undefined,{priceUsdCents:'9007199254740992'});
 const rows=[another,rare,{...rare,asset:undefined}];
 assert.deepEqual(discoverWildzMarketListings([sale,low],select({sort:'price-low'}),rows,()=>assert.fail('unneeded metadata')),[low,sale]);
 assert.deepEqual(discoverWildzMarketListings([sale],select({query:'rare'}),rows),[sale]);
 assert.deepEqual(discoverWildzMarketListings([sale],select({query:'rare'}),[another]),[]);
 assert.deepEqual(discoverWildzOwnedCards([rare],[],select(),()=>assert.fail('unneeded metadata')),[rare]);
});

test('preview refresh stays in the asset bucket and matches the exact proof and owner',()=>{
 const card=owned('mintcub-1','Mint');
 const fresh={...card,title:'Updated artwork'};
 const unrelated=Array.from({length:5000},(_,i)=>({...card,assetId:'other'+i}));
 const index=indexWildzListingCards([...unrelated,{...card,ownerHandle:'another'},{...card,proofDigest:'new'},fresh,card]);
 let calls=0;
 assert.equal(index.revision(card,c=>{calls++;return wildzMarketCardKey(c);}),fresh);
 assert.equal(calls,4);
 assert.equal(index.revision({...card,proofDigest:'absent'},wildzMarketCardKey),undefined);
 assert.equal(index.revision({...card,assetId:'unknown'},wildzMarketCardKey),undefined);
});

test('ordinary searches skip rarity but accent folding, partial rarity and exact legacy cents still work',()=>{
 const card=owned('aerobeak-1','Café Sky');
 const sky=listing('a','Café Sky',card,{priceUsdCents:'0010'});
 const item=listing('b','Forest',undefined,{priceUsdCents:'9'});
 const noRead=()=>assert.fail('unrelated text should not read metadata');
 assert.deepEqual(discoverWildzMarketListings([sky,item],select({query:'cafe sky'}),[card],noRead),[sky]);
 assert.deepEqual(discoverWildzOwnedCards([card],[],select({query:'sky'}),noRead),[card]);
 assert.deepEqual(discoverWildzMarketListings([sky,item],select({query:'cafe rar'}),[card]),[sky]);
 assert.deepEqual(discoverWildzMarketListings([sky,item],select({sort:'price-low'})),[item,sky]);
 assert.deepEqual(discoverWildzMarketListings([sky,item],select({sort:'price-high'})),[sky,item]);
});

test("a player's shop shows only current active listings by their exact seller coordinate",()=>{
 const scope=select({shop:"@Seller",sort:"price-low"});
 const unlisted=owned("mintcub-1","Never listed");
 const rows=[
  listing("wrong","Seller",undefined,{sellerHandle:"seller2.receiz.id"}),
  listing("retired","Not available",undefined,{status:"cancelled"}),
  listing("available","Stone"),
  listing("lower","Timber",undefined,{sellerHandle:"seller",priceUsdCents:"200"}),
  listing("pending","Other",undefined,{status:"reserved"})
 ];
 assert.deepEqual(discoverWildzMarketListings(rows,scope).map(r=>r.listingId),["lower","available"]);
 assert.deepEqual(discoverWildzOwnedCards([unlisted],rows,scope),[]);
 assert.deepEqual(discoverWildzMarketListings([],scope),[]);
 assert.deepEqual(discoverWildzMarketListings(rows,{...scope,query:"stone"}).map(r=>r.listingId),["available"]);
});
