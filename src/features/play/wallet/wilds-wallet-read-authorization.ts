"use client";

import {
  canonicalizeReceizV122,
  proofAuthorityChallengeBasisV123,
  receizBase64UrlEncode,
  signReceizIdentityLoginProof,
  type ReceizIdentityLoginProof
} from "@receiz/sdk";
import { connectWildzProofSession, defaultIdentityRepository } from "@/lib/receiz/wildz-identity-adapter";
import { hasExactWildsIdentityAuthorityScopes, type WildsIdentityAuthorityPurpose } from "@/lib/receiz/wilds-wallet-authority-scopes";
import { wildzRemoteSessionMatchesIdentity } from "@/lib/receiz/wildz-session-bridge";
import { readWildzIdentityForSigning } from "@/lib/receiz/wildz-identity-signing-read";
import { createWildzIdentityAuthorizationArtifact, heldWildzAuthorizationDigest } from "@/lib/receiz/wildz-identity-authorization-artifact";
export { projectWildsWalletSourceAuthority } from "./wilds-wallet-source-client";

import { walletAuthorizationFailureCode, WildsWalletAuthorizationError } from "./wilds-wallet-authorization-error";
import { createWildsWalletReadAuthorizationCoordinator } from "./wilds-wallet-read-authorization-coordinator";

const coordinateReadAuthorization = createWildsWalletReadAuthorizationCoordinator();

type ChallengeEnvelope = Readonly<{
  applicationId: string;
  scopes: readonly string[];
  keyId: string;
  unsigned: Parameters<typeof proofAuthorityChallengeBasisV123>[0]["challenge"];
}>;

type ReadAuthorizationDependencies = Readonly<{
  heldDigest?(keyId: string): Promise<string | undefined>;
  loadIdentity(keyId: string, purpose: WildsIdentityAuthorityPurpose): Promise<Readonly<{
    artifact: string;
    artifactDigest: string;
    keyId: string;
    sign(challengeB64Url: string): Promise<ReceizIdentityLoginProof>;
  }>>;
  request(path: string, body?: unknown): Promise<Readonly<{ ok: boolean; value: unknown }>>;
  reconnect?(keyId: string): Promise<boolean>;
  challengeText(basis: ReturnType<typeof proofAuthorityChallengeBasisV123>): string;
}>;

// Chat and wallet can lose the same signed session on resume. Share only
// the in-flight reconnect. A wallet ticket remains scoped to its own purpose.
const coordinateReconnect = createWildsWalletReadAuthorizationCoordinator();
export async function reconnectWildzIdentity(keyId: string, actorId?: string) {
  const active = await defaultIdentityRepository.active();
  if (!active || active.keyId !== keyId || active.localAuthority !== "verified"
    || (actorId !== undefined && active.actorId !== actorId)) return false;
  return coordinateReconnect(JSON.stringify([keyId, active.actorId]), async () => {
    const remote = await connectWildzProofSession(active, { forceRemote: true });
    const current = await defaultIdentityRepository.active();
    return current?.keyId === keyId && current.actorId === active.actorId && current.localAuthority === "verified"
      && remote.status === "connected" && wildzRemoteSessionMatchesIdentity(active, remote);
  });
}

const DEFAULT_DEPENDENCIES: ReadAuthorizationDependencies = {
  heldDigest: heldWildzAuthorizationDigest,
  loadIdentity: async (keyId, purpose) => {
    const keyFile = await readWildzIdentityForSigning(keyId, undefined, {cardFunding:purpose==="market-funding"});
    const transport = await createWildzIdentityAuthorizationArtifact(keyFile);
    return {
      ...transport,
      keyId: keyFile.keyId,
      sign: async (challengeB64Url) => signReceizIdentityLoginProof({ keyFile, challengeB64Url })
    };
  },
  async request(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      signal: AbortSignal.timeout(10_000),
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { ok: response.ok, value: await response.json().catch(() => null) };
  },
  reconnect: reconnectWildzIdentity,
  challengeText: canonicalizeReceizV122
};

function challengeEnvelope(value: unknown): ChallengeEnvelope | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ChallengeEnvelope>;
  return typeof candidate.applicationId === "string" && typeof candidate.keyId === "string"
    && Array.isArray(candidate.scopes) && candidate.unsigned && typeof candidate.unsigned === "object"
    ? candidate as ChallengeEnvelope : null;
}

