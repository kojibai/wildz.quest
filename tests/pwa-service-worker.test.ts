import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createWorkerHarness } from "./support/pwa-worker-harness";

const RELEASE = "qa-a";
const SHELL_CACHE = `wildz-shell-${RELEASE}`;
const PUBLIC_CACHE = `wildz-public-${RELEASE}`;

test('creation art is cached on first use and reopens offline without fetching in advance', async () => {
  const path = '/models/creation-kit/v1/timber-table.glb';
  let offline = false;
  const worker = createWorkerHarness({ release: RELEASE, fetch: async () => {
    if (offline) throw Error('network unavailable');
    return new Response('bundled model', { headers: { 'content-type': 'model/gltf-binary' } });
  } });
  assert.deepEqual(await worker.cacheKeys(SHELL_CACHE), []);
  const request = { method: 'GET', mode: 'cors', url: `https://wildz.quest${path}` };
  assert.equal(await (await worker.dispatchFetch(request)).response?.text(), 'bundled model');
  offline = true;
  assert.equal(await (await worker.dispatchFetch(request)).response?.text(), 'bundled model');
  assert.equal(worker.fetchCalls.length, 1);
});

test("a settled public profile streams to the browser before offline persistence finishes", async () => {
  const encoder = new TextEncoder();
  let finish!: () => void;
  const body = new ReadableStream<Uint8Array>({ start(controller) {
    controller.enqueue(encoder.encode("<html><body>Settled profile"));
    finish = () => { controller.enqueue(encoder.encode("</body></html>")); controller.close(); };
  } });
  const worker = createWorkerHarness({ release: RELEASE, fetch: async () => new Response(body, { headers: { "content-type": "text/html", "cache-control": "public, max-age=0, s-maxage=60" } }) });
  const pending = worker.dispatchFetch({ method: "GET", mode: "navigate", url: "https://wildz.quest/u/fern" }, { waitForBackground: false });
  const immediate = await Promise.race([pending, new Promise<null>(resolve => setTimeout(() => resolve(null), 250))]);
  finish();
  const result = await pending;
  await result.background;
  assert.ok(immediate, "offline saving must not buffer the public document before browser delivery");
  assert.equal(await immediate.response?.text(), "<html><body>Settled profile</body></html>");
  assert.equal(immediate.waitCount, 1);
  assert.equal(await (await worker.readCached(PUBLIC_CACHE, "/u/fern"))?.text(), "<html><body>Settled profile</body></html>");
});

test("activation keeps only the current release caches and controls open clients", async () => {
  const worker = createWorkerHarness({
    release: RELEASE,
    cacheNames: [
      "wildz-shell-old-release",
      "wildz-public-old-release",
      "other-library-cache",
      SHELL_CACHE,
      PUBLIC_CACHE
    ]
  });

  await worker.dispatchExtendable("activate");

  assert.equal(worker.claimed, true);
  assert.deepEqual(await worker.caches.keys(), ["other-library-cache", SHELL_CACHE, PUBLIC_CACHE]);
});

test("installation precaches the exact public shell and waits for explicit update consent", async () => {
  const worker = createWorkerHarness({
    release: RELEASE,
    fetch: async (request) => new URL(request.url).pathname === "/"
      ? new Response('<html><script src="/_next/static/chunks/app.js"></script></html>', {
          headers: { "content-type": "text/html; charset=utf-8" }
        })
      : new URL(request.url).pathname === "/offline"
        ? new Response('<html><script src="/_next/static/chunks/offline.js"></script></html>', {
            headers: { "content-type": "text/html; charset=utf-8" }
          })
      : new Response("chunk", { headers: { "content-type": "text/javascript" } })
  });

  await worker.dispatchExtendable("install");

  const cachedPaths = (await worker.cacheKeys(SHELL_CACHE)).map((url) => new URL(url).pathname).sort();
  assert.deepEqual(cachedPaths, [
    "/",
    "/_next/static/chunks/app.js",
    "/_next/static/chunks/offline.js",
    "/brand/wildz-mark.svg",
    "/brand/wildz-wordmark.svg",
    "/icons/icon-180.png",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/offline",
    "/zk/document_seal_proof_final.zkey",
    "/zk/document_seal_proof_js/sigil_proof.wasm",
    "/snarkjs.min.js",
  ].sort());
  const rootRequest = worker.fetchCalls.find((request) => request.url === "https://wildz.quest/");
  assert.ok(rootRequest instanceof Request);
  assert.equal(rootRequest.credentials, "omit");
  assert.equal(rootRequest.cache, "no-store");
  const offlineRequest = worker.fetchCalls.find((request) => request.url === "https://wildz.quest/offline");
  assert.ok(offlineRequest instanceof Request);
  assert.equal(offlineRequest.credentials, "omit");
  assert.equal(offlineRequest.cache, "no-store");
  assert.equal(worker.skippedWaiting, false, "install must not replace a running game before the player applies the update");
});

