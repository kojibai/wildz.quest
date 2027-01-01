const WILDZ_APPLY_UPDATE_MESSAGE = "WILDZ_APPLY_UPDATE";
const WILDZ_CARE_SCHEDULE_MESSAGE = "WILDZ_CARE_SCHEDULE";
const WILDZ_PREPARE_LOCAL_VOICE_MESSAGE = "WILDZ_PREPARE_LOCAL_VOICE";
const CARE_SCHEDULE_CACHE = "wildz-private-care-schedule-v1";
const CARE_SCHEDULE_URL = "/__wildz/private-care-schedule";
const CARE_LEVELS = new Set(["needs-care", "urgent", "sick", "dead"]);
const release = new URL(self.location.href).searchParams.get("release") || "v3.0.0";
const versionedShell = new URL(self.location.href).searchParams.has("shellAssets");
const SHELL_CACHE = `wildz-shell-${release}`;
const PUBLIC_CACHE = `wildz-public-${release}`;
const AUDIO_CACHE = "wildz-audio-dcf17ad4caf7";
const LOCAL_VOICE_CACHE = "wildz-local-proof-voice-kokoro82m-q8-v1";
const LOCAL_VOICE_READY_URL = "/__wildz/local-proof-voice-ready";
let localVoicePreparationPromise = null;
const FIELD_VOICE_URLS = [
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/038605d0ea92d5da3434.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/086f079df5aeb8ba51b3.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/6a5000241d867d73e61d.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/9a2288ebded1151ba2cc.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/688c1ed6cf33fadc032b.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/45ef200353e635429cce.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/4cb10c6cb4270e0884c3.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/b6887d7ac1a4c4c23259.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/d9821b4d69b085c84881.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/d25735fe9a5b1ee3274a.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/05258fbe4e2339d5e045.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/ee731d5832c732a77f1e.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/743f7054574e2c564c10.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/ba9f8610d0b7c2c7f50e.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/970ae97f8368bfa7f5f0.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/541bced652138ebc6548.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/ec2fafbe895307c396a2.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/3b3d5f253b02a062e0ca.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/8162afad04764269a1c9.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/5c5649981fdb3c609379.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/fdc69364eb6d080deed1.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/4c5a8ab1f7eda7d75bef.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/62a7de02b98c0386bfbb.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/field/9fb753930777eebc1bc9.bin"
];
const LOCAL_VOICE_URLS = [
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/config.json",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/tokenizer.json",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/tokenizer_config.json",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/wildz-manifest.json",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/voices/af_heart.bin",
  "/models/onnx-community/Kokoro-82M-v1.0-ONNX/voices/am_michael.bin",
  "/vendor/onnxruntime/ort-wasm-simd-threaded.mjs",
  "/vendor/onnxruntime/ort-wasm-simd-threaded.wasm",
  "/vendor/onnxruntime/ort-wasm-simd-threaded.jsep.mjs",
  "/vendor/onnxruntime/ort-wasm-simd-threaded.jsep.wasm"
];
const SHELL_URLS = [
  "/snarkjs.min.js",
  "/zk/document_seal_proof_final.zkey",
  "/zk/document_seal_proof_js/sigil_proof.wasm",
  "/",
  "/offline",
  "/brand/wildz-mark.svg",
  "/brand/wildz-wordmark.svg",
  "/icons/icon-180.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];
// The first world often paints before this worker controls the page. Reuse
// these public surfaces on the first offline reopen, even without a second
// online navigation. Optional art must never reject a shell installation.
const WORLD_SURFACES = [
  "/images/market/forest-header.webp",
  "/brand/explorer-pack-badge.svg",
  "/brand/phi-network-rainbow.svg",
  ...["forest-loam","limestone","cloth","leather","fur","scales","lantern"].map(name => "/textures/wilds-" + name + ".webp")
];
const PUBLIC_DOCUMENT = /^\/(?:cards\/[^/]+|u\/[^/]+)\/?$/;
// Bare public handles share the document policy with /u/ links. Keep
// application routes and authenticated or non-navigation requests out.
const PROFILE_PATH = /^\/(?!(?:about|api|c|cards|claim|guide|laws|market|offline|qa-entry|test-fixtures|u|wallet)\/?$)[a-z0-9][a-z0-9._-]{0,63}\/?$/;
const CARD_GET = /^\/api\/cards\/[^/]+(?:\/image)?\/?$/;
const PUBLIC_PROFILE_GET = /^\/api\/profiles\/[^/]+\/?$/;
const NETWORK_ONLY_PREFIXES = [
  "/api/auth",
  "/api/wilds",
  "/api/market",
  "/api/receiz",
  "/api/document-verify"
];

function isImmutableShellAsset(pathname) {
  return pathname === "/snarkjs.min.js"
    || pathname.startsWith("/zk/")
    || pathname.startsWith("/_next/static/")
    || pathname.startsWith("/brand/")
    || pathname.startsWith("/icons/")
    || WORLD_SURFACES.includes(pathname)
    || /^\/materials\/creation\/(?:wood|stone)-(?:diff|normal|rough)-(?:256|512)\.webp$/.test(pathname)
    || /^\/models\/creation-kit\/v1\/(?:stone-wall|timber-deck|timber-table|wood-axe|trail-rifle)\.glb$/.test(pathname);
}

function isWildzAudio(pathname) {
  return pathname.startsWith("/audio/wildz/");
}

function isLocalVoiceAsset(pathname) {
  return pathname.startsWith("/models/onnx-community/Kokoro-82M-v1.0-ONNX/")
    || pathname.startsWith("/vendor/onnxruntime/");
}

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function hasAuthorization(request) {
  return request.headers?.has("authorization") === true;
}

function classifyWildzRequest(request, url = new URL(request.url)) {
  if (request.method !== "GET" || hasAuthorization(request)) return "network-only";
  if (url.pathname === "/" || url.pathname === "/offline" || isImmutableShellAsset(url.pathname)) {
    return "shell";
  }
  if (isWildzAudio(url.pathname)) return "audio";
  if (isLocalVoiceAsset(url.pathname)) return "local-voice";
  if (request.mode === "navigate" && (PUBLIC_DOCUMENT.test(url.pathname)
    || (!url.search && PROFILE_PATH.test(url.pathname)))) return "public-document";
  if (request.credentials === "omit" && PUBLIC_PROFILE_GET.test(url.pathname)) return "public-profile-get";
  if (CARD_GET.test(url.pathname)) return "card-get";
  if (NETWORK_ONLY_PREFIXES.some((prefix) => matchesPrefix(url.pathname, prefix))) return "network-only";
  return "network-only";
}

function hasWildcardVary(response) {
  return (response.headers.get("vary") ?? "")
    .split(",")
    .some((value) => value.trim() === "*");
}

function isBaseCacheable(response) {
  const cacheControl = response.headers.get("cache-control")?.toLowerCase() ?? "";
  return response.ok
    && response.type !== "opaque"
    && !response.redirected
    && !cacheControl.includes("no-store")
    && !cacheControl.includes("private")
    && !response.headers.has("set-cookie")
    && !hasWildcardVary(response);
}

function isCacheableDocument(response) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  return isBaseCacheable(response) && contentType.includes("text/html");
}