export function authorizeWildsWalletReadWithIdentity(keyId: string, dependencies: ReadAuthorizationDependencies = DEFAULT_DEPENDENCIES, purpose: WildsIdentityAuthorityPurpose = "wallet-read", studioChallenge?: unknown) {
  const authorize = () => completeWildsWalletReadAuthorization(keyId, dependencies, purpose, studioChallenge);
  return dependencies === DEFAULT_DEPENDENCIES
    ? coordinateReadAuthorization(JSON.stringify([keyId, purpose]), authorize)
    : authorize();
}

async function completeWildsWalletReadAuthorization(keyId: string, dependencies: ReadAuthorizationDependencies, purpose: WildsIdentityAuthorityPurpose, studioChallenge?: unknown) {
  const purposeQuery = purpose === "wallet-read" ? "" : `&purpose=${purpose}`;
  const completionPath = `/api/auth/wildz/wallet-authority${purpose === "wallet-read" ? "" : `?purpose=${purpose}`}`;
  // A held digest can request a challenge, never authorize it. During a
  // transport outage a failed retry needs no worker or identity decryption.
  const held = purpose === "wallet-read" ? await dependencies.heldDigest?.(keyId) : undefined;
  let signer: Awaited<ReturnType<ReadAuthorizationDependencies["loadIdentity"]>> | undefined;
  if (!held) {
    signer = await dependencies.loadIdentity(keyId, purpose);
    if (signer.keyId !== keyId) return false;
  }
  const attempt = async (mayReconnect: boolean, prepared?: ChallengeEnvelope | null, freshTicket = true): Promise<boolean> => {
    const requested = signer?.artifactDigest ?? held;
    if (!requested) return false;
    const issued = prepared ? {ok:true,value:prepared} : await dependencies.request(`/api/auth/wildz/wallet-authority?keyId=${encodeURIComponent(keyId)}&artifactDigest=${requested}${purposeQuery}`);
    if (!issued.ok) throw new WildsWalletAuthorizationError(walletAuthorizationFailureCode(issued.value));
    const envelope = issued.ok ? challengeEnvelope(issued.value) : null;
    if (!envelope || envelope.keyId !== keyId || !envelope.applicationId || envelope.unsigned.audience !== envelope.applicationId
      || !hasExactWildsIdentityAuthorityScopes(envelope.scopes, purpose)) return false;
    const identity = signer ??= await dependencies.loadIdentity(keyId, purpose);
    if (identity.keyId !== keyId) return false;
    // A changed artifact requires its own ticket before any signing.
    if (identity.artifactDigest !== requested) return attempt(mayReconnect, null, freshTicket);
    const basis = proofAuthorityChallengeBasisV123({
      challenge: envelope.unsigned,
      applicationId: envelope.applicationId,
      artifactDigest: identity.artifactDigest,
      scopes: envelope.scopes
    });
    const challengeB64Url = receizBase64UrlEncode(new TextEncoder().encode(dependencies.challengeText(basis)));
    const proof = await identity.sign(challengeB64Url);
    const completed = await dependencies.request(prepared ? completionPath+"&studio=1" : completionPath, {
      artifact: identity.artifact,
      challenge: { ...envelope.unsigned, proof }
    });
    if (!completed.ok) {
      const code = walletAuthorizationFailureCode(completed.value);
      // Another preview may have replaced the short-lived ticket. Only
      // refresh the unsigned challenge, never retry a checkout or debit.
      if (freshTicket && (code === "receiz_wallet_identity_authority_ticket_required" || code === "CHALLENGE_EXPIRED"
        || (prepared && code === "receiz_wallet_identity_authority_challenge_invalid")))
        return attempt(mayReconnect, null, false);
      if (code === "IDENTITY_NOT_BOUND" && mayReconnect && dependencies.reconnect
        && await dependencies.reconnect(keyId)) return attempt(false, null, false);
      throw new WildsWalletAuthorizationError(code);
    }
    const value = completed.value as { status?: unknown; scopes?: unknown } | null;
    return completed.ok && value?.status === "connected" && Array.isArray(value.scopes)
      && hasExactWildsIdentityAuthorityScopes(value.scopes, purpose);
  };
  return attempt(true, purpose==="market-funding" ? challengeEnvelope(studioChallenge) : null);
}
