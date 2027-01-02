import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import {
  signReceizIdentityLoginProof, verifyReceizIdentityPublicKeyProjectionSignature,
  receizBase64UrlEncode, type ReceizKeyFile, type ReceizIdentityLoginProof
} from '@receiz/sdk';
import {canonicalPortableCardJson,portableCardBaseProofAsset,sha256PortableBasis,verifyAnyWildsCard,type PortableCardAsset} from '../../features/play/portable-card';
import {parseWildzPlayerCoordinate,sameWildzPlayerCoordinate} from './wildz-player-coordinate';
import type {WildzIdentitySession} from './wildz-identity-repository';
import type {WildzContinuityDatabase,WildzContinuityTransaction} from '../storage/wildz-indexed-db';
import type {WildzOwnershipSyncProjection} from './wildz-ownership-reconcile';

export const WILDZ_UPLOAD_OWNERSHIP_SCHEMA='wildz.identity-upload-claim.v1';
export type WildzUploadOwnershipClaim=Readonly<{
 schema:typeof WILDZ_UPLOAD_OWNERSHIP_SCHEMA;assetId:string;cardProofDigest:string;cardRootDigest:string;cardRoot:PortableCardAsset;
 sourceArtifactSha256:string;ownerReceizId:string;previousOwnerReceizId:string;keyId:string;
 attemptId:string;kaiUPulse:string;uploadedAt:string;
 authority:'local-upload-display-and-sync-only';
}>;
export type WildzSignedUploadOwnershipClaim=Readonly<{
 schema:'wildz.signed-identity-upload-claim.v1';claim:WildzUploadOwnershipClaim;
 proof:ReceizIdentityLoginProof & {publicKeyRawB64u:string};
}>;
const verifiedProjections=new WeakMap<object,WildzOwnershipSyncProjection>();
const digest=(value:unknown)=>sha256PortableBasis(canonicalPortableCardJson(value));
const headKey=(id:string)=>JSON.stringify([WILDZ_UPLOAD_OWNERSHIP_SCHEMA,'head',id]);
// Stop before the opening quote so even IDs starting with \uffff are in range.
const headPrefix = JSON.stringify([WILDZ_UPLOAD_OWNERSHIP_SCHEMA, 'head']).slice(0, -1) + ',';
const attemptKey=(keyId:string,id:string,attemptId:string)=>JSON.stringify([WILDZ_UPLOAD_OWNERSHIP_SCHEMA,keyId,id,attemptId]);
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const closed=(value:Record<string,unknown>,keys:string)=>Object.keys(value).sort().join(',')===keys.split(',').sort().join(',');
const SHA=/^[a-f0-9]{64}$/;
const PROOF=/^sha256:[a-f0-9]{64}$/;
const ATTEMPT=/^[a-zA-Z0-9:_-]{1,160}$/;
const exactKai=/^(?:0|[1-9][0-9]{0,39})$/;

