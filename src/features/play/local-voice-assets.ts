// Shared with the service worker and the verified public field clips.
// Transformers receives model assets only, never words or generated audio.
export const voiceCache = "wildz-local-proof-voice-kokoro82m-q8-v1";
export const voiceModelId = "onnx-community/Kokoro-82M-v1.0-ONNX";
const root = "/models/" + voiceModelId + "/";
export const voiceGraph = root + "onnx/model_quantized.onnx";
const modelFiles = new Set(["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model_quantized.onnx"]
  .map(file => root + file));

// Use the loader's Cache API hook so it doesn't await a second 92 MB
// write before it can initialize ONNX. Old installs may have only the
// loader's original copy. Keep it readable even when offline.
export function localVoiceAssets(storage: CacheStorage, controlledAtStart: boolean) {
  return {
    async match(path: string) {
      if (!modelFiles.has(path)) return;
      try {
        const installed = await storage.match(path, { cacheName: voiceCache });
        if (installed?.status === 200) return installed;
        const legacy = await storage.match(path, { cacheName: "transformers-cache" });
        if (legacy?.status === 200) return legacy;
      } catch { /* Private browsing can deny Cache Storage. Use the local loader. */ }
    },
    async put(path: string, response: Response) {
      if (!modelFiles.has(path) || response.status !== 200) return;
      // A controlled fetch already streams into the install cache via sw.js.
      // Snapshot control before fetching. A first-open claim during a
      // download cannot retroactively save the in-flight response.
      try {
        if (!controlledAtStart) {
          void storage.open(voiceCache).then(cache => cache.put(path, response)).catch(() => undefined);
        }
      } catch { /* Storage is optional for playback. */ }
    }
  };
}

// Start the large file before the worker imports the model library. Hand its
// stream to the normal Transformers cache hook exactly once. Only the first
// uncontrolled request needs a tee for the background install.
export async function primeVoiceGraph(cache: ReturnType<typeof localVoiceAssets>, controlled: boolean) {
  const installed = await cache.match(voiceGraph);
  let pending: Promise<Response | undefined> | undefined = installed
    ? Promise.resolve(installed)
    : fetch(voiceGraph, { credentials: "omit", redirect: "error" }).then(response => {
        if (response.status !== 200) return;
        if (!controlled) void cache.put(voiceGraph, response.clone());
        return response;
      }).catch(() => undefined);
  return {
    put: cache.put,
    async match(path: string) {
      if (path !== voiceGraph || !pending) return cache.match(path);
      const first = pending;
      pending = undefined;
      return first;
    }
  };
}
