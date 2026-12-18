import { createReceizClient } from "@receiz/sdk";
import type { WildzReceizChatSession } from "./wildz-receiz-chat-session";

/** Only existing published native endpoints accept the genuine retained device
 * continuation cookie. This bridge never mints bearer tokens or impersonates a
 * receiver, and cannot call any historical V120 route. */
export function createWildzReceizBearerClient(session: WildzReceizChatSession, fetchImpl: typeof fetch = globalThis.fetch,
  issuanceVerification:"remote"|"local"="remote") {
  const local=issuanceVerification==="local" ? createReceizClient({fetchImpl:async()=>{
    throw Error("Studio verification must stay local.");
  }}).artifacts : undefined;
  return createReceizClient({ baseUrl: session.origin, fetchImpl: async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== session.origin || url.protocol !== "https:" || init?.method !== "POST" || url.search
      || url.hash || url.username || url.password
      || !(init.body instanceof FormData)) throw Error("wildz_native_bearer_path_invalid");
    // The SDK verifies a newly issued artifact separately. Only the file goes
    // to the public verifier, never the buyer's session or request headers.
    if (url.pathname === "/api/document-verify") {
      const file=init.body.get("file");
      if ([...init.body.keys()].join(",") !== "file" || !(file instanceof File))
        throw Error("wildz_native_bearer_path_invalid");
      // The issuance client consumes the same native verification result as
      // an offline reopen. Never upload the original again for Studio.
      if(local)return Response.json((await local.verifyAndOpen(file)).verification);
      return fetchImpl(url, { method: "POST", body: init.body, credentials: "omit", redirect: "error", cache: "no-store" });
    }
    if (!["/api/receiz/ownership/bearer-claim", "/api/sdk/v1/assets/seal"].includes(url.pathname))
      throw Error("wildz_native_bearer_path_invalid");
    const headers = new Headers(init.headers); headers.delete("authorization"); headers.set("cookie", `receiz_session=${session.cookie}`);
    return fetchImpl(url, { ...init, headers, redirect: "error", cache: "no-store" });
  } });
}
