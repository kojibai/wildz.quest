import { readImportIdentity } from "./wildz-import-identity";
import { takeWildzImportScratch } from "./wildz-large-sealed-document";
import { wildzDocumentDigest } from "./wildz-document-digest";
import { isSegmentedWildzVault } from "./wildz-png-envelope";
import {ownershipSyncProjection,wildzOwnershipWitnessProjectionRecord} from "./wildz-ownership-reconcile";
import {verifyWildzPublishedOwnershipClaims,readWildzOwnerUploadOwnershipClaims,wildzUploadCardRootDigest,type WildzSignedUploadOwnershipClaim} from "./wildz-upload-ownership";
import { migrateWildsInventoryCard } from "../../features/play/wilds-inventory-convergence";
import { isLivingCardAsset } from "../../features/play/living-card-types";
import { livingCardHasIrreversibleMortality, verifyLivingCardRetirementAuthority } from "../../features/play/living-card-proof";
import { hasWildzCanonicalPngProof } from "./wildz-png-envelope";
import { hasWildzCardSealPayload, unpackWildzCardSealPayload } from "./wildz-card-seal-payload";
import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import { retainWildzInventoryMemory, readWildzInventoryMemoryHead, matchesWildzInventoryMemoryHead } from "../../features/identity/wildz-inventory-memory";
import type { WildzContinuityDatabase } from "../storage/wildz-indexed-db";
import { isVerifiedWildzCardDescendant } from "./wildz-card-descendant";
import {
  readReceizIdentityArtifact,
  type ReceizKeyFile,
  type ReceizClient,
  type ReceizPortableSealedArtifactV124
} from "@receiz/sdk";
import { canonicalPortableCardJson, sha256PortableBasis, verifyAnyWildsCard, type PortableCardAsset } from "../../features/play/portable-card";
import { readReceizProofObjectFromPng } from "../../features/play/portable-vault-png";
import type { WildsPlayerVaultPayload } from "../../features/play/wilds-player-vault";
import type {
  PreparedWildzIdentity,
  WildzIdentityRepository,
  WildzIdentitySession
} from "./wildz-identity-repository";
import type { CreatureRetirementAuthorityVerifier } from "../../features/play/creature-history-types";
import type {
  ReceizCommerceVaultInspection,
  ReceizCommerceVaultProjection
} from "./receiz-commerce-vault";
import {
  extractVerifiedWildzCardsCooperatively,
  extractWildzRecoveryCards,
  type RestoredReceizVaultFile,
  type WildzCrossPlatformCardExtraction
} from "./wildz-cross-platform-cards";
import { isWildzPng, inspectWildzPngProof } from "./wildz-png-envelope";
import { readWildzIdentityBindingFromEnvelope, requireWildzIdentityBindingFromEnvelope, requireWildzPlayerBinding } from "./wildz-identity-binding";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { readWildzArtifactCardPayload, wildzOwnershipWitnessFromOpened, type WildzOwnershipWitness, type WildzAdmittedArtifact } from "./wildz-artifact-custody";
import { openWildzSealedDocument } from "./wildz-sealed-document";
import type { createWildzSealedDocumentStore } from "./wildz-sealed-document-store";

/** Operational custody is issued only while inspecting an opened native source. */
export type WildzCrewCustody = Readonly<{ owner: string }>;
export type WildzCrewCustodySource = Readonly<{ artifactSha256: string; assetIds: readonly string[] }>;
type CrewCustodyEntry = { card: PortableCardAsset; artifactSha256: string; nativeBearer?: true; localUpload?: true; localUploadKaiUPulse?: string; uploadClaim?: WildzSignedUploadOwnershipClaim; ownershipWitness?: WildzOwnershipWitness | null };
export type WildzCrewCustodyReference = Readonly<{artifactSha256: string; kind: 'native-bearer-v128' | 'opened-artifact'}>
  | Readonly<{artifactSha256: string; kind: 'local-upload-v1'; attemptId: string; keyId: string; receipt: readonly string[]}>;
const crewAdmissions = new WeakMap<WildzCrewCustody, readonly CrewCustodyEntry[]>();
// Index the private admitted entries, never a caller-supplied card list.
// Multiple sources for one ID still require their individual lineage checks.
const crewById = new WeakMap<WildzCrewCustody, Map<string, CrewCustodyEntry[]>>();
function crewCandidates(token: WildzCrewCustody, id: string) {
  let index = crewById.get(token);
  if (!index) {
    index = new Map();
    for (const entry of crewAdmissions.get(token) ?? []) {
      const held = index.get(entry.card.id);
      if (held) held.push(entry);
      else index.set(entry.card.id, [entry]);
    }
    crewById.set(token, index);
  }
  return index.get(id) ?? [];
}
const crewCardChecks = new WeakMap<WildzCrewCustody, WeakMap<PortableCardAsset, boolean>>();
const inspectionCrewAdmissions = new WeakMap<object, WildzCrewCustody>();
function issueCrewCustody(owner: string, entries: readonly CrewCustodyEntry[]): WildzCrewCustody {
  const token = Object.freeze({ owner });
  // Only the runtime's exact, deeply frozen admission can be shared. A
  // mutable caller still gets a private snapshot at this boundary.
  crewAdmissions.set(token, entries.map(entry => ({...entry,
    card: isAdmittedWildsCard(entry.card) ? entry.card : structuredClone(entry.card),
    ...(entry.ownershipWitness ? {ownershipWitness: Object.freeze({...entry.ownershipWitness})} : {})})));
  return token;
}
export function readWildzArtifactCrewCustody(inspection: WildzArtifactInspection) {
  return inspectionCrewAdmissions.get(inspection) ?? null;
}
function sameOrDescendant(source: PortableCardAsset, card: PortableCardAsset) {
  return source.id === card.id && (source === card || canonicalPortableCardJson(source) === canonicalPortableCardJson(card)
    || isVerifiedWildzCardDescendant(source, card));
}
function crewEntryAdmitsCard(entry: CrewCustodyEntry, card: PortableCardAsset) {
  return sameOrDescendant(entry.card, card);
}
export function mergeWildzCrewCustody(owner: string, tokens: readonly (WildzCrewCustody | null | undefined)[], inventory: readonly PortableCardAsset[]) {
  const cards = new Map(inventory.map(card => [card.id, card]));
  const entries = new Map<string, CrewCustodyEntry>();
  for (const token of tokens) {
    if (!token || !sameWildzPlayerCoordinate(token.owner, owner)) continue;
    for (const entry of crewAdmissions.get(token) ?? []) {
      const card = cards.get(entry.card.id);
      if (!card || entry.ownershipWitness && !sameWildzPlayerCoordinate(entry.ownershipWitness.ownerReceizId, owner)) continue;
      // An identical admitted card cannot have a different base from itself.
      // Never apply this shortcut to a clone or to a changed successor.
      if (entry.card !== card || !isAdmittedWildsCard(card)) try {
        if (wildzUploadCardRootDigest(entry.card) !== wildzUploadCardRootDigest(card) || !crewEntryAdmitsCard(entry, card)) continue;
      } catch { continue; }
      // An upload is another admitted source, never a replacement for an exact
      // native bearer or witnessed successor held for this same owner and root.
      // Keep the latest exact local upload source in operational memory. The
      // immutable signed receipts retain earlier uploads separately. This avoids
      // reopening an obsolete upload SHA against a newer durable claim head.
      const key = entry.localUpload ? JSON.stringify([entry.card.id, "local-upload"])
        : JSON.stringify([entry.card.id, entry.artifactSha256, entry.nativeBearer ?? false, entry.ownershipWitness?.headReference ?? null]);
      const prior = entries.get(key);
      if (entry.localUpload && prior && (BigInt(prior.localUploadKaiUPulse!) > BigInt(entry.localUploadKaiUPulse!)
        || prior.localUploadKaiUPulse === entry.localUploadKaiUPulse && prior.artifactSha256 > entry.artifactSha256)) continue;
      entries.set(key, entry);
    }
  }
  return entries.size ? issueCrewCustody(owner, [...entries.values()]) : null;
}

