"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, ShieldCheck } from "lucide-react";
import { verifyAnyWildsCard, type PortableCardAsset } from "../portable-card";
import { isLivingCardAsset } from "../living-card-types";
import { verifyWildsResourceLot, type WildsResourceLotV1 } from "../wilds-resource-lot";
import { verifyWildsMaterialLot, verifyWildsStewardPhiAward, type WildsMaterialLotV1, type WildsStewardPhiAwardV1 } from "../wilds-steward-construction";
import type { WildsFoodItem } from "../wilds-nourishment";
import type { WildsActivityEntry } from "./wilds-activity-history";
import type { WalletLedgerEntryProjection } from "@/lib/receiz/wilds-wallet-projections";
import type { ExchangeCard } from "../WildsResourceExchange";
import { WildsPageJump } from "../WildsPageJump";
import styles from "./WildsLedger.module.css";
import type { StylePurchase } from "../../wardrobe/custody";
import { formatWildsPhiExact, formatWildsUsdCents } from "./wilds-wallet-format";

export type LedgerSource =
  | { exchange: import("../wilds-exchange-history").ExchangeNote }
  | { purchase: StylePurchase }
  | { card: PortableCardAsset } | { award: WildsStewardPhiAwardV1 } | { material: WildsMaterialLotV1 }
  | { resource: WildsResourceLotV1 } | { food: WildsFoodItem } | { transfer: WalletLedgerEntryProjection }
  | { activity: WildsActivityEntry } | { pack: ExchangeCard };

type Fields = Record<string, string | number | undefined | null>;
type Evidence = { heading:string; fields:Fields; check?:()=>boolean; note?:string };

// Only display public coordinates and digests supplied by the corresponding
// projection. Never serialize a whole artifact, claim, observer turn or signer.
export function ledgerEvidence(source: LedgerSource): Evidence {
  if ("exchange" in source) {
    const row=source.exchange;
    return {heading:"From Messages",fields:{From:row.sender,To:row.recipient,Status:row.status,...row.fields},
      note:"This is a record of the conversation. Your Vault follows the verified transfer."};
  }
  if ("purchase" in source) {
    const order=source.purchase;
    return {heading:"Style Studio receipt",fields:{
      "Paid to":"@wildz","Wallet payment":"Φ"+formatWildsPhiExact(order.amountPhiMicro),
      "Order price":formatWildsUsdCents(String(order.totalCents)),
      ...Object.fromEntries(order.pieces.map((item,index)=>["Piece "+(index+1),item.name+" · #"+item.id.slice(0,8).toUpperCase()])),
      "Issue pulse":order.issuedPulse,"Order ID":order.purchaseId,"Transfer ID":order.transferId,"Receipt digest":order.receiptDigest
    },note:"From your verified Studio originals. The wallet’s dollar equivalent can change with the Φ rate."};
  }
  if ("card" in source) {
    const {card} = source;
    const living = isLivingCardAsset(card) ? card.manifest : undefined;
    const history = living?.history;
    const latest = living?.revisions.at(-1);
    return { heading: "Creature seal", check: () => verifyAnyWildsCard(card).ok, fields: {
      "Card ID": card.id, "Captured": card.manifest.capturedAt, "Sealed": card.proof.sealedAt,
      "Seal format": card.proof.kind, "Canonicalization": card.proof.canonicalization, "Seal digest": card.proof.digest,
      "History format": history?.schema, "Events": history?.events.length, "Root proof": history?.rootProofDigest, "History basis": history?.completeness, "History root": history?.rootDigest,
      "History head": history?.headDigest, "Current projection": history?.projectionDigest,
      "Revisions": living?.revisions.length, "Current revision": latest?.digest, "Previous revision": latest?.previousRevisionDigest,
      "Genome digest": latest?.genomeDigest, "Artwork digest": latest?.renderedArtDigest
    }};
  }
  if ("material" in source) {
    const m = source.material;
    return { heading: "Material record", check: () => verifyWildsMaterialLot(m), fields: {
      "Format":m.schema, "Lot ID":m.lotId, "Quality":m.quality, "Lot digest":m.head, "Source":m.source.sourceId,
      "Source head":m.source.sourceHead, "Admitted head":m.source.admittedSourceHead, "Companion head":m.contributors?.creatureHead
    }};
  }
  if ("resource" in source) {
    const r = source.resource;
    return { heading: "Harvest record", check: () => verifyWildsResourceLot(r), fields: {
      "Format":r.schema, "Lot ID":r.lotId, "Lot digest":r.head, "Quality":r.quality, "Grove":r.source.groveId,
      "Source head":r.source.groveSourceHead, "Admitted head":r.source.groveAdmittedHead, "Operation":r.source.operationId,
      "Plan digest":r.source.operationPlanDigest
    }};
  }
  if ("award" in source) {
    const a = source.award;
    return { heading: "Stewardship award", check: () => verifyWildsStewardPhiAward(a), fields: {
      "Format":a.schema, "Award ID":a.awardId, "Rail":a.rail, "Micro-PHI":a.amountPhiMicro, "Award digest":a.head,
      "Operation":a.operationId, "Plan digest":a.operationPlanDigest, "Source emission":a.sourceEmissionHead,
      "Admitted emission":a.admittedEmissionHead
    }};
  }
  if ("transfer" in source) {
    const t = source.transfer;
    return { heading:"Payment activity", fields: {
      "Direction":t.direction, "Status":t.state, "Counterparty":t.counterpartyUsername, "Micro-PHI":t.amountPhiMicro,
      "Recorded at":t.createdAt, "Reported pulse":t.kaiPulse
    }, note:"The payment feed omits the signed receipt. This entry alone cannot verify settlement." };
  }
  if ("food" in source) {
    const f = source.food;
    return { heading:"Food origin", fields:{"Format":f.schema,"Source":f.sourceId,"Kind":f.foodKind,"Crop day":f.cropDay,"Slot":f.slot} };
  }
  if ("pack" in source) {
    const {pack} = source;
    return {heading:"Package summary", fields:{"Package ID":pack.id,"Contents":pack.summary,"Units":pack.resourceUnits,"Status":pack.status}};
  }
  const a = source.activity, law = a.constitution;
  return { heading:law ? "Source & world law" : "Activity details", fields:{
    "Activity":a.id, "Constitution":law?.constitution, "Authority":law?.authority, "Origin":a.authority, "Description":a.detail, "Decision":law?.result, "Decision digest":law?.digest,
    "Actor":law?.actor, "Standing":law?.standing, "Source":law?.sourceState, "Successor":law?.successor,
    "Rules":law?.rulesApplied.join(" · "), "Passed":law?.predicatesPassed?.length, "Failed":law?.predicatesFailed?.length,
    "Unresolved":law?.predicatesUnresolved?.length, "Challenge":law?.challengePath
  }};
}