test("root navigation opens the saved shell while a slow network refresh remains pending", async () => {
  let finishRefresh!: (response: Response) => void;
  const worker = createWorkerHarness({ release: RELEASE, fetch: () => new Promise(resolve => { finishRefresh = resolve; }) });
  await worker.putCached(SHELL_CACHE, "/", new Response("saved release", { headers: { "content-type": "text/html" } }));
  const launch = worker.dispatchFetch({ method: "GET", mode: "navigate", url: "https://wildz.quest/" }, { waitForBackground: false });
  const immediate = await Promise.race([launch, new Promise<null>(resolve => setTimeout(() => resolve(null), 50))]);
  finishRefresh(new Response("fresh release", { headers: { "content-type": "text/html" } }));
  assert.ok(immediate, "a cached launch must not wait for the network");
  assert.equal(await immediate.response?.text(), "saved release");
  assert.equal(immediate.waitCount, 1);
  await immediate.background;
  assert.equal(await (await worker.readCached(SHELL_CACHE, "/"))?.text(), "fresh release");
});

test("root refresh saves matching Next assets before replacing the shell", async () => {
  let finishAsset!: (response: Response) => void;
  const fresh = '<html><script src="/_next/static/chunks/fresh.js"></script></html>';
  const worker = createWorkerHarness({
    release: RELEASE,
    fetch: async request => new URL(request.url).pathname === "/"
      ? new Response(fresh, { headers: { "content-type": "text/html" } })
      : new Promise(resolve => { finishAsset = resolve; })
  });
  await worker.putCached(SHELL_CACHE, "/", new Response("saved release", { headers: { "content-type": "text/html" } }));
  const result = await worker.dispatchFetch({
    method: "GET", mode: "navigate", url: "https://wildz.quest/"
  }, { waitForBackground: false });
  assert.equal(await result.response?.text(), "saved release");
  // Let the public document parse and start warming its still-pending asset.
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(await (await worker.readCached(SHELL_CACHE, "/"))?.text(), "saved release");
  assert.ok(finishAsset);
  finishAsset(new Response("new chunk", { headers: { "content-type": "text/javascript" } }));
  await result.background;
  assert.equal(await (await worker.readCached(SHELL_CACHE, "/_next/static/chunks/fresh.js"))?.text(), "new chunk");
  assert.equal(await (await worker.readCached(SHELL_CACHE, "/"))?.text(), fresh);
  const assetRequest = worker.fetchCalls.at(-1);
  assert.ok(assetRequest instanceof Request);
  assert.equal(assetRequest.credentials, "omit");
});

test("an incomplete or personalized refresh preserves the last usable public shell", async (t) => {
  for (const failure of ["missing asset", "private document", "offline"]) await t.test(failure, async () => {
    const worker = createWorkerHarness({ release: RELEASE, fetch: async request => {
      if (failure === "offline") throw new Error("offline");
      if (new URL(request.url).pathname !== "/") return new Response("missing", { status: 404 });
      return new Response('<html><script src="/_next/static/missing.js"></script></html>', {
        headers: { "content-type": "text/html", ...(failure === "private document" ? { "set-cookie": "private=1" } : {}) }
      });
    } });
    await worker.putCached(SHELL_CACHE, "/", new Response("saved release", { headers: { "content-type": "text/html" } }));
    const result = await worker.dispatchFetch({ method: "GET", mode: "navigate", url: "https://wildz.quest/" });
    assert.equal(await result.response?.text(), "saved release");
    assert.equal(await (await worker.readCached(SHELL_CACHE, "/"))?.text(), "saved release");
  });
});

test("installation rejects a personalized root document", async () => {
  const worker = createWorkerHarness({
    release: RELEASE,
    fetch: async () => new Response("<html>private shell</html>", {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "set-cookie": "session=private"
      }
    })
  });

  await assert.rejects(worker.dispatchExtendable("install"), /wildz_shell_unavailable/);
});