/** The immutable birth/base proof is the root; growth and republishing never create a claim. */
// Proof admission is still owned by the portable card reader. A transfer
// or append creates a new object, which must derive its own root.
const admittedRoots = new WeakMap<PortableCardAsset,string>();
export function wildzUploadCardRootDigest(card: PortableCardAsset) {
  const known = admittedRoots.get(card);
  if (known !== undefined) return known;
  const root = portableCardBaseProofAsset(card).proof.digest;
  if (isAdmittedWildsCard(card)) admittedRoots.set(card, root);
  return root;
}
function parseSignedUploadClaim(value:unknown):WildzSignedUploadOwnershipClaim|null{
 if(record(value)&&verifiedProjections.has(value))return value as unknown as WildzSignedUploadOwnershipClaim;
 if(!record(value)||!closed(value,'schema,claim,proof')||value.schema!=='wildz.signed-identity-upload-claim.v1'||!record(value.claim)||!record(value.proof))return null;
 const c=value.claim,p=value.proof;
 if(!closed(c,'schema,assetId,cardProofDigest,cardRootDigest,cardRoot,sourceArtifactSha256,ownerReceizId,previousOwnerReceizId,keyId,attemptId,kaiUPulse,uploadedAt,authority')
  ||c.schema!==WILDZ_UPLOAD_OWNERSHIP_SCHEMA||c.authority!=='local-upload-display-and-sync-only'
  ||typeof c.assetId!=='string'||!/^wilds:[a-f0-9]{24}$/.test(c.assetId)
  ||typeof c.cardProofDigest!=='string'||!PROOF.test(c.cardProofDigest)||typeof c.cardRootDigest!=='string'||!PROOF.test(c.cardRootDigest)
  ||typeof c.sourceArtifactSha256!=='string'||!SHA.test(c.sourceArtifactSha256)
  ||!record(c.cardRoot)||!verifyAnyWildsCard(c.cardRoot as PortableCardAsset).ok||(c.cardRoot as PortableCardAsset).id!==c.assetId||(c.cardRoot as PortableCardAsset).proof.digest!==c.cardRootDigest
  ||wildzUploadCardRootDigest(c.cardRoot as PortableCardAsset)!==c.cardRootDigest
  ||typeof c.keyId!=='string'||!SHA.test(c.keyId)||typeof c.attemptId!=='string'||!ATTEMPT.test(c.attemptId)
  ||typeof c.kaiUPulse!=='string'||!exactKai.test(c.kaiUPulse)||typeof c.uploadedAt!=='string'||!Number.isFinite(Date.parse(c.uploadedAt))
  ||typeof c.ownerReceizId!=='string'||parseWildzPlayerCoordinate(c.ownerReceizId)?.profileHandle!==c.ownerReceizId
  ||typeof c.previousOwnerReceizId!=='string'||parseWildzPlayerCoordinate(c.previousOwnerReceizId)?.profileHandle!==c.previousOwnerReceizId
  ||!closed(p,'schema,keyId,alg,challengeB64Url,signatureB64Url,publicKeyRawB64u')||p.schema!=='receiz.identity.login_proof.v1'||p.keyId!==c.keyId
  ||typeof p.alg!=='string'||typeof p.publicKeyRawB64u!=='string'||typeof p.signatureB64Url!=='string'
  ||p.challengeB64Url!==receizBase64UrlEncode(new TextEncoder().encode(canonicalPortableCardJson(c))))return null;
 return value as unknown as WildzSignedUploadOwnershipClaim;
}

export function parseWildzSignedUploadOwnershipClaim(value:unknown):WildzSignedUploadOwnershipClaim|null {
 try { return parseSignedUploadClaim(value); } catch { return null; }
}

function freezeOwnershipClaim<T>(value:T):T{
 if(value&&typeof value==='object'){Object.values(value).forEach(freezeOwnershipClaim);Object.freeze(value);}
 return value;
}

/** Every receiving boundary verifies the specific upload challenge with the SDK.
 * This proves this identity's claim, below native transfer/settlement admission. */
