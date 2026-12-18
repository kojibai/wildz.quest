import {
  prepareReceizKai,
  canonicalizeReceizV122, createReceizProofAuthorityChallenge, deriveReceizV123ProofAuthorityGrant, digestReceizCanonicalV122, signReceizIdentityLoginProof,
  parseReceizPortableAssetDocument, prepareReceizDomainReplaySegmentProofObjectCandidateV124,
  proofAuthorityChallengeBasisV123, readReceizIdentityArtifact, ReceizHttpError, verifyReceizIdentityLoginProof,
  prepareReceizSubjectSourceProofObjectCandidateV124, receizBase64UrlDecode, receizBase64UrlEncode, receizKaiNow,
  serializeReceizPortableAssetDocument, sha256ReceizBytes, transportReceizSealedArtifactV124,
  type ReceizAuthoritySessionV124, type ReceizClient, type ReceizDomainReplayProofSegmentChildV124, type ReceizKeyFile,
  type ReceizPortableSealedArtifactV124, type ReceizProofAuthorityChallengeV123,
  type ReceizProofAuthorityV123,
} from "@receiz/sdk";
import type { createReceizOfflineSealer } from "@receiz/sdk/offline";
import {assertWildsMaterialPublicationOpenV128} from "./wilds-material-publication-fence-v128";
import {reopenWildsIssuedAuthoritySession} from "./wilds-authority-session-recovery";
import type { WildzContinuityDatabase } from "../storage/wildz-indexed-db";
import {decodeWildsResourceEventV128} from './wilds-resource-event-codec-v128';
import { prepareWildsPortableDocumentV128 } from "./wilds-portable-document-v128";
import { prepareWildsResourceSourcePageV128, WILDS_RESOURCE_SOURCE_WRITE_SCOPES_V128,
  type WildsResourceSourceAuthorV128, type WildsResourceSourcePageV128 } from "./wilds-resource-source-v128";

type Prepared = Awaited<ReturnType<typeof prepareWildsResourceSourcePageV128>>;
type StoredPreparation = Omit<Prepared, "appendIndex"> & { appendIndex: Array<[string, Prepared["appendIndex"] extends Map<string, infer V> ? V : never]> };
type SourceAttempt = Readonly<{
  schema: "wildz.resource-source-attempt.v128";
  ownerReceizId: string;
  attemptId: string;
  requestDigest: string;
  idempotencyKey: string;
  preparation: StoredPreparation;
  predecessorArtifact: ReceizPortableSealedArtifactV124 | null;
  sourceArtifact: ReceizPortableSealedArtifactV124 | null;
  localReplaySeal?: true;
}>;
const keyFor = (owner: string, attempt: string) => JSON.stringify(["wildz.resource-source-attempt.v128", owner, attempt]);
const conflict = () => { throw Error("wilds_resource_source_attempt_conflict"); };

export type WildsResourceSourceRecoveryStoreV128 = Readonly<{
  read(owner: string, attempt: string): Promise<SourceAttempt | null>;
  reserve(value: SourceAttempt): Promise<SourceAttempt>;
  retainSource(value: SourceAttempt, source: ReceizPortableSealedArtifactV124): Promise<SourceAttempt>;
}>;

/** Exact source preparation/Original custody in the existing continuity DB.
 * No access token, authority session handle or private signing key is stored. */
export function createWildsResourceSourceRecoveryStoreV128(database: WildzContinuityDatabase): WildsResourceSourceRecoveryStoreV128 {
  return {
    read: (owner, attempt) => database.read("meta", keyFor(owner, attempt)),
    reserve: value => database.transaction(["meta"], "readwrite", async tx => {
      await assertWildsMaterialPublicationOpenV128(tx,value.ownerReceizId,value.attemptId);
      const key = keyFor(value.ownerReceizId, value.attemptId), prior = await tx.get<SourceAttempt>("meta", key);
      if (prior) { if (prior.requestDigest !== value.requestDigest) conflict(); return prior; }
      await tx.put("meta", value, key); return value;
    }),
    retainSource: (value, source) => database.transaction(["meta"], "readwrite", async tx => {
      const key = keyFor(value.ownerReceizId, value.attemptId), prior = await tx.get<SourceAttempt>("meta", key);
      if (!prior || prior.requestDigest !== value.requestDigest || prior.idempotencyKey !== value.idempotencyKey) return conflict();
      if (prior.sourceArtifact && canonicalizeReceizV122(prior.sourceArtifact) !== canonicalizeReceizV122(source)) return conflict();
      const next = { ...prior, sourceArtifact: source }; await tx.put("meta", next, key); return next;
    }),
  };
}

