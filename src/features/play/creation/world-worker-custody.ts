import { sameWildzPlayerCoordinate } from '../../../lib/receiz/wildz-player-coordinate';
import type { WildzCrewCustody, WildzCrewCustodyReference } from '../../../lib/receiz/wildz-artifact-codec';
import type { WildzContinuityDatabase } from '../../../lib/storage/wildz-indexed-db';
import { constructionProofDigest } from '../wilds-construction-project';
import type { PortableCardAsset } from '../portable-card';
import type { WildsCreationBuildCommand, WildsCreationSourceRecord, WildsCreationWorkerSource } from './world-source';

type Identity = Readonly<{ keyId: string; actorId: string }>;
export type WildzHeldCreationWorkerSources = Readonly<{ identity: Identity; database: WildzContinuityDatabase }>;

// This cache holds exact source verification results only. A new realm and a
// cold reopen read the original custody through the same local source readers.
const verifiedBuildWorkers = new Set<string>();

export function isCreationCaptureOwner(card: PortableCardAsset, actorId: string): boolean {
  const owner = card.manifest.ownerReceizId;
  return owner === actorId || sameWildzPlayerCoordinate(owner, actorId);
}

function coordinate(reference: WildzCrewCustodyReference) {
  return reference.kind === 'local-upload-v1'
    ? [reference.kind, reference.artifactSha256, reference.keyId, reference.attemptId, reference.receipt.join('')]
    : [reference.kind, reference.artifactSha256];
}

function proofKey(worker: WildsCreationWorkerSource, actorId: string, commandDigest: string) {
  return constructionProofDigest({ actorId, commandDigest, worker });
}

export function isCreationWorkerSourceQualified(worker: WildsCreationWorkerSource, actorId: string, commandDigest?: string) {
  return worker.custody === undefined ? isCreationCaptureOwner(worker.card, actorId)
    : Boolean(commandDigest && verifiedBuildWorkers.has(proofKey(worker, actorId, commandDigest)));
}

export async function bindCreationWorkerCustody(worker: WildsCreationWorkerSource, actorId: string, custody: WildzCrewCustody | null | undefined): Promise<WildsCreationWorkerSource> {
  if (isCreationCaptureOwner(worker.card, actorId)) return worker;
  const { wildzCrewCustodyReferences } = await import('../../../lib/receiz/wildz-artifact-codec');
  const [reference] = wildzCrewCustodyReferences(worker.card, actorId, custody);
  if (!reference) throw Error('creation_world_worker_custody_unavailable');
  return { ...worker, custody: reference };
}

function validReference(value: WildzCrewCustodyReference): boolean {
  if (!value || !/^[a-f0-9]{64}$/.test(value.artifactSha256)) return false;
  const keys = Object.keys(value).sort().join(',');
  if (value.kind === 'local-upload-v1') return keys === 'artifactSha256,attemptId,keyId,kind,receipt'
    && /^[a-f0-9]{64}$/.test(value.keyId) && /^[a-zA-Z0-9:_-]{1,160}$/.test(value.attemptId)
    && Array.isArray(value.receipt) && value.receipt.length > 0
    && value.receipt.every(part => typeof part === 'string' && part.length > 0 && part.length <= 2048);
  return keys === 'artifactSha256,kind' && (value.kind === 'native-bearer-v128' || value.kind === 'opened-artifact');
}

async function readHeldSources(actorId: string): Promise<WildzHeldCreationWorkerSources | null> {
  if (typeof indexedDB === 'undefined') return null;
  const { defaultContinuityDatabase, defaultIdentityRepository } = await import('../../../lib/receiz/wildz-active-identity');
  const identity = await defaultIdentityRepository.active();
  if (identity?.localAuthority !== 'verified' || !sameWildzPlayerCoordinate(identity.actorId, actorId)) return null;
  const { canonicalWildzActorId } = await import('../../../lib/receiz/wildz-identity-repository');
  return defaultIdentityRepository.withKeyFile(identity.keyId, async key =>
    key.keyId === identity.keyId && (identity.remoteStatus === 'connected' || sameWildzPlayerCoordinate(canonicalWildzActorId(key), actorId))
      ? { identity, database: defaultContinuityDatabase } : null);
}

