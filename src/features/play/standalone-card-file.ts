import { canonicalPublicProofJson } from "./living-card-dossier";
import { verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";

/** Read-only comparison. File selection must never import a card or replace a held revision. */
export function inspectStandaloneCardFile(text:string, current:PortableCardAsset) {
  try {
    const asset:PortableCardAsset=JSON.parse(text);
    if(!verifyAnyWildsCard(asset,{useContentCache:false}).ok)return "invalid";
    return canonicalPublicProofJson(asset)===canonicalPublicProofJson(current)?"match":"different";
  } catch {return "invalid";}
}