test("an incomplete worker install cannot replace the usable saved shell", async () => {
  const worker = createWorkerHarness({ release: RELEASE, fetch: async request =>
    new URL(request.url).pathname.startsWith("/_next/static/")
      ? new Response("missing chunk", { status: 404 })
      : new Response('<html><script src="/_next/static/new.js"></script></html>', { headers: { "content-type": "text/html" } })
  });
  await worker.putCached(SHELL_CACHE, "/", new Response("saved release", { headers: { "content-type": "text/html" } }));
  await assert.rejects(worker.dispatchExtendable("install"), /wildz_shell_asset_unavailable/);
  assert.equal(await (await worker.readCached(SHELL_CACHE, "/"))?.text(), "saved release");
});

test("only the shared update message activates a waiting worker", async () => {
  const worker = createWorkerHarness({ release: RELEASE });

  await worker.dispatchMessage({ type: "SKIP_WAITING" });
  assert.equal(worker.skippedWaiting, false);

  await worker.dispatchMessage({ type: "WILDZ_APPLY_UPDATE" });
  assert.equal(worker.skippedWaiting, true);
});

test("apply update keeps skipWaiting alive through the service-worker event", () => {
  const source = readFileSync("public/sw.js", "utf8");
  assert.match(source, /event\.waitUntil\(self\.skipWaiting\(\)\)/);
});

test("private care alerts are scheduled without entering the gameplay fetch path", () => {
  const source = readFileSync("public/sw.js", "utf8");
  assert.match(source, /WILDZ_CARE_SCHEDULE/);
  assert.match(source, /periodicsync/);
  assert.match(source, /showNotification/);
  assert.doesNotMatch(source, /SHELL_URLS\s*=\s*\[[^\]]*private-care-schedule/s);
});

test("network-only APIs are fetched but never cached", async () => {
  const worker = createWorkerHarness({
    release: RELEASE,
    fetch: async () => new Response('{"authenticated":false}', {
      headers: { "content-type": "application/json" }
    })
  });
  const request = {
    method: "GET",
    mode: "cors",
    url: "https://wildz.quest/api/auth/receiz/session"
  };

  const result = await worker.dispatchFetch(request);

  assert.equal(await result.response?.text(), '{"authenticated":false}');
  assert.equal(worker.fetchCalls.length, 1);
  assert.deepEqual(await worker.cacheKeys(PUBLIC_CACHE), []);
});

test("release-distinct shell assets are served cache-first", async () => {
  const worker = createWorkerHarness({
    release: RELEASE,
    fetch: async () => { throw new Error("shell assets should not need the network"); }
  });
  await worker.putCached(SHELL_CACHE, "/icons/icon-192.png", new Response("release icon"));

  const result = await worker.dispatchFetch({
    method: "GET",
    mode: "cors",
    url: "https://wildz.quest/icons/icon-192.png"
  });

  assert.equal(await result.response?.text(), "release icon");
  assert.equal(worker.fetchCalls.length, 0);
});

test("message push wakes closed PWAs with a private notification and delivers updates to open clients", async () => {
  const messages: unknown[] = [];
  const worker = createWorkerHarness({ clients: [{ url: "https://wildz.quest/", postMessage: (data) => messages.push(data), focus: async () => {}, navigate: async () => {} }] });
  const payload = { type: "wildz-message", messageId: "direct-message:123", recipientId: "@recipient", peer: { id: "@sender", handle: "Sender" }, title: "Sender messaged you", body: "Do not show private message text on the lock screen" };
  await worker.dispatchExtendable("push", { data: { json: () => payload } });
  assert.equal(messages.length, 1);
  assert.equal(worker.notifications.length, 1);
  assert.equal(worker.notifications[0].title, payload.title);
  assert.equal(worker.notifications[0].options.body, "Open Wildz to read your message.");
  assert.equal(worker.notifications[0].options.tag, "wildz-message:direct-message:123");
});

test("message notification clicks cold-open the addressed conversation", async () => {
  const worker = createWorkerHarness();
  let closed = false;
  await worker.dispatchExtendable("notificationclick", { notification: {
    tag: "wildz-message:123", data: { recipientId: "@recipient", peer: { id: "@sender", handle: "Sender & Friend" } }, close: () => { closed = true; }
  } });
  assert.equal(closed, true);
  const url = new URL(worker.openedWindows[0]);
  assert.equal(url.origin, "https://wildz.quest");
  assert.equal(url.searchParams.get("messages"), "1");
  assert.equal(url.searchParams.get("recipientId"), "@recipient");
  assert.equal(url.searchParams.get("peerHandle"), "Sender & Friend");
});

