import type { NextRequest } from "next/server";
import { readWildzProofSessionCookie } from "@/lib/receiz/wildz-proof-session";
import { readWildzReceizChatSessionForIdentity } from "@/lib/receiz/wildz-receiz-chat-session";

import { studioRedis } from "@/lib/receiz/wildz-studio-storage";
import { studioLocatorKey } from "@/lib/receiz/wildz-studio-sale";

const headers = {"cache-control":"private, no-store"};
const unavailable = (status:number) => Response.json({ok:false},{status,headers});

// Reuse the signed-in session from identity continuation. No wallet challenge,
// Connect transfer, or purchase retry is needed to retrieve sealed bytes.
export async function GET(request:NextRequest) {
  const query=request.nextUrl.searchParams;
  const editions=query.getAll("edition");
  const discover=query.get("discover")==="1";
  const cursor=query.get("cursor");
  if(cursor!==null && !/^\d{1,20}$/.test(cursor))return unavailable(400);
  if((!editions.length && !discover) || editions.length>21 || editions.some(id=>!/^[a-f0-9]{64}$/.test(id)))return unavailable(400);
  let session;
  try {
    const proof=readWildzProofSessionCookie(request);
    if(proof.authority!=="identity-key" || proof.keyId!==query.get("keyId") || proof.profileHandle!==query.get("owner"))
      return unavailable(403);
    session=readWildzReceizChatSessionForIdentity(request,proof);
  } catch {return unavailable(401);}
  try {
    // Run the locator read alongside the original catalog request. An
    // unavailable index must not prevent legacy Studio recovery.
    const key=studioLocatorKey(query.get("keyId")!);
    // Older installed clients expect all hints in one response. Updated
    // clients traverse the same set in small batches, ignoring duplicates.
    const hints=discover ? studioRedis(cursor===null?["SMEMBERS",key]:["SSCAN",key,cursor,"COUNT",512])
      .then(result=>{
        const [next,ids]=cursor!==null && Array.isArray(result)?result:[null,result];
        const hints=Array.isArray(ids)?ids.filter(id=>typeof id==="string" && /^[a-f0-9]{64}$/.test(id)):[];
        return {hints,next:typeof next==="string" && /^\d{1,20}$/.test(next)?next:null};
      }).catch(()=>({hints:[],next:null})) : null;
    if(!editions.length)return Response.json({originals:[],...await hints},{headers});
    const url=new URL("/api/sdk/v1/assets/studio",session.origin);
    for(const id of new Set(editions))url.searchParams.append("edition",id);
    const result=await fetch(url,{headers:{cookie:"receiz_session="+session.cookie},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(!result.ok || result.headers.get("x-receiz-actor-user")!==session.userId ||
      !result.headers.get("content-type")?.startsWith("application/json"))return unavailable(503);
    if(hints){
      const {originals}=await result.json();
      return Response.json({originals,...await hints},{headers});
    }
    return new Response(result.body,{headers:{...headers,"content-type":"application/json"}});
  } catch {return unavailable(503);}
}
