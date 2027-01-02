import {verifiedWildzProfileOwnershipRecords} from './wildz-published-ownership-record';
import type {ReceizClient} from '@receiz/sdk';
import {WILDZ_MARKET_COLLECTION_NAMESPACE,projectWildzMarketCollection,wildzMarketClaimProfileHandles,wildzMarketCollectionUrl} from './wildz-market-collection';
import {WILDZ_OWNERSHIP_SYNC_NAMESPACE, ownershipSyncProjection} from './wildz-ownership-reconcile';
import {parsePublicWildzProfileRecord} from './wildz-profile-record';
import {canonicalWildzProfilePath} from '../../features/profile/public-profile';
import {WILDZ_PRODUCT} from '../wildz/product';


// Exact public projection of scripts/prepare-gameplay-soak.mjs --startup.
// Only omit it from anonymous discovery. Direct reads and custody stay intact.
const soakProjection = "401ce496ff96088be386adf8538d488c216cd063dd9b359783c85b3138983f72";

/** Shared anonymous Market projection. A single-card read only follows legacy
 * profile links for the requested ID. No collection row authorizes custody. */
export async function readWildzMarketCollection(sdk: Pick<ReceizClient, "appState">, assetId?: string,
  scope?: {browse:true} | {owner:string} | {assetIds:readonly string[]}) {
  const [directory,ownership]=await Promise.all([sdk.appState.byNamespace(WILDZ_MARKET_COLLECTION_NAMESPACE),sdk.appState.byNamespace(WILDZ_OWNERSHIP_SYNC_NAMESPACE)]);
  if(!directory.ok||!ownership.ok||directory.records.length>5000||ownership.records.length>100000)throw Error('wildz_market_collection_read_failed');
  const browse = scope && "browse" in scope && !assetId;
  let omittedFixture = false;
  const requested = scope && !browse ? new Set("assetIds" in scope ? scope.assetIds : []) : undefined;
  const ownerUrl = scope && "owner" in scope ? wildzMarketCollectionUrl(scope.owner) : undefined;
  const read = (row:typeof directory.records[number], ids?:ReadonlySet<string>) => {
    const record = parsePublicWildzProfileRecord(row,ids);
    return record && row.sourceUrl === wildzMarketCollectionUrl(record.handle)
      && row.externalCreatorId === record.handle.replace(/^@/,'')+'.receiz.id' ? [record] : [];
  };
  const profiles = ownerUrl ? directory.records.flatMap(row=>row.sourceUrl===ownerUrl ? read(row) : []) : [];
  for (const record of profiles) for (const entry of record.profile.vault) requested?.add(entry.id);
  if (!requested || requested.size) {
    for (const row of directory.records) {
      if (browse && row.externalCreatorId === "keeper.receiz.id" && row.sourceUrl === wildzMarketCollectionUrl("keeper")
          && "appProjectionDigest" in row && row.appProjectionDigest === soakProjection) {
        omittedFixture = true;
        continue;
      }
      if (!ownerUrl || row.sourceUrl !== ownerUrl) profiles.push(...read(row,requested));
    }
  }
  const nativeRecords = requested ? ownership.records.filter(row=>requested.has(ownershipSyncProjection(row)?.assetId ?? "")) : ownership.records;
  // Only follow legacy links for the requested cards.
  const known = new Set(profiles.map(profile=>profile.handle));
  if (omittedFixture) known.add("@keeper");
  const missing = wildzMarketClaimProfileHandles(assetId ? nativeRecords.filter(row=>ownershipSyncProjection(row)?.assetId===assetId) : nativeRecords)
    .filter(handle=>!known.has("@"+handle.replace(/\.receiz\.id$/,"")));
  for(let offset=0;offset<Math.min(missing.length,1000);offset+=8){
   const rows=await Promise.allSettled(missing.slice(offset,offset+8).map(handle=>sdk.appState.byUrl(`${WILDZ_PRODUCT.origin}${canonicalWildzProfilePath(handle.replace(/\.receiz\.id$/,''))}`)));
   for(const row of rows)if(row.status==='fulfilled'){const profile=parsePublicWildzProfileRecord(row.value,requested);if(profile)profiles.push(profile);}
  }
  const publishedClaims=profiles.flatMap(profile=>[...(profile.ownershipClaims??[]),...(profile.ownershipHistory??[])]);
  if(publishedClaims.length>100000)throw Error('wildz_market_collection_read_failed');
  const ownershipRecords=[...nativeRecords,...await verifiedWildzProfileOwnershipRecords(profiles)];
  const cards=projectWildzMarketCollection(profiles,ownershipRecords);
  return {cards, ownershipRecords, profiles, nativeRecords};
}
