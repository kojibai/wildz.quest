import {namePolicy,sealedNameBonus} from './wildz-name-bonus';
import {canonicalizeReceizV122,digestReceizCanonicalV122,quoteReceizDisplayUsdV122} from '@receiz/sdk';
import {computeIntrinsicUnsigned,stableStringify,SIGIL_VALUATION_ALGORITHM,SIGIL_VALUATION_POLICY_CHECKSUM,
 SIGIL_VALUATION_POLICY,SIGIL_VALUATION_ROUNDING,type SigilMetadataLite} from '@receiz/sdk/valuation';
import {ascensionValueUnits,growthValuePolicy,unitsPerBps} from '../play/ascension-value';
import {applyEffects} from '../play/creature-history';
import type {CreatureHistoryProjection} from '../play/creature-history-types';
import {creatureForm} from '../play/creature-catalog';
import {currentCreatureHistoryProjection} from '../play/living-card-proof';
import {isLivingCardAsset} from '../play/living-card-types';
import {verifyAnyWildsCard,type PortableCardAsset} from '../play/portable-card';
import {deriveKaiKlokMoment,deriveKaiKlokMomentFromUPulse,kaiUPulseFromISOString} from '../play/kai-klok-moment';
import type {WildzMarketValueRead,WildzMarketValuePoint,WildzMarketValueProjection} from './wildz-market-value';
import {calculateReceizLocalDisplayRateV129,receizLocalDisplayRateAmountV129} from './receiz-local-display-rate-v129';
import {renderWildsCardSvg} from '../play/card-svg';

export type WildzMarketLocalValueEvaluationV129=Readonly<{
 valuationKaiUPulse:string;
 /** Optional pinned display basis for replay. Otherwise use Receiz's local
  * Wallet display policy; neither path fetches a quote or opens Wallet. */
 usdPerPhiMicrocents?:string|null;
 artwork?:boolean;
}>;
const MAX_SAMPLES=32;
const artwork=new Map<string,string>();

/** One complete verified object supplies both its deterministic artwork and
 * local display math in the existing worker. Display-rate failures cannot
 * erase a valid object's artwork. Retain only eight small rendered strings. */
export async function calculateWildzMarketLocalCardV129(card:PortableCardAsset,evaluation:WildzMarketLocalValueEvaluationV129):Promise<WildzMarketValueRead>{
 if(evaluation.artwork===false)return calculateWildzMarketLocalValueV129(card,evaluation);
 if(!verifyAnyWildsCard(card).ok)return {status:'unavailable',message:'The complete card proof could not be verified.'};
 const key=`${card.id}:${card.proof.digest}`;
 let svg=artwork.get(key);
 if(!svg){svg=renderWildsCardSvg(card);artwork.set(key,svg);while(artwork.size>8)artwork.delete(artwork.keys().next().value!);}
 return {...await readVerifiedValue(card,evaluation),artworkSvg:svg,artworkAssetId:card.id,artworkProofDigest:card.proof.digest};
}
const LOCAL_MODEL_ALGORITHM='wildz.local-card-value.sdk129-rarity.v4';
// This is a Wildz display policy over verified game-card fields. It is not
// part of the Receiz Sigil policy and never changes its numerical inputs.
const RARITY_POLICY=Object.freeze({schema:'wildz.local-card-rarity-policy.v4',version:'4',baseDivisor:'1000',
 algorithm:LOCAL_MODEL_ALGORITHM,authority:'wildz-display-model-only',sourceReference:'manifest.rarity',
 multipliersBps:Object.freeze({trail:'10000',uncommon:'70700',rare:'316200',mythic:'3162300',eternal:'10000000'}),
 growthBps:growthValuePolicy,namePolicy,
 rounding:Object.freeze({input:'SDK-rounded microPhi',method:'integer-half-up',denominator:'1000000000000000000000',offset:'500000000000000000000',
  formula:'floor((sdkProofValuePhiMicro * rarityMultiplierBps * growthMultiplierUnits * nameMultiplierBps + 500000000000000000000) / 1000000000000000000000)'})});