export function pruneWildzCrewCustody(token: WildzCrewCustody | null | undefined, owner: string, inventory: readonly PortableCardAsset[]) {
  if (!token || !sameWildzPlayerCoordinate(token.owner, owner)) return null;
  const entries = crewAdmissions.get(token);
  if (!entries) return null;
  const ids = new Set(inventory.map(card => card.id));
  const retained = entries.filter(entry => ids.has(entry.card.id));
  return retained.length === entries.length ? token : retained.length ? issueCrewCustody(owner, retained) : null;
}
export function wildzCrewCustodySources(token: WildzCrewCustody | null | undefined): WildzCrewCustodySource[] {
  const sources = new Map<string, Set<string>>();
  for (const entry of token ? crewAdmissions.get(token) ?? [] : []) {
    const ids = sources.get(entry.artifactSha256) ?? new Set<string>();
    ids.add(entry.card.id);
    sources.set(entry.artifactSha256, ids);
  }
  return [...sources].map(([artifactSha256, assetIds]) => ({ artifactSha256, assetIds: [...assetIds] }));
}
/** Exact opened-source witness only; a lookalike custody token carries nothing. */
export function wildzCrewOwnershipWitnesses(token: WildzCrewCustody | null | undefined, cards: readonly PortableCardAsset[]) {
  if (!token) return [];
  const entries = crewAdmissions.get(token);
  if (!entries?.length) return [];
  const firstById = new Map<string, PortableCardAsset>();
  for (const card of cards) if (!firstById.has(card.id)) firstById.set(card.id, card);
  return entries.flatMap(entry => {
    const card = firstById.get(entry.card.id);
    return entry.ownershipWitness && sameWildzPlayerCoordinate(entry.ownershipWitness.ownerReceizId, token.owner)
      && card && crewEntryAdmitsCard(entry, card)
      ? [{assetId: card.id, artifactSha256: entry.artifactSha256, witness: entry.ownershipWitness}] : [];
  });
}

/** A native transfer retires the previous holder's exact admitted predecessor.
 * Signed upload receipts, relay rows and a matching asset ID carry no successor. */
export function transferredWildzCrewAssetIds(
  held: WildzCrewCustody | null | undefined, cards: readonly PortableCardAsset[],
  successor: WildzCrewCustody | null | undefined
) {
  if (!held || !successor || sameWildzPlayerCoordinate(held.owner, successor.owner)) return [];
  const nextEntries = crewAdmissions.get(successor) ?? [];
  const heldEntries = crewAdmissions.get(held) ?? [];
  return cards.filter(card => nextEntries.some(next => {
    const witness = next.ownershipWitness;
    if (card.id !== next.card.id || !witness?.previousArtifactSha256 || !witness.priorHeadReference
      || !sameWildzPlayerCoordinate(witness.ownerReceizId, successor.owner)
      || !sameWildzPlayerCoordinate(witness.previousOwnerReceizId, held.owner)
      || !sameOrDescendant(migrateWildsInventoryCard(card), migrateWildsInventoryCard(next.card))) return false;
    const sources = heldEntries.filter(entry => crewEntryAdmitsCard(entry, card));
    if (sources.some(entry => entry.ownershipWitness && (entry.ownershipWitness.artifactId !== witness.artifactId
      || entry.ownershipWitness.appendCount >= witness.appendCount))) return false;
    return sources.some(entry => entry.artifactSha256 === witness.previousArtifactSha256
      && (!entry.ownershipWitness || entry.ownershipWitness.headReference === witness.priorHeadReference
        && entry.ownershipWitness.appendCount + 1 === witness.appendCount));
  })).map(card => card.id);
}

export function canOperateWildzCrewCard(card: PortableCardAsset, owner: string, token?: WildzCrewCustody | null) {
  if (sameWildzPlayerCoordinate(card.manifest.ownerReceizId, owner)) return true;
  if (!token || !sameWildzPlayerCoordinate(token.owner, owner)) return false;
  let checks = crewCardChecks.get(token);
  if (!checks) { checks = new WeakMap(); crewCardChecks.set(token, checks); }
  const cacheable = isAdmittedWildsCard(card);
  const cached = cacheable ? checks.get(card) : undefined;
  if (cached !== undefined) return cached;
  const allowed = crewCandidates(token, card.id).some(entry => crewEntryAdmitsCard(entry, card));
  if (cacheable) checks.set(card, allowed);
  return allowed;
}

/** References point back to admitted exact sources. The reference alone never
 * authorizes an action. A verifier must reopen it or match it to live custody. */
export function wildzCrewCustodyReferences(card: PortableCardAsset, owner: string, token?: WildzCrewCustody | null): WildzCrewCustodyReference[] {
  if (!token || !sameWildzPlayerCoordinate(token.owner, owner)) return [];
  return crewCandidates(token, card.id).flatMap((entry): WildzCrewCustodyReference[] => {
    if (!crewEntryAdmitsCard(entry, card)) return [];
    if (entry.uploadClaim) {
      const { attemptId, keyId } = entry.uploadClaim.claim;
      // Chunk the existing signed receipt so it fits the world's plain-data
      // string slots. The concatenated canonical bytes are preserved exactly.
      const receipt = canonicalPortableCardJson(entry.uploadClaim).match(/[\s\S]{1,2048}/g)!;
      return [{ kind: 'local-upload-v1', artifactSha256: entry.artifactSha256, attemptId, keyId, receipt }];
    }
    return [{ kind: entry.nativeBearer ? 'native-bearer-v128' : 'opened-artifact', artifactSha256: entry.artifactSha256 }];
  });
}

