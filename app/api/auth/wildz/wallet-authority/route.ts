import { walletAuthorizationFailureCode, walletConfigurationMissing } from "@/features/play/wallet/wilds-wallet-authorization-error";
import { NextRequest, NextResponse } from "next/server";
import { prepareReceizKai, validateReceizProofAuthorityV123, sha256ReceizBytes } from "@receiz/sdk";
import { createReceizCommerceAdapter, receizCommerceAdapter } from "@/lib/receiz/adapter";
import { loadReceizConnectProfile } from "@/lib/receiz/connect-profile";
import { receizHttpFailureCode } from "@/lib/receiz/receiz-http-failure";
import { receizOAuthSecret } from "@/lib/receiz/oauth-state";
import { WILDZ_RECEIZ_SESSION_SCOPE } from "@/lib/receiz/wildz-auth-url";
import {
  WILDZ_PROOF_SESSION_COOKIE,
  createWildzReceizIdProofSession,
  packWildzProofSession,
  readWildzProofSessionCookie,
  retainWildzVaultCardAdmission,
  wildzProofSessionCookieOptions
} from "@/lib/receiz/wildz-proof-session";
import {
  completeWildsWalletIdentityAuthority,
  STUDIO_FUNDING_TICKET, walletTicketCookieOptions as cookieOptions,
  issueWildsWalletIdentityAuthorityChallenge,
  wildsWalletIdentitySessionForChallenge
} from "@/lib/receiz/wilds-wallet-identity-authority";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function registeredApplicationId() {
  const id = process.env.RECEIZ_CLIENT_ID?.trim();
  if (!id) throw new Error("receiz_wallet_application_required");
  return id;
}

function walletStateSecret() {
  try {
    return receizOAuthSecret();
  } catch {
    throw new Error("receiz_wallet_state_secret_required");
  }
}

function authorityPurpose(request: NextRequest) {
  const purpose = request.nextUrl.searchParams.get("purpose");
  if (purpose !== null && purpose !== "artifact-claim" && purpose !== "market-funding") throw new Error("receiz_wallet_identity_authority_invalid");
  return purpose === "market-funding" ? "market-funding" as const : purpose === "artifact-claim" ? "artifact-claim" as const : "wallet-read" as const;
}
function ticketCookie(request: NextRequest) {
  if (authorityPurpose(request) === "market-funding" && request.method === "POST" && request.nextUrl.searchParams.get("studio") === "1") return STUDIO_FUNDING_TICKET;
  return authorityPurpose(request) === "market-funding" ? "wildz_market_funding_authority_ticket" : authorityPurpose(request) === "artifact-claim" ? "wildz_artifact_claim_authority_ticket" : "wildz_wallet_authority_ticket";
}

function proofSession(request: NextRequest) {
  try {
    const session = readWildzProofSessionCookie(request);
    if (session.authority !== "identity-key") return undefined;
    return { keyId: session.keyId, actorId: session.actorId, profileHandle: session.profileHandle };
  } catch {
    return undefined;
  }
}

function edgeIdentity(request: NextRequest) {
  const session = proofSession(request);
  return wildsWalletIdentitySessionForChallenge(session, request.nextUrl.searchParams.get("keyId"));
}

function failure(cause: unknown) {
  const code = walletAuthorizationFailureCode({ error: receizHttpFailureCode(cause)
    ?? (cause instanceof Error ? cause.message : "receiz_wallet_identity_authority_failed") });
  console.warn("wildz_wallet_authority_rejected", { code });
  const status = walletConfigurationMissing(code) ? 503 : /required/.test(code) ? 401 : /binding|profile|token/.test(code) ? 403 : 400;
  return NextResponse.json({ error: code }, { status, headers: { "cache-control": "no-store" } });
}

export async function GET(request: NextRequest) {
  try {
    const applicationId = registeredApplicationId();
    const secret = walletStateSecret();
    await prepareReceizKai();
    const issued = issueWildsWalletIdentityAuthorityChallenge({
      applicationId,
      purpose: authorityPurpose(request),
      session: edgeIdentity(request),
      artifactDigest: request.nextUrl.searchParams.get("artifactDigest") ?? ""
    }, secret);
    const response = NextResponse.json(issued.challenge, { headers: { "cache-control": "no-store" } });
    response.cookies.set(ticketCookie(request), issued.ticket, cookieOptions());
    return response;
  } catch (cause) {
    return failure(cause);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ticket = request.cookies.get(ticketCookie(request))?.value;
    if (!ticket) throw new Error("receiz_wallet_identity_authority_ticket_required");
    const admitted = await completeWildsWalletIdentityAuthority({
      session: proofSession(request),
      ticket,
      purpose: authorityPurpose(request),
      body: await request.json()
    }, {
      secret: walletStateSecret(),
      applicationId: registeredApplicationId(),
      exchange: (input) => receizCommerceAdapter.exchangeProofAuthorityV123(input),
      validate: validateReceizProofAuthorityV123,
      loadProfile: loadReceizConnectProfile,
      introspect: (accessToken) => createReceizCommerceAdapter({ accessToken }).introspectAccessToken(),
      artifactDigest: async (artifact) => sha256ReceizBytes(new TextEncoder().encode(artifact))
    });
    const response = NextResponse.json({ status: "connected", scopes: admitted.grantedScopes }, { headers: { "cache-control": "no-store" } });
    const accessMaxAge = Math.max(1, Math.min(120, admitted.expiresIn));
    const sessionCookie = { httpOnly: true, maxAge: accessMaxAge, path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" };
    response.cookies.set("receiz_access_token", admitted.accessToken, sessionCookie);
    response.cookies.set("receiz_session_scope", WILDZ_RECEIZ_SESSION_SCOPE, sessionCookie);
    response.cookies.set("receiz_granted_scopes", admitted.grantedScopes.join(" "), sessionCookie);
    let establishedSession = createWildzReceizIdProofSession({
      keyId: admitted.keyId,
      username: admitted.profileHandle,
      displayName: null
    });
    try {
      establishedSession = retainWildzVaultCardAdmission(establishedSession, readWildzProofSessionCookie(request));
    } catch {
      // A new account cannot inherit another account's verified vault record.
    }
    response.cookies.set(WILDZ_PROOF_SESSION_COOKIE, packWildzProofSession(establishedSession), wildzProofSessionCookieOptions());
    response.cookies.set(ticketCookie(request), "", { ...cookieOptions(0), maxAge: 0 });
    return response;
  } catch (cause) {
    return failure(cause);
  }
}