// One immutable set of milestones for the entire chart window. A stage the
// creature was born with earns no evolution credit. Never count event rows.
function cardAdjustment(card:PortableCardAsset,nameMultiplierBps:string){
 const progress=isLivingCardAsset(card)?currentCreatureHistoryProjection(card):null;
 const birthStage=isLivingCardAsset(card)?card.manifest.revisions[0]!.stage:card.manifest.stage;
 const level=progress?.level??1,stage=progress?.stage??birthStage,ascensionRank=progress?.ascensionRank??0;
 return milestoneAdjustment(card.manifest.rarity,birthStage,level,stage,ascensionRank,progress?.record.wins??0,nameMultiplierBps);
}
function milestoneAdjustment(rarity:PortableCardAsset['manifest']['rarity'],birthStage:number,level:number,stage:number,ascensionRank:number,wins:number,nameMultiplierBps:string){
 if(!Number.isSafeInteger(wins)||wins<0)throw Error("LOCAL_VALUE_WINS_INVALID");
 const evolvedStages=Math.max(0,stage-birthStage);
 const rates=RARITY_POLICY.growthBps;
 const ascensionUnits=ascensionValueUnits(ascensionRank);
 const growthMultiplierUnits=String((10000n+BigInt(level-1)*BigInt(rates.levelAboveOne)
  +BigInt(evolvedStages)*BigInt(rates.evolvedStage)+BigInt(wins)*BigInt(rates.victory))*unitsPerBps+ascensionUnits);
 const growth={wins:String(wins),level:String(level),birthStage:String(birthStage),stage:String(stage),evolvedStages:String(evolvedStages),
  ascensionRank:String(ascensionRank),ascensionUnits:String(ascensionUnits)};
 const rarityMultiplierBps=RARITY_POLICY.multipliersBps[rarity];
 const factor=BigInt(rarityMultiplierBps)*BigInt(growthMultiplierUnits)*BigInt(nameMultiplierBps);
 const offset=BigInt(RARITY_POLICY.rounding.offset),denominator=BigInt(RARITY_POLICY.rounding.denominator);
 const adjust=(sdkPhiMicro:string)=>((BigInt(sdkPhiMicro)*factor+offset)/denominator).toString();
 return {rarity,rarityMultiplierBps,growth,growthMultiplierUnits,adjust};
}
let policyDigest:ReturnType<typeof digestReceizCanonicalV122>|undefined;
const unknownInputs=Object.freeze([
 'Craft quality and edition size are not carried as Sigil inputs; SDK compatibility defaults apply.',
 'Creator verification and reputation are unknown; SDK defaults do not assert either fact.',
 'Creature growth, transfers and sales are not Sigil valuation inputs or admitted native sale evidence.',
 'This local card model does not establish canonical Receiz artifact admission, custody or Settlement.'
]);
function coordinate(value:unknown):bigint {
 if(typeof value!=='string'||!/^(?:0|[1-9][0-9]{0,15})$/.test(value))throw Error('LOCAL_VALUE_COORDINATE_INVALID');
 const result=BigInt(value);if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('LOCAL_VALUE_COORDINATE_INVALID');
 return result;
}
function verifiedSourceInput(card:PortableCardAsset){
 const manifest=card.manifest;
 const living=manifest.schema==='receiz.wilds_living_card_manifest.v2';
 // Older children inherited a parent’s variant inside the genome. Their
 // own sealed discovery is still carried by the child manifest.
 const fromGenome=living && !(manifest.birth.kind==='fusion' && manifest.variant.generatorVersion===3);
 const variant=fromGenome?manifest.birthGenome.variant:manifest.variant.traits;
 const discovery=(variant as {identity?:{discovery?:{kaiPulse?:unknown}}}).identity?.discovery;
 // V3 discovery.kaiPulse was authored from moment.uPulse despite its legacy
 // field name. Never pass this micro-pulse integer into the whole-pulse law.
 const carried=discovery?.kaiPulse;
 const exact=typeof carried==='number'&&Number.isSafeInteger(carried)&&carried>=0;
 const moment=exact?deriveKaiKlokMomentFromUPulse({uPulse:carried,authority:'local'})
  :deriveKaiKlokMoment({occurredAt:living?manifest.birth.bornAt:manifest.capturedAt,authority:'local'});
 const originKaiUPulse=String(moment.uPulse),originKaiPulse=String(moment.pulse);
 const metadata:SigilMetadataLite={kaiPulse:moment.pulse,beat:moment.beat,stepIndex:moment.stepIndex,
  stepsPerBeat:44,chakraDay:moment.chakra,chakraGate:moment.gate};
 // Do not translate catalog rarity, creature size, wins or status into craft
 // quality, creator reputation, edition size, holders, transfers or cashflows.
 const source={originKind:exact?'sealed-discovery-upulse' as const:'sealed-birth-timestamp-projection' as const,
  originReference:exact?(fromGenome?'manifest.birthGenome.variant.identity.discovery.kaiPulse':'manifest.variant.traits.identity.discovery.kaiPulse')
   :living?'manifest.birth.bornAt':'manifest.capturedAt',
  cardSealKind:card.proof.kind,cardProofDigest:card.proof.digest,originKaiUPulse,originKaiPulse};
 if(!Object.hasOwn(RARITY_POLICY.multipliersBps,manifest.rarity))throw Error('LOCAL_VALUE_RARITY_INVALID');
 const name=manifest.variant.generatorVersion===3?manifest.variant.traits.identity.name:null;
 const nameBonus=sealedNameBonus(name&&'prefix' in name?name.display:'');
 return {metadata,source,nameBonus,...cardAdjustment(card,nameBonus.nameMultiplierBps)};
}
function phiMicro(valuePhi:number){
 // Preserve the SDK's published binary64 law and display rounding verbatim.
 // BigInt converts the rounded integer; it never adds precision to the law.
 const rounded=Math.round(valuePhi*1_000_000);
 if(!Number.isSafeInteger(rounded)||rounded<0)throw Error('LOCAL_VALUE_AMOUNT_INVALID');
 return BigInt(rounded).toString();
}
export type WildzMarketLocalSummaryV129=Readonly<{
 assetId:string;proofDigest:string;proofValuePhiMicro:string;displayUsdCents:string;
 valuationKaiUPulse:string;algorithm:string;changeBps:string|null;
}>;

