import { openWildzArtifactEvidence } from "./wildz-artifact-custody";
import { createReceizClient, transportReceizSealedArtifactV124, appendReceizPortableAssetOwnership, receizBase64UrlDecode, serializeReceizPortableAssetDocument,
  type ReceizPortableSealedArtifactV124 } from "@receiz/sdk";
import { canonicalPortableCardJson } from "../../features/play/portable-card";
import { WILDS_WALLET_BEARER_MAX_ORIGINAL_BYTES, openWildsWalletBearerOriginal, type WildsWalletBearerOpenPort } from "../../features/play/wallet/wilds-wallet-bearer-gift-proof";
import { piece, tailor, type Piece } from "../../features/wardrobe/styles";
import { prepareWildsPortableDocumentV128 } from "./wilds-portable-document-v128";

export type StyleOriginal = ReceizPortableSealedArtifactV124;
const canonical = canonicalPortableCardJson;
const mimeType = "application/vnd.wildz.style.v1+json";

export async function styleDocument(item: Piece) {
  const design = piece(item.origin, item.category, item.pattern);
  if (canonical(design) !== canonical(item)) throw Error("Invalid style.");
  const bytes = new TextEncoder().encode(canonical({schema:"wildz.style.v1", design}));
  return prepareWildsPortableDocumentV128({assetType:"proof_object",payload:{bytes,mimeType},
    ownership:{ownerReceizId:tailor,custody:"bearer",proofRef:"genesis"},
    provenance:{root:"wildz:style:"+item.id,appends:[]},settlement:{state:"none"}});
}

// Inspect the SDK-verified carried bytes, never a listing or an equipment preference.
export async function openStyle(original: unknown, artifacts?: WildsWalletBearerOpenPort) {
  const source = await openWildsWalletBearerOriginal(original, artifacts);
  const {document, derived} = source;
  if (derived.genesisOwnerReceizId !== tailor || document.payload.mimeType !== mimeType ||
      document.assetType !== "proof_object") throw Error("Unknown style issuer.");
  const {design} = JSON.parse(new TextDecoder("utf8",{fatal:true}).decode(receizBase64UrlDecode(document.payload.bytesBase64Url)));
  const item = piece(design.origin,design.category,design.pattern);
  const expected = await styleDocument(item);
  if (document.provenance.root !== expected.provenance.root || canonical(document.payload) !== canonical(expected.payload)
    || canonical(document.settlement) !== canonical(expected.settlement)) throw Error("Style details changed.");
  return {...source, item};
}

export async function openStyleTransfer(previous: StyleOriginal, next: StyleOriginal, recipient: string, artifacts?: WildsWalletBearerOpenPort) {
  const [from, to] = await Promise.all([openStyle(previous,artifacts),openStyle(next,artifacts)]);
  const expected = await appendReceizPortableAssetOwnership(from.document, {
    ownerReceizId:recipient,priorHeadReference:from.headReference,sourceArtifactSha256:previous.artifactSha256
  });
  const bytes = serializeReceizPortableAssetDocument(expected);
  if (from.derived.ownerReceizId === recipient || to.derived.ownerReceizId !== recipient ||
    from.derived.artifactId !== to.derived.artifactId || from.derived.namespace !== to.derived.namespace ||
    to.derived.appendCount !== from.derived.appendCount + 1 || to.headReference === from.headReference ||
    bytes.length !== to.opened.verifiedPayload.bytes.length || bytes.some((byte,i) => byte !== to.opened.verifiedPayload.bytes[i])) {
    throw Error("The transfer must carry this exact piece and its full history.");
  }
  return to;
}

// An already held native Original may arrive by file, including offline.
// Opening it does not initiate a bearer claim or authorize a payment.
export async function readStyleFile(file:File) {
  if (!file.size || file.size > WILDS_WALLET_BEARER_MAX_ORIGINAL_BYTES) throw Error("Choose a single wardrobe original.");
  const sdk = createReceizClient({fetchImpl:async () => {throw Error("A held piece opens offline.");}});
  const {sealedArtifact} = await openWildzArtifactEvidence(file,file.name,sdk.artifacts);
  if (sealedArtifact.kind !== "receiz.native-record-seal") throw Error("A native original is required.");
  return transportReceizSealedArtifactV124(sealedArtifact);
}

export function followsStyle(current: Awaited<ReturnType<typeof openStyle>>, incoming: Awaited<ReturnType<typeof openStyle>>) {
  if (current.original.artifactSha256 === incoming.original.artifactSha256) return true;
  const position = current.derived.appendCount;
  const append = incoming.document.provenance.appends[position];
  return current.item.id === incoming.item.id && current.derived.artifactId === incoming.derived.artifactId &&
    current.derived.namespace === incoming.derived.namespace && !!append &&
    append.sourceArtifactSha256 === current.original.artifactSha256 && append.priorHeadReference === current.headReference &&
    append.priorHistoryDigestSha256 === current.derived.historyDigestSha256 &&
    canonical(current.document.provenance.appends) === canonical(incoming.document.provenance.appends.slice(0,position));
}
