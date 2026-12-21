import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  createReceizProofAuthorityChallenge,
  type ReceizProofAuthorityChallengeV123,
  type ReceizProofAuthorityV123
} from "@receiz/sdk";
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import {
  hasExactWildsIdentityAuthorityScopes,
  wildsIdentityAuthorityScopes,
  type WildsIdentityAuthorityPurpose,
  WILDS_WALLET_AUTHORITY_WINDOW_PULSES,
} from "./wilds-wallet-authority-scopes";
import { WILDZ_RECEIZ_APPLICATION_ID } from "./wildz-application";

const APPLICATION_ID = WILDZ_RECEIZ_APPLICATION_ID;
const TICKET_PURPOSE = "receiz.wildz.wallet_read_authority.v1";
const TICKET_VERSION = "v1";
// A pricing preview must never overwrite an in-flight Market authorization.
export const STUDIO_FUNDING_TICKET = "wildz_studio_funding_authority_ticket";
export function walletTicketCookieOptions(maxAge = 180) {
  return { httpOnly: true, maxAge, path: "/api/auth/wildz/wallet-authority", sameSite: "strict" as const, secure: process.env.NODE_ENV === "production" };
}

export type WildsWalletIdentitySession = Readonly<{
  keyId: string;
  actorId?: string;
  profileHandle?: string;
}>;

export function wildsWalletIdentitySessionForChallenge(
  session: WildsWalletIdentitySession | undefined,
  requestedKeyId: string | null
): WildsWalletIdentitySession {
  if (requestedKeyId === null) {
    if (session) return session;
    throw new Error("receiz_wallet_identity_authority_required");
  }
  if (!/^[a-f0-9]{64}$/.test(requestedKeyId)) {
    throw new Error("receiz_wallet_identity_authority_required");
  }
  // A fresh exact Receiz ID source may replace a stale server projection.
  // Carry the old actor/profile binding only when it names the same key.
  return session?.keyId === requestedKeyId ? session : Object.freeze({ keyId: requestedKeyId });
}

type WalletAuthorityTicket = Readonly<{
  purpose?: WildsIdentityAuthorityPurpose;
  applicationId: string;
  keyId: string;
  actorId?: string;
  profileHandle?: string;
  artifactDigest: string;
  nonce: string;
  issuedAtKai: number;
  expiresAtKai: number;
  statementDigest: string;
}>;

function encryptionKey(secret: string) {
  return createHash("sha256").update(`${TICKET_PURPOSE}\0`).update(secret).digest();
}

function packTicket(payload: WalletAuthorityTicket, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  cipher.setAAD(Buffer.from(TICKET_PURPOSE));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return [TICKET_VERSION, iv.toString("base64url"), ciphertext.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

function unpackTicket(token: string, secret: string): WalletAuthorityTicket {
  try {
    const [version, encodedIv, encodedCiphertext, encodedTag, ...extra] = token.split(".");
    if (version !== TICKET_VERSION || !encodedIv || !encodedCiphertext || !encodedTag || extra.length) throw new Error("shape");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), Buffer.from(encodedIv, "base64url"));
    decipher.setAAD(Buffer.from(TICKET_PURPOSE));
    decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
    return JSON.parse(Buffer.concat([
      decipher.update(Buffer.from(encodedCiphertext, "base64url")),
      decipher.final()
    ]).toString("utf8")) as WalletAuthorityTicket;
  } catch {
    throw new Error("receiz_wallet_identity_authority_ticket_invalid");
  }
}

function exactRecord(value: unknown, allowed: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("receiz_wallet_identity_authority_invalid");
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !allowed.includes(key))) throw new Error("receiz_wallet_identity_authority_invalid");
  return record;
}