test("invalid message pushes do not display arbitrary notifications", async () => {
  const worker = createWorkerHarness();
  await worker.dispatchExtendable("push", { data: { json: () => { throw new Error("invalid JSON"); } } });
  await worker.dispatchExtendable("push", { data: { json: () => ({ type: "wildz-message", title: "Untrusted" }) } });
  assert.equal(worker.notifications.length, 0);
});

test("creation surfaces remain available offline after first use without caching account artifacts", async () => {
  let online=true,reads=0;
  const worker=createWorkerHarness({release:RELEASE,fetch:async()=>{reads++;if(!online)throw Error("offline");return new Response("wood-map",{headers:{"content-type":"image/webp"}});}});
  const request={method:"GET",mode:"cors",url:"https://wildz.quest/materials/creation/wood-normal-256.webp"};
  assert.equal(await (await worker.dispatchFetch(request)).response?.text(),"wood-map");
  online=false;
  assert.equal(await (await worker.dispatchFetch(request)).response?.text(),"wood-map");
  assert.equal(reads,1);
  online=true;
  await worker.dispatchFetch({...request,url:"https://wildz.quest/materials/creation/private-object.json"});
  assert.equal(await worker.readCached(SHELL_CACHE,"/materials/creation/private-object.json"),undefined);
});

test("installation caches lazy map and worker assets before offline readiness", async () => {
  let offline = false;
  const worker = createWorkerHarness({ release: RELEASE, shellAssets: "/_next/static/test-build/wildz-shell-assets.json", fetch: async request => {
    if (offline) throw new Error("offline");
    const path = new URL(request.url).pathname;
    if (path.endsWith("wildz-shell-assets.json")) return Response.json({ assets: ["/_next/static/chunks/map.js", "/_next/static/chunks/map-worker.js"] });
    if (path.startsWith("/_next/")) return new Response(path, { headers: { "content-type": "text/javascript" } });
    return new Response("<html>shell</html>", { headers: { "content-type": "text/html" } });
  } });
  await worker.dispatchExtendable("install");
  offline = true;
  for (const asset of ["map.js", "map-worker.js"]) {
    const { response } = await worker.dispatchFetch({ method: "GET", mode: "cors", url: `https://wildz.quest/_next/static/chunks/${asset}?dpl=opened-deployment` });
    assert.equal(await response?.text(), `/_next/static/chunks/${asset}`);
  }
});

test("an unavailable lazy source chunk prevents installing an incomplete offline shell", async () => {
  const worker = createWorkerHarness({ release: RELEASE, shellAssets: "/_next/static/test-build/wildz-shell-assets.json", fetch: async request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("wildz-shell-assets.json")) return Response.json({ assets: ["/_next/static/chunks/map.js"] });
    if (path.startsWith("/_next/")) return new Response("missing", { status: 404 });
    return new Response("<html>shell</html>", { headers: { "content-type": "text/html" } });
  } });
  await assert.rejects(worker.dispatchExtendable("install"), /wildz_shell_asset_unavailable/);
  assert.equal(await worker.readCached(SHELL_CACHE, "/"), undefined);
});

test("cold game, card, sound and neural assets stream before offline writes finish and reopen offline", async () => {
  for (const [path, type] of [
    ["/", "text/html"],
    ["/_next/static/chunks/game.js", "application/javascript"],
    ["/audio/wildz/step.mp3", "audio/mpeg"],
    ["/models/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx", "application/octet-stream"],
    ["/api/cards/wilds%3A123", "application/json"],
    ["/api/profiles/fern", "application/json"]
  ] as const) {
    let finish!: () => void;
    const stream = new ReadableStream<Uint8Array>({start(controller) {
      controller.enqueue(new Uint8Array([1]));
      finish = () => { controller.enqueue(new Uint8Array([2])); controller.close(); };
    }});
    let offline = false;
    const worker = createWorkerHarness({fetch: async () => {
      if (offline) throw Error("offline");
      return new Response(stream, {headers: {
        "content-type":type, "cache-control":"public", "x-wildz-public-projection":"sanitized"
      }});
    }});
    const request = path === "/" ? {method:"GET",mode:"navigate",url:"https://wildz.quest/"} :
      new Request("https://wildz.quest"+path,{credentials:"omit"});
    const pending = worker.dispatchFetch(request,{waitForBackground:false});
    const immediate = await Promise.race([pending,new Promise<null>(resolve => setTimeout(()=>resolve(null),250))]);
    finish();
    await (await pending).background;
    assert.ok(immediate, path);
    assert.equal(immediate.waitCount,1,path);
    assert.deepEqual(await immediate.response?.bytes(),new Uint8Array([1,2]),path);
    offline = true;
    assert.deepEqual(await (await worker.dispatchFetch(request)).response?.bytes(),new Uint8Array([1,2]),path);
  }
});