export type WildsResourceSourcePublishResultV128 =
  | Readonly<{ status: "published"; sourceArtifact: ReceizPortableSealedArtifactV124; preparation: Prepared; publication: Awaited<ReturnType<ReceizClient["sources"]["publishSealedSourceV124"]>> }>
  | Readonly<{ status: "pending"; attemptId: string; message: string; retryable: boolean }>;

async function revalidatePreparation(value: SourceAttempt, page: WildsResourceSourcePageV128, applicationId: string) {
  const prepared = value.preparation;
  const bytes = new Uint8Array(prepared.candidate.proofObject.payload.bytes);
  const portable = await parseReceizPortableAssetDocument(JSON.parse(new TextDecoder().decode(bytes)));
  const carrier = JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(portable.payload.bytesBase64Url)));
  if (carrier.schema !== "receiz.domain-replay-segment-proof.v124") throw Error("wilds_resource_source_recovery_invalid");
  const child = JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(carrier.segment.exactSegmentBytesB64u))) as ReceizDomainReplayProofSegmentChildV124;
  const addition = child.replay.additions[0];
  const transportEvent=JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(addition.exactEventBytesB64u)));
  const retainedEvent=await decodeWildsResourceEventV128(transportEvent);
  if (value.idempotencyKey !== `wildz:resource-source:${value.requestDigest}`
    || child.replay.applicationId !== applicationId || child.replay.domainId !== page.domainId
    || child.replay.registryDigest !== page.registryDigest || child.replay.reducerDigest !== page.reducerDigest
    || carrier.head.genesisHead !== page.genesisHead || child.replay.additions.length !== 1
    || addition.appendId !== page.appendId || canonicalizeReceizV122(retainedEvent)!==canonicalizeReceizV122(page.event)
    || !['wildz.resource-event-bytes.v1','wildz.resource-event-bytes.v2'].includes(transportEvent?.schema)&&addition.exactEventBytesB64u!==receizBase64UrlEncode(new TextEncoder().encode(canonicalizeReceizV122(page.event)))
    || child.replay.namespace.name !== page.namespaceName || child.replay.namespace.head !== page.namespaceHead
    || child.replay.namespace.exactBytesB64u !== receizBase64UrlEncode(new TextEncoder().encode(canonicalizeReceizV122(page.namespace)))
    || canonicalizeReceizV122(value.predecessorArtifact) !== canonicalizeReceizV122(page.predecessor?.artifact ?? null)
    || child.replay.afterHead !== (page.predecessor?.head.head ?? null)
    || child.replay.afterCursor !== (page.predecessor?.head.cursor ?? 0)) throw Error("wilds_resource_source_recovery_request_mismatch");
  const candidate = await prepareReceizDomainReplaySegmentProofObjectCandidateV124({
    replay: child.replay, replayReceipt: child.replayReceipt, journalAppends: child.journalAppends,
    sourceAuthority: child.sourceAuthority, authoringEvidence: child.authoringEvidence, kai: child.kai,
    predecessorArtifact: value.predecessorArtifact, insertionWitnesses: child.insertionWitnesses,
    causalParentWitnesses: child.causalParentWitnesses, fibonacci: carrier.head.fibonacci,
    fibonacciWitnesses: carrier.fibonacciWitnesses,
    portable: { ownership: portable.ownership, provenance: portable.provenance, settlement: portable.settlement },
  });
  if (await sha256ReceizBytes(bytes) !== await sha256ReceizBytes(candidate.proofObject.payload.bytes)
    || candidate.portableAssetDigest !== prepared.candidate.portableAssetDigest
    || canonicalizeReceizV122(candidate.carrier) !== canonicalizeReceizV122(prepared.candidate.carrier)
    || canonicalizeReceizV122(child.replay) !== canonicalizeReceizV122(prepared.replay)
    || child.sourceAuthority.ownerReceizId !== value.ownerReceizId) throw Error("wilds_resource_source_recovery_invalid");
  return { ...prepared, candidate, appendIndex: new Map(prepared.appendIndex), sourceAuthority: child.sourceAuthority };
}

