import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../../lib/storage/wildz-indexed-db";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { wildzUploadCardRootDigest } from "../../lib/receiz/wildz-upload-ownership";
import { readWildzArtifactCrewCustody, transferredWildzCrewAssetIds, wildzCrewCustodySources, wildzCrewOwnershipWitnesses, type WildzArtifactCodec, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { createWildzArtifactHistory } from "../../lib/receiz/wildz-artifact-history";
import { isAdmittedWildsCard, verifyAndAdmitWildsCard } from "../play/admitted-inventory";
import type { PortableCardAsset } from "../play/portable-card";
import { prepareWildzInventoryMemory, readWildzInventoryMemoryHead, wildzInventoryMemoryKey } from "./wildz-inventory-memory";

// Like crew-custody, this is a device-local acceleration of an already
// admitted append. Never issue transferable title from a projection or hint.
const kind = "crew-transfer";
const coordinate = (assetId: string) => ({ keyId: assetId, actorId: "wildz" });
const key = (assetId: string) => wildzInventoryMemoryKey(coordinate(assetId), kind);
const prefix = key("").slice(0, -":wildz".length);
const revision = prefix + "revision";
const departureKey = (id: string, actor: string) =>
  "wildz:crew-departure:" + encodeURIComponent(id) + ":" + parseWildzPlayerCoordinate(actor)?.actorId;
export const transferredCardError = "wildz_restore_card_transferred";

export type TransferStep = Readonly<{
  source: "native" | "subject";
  object: string;
  from: string;
  to: string;
  prior: string;
  head: string;
  predecessor?: string;
  artifact: string;
  count?: number;
  transferId?: string;
  // A recovered sender may have the verified native actor but no message
  // binding that actor to a public handle. Never guess a handle from a listing.
  recipientActorId?: string;
  senderActorId?: string;
}>;
type Held = TransferStep & { root: string };

export function nativeTransferSteps(custody: WildzCrewCustody | null, cards: readonly PortableCardAsset[]) {
  const steps = new Map<string, TransferStep>();
  for (const {assetId, artifactSha256, witness: w} of wildzCrewOwnershipWitnesses(custody, cards)) {
    if (w.previousArtifactSha256 && w.priorHeadReference && !sameWildzPlayerCoordinate(w.previousOwnerReceizId, w.ownerReceizId)) {
      steps.set(assetId, {source: "native", object: w.artifactId, from: w.previousOwnerReceizId, to: w.ownerReceizId,
        prior: w.priorHeadReference, head: w.headReference, artifact: artifactSha256,
        predecessor: w.previousArtifactSha256, count: w.appendCount});
    }
  }
  return steps;
}

export function followsTransfer(held: TransferStep, next: TransferStep) {
  return held.source === next.source && held.object === next.object && held.head === next.prior
    && (sameWildzPlayerCoordinate(held.to, next.from)
      || (held.source === "subject" && !held.to && !!held.recipientActorId && held.recipientActorId === next.senderActorId))
    && (next.source === "subject" || next.predecessor === held.artifact && next.count === held.count! + 1);
}

// A later verified receipt can supply the target handle for the same exact
// artifact. This is not another transfer and must not advance the chain.
function bindsRecoveredRecipient(held: TransferStep, next: TransferStep) {
  return held.source === "subject" && next.source === "subject" && !held.to && !!next.to
    && held.artifact === next.artifact && held.object === next.object && held.head === next.head
    && held.transferId === next.transferId && sameWildzPlayerCoordinate(held.from,next.from)
    && !!held.recipientActorId && held.recipientActorId === next.recipientActorId;
}

// A standalone successor may reach a new installation before its predecessor.
// Keep just a location. It can never establish a transfer without both files.
export const standaloneSuccessorKey = (digest: string) => "wildz:crew-successor:" + digest;

export async function reopenStandaloneCustody(database: WildzContinuityDatabase, codec: WildzArtifactCodec, digest: string) {
  try {
    const file = await createWildzArtifactHistory(database).read(digest);
    if (!file || file.artifactSha256 !== digest) return null;
    const inspection = await codec.inspect({bytes:file.artifactBytes, mimeType:file.mimeType, name:file.filename});
    if (inspection.kind !== "card-vault" && inspection.kind !== "commerce-vault") return null;
    if (inspection.proofObject?.artifactBasisSha256 !== digest || inspection.assets.length !== 1) return null;
    return readWildzArtifactCrewCustody(inspection);
  } catch { return null; }
}

// A pre-transfer Identity Record may carry the card without the standalone
// bearer. Reopen its exact predecessor without importing it into the Vault.
// Never substitute a different predecessor for custody already held here.
export async function recoverWildzTransferPredecessors(
  owner: string, held: WildzCrewCustody | null | undefined, cards: readonly PortableCardAsset[],
  successor: WildzCrewCustody | null, open: (digest: string) => Promise<WildzCrewCustody | null>
) {
  const known = new Set(wildzCrewCustodySources(held).flatMap(source => source.assetIds));
  const missing = new Map<string, PortableCardAsset[]>();
  const steps = nativeTransferSteps(successor, cards);
  for (const card of cards) {
    const step = steps.get(card.id);
    if (!step?.predecessor || known.has(card.id) || !sameWildzPlayerCoordinate(step.from, owner)) continue;
    const group = missing.get(step.predecessor) ?? [];
    group.push(card);
    missing.set(step.predecessor, group);
  }
  const lost: string[] = [];
  for (const [digest, group] of missing) {
    const prior = await open(digest);
    if (prior && sameWildzPlayerCoordinate(prior.owner, owner))
      lost.push(...transferredWildzCrewAssetIds(prior, group, successor));
  }
  return lost;
}

// A single sparse probe on a normal large Vault. Never open unrelated cards.
async function readTransferHeads(database: WildzContinuityDatabase, cards: readonly PortableCardAsset[], version: number | null) {
  const heads = new Map<string, Held>();
  const ids = !version || !cards.length ? [] : await database.transaction(["meta"], "readonly", async tx => {
    const keys = await tx.getAllKeysByPrefix?.("meta", prefix, 128);
    const found = keys && keys.length < 128 ? new Set(keys) : null;
    return cards.filter(card => !found || found.has(key(card.id)));
  });
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map(async card => {
      const memory = await readWildzInventoryMemoryHead(database, coordinate(card.id), kind);
      if (!memory) return;
      const step = JSON.parse(memory.coordinates[0]!) as Held;
      if (step.root === wildzUploadCardRootDigest(card)) heads.set(card.id, step);
    }));
  }
  return heads;
}