test("PWA voice installation and live speech share a pinned download and release the original stream",async()=>{
  const url = "https://wildz.quest/models/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx";
  let begin!:()=>void, headers!:()=>void, close!:()=>void;
  const started = new Promise<void>(resolve=>{begin=resolve;});
  const ready = new Promise<void>(resolve=>{headers=resolve;});
  const worker = createWorkerHarness({fetch:async req=>{
    if(req.url!==url)return new Response("asset");
    begin();
    await ready;
    return new Response(new ReadableStream<Uint8Array>({start(controller){
      controller.enqueue(new Uint8Array([1]));
      close=()=>controller.close();
    }}));
  }});
  const install = worker.dispatchMessage({type:"WILDZ_PREPARE_LOCAL_VOICE"});
  await started;
  const live=worker.dispatchFetch(new Request(url),{waitForBackground:false});
  await new Promise<void>(resolve=>setImmediate(resolve));
  headers();
  const immediate=await Promise.race([live,new Promise<null>(resolve=>setTimeout(()=>resolve(null),250))]);
  close();
  await install;
  assert.ok(immediate);
  assert.deepEqual(await immediate.response?.bytes(),new Uint8Array([1]));
  assert.deepEqual(await (await worker.dispatchFetch(new Request(url))).response?.bytes(),new Uint8Array([1]));
  assert.equal(worker.fetchCalls.filter(req=>req.url===url).length,1);
});

test("failed acoustic downloads are retryable and partial responses never become installed models",async()=>{
  const url="https://wildz.quest/models/onnx-community/Kokoro-82M-v1.0-ONNX/config.json";
  let attempts=0;
  const worker=createWorkerHarness({fetch:async req=>{
    if(req.headers?.has("range"))return new Response("slice",{status:206});
    if(++attempts===1)return new Response("offline",{status:503});
    return new Response("full");
  }});
  assert.equal((await worker.dispatchFetch(new Request(url))).response?.status,503);
  assert.equal((await worker.dispatchFetch(new Request(url,{headers:{Range:"bytes=0-4"}}))).response?.status,206);
  assert.equal(await (await worker.dispatchFetch(new Request(url))).response?.text(),"full");
  assert.equal(await (await worker.dispatchFetch(new Request(url))).response?.text(),"full");
  assert.equal(attempts,2);
});

test("live atlas and heartbeat go directly to the browser network without keeping an updating worker busy", async () => {
  const worker = createWorkerHarness({ release: RELEASE });
  for (const [method, path] of [["GET","atlas?x=1&z=2"],["POST","multiplayer/session"]] as const) {
    const request = {method, mode:"cors", url:"https://wildz.quest/api/wilds/"+path};
    const result = await worker.dispatchFetch(request);
    assert.equal(result.response, undefined);
    assert.equal(result.waitCount, 0);
  }
  assert.equal(worker.fetchCalls.length, 0);
  assert.deepEqual(await worker.cacheKeys(PUBLIC_CACHE), []);
  assert.deepEqual(await worker.cacheKeys(SHELL_CACHE), []);
});