export async function verifyWildzPublishedOwnershipClaims(values:readonly unknown[]){
 const accepted:WildzSignedUploadOwnershipClaim[]=[],seen=new Set<string>();
 for(const value of values){
  const parsed=parseWildzSignedUploadOwnershipClaim(value);if(!parsed)continue;
  const pin=`${parsed.proof.keyId}:${parsed.proof.signatureB64Url}:${parsed.proof.challengeB64Url}`;
  if(seen.has(pin))continue;seen.add(pin);
  // Only this exact recursively frozen instance passed the SDK check.
  // Structured clones, restored receipts and remote rows always verify afresh.
  if(verifiedProjections.has(parsed)){accepted.push(parsed);continue;}
  const signed=freezeOwnershipClaim(structuredClone(parsed));
  const {keyId,alg,publicKeyRawB64u,challengeB64Url,signatureB64Url}=signed.proof;
  if(!await verifyReceizIdentityPublicKeyProjectionSignature({keyId,alg,publicKeyRawB64u,challengeB64Url,signatureB64Url}))continue;
  const c=signed.claim,head=digest(c).slice(7);
  verifiedProjections.set(signed,Object.freeze({assetId:c.assetId,artifactId:c.sourceArtifactSha256,previousOwnerReceizId:c.previousOwnerReceizId,ownerReceizId:c.ownerReceizId,
   headReference:`upload:${head}`,historyDigestSha256:head,appendCount:1,witnessedKaiPulse:String(BigInt(c.kaiUPulse)/1_000_000n),witnessedKaiUPulse:c.kaiUPulse,witnessedAt:c.uploadedAt}));
  accepted.push(signed);
 }
 return accepted;
}
export function verifiedWildzUploadOwnershipProjection(value:unknown){return record(value)?verifiedProjections.get(value)??null:null;}

type PlayerReceipt = {eventId:string;digest:string;ownershipClaim?:unknown};

/** Only new, exact upload receipts of this keeper. The signed player envelope
 * binds the list, but cannot stand in for an individual upload signature. */
export async function verifiedWildzUploadAdditions(owner: {actorId:string;keyId:string},
 prior: readonly PlayerReceipt[], incoming: readonly PlayerReceipt[]) {
 if (!incoming.some(row => row.ownershipClaim)) return [];
 const known = new Set(prior.map(receipt => receipt.eventId));
 const additions = [];
 for (const receipt of incoming) {
  if (!receipt.ownershipClaim || known.has(receipt.eventId)) continue;
  const [signed] = await verifyWildzPublishedOwnershipClaims([receipt.ownershipClaim]);
  if (!signed || signed.claim.keyId !== owner.keyId || !sameWildzPlayerCoordinate(signed.claim.ownerReceizId,owner.actorId)) continue;
  const hash = digest(signed);
  if (receipt.digest !== hash || receipt.eventId !== "upload:" + hash.slice(7)) continue;
  additions.push({eventId:receipt.eventId,digest:hash,ownershipClaim:signed});
  known.add(receipt.eventId);
 }
 return additions;
}

export async function readWildzUploadOwnershipHeads(database:WildzContinuityDatabase,assetIds:readonly string[]){
 // A database.read opens a transaction, timer and completion listener. Bound
 // the number of outstanding reads, preserving order and per-head history.
 const values: unknown[] = [];
 let dense = false;
 for (let start = 0; start < assetIds.length; start += 64) {
  const batch = assetIds.slice(start, start + 64);
  const rows = await database.transaction(['meta'], 'readonly', async tx => {
   // Only skip absent keys in this transaction's complete snapshot. Never
   // carry absence across batches, imports or tabs. A full probe falls back
   // to the original exact reads, including keys beyond the probe.
   let keys = batch.map(headKey);
   if (!dense && keys.length >= 8 && tx.getAllKeysByPrefix) {
    const limit = 64;
    const found = await tx.getAllKeysByPrefix('meta', headPrefix, limit);
    dense = found.length >= limit;
    if (!dense) {
     const present = new Set(found);
     keys = keys.filter(key => present.has(key));
    }
   }
   return Promise.all(keys.map(key => tx.get<unknown>('meta', key)));
  });
  for (const row of rows) {
   if (Array.isArray(row)) {
    for (const entry of row) values.push(entry);
   } else if (row != null) values.push(row);
  }
 }
 return verifyWildzPublishedOwnershipClaims(values);
}
export async function readWildzOwnerUploadOwnershipClaims(database:WildzContinuityDatabase,session:Pick<WildzIdentitySession,'keyId'|'actorId'>,assets:readonly PortableCardAsset[]){
 const heads=await readWildzUploadOwnershipHeads(database,assets.map(c=>c.id));
 const cards=new Map(assets.map(c=>[c.id,c]));
 return heads.filter(({claim})=>claim.keyId===session.keyId&&sameWildzPlayerCoordinate(claim.ownerReceizId,session.actorId)
  &&cards.has(claim.assetId)&&wildzUploadCardRootDigest(cards.get(claim.assetId)!)===claim.cardRootDigest);
}