/** Local gameplay admission under the upload law; it carries no native witness,
 * successor or settlement authority. Only actual signed, root-bound claims issue it. */
export async function admitWildzUploadClaimCrewCustody(input: Readonly<{
  session: Pick<WildzIdentitySession, "keyId" | "actorId">; cards: readonly PortableCardAsset[]; claims: readonly unknown[];
}>) {
  const claims = await verifyWildzPublishedOwnershipClaims(input.claims);
  const firstById = new Map<string, PortableCardAsset>();
  for (const card of input.cards) if (!firstById.has(card.id)) firstById.set(card.id, card);
  const entries = claims.flatMap(signed => {
    const { claim } = signed;
    const card = firstById.get(claim.assetId);
    return claim.keyId === input.session.keyId && sameWildzPlayerCoordinate(claim.ownerReceizId, input.session.actorId)
      && card && verifyAnyWildsCard(card).ok && wildzUploadCardRootDigest(card) === claim.cardRootDigest
      ? [{card, artifactSha256: claim.sourceArtifactSha256, localUpload: true as const, localUploadKaiUPulse: claim.kaiUPulse, uploadClaim: signed}] : [];
  });
  return entries.length ? issueCrewCustody(input.session.actorId, entries) : null;
}

type NativeGiftCrewSource = Readonly<{ schema: "wildz.native-bearer-crew-source.v128"; keyId: string; applicationId: string; original: ReceizPortableSealedArtifactV124; originProof: unknown; projectionOriginal: ReceizPortableSealedArtifactV124 }>;
const nativeGiftCrewSourceKey = (sha: string) => JSON.stringify(["wildz.native-bearer-crew-source.v128", sha]);
const NATIVE_CREW_MEMORY_KEY = "wildz.native-bearer-crew-admission-key.v128";
const nativeCrewMemoryKey = (sha: string) => JSON.stringify(["wildz.native-bearer-crew-admission.v128", sha]);
type NativeCrewMemory = Readonly<{schema:"wildz.native-bearer-crew-admission.v128";keyId:string;applicationId:string;ownerHandle:string;artifactSha256:string;originProofDigest:string;projectionArtifactSha256:string;sourceDigest:string;signature:Uint8Array}>;
const nativeCrewMemoryBytes = (value:Omit<NativeCrewMemory,"signature">) => new TextEncoder().encode(canonicalPortableCardJson(value)).buffer;
const nativeCrewSourceDigest = (value:unknown) => sha256PortableBasis(canonicalPortableCardJson(value)).replace(/^sha256:/, "");
function validNativeCrewMemoryKey(value:unknown):value is CryptoKey {
  const key=value as CryptoKey|null, algorithm=key?.algorithm as HmacKeyAlgorithm|undefined;
  return key?.type==="secret" && key.extractable===false && algorithm?.name==="HMAC" && algorithm.hash.name==="SHA-256" && algorithm.length===256
    && key.usages.length===2 && key.usages.includes("sign") && key.usages.includes("verify");
}
async function nativeCrewMemoryBasis(source:NativeGiftCrewSource,ownerHandle:string):Promise<Omit<NativeCrewMemory,"signature">>{
 return {schema:"wildz.native-bearer-crew-admission.v128",keyId:source.keyId,applicationId:source.applicationId,ownerHandle,
  artifactSha256:source.original.artifactSha256,originProofDigest:nativeCrewSourceDigest(source.originProof),
  projectionArtifactSha256:source.projectionOriginal.artifactSha256,sourceDigest:nativeCrewSourceDigest(source)};
}

/** This private issuer is reached only after live origin admission, actual native
 * successor ownership and the root-sealed current causal card are verified. */
async function openNativeGiftCrewSource(source:NativeGiftCrewSource,context:{sdk?:ReceizClient;localAdmission?:NativeCrewMemory;retirementAuthorityVerifier?:CreatureRetirementAuthorityVerifier}) {
  if (new TextEncoder().encode(canonicalPortableCardJson(source)).length > 2_000_000) throw Error("wildz_restore_artifact_too_large");
  if (Object.keys(source).sort().join(",") !== "applicationId,keyId,originProof,original,projectionOriginal,schema" || source.schema !== "wildz.native-bearer-crew-source.v128"
    || typeof source.applicationId!=="string" || !source.applicationId || typeof source.keyId!=="string" || !source.keyId) throw Error("wildz_restore_binding_invalid");
  const sourceModule=await import("../../features/play/wallet/wilds-wallet-bearer-gift-source-v128");
  const opened=context.localAdmission ? await sourceModule.readWildsWalletCreaturePayloadV128(source.original)
    : await sourceModule.readWildsWalletCreatureBearerV128(source.original,source.originProof as Parameters<typeof sourceModule.readWildsWalletCreatureBearerV128>[1],context.sdk!,source.applicationId);
  if (opened.derived.appendCount < 1) throw Error("wildz_restore_binding_invalid");
  if(context.localAdmission && canonicalPortableCardJson(await nativeCrewMemoryBasis(source,opened.derived.ownerReceizId))!==canonicalPortableCardJson((({signature:_signature,...basis})=>basis)(context.localAdmission))) throw Error("wildz_restore_binding_invalid");
  const {readWildsWalletCreatureProjectionV128}=await import("../../features/play/wallet/wilds-wallet-bearer-gift-proof");
  const projection=await readWildsWalletCreatureProjectionV128({source:opened,projectionOriginal:source.projectionOriginal,accepted:true,...(context.sdk?{artifacts:context.sdk.artifacts}:{})});
  if (isLivingCardAsset(projection.card) && livingCardHasIrreversibleMortality(projection.card)
    && !verifyLivingCardRetirementAuthority(projection.card, context.retirementAuthorityVerifier)) throw Error("wildz_restore_retirement_authority_untrusted");
  const card = structuredClone(projection.card);
  return { card, ownerHandle: opened.derived.ownerReceizId, artifactSha256: opened.original.artifactSha256, headReference: opened.headReference,
    sourceOriginal: opened.sourceOriginal,
    crewCustody: issueCrewCustody(opened.derived.ownerReceizId, [{ card, artifactSha256: opened.original.artifactSha256, nativeBearer: true, ownershipWitness: wildzOwnershipWitnessFromOpened(opened.opened) }]) };
}

/** Local cache of an actually issued token, never portable title. Recheck the
 * nonextractable HMAC, exact Original/root owner and exact causal card on restart.
 * Missing/edited cache grants nothing and needs the explicit live path again. */