export async function qualifyCreationBuildCustody(
  command: WildsCreationBuildCommand, actorId: string,
  options: {
    live?: WildzCrewCustody | null; held?: WildzHeldCreationWorkerSources;
    replayIdentity?: Identity;
  } = {}
): Promise<void> {
  const sources = command.workerSources;
  const retained = sources.filter(source => source.custody !== undefined);
  if (!retained.length) return;
  if (sources.length > 32) throw Error('creation_world_workers_invalid');
  const replay = options.replayIdentity;
  if (replay && !sameWildzPlayerCoordinate(replay.actorId, actorId)) throw Error('creation_world_worker_custody_unavailable');
  const digest = constructionProofDigest(command);
  if (options.live === undefined && retained.every(worker => isCreationWorkerSourceQualified(worker, actorId, digest))) return;
  const codec = await import('../../../lib/receiz/wildz-artifact-codec');
  const held = options.live === undefined && (!replay || retained.some(worker => worker.custody?.kind !== 'local-upload-v1'))
    ? options.held ?? await readHeldSources(actorId) : null;
  if (held && !sameWildzPlayerCoordinate(held.identity.actorId, actorId)) throw Error('creation_world_worker_custody_unavailable');
  const verified = await Promise.all(retained.map(async worker => {
    const reference = worker.custody!;
    if (!validReference(reference)) throw Error('creation_world_worker_custody_unavailable');
    let custody = options.live ?? null;
    if (reference.kind === 'local-upload-v1' && replay && reference.keyId === replay.keyId) {
      // The replay port supplies the key of the independently verified source
      // author. A claimed key inside the receipt never binds an Explorer.
      custody = await codec.admitWildzUploadClaimCrewCustody({ session: replay, cards: [worker.card], claims: [JSON.parse(reference.receipt.join(''))] });
    } else if (held && reference.kind === 'local-upload-v1' && reference.keyId === held.identity.keyId) {
      const { readWildzUploadOwnershipAttempt } = await import('../../../lib/receiz/wildz-upload-ownership');
      const claim = await readWildzUploadOwnershipAttempt(held.database, reference.keyId, worker.card.id, reference.attemptId);
      if (claim) custody = await codec.admitWildzUploadClaimCrewCustody({ session: held.identity, cards: [worker.card], claims: [claim] });
    } else if (held && reference.kind === 'native-bearer-v128') {
      custody = (await codec.readWildzNativeBearerCrewCustody(held.database, reference.artifactSha256, held.identity))?.crewCustody ?? null;
    } else if (held && reference.kind === 'opened-artifact') {
      const { reopenWildzExactCrewCustodySource } = await import('../../../lib/receiz/wildz-crew-custody-local');
      custody = await reopenWildzExactCrewCustodySource(held.identity, worker.card, { artifactSha256: reference.artifactSha256, assetIds: [worker.card.id] });
    }
    const expected = JSON.stringify(coordinate(reference));
    if (!codec.wildzCrewCustodyReferences(worker.card, actorId, custody).some(candidate => JSON.stringify(coordinate(candidate)) === expected)) {
      throw Error('creation_world_worker_custody_unavailable');
    }
    return proofKey(worker, actorId, digest);
  }));
  for (const key of verified) verifiedBuildWorkers.add(key);
}

/** A checkpoint carries the same commands as the journal, including prior
 * construction steps retained beneath the latest instance or action. */
export async function prepareCreationWorldCustody(creations: Readonly<Record<string, WildsCreationSourceRecord>> | undefined, held?: WildzHeldCreationWorkerSources) {
  if (!creations || typeof creations !== 'object' || Array.isArray(creations)) return;
  const pending = new Map<string, WildsCreationBuildCommand>();
  for (const source of Object.values(creations)) {
    for (const record of [...(Array.isArray(source?.history) ? source.history : []), source]) {
      const command = record?.command;
      if (Array.isArray(command?.workerSources) && command.workerSources.some((worker: WildsCreationWorkerSource) => worker?.custody)) {
        pending.set(record.commandDigest, command);
      }
    }
  }
  for (const command of pending.values()) {
    try { await qualifyCreationBuildCustody(command, command.definition.creatorId, { held }); }
    catch { /* Only a qualified record can enter the synchronous projection. */ }
  }
}
