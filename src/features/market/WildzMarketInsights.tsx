"use client";

import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ArrowDownToLine,ArrowRightLeft,ChartNoAxesCombined,ChevronDown} from 'lucide-react';
import type {WildzMarketServiceV128} from './wildz-market-service-v128';
import type {WildzMarketSale} from './wildz-market-history';
import type {WildzMarketTransfer} from '../../lib/receiz/wildz-market-collection';
import {formatWildzMarketKai,type WildzMarketValueRead,type WildzMarketValueProjection} from './wildz-market-value';
import {growthPercentLabel,unitsPerBps} from '../play/ascension-value';
import {isLivingCardAsset} from '../play/living-card-types';
import {ProofFold,ProofFields} from '../play/ProofFields';
import {ValueMovement} from './ValueMovement';
import {WildzValueChart,type ChartMovement} from './WildzValueChart';
import type {PortableCardAsset} from '../play/portable-card';
import {millisecondsUntilNextKaiPulse} from '../play/kai-klok-moment';
import {WildzPrice} from './WildzPrice';
import {MarketAmount} from './WildzMarketAmount';
import {formatWildsPhiExact,formatWildsUsdCents} from '../play/wallet/wilds-wallet-format';
import {marketHandle} from './market-handle';
import styles from './WildzMarketSheet.module.css';

export function WildzMarketTradeHistory({sales,transfers,assetId}:{sales:readonly WildzMarketSale[];transfers:readonly WildzMarketTransfer[];assetId?:string}){
 const completed=useMemo(()=>sales.filter(s=>!assetId||s.asset.kind==='creature'&&s.asset.assetId===assetId),[sales,assetId]);
 const moved=useMemo(()=>transfers.filter(t=>!assetId||t.assetId===assetId),[transfers,assetId]);
 const volume=useMemo(()=>completed.reduce((sum,s)=>sum+BigInt(s.priceUsdCents),0n),[completed]);
 const [filter,setFilter]=useState<'all'|'sales'|'transfers'>('all');
 return <section className={styles.history} aria-label="Ownership and trade history"><div className={styles.sectionHeading}><h3>History</h3><span>{completed.length} sales · {moved.length} transfers</span></div>
  {assetId&&completed.length>0?<dl className={styles.metrics}>
   <div><dt>Sales volume</dt><dd><MarketAmount amount={String(volume)} unit="usd"/></dd></div>
   <div><dt>Mean sale</dt><dd><MarketAmount amount={String((volume+BigInt(Math.floor(completed.length/2)))/BigInt(completed.length))} unit="usd"/></dd></div>
   <div><dt>Buyers</dt><dd>{new Set(completed.map(s=>s.buyerHandle)).size}</dd></div>
  </dl>:null}
  <nav className={styles.activityFilters} aria-label="History filters">{(['all','sales','transfers'] as const).map(item=><button type="button" key={item} aria-pressed={filter===item} onClick={()=>setFilter(item)}>{item==='all'?'All events':item==='sales'?'Sales':'Transfers'}</button>)}</nav>
  {!completed.length&&!moved.length?<div className={styles.historyEmpty}><ArrowRightLeft size={25}/><strong>A story waiting to unfold</strong><p>Completed trades and ownership transfers appear here with their proof references.</p></div>:<div className={styles.historyRows}>{filter!=='transfers'?completed.map(s=><article className={styles.historyRow} key={s.id}><span className={styles.eventIcon}><ChartNoAxesCombined size={18}/></span><div><strong>Sale completed</strong>{!assetId?<span>{s.title}</span>:null}<p>{marketHandle(s.sellerHandle)} → {marketHandle(s.buyerHandle)}</p><details><summary>Receipt references</summary><dl><div><dt>Payment</dt><dd>{s.paymentReceiptDigest}</dd></div><div><dt>Delivery</dt><dd>{s.assetReceiptDigest}</dd></div><div><dt>Listing</dt><dd>{s.listingId}</dd></div></dl></details></div><div className={styles.eventAmount}><strong>{formatWildsUsdCents(s.priceUsdCents)}</strong><small>{formatWildsPhiExact(s.amountPhiMicro)} Φ</small></div></article>):null}{filter!=='sales'?moved.map(t=><article className={styles.historyRow} key={t.id}><span className={styles.eventIcon}><ArrowRightLeft size={18}/></span><div><strong>Ownership transferred</strong><p>{marketHandle(t.fromHandle)} → {marketHandle(t.toHandle)}</p>{t.kaiUPulse?<small>{formatWildzMarketKai(t.kaiUPulse)}</small>:null}<details><summary>Claim reference</summary><p>{t.headReference}</p></details></div><span className={styles.badge}>Transfer</span></article>):null}{filter==='sales'&&!completed.length||filter==='transfers'&&!moved.length?<p className={styles.note}>No {filter} recorded yet.</p>:null}</div>}
 </section>;
}

