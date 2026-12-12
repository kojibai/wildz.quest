import { NextRequest, NextResponse } from "next/server";
import { readBoundedRequestText } from "@/lib/http/read-bounded-body";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import { resolveWildzCookieActor } from "@/lib/receiz/wildz-cookie-actor";
import { approvedHouseDesign, issueHouseOriginal } from "@/lib/receiz/wildz-wardrobe-issuer";
import { tailor } from "@/features/wardrobe/styles";

export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "cache-control": "private, no-store" };
const refuse = (status: number) => NextResponse.json({ok:false}, {status, headers});

// Only the signed-in house operator can invoke Record / Seal. Never borrow
// the application credential, use an explorer token as seller, or publish bytes.
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") return refuse(403);
  let review: unknown;
  try {
    review = JSON.parse(await readBoundedRequestText(request,512));
    approvedHouseDesign(review);
  } catch { return refuse(400); }
  const actor = await resolveWildzCookieActor(request).catch(() => null);
  if (!actor?.accessToken || actor.profileHandle !== tailor) return refuse(403);
  try {
    const sdk = createReceizCommerceAdapter({accessToken: actor.accessToken}).client;
    const original = await issueHouseOriginal(sdk, actor.profileHandle, review);
    return NextResponse.json({original}, {headers});
  } catch { return refuse(502); }
}
