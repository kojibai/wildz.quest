"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Download, FileCheck2, ShieldCheck, TriangleAlert } from "lucide-react";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { downloadBlob, portableCreatureFilename } from "./card-download";
import { projectLivingCardDossier } from "./living-card-dossier";
import { isLivingCardAsset } from "./living-card-types";
import type { PortableCardAsset } from "./portable-card";
import { inspectStandaloneCardFile } from "./standalone-card-file";
import { ProofFields, ProofFold as Fold } from "./ProofFields";
import { currentLivingProjection } from "./living-card-proof";
import { discoveryNameRoll } from "./living-taxonomy";
import { creatureForm } from "./creature-catalog";
import { cardOrigin, oddsLabel, rarityScale, wildsOdds } from "./wilds-rarity";
import styles from "./StandaloneCard.module.css";

export function downloadCardJson(asset: PortableCardAsset, json: string) {
  downloadBlob(new Blob([json], {type:"application/json"}), portableCreatureFilename(asset.manifest.name) + ".wildz.json");
}

function DiscoveryMath({asset}:{asset:PortableCardAsset}) {
  const {variant,encounterId,ownerReceizId,capturedAt}=asset.manifest;
  const formId=isLivingCardAsset(asset)?asset.manifest.birth.formId:asset.manifest.formId;
  const identity=variant.generatorVersion===3?variant.traits.identity:null;
  const form=creatureForm(formId);
  const seedInputs={generator:`receiz.wilds.variant.v${variant.generatorVersion}`,formId,encounterId,
    ownerReceizId,capturedAt,kaiPulse:variant.kaiPulse,battleTranscriptDigest:variant.battleTranscriptDigest};
  return <>
    <p>Variant seed = SHA-256 of the canonical inputs below. The traits digest uses the same rule on the complete variant traits.</p>
    <ProofFields value={{seedInputs,seed:variant.seed,traitsDigest:variant.traitsDigest,traits:variant.traits}}/>
    {identity&&<>
      <p>The identity digest covers every discovery field except identityDigest itself. The discovery fingerprint carries the first 24 hexadecimal digits of the discovery seed.</p>
      <ProofFields value={{
        identityDigest:identity.identityDigest,visualFingerprint:identity.visualFingerprint,
        bodyScale:`(${identity.anatomy.torso} + ${identity.anatomy.limb}) ÷ 2 → ${variant.traits.bodyScale}`,
        auraIntensity:`0.42 + ${identity.markings.density} × 0.62 → ${variant.traits.auraIntensity}`,
        potential:`1 + (0x${identity.identityDigest.slice(7,15)} mod 100) = ${variant.traits.potential}`,
        animationMs:identity.motion.cadenceMs
      }}/>
      <p>Current short name rule · First fingerprint byte XOR last byte = {discoveryNameRoll(identity.visualFingerprint)}. Of 256 outcomes, 1–16 allow Rare and higher to receive four letters for even numbers or five for odd. Only zero allows three letters for Mythic or Eternal. Occupied names use another lane. Older names stay sealed.</p>
      <ProofFields value={{birthRarity:form?.rarity, ...identity.name}}/>
    </>}
    <Fold title="Birth form catalog"><ProofFields value={form}/></Fold>
  </>;
}

function LivingProjection({asset}:{asset:PortableCardAsset}){
  const current=useMemo(()=>isLivingCardAsset(asset)?currentLivingProjection(asset):null,[asset]);
  return <ProofFields value={current}/>;
}