export async function readWildzNativeBearerCrewCustody(database: WildzContinuityDatabase, artifactSha256: string, owner?:{keyId:string;actorId:string}) {
  const source = await database.read<NativeGiftCrewSource>("artifacts", nativeGiftCrewSourceKey(artifactSha256));
  if (!source) return null;
  if (source.original?.artifactSha256 !== artifactSha256 || owner && source.keyId!==owner.keyId) throw Error("wildz_restore_binding_invalid");
  const memory=await database.read<NativeCrewMemory>("meta",nativeCrewMemoryKey(artifactSha256));
  const key=await database.read<unknown>("wrappingKeys",NATIVE_CREW_MEMORY_KEY);
  if(!memory || !validNativeCrewMemoryKey(key) || !(memory.signature instanceof Uint8Array) || memory.signature.length!==32
    || owner && !sameWildzPlayerCoordinate(memory.ownerHandle,owner.actorId)) return null;
  const {signature,...basis}=memory;
  if(!await crypto.subtle.verify("HMAC",key,new Uint8Array(signature).buffer,nativeCrewMemoryBytes(basis))) return null;
  return openNativeGiftCrewSource(source,{localAdmission:memory});
}

export async function admitWildzNativeBearerCrewCustody(input: Readonly<{
  database: WildzContinuityDatabase; sdk:ReceizClient; applicationId:string; keyId:string;
  original: ReceizPortableSealedArtifactV124; originProof: unknown; projectionOriginal:ReceizPortableSealedArtifactV124;
  retirementAuthorityVerifier?: CreatureRetirementAuthorityVerifier;
}>) {
  const source: NativeGiftCrewSource = { schema: "wildz.native-bearer-crew-source.v128", keyId:input.keyId,applicationId:input.applicationId,
    original: input.original, originProof: input.originProof,projectionOriginal:input.projectionOriginal };
  const opened = await openNativeGiftCrewSource(source, input);
  let memoryKey=await input.database.read<unknown>("wrappingKeys",NATIVE_CREW_MEMORY_KEY);
  if(memoryKey===null){
    const generated=await crypto.subtle.generateKey({name:"HMAC",hash:"SHA-256",length:256},false,["sign","verify"]);
    memoryKey=await input.database.transaction(["wrappingKeys"],"readwrite",async tx=>{const existing=await tx.get<unknown>("wrappingKeys",NATIVE_CREW_MEMORY_KEY);if(existing!==null)return existing;await tx.put("wrappingKeys",generated,NATIVE_CREW_MEMORY_KEY);return generated;});
  }
  if(!validNativeCrewMemoryKey(memoryKey))throw Error("wildz_restore_binding_invalid");
  const basis=await nativeCrewMemoryBasis(source,opened.ownerHandle),memory:NativeCrewMemory={...basis,signature:new Uint8Array(await crypto.subtle.sign("HMAC",memoryKey,nativeCrewMemoryBytes(basis)))};
  const key = nativeGiftCrewSourceKey(opened.artifactSha256);
  await input.database.transaction(["artifacts","meta"], "readwrite", async tx => {
    const existing = await tx.get<NativeGiftCrewSource>("artifacts", key);
    if (existing && canonicalPortableCardJson(existing) !== canonicalPortableCardJson(source)) throw Error("wildz_restore_binding_invalid");
    await tx.put("artifacts", source, key);await tx.put("meta",memory,nativeCrewMemoryKey(opened.artifactSha256));
  });
  if (canonicalPortableCardJson(await input.database.read("artifacts", key)) !== canonicalPortableCardJson(source)) throw Error("wildz_restore_storage_failed");
  const saved=await input.database.read<NativeCrewMemory>("meta",nativeCrewMemoryKey(opened.artifactSha256));
  if(!saved || canonicalPortableCardJson((({signature:_signature,...value})=>value)(saved))!==canonicalPortableCardJson(basis)
    || !await crypto.subtle.verify("HMAC",memoryKey,new Uint8Array(saved.signature).buffer,nativeCrewMemoryBytes(basis))) throw Error("wildz_restore_storage_failed");
  return opened;
}

/** Retain custody only from an actual opened-source token, for exact currently
 * admitted cards. A stored source coordinate or lookalike token grants nothing. */
export async function retainWildzCrewCustodyMemory(database: WildzContinuityDatabase,
  owner: { keyId: string; actorId: string }, token: WildzCrewCustody | null | undefined, inventory: readonly PortableCardAsset[]) {
  const group = wildzAdmittedCrewMemory(owner,token,inventory);
  if (!group) return;
  await retainWildzInventoryMemory(database, owner, group.cards, { kind:"crew-custody", coordinates:group.coordinates });
}

export function wildzAdmittedCrewMemory(owner: { actorId: string }, token: WildzCrewCustody | null | undefined,
  inventory: readonly PortableCardAsset[]) {
  const source = token && sameWildzPlayerCoordinate(token.owner, owner.actorId) ? crewAdmissions.get(token) : null;
  if (!source) return;
  // Preserve first-match semantics without scanning the crew per witness.
  const byId = new Map<string, PortableCardAsset>();
  for (const card of inventory) if (!byId.has(card.id)) byId.set(card.id, card);
  const entries = source.flatMap(entry => {
    const card = byId.get(entry.card.id);
    return card && isAdmittedWildsCard(card) && crewEntryAdmitsCard(entry, card)
      ? [{ card, artifactSha256: entry.artifactSha256, nativeBearer: entry.nativeBearer, localUpload: entry.localUpload, ownershipWitness: entry.ownershipWitness }] : [];
  });
  if (!entries.length) return;
  return { cards:entries.map(entry => entry.card), coordinates: entries.map(entry => JSON.stringify([entry.card.id, entry.artifactSha256, entry.nativeBearer ? "native-bearer-v128" : entry.localUpload ? "local-upload-v1" : null, entry.ownershipWitness ?? null]))
  };
}

/** A durable locally authenticated head reissues its exact custody token without
 * reopening the large original Seal. Changed heads return to source inspection. */
