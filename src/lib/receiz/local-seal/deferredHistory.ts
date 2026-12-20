// Adapted from Receiz v130.2.0 app/lib/offline/deferredHistory.ts. Keep in sync with the pinned SDK.
import { sealHistoryId, verifySealAppend } from "../../../../node_modules/@receiz/sdk/dist/sealCrystalKai.js";
import { indexedSealCrystal, type SealAppend } from "../../../../node_modules/@receiz/sdk/dist/sealCrystalStore.js";
import { receizCurrentPinnedSignatureV4Roots } from "../../../../node_modules/@receiz/sdk/dist/verifier/roots.js";
import { verifyReceizSignatureV4 } from "../../../../node_modules/@receiz/sdk/dist/verifier/signatureV4.js";
import { prepareSealKai, recoverKaiAfter } from "../../../../node_modules/@receiz/sdk/dist/kaiRecovery.js";

type Cert = Parameters<typeof sealHistoryId>[0];
type Checkpoint = { commitment: string; count: number };
type Source = { cert: Cert; open: () => Promise<IDBDatabase>; store: string };

// The store indexes immutable appends by commitment. Parent references name
// node digests, so only walk the retained records when the tip has moved.
async function parents(source: Source, id: string, count: number) {
  const db = await source.open();
  try {
  return await new Promise<Map<string, SealAppend>>((resolve, reject) => {
    const entries = new Map<string, SealAppend>();
    const request = db.transaction(source.store).objectStore(source.store)
      .openCursor(IDBKeyRange.bound(id + ":", id + ":\uffff"));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(entries);
      const value = cursor.value?.append as SealAppend | undefined;
      if (value?.history && value.history.nodeCount >= count) entries.set(value.history.headDigest, value);
      cursor.continue();
    };
  });
  } finally { db.close(); }
}

async function verifiedChain(source: Source, saved?: Checkpoint | null) {
  const id = sealHistoryId(source.cert);
  const current = await indexedSealCrystal(source.open, source.store, true).load(id);
  if (!current) {
    if (saved) throw Error("deferred_history_missing");
    return null;
  }
  const roots = receizCurrentPinnedSignatureV4Roots();
  const verify = (item: SealAppend) => verifySealAppend(item, source.cert,
    async bundle => await verifyReceizSignatureV4(bundle, roots) === null);
  const tip = await verify(current);
  let base = tip;
  if (saved && saved.commitment !== tip.history.commitmentDigest) {
    const records = await parents(source, id, saved.count);
    let child = tip;
    while (child.history.nodeCount > saved.count) {
      const [ref] = child.history.parentRefs;
      const previous = ref && records.get(ref.nodeDigest);
      if (!previous || child.history.parentRefs.length !== 1) throw Error("deferred_history_missing");
      const parent = await verify(previous);
      if (parent.micro >= child.micro || parent.digest !== ref.artifactDigest ||
          parent.history.nodeCount !== child.history.nodeCount - 1 ||
          parent.history.rootDigest !== child.history.rootDigest ||
          parent.history.accumulator.root !== ref.accumulatorRoot) throw Error("deferred_history_invalid");
      child = parent;
    }
    base = child;
    if (child.history.commitmentDigest !== saved.commitment) throw Error("deferred_history_conflict");
  }
  return { commitment: tip.history.commitmentDigest, count: tip.history.nodeCount, floor: base.micro, micro: tip.micro };
}

export async function verifiedPredecessor(source: Source): Promise<Checkpoint | null> {
  const tip = await verifiedChain(source);
  return tip && { commitment: tip.commitment, count: tip.count };
}

export async function prepareDeferredHistory(source: Source, saved: Checkpoint | null) {
  const tip = await verifiedChain(source, saved);
  // Only an already blocked request enters here. Do not project the missing
  // interval from the old entry, a draft timestamp or a replacement counter.
  // Siblings share one signed recovery. The issuer still reads the latest
  // verified descendant for each capture, including earlier siblings.
  const recovered = await prepareSealKai(() => recoverKaiAfter(tip?.floor ?? 0n));
  // Recheck after network I/O. A parallel seal must extend the admitted tip.
  const latest = await verifiedChain(source, tip);
  if (latest && recovered < latest.micro) await prepareSealKai(() => recoverKaiAfter(latest.micro));
}
