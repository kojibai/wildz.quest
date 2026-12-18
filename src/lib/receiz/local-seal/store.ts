import { createReceizIndexedDbSealStore, createReceizOfflineSealer,
  type ReceizOfflineSealEnrollment, type ReceizOfflineSealResources, type ReceizOfflineSealStore } from "@receiz/sdk/offline";

/** Read the previous origin-local device key without exporting private material. */
async function previousEnrollment(): Promise<ReceizOfflineSealEnrollment | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("receiz.signatureV4.device.v1", 1);
    request.onupgradeneeded = () => { request.transaction?.abort(); resolve(null); };
    request.onerror = () => request.error?.name === "AbortError" ? resolve(null) : reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("enrollment")) { database.close(); resolve(null); return; }
      const transaction = database.transaction("enrollment", "readonly");
      const read = transaction.objectStore("enrollment").get("active");
      read.onsuccess = () => resolve(read.result ? {
        privateKey: read.result.privateKey, cert: read.result.cert, enrollmentKai: read.result.enrollmentKai
      } : null);
      read.onerror = () => reject(read.error);
      transaction.oncomplete = () => database.close();
      transaction.onabort = () => database.close();
    };
  });
}

type Signer = ReturnType<typeof createReceizOfflineSealer>;
type SignerStore = Pick<ReceizOfflineSealStore, "load">;

/** SDK enroll() checks an existing key first, recovering Kai if needed. Only
 * an empty store can request a new certificate. A failed first certificate
 * never enters custody. Allow one fresh SDK attempt before reporting failure. */
export async function setupWildzSigner(sealer: Pick<Signer, "enroll">, store: SignerStore) {
  try {
    await sealer.enroll();
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "offline_seal_certificate_invalid"
      || globalThis.navigator?.onLine === false || await store.load()) throw error;
    await sealer.enroll();
  }
}

/** v130 seal() qualifies custody and recovers Kai itself. Only an absent
 * enrollment stops the SDK before signing. Never retry a failed signature,
 * proof, history append, or Kai recovery. */
export async function sealWithWildzSigner(sealer: Pick<Signer, "seal" | "enroll">, store: SignerStore,
  input: Parameters<Signer["seal"]>[0], allowEnrollment: boolean) {
  try {
    return await sealer.seal(input);
  } catch (error) {
    if (!allowEnrollment || !(error instanceof Error) || error.message !== "offline_seal_enrollment_required") throw error;
    await setupWildzSigner(sealer, store);
    return sealer.seal(input);
  }
}

export async function createWildzBrowserSealStore(resources: ReceizOfflineSealResources, explicitSetup = false) {
  const store = createReceizIndexedDbSealStore();
  if (!await store.load()) {
    const previous = await previousEnrollment();
    if (previous) {
      const candidate = createReceizOfflineSealer({ resources,
        store: { load: async () => previous, save: async () => { throw new Error("read_only"); } } });
      // The migration candidate always holds the original key. Only a user
      // action may recover a missing reading before migration.
      if (explicitSetup) await candidate.enroll();
      if (!await candidate.ready()) throw new Error("wildz_local_signer_not_ready");
      try { await store.save(previous); }
      catch (error) { if (!await store.load()) throw error; }
    }
  }
  return store;
}
