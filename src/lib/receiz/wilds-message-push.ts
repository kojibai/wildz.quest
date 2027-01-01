import { createReceizClient } from "@receiz/sdk";

export const chatPushPath = "/api/chat/notifications/push";

// Read the same public application-server key as Bankeiz. Only overlapping
// requests share the read. No account, subscription or grant is cached.
let pending: Promise<string | null> | undefined;
export function messagePushPublicKey() {
  if (pending) return pending;
  const baseUrl = new URL(process.env.RECEIZ_BASE_URL || "https://receiz.com").origin;
  if (!baseUrl.startsWith("https://")) throw Error("wildz_chat_origin_invalid");
  const client = createReceizClient({baseUrl, fetchImpl: (input, init) =>
    fetch(input, {...init, redirect:"error", cache:"no-store", signal: AbortSignal.timeout(5000)})});
  pending = client.request<{ok:boolean; publicKey?:string}>(chatPushPath,{bearerToken:null}).then(value => {
    const key = value.publicKey;
    return value.ok && typeof key === "string" && /^[a-zA-Z0-9_-]{87}=?$/.test(key)
      && Buffer.from(key,"base64url")[0] === 4 ? key : null;
  }).finally(() => { pending = undefined; });
  return pending;
}

type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

export function parseMessagePushSubscription(value: unknown): PushSubscription {
  const item = value as Partial<PushSubscription> | null;
  if (!item || typeof item.endpoint !== "string" || item.endpoint.length > 2048
    || typeof item.keys?.p256dh !== "string" || typeof item.keys?.auth !== "string") throw new Error("wilds_push_subscription_invalid");
  const url = new URL(item.endpoint);
  const allowed = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
  if (url.protocol !== "https:" || url.port || url.username || url.password
    || !(allowed.includes(url.hostname) || url.hostname.endsWith(".notify.windows.com"))) throw new Error("wilds_push_endpoint_invalid");
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(item.keys.p256dh) || Buffer.from(item.keys.p256dh, "base64url").length !== 65
    || !/^[A-Za-z0-9_-]+={0,2}$/.test(item.keys.auth) || Buffer.from(item.keys.auth, "base64url").length !== 16) throw new Error("wilds_push_keys_invalid");
  return { endpoint: item.endpoint, keys: { p256dh: item.keys.p256dh, auth: item.keys.auth } };
}
