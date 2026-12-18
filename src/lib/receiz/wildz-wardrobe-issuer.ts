import {
  serializeReceizPortableAssetDocument, transportReceizSealedArtifactV124, type ReceizClient
} from "@receiz/sdk";
import { fromDesignCode, tailor } from "../../features/wardrobe/styles";
import { openStyle, styleDocument } from "./wildz-wardrobe";

type SealPort = {
  assets: Pick<ReceizClient["assets"], "createProofObject">;
  artifacts: Pick<ReceizClient["artifacts"], "verifyAndOpen">;
};

// The operator must review the exact edition. No input selects the owner,
// bytes, provenance, signing token, seal key or settlement conditions.
export function approvedHouseDesign(body: unknown) {
  if (!body || typeof body !== "object" || Object.keys(body).sort().join(",") !== "code,confirmEdition"
      || !("code" in body) || typeof body.code !== "string" || body.code.length > 100
      || !("confirmEdition" in body)) throw Error("Invalid issuance request.");
  const item = fromDesignCode(body.code);
  if (item.id !== body.confirmEdition) throw Error("Design changed.");
  return item;
}

export async function issueHouseOriginal(sdk: SealPort, authenticatedHandle: string, request: unknown) {
  if (authenticatedHandle !== tailor) throw Error("Only @wildz can issue an original.");
  const item = approvedHouseDesign(request);
  const document = await styleDocument(item);
  // The native seal service scopes idempotency to the authenticated actor.
  // Keep the key, file and exact serialized bytes stable across lost replies.
  const sealed = await sdk.assets.createProofObject({
    assetType: "proof_object",
    payload: {
      bytes: serializeReceizPortableAssetDocument(document),
      mimeType: "application/vnd.receiz.portable-asset.v1+json"
    }
  }, {
    idempotencyKey: "wildz:style:1:" + item.id,
    filename: "wildz-style-" + item.id + ".receizbundle"
  });
  const source = await openStyle(await transportReceizSealedArtifactV124(sealed), sdk.artifacts);
  if (source.item.id !== item.id || source.derived.ownerReceizId !== tailor || source.derived.appendCount !== 0
      || source.document.ownership.proofRef !== document.ownership.proofRef) {
    throw Error("The seal does not match the approved house original.");
  }
  return source.original;
}
