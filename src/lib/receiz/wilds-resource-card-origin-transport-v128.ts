import { canonicalizeReceizV122, digestReceizCanonicalV122, receizBase64UrlDecode, receizBase64UrlEncode, sha256ReceizBytes,
  type ReceizClient, type ReceizPortableSealedArtifactV124 } from "@receiz/sdk";
import type { WildsResourceJournalEventV128 } from "./wilds-resource-journal-v128";
import type { WildsResourceGameplayCommandV128 } from "./wilds-resource-gameplay-v128";
import { decodeWildsResourceEventV128, WILDS_RESOURCE_EVENT_MAX_BYTES_V128 } from "./wilds-resource-event-codec-v128";
import { readWildsResourceSourceArchivePageV128 } from "./wilds-resource-source-archive-v128";
import { assertWildzMarketSourceOriginalReferenceV128, restoreWildzMarketSourceOriginalV128,
  type WildzMarketSourceOriginalReferenceV128 } from "./wildz-market-source-original-locator-v128";
import { createWildzProofSourceRepository } from "./wildz-proof-source-repository";
import { defaultContinuityDatabase } from "./wildz-active-identity";

type CardOrigin = Extract<WildsResourceJournalEventV128, {kind:"card-origin"}>;
type ReferencedOrigin = Readonly<{
  schema: "wildz.resource-card-origin-reference.v128";
  exactEventDigest: string;
  event: Omit<CardOrigin,"sourceOriginal"> & { sourceOriginal: WildzMarketSourceOriginalReferenceV128 };
}>;
type Custody = Pick<ReturnType<typeof createWildzProofSourceRepository>,"read"|"retain">;
const schema = "wildz.resource-card-origin-reference.v128";
const gameplaySchema = "wildz.resource-gameplay-original-references.v128";
const exactSources = createWildzProofSourceRepository(defaultContinuityDatabase);
const fail = (why:string):never => { throw Error(`wilds_resource_origin_${why}`); };
type Original = ReceizPortableSealedArtifactV124;
type Reference = WildzMarketSourceOriginalReferenceV128;
type GameplayEvent = Extract<WildsResourceJournalEventV128, {kind:"replay"|"reserve"|"use"}>;
type GameplayCommand<B> =
  | (Omit<Extract<WildsResourceGameplayCommandV128,{kind:"world"}>, "cardOriginal"|"workerOriginals">
    & {cardOriginal?:B;workerOriginals?:Readonly<Record<string,B>>})
  | (Omit<Extract<WildsResourceGameplayCommandV128,{kind:"animal.hunt"}>, "cardOriginal"> & {cardOriginal?:B})
  | Exclude<WildsResourceGameplayCommandV128,{kind:"world"|"animal.hunt"}>;
export type WildsReferencedGameplayV128 = Readonly<{
  schema: typeof gameplaySchema;
  exactEventDigest: string;
  event: Omit<GameplayEvent,"commands"> & {commands:readonly GameplayCommand<Reference>[]};
}>;
type ReadOptions = Readonly<{original?:Original;custody?:Custody|null}>;

function hasBuild(commands:readonly GameplayCommand<unknown>[]) {
  return commands.some(entry=>entry?.kind==="world" && (entry.command?.type==="creation.construct" || entry.command?.type==="creation.evolve"));
}

function mapOriginals<A,B>(entry:GameplayCommand<A>, map:(original:A)=>B):GameplayCommand<B> {
  if(entry.kind==="world"){
    const {cardOriginal,workerOriginals,...command}=entry;
    return {...command,...(cardOriginal!==undefined?{cardOriginal:map(cardOriginal)}:{}),
      ...(workerOriginals!==undefined?{workerOriginals:Object.fromEntries(Object.entries(workerOriginals).map(([id,original])=>[id,map(original)]))}:{})};
  }
  if(entry.kind==="animal.hunt"){
    const {cardOriginal,...command}=entry;
    return {...command,...(cardOriginal!==undefined?{cardOriginal:map(cardOriginal)}:{})};
  }
  return entry;
}

export function oversizedWildsGameplayV128(event:WildsResourceJournalEventV128):event is GameplayEvent {
  if(!("commands" in event)||!hasBuild(event.commands))return false;
  const originals=new Map<string,number>();
  for(const entry of event.commands)mapOriginals(entry,original=>{
    originals.set(original.artifactSha256,original.exactBytesB64u.length);
    return original;
  });
  return [...originals.values()].reduce((total,length)=>total+length,0)>768*1024;
}

function assertCoordinate(source:ReceizPortableSealedArtifactV124, reference:WildzMarketSourceOriginalReferenceV128) {
  if (source.schema !== "receiz.sealed-artifact-bytes.v124" || source.artifactSha256 !== reference.artifactSha256
    || source.payloadSha256 !== reference.payloadSha256 || source.filename !== reference.filename
    || source.mimeType !== reference.mimeType || source.exactBytesB64u.length !== reference.exactBytesB64uLength) fail("original_coordinate");
}

/** Bind one existing sealed child Original to the complete logical event. The
 * archive stores and moves its exact bytes and cannot issue its ownership. */
export async function prepareWildsCardOriginReference(event:CardOrigin, reference:WildzMarketSourceOriginalReferenceV128):Promise<ReferencedOrigin> {
  assertWildzMarketSourceOriginalReferenceV128(reference);
  assertCoordinate(event.sourceOriginal,reference);
  return {schema,exactEventDigest:await digestReceizCanonicalV122(event),event:{...event,sourceOriginal:reference}};
}