function checkSession(authority: WildsResourceSourceAuthorV128, session: ReceizAuthoritySessionV124) {
  if (session.applicationId !== authority.grant.applicationId || session.audience !== authority.grant.applicationId || session.actorSubjectId !== authority.actorSubjectId
    || session.identityKeyId !== authority.keyFile.keyId || session.identityArtifactSha256 !== authority.grant.artifactDigest
    || (authority.replayGrant && (session.revocationHead !== authority.replayGrant.revocationHead
      || session.identityArtifactSha256 !== authority.replayGrant.artifactDigest
      || session.identityKeyId !== authority.replayGrant.keyId
      || session.applicationId !== authority.replayGrant.applicationId
      || canonicalizeReceizV122(session.grantedScopes) !== canonicalizeReceizV122(authority.replayGrant.grantedScopes)))
    || session.expiresAtKaiUPulse <= receizKaiNow().uPulse) throw Error("wilds_resource_source_authority_session_invalid");
}

/** Authenticated publication is always retried against the actual SDK. A local
 * retained success flag is never accepted as source publication evidence. */
export function createWildsResourceSourceClientV128(input: Readonly<{
  sdk: ReceizClient;
  authority: WildsResourceSourceAuthorV128;
  session: ReceizAuthoritySessionV124;
  recoveryStore: WildsResourceSourceRecoveryStoreV128;
  sealPreparedReplay?: ReturnType<typeof createReceizOfflineSealer>["sealPreparedReplay"];
  sealBuildReplay?: ReturnType<typeof createReceizOfflineSealer>["sealPreparedReplay"];
}>) {
  const pending = new Map<string, Promise<WildsResourceSourcePublishResultV128>>();
  const execute = async (request: Readonly<{ attemptId: string; page: WildsResourceSourcePageV128; beforeCommit?: (sourceArtifact: ReceizPortableSealedArtifactV124) => Promise<void> }>, renewed = false): Promise<WildsResourceSourcePublishResultV128> => {
    if (!/^[A-Za-z0-9:._-]{6,180}$/.test(request.attemptId)) throw Error("wilds_resource_source_attempt_invalid");
    await prepareReceizKai();
    checkSession(input.authority, input.session);
    const page = structuredClone(request.page), ownerReceizId = input.authority.ownerReceizId;
    const replayGrant = input.authority.replayGrant ?? input.authority.grant;
    const referencedBuild = /^material-(?:replay|use)-reference:/.test(request.attemptId);
    const sealPreparedReplay = input.sealPreparedReplay ?? (referencedBuild ? input.sealBuildReplay : undefined);
    // Witness caches are rebuilt/checkable, so only the exact semantic source
    // coordinates belong to this attempt's immutable request binding.
    const attemptId = renewed ? `grant:${replayGrant.authorityDigest}:${request.attemptId}` : request.attemptId;
    const requestDigest = await digestReceizCanonicalV122({ schema: "wildz.resource-source-request.v128", ownerReceizId, applicationId: input.authority.grant.applicationId,
      attemptId, domainId: page.domainId, registryDigest: page.registryDigest, reducerDigest: page.reducerDigest,
      genesisHead: page.genesisHead, appendId: page.appendId, event: page.event, namespace: page.namespace,
      namespaceName: page.namespaceName, namespaceHead: page.namespaceHead, predecessorArtifactSha256: page.predecessor?.artifact.artifactSha256 ?? null });
    let storageAttemptId = attemptId;
    let retained = await input.recoveryStore.read(ownerReceizId, storageAttemptId);
    if (retained && (retained.schema !== "wildz.resource-source-attempt.v128" || retained.ownerReceizId !== ownerReceizId
      || retained.attemptId !== attemptId || retained.requestDigest !== requestDigest)) return conflict();
    let prepared: Prepared | undefined;
    if (sealPreparedReplay && retained && !retained.localReplaySeal) {
      prepared = await revalidatePreparation(retained, page, input.authority.grant.applicationId);
      let needsCapturedSeal = !retained.sourceArtifact;
      if (retained.sourceArtifact) {
        const { verifyAndReadReceizDomainReplayProofObjectV124 } = await import("@receiz/sdk/offline");
        const prior = await verifyAndReadReceizDomainReplayProofObjectV124(retained.sourceArtifact);
        if (prior.artifact.payloadSha256 !== await sha256ReceizBytes(prepared.candidate.proofObject.payload.bytes)) return conflict();
        needsCapturedSeal = prior.artifactKaiPulse !== prepared.candidate.carrier.head.kai.pulse;
      }
      if (needsCapturedSeal) {
        // Keep the old signed attempt and any Seal. The same logical append
        // can only use a new capture after proving the old attempt could not be admitted.
        storageAttemptId = referencedBuild ? `local-kai:${requestDigest}:${attemptId}` : `local-kai:${requestDigest}`;
        retained = await input.recoveryStore.read(ownerReceizId, storageAttemptId);
        if (retained && (retained.schema !== "wildz.resource-source-attempt.v128" || retained.ownerReceizId !== ownerReceizId
          || retained.attemptId !== storageAttemptId || retained.requestDigest !== requestDigest
          || !retained.localReplaySeal || !retained.sourceArtifact)) return conflict();
        prepared = undefined;
      }
    }
    if (!retained) {
      let sourceArtifact: ReceizPortableSealedArtifactV124 | null = null;
      if (sealPreparedReplay) {
        let capturedPreparation: Prepared | undefined;
        const sealed = await sealPreparedReplay(async sealCapture => {
          const fresh = await prepareWildsResourceSourcePageV128({ authority: input.authority, page, sealCapture });
          capturedPreparation = fresh;
          return { ...fresh.candidate.proofObject.payload, filename: `wildz-resource-source-${requestDigest}.receizbundle` };
        });
        if (!capturedPreparation) throw Error("wilds_resource_source_preparation_missing");
        prepared = capturedPreparation;
        sourceArtifact = {
          schema: "receiz.sealed-artifact-bytes.v124",
          exactBytesB64u: receizBase64UrlEncode(sealed.artifactBytes),
          filename: sealed.filename,
          mimeType: sealed.mimeType,
          artifactSha256: await sha256ReceizBytes(sealed.artifactBytes),
          payloadSha256: await sha256ReceizBytes(prepared.candidate.proofObject.payload.bytes),
        };
        const { readReceizDomainReplaySegmentSourceV124 } = await import("@receiz/sdk/offline");
        const admitted = await readReceizDomainReplaySegmentSourceV124({ artifact: sourceArtifact,
          expected: { applicationId: input.authority.grant.applicationId, audience: input.session.audience },
          ...(page.predecessor ? { predecessorArtifact: page.predecessor.artifact } : {}),
        });
        if (admitted.head.headDigest !== prepared.candidate.carrier.head.headDigest
          || admitted.sourceAuthority.ownerReceizId !== ownerReceizId) throw Error("wilds_resource_source_seal_binding_invalid");
      } else {
        prepared = await prepareWildsResourceSourcePageV128({ authority: input.authority, page });
      }
      const reservation: SourceAttempt = { schema: "wildz.resource-source-attempt.v128", ownerReceizId,
        attemptId: storageAttemptId, requestDigest, idempotencyKey: `wildz:resource-source:${requestDigest}`,
        preparation: { ...prepared, appendIndex: [...prepared.appendIndex] },
        predecessorArtifact: page.predecessor?.artifact ?? null, sourceArtifact,
        ...(sourceArtifact ? { localReplaySeal: true } : {}) };
      retained = await input.recoveryStore.reserve(reservation);
      // Keep the preparation just reserved. A concurrent reservation can only
      // supply its own verified bytes.
      if (retained !== reservation) prepared = undefined;
    }
    prepared ??= await revalidatePreparation(retained, page, input.authority.grant.applicationId);
    try {
      if (!retained.sourceArtifact) {
        const sealed = await input.sdk.assets.createProofObject(prepared.candidate.proofObject, {
          idempotencyKey: retained.idempotencyKey, filename: `wildz-resource-source-${requestDigest}.receizbundle`,
        });
        const source = await transportReceizSealedArtifactV124(sealed);
        if (source.payloadSha256 !== await sha256ReceizBytes(prepared.candidate.proofObject.payload.bytes)) throw Error("wilds_resource_source_seal_binding_invalid");
        retained = await input.recoveryStore.retainSource(retained, source);
      }
      const sourceArtifact = retained.sourceArtifact!;
      // Gameplay reach/head fences are ephemeral. Recheck after asynchronous
      // proof preparation and durable Original retention, immediately before
      // the source CAS. They never become replay bytes or recovery authority.
      await request.beforeCommit?.(sourceArtifact);
      let publication;
      try {
        publication = await input.sdk.sources.publishSealedSourceV124({ applicationId: input.authority.grant.applicationId, authoritySessionHandle: input.session.authoritySessionHandle, sourceArtifact });
      } catch (cause) {
        // Ask Receiz to recover the exact original first. A new device grant
        // cannot first-publish a segment authored under the old grant. A
        // separately retained candidate carries the same event, append ID
        // and predecessor through the same native CAS.
        if (renewed || !referencedBuild
          || !(cause instanceof ReceizHttpError) || cause.status !== 503 || cause.message !== "SERVICE_CAPACITY_UNAVAILABLE") throw cause;
        const { sourceAuthority } = await revalidatePreparation(retained, page, input.authority.grant.applicationId);
        if (sourceAuthority.v123AuthorityDigest === replayGrant.authorityDigest
          || sourceAuthority.ownerReceizId !== ownerReceizId
          || sourceAuthority.v123KeyId !== input.authority.keyFile.keyId) throw cause;
        // A recreated device grant may admit a different operation subject
        // for the same owner key. Its live session authorizes only the new
        // candidate. The earlier sealed subject and proof remain intact.
        return execute(request, true);
      }
      if (publication.artifactSha256 !== sourceArtifact.artifactSha256 || publication.sourceKind !== "replay-segment"
        || !["published", "idempotent"].includes(publication.status)) throw Error("wilds_resource_source_publication_unconfirmed");
      return { status: "published", sourceArtifact, preparation: prepared, publication };
    } catch (cause) {
      return { status: "pending", attemptId: request.attemptId,
        message: cause instanceof Error ? cause.message : "wilds_resource_source_publication_pending", retryable: true };
    }
  };
  return {
    publish(request: Readonly<{ attemptId: string; page: WildsResourceSourcePageV128; beforeCommit?: (sourceArtifact: ReceizPortableSealedArtifactV124) => Promise<void> }>) {
      const running = pending.get(request.attemptId);
      // Separate requests still pass durable request conflict checks; serialize
      // this client rather than returning another request's apparent success.
      const operation = (running ? running.then(() => execute(request)) : execute(request));
      pending.set(request.attemptId, operation);
      void operation.finally(() => { if (pending.get(request.attemptId) === operation) pending.delete(request.attemptId); }).catch(() => {});
      return operation;
    },
  };
}

