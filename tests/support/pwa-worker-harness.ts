import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

export type RequestLike = Request | {
  headers?: Headers;
  method: string;
  mode: string;
  url: string;
};

type WorkerListener = (event: Record<string, unknown>) => void;

function requestKey(request: RequestInfo | URL | RequestLike) {
  if (typeof request === "string") return new URL(request, "https://wildz.quest").href;
  if (request instanceof URL) return request.href;
  return request.url;
}

function precacheResponse(request: RequestInfo | URL) {
  const key = requestKey(request);
  const pathname = new URL(key).pathname;
  const contentType = pathname === "/offline" || pathname === "/"
    ? "text/html; charset=utf-8"
    : pathname.endsWith(".svg")
      ? "image/svg+xml"
      : "image/png";
  return new Response(`precache:${pathname}`, { headers: { "content-type": contentType } });
}

export function createWorkerHarness(options: {
  cacheNames?: string[];
  fetch?: (request: RequestLike) => Promise<Response>;
  release?: string;
  shellAssets?: string;
  clients?: Array<{ url: string; postMessage(data: unknown): void; focus(): Promise<void>; navigate(url: string): Promise<void> }>;
} = {}) {
  const listeners = new Map<string, WorkerListener>();
  const stores = new Map<string, Map<string, Response>>();
  const fetchCalls: RequestLike[] = [];
  const notifications: Array<{ title: string; options: Record<string, unknown> }> = [];
  const openedWindows: string[] = [];
  let claimed = false;
  let skippedWaiting = false;

  for (const name of options.cacheNames ?? []) stores.set(name, new Map());

  const caches = {
    async open(name: string) {
      let store = stores.get(name);
      if (!store) {
        store = new Map();
        stores.set(name, store);
      }
      return {
        async addAll(requests: Array<RequestInfo | URL>) {
          for (const request of requests) {
            store?.set(requestKey(request), precacheResponse(request));
          }
        },
        async keys(request?: RequestInfo | URL | RequestLike) {
          return [...(store?.keys() ?? [])].filter(url => !request || requestKey(request) === url).map(url => new Request(url));
        },
        async match(request: RequestInfo | URL | RequestLike) {
          return store?.get(requestKey(request))?.clone();
        },
        async put(request: RequestInfo | URL | RequestLike, response: Response) {
          // Like native Cache.put, persistence settles only after the response
          // body has arrived. Returning headers must not await that work.
          await response.clone().arrayBuffer();
          store?.set(requestKey(request), response.clone());
        }
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
    async match(request: RequestInfo | URL | RequestLike) {
      for (const store of stores.values()) {
        const response = store.get(requestKey(request));
        if (response) return response.clone();
      }
      return undefined;
    }
  };

  const release = options.release ?? "test-release";
  const self = {
    location: {
      href: `https://wildz.quest/sw.js?release=${encodeURIComponent(release)}${options.shellAssets ? `&shellAssets=${encodeURIComponent(options.shellAssets)}` : ""}`,
      origin: "https://wildz.quest"
    },
    registration: {
      async showNotification(title: string, options: Record<string, unknown>) { notifications.push({ title, options }); }
    },
    clients: {
      async matchAll() { return options.clients ?? []; },
      async openWindow(url: string) { openedWindows.push(url); },
      async claim() {
        claimed = true;
      }
    },
    addEventListener(type: string, listener: WorkerListener) {
      listeners.set(type, listener);
    },
    async skipWaiting() {
      skippedWaiting = true;
    }
  };

  const fetch = async (request: RequestLike) => {
    fetchCalls.push(request);
    return await (options.fetch ?? (async () => new Response("network")))(request);
  };

  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    Headers,
    Request,
    Response,
    URL,
    caches,
    fetch,
    self
  });

  return {
    caches,
    notifications,
    openedWindows,
    fetchCalls,
    get claimed() {
      return claimed;
    },
    get skippedWaiting() {
      return skippedWaiting;
    },
    async cacheKeys(name: string) {
      return [...(stores.get(name)?.keys() ?? [])];
    },
    async dispatchExtendable(type: string, details: Record<string, unknown> = {}) {
      const waits: Promise<unknown>[] = [];
      listeners.get(type)?.({
        ...details,
        waitUntil(promise: Promise<unknown>) {
          waits.push(promise);
        }
      });
      await Promise.all(waits);
      return waits.length;
    },
    async dispatchFetch(request: RequestLike, { waitForBackground = true } = {}) {
      const waits: Promise<unknown>[] = [];
      let responsePromise: Promise<Response> | undefined;
      listeners.get("fetch")?.({
        request,
        respondWith(response: Promise<Response> | Response) {
          responsePromise = Promise.resolve(response);
        },
        waitUntil(promise: Promise<unknown>) {
          waits.push(promise);
        }
      });
      const response = responsePromise ? await responsePromise : undefined;
      const background = Promise.all(waits);
      if (waitForBackground) await background;
      return { response, waitCount: waits.length, background };
    },
    async dispatchMessage(data: unknown) {
      const waits: Promise<unknown>[] = [];
      listeners.get("message")?.({
        data,
        waitUntil(promise: Promise<unknown>) {
          waits.push(promise);
        }
      });
      await Promise.all(waits);
    },
    async putCached(name: string, request: RequestInfo | URL | RequestLike, response: Response) {
      const cache = await caches.open(name);
      await cache.put(request, response);
    },
    async readCached(name: string, request: RequestInfo | URL | RequestLike) {
      const cache = await caches.open(name);
      return await cache.match(request);
    }
  };
}
