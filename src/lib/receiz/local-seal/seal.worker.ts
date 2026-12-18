import { createReceizOfflineSealer } from "@receiz/sdk/offline";
import { createWildzBrowserSealStore, sealWithWildzSigner, setupWildzSigner } from "./store";
import { loadWildzLocalSealResources } from "./resources";

let runtime: ReturnType<typeof openRuntime> | undefined;
async function openRuntime(explicitSetup: boolean) {
  const resources = await loadWildzLocalSealResources();
  const store = await createWildzBrowserSealStore(resources, explicitSetup);
  const sealer = createReceizOfflineSealer({ resources, store,
    enrollmentUrl: "/api/receiz/local-signer/enroll",
    fetch: (url, init) => fetch(url, init).catch(() => { throw new Error("wildz_local_enrollment_unreachable"); })
  });
  return { sealer, store };
}
// Serialize enrollment and proving to bound memory and prevent duplicate custody.
let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<{ id: number; command: "ready" | "enroll" | "seal"; allowEnrollment?: boolean; input?: { bytes: Uint8Array; filename: string; mimeType: string } }>) => {
  const message = event.data;
  queue = queue.then(async () => {
    try {
      const explicit = message.command === "enroll" || (message.command === "seal" && message.allowEnrollment === true);
      runtime ??= openRuntime(explicit).catch(error => { runtime = undefined; throw error; });
      const { sealer, store } = await runtime;
      if (message.command === "seal") {
        const { artifactBytes, filename, mimeType } = await sealWithWildzSigner(sealer, store, message.input!, explicit);
        const buffer = artifactBytes.buffer instanceof ArrayBuffer && artifactBytes.byteLength === artifactBytes.buffer.byteLength
          ? artifactBytes.buffer : new Uint8Array(artifactBytes).buffer;
        const scope = self as unknown as DedicatedWorkerGlobalScope;
        scope.postMessage({ id: message.id, result: { artifactBytes: new Uint8Array(buffer), filename, mimeType } }, [buffer]);
      } else {
        const result = message.command === "ready" ? await sealer.ready() : await setupWildzSigner(sealer, store);
        self.postMessage({ id: message.id, result });
      }
    } catch (error) {
      self.postMessage({ id: message.id, error: error instanceof Error ? error.message : "wildz_local_seal_failed" });
    }
  });
};