function isCacheableCard(response) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  return isBaseCacheable(response)
    && (contentType.includes("application/json") || contentType.startsWith("image/"));
}

function isCacheablePublicProfile(response) {
  const cacheControl = response.headers.get("cache-control")?.toLowerCase() ?? "";
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  return isBaseCacheable(response)
    && cacheControl.split(",").some((value) => value.trim() === "public")
    && contentType.includes("application/json")
    && response.headers.get("x-wildz-public-projection") === "sanitized";
}

async function installPublicShell() {
  const cache = await caches.open(SHELL_CACHE);
  const [shellDocuments] = await Promise.all([
    fetchShellDocuments(),
    cache.addAll(SHELL_URLS.filter((url) => url !== "/" && url !== "/offline"))
  ]);
  await Promise.all([
    cacheShellBuildAssets(cache, shellDocuments.map(document => document.html).join("\n")).then(() => cacheLazyShellAssets(cache)),
    cacheWorldSurfaces(cache)
  ]);
  await Promise.all(shellDocuments.map(({ pathname, response }) => cache.put(pathname, response)));
}

async function fetchShellDocuments() {
  return Promise.all(["/", "/offline"].map(async (pathname) => {
    const request = new Request(`${self.location.origin}${pathname}`, {
      cache: "no-store",
      credentials: "omit"
    });
    const response = await fetch(request);
    if (!isCacheableDocument(response) || response.headers.has("set-cookie")) {
      throw new Error("wildz_shell_unavailable");
    }
    const html = await response.clone().text();
    return { pathname, response, html };
  }));
}

