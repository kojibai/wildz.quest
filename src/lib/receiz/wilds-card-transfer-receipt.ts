import {
  digestReceizCompositeCanonical, verifyReceizSubjectArtifactV1,
  type ReceizBearerInstrumentV1, type ReceizBearerTransferReceiptV1
} from "@receiz/sdk";

// The living-subject runtime reserves the subject at issue. That changes
// its subject head, while its ownership head stays fixed until acceptance.
export function matchesWildsCardTransferReceipt(instrument: ReceizBearerInstrumentV1,
  receipt: ReceizBearerTransferReceiptV1, recipient: string) {
  const {plan} = instrument;
  if (receipt.schema !== "receiz.bearer.transfer_receipt.v1"
    || receipt.transferId !== plan.transferId || receipt.instrumentDigest !== instrument.artifactDigest
    || receipt.subjectId !== plan.subjectId || receipt.priorOwnershipHead !== plan.expectedOwnershipHead
    || receipt.priorOwnerReceizId !== plan.currentOwnerReceizId || receipt.nextOwnerReceizId !== recipient
    || (plan.policy.recipientReceizId !== null && plan.policy.recipientReceizId !== recipient)) return false;

  const pending = digestReceizCompositeCanonical({
    kind:"receiz.subject.transfer.pending.v1", priorHead:plan.expectedSubjectHead,
    transferId:plan.transferId, policyDigest:plan.policyDigest
  });
  if (receipt.priorSubjectHead !== pending || receipt.nextSubjectHead !== digestReceizCompositeCanonical({
    kind:"receiz.subject.head.ownership-transition.v1", priorHead:pending,
    nextOwnershipHead:receipt.nextOwnershipHead, transferId:plan.transferId
  })) return false;
  const {sealedArtifact} = receipt;
  return verifyReceizSubjectArtifactV1(sealedArtifact)
    && sealedArtifact.subject.subjectId === plan.subjectId
    && sealedArtifact.subject.head === receipt.nextSubjectHead
    && sealedArtifact.subject.ownershipHead === receipt.nextOwnershipHead
    && sealedArtifact.subject.currentOwnerReceizId === recipient;
}
