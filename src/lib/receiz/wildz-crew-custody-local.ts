import type { PortableCardAsset } from "../../features/play/portable-card";
import { defaultContinuityDatabase, defaultIdentityRepository } from "./wildz-active-identity";
import { createWildzArtifactHistory } from "./wildz-artifact-history";
import { createWildzArtifactCodec, readWildzArtifactCrewCustody, retainWildzCrewCustodyMemory, type WildzCrewCustodySource } from "./wildz-artifact-codec";
import { reopenWildzCrewCustody, wildzCrewCustodySourceKey } from "./wildz-crew-custody-source";
import { createWildzSealedDocumentStore, readWildzOriginal, type WildzStoredOriginal } from "./wildz-sealed-document-store";
import { inspectReceizCommerceVault } from "./receiz-commerce-vault";
import { openWildzArtifactSameOrigin } from "./wildz-same-origin-verifier";

async function reopenHeldCrewSources(owner: { keyId: string; actorId: string }, cards: readonly PortableCardAsset[], sources: unknown, retain: boolean) {
  const history = createWildzArtifactHistory(defaultContinuityDatabase);
  const codec = createWildzArtifactCodec({
    allowQuarantinedIdentityRecovery: true, allowQuarantinedCardImport: true,
    identityRepository: defaultIdentityRepository,
    sealedDocumentStore: createWildzSealedDocumentStore(defaultContinuityDatabase),
    commerceVaultReader: { inspect: inspectReceizCommerceVault },
    artifactOpener: { async open(input) {
      const admitted = await openWildzArtifactSameOrigin(input);
      if (retain) await history.append(admitted);
      return admitted;
    } }
  });
  const custody = await reopenWildzCrewCustody({ owner: owner.actorId, keyId:owner.keyId, cards,
    sources,
    history: { async read(sha) {
      const native = await history.read(sha);
      if (native) return native;
      const seal = await defaultContinuityDatabase.read<WildzStoredOriginal & { mimeType: string }>("meta", `wildz:crew-seal-source:v1:${sha}`);
      return seal ? { artifactBytes: await readWildzOriginal(seal), mimeType: seal.mimeType, filename: "identity-seal" } : null;
    } }, codec,
    readIdentitySeal: () => defaultIdentityRepository.withKeyFile(owner.keyId, async keyFile => {
      if (!keyFile.portableState) return null;
      const inspection = await codec.inspect({ bytes: new TextEncoder().encode(JSON.stringify(keyFile)), mimeType: "application/json" });
      return readWildzArtifactCrewCustody(inspection);
    }) });
  if (retain) await retainWildzCrewCustodyMemory(defaultContinuityDatabase, owner, custody, cards).catch(() => undefined);
  return custody;
}

/** Shared main/worker source boundary; the worker never imports its caller. */
export async function reopenWildzStoredCrewCustody(owner: { keyId: string; actorId: string }, cards: readonly PortableCardAsset[]) {
  const sources = await defaultContinuityDatabase.read("meta", wildzCrewCustodySourceKey(owner.keyId, owner.actorId));
  return reopenHeldCrewSources(owner, cards, sources, true);
}

export function reopenWildzExactCrewCustodySource(owner: { keyId: string; actorId: string }, card: PortableCardAsset, source: WildzCrewCustodySource) {
  return reopenHeldCrewSources(owner, [card], [source], false);
}
