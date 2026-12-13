import { rejectedCheckoutOrigin } from "@/lib/receiz/wildz-checkout-dispatch";
import {readBoundedRequestText} from "@/lib/http/read-bounded-body";
import { NextRequest, NextResponse } from "next/server";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { resolveWildzMarketFundingAuthority, wildsWalletAuthorityStatusFor } from "@/lib/receiz/wilds-wallet-route-authority";
import { canonicalWildzAppOrigin } from "@/lib/receiz/wildz-auth-url";
import { prepareWildzWalletCardFunding } from "@/lib/receiz/wildz-wallet-card-funding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: NextRequest) {
  let dispatched = false;
  try {
    const origin = canonicalWildzAppOrigin(request.nextUrl.origin);
    if (request.headers.get("origin") !== origin) throw Error("Start card funding from the Wildz Wallet.");
    const text = await readBoundedRequestText(request,2048);
    const authority = await resolveWildzMarketFundingAuthority(request);
    const adapter = createReceizCommerceAdapter({ accessToken: authority.accessToken });
    const result = await prepareWildzWalletCardFunding(JSON.parse(text), {
      origin,embedded:request.headers.get("x-wildz-checkout")==="embedded",
      userId: authority.ownerReceizId,
      profileHandle: authority.profileHandle,
      checkout(body) { dispatched = true; return adapter.checkout(body); },
      check: sessionId => adapter.checkoutSession({ sessionId })
    });
    return NextResponse.json(result, { headers });
  } catch (cause) {
    if (dispatched && rejectedCheckoutOrigin(cause)) {
      return NextResponse.json({ error: "Card checkout is unavailable on this site.", dispatched: false }, { status: 409, headers });
    }
    const error = cause instanceof Error ? cause.message : "Receiz could not check the deposit.";
    const status = error.startsWith("receiz_wallet_") ? wildsWalletAuthorityStatusFor(error) : 409;
    return NextResponse.json({ error, dispatched }, { status, headers });
  }
}