export function WildzMarketAssetInsights({asset,ask,assetId,proofDigest,service,sales,transfers,initialValue,readDetails,active=true,showcase,hideTrades,initialPeriod,onMovement,onValue,initialUnit}:{initialUnit?:"usd"|"phi";onValue?(read:WildzMarketValueRead):void;initialPeriod?:string;onMovement?(movement:ChartMovement):void;hideTrades?:boolean;showcase?:{identity:ReactNode;media:ReactNode};ask?:string;asset?:PortableCardAsset;assetId:string;proofDigest:string;service:Pick<WildzMarketServiceV128,'readValue'>|null;sales:readonly WildzMarketSale[];transfers:readonly WildzMarketTransfer[];initialValue?:WildzMarketValueRead;readDetails?():Promise<WildzMarketValueRead>;active?:boolean}){
 const [movement,setMovement]=useState<ChartMovement>();
 useEffect(()=>{if(showcase&&movement)onMovement?.(movement);},[movement,onMovement,showcase]);
 const [calculationOpen,setCalculationOpen]=useState(false);
 const [read,setRead]=useState<{assetId:string;service:Pick<WildzMarketServiceV128,'readValue'>;result:WildzMarketValueRead}|null>(null),[unit,setUnit]=useState<'phi'|'usd'>(initialUnit??'usd');
 const needDetails=calculationOpen&&!!readDetails;
 const headline=useRef<HTMLElement>(null);
 const valuePanel=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!active||!service?.readValue)return;
  let current=true,pending=false,visible=true,timer:ReturnType<typeof setTimeout>|undefined;
  const refresh=async()=>{
   if(!current||pending||!visible||document.visibilityState==='hidden')return;
   pending=true;
   const retain=(result:WildzMarketValueRead)=>{
    if(!current)return;
    setRead(previous=>{
     const prior=previous?.service===service&&previous.assetId===assetId?previous.result:initialValue;
     if(prior?.status==='ready'&&prior.value.proofDigest===proofDigest&&
       (result.status!=='ready'||result.value.proofDigest!==proofDigest))return previous;
     return {assetId,service,result};
    });
   };
   try{retain(await(needDetails&&readDetails?readDetails():service.readValue!(assetId)));}
   catch{retain({status:'unavailable',message:'Value could not refresh. Try reopening this card.'});}
   finally{pending=false;}
  };
  const schedule=()=>{
   clearTimeout(timer);
   if(!visible||!current||document.visibilityState==='hidden')return;
   void refresh();
   timer=setTimeout(schedule,millisecondsUntilNextKaiPulse()+20);
  };
  const shown=new Set<Element>();
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){if(entry.isIntersecting)shown.add(entry.target);else shown.delete(entry.target);}
   const next=shown.size>0;
   if(visible!==next){visible=next;schedule();}
  });
  if(headline.current)observer.observe(headline.current);
  if(valuePanel.current)observer.observe(valuePanel.current);
  // The Market detail price is above the fold even when its chart is below it.
  // Share this pulse observer instead of scheduling a second valuation.
  const badge=valuePanel.current?.closest?.('[data-market-scroll], [aria-label="Player market"]')?.querySelector(`.${styles.detailNav} [data-market-value-asset]`);
  if(badge?.getAttribute('data-market-value-asset')===assetId)observer.observe(badge);
  schedule();
  document.addEventListener('visibilitychange',schedule);
  return()=>{current=false;observer.disconnect();clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
 },[assetId,proofDigest,service,active,needDetails,readDetails,initialValue]);
 const result=read?.assetId===assetId&&read.service===service?read.result:initialValue??null;
 const value=result?.status==='ready'&&result.value.assetId===assetId&&result.value.proofDigest===proofDigest?result.value:null;
 useEffect(()=>{if(value&&result)onValue?.(result);},[value,result,onValue]);
 const displayUnit=unit==='usd'&&value?.displayUsdCents===null?'phi':unit;
 const held=asset?.id===assetId&&asset.proof.digest===proofDigest?asset:undefined;
 const label=(phi:string,usd:string|null)=>displayUnit==='phi'?<MarketAmount amount={phi} unit="phi"/>:usd===null?'—':<MarketAmount amount={usd} unit="usd"/>;
 const modifiers=value?.valueSource==='local-card-model'?value.modifiers:null;
 const namePercent=(Number(modifiers?.nameMultiplierBps??10000)-10000)/100;
 const bonus=modifiers?BigInt(modifiers.growthMultiplierUnits)-10000n*unitsPerBps:0n;
 const price=value?label(value.proofValuePhiMicro,value.displayUsdCents):'—';
 return <div className={showcase?styles.showcase:styles.insights}>
  {showcase&&<>
   <header ref={headline} className={styles.cardHeadline}>
    {showcase.identity}
    <button className={styles.pricePill} type="button" onClick={()=>{
      valuePanel.current?.scrollIntoView({block:'nearest'});
      valuePanel.current?.focus({preventScroll:true});
    }}>
     <span>Estimated value</span>
     <strong>{price}</strong>
     <span>{movement?.period==='Since capture'?'All':movement?.period??'Recent'} <ValueMovement bps={movement?.bps} period={movement?.period??'Recent'}/></span>
    </button>
   </header>
   {showcase.media}
  </>}

  <section ref={valuePanel} className={styles.valuePanel} aria-label="Live proof value" tabIndex={-1}><div className={styles.valueHeading}><span><i/>{showcase?'Value history':'Live proof value'}</span><nav aria-label="Value currency" data-wildz-lens="currency"><button type="button" aria-pressed={displayUnit==='usd'} disabled={!value||value.displayUsdCents===null} onClick={()=>setUnit('usd')}>USD</button><button type="button" aria-pressed={displayUnit==='phi'} onClick={()=>setUnit('phi')}>Φ</button></nav></div>
   {!showcase&&<strong className={styles.liveValue}>{price}</strong>}<p className={styles.valueEquivalent}>{value?(displayUnit==='usd'?<MarketAmount amount={value.proofValuePhiMicro} unit="phi"/>:value.displayUsdCents===null?'USD basis unavailable':<MarketAmount amount={value.displayUsdCents} unit="usd"/>):null}</p>
   {modifiers?<p className={styles.modifiers}><span>{modifiers.rarity} ×{(Number(modifiers.rarityMultiplierBps)/10000).toLocaleString('en-US')}</span>{namePercent>0&&<span>Original name +{namePercent}%</span>}{bonus>0n&&<span>Progression +{growthPercentLabel(bonus)}{modifiers.wins && modifiers.wins!=="0" && <> · includes {modifiers.wins} {modifiers.wins==="1"?"win":"wins"}</>}</span>}</p>:null}
   {ask&&<p className={styles.ask}>Seller asks <WildzPrice cents={ask}/></p>}
   {(!showcase||!value)&&<p className={styles.valueSubline}>{value?formatWildzMarketKai(value.valuationKaiUPulse):result?.status==='unavailable'?result.message:service?.readValue?'Checking proof value…':'No verified valuation is available for this card yet.'}</p>}
   {value?<WildzValueChart key={proofDigest} asset={held} value={value} unit={displayUnit} initialPeriod={initialPeriod} onMovement={showcase?setMovement:onMovement}/>:null}
   <details className={styles.valueDetails} onToggle={event=>{
    setCalculationOpen(event.currentTarget.open);
   }}>
    <summary>How this value is calculated<ChevronDown size={17}/></summary>
    {calculationOpen&&(value&&!value.detailsDeferred?<ValueDetails value={value} namePercent={namePercent} asset={held}/>:<p>The calculation will appear with the verified value.</p>)}
   </details>
  </section>{!showcase&&!hideTrades&&<WildzMarketTradeHistory assetId={assetId} sales={sales} transfers={transfers}/>}
 </div>;
}

