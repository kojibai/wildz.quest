import { sealAndReopen } from "./seal-and-reopen";
import type {RecoveryBinding} from "./browser";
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
self.onmessage = (event: MessageEvent<{ id: number; command: "ready" | "enroll" | "seal" | "vault" | "checkpoint" | "recover"; recovery?:RecoveryBinding; allowEnrollment?: boolean; input?: { bytes: Uint8Array; filename: string; mimeType: string } }>) => {
  const message = event.data;
  queue = queue.then(async () => {
    try {
      const explicit = message.command === "enroll" || ((message.command === "seal" || message.command === "vault") && message.allowEnrollment === true);
      runtime ??= openRuntime(explicit).catch(error => { runtime = undefined; throw error; });
      const { sealer, store } = await runtime;
      if(message.command==="checkpoint" || message.command==="recover"){
        const binding=message.recovery;
        const held=await store.load();
        if(!held || !binding || held.cert.certId!==binding.certId || held.cert.subjectPublicKeyRawB64u!==binding.publicKey)
          throw Error("deferred_signer_changed");
        const {verifiedPredecessor,prepareDeferredHistory}=await import("./deferredHistory");
        const source={cert:held.cert,store:"signer",open:()=>new Promise<IDBDatabase>((resolve,reject)=>{
          const db=indexedDB.open("receiz-sdk-offline-seal",1);
          db.onupgradeneeded=()=>db.transaction?.abort();
          db.onsuccess=()=>resolve(db.result);
          db.onerror=()=>reject(db.error);
        })};
        if(message.command==="checkpoint"){
          self.postMessage({id:message.id,result:await verifiedPredecessor(source)});
        }else{
          if(binding.checkpoint===undefined)throw Error("deferred_history_missing");
          await prepareDeferredHistory(source,binding.checkpoint);
          // Reopen the already-held signer in this same SDK realm. Its issuer
          // reconciles a regressed counter with the verified recovered head.
          const current=await store.load();
          if(current?.cert.certId!==binding.certId)throw Error("deferred_signer_changed");
          await sealer.enroll();
          if(!await sealer.ready())throw Error("deferred_signer_changed");
          self.postMessage({id:message.id,result:null});
        }
      } else if (message.command === "vault") {
        // Reopen the exact returned artifact in the same worker. The SDK
        // verifier can reuse its runtime without blocking the UI thread.
        const input = message.input!;
        const sealed = await sealAndReopen(input.bytes, input.filename, {
          seal: packed => sealWithWildzSigner(sealer, store, packed, explicit)
        });
        const scope = self as unknown as DedicatedWorkerGlobalScope;
        scope.postMessage({ id: message.id, result: sealed }, [sealed.bytes.buffer]);
      } else if (message.command === "seal") {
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