/** Reopen an exact upload already retained by this device, even after another
 * upload advances the card's current custody head. */
export async function readWildzUploadOwnershipAttempt(database: WildzContinuityDatabase, keyId: string, assetId: string, attemptId: string) {
 const raw = await database.read<unknown>('meta', attemptKey(keyId, assetId, attemptId));
 const [signed] = await verifyWildzPublishedOwnershipClaims([raw]);
 return signed?.claim.keyId === keyId && signed.claim.assetId === assetId && signed.claim.attemptId === attemptId ? signed : null;
}

// A locator contains no proof or card data. Reopen the immutable signed attempt
// before using it, even after a newer upload has displaced it from the head.
const sourcePrefix = JSON.stringify([WILDZ_UPLOAD_OWNERSHIP_SCHEMA, "source"]).slice(0, -1) + ',';
const sourceKey = (assetId: string, sha: string) => JSON.stringify([WILDZ_UPLOAD_OWNERSHIP_SCHEMA, "source", sha, assetId]);
const receiptKey = ({claim}: WildzSignedUploadOwnershipClaim) => attemptKey(claim.keyId, claim.assetId, claim.attemptId);

async function readUploadSource(tx: WildzContinuityTransaction, id: string, sha: string) {
 const raw = await tx.get<unknown>("meta", sourceKey(id, sha));
 const keys: string[] = [];
 if (Array.isArray(raw)) for (const item of raw.slice(0, 2)) {
   if (record(item) && typeof item.keyId === "string" && SHA.test(item.keyId)
     && typeof item.attemptId === "string" && ATTEMPT.test(item.attemptId)) {
     keys.push(attemptKey(item.keyId, id, item.attemptId));
   }
 }
 const values = await Promise.all(keys.map(k => tx.get<unknown>("meta", k)));
 return {raw, keys, values};
}

async function reopenUploadSource(source: Awaited<ReturnType<typeof readUploadSource>>, id: string, sha: string) {
 const receipts: WildzSignedUploadOwnershipClaim[] = [];
 for (const [i, value] of source.values.entries()) {
   const [row] = await verifyWildzPublishedOwnershipClaims([value]);
   if (row && row.claim.assetId === id && row.claim.sourceArtifactSha256 === sha && source.keys[i] === receiptKey(row)) receipts.push(row);
 }
 return receipts;
}

// At most two distinct uploaders are needed to detect a conflict for any
// player. All original attempts remain individually available in history.
function sourceLocators(existing: readonly WildzSignedUploadOwnershipClaim[], next: WildzSignedUploadOwnershipClaim) {
 const owners = new Map<string, Pick<WildzUploadOwnershipClaim, "keyId" | "attemptId">>();
 for (const {claim} of [...existing,next]) owners.set(claim.ownerReceizId, {keyId:claim.keyId, attemptId:claim.attemptId});
 return [...owners.values()].slice(0, 2);
}

// Migrate a pre-index head when it is superseded without scanning the Vault.
async function indexEarlierFiles(tx: WildzContinuityTransaction, prior: readonly WildzSignedUploadOwnershipClaim[], next: WildzUploadOwnershipClaim) {
 for (const row of prior) {
   const {assetId,sourceArtifactSha256} = row.claim;
   if (assetId !== next.assetId || sourceArtifactSha256 === next.sourceArtifactSha256) continue;
   const locator = sourceKey(assetId,sourceArtifactSha256);
   if (await tx.get("meta",locator) === null) await tx.put("meta",sourceLocators([],row),locator);
 }
}