/** Session opening is a distinct signed ceremony. Reuse the approved scopes
 * and statement, while preserving the exchange's nonce as a consumed intent. */
export async function createWildsResourceSessionChallengeV129(input: Readonly<{
  keyFile: ReceizKeyFile;
  passphrase?: string;
  grant: Pick<ReceizProofAuthorityV123, "applicationId" | "artifactDigest" | "keyId" | "grantedScopes" | "nonce">;
  signedGrantChallenge: ReceizProofAuthorityChallengeV123;
}>) {
  const {grant, signedGrantChallenge: challenge} = input;
  if (grant.keyId !== input.keyFile.keyId || challenge.proof.keyId !== input.keyFile.keyId
    || challenge.audience !== grant.applicationId || challenge.nonce !== grant.nonce || !challenge.consent.approved)
    throw Error("wilds_resource_source_identity_mismatch");
  await prepareReceizKai();
  const created = createReceizProofAuthorityChallenge({applicationId: grant.applicationId,
    artifactDigest: grant.artifactDigest, scopes: grant.grantedScopes,
    consentStatementDigest: challenge.consent.statementDigest, ttlPulses: 60});
  const proof = await signReceizIdentityLoginProof({keyFile: input.keyFile, challengeB64Url: created.challengeB64Url,
    ...(input.passphrase === undefined ? {} : {passphrase: input.passphrase})});
  return {...created.challenge, proof};
}

