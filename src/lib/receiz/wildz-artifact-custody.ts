import {isWildzPng} from "./wildz-png-envelope";
import {parseReceizPortableAssetDocument, receizBase64UrlDecode, serializeReceizPortableAssetDocument} from "@receiz/sdk";
import type {
  ReceizClient,
  ReceizOpenedArtifact,
  ReceizSealedArtifact
} from "@receiz/sdk";

export type WildzArtifactPort = Pick<ReceizClient["artifacts"], "verifyAndOpen" | "download">;

export type WildzOwnershipWitness = Readonly<{
  artifactId: string;
  namespace: string;
  genesisOwnerReceizId: string;
  previousOwnerReceizId: string;
  previousArtifactSha256?: string;
  priorHeadReference?: string;
  ownerReceizId: string;
  headReference: string;
  historyDigestSha256: string;
  appendCount: number;
  witnessedKaiPulse: string;
  witnessedKaiUPulse?: string;
  witnessedAt: string;
}>;

export type WildzAdmittedArtifact = Readonly<{
  artifactBytes: Uint8Array;
  artifactSha256: string;
  payloadBytes: Uint8Array;
  payloadSha256: string;
  filename: string;
  mimeType: string;
  ownerReceizId: string;
  claimId: string;
  verifyPath: string;
  recordId: string | null;
  compatibility: "current-native" | "verified-legacy-read";
  ownershipWitness?: WildzOwnershipWitness | null;
}>;

function strictArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

/** The sealed payload can be the SDK's ownership document. Its inner media
 * stays immutable across claims while the enclosing document gains the append. */
export async function readWildzPortableOwnershipDocument(bytes: Uint8Array) {
  if (bytes[0] !== 0x7b) return null;
  let value: unknown;
  try { value = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes)); } catch { return null; }
  if (asRecord(value)?.schema !== "receiz.portable_asset.v1") return null;
  const document = await parseReceizPortableAssetDocument(value);
  const canonical = serializeReceizPortableAssetDocument(document);
  if (canonical.length !== bytes.length || !canonical.every((byte, index) => byte === bytes[index]))
    throw Error("wildz_artifact_payload_invalid");
  return document;
}

export async function readWildzArtifactCardPayload(artifact: Pick<WildzAdmittedArtifact, "payloadBytes" | "mimeType">) {
  const document = await readWildzPortableOwnershipDocument(artifact.payloadBytes);
  if (!document) return {bytes: artifact.payloadBytes, mimeType: artifact.mimeType};
  return readWildzPortableCardMedia(document);
}

export function readWildzPortableCardMedia(document: Awaited<ReturnType<typeof parseReceizPortableAssetDocument>>) {
  // Creature-bearer, resource and settlement packages have dedicated admission ports.
  if (document.payload.mimeType !== "image/png") throw Error("wildz_restore_schema_unsupported");
  const bytes = receizBase64UrlDecode(document.payload.bytesBase64Url);
  if (!isWildzPng(bytes)) throw Error("wildz_restore_schema_unsupported");
  return {bytes, mimeType: document.payload.mimeType};
}

