import { rejectedCheckoutOrigin } from "@/lib/receiz/wildz-checkout-dispatch";
import {readBoundedRequestText} from "@/lib/http/read-bounded-body";
import {NextRequest,NextResponse} from 'next/server';
import {prepareReceizKai,receizKaiNow} from '@receiz/sdk';
import {createReceizCommerceAdapter} from '@/lib/receiz/adapter';
import {resolveWildzMarketFundingAuthority,wildsWalletAuthorityStatusFor} from '@/lib/receiz/wilds-wallet-route-authority';
import {canonicalWildzAppOrigin} from '@/lib/receiz/wildz-auth-url';
import {prepareWildzMarketFundingV128,type WildzMarketFundingRequestV128} from '@/lib/receiz/wildz-market-funding-v128';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'cache-control':'private, no-store'};
export async function POST(request:NextRequest){
 let checkoutDispatched=false;
 try{
  const origin=canonicalWildzAppOrigin(request.nextUrl.origin);
  if(request.headers.get('origin')!==origin)throw Error('The card checkout must start from Wildz.');
  const authority=await resolveWildzMarketFundingAuthority(request);
  const text=await readBoundedRequestText(request,4096);
  const adapter=createReceizCommerceAdapter({accessToken:authority.accessToken});
  // A display destination never changes the saved purchase or funding
  // authority. Restrict it to the two same-origin Market entry surfaces.
  const returnPath=request.headers.get('x-wildz-market-return')==='/market'?'/market':'/';
  await prepareReceizKai();
  const result=await prepareWildzMarketFundingV128(JSON.parse(text) as WildzMarketFundingRequestV128,authority,{
   origin,embedded:request.headers.get("x-wildz-checkout")==="embedded",returnPath,currentKai:()=>receizKaiNow().pulse,walletSummary:()=>adapter.walletSummary(),checkoutSession:input=>adapter.checkoutSession(input),
   checkout:input=>{checkoutDispatched=true;return adapter.checkout(input);}
  });
  return NextResponse.json(result,{headers});
 }catch(cause){
    if (checkoutDispatched && rejectedCheckoutOrigin(cause)) {
      return NextResponse.json({ error: "Card checkout is unavailable on this site.", checkoutDispatched: false }, { status: 409, headers });
    }
  const message=cause instanceof Error?cause.message:'The original card checkout is unavailable.';
  return NextResponse.json({error:message,checkoutDispatched},{status:message.startsWith('receiz_wallet_')?wildsWalletAuthorityStatusFor(message):409,headers});
 }
}
