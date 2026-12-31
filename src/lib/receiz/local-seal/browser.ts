import type { createReceizOfflineSealer } from "@receiz/sdk/offline";
import { createWildzIdentityRepository } from "../wildz-identity-repository";
import type { WildzGameImageKind } from "../wildz-game-image-export";
import { sealWildzCardLocally } from "./seal-card";
import type { sealAndReopen, WildzCardSealResult } from "./seal-and-reopen";
import { createWildzIdentityPlayerCardBundleOffThread, releaseIdleWildzVaultWriter } from "../wildz-identity-export-client";
import { inspectWildzPngProof } from "../wildz-png-envelope";

type Sealer = ReturnType<typeof createReceizOfflineSealer>;
type Command="ready"|"enroll"|"seal"|"vault"|"checkpoint"|"recover";
export type JournalCheckpoint={commitment:string;count:number}|null;
export type RecoveryBinding={certId:string;publicKey:string;checkpoint?:JournalCheckpoint};
let worker: Worker | undefined;
let sequence = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
const pending = new Map<number, { command: Command; resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
function mobileVault() {
  return typeof window !== "undefined" &&
    ((window.navigator as (Navigator & { standalone?: boolean }) | undefined)?.standalone === true ||
      window.matchMedia?.("(pointer: coarse)").matches === true);
}
function signerStorageAvailable() {
  return typeof window !== "undefined" && !!window.indexedDB;
}
function request(command: Command, input?: Parameters<Sealer["seal"]>[0], allowEnrollment = false, recovery?:RecoveryBinding): Promise<unknown> {
  if (!signerStorageAvailable()) return Promise.reject(new Error("wildz_local_signer_storage_unavailable"));
  clearTimeout(idleTimer);
  if (!worker) {
    worker = new Worker(new URL("./seal.worker.ts", import.meta.url), { type: "module" });
    const activeWorker = worker;
    // A card export often immediately precedes a full Save. Reuse only the
    // runtime for a short burst. Each SDK operation still loads its own state,
    // seals fresh bytes and goes through the same verification.
    let seals = 0;
    let retireWhenIdle = false;
    const retire = () => {
      if (worker !== activeWorker || pending.size) return;
      activeWorker.terminate();
      worker = undefined;
    };
    worker.onmessage = event => {
      if (worker !== activeWorker) return;
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id); clearTimeout(entry.timer);
      if (entry.command === "seal" || entry.command === "vault") {
        seals++;
        if (seals >= 4 || event.data.error || (entry.command === "vault" && mobileVault())) retireWhenIdle = true;
      }
      if (entry.command === "checkpoint" || (entry.command === "recover" && event.data.error)) retireWhenIdle = true;
      if (!pending.size) {
        if (retireWhenIdle) retire();
        else if (seals) idleTimer = setTimeout(retire, 10_000);
      }
      // v130 ready() is local-only. A worker cannot read the page's Kai
      // receipt. Defer warmup and let explicit Save run the SDK's connected
      // check on the same signer. Never swallow an enrollment or seal error.
      if (entry.command === "ready" && event.data.error === "KAI_RECONNECT_REQUIRED") entry.resolve(false);
      else if (event.data.error) entry.reject(new Error(event.data.error));
      else entry.resolve(event.data.result);
    };
    worker.onerror = (event) => { if (worker === activeWorker) reset(new Error(`wildz_local_seal_worker_failed${event.message ? `: ${event.message}` : ""}`)); };
    worker.onmessageerror = () => { if (worker === activeWorker) reset(new Error("wildz_local_seal_worker_failed")); };
  }
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => reset(new Error("wildz_local_seal_timeout")), 120_000);
    pending.set(id, { command, resolve, reject, timer });
    try {
      const message = { id, command, ...(recovery ? { recovery } : {}), ...(input ? { input, allowEnrollment } : {}) };
      // Only the export worker's private, single-use buffer can be handed off.
      if (command === "vault" && input?.bytes.buffer instanceof ArrayBuffer)
        worker!.postMessage(message, [input.bytes.buffer]);
      else worker!.postMessage(message);
    }
    catch (error) { reset(error instanceof Error ? error : new Error("wildz_local_seal_worker_failed")); }
  });
}
export function journalSignerHistory(binding:RecoveryBinding){
  return request(binding.checkpoint===undefined?"checkpoint":"recover",undefined,false,binding) as Promise<JournalCheckpoint>;
}
function reset(error: Error) {
  clearTimeout(idleTimer);
  worker?.terminate(); worker = undefined;
  for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
  pending.clear();
}
/** Reuse packaged resources after first paint. This never enrolls a device. */
export async function readWildzLocalSealerReadiness() { return Boolean(await request("ready")); }
export async function prewarmWildzLocalSealer() { await readWildzLocalSealerReadiness(); }
/** Explicit Save setup only; background preparation must already have custody. */
export async function prepareWildzLocalCardSealer() {
  if (!await request("ready")) await request("enroll");
}
function localCardSealer(explicit: boolean) {
  return { seal: async (input: Parameters<Sealer["seal"]>[0]) =>
    await request("seal", input, explicit) as WildzCardSealResult };
}

export async function sealFreshWildzPlayerVault(input: Parameters<typeof createWildzIdentityPlayerCardBundleOffThread>[0], filename: string, explicit: boolean) {
  if (!signerStorageAvailable() || typeof Worker === "undefined") return null;
  if (!explicit && !await request("ready")) throw new Error("offline_seal_enrollment_required");
  // Accept only original writer inputs. The export worker signs and checks
  // this exact bundle before transferring it here.
  const bundle = await createWildzIdentityPlayerCardBundleOffThread(input);
  if (!bundle) return null;
  if (mobileVault()) releaseIdleWildzVaultWriter(input.keyFile.keyId);
  const { hasProof, end } = inspectWildzPngProof(bundle.bytes);
  if (hasProof) throw new Error("wildz_existing_proof_must_be_reused_or_transitioned");
  if (end >= bundle.bytes.length) throw new Error("wildz_restore_binding_invalid");
  const sealed = await request("vault", { bytes: bundle.bytes, filename, mimeType: "image/png" }, explicit) as Awaited<ReturnType<typeof sealAndReopen>>;
  return { ...sealed, blob: new Blob([sealed.bytes], { type: sealed.mimeType }), playerPayloadDigest: bundle.playerPayloadDigest };
}

export async function sealWildzOwnedCardBlob(payload: Blob, filename: string, kind: WildzGameImageKind, options: { allowEnrollment?: boolean } = {}) {
  if (!signerStorageAvailable()) throw new Error("wildz_local_signer_storage_unavailable");
  const explicit = options.allowEnrollment !== false;
  if (!explicit && !await request("ready")) throw new Error("offline_seal_enrollment_required");
  return sealWildzCardLocally({ kind, payload, filename,
    mapOwner: async () => (await createWildzIdentityRepository().active())?.username ?? undefined,
    sealer: localCardSealer(explicit) });
}