export function StandaloneCardProof({asset}:{asset:PortableCardAsset}) {
  const dossier=useMemo(()=>projectLivingCardDossier(asset,WILDZ_PRODUCT.origin),[asset]);
  const {verification,proofLayers}=dossier;
  const living=isLivingCardAsset(asset)?asset.manifest:null;
  const history=living?.history;
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const facts=[
    ["Card ID",asset.id],["Seal",asset.proof.kind],["SHA-256",asset.proof.digest],
    ["Canonical format",asset.proof.canonicalization],["Captured",asset.manifest.capturedAt],
    ["Sealed",asset.proof.sealedAt],["Genome",dossier.dna.genomeDigest],
    ["Battle transcript",asset.manifest.variant.battleTranscriptDigest]
  ];
  async function inspect(file:File) {
    setBusy(true);
    setStatus("Reading file…");
    try {
      const result=inspectStandaloneCardFile(await file.text(),asset);
      setStatus(result==="match"?"Verified offline. The complete object matches this card.":result==="different"?
        "Valid Wildz card, but the object differs from this copy.":"Verification failed. Check the file and its contents.");
    } catch {setStatus("Could not read this file. Choose a Wildz JSON card.");}
    finally {setBusy(false);}
  }
  return <div className={styles.proof}>
    <div>
      <h3>{verification.ok?<ShieldCheck/>:<TriangleAlert/>}{verification.ok?"Card seal verified":"Review card seal"}</h3>
      <p>{proofLayers.card.suite} · {verification.checks.filter(c=>c.status==="pass").length} of {verification.checks.length} checks passed on this device</p>
      <dl className={styles.facts}>{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
    <div>
      <h3><FileCheck2/>Offline verification</h3>
      <p>Save the complete Wildz card with its manifest, seal and carried history. Select the saved JSON here to check it locally, even after disconnecting.</p>
      <div className={styles.controls}>
        <button type="button" disabled={!verification.ok} onClick={()=>downloadCardJson(asset,dossier.canonicalProofJson)}><Download size={16}/>Save proof JSON</button>
        <label><FileCheck2 size={16}/>{busy?"Checking…":"Check file"}
          <input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{
            const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void inspect(file);
          }}/>
        </label>
        <button type="button" onClick={async()=>{
          try{await navigator.clipboard.writeText(dossier.canonicalProofJson);setStatus("Complete card object copied.");}
          catch{setStatus("Clipboard unavailable. Save the JSON instead.");}
        }}><Copy size={16}/>Copy</button>
      </div>
      <p role="status">{status}</p>
      <Fold title="Verification checks">{verification.checks.map(check=><div className={styles.check} key={check.label}>
        {check.status==="pass"?<Check size={16}/>:<TriangleAlert size={16}/>}<div>{check.label}<code>{check.detail}</code></div>
      </div>)}</Fold>
      <Fold title="Seal &amp; canonical inputs">
        <p>Sort object keys recursively, preserve array order and encode compact JSON as UTF-8. SHA-256 of the manifest gives the card digest. Save the complete object above to retain the seal with its inputs.</p>
        <ProofFields value={asset}/>
      </Fold>
      <Fold title="Discovery &amp; generation math"><DiscoveryMath asset={asset}/></Fold>
      <Fold title="Rarity &amp; lineage">
        <p>1/1 · This creature is one of a kind. The odds show how rare its tier is.</p>
        <p>{cardOrigin(asset)} · {asset.manifest.rarity} · {oddsLabel(asset.manifest.rarity)} at the current eligible wild rate. Unavailable habitat tiers revert to Trail. These are current odds, not a record of an individual draw.</p>
        <ProofFields value={{ticketsPerDraw:rarityScale,ticketsByTier:wildsOdds,foil:asset.manifest.foil,lineage:asset.manifest.lineage}}/>
      </Fold>
      <Fold title="Genome &amp; appearance">
        <p>Derived from this card’s carried traits and revisions.</p>
        <ProofFields value={dossier.dna}/>
        {living&&<>
          <Fold title="Birth genome"><ProofFields value={living.birthGenome}/></Fold>
          <Fold title="Current form &amp; merged genome"><LivingProjection asset={asset}/></Fold>
        </>}
      </Fold>
      <Fold title="Personality, abilities &amp; growth">
        <ProofFields value={{birth:dossier.birth,personality:dossier.personality,gameplay:dossier.gameplay}}/>
      </Fold>
      {living&&<Fold title={`Sealed revisions · ${living.revisions.length}`}>
        <p>Each revision hashes its fields except digest, including its predecessor, growth, genome changes and rendered art digest. Apply genome changes in order from birth to recover the current form.</p>
        <ProofFields value={living.revisions}/>
      </Fold>}
      <Fold title="History &amp; continuity">
        {history?<dl className={styles.facts}>{[
          ["Coverage",history.completeness],["Events",history.events.length],["Root seal",history.rootProofDigest],
          ["Root digest",history.rootDigest],["History head",history.headDigest],["Projection",history.projectionDigest]
        ].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>:<p>This card carries its original seal without an event chain.</p>}
        {history&&<>
          <p>The root hashes the namespace, asset ID and root proof digest. Each event hashes its fields except digest, binding the parent to the effects and resulting projection.</p>
          <Fold title="Events &amp; evidence"><ProofFields value={history.events}/></Fold>
          <Fold title="Recorded projection"><ProofFields value={history.projection}/></Fold>
        </>}
        {history?.completeness==="legacy-checkpoint"&&<p>Events before this checkpoint may be unavailable.</p>}
      </Fold>
      <Fold title="Complete card object"><CanonicalText read={()=>dossier.canonicalProofJson}/></Fold>
      <p>The JSON verifies the Wildz card. Ownership and the outer {proofLayers.carrier.suite} proof require the original Receiz Proof Object and its verifier.</p>
    </div>
  </div>;
}

function CanonicalText({read}:{read:()=>string}) {
  return <pre tabIndex={0} aria-label="Canonical Wildz object">{read()}</pre>;
}