export async function sha256WildzArtifactBytes(bytes: Uint8Array) {
  const result = new Uint8Array(await crypto.subtle.digest("SHA-256", strictArrayBuffer(bytes)));
  return Array.from(result, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nonEmpty(value: string) {
  return value.trim().length > 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function nonEmptyField(value: unknown) {
  return typeof value === "string" && value.trim() === value && value.length > 0
    ? value
    : null;
}

function witnessedIso(bundle: Record<string, unknown>) {
  const timestamp = nonEmptyField(bundle.ts);
  if (timestamp && Number.isFinite(Date.parse(timestamp)) && new Date(timestamp).toISOString() === timestamp) {
    return timestamp;
  }
  if (typeof bundle.createdAtMs !== "number" || !Number.isSafeInteger(bundle.createdAtMs) || bundle.createdAtMs < 0) {
    return null;
  }
  try {
    return new Date(bundle.createdAtMs).toISOString();
  } catch {
    return null;
  }
}

export function wildzOwnershipWitnessFromOpened(opened: ReceizOpenedArtifact): WildzOwnershipWitness | null {
  const continuity = asRecord(opened.sealedArtifact.verification.assetContinuity);
  const bundle = asRecord(opened.sealedArtifact.verification.bundle);
  const nativeRecordSeal = asRecord(bundle?.nativeRecordSeal);
  const signedOwnershipContinuity = asRecord(nativeRecordSeal?.ownershipContinuity);
  const history = continuity && Array.isArray(continuity.history) ? continuity.history : null;
  const appendCount = continuity?.appendCount;
  const latest = history?.length ? asRecord(history.at(-1)) : null;
  const artifactId = nonEmptyField(continuity?.artifactId);
  const namespace = nonEmptyField(continuity?.namespace);
  const genesisOwnerReceizId = nonEmptyField(continuity?.genesisOwnerReceizId);
  const previousOwnerReceizId = nonEmptyField(latest?.fromOwnerReceizId);
  const ownerReceizId = nonEmptyField(continuity?.ownerReceizId);
  const headReference = nonEmptyField(continuity?.headReference);
  const historyDigestSha256 = nonEmptyField(continuity?.historyDigestSha256);
  const witnessedKaiPulse = nonEmptyField(bundle?.kaiPulseEternal);
  const witnessedAt = bundle ? witnessedIso(bundle) : null;
  const exactUpulse = bundle?.kaiUpulse ?? bundle?.kaiUPulse;
  const witnessedKaiUPulse = typeof exactUpulse === 'string' && /^(?:0|[1-9][0-9]{0,39})$/.test(exactUpulse)
    && witnessedKaiPulse && /^(?:0|[1-9][0-9]{0,39})$/.test(witnessedKaiPulse)
    && BigInt(exactUpulse) / 1_000_000n === BigInt(witnessedKaiPulse) ? exactUpulse : undefined;

  if (!continuity
    || continuity.state !== "verified"
    || continuity.carrier !== "portable_asset"
    || continuity.historyComplete !== true
    || !Number.isSafeInteger(appendCount)
    || Number(appendCount) < 1
    || !history
    || history.length !== Number(appendCount) + 1
    || !latest
    || latest.schema !== "receiz.native_ownership_transfer.v1"
    || latest.index !== appendCount
    || !artifactId
    || !/^[a-f0-9]{64}$/.test(artifactId)
    || !namespace
    || !genesisOwnerReceizId?.endsWith(".receiz.id")
    || !previousOwnerReceizId?.endsWith(".receiz.id")
    || !ownerReceizId?.endsWith(".receiz.id")
    || latest.toOwnerReceizId !== ownerReceizId
    || !headReference
    || latest.headReference !== headReference
    || continuity.priorHeadReference !== latest.priorHeadReference
    || !historyDigestSha256
    || !/^[a-f0-9]{64}$/.test(historyDigestSha256)
    || latest.historyDigestSha256 !== historyDigestSha256
    || !signedOwnershipContinuity
    || signedOwnershipContinuity.schema !== "receiz.native_ownership_continuity.v1"
    || signedOwnershipContinuity.artifactId !== artifactId
    || signedOwnershipContinuity.namespace !== namespace
    || signedOwnershipContinuity.genesisOwnerReceizId !== genesisOwnerReceizId
    || signedOwnershipContinuity.ownerReceizId !== ownerReceizId
    || signedOwnershipContinuity.headReference !== headReference
    || signedOwnershipContinuity.historyDigestSha256 !== historyDigestSha256
    || signedOwnershipContinuity.appendCount !== appendCount
    || !witnessedKaiPulse
    || !witnessedAt) return null;

  return {
    artifactId,
    namespace,
    genesisOwnerReceizId,
    previousOwnerReceizId,
    ...(typeof latest.sourceArtifactSha256 === "string" && /^[a-f0-9]{64}$/.test(latest.sourceArtifactSha256)
      && nonEmptyField(latest.priorHeadReference) ? { previousArtifactSha256: latest.sourceArtifactSha256, priorHeadReference: String(latest.priorHeadReference) } : {}),
    ownerReceizId,
    headReference,
    historyDigestSha256,
    appendCount: Number(appendCount),
    witnessedKaiPulse,
    ...(witnessedKaiUPulse ? {witnessedKaiUPulse} : {}),
    witnessedAt
  };
}

function requireOpenedArtifact(opened: ReceizOpenedArtifact) {
  const sealed = opened.sealedArtifact;
  if (opened.verification.ok !== true
    || sealed.verification.ok !== true
    || sealed.verification.integrity.ok !== true
    || sealed.verification.errors.length > 0
    || sealed.continuity.signatureVersion !== 4
    || !nonEmpty(sealed.continuity.ownerReceizId)
    || !nonEmpty(sealed.continuity.claimId)
    || !sealed.continuity.verifyPath.startsWith("/v/")
    || !/^[a-f0-9]{64}$/.test(sealed.artifactSha256)
    || !/^[a-f0-9]{64}$/.test(sealed.payloadSha256)
    || opened.verifiedPayload.sha256 !== sealed.payloadSha256) {
    throw new Error("wildz_artifact_verification_failed");
  }
}

export async function openWildzArtifact(
  file: Blob,
  filename: string,
  port: WildzArtifactPort
): Promise<WildzAdmittedArtifact> {
  return (await openWildzArtifactEvidence(file, filename, port)).admitted;
}

export async function openWildzArtifactEvidence(
  file: Blob,
  filename: string,
  port: Pick<WildzArtifactPort, "verifyAndOpen">
): Promise<{ admitted: WildzAdmittedArtifact; sealedArtifact: ReceizOpenedArtifact["sealedArtifact"] }> {
  let opened: ReceizOpenedArtifact;
  try {
    opened = await port.verifyAndOpen(file);
  } catch {
    throw new Error("wildz_artifact_verification_failed");
  }
  requireOpenedArtifact(opened);
  const artifactBytes = new Uint8Array(await file.arrayBuffer());
  const artifactSha256 = await sha256WildzArtifactBytes(artifactBytes);
  if (artifactSha256 !== opened.sealedArtifact.artifactSha256) {
    throw new Error("wildz_artifact_digest_mismatch");
  }
  const continuity = opened.sealedArtifact.continuity;
  const admitted: WildzAdmittedArtifact = {
    artifactBytes,
    artifactSha256,
    // Injected verification ports can also return borrowed views. Keep custody private.
    payloadBytes: opened.verifiedPayload.bytes.slice(),
    payloadSha256: opened.verifiedPayload.sha256,
    filename: opened.sealedArtifact.filename || filename,
    mimeType: opened.sealedArtifact.mimeType,
    ownerReceizId: continuity.ownerReceizId,
    claimId: continuity.claimId,
    verifyPath: continuity.verifyPath,
    recordId: continuity.carrier === "native-record-seal" ? continuity.recordId : null,
    compatibility: opened.legacyCompatibility,
    ownershipWitness: wildzOwnershipWitnessFromOpened(opened)
  };
  return { admitted, sealedArtifact: opened.sealedArtifact };
}

export async function downloadAndReopenWildzArtifact(
  artifact: ReceizSealedArtifact,
  port: WildzArtifactPort
): Promise<WildzAdmittedArtifact> {
  // SDK download dispatches a browser save. A route already holds the Blob
  // and must reopen those bytes even when there is no browser document.
  if (typeof document !== "undefined") {
    let evidence;
    try {
      evidence = await port.download(artifact);
    } catch {
      throw new Error("wildz_artifact_download_failed");
    }
    if (!evidence.ok || evidence.size !== artifact.artifact.size
      || evidence.artifactSha256 !== artifact.artifactSha256) {
      throw new Error("wildz_artifact_download_digest_mismatch");
    }
  }
  const admitted = await openWildzArtifact(artifact.artifact, artifact.filename, port).catch(cause => {
    if (cause instanceof Error && cause.message === "wildz_artifact_digest_mismatch")
      throw Error("wildz_artifact_download_digest_mismatch");
    throw cause;
  });
  if (admitted.artifactSha256 !== artifact.artifactSha256 || admitted.artifactBytes.length !== artifact.artifact.size) {
    throw new Error("wildz_artifact_download_digest_mismatch");
  }
  if (admitted.compatibility !== "current-native"
    || admitted.ownerReceizId !== artifact.continuity.ownerReceizId
    || admitted.claimId !== artifact.continuity.claimId
    || admitted.recordId !== artifact.continuity.recordId
    || admitted.payloadSha256 !== artifact.payloadSha256) {
    throw new Error("wildz_artifact_round_trip_failed");
  }
  return admitted;
}