// A digest lookup reads the indexed record heads. Event payloads stay closed.
export function matchesLedgerDigest(source: LedgerSource, hex: string) {
  const hit = (digest?: string) => digest?.includes(hex) === true;
  if ("purchase" in source) return hit(source.purchase.receiptDigest) || source.purchase.pieces.some(item=>hit(item.id));
  if ("card" in source) {
    const card = source.card;
    if (hit(card.proof.digest)) return true;
    if (!isLivingCardAsset(card)) return false;
    const { history, revisions } = card.manifest;
    const current = revisions.at(-1);
    return hit(history?.rootProofDigest) || hit(history?.rootDigest) || hit(history?.headDigest) ||
      hit(history?.projectionDigest) || hit(current?.digest) || hit(current?.genomeDigest) || hit(current?.renderedArtDigest);
  }
  if ("material" in source) return hit(source.material.head) || hit(source.material.source.sourceHead) || hit(source.material.source.admittedSourceHead);
  if ("resource" in source) return hit(source.resource.head) || hit(source.resource.source.operationPlanDigest) || hit(source.resource.source.groveSourceHead);
  if ("award" in source) return hit(source.award.head) || hit(source.award.operationPlanDigest) || hit(source.award.sourceEmissionHead);
  return "activity" in source && hit(source.activity.constitution?.digest);
}

type Trail = "Seal" | "History" | "Revisions";

export function ledgerTrailFields(card: PortableCardAsset, trail: Trail, index: number): Fields {
  if (!isLivingCardAsset(card)) return {};
  if (trail === "Revisions") {
    const revision = card.manifest.revisions[index];
    if (!revision) return {};
    return {
      "Revision": revision.revision, "Reason": revision.reason.label, "Sealed": revision.sealedAt,
      "Kai pulse": revision.kaiPulse, "Stage": revision.stage, "Form": revision.formId,
      "Predecessor": revision.previousRevisionDigest, "Revision digest": revision.digest,
      "Genome digest": revision.genomeDigest, "Renderer version": revision.rendererVersion,
      "Artwork digest": revision.renderedArtDigest
    };
  }
  const event = card.manifest.history?.events[index];
  if (!event || trail !== "History") return {};
  const admission = event.evidence.admission;
  return {
    "Sequence": event.sequence, "Origin": event.source.mode, "Authority": event.source.authority,
    "Occurred": event.occurredAt, "Kai micro-pulse": event.kai.uPulse,
    "Effects": event.effects.map(effect => effect.kind).join(" · "),
    "Event ID": event.eventId, "Ruleset": event.rulesetVersion, "Predecessor": event.parentDigest,
    "Event digest": event.digest, "Resulting projection": event.resultingProjectionDigest,
    "Source event": event.evidence.sourceEventDigest, "Receipt digest": event.evidence.receiptDigest,
    "Replay digest": event.evidence.replayDigest, "Admission digest": admission?.digest,
    "Admission authority": admission?.node.authority, "Verification digest": admission?.node.verificationDigest,
    "Source digest": admission?.node.sourceDigest, "Evidence digest": admission?.node.evidenceDigest,
    "Effects digest": admission?.node.effectsDigest
  };
}

