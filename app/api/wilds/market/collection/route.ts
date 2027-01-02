import {NextRequest,NextResponse} from 'next/server';
import {createReceizClient} from '@receiz/sdk';
import {projectWildzMarketTransfers,wildzMarketCollectionUrl} from '@/lib/receiz/wildz-market-collection';
import {readWildzMarketCollection} from '@/lib/receiz/wildz-market-collection-reader';
import {parsePublicWildzProfileRecord} from '@/lib/receiz/wildz-profile-record';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};
/** Anonymous, bounded public projection reads. No identity/write session is opened. */
export async function GET(request:NextRequest){
 try{
  const sdk=createReceizClient({baseUrl:process.env.RECEIZ_BASE_URL??'https://receiz.com'});
  const gallery=request.nextUrl.searchParams.get('gallery');
  if (gallery && request.nextUrl.searchParams.size===1) {
    const {canonicalWildzHandle}=await import('@/features/profile/public-profile');
    const owner=canonicalWildzHandle(gallery);
    const {readWildzGalleryContinuity}=await import('@/lib/receiz/wildz-gallery-continuity');
    const {placements}=await readWildzGalleryContinuity(sdk,{owner});
    return NextResponse.json({ok:true,owner,placed:[...placements.get(owner)??[]]},{headers});
  }
  const owner=request.nextUrl.searchParams.get('owner');
  if(request.nextUrl.searchParams.size>(owner?1:0))return NextResponse.json({ok:false,error:'wildz_market_collection_query_invalid'},{status:400,headers});
  if(owner){const result=await sdk.appState.byUrl(wildzMarketCollectionUrl(owner)),record=parsePublicWildzProfileRecord(result);return NextResponse.json({ok:true,profile:record?.profile??null,ownershipClaims:record?.ownershipClaims??[],ownershipHistory:record?.ownershipHistory??[]},{headers});}
  const {cards,ownershipRecords}=await readWildzMarketCollection(sdk,undefined,{browse:true});
  // The browser consumes the projected heads and transfers, never the
  // entire evidence stream. Preserve the full response for other readers.
  const transfers=projectWildzMarketTransfers(ownershipRecords,cards);
  if(request.headers.get("x-wildz-market")==="browse")return NextResponse.json({ok:true,cards,transfers},{headers});
  return NextResponse.json({ok:true,cards,ownershipClaims:ownershipRecords,transfers},{headers});
 }catch{return NextResponse.json({ok:false,error:'wildz_market_collection_unavailable'},{status:503,headers});}
}