async function cacheWorldSurfaces(cache) {
  const signal = globalThis.AbortSignal?.timeout?.(2500);
  const surfaces = [...WORLD_SURFACES];
  await Promise.all(Array.from({length:2}, async () => {
    while (surfaces.length && !signal?.aborted) {
      const path = surfaces.pop();
      try {
        if (await cache.match(path)) continue;
        const request = new Request(self.location.origin + path, {credentials:"omit", priority:"low", signal});
        const asset = await fetch(request);
        if (isBaseCacheable(asset) && asset.headers.get("content-type")?.startsWith("image/")) {
          await cache.put(path, asset);
        }
      } catch { /* The first controlled visit can still cache the missing surface. */ }
    }
  }));
}

// Reuse the browser's HTTP cache only for content-addressed Next assets.
// Each release still populates its own complete offline cache before activation.
function shellAssetRequest(url) {
  const immutable = /[.-][a-f0-9]{16,}\.(?:js|css)$/.test(new URL(url).pathname);
  return new Request(url, { cache: immutable ? "default" : "reload", credentials: "omit" });
}

async function cacheLazyShellAssets(cache) {
  const path = new URL(self.location.href).searchParams.get("shellAssets");
  if (!path) return;
  if (!/^\/_next\/static\/[a-zA-Z0-9_-]+\/wildz-shell-assets\.json$/.test(path)) throw new Error("wildz_shell_manifest_invalid");
  const response = await fetch(new Request(new URL(path, self.location.origin), { cache: "no-store", credentials: "omit" }));
  if (!isBaseCacheable(response)) throw new Error("wildz_shell_manifest_unavailable");
  const manifest = await response.json();
  if (!Array.isArray(manifest.assets) || manifest.assets.some(path => typeof path !== "string" || !/^\/_next\/static\/[a-zA-Z0-9_./\[\]-]+\.(?:js|css)$/.test(path) || path.includes("..")))
    throw new Error("wildz_shell_manifest_invalid");
  const remaining = [...new Set(manifest.assets)];
  await Promise.all(Array.from({ length: Math.min(4, remaining.length) }, async () => {
    while (remaining.length) {
      const path = remaining.pop();
      if (await cache.match(path)) continue;
      const asset = await fetch(shellAssetRequest(new URL(path, self.location.origin)));
      if (!isBaseCacheable(asset)) throw new Error("wildz_shell_asset_unavailable");
      await cache.put(path, asset);
    }
  }));
}

async function activateCurrentCaches() {
  // Installation already populated this release. Claim clients in parallel
  // with old-cache removal. Activation still waits for both operations.
  await Promise.all([self.clients.claim(), removeOldCaches()]);
}

async function removeOldCaches() {
  const keys = await caches.keys();
  await Promise.all(keys
    .filter((key) => (
      key.startsWith("wildz-shell-") || key.startsWith("wildz-public-")
      || key.startsWith("wildz-audio-") || key.startsWith("wildz-local-proof-voice-")
    ) && key !== SHELL_CACHE && key !== PUBLIC_CACHE && key !== AUDIO_CACHE && key !== LOCAL_VOICE_CACHE)
    .map((key) => caches.delete(key)));
}