/** First-paint badge math over the exact verified card. Only the two chart
 * endpoints affect its change; no replay, hashes, artwork or transport is needed. */
export function calculateWildzMarketLocalSummaryV129(card:PortableCardAsset,evaluation:WildzMarketLocalValueEvaluationV129):WildzMarketLocalSummaryV129|null{
 try{
  if(!verifyAnyWildsCard(card).ok)return null;
  const at=coordinate(evaluation.valuationKaiUPulse),{metadata,source,adjust}=verifiedSourceInput(card),origin=coordinate(source.originKaiUPulse);
  if(at<origin)return null;
  const rate=evaluation.usdPerPhiMicrocents??receizLocalDisplayRateAmountV129(evaluation.valuationKaiUPulse);
  if(!/^[1-9][0-9]{0,29}$/.test(rate))return null;
  const amountAt=(point:bigint)=>{
   const sdk=computeIntrinsicUnsigned(metadata,Number(point/1_000_000n));
   return adjust(phiMicro(sdk.unsigned.valuePhi));
  };
  const proofValuePhiMicro=amountAt(at);
  const convert=(amount:string)=>amount==='0'?'0':quoteReceizDisplayUsdV122(amount,rate);
  const displayUsdCents=convert(proofValuePhiMicro);
  const start=at-BigInt(MAX_SAMPLES-1)*1_000_000n,first=at===origin?0n:BigInt(amountAt(start<origin?origin:start));
  return {assetId:card.id,proofDigest:card.proof.digest,proofValuePhiMicro,displayUsdCents,
   valuationKaiUPulse:evaluation.valuationKaiUPulse,algorithm:SIGIL_VALUATION_ALGORITHM,
   changeBps:at===origin||first===0n?null:((BigInt(proofValuePhiMicro)-first)*10000n/first).toString()};
 }catch{return null;}
}

