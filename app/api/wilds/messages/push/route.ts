import { NextRequest, NextResponse } from "next/server";
import { chatPushPath, messagePushPublicKey, parseMessagePushSubscription } from "@/lib/receiz/wilds-message-push";
import { readWildzProofSessionCookie } from "@/lib/receiz/wildz-proof-session";
import { createWildzReceizChatClient, readWildzReceizChatSessionForIdentity } from "@/lib/receiz/wildz-receiz-chat-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

export async function GET() {
  const publicKey = await messagePushPublicKey().catch(() => null);
  return NextResponse.json({ configured: Boolean(publicKey), publicKey }, { headers });
}

export async function POST(request: NextRequest) {
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers });
  if (request.headers.get("origin") !== request.nextUrl.origin) return fail(403, "wilds_push_origin_invalid");
  const body = await request.json().catch(() => null);
  let subscription;
  try { subscription = parseMessagePushSubscription(body?.subscription); }
  catch { return fail(400, "wilds_push_subscription_invalid"); }
  let session;
  try {
    const proof = readWildzProofSessionCookie(request);
    if (proof.authority !== "identity-key" || (body.actorId && body.actorId !== proof.profileHandle)) {
      return fail(403, "wilds_push_owner_invalid");
    }
    session = readWildzReceizChatSessionForIdentity(request, proof);
  } catch { return fail(401, "wilds_push_session_required"); }
  try {
    const remove = body.action === "remove";
    const result = await createWildzReceizChatClient(session).request<{ok:boolean}>(chatPushPath, {
      method: remove ? "DELETE" : "POST", bearerToken: null,
      body: remove ? {endpoint:subscription.endpoint} : {subscription}
    });
    if (result.ok !== true) return fail(503, "wilds_push_unavailable");
    return NextResponse.json({ ok:true, recipientUserId:session.userId, actorId:session.profileHandle }, {headers});
  } catch (cause) {
    return (cause as {status?:number})?.status === 401 ? fail(401,"wilds_push_session_required") : fail(503, "wilds_push_unavailable");
  }
}