/** Archive the verified card witnesses once and bind the entire expanded event.
 * The signed replay continues to admit the original commands and their history. */
export async function prepareWildsGameplayReferenceV128(event:GameplayEvent,archive:(original:Original)=>Promise<Reference>):Promise<WildsReferencedGameplayV128>{
  const pending=new Map<string,Promise<Reference>>();
  for(const entry of event.commands)mapOriginals(entry,original=>{
    if(!pending.has(original.artifactSha256))pending.set(original.artifactSha256,archive(original));
    return original;
  });
  const retained=new Map(await Promise.all([...pending].map(async ([digest,reference])=>[digest,await reference] as const)));
  const commands=event.commands.map(entry=>mapOriginals(entry,original=>{
    const reference=retained.get(original.artifactSha256)!;
    assertWildzMarketSourceOriginalReferenceV128(reference);
    assertCoordinate(original,reference);
    return reference;
  }));
  return {schema:gameplaySchema,exactEventDigest:await digestReceizCanonicalV122(event),event:{...event,commands}};
}

async function readOriginal(sdk:ReceizClient,reference:Reference,options:ReadOptions){
  assertWildzMarketSourceOriginalReferenceV128(reference);
  const custody=options.custody===undefined?(typeof indexedDB==="undefined"?null:exactSources):options.custody;
  const carried=options.original?.artifactSha256===reference.artifactSha256?options.original:undefined;
  if(carried){
    const bytes=receizBase64UrlDecode(carried.exactBytesB64u);
    if(receizBase64UrlEncode(bytes)!==carried.exactBytesB64u||await sha256ReceizBytes(bytes)!==reference.artifactSha256)fail("original_digest");
  }
  const held=carried??(await custody?.read(reference.artifactSha256))?.artifact;
  const original=held??await restoreWildzMarketSourceOriginalV128(reference,part=>readWildsResourceSourceArchivePageV128(sdk,part));
  assertCoordinate(original,reference);
  return {original,async retain(){if(!held)await custody?.retain({bytes:receizBase64UrlDecode(original.exactBytesB64u),filename:original.filename,mimeType:original.mimeType});}};
}

async function readGameplay(sdk:ReceizClient,value:WildsReferencedGameplayV128,options:ReadOptions):Promise<GameplayEvent>{
  const {event,exactEventDigest}=value;
  if(Object.keys(value).sort().join()!=="event,exactEventDigest,schema"||!/^[a-f0-9]{64}$/.test(exactEventDigest)
    ||event?.schema!=="wildz.resource-command.v128"||!["replay","reserve","use"].includes(event.kind)
    ||!Array.isArray(event.commands)||event.commands.length>1024||!hasBuild(event.commands))fail("reference_invalid");
  const references=new Map<string,Reference>();
  let originalBytes=0;
  for(const entry of event.commands)mapOriginals(entry,reference=>{
    assertWildzMarketSourceOriginalReferenceV128(reference);
    originalBytes+=reference.exactBytesB64uLength;
    if(originalBytes>WILDS_RESOURCE_EVENT_MAX_BYTES_V128)fail("reference_size");
    const prior=references.get(reference.artifactSha256);
    if(prior && canonicalizeReceizV122(prior)!==canonicalizeReceizV122(reference))fail("original_coordinate");
    references.set(reference.artifactSha256,reference);
    return reference;
  });
  const sources=new Map<string,Awaited<ReturnType<typeof readOriginal>>>();
  for(const [digest,reference] of references)sources.set(digest,await readOriginal(sdk,reference,options));
  const expanded={...event,commands:event.commands.map(entry=>mapOriginals(entry,reference=>sources.get(reference.artifactSha256)!.original))} as GameplayEvent;
  if(await digestReceizCanonicalV122(expanded)!==exactEventDigest)fail("event_digest");
  await Promise.all([...sources.values()].map(source=>source.retain()));
  return expanded;
}

/** Admit the enclosing replay Source before calling this reader. It restores
 * bytes for the existing card-origin verifier, including pre-reference events. */
export async function readWildsResourceReplayEvent(sdk:ReceizClient,wire:unknown,
 options:ReadOptions = {}):Promise<WildsResourceJournalEventV128>{
  if(wire && typeof wire==="object" && "schema" in wire && wire.schema===gameplaySchema)
    return readGameplay(sdk,wire as WildsReferencedGameplayV128,options);
  if (!wire || typeof wire !== "object" || !("schema" in wire) || wire.schema !== schema)
    return await decodeWildsResourceEventV128(wire) as WildsResourceJournalEventV128;
  const value=wire as ReferencedOrigin;
  if(Object.keys(value).sort().join()!=="event,exactEventDigest,schema" || !/^[a-f0-9]{64}$/.test(value.exactEventDigest)
    || value.event?.schema!=="wildz.resource-command.v128" || value.event.kind!=="card-origin")fail("reference_invalid");
  const {original,retain}=await readOriginal(sdk,value.event.sourceOriginal,options);
  const event:CardOrigin={...value.event,sourceOriginal:original};
  if(await digestReceizCanonicalV122(event)!==value.exactEventDigest)fail("event_digest");
  await retain();
  return event;
}

export async function retainWildsCardOriginOriginal(original:ReceizPortableSealedArtifactV124,database:typeof defaultContinuityDatabase) {
  await createWildzProofSourceRepository(database).retain({bytes:receizBase64UrlDecode(original.exactBytesB64u),filename:original.filename,mimeType:original.mimeType});
}
