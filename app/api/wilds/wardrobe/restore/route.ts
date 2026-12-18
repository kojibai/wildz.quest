import type { NextRequest } from "next/server";
import { readWildzProofSessionCookie } from "@/lib/receiz/wildz-proof-session";
import { readWildzReceizChatSessionForIdentity } from "@/lib/receiz/wildz-receiz-chat-session";

const headers = {"cache-control":"private, no-store"};
const unavailable = (status:number) => Response.json({ok:false},{status,headers});

// Reuse the signed-in session from identity continuation. No wallet challenge,
// Connect transfer, or purchase retry is needed to retrieve sealed bytes.
export async function GET(request:NextRequest) {
  const query=request.nextUrl.searchParams;
  const editions=query.getAll("edition");
  if(!editions.length || editions.length>21 || editions.some(id=>!/^[a-f0-9]{64}$/.test(id)))return unavailable(400);
  let session;
  try {
    const proof=readWildzProofSessionCookie(request);
    if(proof.authority!=="identity-key" || proof.keyId!==query.get("keyId") || proof.profileHandle!==query.get("owner"))
      return unavailable(403);
    session=readWildzReceizChatSessionForIdentity(request,proof);
  } catch {return unavailable(401);}
  try {
    const url=new URL("/api/sdk/v1/assets/studio",session.origin);
    for(const id of new Set(editions))url.searchParams.append("edition",id);
    const result=await fetch(url,{headers:{cookie:"receiz_session="+session.cookie},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(!result.ok || result.headers.get("x-receiz-actor-user")!==session.userId ||
      !result.headers.get("content-type")?.startsWith("application/json"))return unavailable(503);
    return new Response(result.body,{headers:{...headers,"content-type":"application/json"}});
  } catch {return unavailable(503);}
}