test("first offline reopen retains world surfaces that painted before control, even if one was unavailable", async () => {
  let online=true;
  const worker=createWorkerHarness({release:RELEASE,fetch:async request=>{
    if (!online) throw Error("offline");
    const path=new URL(request.url).pathname;
    if (path==="/" || path==="/offline") return new Response("<html></html>",{headers:{"content-type":"text/html"}});
    if (path.endsWith("scales.webp")) throw Error("unavailable");
    return new Response(path,{headers:{"content-type":path.endsWith("svg")?"image/svg+xml":"image/webp"}});
  }});
  await worker.dispatchExtendable("install");
  online=false;
  const count=worker.fetchCalls.length;
  for (const path of ["/images/market/forest-header.webp","/textures/wilds-forest-loam.webp","/textures/wilds-fur.webp","/brand/explorer-pack-badge.svg","/brand/phi-network-rainbow.svg"]) {
    const result=await worker.dispatchFetch({method:"GET",mode:"cors",url:"https://wildz.quest"+path});
    assert.equal(await result.response?.text(),path);
  }
  assert.equal(worker.fetchCalls.length,count);
  assert.equal(await worker.readCached(SHELL_CACHE,"/textures/wilds-scales.webp"),undefined);
});

test("the arena and explorer retain each public surface offline without admitting unrelated images", async () => {
  let offline = false;
  const worker = createWorkerHarness({release:RELEASE, fetch: async request => {
    if (offline) throw new Error("offline");
    return new Response(request.url,{headers:{"content-type":"image/webp"}});
  }});
  const names = ["forest-loam","limestone","cloth","leather","fur","scales","lantern"];
  const load = (name:string) => worker.dispatchFetch({
    method:"GET",mode:"cors",url:"https://wildz.quest/textures/wilds-"+name+".webp"
  });
  for (const name of [...names,"custom"]) await load(name);
  offline = true;
  for (const name of names) {
    assert.equal(await (await load(name)).response?.text(),"https://wildz.quest/textures/wilds-"+name+".webp");
  }
  assert.equal((await worker.cacheKeys(SHELL_CACHE)).length,names.length);
});

test("only the shipped Market backdrop joins shell storage on first use",async()=>{
  let offline=false;
  const worker=createWorkerHarness({release:RELEASE,fetch:async request=>{
    if(offline)throw new Error("offline");
    return new Response(request.url,{headers:{"content-type":"image/webp"}});
  }});
  const load=(name:string)=>worker.dispatchFetch({method:"GET",mode:"cors",url:"https://wildz.quest/images/market/"+name+".webp"});
  await load("forest-header");
  await load("other");
  offline=true;
  assert.equal(await (await load("forest-header")).response?.text(),"https://wildz.quest/images/market/forest-header.webp");
  assert.equal((await worker.cacheKeys(SHELL_CACHE)).length,1);
});

test("parallel startup scripts share the cache open, keep separate contents and recover after an open fails", async () => {
  const worker = createWorkerHarness({ release: RELEASE, fetch: async () => { throw Error("offline"); } });
  const paths = ["/_next/static/chunks/a.js", "/_next/static/chunks/b.js"];
  for (const path of paths) await worker.putCached(SHELL_CACHE, path, new Response(path));
  const read = async (path: string) => (await worker.dispatchFetch({
    method: "GET", mode: "cors", url: "https://wildz.quest" + path
  })).response?.text();
  const open = worker.caches.open;
  let opens = 0;
  worker.caches.open = async name => {
    if (++opens === 2) throw Error("transient open");
    return open(name);
  };
  assert.deepEqual(await Promise.all(paths.map(read)), paths);
  assert.equal(opens, 1);
  await assert.rejects(read(paths[0]), /transient open/);
  assert.equal(await read(paths[1]), paths[1]);
  assert.equal(opens, 3);
  assert.equal(worker.fetchCalls.length, 0);
});

test("card funding and Studio wallet checks go straight to the network and never enter PWA caches",async()=>{
  const worker=createWorkerHarness({release:RELEASE});
  for(const [method,path] of [
    ["POST","market/purchases/funding"],["POST","wilds/wardrobe/purchase"],
    ["GET","auth/wildz/wallet-authority?purpose=market-funding"],
    ["POST","auth/wildz/wallet-authority?purpose=market-funding&studio=1"]
  ] as const){
    const result=await worker.dispatchFetch({method,mode:"cors",url:"https://wildz.quest/api/"+path});
    assert.equal(result.response,undefined);
    assert.equal(result.waitCount,0);
  }
  assert.equal(worker.fetchCalls.length,0);
  assert.deepEqual(await worker.cacheKeys(PUBLIC_CACHE),[]);
  assert.deepEqual(await worker.cacheKeys(SHELL_CACHE),[]);
});