async function offlineResponse() {
  const cache = await caches.open(SHELL_CACHE);
  return await cache.match("/offline") || Response.error();
}

async function cacheShellBuildAssets(cache, html) {
  const assets = [...html.matchAll(/(?:src|href)=["'](\/_next\/static\/[^"']+)["']/g)]
    .map((match) => new URL(match[1], self.location.origin).href);
  await Promise.all([...new Set(assets)].map(async (assetUrl) => {
    const cacheKey = new URL(assetUrl).pathname;
    if (await cache.match(cacheKey)) return;
    const assetRequest = shellAssetRequest(assetUrl);
    const asset = await fetch(assetRequest);
    if (!isBaseCacheable(asset)) throw new Error("wildz_shell_asset_unavailable");
    await cache.put(cacheKey, asset);
  }));
}

async function refreshShellDocument(cache, cacheKey, request, cached) {
  const response = await fetch(request);
  if (!isCacheableDocument(response)) return;
  // A byte-identical document already has its complete build. Avoid racing
  // startup script reads with another full shell scan and a cache write.
  const tag = response.headers.get("etag");
  if (tag && tag.startsWith('"') && tag === cached.headers.get("etag")) return;
  await cacheShellBuildAssets(cache, await response.clone().text());
  // Keep the last usable document until every referenced build asset is saved.
  await cache.put(cacheKey, response);
}

// Give the browser the original stream as soon as headers arrive. Cache
// persistence may finish later or fail (for example on a full device).
function saveInBackground(event, cache, key, response) {
  event.waitUntil(cache.put(key, response.clone()).catch(() => undefined));
}

// Concurrent script requests share one open, never a response. Drop the
// promise on settlement so a failed open or evicted cache can recover.
let openingShell;
function openShellForRead() {
  return openingShell ??= caches.open(SHELL_CACHE).finally(() => { openingShell = undefined; });
}

async function shellCacheFirst(request, url, event) {
  const cache = await openShellForRead();
  const cacheKey = url.pathname === "/" || url.pathname.startsWith("/_next/static/") ? url.pathname : request;
  const cached = await cache.match(cacheKey);
  if (request.mode === "navigate") {
    if (cached) {
      // A manifest-bound release owns its entire game shell. Refreshing "/"
      // in place could silently install the next document over this build.
      // The controller discovers and prepares that release separately.
      if (versionedShell && cacheKey === "/") return cached;
      event.waitUntil(refreshShellDocument(cache, cacheKey, request, cached).catch(() => undefined));
      return cached;
    }
    try {
      const response = await fetch(request);
      if (isCacheableDocument(response)) saveInBackground(event, cache, cacheKey, response);
      return response;
    } catch {
      return await cache.match(cacheKey) || await offlineResponse();
    }
  }
  if (cached) return cached;

  const response = await fetch(request);
  if (isBaseCacheable(response)) saveInBackground(event, cache, cacheKey, response);
  return response;
}

// Public delivery never waits for storage, including a cold or denied open.
// Clone before returning the stream, then persist only eligible responses.
async function publicNetworkFirst(request, event, cacheable) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cached = await caches.open(PUBLIC_CACHE).then(cache => cache.match(request)).catch(() => undefined);
    if (cached) return cached;
    return request.mode === "navigate" ? offlineResponse() : Response.error();
  }
  if (cacheable(response)) {
    const copy = response.clone();
    event.waitUntil(caches.open(PUBLIC_CACHE).then(cache => cache.put(request, copy)).catch(() => undefined));
  }
  return response;
}

async function networkOnly(request) {
  try {
    return await fetch(request);
  } catch (error) {
    if (request.mode === "navigate") return await offlineResponse();
    throw error;
  }
}