export async function restoreWildzCrewCustodyMemory(database: WildzContinuityDatabase,
  owner: { keyId: string; actorId: string }, inventory: readonly PortableCardAsset[]) {
  if (!inventory.length) return null;
  try {
    const memory = await readWildzInventoryMemoryHead(database, owner, "crew-custody");
    if (!memory?.coordinates.length) return null;
    const byId = new Map(inventory.map(card => [card.id, card]));
    const entries: CrewCustodyEntry[] = [];
    const reopen = async (coordinate: string): Promise<CrewCustodyEntry> => {
      const [id, sha, rawKind, heldWitness] = JSON.parse(coordinate) as unknown[];
      const kind = rawKind === null ? undefined : rawKind;
      const card = typeof id === "string" ? byId.get(id) : null;
      if (!card || !isAdmittedWildsCard(card) || typeof sha !== "string" || !/^[a-f0-9]{64}$/.test(sha)) throw Error("wildz_custody_memory_invalid");
      if (kind === "local-upload-v1") {
        const claims = await readWildzOwnerUploadOwnershipClaims(database, owner, [card]);
        const token = await admitWildzUploadClaimCrewCustody({session: owner, cards: [card], claims});
        const entry = token && crewAdmissions.get(token)?.[0];
        if (!entry || entry.artifactSha256 !== sha) throw Error("wildz_custody_memory_invalid");
        return entry;
      }
      let witness: WildzOwnershipWitness | null = null;
      if (heldWitness !== undefined && heldWitness !== null) {
        witness = heldWitness as WildzOwnershipWitness;
        const projection = ownershipSyncProjection(wildzOwnershipWitnessProjectionRecord(card.id, witness));
        if (!projection || !sameWildzPlayerCoordinate(projection.ownerReceizId, owner.actorId)
          || typeof witness.namespace !== "string" || !witness.namespace || typeof witness.genesisOwnerReceizId !== "string"
          || !witness.genesisOwnerReceizId.endsWith(".receiz.id")) throw Error("wildz_custody_memory_invalid");
      }
      const restored = await readWildzNativeBearerCrewCustody(database, sha, owner);
      if (kind !== undefined && kind !== "native-bearer-v128" || kind === "native-bearer-v128" && !restored) throw Error("wildz_custody_memory_invalid");
      if (restored) {
        if (!sameWildzPlayerCoordinate(restored.ownerHandle, owner.actorId) || restored.card.id !== card.id
          || !canOperateWildzCrewCard(card, owner.actorId, restored.crewCustody)) throw Error("wildz_custody_memory_invalid");
      }
      const reopenedWitness = restored && crewAdmissions.get(restored.crewCustody)?.[0]?.ownershipWitness;
      if (reopenedWitness && witness && canonicalPortableCardJson(reopenedWitness) !== canonicalPortableCardJson(witness)) throw Error("wildz_custody_memory_invalid");
      return { card, artifactSha256: sha, ownershipWitness: reopenedWitness ?? witness,
        ...(restored ? { nativeBearer: true as const } : {}) };
    };
    // Bound simultaneous artifact clones. Promise.all preserves the authenticated
    // coordinate order even when some entries reopen before earlier ones.
    const batchSize = 8;
    for (let start = 0; start < memory.coordinates.length; start += batchSize) {
      entries.push(...await Promise.all(memory.coordinates.slice(start, start + batchSize).map(reopen)));
    }
    if (!await matchesWildzInventoryMemoryHead(memory, entries.map(entry => entry.card))) return null;
    return issueCrewCustody(owner.actorId, entries);
  } catch { return null; }
}

export type WildzPlayerBinding = "identity-portable-state" | "identity-v3-binding" | "artifact-v4-required" | null;

export type WildzProofObjectContinuity = {
  schema: "receiz.wildz.verified_artifact.v113" | "receiz.wildz.verified_artifact.v114" | "receiz.wildz.verified_artifact.v116" | "receiz.wildz.verified_artifact.v118" | "receiz.wildz.verified_artifact.v119";
  compatibility: WildzAdmittedArtifact["compatibility"];
  ownerReceizId: string;
  custody: "v113-verified-artifact" | "v114-verified-artifact" | "v116-verified-artifact" | "v118-verified-artifact" | "v119-verified-artifact";
  proofRef: string;
  provenanceRoot: string;
  payloadSha256: string;
  payloadMimeType: string;
  artifactBasisSha256: string;
  artifactBytes: Uint8Array;
  proofClaimId: string;
};

export type WildzRestoreErrorCode =
  | "wildz_restore_identity_missing"
  | "wildz_restore_identity_invalid"
  | "wildz_restore_artifact_too_large"
  | "wildz_restore_portable_signature_invalid"
  | "wildz_restore_card_proof_invalid"
  | "wildz_restore_retirement_authority_untrusted"
  | "wildz_restore_duplicate_card_conflict"
  | "wildz_restore_player_digest_invalid"
  | "wildz_restore_binding_invalid"
  | "wildz_restore_owner_mismatch"
  | "wildz_restore_schema_unsupported"
  | "wildz_restore_storage_failed"
  | "wildz_restore_remote_session_unavailable"
  | "wildz_restore_cursor_stale"
  | "wildz_restore_sync_pending";

export type VerifiedWildzIdentity = {
  session: WildzIdentitySession;
  prepared: PreparedWildzIdentity;
};

export type WildzArtifactInspection =
  | {
      kind: "identity-seal";
      identity: VerifiedWildzIdentity;
      portableAssets: PortableCardAsset[];
      quarantinedAssets?: PortableCardAsset[];
      portableDomainSchemas: string[];
      player: WildsPlayerVaultPayload | null;
      playerBinding: WildzPlayerBinding;
    }
  | {
      kind: "retirement-quarantine";
      code: "wildz_restore_retirement_authority_untrusted";
      memorialAssets: PortableCardAsset[];
      artifactBytes: Uint8Array;
      player: null;
      playerBinding: null;
    }
  | {
      kind: "card-vault";
      identity?: VerifiedWildzIdentity | null;
      assets: PortableCardAsset[];
      quarantinedAssets?: PortableCardAsset[];
      vaultDigest: string;
      player: WildsPlayerVaultPayload | null;
      playerBinding: WildzPlayerBinding;
      proofObject: WildzProofObjectContinuity | null;
    }
  | {
      kind: "commerce-vault";
      identity: VerifiedWildzIdentity | null;
      assets: PortableCardAsset[];
      quarantinedAssets?: PortableCardAsset[];
      sourceSchemas: string[];
      unrelatedDomainSchemas: string[];
      projection: ReceizCommerceVaultProjection;
      proofObject?: WildzProofObjectContinuity | null;
      player: WildsPlayerVaultPayload | null;
      playerBinding: WildzPlayerBinding;
    }
  | { kind: "unsupported"; code: "wildz_artifact_unsupported" }
  | { kind: "invalid"; code: WildzRestoreErrorCode; errors: string[] };

export class WildzRetirementQuarantineError extends Error {
  readonly quarantine: Extract<WildzArtifactInspection, { kind: "retirement-quarantine" }>;
  constructor(quarantine: Extract<WildzArtifactInspection, { kind: "retirement-quarantine" }>) {
    super(quarantine.code);
    this.name = "WildzRetirementQuarantineError";
    this.quarantine = quarantine;
  }
}

export interface WildzArtifactCodec {
  inspectSize?(byteLength: number): Extract<WildzArtifactInspection, { kind: "invalid" }> | null;
  inspect(input: { bytes: Uint8Array; mimeType: string; name?: string }): Promise<WildzArtifactInspection>;
}

