import type {WildzArtifactInspection} from "../../../lib/receiz/wildz-artifact-codec";
import {sameWildzPlayerCoordinate} from "../../../lib/receiz/wildz-player-coordinate";
import {canonicalPortableCardJson, sha256PortableBasis} from "../portable-card";
import type {WildsWalletStagedTradeInboxItem} from "./wilds-wallet-staged-trade-inbox";
import {createWildsWalletStagedTradePlan, type WildsWalletStagedTradeIncomingAsset,
  type WildsWalletStagedTradeNativeSourceHead, type WildsWalletStagedTradeResult} from "./wilds-wallet-staged-trade-types";
import type {WildsWalletTradeAgreement} from "./wilds-wallet-trade";

export type UploadedGiftHandler = (inspection: WildzArtifactInspection, stillCurrent: () => boolean) => Promise<string | undefined>;

// A standalone image can locate an existing gift. Only the native Wallet
// controller can admit the two approvals, claim once and publish the successor.
export async function openUploadedCreatureGift(input: {
  owner: string;
  inspection: WildzArtifactInspection;
  inbox: readonly WildsWalletStagedTradeInboxItem[];
  incoming: readonly WildsWalletStagedTradeIncomingAsset[];
  current():boolean;
  confirm(message:string):boolean;
  approve(agreement: WildsWalletTradeAgreement):Promise<WildsWalletStagedTradeResult>;
  accept(legId:string):Promise<WildsWalletStagedTradeResult>;
}) {
  const {inspection,owner} = input;
  if ((inspection.kind !== "card-vault" && inspection.kind !== "commerce-vault") || inspection.assets.length !== 1) return;
  const card = inspection.assets[0]!;
  const proof = inspection.proofObject;
  if (proof?.ownerReceizId && sameWildzPlayerCoordinate(proof.ownerReceizId,owner)) return;
  let digest: string | undefined;
  const exactSource = (source:WildsWalletStagedTradeNativeSourceHead) => {
    if (proof?.compatibility === "current-native")
      return proof.artifactBasisSha256 === source.sourceArtifactSha256
        || proof.artifactBasisSha256 === source.projectionArtifactSha256;
    digest ??= sha256PortableBasis(canonicalPortableCardJson(card)).slice(7);
    return source.projectionCardDigest === digest;
  };
  const matches = (source:WildsWalletStagedTradeNativeSourceHead, plan:ReturnType<typeof createWildsWalletStagedTradePlan>) => {
    const [leg] = plan.legs;
    return plan.agreement.purpose === "gift" && plan.legs.length === 1 && leg?.kind === "asset"
      && leg.legId === source.legId && leg.request.asset.kind === "creature" && leg.request.asset.assetId === card.id
      && sameWildzPlayerCoordinate(leg.recipientHandle,owner) && !sameWildzPlayerCoordinate(leg.senderHandle,owner)
      && sameWildzPlayerCoordinate(source.ownerHandle,leg.senderHandle);
  };
  const ready = input.incoming.filter(item => "projectionCardDigest" in item.descriptor
    && item.tradeId === item.authority.plan.tradeId && item.leg.legId === item.descriptor.legId
    && matches(item.descriptor,item.authority.plan) && exactSource(item.descriptor));
  // Compare the uploaded source once. No historical agreement needs to be
  // reconstructed or opened unless it refers to that exact source.
  const offers = ready.length ? [] : input.inbox.filter(item => {
    if (!item.giftSource || !exactSource(item.giftSource)) return false;
    const plan = createWildsWalletStagedTradePlan(item.agreement);
    return item.id === plan.tradeId && sameWildzPlayerCoordinate(item.senderHandle,item.giftSource.ownerHandle)
      && matches(item.giftSource,plan);
  });
  if (!input.current()) throw Error("wildz_identity_changed");
  if (ready.length + offers.length > 1) throw Error("Choose the exact gift in Wallet.");
  const incoming = ready[0], offer = offers[0];
  if (!incoming && !offer) return;
  const from = incoming?.descriptor.ownerHandle ?? offer!.senderHandle;
  if (incoming?.status === "pending") return "Your gift is pending. Check Wallet for delivery";
  if (!input.confirm(incoming ? `Accept ${card.manifest.name} from ${from} into your Vault? This transfers the companion and keeps its history.`
    : `Approve the gift of ${card.manifest.name} from ${from}? You’ll accept the original in Wallet when it arrives.`))
    throw Error("wildz_restore_confirmation_required");
  if (!input.current()) throw Error("wildz_identity_changed");
  const result = incoming ? await input.accept(incoming.leg.legId) : await input.approve(offer!.agreement);
  if (!input.current()) throw Error("wildz_identity_changed");
  if (result.status === "failed") throw Error(result.message);
  if (incoming && result.status === "completed" && !result.assetRecoveryRequired) return `${card.manifest.name} received`;
  return result.status === "awaiting-peer" || result.status === "awaiting-acceptance"
    ? "Gift approved. Finish receiving it in Wallet" : result.message;
}