// Broadcasts and localStorage can be lost independently of committed custody.
// A revision change only asks for a read. Only authenticated heads can release.
export async function readTransferReleases(database: WildzContinuityDatabase, owner: string,
  cards: readonly PortableCardAsset[], observed?: number | null) {
  const version = await database.read<number>("meta", revision);
  if (version === observed || !version) return {version, released: [] as string[]};
  const heads = await readTransferHeads(database, cards, version);
  const released = await releasedWildzCardIds(database, owner, [...heads.keys()], heads);
  return {version, released};
}

export async function readTransferMemory(database: WildzContinuityDatabase, cards: readonly PortableCardAsset[]) {
  const version = await database.read<number>("meta", revision);
  const heads = await readTransferHeads(database, cards, version);
  const writes = new Map<string, Awaited<ReturnType<typeof prepareWildzInventoryMemory>>>();
  return {
    heads,
    async remember(card: PortableCardAsset, step: TransferStep) {
      const previous = heads.get(card.id);
      if (previous?.artifact === step.artifact) {
        if (!bindsRecoveredRecipient(previous,step)) return;
      } else if (previous && !followsTransfer(previous, step)) throw Error(transferredCardError);
      if (!isAdmittedWildsCard(card) && !verifyAndAdmitWildsCard(card)) throw Error("wildz_restore_binding_invalid");
      const entry = {...step, root: wildzUploadCardRootDigest(card)};
      writes.set(card.id, await prepareWildzInventoryMemory(database, coordinate(card.id), [card],
        {kind, coordinates: [JSON.stringify(entry)]}));
    },
    async commit(tx: WildzContinuityTransaction) {
      if (await tx.get("meta", revision) !== version) throw Error("wildz_restore_ownership_changed");
      for (const [id, value] of writes) {
        // When B passes the card to C, A's earlier release still applies
        // to an old save. Preserve the already authenticated outgoing step.
        const previous = heads.get(id);
        if (previous) await tx.put("meta", await tx.get("meta", key(id)), departureKey(id, previous.from));
        await tx.put("meta", value, key(id));
      }
      if (writes.size) await tx.put("meta", (version ?? 0) + 1, revision);
    }
  };
}

/** Resolve profile omissions from the same admitted custody as gameplay. */
export async function releasedWildzCardIds(database: WildzContinuityDatabase, actor: string, ids: readonly string[],
  heads?: ReadonlyMap<string, Held>) {
  const released: string[] = [];
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map(async id => {
      const memory = heads ? null : await readWildzInventoryMemoryHead(database, coordinate(id), kind);
      const latest = heads?.get(id) ?? (memory && JSON.parse(memory.coordinates[0]!) as Held);
      if (!latest || sameWildzPlayerCoordinate(latest.to, actor)) return;
      if (sameWildzPlayerCoordinate(latest.from, actor)) {
        released.push(id);
        return;
      }
      const departure = await readWildzInventoryMemoryHead(database, coordinate(id), kind, departureKey(id, actor));
      if (!departure) return;
      const prior = JSON.parse(departure.coordinates[0]!) as Held;
      if (prior.root === latest.root && prior.object === latest.object && prior.source === latest.source
        && sameWildzPlayerCoordinate(prior.from, actor)) released.push(id);
    }));
  }
  return released;
}

export async function retainTransferredCard(database: WildzContinuityDatabase, card: PortableCardAsset, step: TransferStep,
  subjectOriginal?: import("@receiz/sdk").ReceizSubjectArtifactV1) {
  const memory = await readTransferMemory(database, [card]);
  const held = memory.heads.get(card.id);
  if (held?.artifact === step.artifact && !bindsRecoveredRecipient(held,step)) return;
  await memory.remember(card, step);
  await database.transaction(["meta", "artifacts"], "readwrite", async tx => {
    await memory.commit(tx);
    if (subjectOriginal) await tx.put("artifacts", subjectOriginal, "wildz:subject-transfer:" + subjectOriginal.artifactDigest);
  });
  if (typeof window === "undefined") return;
  const {recordLocalWildzOwnershipTransfer} = await import("./wildz-ownership-reconciliation");
  if (step.to) try {
    recordLocalWildzOwnershipTransfer(window.localStorage, step.to, [card.id], undefined, "published",
      step.source === "native" ? step.artifact : undefined);
  } catch { /* Only a wake-up hint. */ }
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("receiz:wildz:ownership:v119");
    channel.postMessage({ownerActorId: step.to, assetIds: [card.id]});
    channel.close();
  }
}
