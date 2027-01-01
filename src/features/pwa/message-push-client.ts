export const WILDZ_MESSAGE_PUSH = "wildz-message";

export type MessagePushConfig = { configured: boolean; publicKey: string | null };

export function supportsMessagePush() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

let pendingConfig: Promise<MessagePushConfig> | undefined;
export function readMessagePushConfig() {
  return pendingConfig ??= loadConfig().finally(() => { pendingConfig = undefined; });
}

async function loadConfig(): Promise<MessagePushConfig> {
  const response = await fetch("/api/wilds/messages/push", { cache: "no-store" });
  if (!response.ok) throw new Error("Message notifications are temporarily unavailable. Please try again later.");
  const config = await response.json() as MessagePushConfig;
  return { configured: config.configured === true && typeof config.publicKey === "string", publicKey: config.publicKey };
}

const ownerCache = "wildz-private-push-owner-v1";
const ownerPath = "/__wildz/push-owner";
export async function clearMessagePushOwner(currentActor?: string) {
  if (typeof caches === "undefined") return;
  const cache = await caches.open(ownerCache);
  if (currentActor) {
    const previous = await cache.match(ownerPath);
    if (!previous || (await previous.json().catch(() => null))?.actorId === currentActor) return;
  }
  await cache.delete(ownerPath);
}

export async function registerMessagePush(requestPermission = false, readyConfig?: MessagePushConfig,
  owner?: {actorId:string; current():boolean; reconnect?():Promise<boolean>}) {
  if (!supportsMessagePush()) throw new Error("Install Wildz on your home screen to enable notifications on supported devices.");
  // Load configuration before presenting an enable action. Safari needs the
  // permission request directly inside the tap, with no intervening fetch.
  if (requestPermission && (!readyConfig?.configured || !readyConfig.publicKey)) {
    throw new Error("Message notifications are temporarily unavailable. You can still read new messages in Wildz.");
  }
  const permission = requestPermission && Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") throw new Error(permission === "denied" ? "Notifications are blocked. Allow them in your device settings." : "Notifications were not enabled.");
  const config = readyConfig ?? await readMessagePushConfig();
  if (!config.configured || !config.publicKey) throw new Error("Message notifications are temporarily unavailable. You can still read new messages in Wildz.");
  const registration = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
  if (owner && !owner.current()) return;
  let subscription = await registration.pushManager.getSubscription();
  const previous = subscription?.options?.applicationServerKey;
  if (subscription && previous && (previous.byteLength !== key.length ||
      new Uint8Array(previous).some((byte, index) => byte !== key[index]))) {
    // An endpoint created with the old Wildz key cannot receive Receiz pushes.
    if (owner && !owner.current()) return;
    if (!await subscription.unsubscribe()) throw Error("Could not switch message alerts. Please retry.");
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  if (owner && !owner.current()) return;
  const body = JSON.stringify({ subscription: subscription.toJSON(), actorId:owner?.actorId });
  const save = () => fetch("/api/wilds/messages/push", { method:"POST", cache:"no-store",
    headers: { "content-type":"application/json" }, body });
  let response = await save();
  if (response.status === 401 && owner?.current() && await owner.reconnect?.() && owner.current()) response = await save();
  if (response.status === 401) throw Error("Sign in to enable message notifications.");
  const saved = response.ok && await response.json().catch(() => null);
  if (!saved?.ok || (owner && (saved.actorId !== owner.actorId || !saved.recipientUserId))) {
    throw Error("Could not enable message notifications. Please try again.");
  }
  if (owner?.current()) {
    const cache = await caches.open(ownerCache);
    if (owner.current()) await cache.put(ownerPath, new Response(JSON.stringify({
      recipientUserId: saved.recipientUserId, actorId: saved.actorId
    })));
  }
}