test("reopening a shell with the same strong ETag avoids a second scan of startup chunks", async () => {
  for(const tag of ['"release"', 'W/"release"']) {
    const html = '<script src="/_next/static/chunks/start.js"></script>';
    const headers = {"content-type":"text/html",etag:tag};
    const worker = createWorkerHarness({release:RELEASE, fetch:async request =>
      new URL(request.url).pathname === "/" ? new Response(html,{headers}) : new Response("chunk")});
    await worker.putCached(SHELL_CACHE,"/",new Response(html,{headers}));
    const launch = await worker.dispatchFetch({method:"GET",mode:"navigate",url:"https://wildz.quest/"});
    assert.equal(await launch.response?.text(),html);
    assert.equal(worker.fetchCalls.length,tag.startsWith("W/") ? 2 : 1);
  }
});

test("a manifest-bound game launch keeps the installed shell until the prepared worker is accepted", async () => {
  const worker = createWorkerHarness({
    release: RELEASE, shellAssets: "/_next/static/qa-a/wildz-shell-assets.json",
    fetch: async () => new Response("next release", { headers: { "content-type": "text/html" } })
  });
  await worker.putCached(SHELL_CACHE, "/", new Response("installed release", { headers: { "content-type": "text/html" } }));
  for (const url of ["https://wildz.quest/", "https://wildz.quest/?messages=1"]) {
    const result = await worker.dispatchFetch({ method: "GET", mode: "navigate", url });
    assert.equal(await result.response?.text(), "installed release");
  }
  assert.equal(worker.fetchCalls.length, 0);
});

test("reopening checks field voice keys without opening cached audio responses", async () => {
  const worker = createWorkerHarness({ fetch: async () => new Response("sample") });
  const prepare = () => worker.dispatchMessage({ type: "WILDZ_PREPARE_FIELD_VOICE" });
  await prepare();
  const count = worker.fetchCalls.length;
  assert.ok(count > 1);
  const open = worker.caches.open;
  let responses = 0;
  worker.caches.open = async name => {
    const cache = await open(name);
    return { ...cache, match: request => { responses++; return cache.match(request); } };
  };
  await prepare();
  assert.equal(responses, 0);
  assert.equal(worker.fetchCalls.length, count);
  assert.equal(await (await worker.dispatchFetch(new Request(worker.fetchCalls[0].url))).response?.text(), "sample");
  assert.equal(responses, 1);
});

test("Receiz pushes route only to the bound Wildz player and never expose content or navigate a running game", async () => {
  const messages:unknown[] = [];
  const worker = createWorkerHarness();
  const recipientUserId="11111111-1111-4111-8111-111111111111";
  const data={source:"receiz.chat",kind:"message",recipientUserId,conversationId:"22222222-2222-4222-8222-222222222222",
    messageId:"33333333-3333-4333-8333-333333333333",body:"Private text",url:"https://example.test"};
  const bind = (owner:string)=>worker.putCached("wildz-private-push-owner-v1","/__wildz/push-owner",Response.json({recipientUserId:owner,actorId:"alice.receiz.id"}));
  await bind(recipientUserId);
  await worker.dispatchExtendable("push",{data:{json:()=>data}});
  const notification=worker.notifications[0]!;
  assert.equal(notification.title,"New message");
  assert.doesNotMatch(JSON.stringify(notification),/Private text|example.test/);
  const click = ()=>worker.dispatchExtendable("notificationclick",{notification:{...notification.options,close:()=>messages.push("closed")}});
  await click();
  assert.equal(new URL(worker.openedWindows[0]!).searchParams.get("conversationId"),data.conversationId);
  const warm = createWorkerHarness({clients:[{url:"https://wildz.quest/", postMessage:value=>messages.push(value),
    focus:async()=>{messages.push("focused");},navigate:async()=>{assert.fail("must not reload an active game");}}]});
  await warm.putCached("wildz-private-push-owner-v1","/__wildz/push-owner",Response.json({recipientUserId,actorId:"alice.receiz.id"}));
  await warm.dispatchExtendable("notificationclick",{notification:{...notification.options,close:()=>{}}});
  assert.equal(messages.at(-1),"focused");
  assert.equal((messages.at(-2) as {conversationId:string}).conversationId,data.conversationId);
  assert.equal(warm.openedWindows.length,0);
  await bind(data.conversationId);
  await click();
  assert.equal(worker.openedWindows.length,1);
  await worker.dispatchExtendable("push",{data:{json:()=>data}});
  assert.equal(worker.notifications[1]?.options.data,undefined);
});