async function audioCacheFirst(request, event) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isBaseCacheable(response)) saveInBackground(event, cache, request, response);
    return response;
  } catch {
    return Response.error();
  }
}

// The PWA installer and acoustic worker often ask for the same pinned
// asset during launch. Share only public full-file GETs. The installer
// follows the write through completion, while the player streams immediately.
const voiceDownloads = new Map();

function voiceDownload(cache, url, event) {
  let task = voiceDownloads.get(url);
  if (!task) {
    const request = new Request(url, { credentials: "omit", cache: event ? "default" : "reload" });
    const response = fetch(request);
    const saved = response.then(asset => {
      if (!isBaseCacheable(asset) || asset.status !== 200) throw new Error("wildz_local_voice_payload_unavailable");
      // Only tee when there is already a playback consumer. An unused clone
      // could retain the entire 88 MiB acoustic graph on mobile.
      task.writing = true;
      return cache.put(request, task.claimed ? asset.clone() : asset);
    }).finally(() => voiceDownloads.delete(url));
    task = { response, saved, claimed:false, writing:false };
    voiceDownloads.set(url, task);
  }
  if (!event) return task.saved;
  event.waitUntil(task.saved.catch(() => undefined));
  if (!task.claimed && !task.writing) {
    task.claimed = true;
    return task.response;
  }
  // An earlier request is already consuming this stream. Reopen its complete
  // stored copy, with a fresh public GET if the write failed or was evicted.
  return task.saved.then(() => cache.match(url)).catch(() => null)
    .then(cached => cached ?? fetch(new Request(url, { credentials: "omit" })));
}

async function localVoiceCacheFirst(request, event) {
  const url = new URL(request.url);
  if (request.headers?.has("range")) return fetch(request);
  const cache = await caches.open(LOCAL_VOICE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  if ((LOCAL_VOICE_URLS.includes(url.pathname) || FIELD_VOICE_URLS.includes(url.pathname)) && !url.search) {
    return voiceDownload(cache, request.url, event);
  }
  const response = await fetch(request);
  if (isBaseCacheable(response)) saveInBackground(event, cache, request, response);
  return response;
}

async function cacheVoiceFiles(paths) {
  const cache = await caches.open(LOCAL_VOICE_CACHE);
  for (const pathname of paths) {
    const request = new Request(`${self.location.origin}${pathname}`, {
      cache: "reload",
      credentials: "omit"
    });
    // Installation needs only the key. Do not open the cached model or
    // each field recording as a Response when the PWA returns to play.
    if ((await cache.keys(request)).length) continue;
    await voiceDownload(cache, request.url);
  }
}

async function populateLocalVoicePayload() {
  const cache = await caches.open(LOCAL_VOICE_CACHE);
  if (await cache.match(LOCAL_VOICE_READY_URL)) return;
  await cacheVoiceFiles(LOCAL_VOICE_URLS);
  await cache.put(LOCAL_VOICE_READY_URL, new Response("ready", {
    headers: { "content-type": "text/plain", "cache-control": "no-store" }
  }));
}

function prepareLocalVoicePayload() {
  if (localVoicePreparationPromise) return localVoicePreparationPromise;
  const operation = populateLocalVoicePayload().finally(() => {
    if (localVoicePreparationPromise === operation) localVoicePreparationPromise = null;
  });
  localVoicePreparationPromise = operation;
  return operation;
}

self.addEventListener("install", (event) => {
  event.waitUntil(installPublicShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activateCurrentCaches());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === WILDZ_APPLY_UPDATE_MESSAGE) {
    event.waitUntil(self.skipWaiting());
  }
  if (event.data?.type === WILDZ_CARE_SCHEDULE_MESSAGE) {
    event.waitUntil((async () => {
      const cache = await caches.open(CARE_SCHEDULE_CACHE);
      const priorResponse = await cache.match(`${CARE_SCHEDULE_URL}:notified`);
      const prior = await priorResponse?.json().catch(() => null);
      const notifiedIds = new Set(Array.isArray(prior?.notifiedIds) ? prior.notifiedIds.filter((id) => typeof id === "string").slice(-256) : []);
      const entries = (Array.isArray(event.data.entries) ? event.data.entries : []).filter((entry) => (
        entry && typeof entry.id === "string" && entry.id.length <= 240
        && typeof entry.assetId === "string" && entry.assetId.length <= 160
        && typeof entry.name === "string" && entry.name.length <= 80
        && typeof entry.body === "string" && entry.body.length <= 240
        && CARE_LEVELS.has(entry.level)
        && Number.isFinite(Date.parse(entry.notifyAt))
      )).slice(0, 128).map((entry) => ({
        id: entry.id,
        assetId: entry.assetId,
        name: entry.name,
        body: entry.body,
        level: entry.level,
        notifyAt: new Date(entry.notifyAt).toISOString()
      }));
      await cache.put(CARE_SCHEDULE_URL, new Response(JSON.stringify({ entries }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      }));
      await cache.put(`${CARE_SCHEDULE_URL}:notified`, new Response(JSON.stringify({ notifiedIds: [...notifiedIds] }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      }));
    })());
  }
  if (event.data?.type === WILDZ_PREPARE_LOCAL_VOICE_MESSAGE) {
    event.waitUntil(prepareLocalVoicePayload());
  }
  if (event.data?.type === "WILDZ_PREPARE_FIELD_VOICE" || event.data?.type === WILDZ_PREPARE_LOCAL_VOICE_MESSAGE) {
    // Existing installations can already have the large model's ready marker.
    // These smaller files have independent, content-addressed cache entries.
    event.waitUntil(cacheVoiceFiles(FIELD_VOICE_URLS).catch(() => undefined));
  }
});