/** The actual SDK129 pure law followed by the explicit Wildz rarity policy,
 * with a game-seal source boundary. This read-only local model never fabricates an SDK projection,
 * verified artifact digest, native history, payment or proof-root publication. */
export async function calculateWildzMarketLocalValueV129(card:PortableCardAsset,evaluation:WildzMarketLocalValueEvaluationV129):Promise<WildzMarketValueRead>{
 try{
  if(verifyAnyWildsCard(card).ok)return readVerifiedValue(card,evaluation);
 }catch{/* Malformed card evidence cannot supply a value. */}
 return {status:'unavailable',message:'The local card value is unavailable. Reference: LOCAL_VALUE_CARD_SEAL_INVALID.'};
}

async function readVerifiedValue(card:PortableCardAsset,evaluation:WildzMarketLocalValueEvaluationV129):Promise<WildzMarketValueRead>{
 try{
  const at=coordinate(evaluation.valuationKaiUPulse),{metadata,source,rarity,rarityMultiplierBps,growth,growthMultiplierUnits,nameBonus,adjust}=verifiedSourceInput(card),origin=coordinate(source.originKaiUPulse);
  if(at<origin)throw Error('LOCAL_VALUE_EVALUATION_BEFORE_ORIGIN');
  const rateProjection=evaluation.usdPerPhiMicrocents==null?await calculateReceizLocalDisplayRateV129(evaluation.valuationKaiUPulse):null;
  const rate=evaluation.usdPerPhiMicrocents??rateProjection!.usdPerPhiMicrocents;
  if(typeof rate!=='string'||!/^[1-9][0-9]{0,29}$/.test(rate))throw Error('LOCAL_VALUE_USD_RATE_INVALID');
  const usdBasis={algorithm:'receiz.display-usd.v122',version:'1',usdPerPhiMicrocents:rate,
   source:rateProjection?'receiz-local-wallet-display-policy':'held-receiz-display-rate',authority:'display-conversion-only',
   ...(rateProjection?{rateProjection}:{})};
  const [priceBasisDigest,modelPolicyChecksum]=await Promise.all([
   digestReceizCanonicalV122(usdBasis),policyDigest??=digestReceizCanonicalV122(RARITY_POLICY).catch(error=>{policyDigest=undefined;throw error;})
  ]);
  const convert=(amount:string)=>amount==='0'?'0':quoteReceizDisplayUsdV122(amount,rate);
  const coordinates=[...new Set(Array.from({length:MAX_SAMPLES},(_,index)=>{
   const selected=at-BigInt(MAX_SAMPLES-1-index)*1_000_000n;return (selected<origin?origin:selected).toString();
  }))];
  // Each point is independently recomputed, with no interpolated price or
  // invented transaction. Exact uPulse remains in the point and replay.
  const computation=computeIntrinsicUnsigned(metadata,Number(at/1_000_000n));
  const sdkProofValuePhiMicro=phiMicro(computation.unsigned.valuePhi),proofValuePhiMicro=adjust(sdkProofValuePhiMicro),displayUsdCents=convert(proofValuePhiMicro);
  const samples:WildzMarketValuePoint[]=coordinates.map(kaiUPulse=>{
   if(kaiUPulse===evaluation.valuationKaiUPulse)return {kaiUPulse,phiMicro:proofValuePhiMicro,usdCents:displayUsdCents,usdPerPhiMicrocents:rate};
   const point=computeIntrinsicUnsigned(metadata,Number(BigInt(kaiUPulse)/1_000_000n));
   const amount=adjust(phiMicro(point.unsigned.valuePhi));
   return {kaiUPulse,phiMicro:amount,usdCents:convert(amount),usdPerPhiMicrocents:rate};
  });
  const rarityAdjustment={policy:RARITY_POLICY,policyChecksum:modelPolicyChecksum,rarity,sourceReference:'manifest.rarity',
   sdkProofValuePhiMicro,rarityMultiplierBps,growth,growthMultiplierUnits,nameBonus,proofValuePhiMicro};
  const localModel={source,metadata,unsigned:computation.unsigned,appliedDefaults:computation.appliedDefaults,unknownInputs,
   rounding:SIGIL_VALUATION_ROUNDING,modelAlgorithm:LOCAL_MODEL_ALGORITHM,rarityAdjustment};
  const calculation=[...computation.calculation,
   {id:'sdkProofValuePhiMicro',label:'SDK baseline rounded to microPhi',formula:'Math.round(valuePhi * 1000000)',
    operands:{valuePhi:String(computation.unsigned.valuePhi)},result:sdkProofValuePhiMicro,unit:'microPhi',
    sourceReferences:[SIGIL_VALUATION_POLICY_CHECKSUM,'@receiz/sdk/valuation#computeIntrinsicUnsigned']},
   {id:'rarityMultiplierBps',label:'Wildz sealed rarity multiplier',formula:'wildzRarityPolicy.multipliersBps[rarity]',
    operands:{rarity,sourceReference:'manifest.rarity',basisPointDenominator:'10000'},result:rarityMultiplierBps,unit:'basis points',
    sourceReferences:[source.cardProofDigest,'manifest.rarity',modelPolicyChecksum]},
   {id:'growthMultiplierUnits',label:'Earned growth multiplier',
    formula:'(10000 + (level - 1) * levelAboveOne + evolvedStages * evolvedStage + wins * victory) * unitsPerBps + ascensionUnits',
    operands:{...growth,...RARITY_POLICY.growthBps},result:growthMultiplierUnits,unit:'millionths of a basis point',
    sourceReferences:[source.cardProofDigest,modelPolicyChecksum,...(isLivingCardAsset(card)
     ?['manifest.revisions[0].stage','currentCreatureHistoryProjection','currentCreatureHistoryProjection.record.wins']:['manifest.stage'])]},
   {id:'nameMultiplierBps',label:'Original name multiplier',formula:'10000 + lengthBps + spellingBps',
    operands:{original:nameBonus.original,lengthBps:nameBonus.lengthBps,spellingBps:nameBonus.spellingBps},
    result:nameBonus.nameMultiplierBps,unit:'basis points',
    sourceReferences:[source.cardProofDigest,modelPolicyChecksum,...(nameBonus.original?[namePolicy.source]:[])]},
   {id:'proofValuePhiMicro',label:'Wildz estimate · 1/1,000 base × rarity × growth × name',formula:RARITY_POLICY.rounding.formula,
    operands:{sdkProofValuePhiMicro,rarityMultiplierBps,growthMultiplierUnits,nameMultiplierBps:nameBonus.nameMultiplierBps,baseDivisor:RARITY_POLICY.baseDivisor,roundingOffset:RARITY_POLICY.rounding.offset,denominator:RARITY_POLICY.rounding.denominator},
    result:proofValuePhiMicro,unit:'microPhi',sourceReferences:[source.cardProofDigest,modelPolicyChecksum]}];
  if(rateProjection)calculation.push({id:'usdPerPhiMicrocents',label:'Receiz local USD/Φ rate',
   formula:'quotePhiForUsd(anonymousWalletContext, DEFAULT_ISSUANCE_POLICY) -> toFixed(8) * 100000000',
   operands:{valuationKaiPulse:rateProjection.valuationKaiPulse,usdSample:String(rateProjection.context.usd),
    phiPerUsd:String(rateProjection.quote.phiPerUsd),issuanceMultiplier:String(rateProjection.quote.issuanceMultiplier),
    ...Object.fromEntries(Object.entries(rateProjection.quote.multipliers).map(([key,value])=>[key,String(value)]))},
   result:rate,unit:'microcents/Φ',sourceReferences:[rateProjection.policySourceSha256,rateProjection.policyChecksum,
    'receiz/app/utils/phi-issuance.ts#quotePhiForUsd','receiz/app/lib/wallet/amounts.ts#deterministicUsdPerPhiNow']});
  calculation.push({id:'displayUsdCents',label:'USD display conversion',
   formula:'floor((proofValuePhiMicro * usdPerPhiMicrocents + 500000000000) / 1000000000000)',
   operands:{proofValuePhiMicro,usdPerPhiMicrocents:rate},result:displayUsdCents!,unit:'USD cents',
   sourceReferences:[priceBasisDigest!,'@receiz/sdk#quoteReceizDisplayUsdV122']});
  const replay={schema:'wildz.local-card-value-replay.v129',valueSource:'local-card-model',assetId:card.id,
   modelAlgorithm:LOCAL_MODEL_ALGORITHM,modelPolicy:RARITY_POLICY,modelPolicyChecksum,rarityAdjustment,sdkProofValuePhiMicro,
   source,algorithm:SIGIL_VALUATION_ALGORITHM,policyChecksum:SIGIL_VALUATION_POLICY_CHECKSUM,policy:SIGIL_VALUATION_POLICY,
   rounding:SIGIL_VALUATION_ROUNDING,valuationKaiUPulse:evaluation.valuationKaiUPulse,
   valuationKaiPulse:(at/1_000_000n).toString(),sampleKind:'recomputed-model-samples',
   inputs:{metadata,appliedDefaults:computation.appliedDefaults,unknownInputs,usdBasis,priceBasisDigest},
   unsigned:computation.unsigned,stampPayload:computation.stampPayload,proofValuePhiMicro,displayUsdCents,samples,calculation,writesPerformed:0};
  // The existing unsigned SDK result contains optional undefined head fields.
  // Preserve its documented JSON number serialization before strict canonical
  // digesting; no math or policy value is changed by this wire snapshot.
  const publicReplay=JSON.parse(stableStringify(replay)) as typeof replay;
  const projectionDigest=await digestReceizCanonicalV122(publicReplay);
  const value:WildzMarketValueProjection={assetId:card.id,proofDigest:card.proof.digest,historyHead:null,
   algorithm:SIGIL_VALUATION_ALGORITHM,policyChecksum:SIGIL_VALUATION_POLICY_CHECKSUM,projectionDigest,
   valueSource:'local-card-model',modifiers:{rarity,rarityMultiplierBps,growthMultiplierUnits,wins:growth.wins,nameMultiplierBps:nameBonus.nameMultiplierBps},...(rateProjection?{}:{pinnedRate:rate}),localModel,originKaiUPulse:source.originKaiUPulse,originKaiPulse:source.originKaiPulse,
   valuationKaiUPulse:evaluation.valuationKaiUPulse,proofValuePhiMicro,marketReferenceValuePhiMicro:null,
   displayUsdCents,priceBasisDigest,sampleKind:'recomputed-model-samples',samples,calculation,
   replay:{filename:`wildz-local-value-${card.id.replace(/^wilds:/,'')}-v129.json`,json:canonicalizeReceizV122({...publicReplay,projectionDigest})}};
  return {status:'ready',value};
 }catch(cause){
  const message=cause instanceof Error&&/^LOCAL_VALUE_[A-Z_]+$/.test(cause.message)?cause.message:'LOCAL_VALUE_INPUT_INVALID';
  return {status:'unavailable',message:`The local card value is unavailable. Reference: ${message}.`};
 }
}