function sha256Text(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function issueWildsWalletIdentityAuthorityChallenge(input: Readonly<{
  session: WildsWalletIdentitySession;
  artifactDigest: string;
  purpose?: WildsIdentityAuthorityPurpose;
  applicationId?: string;
}>, secret: string) {
  const applicationId = input.applicationId ?? APPLICATION_ID;
  if (!/^[A-Za-z0-9:._-]{1,128}$/.test(applicationId)) throw new Error("receiz_wallet_application_invalid");
  const purpose = input.purpose ?? "wallet-read";
  const requestedScopes = wildsIdentityAuthorityScopes(purpose);
  const hasCompleteSessionBinding = Boolean(input.session.actorId && input.session.profileHandle);
  if (!/^[a-f0-9]{64}$/.test(input.session.keyId)
    || Boolean(input.session.actorId) !== Boolean(input.session.profileHandle)
    || !/^[a-f0-9]{64}$/.test(input.artifactDigest)) {
    throw new Error("receiz_wallet_identity_authority_challenge_invalid");
  }
  const statementDigest = sha256Text(purpose === "market-funding" ? "Wildz may create and check a hosted card checkout funding this Receiz ID's own wallet for 60 Kai pulses. Paying a Market seller requires a separate exact purchase approval and fresh edge signature. Card funding grants no asset custody." : purpose === "artifact-claim" ? "Claim the selected complete bearer artifact into this Receiz ID through native Record and Seal, preserving all prior history, and publish its ownership projection. Authority expires after 60 Kai pulses." : "Wildz may identify this Receiz ID and refresh its wallet projection for 60 Kai pulses. Moving value requires a fresh exact edge signature from this Receiz ID.");
  const created = createReceizProofAuthorityChallenge({
    applicationId,
    artifactDigest: input.artifactDigest,
    scopes: requestedScopes,
    consentStatementDigest: statementDigest,
    ttlPulses: WILDS_WALLET_AUTHORITY_WINDOW_PULSES
  });
  const unsigned = created.challenge;
  const ticket = packTicket({
    applicationId,
    purpose,
    keyId: input.session.keyId,
    ...(hasCompleteSessionBinding ? { actorId: input.session.actorId, profileHandle: input.session.profileHandle } : {}),
    artifactDigest: input.artifactDigest,
    nonce: unsigned.nonce,
    issuedAtKai: unsigned.issuedAtKai,
    expiresAtKai: unsigned.expiresAtKai,
    statementDigest
  }, secret);
  return Object.freeze({
    challenge: Object.freeze({ applicationId, scopes: requestedScopes, keyId: input.session.keyId, unsigned }),
    ticket
  });
}

type CompletionDependencies = Readonly<{
  secret: string;
  applicationId?: string;
  exchange(input: Readonly<{ artifact: string; challenge: ReceizProofAuthorityChallengeV123; applicationId: string; scopes: readonly string[] }>): Promise<unknown>;
  validate(value: unknown): Promise<ReceizProofAuthorityV123>;
  loadProfile(accessToken: string): Promise<{ id: string; handle: string } | null>;
  introspect(accessToken: string): Promise<unknown>;
  artifactDigest(artifact: string): Promise<string>;
}>;

export async function completeWildsWalletIdentityAuthority(input: Readonly<{
  session?: WildsWalletIdentitySession;
  ticket: string;
  purpose?: WildsIdentityAuthorityPurpose;
  body: unknown;
}>, dependencies: CompletionDependencies) {
  const applicationId = dependencies.applicationId ?? APPLICATION_ID;
  const ticket = unpackTicket(input.ticket, dependencies.secret);
  const purpose = input.purpose ?? "wallet-read";
  const requestedScopes = wildsIdentityAuthorityScopes(purpose);
  if ((ticket.purpose ?? "wallet-read") !== purpose) throw new Error("receiz_wallet_identity_authority_binding_invalid");
  const ticketCarriesSessionBinding = Boolean(ticket.actorId || ticket.profileHandle);
  if (ticket.applicationId !== applicationId
    || Boolean(ticket.actorId) !== Boolean(ticket.profileHandle)
    || (ticketCarriesSessionBinding && (!input.session
      || ticket.keyId !== input.session.keyId
      || ticket.actorId !== input.session.actorId
      || !ticket.profileHandle || !input.session.profileHandle
      || !sameWildzPlayerCoordinate(ticket.profileHandle, input.session.profileHandle)))) {
    throw new Error("receiz_wallet_identity_authority_binding_invalid");
  }
  const body = exactRecord(input.body, ["artifact", "challenge"]);
  if (typeof body.artifact !== "string" || !body.artifact) throw new Error("receiz_wallet_identity_authority_invalid");
  const challenge = exactRecord(body.challenge, ["schema", "audience", "nonce", "issuedAtKai", "expiresAtKai", "consent", "proof"]);
  const consent = exactRecord(challenge.consent, ["approved", "statementDigest"]);
  if (challenge.schema !== "receiz.identity.proof-authority-challenge.v123" || challenge.audience !== applicationId
    || challenge.nonce !== ticket.nonce || challenge.issuedAtKai !== ticket.issuedAtKai || challenge.expiresAtKai !== ticket.expiresAtKai
    || consent.approved !== true || consent.statementDigest !== ticket.statementDigest || !challenge.proof) {
    throw new Error("receiz_wallet_identity_authority_challenge_invalid");
  }
  const artifactDigest = await dependencies.artifactDigest(body.artifact);
  if (artifactDigest !== ticket.artifactDigest) throw new Error("receiz_wallet_identity_authority_binding_invalid");
  const authority = await dependencies.validate(await dependencies.exchange({
    artifact: body.artifact,
    challenge: body.challenge as ReceizProofAuthorityChallengeV123,
    applicationId,
    scopes: requestedScopes
  }));
  if (authority.applicationId !== applicationId || authority.keyId !== ticket.keyId
    || authority.artifactDigest !== artifactDigest || authority.nonce !== ticket.nonce
    || authority.issuedAtKai !== ticket.issuedAtKai || authority.expiresAtKai !== ticket.expiresAtKai
    || !Number.isSafeInteger(authority.expiresIn) || authority.expiresIn < 1 || authority.expiresIn > 600
    || !hasExactWildsIdentityAuthorityScopes(authority.grantedScopes, purpose)) {
    throw new Error("receiz_wallet_identity_authority_response_invalid");
  }
  const [profile, introspectionValue] = await Promise.all([
    dependencies.loadProfile(authority.accessToken), dependencies.introspect(authority.accessToken)
  ]);
  const coordinate = profile?.handle ? parseWildzPlayerCoordinate(profile.handle) : null;
  if (!profile?.id || !coordinate || (ticket.profileHandle && !sameWildzPlayerCoordinate(coordinate.profileHandle, ticket.profileHandle))) {
    throw new Error("receiz_wallet_identity_authority_profile_invalid");
  }
  if (!introspectionValue || typeof introspectionValue !== "object" || Array.isArray(introspectionValue)) {
    throw new Error("receiz_wallet_identity_authority_token_invalid");
  }
  const introspection = introspectionValue as Record<string, unknown>;
  const scopes = typeof introspection.scope === "string" ? introspection.scope.split(/\s+/) : [];
  if (introspection.active !== true || introspection.sub !== profile.id || !requestedScopes.every(scope => scopes.includes(scope))) {
    throw new Error("receiz_wallet_identity_authority_token_invalid");
  }
  return Object.freeze({
    accessToken: authority.accessToken,
    expiresIn: authority.expiresIn,
    grantedScopes: requestedScopes,
    keyId: authority.keyId,
    actorId: coordinate.actorId,
    profileHandle: coordinate.profileHandle
  });
}