export type { RestoredReceizVaultFile, WildzCrossPlatformCardExtraction };

export interface ReceizCommerceVaultReader {
  inspect(input: { bytes: Uint8Array; mimeType: string; name?: string }): Promise<ReceizCommerceVaultInspection | null>;
}

export interface WildzArtifactOpener {
  open(input: { bytes: Uint8Array; mimeType: string; name?: string }): Promise<WildzAdmittedArtifact>;
}

const MAX_ARTIFACT_BYTES = 64 * 1024 * 1024;

function invalid(code: WildzRestoreErrorCode): Extract<WildzArtifactInspection, { kind: "invalid" }> {
  return { kind: "invalid", code, errors: [code] };
}

function inspectRestoreSize(byteLength: number) {
  return byteLength > MAX_ARTIFACT_BYTES ? invalid("wildz_restore_artifact_too_large") : null;
}

function normalizedError(error: unknown): WildzRestoreErrorCode {
  const message = error instanceof Error ? error.message : "";
  if (message === "wildz_restore_duplicate_card_conflict" || message.includes("duplicate_card_conflict")) {
    return "wildz_restore_duplicate_card_conflict";
  }
  if (message === "wildz_restore_player_digest_invalid" || message.includes("player_vault")) {
    return "wildz_restore_player_digest_invalid";
  }
  if (message === "wildz_restore_portable_signature_invalid" || message.includes("portable_state")) {
    return "wildz_restore_portable_signature_invalid";
  }
  if (message === "wildz_restore_artifact_too_large" || message.includes("too_large") || message.includes("bounded restore size")) {
    return "wildz_restore_artifact_too_large";
  }
  if (message === "wildz_restore_owner_mismatch") return "wildz_restore_owner_mismatch";
  if (message === "wildz_restore_retirement_authority_untrusted") return "wildz_restore_retirement_authority_untrusted";
  if (message === "wildz_restore_binding_invalid"
    || message === "wildz_restore_binding_missing"
    || message.startsWith("wildz_artifact_")
    || message.startsWith("receiz_artifact_open_")
    || message === "fixture_artifact_rejected"
    || message.startsWith("wildz_png_proof_object_")
    || message.startsWith("continuity_")) return "wildz_restore_binding_invalid";
  if (message === "wildz_restore_card_proof_invalid"
    || message.startsWith("png_")
    || message.includes("vault_proof")
    || message.includes("card_proof")) return "wildz_restore_card_proof_invalid";
  return "wildz_restore_schema_unsupported";
}

function looksLikeJson(bytes: Uint8Array) {
  for (const byte of bytes.slice(0, 64)) {
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d) continue;
    return byte === 0x7b;
  }
  return false;
}

function isReceizBundleCandidate(bytes: Uint8Array) {
  if (!looksLikeJson(bytes)) return false;
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
    return Boolean(value && typeof value === "object" && !Array.isArray(value)
      && (value as Record<string, unknown>).kind === "receiz.bundle.v1");
  } catch {
    return false;
  }
}

function vaultDigest(assets: readonly PortableCardAsset[]) {
  return sha256PortableBasis(canonicalPortableCardJson(
    assets.map((asset) => ({ id: asset.id, proof: asset.proof.digest }))
  ));
}

export function createWildzArtifactCodec(input: {
  allowQuarantinedIdentityRecovery?: boolean;
  allowQuarantinedCardImport?: boolean;
  identityRepository: Pick<WildzIdentityRepository, "prepare">;
  commerceVaultReader: ReceizCommerceVaultReader;
  artifactOpener?: WildzArtifactOpener;
  documentOpener?: typeof openWildzSealedDocument;
  sealedDocumentStore?: {
    retain(input: { bytes: Uint8Array; filename: string; mimeType: string }): Promise<unknown>;
    openForImport?: ReturnType<typeof createWildzSealedDocumentStore>["openForImport"];
  };
  retirementAuthorityVerifier?: CreatureRetirementAuthorityVerifier;
}): WildzArtifactCodec {
  return createWildzArtifactCodecAtDepth(input, 0);
}