// A known signed attempt consumes these exact bytes for another uploader.
// This never grants title or removes a creature from a held Vault.
function assertUnusedUpload(claims: readonly WildzSignedUploadOwnershipClaim[], owner: string, card: PortableCardAsset, sha: string) {
 if (claims.some(({claim}) => claim.assetId === card.id && claim.sourceArtifactSha256 === sha
   && claim.cardRootDigest === wildzUploadCardRootDigest(card) && !sameWildzPlayerCoordinate(claim.ownerReceizId, owner)))
   throw Error("wildz_restore_card_transferred");
}
export async function assertFreshWildzUpload(database: WildzContinuityDatabase, owner: string, cards: readonly PortableCardAsset[], bytes: Uint8Array) {
 if (!cards.length) return;
 const claims = await readWildzUploadOwnershipHeads(database, cards.map(card => card.id));
 // A lost or unreadable head cannot hide independently held signed attempts.
 // Skip hashing large first-time imports if no source index exists at all.
 if (!claims.length && await database.transaction(["meta"], "readonly", async tx =>
   (await tx.getAllKeysByPrefix?.("meta", sourcePrefix, 1))?.length === 0)) return;
 const {sha256WildzArtifactBytes} = await import("./wildz-artifact-custody");
 const sha = await sha256WildzArtifactBytes(bytes);
 const byId = new Map(cards.map(card => [card.id, card]));
 for (const row of claims) {
   const card = byId.get(row.claim.assetId);
   if (card) assertUnusedUpload([row], owner, card, sha);
 }
 const ids = [...byId.keys()];
 const prefix = sourcePrefix + JSON.stringify(sha) + ",";
 for (let start = 0; start < ids.length; start += 64) {
   const batch = ids.slice(start, start + 64);
   const sources = await database.transaction(["meta"], "readonly", async tx => {
     const keys = batch.length >= 8 && tx.getAllKeysByPrefix ? await tx.getAllKeysByPrefix("meta",prefix,64) : null;
     const present = keys && keys.length < 64 ? new Set(keys) : null;
     return Promise.all(batch.map(id => present && !present.has(sourceKey(id,sha)) ? null : readUploadSource(tx, id, sha)));
   });
   for (const [i, source] of sources.entries()) {
     if (!source) continue;
     const id = batch[i]!, card = byId.get(id);
     if (card) assertUnusedUpload(await reopenUploadSource(source, id, sha), owner, card, sha);
   }
 }
}

/** Call only after an explicit card/Vault upload has durably admitted its exact
 * cards. Keep each immutable attempt and exact coordinate through every retry. */