/** Construct once for the selected revision. Replay in causal order through
 * the existing projector. Only changes to pricing inputs need a lookup row.
 * No additional card, quote, history or payment reads. */
export async function createWildzMarketTimeline(card:PortableCardAsset,signal:AbortSignal,pinnedRate?:string){
 signal.throwIfAborted();
 if(!verifyAnyWildsCard(card).ok)throw Error('LOCAL_VALUE_CARD_SEAL_INVALID');
 const {metadata,source,nameBonus}=verifiedSourceInput(card);
 const origin=Math.max(Number(source.originKaiUPulse),kaiUPulseFromISOString(card.manifest.capturedAt));
 const living=isLivingCardAsset(card)?card.manifest:null;
 const birth=living?.revisions[0],birthStage=birth?.stage??card.manifest.stage;
 const milestones:{at:number;level:number;stage:number;rank:number;wins:number;formId:string;adjust:(amount:string)=>string}[]=[];
 function add(at:number,formId:string,level:number,stage:number,rank:number,wins:number){
  const last=milestones.at(-1);
  if(last&&last.level===level&&last.stage===stage&&last.rank===rank&&last.wins===wins&&last.formId===formId)return;
  const rarity=formId===card.manifest.formId?card.manifest.rarity:creatureForm(formId)?.rarity;
  if(!rarity)throw Error('LOCAL_VALUE_RARITY_INVALID');
  const {adjust}=milestoneAdjustment(rarity,birthStage,level,stage,rank,wins,nameBonus.nameMultiplierBps);
  milestones.push({at:Math.max(at,last?.at??origin),level,stage,rank,wins,formId,adjust});
 }
 add(origin,birth?.formId??card.manifest.formId,1,birthStage,0,0);
 let prior:CreatureHistoryProjection|null=null,deadline=performance.now()+5;
 for(const event of living?.history?.events??[]){
  signal.throwIfAborted();
  if(performance.now()>deadline){
   await new Promise<void>(resolve=>setTimeout(resolve,0));deadline=performance.now()+5;
  }
  prior=applyEffects(prior,event.effects,event);
  add(event.kai.uPulse,prior.formId,prior.level,prior.stage,prior.ascensionRank,prior.record.wins);
 }
 if(living&&!prior){
  for(const rev of living.revisions)add(kaiUPulseFromISOString(rev.sealedAt),rev.formId,1,rev.stage,rev.ascensionRank,rev.growth.life?.victories??0);
 }
 const cache=new Map<number,WildzMarketValuePoint>();
 function milestoneIndex(uPulse:number){
  let lo=0,hi=milestones.length;
  while(lo+1<hi){const mid=(lo+hi)>>1;if(milestones[mid]!.at<=uPulse)lo=mid;else hi=mid;}
  return lo;
 }
 function at(uPulse:number):WildzMarketValuePoint{
  if(!Number.isSafeInteger(uPulse)||uPulse<origin)throw Error('LOCAL_VALUE_COORDINATE_INVALID');
  const cached=cache.get(uPulse);if(cached)return cached;
  const kaiUPulse=String(uPulse);
  const sdk=computeIntrinsicUnsigned(metadata,Math.floor(uPulse/1000000));
  const amount=milestones[milestoneIndex(uPulse)]!.adjust(phiMicro(sdk.unsigned.valuePhi));
  const rate=pinnedRate??receizLocalDisplayRateAmountV129(kaiUPulse);
  const point={kaiUPulse,phiMicro:amount,usdPerPhiMicrocents:rate,usdCents:amount==='0'?'0':quoteReceizDisplayUsdV122(amount,rate)};
  if(cache.size>=768)cache.delete(cache.keys().next().value!);
  cache.set(uPulse,point);
  return point;
 }
 const rows=milestones.map(({at,stage,level,rank,wins})=>({at,stage,level,rank,wins}));
 return {origin,at,milestones:rows,growthAt:(uPulse:number)=>rows[milestoneIndex(uPulse)]!};
}