function EvidenceFields({fields}:{fields:Fields}) {
  const [copied, setCopied] = useState("");
  return <dl className={styles.fields}>{Object.entries(fields).map(([label,value]) => {
    if (value == null || value === "") return null;
    const digest = typeof value === "string" && /^(sha256:)?[a-f0-9]{64}$/i.test(value);
    return <div key={label}>
      <dt>{label}{digest && <button type="button" aria-label={`Copy ${label}`} onClick={async event => {
        const text = event.currentTarget.parentElement?.nextElementSibling;
        try {
          await navigator.clipboard.writeText(value);
          setCopied(label);
        } catch {
          if (text) window.getSelection()?.selectAllChildren(text);
        }
      }}>{copied === label ? <Check size={15}/> : <Copy size={15}/>}</button>}</dt>
      <dd>{value}</dd>
    </div>;
  })}</dl>;
}

export function WildsLedgerEvidence({source, pulse}:{source:LedgerSource; pulse:number|null}) {
  const evidence = ledgerEvidence(source);
  const record: unknown = Object.values(source)[0];
  const [verified, setVerified] = useState<{record:unknown; ok:boolean} | null>(null);
  const [copy, setCopy] = useState("");
  const [view, setView] = useState<Trail>("Seal");
  const [offset, setOffset] = useState(0);
  const card = "card" in source && isLivingCardAsset(source.card) ? source.card : undefined;
  const counts = {
    Seal: 1, History: card?.manifest.history?.events.length ?? 0, Revisions: card?.manifest.revisions.length ?? 0
  };
  const active = counts[view] ? view : "Seal";
  const total = counts[active];
  const index = Math.max(0, total - 1 - offset);
  const move = (position: number) => {
    setOffset(total - 1 - position);
    setCopy("");
  };
  const fields = active !== "Seal" && card
    ? ledgerTrailFields(card, active, index)
    : {"Kai micro-pulse":pulse,...evidence.fields};
  const check = evidence.check;
  return <section className={styles.evidence} aria-label={evidence.heading}>
    <h3>{evidence.heading}</h3>
    {evidence.note && <p>{evidence.note}</p>}
    <div className={styles.actions}>
      {check && <button type="button" onClick={()=>{
        try { setVerified({record,ok:check()}); } catch { setVerified({record,ok:false}); }
      }}><ShieldCheck size={15} aria-hidden="true"/>Verify locally</button>}
      <button type="button" onClick={async()=>{
        try {
          await navigator.clipboard.writeText(JSON.stringify(fields,null,2));
          setCopy("Copied visible details");
        } catch { setCopy("Select the text below to copy it."); }
      }}>{copy === "Copied visible details" ? <Check size={15} aria-hidden="true"/> : <Copy size={15} aria-hidden="true"/>}Copy details</button>
    </div>
    {verified && verified.record === record && <p role="status" data-valid={verified.ok}>{verified.ok ? "Local record integrity verified. This check covers the held record only." : "Local verification failed. This record could not be confirmed."}</p>}
    {card && (counts.History > 0 || counts.Revisions > 0) && <div className={styles.views} role="group" aria-label="Inspect creature record">
      {(["Seal","History","Revisions"] as const).map(name => counts[name] > 0 &&
        <button type="button" key={name} aria-pressed={active===name} onClick={()=>{
          setView(name); setOffset(0); setCopy("");
        }}>{name}</button>)}
    </div>}
    {total > 1 && <div className={styles.timeline}>
      <button type="button" aria-label={`Previous ${active} entry`} disabled={!index} onClick={()=>move(index-1)}><ChevronLeft size={18}/></button>
      <WildsPageJump label={active+" entry"} page={index} pages={total} onPage={move}/>
      <button type="button" aria-label={`Next ${active} entry`} disabled={index===total-1} onClick={()=>move(index+1)}><ChevronRight size={18}/></button>
    </div>}
    {copy && <p role="status">{copy}</p>}
    <EvidenceFields key={active+index} fields={fields}/>
  </section>;
}