/** A lawful non-value actor genesis. The production SDK verifies actual owner,
 * root seal, subject admission, public source and device grant before opening
 * the authority session. No subject ID is synthesized from a player handle. */
export async function openWildsResourceSourceAuthorityV128(input: Readonly<{
  sdk: ReceizClient;
  keyFile: ReceizKeyFile;
  passphrase?: string;
  grant: ReceizProofAuthorityV123;
  identityArtifact: Blob | ArrayBuffer | Uint8Array | string;
  signedGrantChallenge: ReceizProofAuthorityChallengeV123;
}>) {
  const username = input.keyFile.owner.username?.trim().toLowerCase();
  if (!username || input.grant.keyId !== input.keyFile.keyId || !input.grant.applicationId.trim()
    || input.signedGrantChallenge.audience !== input.grant.applicationId || input.signedGrantChallenge.nonce !== input.grant.nonce
    || input.signedGrantChallenge.proof.keyId !== input.keyFile.keyId) throw Error("wilds_resource_source_identity_mismatch");
  if (!WILDS_RESOURCE_SOURCE_WRITE_SCOPES_V128.every(scope => input.grant.grantedScopes.includes(scope))) throw Error("wilds_resource_source_write_authority_required");
  const bytes = typeof input.identityArtifact === "string" ? new TextEncoder().encode(input.identityArtifact)
    : input.identityArtifact instanceof Blob ? new Uint8Array(await input.identityArtifact.arrayBuffer())
      : new Uint8Array(input.identityArtifact);
  if (bytes.byteLength > 512 * 1024 || await sha256ReceizBytes(bytes) !== input.grant.artifactDigest) throw Error("wilds_resource_source_identity_artifact_binding_invalid");
  const identity = await readReceizIdentityArtifact(bytes);
  if (identity.crypto.privateKeyPkcs8B64u) throw Error("wilds_resource_source_identity_private_key_forbidden");
  if (identity.keyId !== input.keyFile.keyId || identity.alg !== input.keyFile.alg
    || identity.owner.uid !== input.keyFile.owner.uid || identity.owner.username?.trim().toLowerCase() !== username
    || identity.crypto.publicKeyRawB64u !== input.keyFile.crypto.publicKeyRawB64u) throw Error("wilds_resource_source_identity_artifact_binding_invalid");
  await prepareReceizKai();
  const challenge = input.signedGrantChallenge, now = receizKaiNow().pulse;
  const basis = proofAuthorityChallengeBasisV123({ challenge, applicationId: input.grant.applicationId, artifactDigest: input.grant.artifactDigest, scopes: input.grant.grantedScopes });
  if (!challenge.consent.approved || input.grant.issuedAtKai > now || input.grant.expiresAtKai <= now
    || challenge.issuedAtKai > now || challenge.expiresAtKai <= now
    || new TextDecoder().decode(receizBase64UrlDecode(challenge.proof.challengeB64Url)) !== canonicalizeReceizV122(basis)
    || !await verifyReceizIdentityLoginProof({ keyFile: identity, challengeB64Url: challenge.proof.challengeB64Url, signatureB64Url: challenge.proof.signatureB64Url })) throw Error("wilds_resource_source_identity_challenge_invalid");
  const ownerReceizId = `${username}.receiz.id`;
  const body = { schema: "wildz.resource-source-actor.v128", ownerReceizId, keyId: input.keyFile.keyId,
    identityArtifactDigest: input.grant.artifactDigest, value: "0", authority: "receiz-identity-artifact" };
  const portable = await prepareWildsPortableDocumentV128({ assetType: "proof_object", payload: { bytes: new TextEncoder().encode(canonicalizeReceizV122(body)), mimeType: "application/vnd.wildz.resource-source-actor.v128+json" },
    ownership: { ownerReceizId, custody: "current", proofRef: "genesis" }, provenance: { root: `profile:${username}`, appends: [] }, settlement: { state: "none" } });
  const sealedActor = await input.sdk.assets.createProofObject({ assetType: "proof_object", payload: { bytes: serializeReceizPortableAssetDocument(portable), mimeType: "application/vnd.receiz.portable-asset.v1+json" } },
    { idempotencyKey: `wildz:resource-actor:${input.grant.artifactDigest}`, filename: `wildz-resource-actor-${input.keyFile.keyId}.receizbundle` });
  const admitted = await input.sdk.subjects.admit({ proofObject: sealedActor.artifact, ownerReceizId,
    idempotencyKey: `wildz:resource-actor-admit:${sealedActor.artifactSha256}`, expectedAbsent: true });
  if (!admitted.ok) throw Error(`wilds_resource_source_actor_${admitted.code}`);
  const actorSubject = await input.sdk.subjects.state(admitted.subjectId);
  if (actorSubject.ownerReceizId !== ownerReceizId || actorSubject.admittedProofDigest !== sealedActor.artifactSha256) throw Error("wilds_resource_source_actor_binding_invalid");
  // The new carrier holds the exact admitted Subject State. Its own portable
  // ownership starts at genesis because this seal does not append ownership.
  const subjectCandidate = await prepareReceizSubjectSourceProofObjectCandidateV124({ subjectState: actorSubject, portable: {
    ownership: { ownerReceizId, custody: "current", proofRef: "genesis" },
    provenance: { root: `profile:${username}`, appends: [] }, settlement: { state: "none" },
  } });
  const sealedSubject = await input.sdk.assets.createProofObject(subjectCandidate.proofObject,
    { idempotencyKey: `wildz:resource-actor-source:${actorSubject.stateDigest}:${subjectCandidate.portableAssetDigest}`, filename: `wildz-resource-subject-${actorSubject.stateDigest}.receizbundle` });
  const subjectSourceArtifact = await transportReceizSealedArtifactV124(sealedSubject);
  await input.sdk.sources.publishSealedSourceV124({ applicationId: input.grant.applicationId, authoritySessionHandle: null, sourceArtifact: subjectSourceArtifact });
  const signedSessionChallenge = await createWildsResourceSessionChallengeV129(input);
  const session = await reopenWildsIssuedAuthoritySession(input.sdk.runtime, { applicationId: input.grant.applicationId, actorSubjectId: actorSubject.subjectId,
    subjectSourceArtifact, proofArtifact: input.identityArtifact, signedChallenge: signedSessionChallenge,
    requestedRails: [], requiredNamespaces: [], audience: input.grant.applicationId });
  // Receiz issues the session against the fresh signed challenge's grant.
  // The initial exchange bearer is still used for SDK transport.
  const { applicationId, keyId, artifactDigest, grantedScopes: scopes } = input.grant;
  const challengeBasis = proofAuthorityChallengeBasisV123({ challenge: signedSessionChallenge, applicationId, artifactDigest, scopes });
  const { responseBasis, authorityDigest } = await deriveReceizV123ProofAuthorityGrant({
    applicationId, keyId, artifactDigest, scopes, challenge: challengeBasis,
  });
  const author = { grant: input.grant, replayGrant: { ...responseBasis, authorityDigest }, keyFile: input.keyFile,
    ...(input.passphrase === undefined ? {} : { passphrase: input.passphrase }), ownerReceizId,
    actorSubjectId: actorSubject.subjectId, actorSubjectHead: actorSubject.head } satisfies WildsResourceSourceAuthorV128;
  checkSession(author, session);
  return { session, subjectSourceArtifact, author };
}