async function notifyDueCreatureCare() {
  const cache = await caches.open(CARE_SCHEDULE_CACHE);
  const response = await cache.match(CARE_SCHEDULE_URL);
  const notifiedResponse = await cache.match(`${CARE_SCHEDULE_URL}:notified`);
  const schedule = await response?.json().catch(() => null);
  const notifiedState = await notifiedResponse?.json().catch(() => null);
  const notifiedIds = new Set(Array.isArray(notifiedState?.notifiedIds) ? notifiedState.notifiedIds : []);
  const now = Date.now();
  const due = Array.isArray(schedule?.entries)
    ? schedule.entries.filter((entry) => Number.isFinite(Date.parse(entry.notifyAt)) && Date.parse(entry.notifyAt) <= now && !notifiedIds.has(entry.id)).slice(0, 3)
    : [];
  for (const entry of due) {
    await self.registration.showNotification(`${entry.name} needs you`, {
      body: entry.body,
      tag: `wildz-care:${entry.assetId}:${entry.level}`,
      renotify: false,
      data: { url: "/", assetId: entry.assetId }
    });
    notifiedIds.add(entry.id);
  }
  if (due.length) await cache.put(`${CARE_SCHEDULE_URL}:notified`, new Response(JSON.stringify({ notifiedIds: [...notifiedIds].slice(-256) }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  }));
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "wildz-creature-care") event.waitUntil(notifyDueCreatureCare());
});

