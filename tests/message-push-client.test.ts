import assert from "node:assert/strict";
import { test } from "node:test";
import { registerMessagePush, readMessagePushConfig } from "../src/features/pwa/message-push-client";

function browser(events: string[]) {
  const names = ["window", "navigator", "Notification"] as const;
  const descriptors = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  Object.defineProperty(globalThis, "window", { configurable: true, value: { Notification: {}, PushManager: {} } });
  Object.defineProperty(globalThis, "Notification", { configurable: true, value: { permission: "default", requestPermission: async () => { events.push("permission"); return "granted"; } } });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serviceWorker: { ready: Promise.resolve({ pushManager: {
    getSubscription: async () => null,
    subscribe: async () => { events.push("subscribe"); return { toJSON: () => ({ endpoint: "https://web.push.apple.com/fixture" }) }; }
  } }) } } });
  return () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}

test("an unavailable backend never requests notification permission", async () => {
  const events: string[] = [];
  const restore = browser(events);
  try {
    await assert.rejects(registerMessagePush(true, { configured: false, publicKey: null }), /temporarily unavailable/);
    assert.deepEqual(events, []);
  } finally { restore(); }
});

test("ready push requests permission directly from the tap and persists the subscription", async (context) => {
  const events: string[] = [];
  const restore = browser(events);
  context.mock.method(globalThis, "fetch", async () => { events.push("save"); return Response.json({ ok: true }); });
  try {
    await registerMessagePush(true, { configured: true, publicKey: "AQID" });
    assert.deepEqual(events, ["permission", "subscribe", "save"]);
  } finally { restore(); }
});

test("a failed subscription save cannot report notifications enabled", async (context) => {
  const restore = browser([]);
  context.mock.method(globalThis, "fetch", async () => Response.json({ error: "storage_failed" }, { status: 503 }));
  try { await assert.rejects(registerMessagePush(true, { configured: true, publicKey: "AQID" }), /Could not enable/); }
  finally { restore(); }
});

test("configuration without a public key cannot enable push", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ configured: true, publicKey: null }));
  assert.deepEqual(await readMessagePushConfig(), { configured: false, publicKey: null });
});

test("cold reopen and updated workers reuse granted permission and the existing subscription", async context => {
  const events: string[] = [];
  const restore = browser(events);
  context.mock.method(globalThis, "fetch", async () => { events.push("bind"); return Response.json({ ok: true }); });
  try {
    const config = { configured: true, publicKey: "AQID" };
    Object.defineProperty(Notification, "permission", { value: "granted", configurable: true });
    const { pushManager } = await navigator.serviceWorker.ready;
    context.mock.method(pushManager, "getSubscription", async () => ({ toJSON: () => ({ endpoint: "https://web.push.apple.com/held" }) }));
    await registerMessagePush(false, config);
    await registerMessagePush(true, config);
    assert.deepEqual(events, ["bind", "bind"]);
    Object.defineProperty(Notification, "permission", { value: "denied" });
    await assert.rejects(registerMessagePush(true, config), /device settings/);
    assert.deepEqual(events, ["bind", "bind"]);
  } finally { restore(); }
});

test("a previous app key is replaced once and a missing session is renewed without a second prompt",async t=>{
  const events:string[]=[];
  const restore=browser(events);
  const prior=Object.getOwnPropertyDescriptor(globalThis,"caches");
  try{
    Object.defineProperty(globalThis,"caches",{configurable:true,value:{open:async()=>({put:async()=>events.push("bound")})}});
    const {pushManager}=await navigator.serviceWorker.ready;
    t.mock.method(pushManager,"getSubscription",async()=>({options:{applicationServerKey:new Uint8Array([0]).buffer},
      unsubscribe:async()=>{events.push("detach");return true;}}));
    let calls=0;
    t.mock.method(globalThis,"fetch",async()=>++calls===1?Response.json({},{status:401}):Response.json({ok:true,actorId:"alice.receiz.id",recipientUserId:"11111111-1111-4111-8111-111111111111"}));
    await registerMessagePush(true,{configured:true,publicKey:"AQID"},{actorId:"alice.receiz.id",current:()=>true,reconnect:async()=>{events.push("renew");return true;}});
    assert.deepEqual(events,["permission","detach","subscribe","renew","bound"]);
    assert.equal(calls,2);
  } finally {restore();if(prior)Object.defineProperty(globalThis,"caches",prior);else Reflect.deleteProperty(globalThis,"caches");}
});