function ReplayFields({json}:{json:string}){
 const replay=useMemo(()=>{try{return JSON.parse(json);}catch{return json;}},[json]);
 return <ProofFields value={replay}/>;
}

function ValueDetails({value,namePercent,asset}:{value:WildzMarketValueProjection;namePercent:number;asset?:PortableCardAsset}){
 const download=()=>{if(!value?.replay)return;const blob=new Blob([value.replay.json],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=value.replay.filename.replace(/[^a-zA-Z0-9._-]/g,'_');link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const nameTerms=namePercent>0?value.calculation.find(term=>term.id==='nameMultiplierBps')?.operands:null;
 const result=value.calculation.find(term=>term.id==='proofValuePhiMicro')?.operands;
 const usd=value.calculation.find(term=>term.id==='displayUsdCents')?.operands;
 return <div className={styles.valueBreakdown}>
  {value.valueSource==='local-card-model'&&<>
   <p>Wildz divides the SDK baseline by 1,000, then applies rarity, growth and the original name. Sellers set their own prices.</p>
   {nameTerms&&<p><strong>{nameTerms.original} · +{namePercent}%</strong><br/>
    {[Number(nameTerms.lengthBps)>0&&`Name length +${Number(nameTerms.lengthBps)/100}%`,
      Number(nameTerms.spellingBps)>0&&`Pronunciation +${Number(nameTerms.spellingBps)/100}%`].filter(Boolean).join(' · ')}</p>}
   {result?.nameMultiplierBps&&<div className={styles.arithmetic}>
    <strong>Wildz estimate · microΦ</strong>
    <code>floor(({result.sdkProofValuePhiMicro} × {result.rarityMultiplierBps} × {result.growthMultiplierUnits} × {result.nameMultiplierBps} + {result.roundingOffset}) ÷ {result.denominator}) = {value.proofValuePhiMicro}</code>
    {usd&&<><strong>USD · cents</strong><code>floor(({usd.proofValuePhiMicro} × {usd.usdPerPhiMicrocents} + 500000000000) ÷ 1000000000000) = {value.displayUsdCents}</code></>}
   </div>}
   <ProofFold title="Rates, bonuses &amp; time">
    <p>Rarity and name use 10,000 basis points per 1×. Growth uses millionths of a basis point. The final divisor includes these scales and the 1,000× base reduction. Adding half the divisor before taking the integer part rounds ties up.</p>
    <p>Three, four and five letters add 100%, 50% and 25% respectively. Simple spelling adds 10% for one or two recognized vowel groups, or 5% for three. Both bonuses add together once. Nicknames have no effect.</p>
    <p>Every recorded victory adds 10% of base, even after ten wins. Each level above 1 adds 5%, each evolved stage adds 25% and the first ten Ascensions add 10% each. Later ranks add smaller bonuses along the golden ratio curve.</p>
    <p>The lifetime chart replays growth and rarity at each moment. The recent replay uses current milestones and a single display rate across its samples. Movement compares the difference between the endpoints to the starting value before rounding to cents.</p>
   </ProofFold>
  </>}
  <ProofFold title={`Calculation steps · ${value.calculation.length}`}>
   <p>{value.algorithm} · {value.policyChecksum}</p>
   {value.calculation.map((term,index)=><ProofFold key={term.id} title={`${index+1}. ${term.label}`}>
    <div className={styles.arithmetic}><code>{term.formula}</code><strong>{term.result} {term.unit}</strong></div>
    <ProofFields value={term.operands}/>
    {term.sourceReferences.length>0&&<ProofFold title="Source references"><ProofFields value={term.sourceReferences}/></ProofFold>}
   </ProofFold>)}
  </ProofFold>
  <ProofFold title="Source digests &amp; coordinates">
   <ProofFields value={{assetId:value.assetId,cardProof:value.proofDigest,proofArtifactDigest:value.proofArtifactDigest??null,
    originProofDigest:value.originProofDigest??null,valuationHistoryHead:value.historyHead,
    ...(asset&&isLivingCardAsset(asset)&&asset.manifest.history?{cardHistoryHead:asset.manifest.history.headDigest}:{}),
    originKaiUPulse:value.originKaiUPulse,
    valuationKaiUPulse:value.valuationKaiUPulse,algorithm:value.algorithm,policyChecksum:value.policyChecksum,
    priceBasisDigest:value.priceBasisDigest,projectionDigest:value.projectionDigest}}/>
   {value.valueSource==='local-card-model'&&<p>These references describe the estimate. The game card carries its own history and seal.</p>}
  </ProofFold>
  {value.localModel&&<ProofFold title="Local SDK inputs &amp; defaults"><ProofFields value={value.localModel}/></ProofFold>}
  {value.sdkProjection&&<ProofFold title="Complete SDK inputs &amp; diagnostics"><ProofFields value={value.sdkProjection}/></ProofFold>}
  <ProofFold title={`Recent samples · ${value.samples.length}`}><ProofFields value={value.samples}/></ProofFold>
  {value.replay&&<>
   <ProofFold title="Full replay &amp; policy"><ReplayFields json={value.replay.json}/></ProofFold>
   <button type="button" onClick={download}><ArrowDownToLine size={17}/>Download offline replay</button>
  </>}
 </div>;
}