// A display selector only. Neither the payload nor this preference grants
// access to chat. The signed-in client resolves membership on a click.
const pushUuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
async function pushOwner(recipient) {
  try {
    const cache = await caches.open("wildz-private-push-owner-v1");
    const binding = await (await cache.match("/__wildz/push-owner"))?.json();
    if (binding?.recipientUserId === recipient && pushUuid.test(recipient) && typeof binding.actorId === "string") return binding.actorId;
  } catch { /* A missing selector cannot enable private routing. */ }
  return null;
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let payload;
    try { payload = event.data?.json(); } catch { return; }
    if (payload?.source === "receiz.chat") {
      const owner = await pushOwner(payload.recipientUserId);
      const addressed = owner && payload.kind === "message" && pushUuid.test(payload.conversationId) && pushUuid.test(payload.messageId);
      if (!addressed) {
        await self.registration.showNotification("Receiz", { body:"Open Receiz to check your notifications.", tag:"receiz-update" });
        return;
      }
      const data = {type:"wildz-message-open", recipientId:owner, recipientUserId:payload.recipientUserId,
        conversationId:payload.conversationId, messageId:payload.messageId};
      const windows = await self.clients.matchAll({type:"window", includeUncontrolled:true});
      for (const client of windows) client.postMessage({type:"wildz-message",recipientId:owner});
      await self.registration.showNotification("New message", {
        body:"Open Wildz to read your message.", icon:"/icons/icon-192.png",
        tag:"wildz-message:"+payload.messageId, data
      });
      return;
    }
    if (payload?.type !== "wildz-message" || typeof payload.messageId !== "string"
      || typeof payload.recipientId !== "string" || typeof payload.peer?.id !== "string"
      || typeof payload.peer?.handle !== "string") return;
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage(payload);
    // userVisibleOnly subscriptions require a visible OS notification for every push.
    await self.registration.showNotification(String(payload.title || "New Wildz message").slice(0, 160), {
      body: "Open Wildz to read your message.", icon: "/icons/icon-192.png",
      tag: `wildz-message:${payload.messageId}`, data: {
        type: "wildz-message-open", recipientId: payload.recipientId, peer: payload.peer
      }
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  const isMessage = event.notification?.tag?.startsWith("wildz-message:");
  if (!isMessage && !event.notification?.tag?.startsWith("wildz-care:")) return;
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
    const data = event.notification.data;
    const url = new URL("/", self.location.origin);
    if (isMessage && data.conversationId) {
      if (await pushOwner(data.recipientUserId) !== data.recipientId || !pushUuid.test(data.conversationId)) return;
      const target = clients.find(client => new URL(client.url).origin === self.location.origin);
      if (target) {
        target.postMessage(data);
        await target.focus();
        return;
      }
      url.searchParams.set("messages","1");
      url.searchParams.set("recipientId", data.recipientId);
      url.searchParams.set("conversationId", data.conversationId);
      url.searchParams.set("messageId", data.messageId);
    } else if (isMessage) {
      url.searchParams.set("messages", "1");
      url.searchParams.set("recipientId", data.recipientId);
      url.searchParams.set("peerId", data.peer.id);
      url.searchParams.set("peerHandle", data.peer.handle);
    }
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      // Navigation preserves click intent until the messenger is mounted.
      if (isMessage) await existing.navigate(url.href);
      await existing.focus();
      return;
    }
    await self.clients.openWindow(url.href);
  }));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-only presence and checkout requests need no worker round trip.
  // Keep navigation fallback below.
  if (request.mode !== "navigate" && (
    (request.method === "GET" && url.pathname === "/api/wilds/atlas") ||
    (request.method === "POST" && (url.pathname === "/api/wilds/multiplayer/session"
      || url.pathname === "/api/market/purchases/funding" || url.pathname === "/api/wilds/wardrobe/purchase")) ||
    ((request.method === "GET" || request.method === "POST") && url.pathname === "/api/auth/wildz/wallet-authority")
  )) return;

  switch (classifyWildzRequest(request, url)) {
    case "shell":
      event.respondWith(shellCacheFirst(request, url, event));
      return;
    case "public-document":
      event.respondWith(publicNetworkFirst(request, event, isCacheableDocument));
      return;
    case "public-profile-get":
      event.respondWith(publicNetworkFirst(request, event, isCacheablePublicProfile));
      return;
    case "card-get":
      event.respondWith(publicNetworkFirst(request, event, isCacheableCard));
      return;
    case "audio":
      event.respondWith(audioCacheFirst(request, event));
      return;
    case "local-voice":
      event.respondWith(localVoiceCacheFirst(request, event));
      return;
    default:
      event.respondWith(networkOnly(request));
  }
});