export async function recordWildzUploadOwnershipClaims(input:Readonly<{
 database:WildzContinuityDatabase;session:Pick<WildzIdentitySession,'keyId'|'actorId'|'localAuthority'|'remoteStatus'>;keyFile:ReceizKeyFile;
 assets:readonly PortableCardAsset[];sourceBytes:Uint8Array;attemptId:string;kaiUPulse:string;uploadedAt:string;assertCurrent?:()=>void;
}>){
 const {database,session,keyFile}=input,owner=parseWildzPlayerCoordinate(session.actorId)?.profileHandle;
 if(session.localAuthority!=='verified'||!owner||keyFile.keyId!==session.keyId
  ||session.remoteStatus!=='connected'&&!sameWildzPlayerCoordinate(keyFile.owner.username??'',owner))throw Error('wildz_upload_claim_identity_mismatch');
 input.assertCurrent?.();
 const sourceArtifactSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input.sourceBytes.slice().buffer)),b=>b.toString(16).padStart(2,'0')).join('');
 const {readTransferMemory, transferredCardError} = await import("../../features/identity/wildz-transfer-memory");
 const transfers = await readTransferMemory(database, input.assets);
 if ([...transfers.heads.values()].some(step => !sameWildzPlayerCoordinate(step.to, owner))) throw Error(transferredCardError);
 const accepted:WildzSignedUploadOwnershipClaim[]=[];
 for(const card of input.assets){
  if(!verifyAnyWildsCard(card).ok)throw Error('wildz_upload_claim_card_invalid');
  const key=attemptKey(session.keyId,card.id,input.attemptId);
  const [rawPrior,source,held]=await database.transaction(['meta'],'readonly',tx=>Promise.all([
   tx.get<unknown>('meta',headKey(card.id)),readUploadSource(tx,card.id,sourceArtifactSha256),tx.get<unknown>('meta',key)
  ]));
  const priorHeads=await verifyWildzPublishedOwnershipClaims(Array.isArray(rawPrior)?rawPrior:[rawPrior]);
  const indexed=await reopenUploadSource(source,card.id,sourceArtifactSha256);
  assertUnusedUpload([...priorHeads,...indexed], owner, card, sourceArtifactSha256);
  const prior=[...priorHeads].sort((a,b)=>BigInt(a.claim.kaiUPulse)>BigInt(b.claim.kaiUPulse)?-1:1)[0],root=wildzUploadCardRootDigest(card);
  let signed=(await verifyWildzPublishedOwnershipClaims([held]))[0];
  if(!signed){
   const previousOwnerReceizId=prior?.claim.cardRootDigest===root?prior.claim.ownerReceizId:parseWildzPlayerCoordinate(card.manifest.ownerReceizId)?.profileHandle;
   if(!previousOwnerReceizId)throw Error('wildz_upload_claim_owner_invalid');
   const claim:WildzUploadOwnershipClaim={schema:WILDZ_UPLOAD_OWNERSHIP_SCHEMA,assetId:card.id,cardProofDigest:card.proof.digest,cardRootDigest:root,cardRoot:structuredClone(portableCardBaseProofAsset(card)),sourceArtifactSha256,
    ownerReceizId:owner,previousOwnerReceizId,keyId:session.keyId,attemptId:input.attemptId,kaiUPulse:input.kaiUPulse,uploadedAt:input.uploadedAt,authority:'local-upload-display-and-sync-only'};
   const proof=await signReceizIdentityLoginProof({keyFile,challengeText:canonicalPortableCardJson(claim)});
   signed={schema:'wildz.signed-identity-upload-claim.v1',claim,proof:{...proof,publicKeyRawB64u:keyFile.crypto.publicKeyRawB64u}};
   if(!(await verifyWildzPublishedOwnershipClaims([signed])).length)throw Error('wildz_upload_claim_signature_invalid');
  }
  if(receiptKey(signed)!==key||signed.claim.sourceArtifactSha256!==sourceArtifactSha256||signed.claim.cardRootDigest!==root||signed.claim.cardProofDigest!==card.proof.digest||signed.claim.ownerReceizId!==owner)throw Error('wildz_upload_claim_attempt_conflict');
  if(held && indexed.some(row=>receiptKey(row)===key)){
   input.assertCurrent?.();
   accepted.push(signed);
   continue;
  }
  input.assertCurrent?.();
  const admitted=signed;
  await database.transaction(['meta'],'readwrite',async tx=>{
   await transfers.commit(tx);
   const existing=await tx.get<unknown>('meta',key),head=await tx.get<unknown>('meta',headKey(card.id));
   if(existing&&canonicalPortableCardJson(existing)!==canonicalPortableCardJson(admitted))throw Error('wildz_upload_claim_attempt_conflict');
   if(canonicalPortableCardJson(head)!==canonicalPortableCardJson(rawPrior))throw Error('wildz_upload_claim_head_changed');
   const locator=sourceKey(card.id,sourceArtifactSha256);
   if(canonicalPortableCardJson(await tx.get('meta',locator))!==canonicalPortableCardJson(source.raw))throw Error('wildz_upload_claim_head_changed');
   await indexEarlierFiles(tx,priorHeads,admitted.claim);
   await tx.put('meta',sourceLocators(indexed,admitted),locator);
   await tx.put('meta',admitted,key);await tx.put('meta',retainedClaimHead(priorHeads,admitted),headKey(card.id));
  });
  const [saved]=await verifyWildzPublishedOwnershipClaims([await database.read('meta',key)]);
  if(!saved||canonicalPortableCardJson(saved)!==canonicalPortableCardJson(admitted))throw Error('wildz_upload_claim_storage_failed');
  accepted.push(saved);
 }
 return accepted;
}