function createWildzArtifactCodecAtDepth(input: Parameters<typeof createWildzArtifactCodec>[0], depth: number, scratchDigest?: string): WildzArtifactCodec {
  return {
    inspectSize: inspectRestoreSize,
    async inspect(artifact) {
      const bytes = artifact.bytes;
      const sizeError = inspectRestoreSize(bytes.byteLength);
      if (sizeError && !isSegmentedWildzVault(bytes)) return sizeError;

      let pngBasis: Uint8Array | null = null;
      if (isWildzPng(bytes)) {
        try {
          const { end, hasProof } = inspectWildzPngProof(bytes);
          // Sealed files are snapshotted by the opener before it yields. An
          // unpacked child already belongs to this import. Keep the original
          // isolation for unsealed external PNGs and historical trailers.
          pngBasis = depth > 0 || (hasProof && end === bytes.byteLength)
            ? bytes.subarray(0,end) : bytes.slice(0,end);
        } catch (error) {
          return invalid(normalizedError(error));
        }
      }

      let legacyIdentityDocument: Awaited<ReturnType<typeof openWildzSealedDocument>> | null = null;
      if (pngBasis && pngBasis.byteLength < bytes.byteLength && hasWildzCanonicalPngProof(pngBasis)) {
        let hasIdentityTrailer = false;
        try {
          await readReceizIdentityArtifact(bytes);
          hasIdentityTrailer = true;
        } catch { /* Other trailers stay on the enclosing-artifact path. */ }
        if (hasIdentityTrailer) {
          try {
            // Receiz's historical Identity Record writer sealed the artwork,
            // then appended the Key after IEND. Verify that exact document
            // separately; its proof grants no authority over the trailer.
            // The document opener rejects native ownership, so a trailer can
            // never bypass a transferred artifact's current-owner checks.
            legacyIdentityDocument = await (input.documentOpener ?? openWildzSealedDocument)({
              bytes: pngBasis, mimeType: "image/png", name: artifact.name
            });
          } catch (error) { return invalid(normalizedError(error)); }
        }
      }

      let proofObject: WildzProofObjectContinuity | null = null;
      let admittedOwnershipWitness: WildzOwnershipWitness | null = null;
      let proofObjectPayload: { bytes: Uint8Array; mimeType: string } | null = null;
      let proofObjectArtifactBytes: Uint8Array | null = isReceizBundleCandidate(bytes) ? bytes : null;
      if (pngBasis && !legacyIdentityDocument) {
        try {
          proofObjectArtifactBytes = readReceizProofObjectFromPng(pngBasis).artifactBytes;
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "wildz_png_proof_object_missing") {
            return invalid(normalizedError(error));
          }
        }
      }
      const packed = pngBasis && !legacyIdentityDocument && hasWildzCardSealPayload(pngBasis);
      if (pngBasis && !legacyIdentityDocument && (packed || hasWildzCanonicalPngProof(pngBasis))) proofObjectArtifactBytes = bytes;
      const proofObjectCandidate = proofObjectArtifactBytes !== null;
      if (proofObjectArtifactBytes !== null) {
        const inspectDocument = async (document: Pick<Awaited<ReturnType<typeof openWildzSealedDocument>>,
          "payloadBytes" | "payloadMimeType" | "payloadFilename">, retain: (inspection:object) => Promise<unknown>) => {
          if (!isWildzPng(document.payloadBytes)) throw Error("wildz_card_png_required");
          let digest: string | undefined;
          const privatePayload = takeWildzImportScratch(document.payloadBytes);
          const unpacked = await unpackWildzCardSealPayload(document.payloadBytes,
            privatePayload ? hash => { digest = hash; } : undefined);
          const restored = await createWildzArtifactCodecAtDepth(input, depth + 1, digest).inspect({
            bytes: unpacked,
            mimeType: document.payloadMimeType, name: document.payloadFilename
          });
          if (restored.kind !== "invalid" && restored.kind !== "unsupported") await retain(restored);
          return restored;
        };
        // The envelope only chooses reader order. The SDK must admit a plain
        // document with no native custody. Native objects still go through
        // the ownership reader and its history append below.
        let documentFailure: unknown;
        if (packed && depth < 4 && !input.documentOpener && input.sealedDocumentStore?.openForImport) {
          const document = await input.sealedDocumentStore.openForImport({
            bytes, filename: artifact.name ?? "wildz.receizbundle", mimeType: artifact.mimeType
          }).catch(error => { documentFailure = error; return null; });
          if (document) {
            try { return await inspectDocument(document, document.retain); }
            catch (error) { return invalid(normalizedError(error)); }
          }
        }
        try {
          if (!input.artifactOpener) throw new Error("wildz_artifact_opener_required");
          const admitted = await input.artifactOpener.open({
            bytes: proofObjectArtifactBytes,
            mimeType: artifact.mimeType,
            ...(artifact.name ? { name: artifact.name } : {})
          });
          admittedOwnershipWitness = admitted.ownershipWitness ?? null;
          const content = await readWildzArtifactCardPayload(admitted);
          proofObjectPayload = {
            bytes: isWildzPng(content.bytes) ? await unpackWildzCardSealPayload(content.bytes) : content.bytes,
            mimeType: content.mimeType
          };
          proofObject = {
            schema: "receiz.wildz.verified_artifact.v119",
            compatibility: admitted.compatibility,
            ownerReceizId: admitted.ownerReceizId,
            custody: "v119-verified-artifact",
            proofRef: admitted.claimId,
            provenanceRoot: admitted.recordId ?? admitted.claimId,
            payloadSha256: admitted.payloadSha256,
            payloadMimeType: admitted.mimeType,
            artifactBasisSha256: admitted.artifactSha256,
            artifactBytes: admitted.artifactBytes.slice(),
            proofClaimId: admitted.claimId
          };
        } catch (error) {
          // A plain sealed document is not native ownership evidence. Unwrap it
          // only through the canonical SDK, then verify the original PNG proof
          // and signed Identity binding through the unchanged inner pipeline.
          try {
            if (depth >= 4) throw new Error("wildz_restore_schema_unsupported");
            if (documentFailure) throw documentFailure;
            const document = await (input.documentOpener ?? openWildzSealedDocument)({ bytes: proofObjectArtifactBytes,
              mimeType: artifact.mimeType, name: artifact.name });
            if (!isWildzPng(document.payloadBytes)) throw error;
            return await inspectDocument(document, async () => input.sealedDocumentStore?.retain({
              bytes: document.exactSealedArtifactBytes, filename: artifact.name ?? "wildz.receizbundle", mimeType: artifact.mimeType
            }));
          } catch (documentError) { return invalid(normalizedError(documentError)); }
        }
      }

      let identity: VerifiedWildzIdentity | null = null;
      let verifiedPortableSnapshot: unknown | null = null;
      let identityError: WildzRestoreErrorCode | null = null;
      let keyFile: ReceizKeyFile | null = null;
      try {
        const imported = await readImportIdentity(proofObjectPayload?.bytes ?? bytes);
        keyFile = imported.keyFile;
        const { projection } = imported;
        // Transfers can preserve an earlier owner's signed payload. It cannot
        // activate that Identity beneath a different current native owner.
        if (proofObject && (!projection.owner.username
          || !sameWildzPlayerCoordinate(projection.owner.username, proofObject.ownerReceizId))) {
          throw new Error("wildz_proof_object_not_identity");
        }
        if (keyFile.portableState && projection.portableStateStatus !== "verified") {
          identityError = "wildz_restore_portable_signature_invalid";
        } else {
          const prepared = await input.identityRepository.prepare(keyFile);
          identity = { session: prepared.session, prepared };
          verifiedPortableSnapshot = projection.portableStateStatus === "verified" ? projection.snapshot : null;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const isMissingPngIdentity = pngBasis !== null && message === "receiz_key_identity_record_missing";
        const isIdentityCandidate = pngBasis !== null || looksLikeJson(bytes);
        if (!proofObjectCandidate && !isMissingPngIdentity && isIdentityCandidate) {
          identityError = message.includes("portable_state")
            ? "wildz_restore_portable_signature_invalid"
            : "wildz_restore_identity_invalid";
        }
      }

      let commerce: ReceizCommerceVaultInspection | null = null;
      let commerceError: WildzRestoreErrorCode | null = null;
      try {
        commerce = await input.commerceVaultReader.inspect({
          bytes,
          mimeType: artifact.mimeType,
          ...(artifact.name ? { name: artifact.name } : {})
        });
      } catch (error) {
        commerceError = normalizedError(error);
      }

      // Once the segmented Vault has read all PNG sections, only the
      // Identity binding and the exact, already checked custody hash remain.
      // Keep the buffer on paths that can return raw quarantine evidence.
      let binding: ReturnType<typeof readWildzIdentityBindingFromEnvelope> | undefined;
      if (scratchDigest && identity && keyFile && !identityError && !commerceError && !commerce
        && !proofObjectPayload && input.allowQuarantinedCardImport) {
        try { binding = readWildzIdentityBindingFromEnvelope(bytes); }
        catch { /* Non-player documents follow the ordinary reader below. */ }
      }
      let extraction!: WildzCrossPlatformCardExtraction;
      let quarantinedAssets: PortableCardAsset[] = [];
      try {
        ({ extraction, quarantinedAssets } = await extractWildzRecoveryCards({
          onPlayerSectionsRead: binding ? () => {
            if ("transfer" in bytes.buffer && typeof bytes.buffer.transfer === "function") bytes.buffer.transfer(0);
          } : undefined,
          pngBasis, verifiedPortableSnapshot, restoredVaultFiles: commerce?.restoredFiles ?? [],
          proofObjectPayload, retirementAuthorityVerifier: input.retirementAuthorityVerifier
        }));
      } catch (error) {
        return invalid(normalizedError(error));
      }

      if (quarantinedAssets.length && (identityError || commerceError || !(input.allowQuarantinedCardImport
        || (input.allowQuarantinedIdentityRecovery && identity && extraction.player)))) {
        return {
          kind: "retirement-quarantine",
          code: "wildz_restore_retirement_authority_untrusted",
          memorialAssets: extraction.assets,
          artifactBytes: bytes.slice(),
          player: null,
          playerBinding: null
        };
      }

      if (identityError) return invalid(identityError);
      if (commerceError) return invalid(commerceError);
      if (identity && extraction.player
        && !sameWildzPlayerCoordinate(extraction.player.playerId, identity.session.actorId)) {
        return invalid("wildz_restore_owner_mismatch");
      }
      if (proofObject && (
        extraction.player && !sameWildzPlayerCoordinate(extraction.player.playerId, proofObject.ownerReceizId)
      )) {
        return invalid("wildz_restore_owner_mismatch");
      }
      let playerBinding: WildzPlayerBinding = null;
      if (extraction.player) {
        if (!identity) {
          playerBinding = "artifact-v4-required";
        } else if (extraction.playerSource === "portable-snapshot") {
          playerBinding = "identity-portable-state";
        } else {
          try {
            // The private unpacked document has just passed the same Vault
            // proof, append and player checks. Verify its signature against
            // those sections without opening the entire inventory a second time.
            if (depth > 0 && !proofObjectPayload && !commerce && extraction.playerSource === "png"
              && extraction.primaryPlayerVaultDigest) {
              await requireWildzPlayerBinding(keyFile ?? await readReceizIdentityArtifact(bytes),
                { vaultDigest: extraction.primaryPlayerVaultDigest, player: extraction.player },
                binding ?? readWildzIdentityBindingFromEnvelope(bytes));
            } else {
              await requireWildzIdentityBindingFromEnvelope(proofObjectPayload?.bytes ?? bytes);
            }
            playerBinding = "identity-v3-binding";
          } catch (error) {
            return invalid(normalizedError(error));
          }
        }
      }
      if (commerce) {
        return {
          kind: "commerce-vault",
          ...(quarantinedAssets.length ? { quarantinedAssets } : {}),
          identity,
          assets: extraction.assets,
          sourceSchemas: [...new Set([commerce.projection.sourceSchema, ...extraction.sourceSchemas])].sort(),
          unrelatedDomainSchemas: extraction.unrelatedDomainSchemas,
          projection: commerce.projection,
          proofObject,
          player: extraction.player,
          playerBinding
        };
      }
      const admitCrewInspection = async <T extends WildzArtifactInspection>(result: T): Promise<T> => {
        if (proofObject?.compatibility === "current-native" && proofObjectPayload) {
          const exact = await extractVerifiedWildzCardsCooperatively({ pngBasis: null, verifiedPortableSnapshot: null,
            restoredVaultFiles: [], proofObjectPayload, retirementAuthorityVerifier: quarantinedAssets.length
              ? { verifyRetirement: () => true } : input.retirementAuthorityVerifier });
          const quarantinedIds = new Set(quarantinedAssets.map(card => card.id));
          const entries = exact.assets.filter(card => !quarantinedIds.has(card.id))
            .map(card => ({ card, artifactSha256: proofObject!.artifactBasisSha256, ownershipWitness: admittedOwnershipWitness }));
          if (entries.length) inspectionCrewAdmissions.set(result, issueCrewCustody(proofObject.ownerReceizId, entries));
        }
        else if (identity && (verifiedPortableSnapshot || playerBinding === "identity-v3-binding")) {
          // The signed snapshot grants local crew control only for its exact cards.
          // Unbound PNG sidecars never inherit this operational admission.
          const exact = playerBinding === "identity-v3-binding" || quarantinedAssets.length ? extraction : await extractVerifiedWildzCardsCooperatively({ pngBasis: null, verifiedPortableSnapshot,
            restoredVaultFiles: [], proofObjectPayload: null, retirementAuthorityVerifier: input.retirementAuthorityVerifier });
          const owner = identity.session.actorId;
          const excluded = new Set(quarantinedAssets);
          const received = exact.assets.filter(card => !excluded.has(card) && !sameWildzPlayerCoordinate(card.manifest.ownerReceizId, owner));
          // The snapshot hash is a custody reference only. With no received
          // cards, there is no reference to issue or full file to copy here.
          if (received.length) {
            const artifactSha256 = scratchDigest ?? await wildzDocumentDigest(bytes);
            inspectionCrewAdmissions.set(result, issueCrewCustody(owner, received.map(card => ({ card, artifactSha256 }))));
          }
        }
        return result;
      };
      if (identity && extraction.player && playerBinding === "identity-v3-binding") {
        return admitCrewInspection({
          kind: "card-vault",
          ...(quarantinedAssets.length ? { quarantinedAssets } : {}),
          identity,
          assets: extraction.assets,
          vaultDigest: vaultDigest(extraction.assets),
          player: extraction.player,
          playerBinding,
          proofObject
        });
      }
      if (identity) {
        if (legacyIdentityDocument) await input.sealedDocumentStore?.retain({
          bytes: legacyIdentityDocument.exactSealedArtifactBytes,
          filename: artifact.name ?? "identity_record.png", mimeType: "image/png"
        });
        return admitCrewInspection({
          kind: "identity-seal",
          ...(quarantinedAssets.length ? { quarantinedAssets } : {}),
          identity,
          portableAssets: extraction.assets,
          portableDomainSchemas: [...new Set([
            ...extraction.sourceSchemas,
            ...extraction.unrelatedDomainSchemas
          ])].sort(),
          player: extraction.player,
          playerBinding
        });
      }
      if (extraction.assets.length) {
        return admitCrewInspection({
          kind: "card-vault",
          assets: extraction.assets,
          ...(quarantinedAssets.length ? { quarantinedAssets } : {}),
          vaultDigest: vaultDigest(extraction.assets),
          player: extraction.player,
          playerBinding,
          proofObject
        });
      }
      if (artifact.mimeType === "image/png" && pngBasis === null) {
        return invalid("wildz_restore_schema_unsupported");
      }
      return { kind: "unsupported", code: "wildz_artifact_unsupported" };
    }
  };
}