function retainedClaimHead(existing:readonly WildzSignedUploadOwnershipClaim[],next:WildzSignedUploadOwnershipClaim){
 const latest=existing.reduce((max,row)=>BigInt(row.claim.kaiUPulse)>max?BigInt(row.claim.kaiUPulse):max,-1n),kai=BigInt(next.claim.kaiUPulse);
 if(latest>kai)return existing.length===1?existing[0]!:existing;
 if(latest<kai)return next;
 const equal=existing.filter(row=>BigInt(row.claim.kaiUPulse)===kai);
 if(equal.some(row=>canonicalPortableCardJson(row)===canonicalPortableCardJson(next)))return equal.length===1?equal[0]!:equal;
 return [...equal,next];
}

/** Restore/read delivery replays the original signature and exact Kai coordinate.
 * Never re-sign or substitute the time at which this projection was observed. */
export async function retainVerifiedWildzUploadOwnershipClaims(database:WildzContinuityDatabase,values:readonly unknown[],mode:"restore"|"source-only"="restore"){
 const claims=await verifyWildzPublishedOwnershipClaims(values);
 for(const signed of claims){
  const {claim}=signed,key=attemptKey(claim.keyId,claim.assetId,claim.attemptId);
  for(let attempt=0;attempt<3;attempt++){
   const locator=sourceKey(claim.assetId,claim.sourceArtifactSha256);
   const [raw,source]=await database.transaction(['meta'],'readonly',tx=>Promise.all([
    tx.get<unknown>('meta',headKey(claim.assetId)),readUploadSource(tx,claim.assetId,claim.sourceArtifactSha256)
   ]));
   // A repeated restore of an identical, already verified signed receipt
   // needs neither a second signature pass nor a write transaction.
   const exact = source.keys.indexOf(key);
   if (exact >= 0 && JSON.stringify(source.values[exact]) === JSON.stringify(signed)
     && (mode==="source-only" || JSON.stringify(raw) === JSON.stringify(signed))) break;
   const indexed=await reopenUploadSource(source,claim.assetId,claim.sourceArtifactSha256);
   // Public history can protect exact bytes without replacing a held claim.
   const prior=mode==="source-only"?[]:await verifyWildzPublishedOwnershipClaims(Array.isArray(raw)?raw:[raw]);
   const head=mode==="source-only"?raw:retainedClaimHead(prior,signed);
   const committed=await database.transaction(['meta'],'readwrite',async tx=>{
    if(canonicalPortableCardJson(await tx.get('meta',headKey(claim.assetId)))!==canonicalPortableCardJson(raw))return false;
    if(canonicalPortableCardJson(await tx.get('meta',locator))!==canonicalPortableCardJson(source.raw))return false;
    const held=await tx.get<unknown>('meta',key);
    if(held&&canonicalPortableCardJson(held)!==canonicalPortableCardJson(signed))throw Error('wildz_upload_claim_attempt_conflict');
    await indexEarlierFiles(tx,prior,claim);
    if(!held)await tx.put('meta',signed,key);
    if(!indexed.some(row=>row.claim.ownerReceizId===claim.ownerReceizId))await tx.put('meta',sourceLocators(indexed,signed),locator);
    if(canonicalPortableCardJson(head)!==canonicalPortableCardJson(raw))await tx.put('meta',head,headKey(claim.assetId));
    return true;
   });
   if(committed)break;
   if(attempt===2)throw Error('wildz_upload_claim_head_changed');
  }
 }
 return claims;
}
