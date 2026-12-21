import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { receizKaiNow } from "@receiz/sdk";
import {
  completeWildsWalletIdentityAuthority,
  issueWildsWalletIdentityAuthorityChallenge,
  wildsWalletIdentitySessionForChallenge
} from "../src/lib/receiz/wilds-wallet-identity-authority";
import { authorizeWildsWalletReadWithIdentity } from "../src/features/play/wallet/wilds-wallet-read-authorization";
import { authorizeWildsWalletTransferWithIdentity } from "../src/features/play/wallet/wilds-wallet-transfer-authorization";
import { createReceizCommerceAdapter, receizOAuthClientAuthorization } from "../src/lib/receiz/adapter";

await prepareTestKai();

const H = {
  artifact: "a".repeat(64),
  authority: "b".repeat(64),
  key: "c".repeat(64),
  revocation: "d".repeat(64)
};

describe("Receiz ID wallet read authority", () => {
  it("separates explicit Market wallet funding from ordinary wallet reads using the same held identity", () => {
    const input={session:{keyId:H.key,actorId:"explorer",profileHandle:"explorer.receiz.id"},artifactDigest:H.artifact};
    const read=issueWildsWalletIdentityAuthorityChallenge(input,"s".repeat(32));
    const funding=issueWildsWalletIdentityAuthorityChallenge({...input,purpose:"market-funding"},"s".repeat(32));
    assert.deepEqual(funding.challenge.scopes,["openid","profile","receiz:payments.create","receiz:payments.read","receiz:wallet.read"]);
    assert.equal(funding.challenge.keyId,read.challenge.keyId);
    assert.notEqual(funding.challenge.unsigned.consent.statementDigest,read.challenge.unsigned.consent.statementDigest);
  });
  const readAuthorityScopes = ["openid", "profile", "receiz:wallet.read"];

  it("authenticates token introspection with the configured OAuth client", () => {
    assert.equal(receizOAuthClientAuthorization({
      RECEIZ_CLIENT_ID: "wildz",
      RECEIZ_CLIENT_SECRET: "full-v124-capability"
    }), `Basic ${Buffer.from("wildz:full-v124-capability").toString("base64")}`);
    assert.equal(receizOAuthClientAuthorization({ RECEIZ_CLIENT_ID: "wildz" }), undefined);
  });

  it("keeps client authentication separate from the bearer being introspected", async () => {
    const previousId = process.env.RECEIZ_CLIENT_ID;
    const previousSecret = process.env.RECEIZ_CLIENT_SECRET;
    process.env.RECEIZ_CLIENT_ID = "wildz";
    process.env.RECEIZ_CLIENT_SECRET = "full-v124-capability";
    const requests: Array<{ authorization: string | null; body: string }> = [];
    try {
      const adapter = createReceizCommerceAdapter({
        accessToken: "edge-issued-user-bearer",
        baseUrl: "https://receiz.test",
        fetchImpl: async (_url, init) => {
          const headers = new Headers(init?.headers);
          requests.push({ authorization: headers.get("authorization"), body: String(init?.body ?? "") });
          return new Response(JSON.stringify({ active: true }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }
      });
      await adapter.introspectAccessToken();
    } finally {
      if (previousId === undefined) delete process.env.RECEIZ_CLIENT_ID;
      else process.env.RECEIZ_CLIENT_ID = previousId;
      if (previousSecret === undefined) delete process.env.RECEIZ_CLIENT_SECRET;
      else process.env.RECEIZ_CLIENT_SECRET = previousSecret;
    }
    assert.equal(requests[0]?.authorization, `Basic ${Buffer.from("wildz:full-v124-capability").toString("base64")}`);
    assert.equal(new URLSearchParams(requests[0]?.body).get("token"), "edge-issued-user-bearer");
  });

  it("issues the exact wallet-read and identity-binding scopes bound to the active Receiz ID", () => {
    const before = receizKaiNow().pulse;
    const issued = issueWildsWalletIdentityAuthorityChallenge({
      session: { keyId: H.key, actorId: "explorer", profileHandle: "explorer.receiz.id" },
      artifactDigest: H.artifact
    }, "s".repeat(32));
    const after = receizKaiNow().pulse;
    assert.deepEqual(issued.challenge.scopes, readAuthorityScopes);
    assert.equal(issued.challenge.applicationId, "wildz");
    assert.equal(issued.challenge.keyId, H.key);
    assert.equal(issued.challenge.unsigned.consent.approved, true);
    assert.ok(issued.challenge.unsigned.issuedAtKai >= before && issued.challenge.unsigned.issuedAtKai <= after);
    assert.equal(issued.challenge.unsigned.expiresAtKai, issued.challenge.unsigned.issuedAtKai + 60);
    assert.match(issued.challenge.unsigned.nonce, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(issued.ticket.length > 40);
  });

  it("exchanges the signed identity proof into an exact short-lived read bearer", async () => {
    const secret = "s".repeat(32);
    const session = { keyId: H.key, actorId: "explorer", profileHandle: "explorer.receiz.id" };
    const issued = issueWildsWalletIdentityAuthorityChallenge({ session, artifactDigest: H.artifact }, secret);
    const authority = {
      schema: "receiz.identity.proof-authority.v123" as const,
      applicationId: "wildz",
      keyId: H.key,
      artifactDigest: H.artifact,
      grantedScopes: readAuthorityScopes,
      issuedAtKai: issued.challenge.unsigned.issuedAtKai,
      expiresAtKai: issued.challenge.unsigned.expiresAtKai,
      nonce: issued.challenge.unsigned.nonce,
      revocationHead: H.revocation,
      tokenType: "Bearer" as const,
      expiresIn: 120,
      refreshable: false as const,
      authority: { grantIsIdentityAuthority: false as const, strongerTruth: "receiz-identity-artifact" as const },
      authorityDigest: H.authority,
      accessToken: "opaque-read-bearer"
    };
    let exchangedScopes: readonly string[] = [];
    const admitted = await completeWildsWalletIdentityAuthority({
      session,
      ticket: issued.ticket,
      body: { artifact: "identity-artifact", challenge: { ...issued.challenge.unsigned, proof: { schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url: "challenge", signatureB64Url: "signature" } } }
    }, {
      secret,
      exchange: async (input) => { exchangedScopes = input.scopes; return authority; },
      validate: async () => authority,
      loadProfile: async () => ({ id: "owner-1", handle: "explorer" }),
      introspect: async () => ({ active: true, sub: "owner-1", scope: readAuthorityScopes.join(" ") }),
      artifactDigest: async () => H.artifact
    });
    assert.deepEqual(admitted, {
      accessToken: "opaque-read-bearer",
      expiresIn: 120,
      grantedScopes: readAuthorityScopes,
      keyId: H.key,
      actorId: "explorer",
      profileHandle: "explorer.receiz.id"
    });
    assert.deepEqual(exchangedScopes, readAuthorityScopes);
  });

  it("keeps the browser exchange in-game and publishes no bearer", async () => {
    const requests: Array<{ path: string; body?: unknown }> = [];
    const result = await authorizeWildsWalletReadWithIdentity("c".repeat(64), {
      loadIdentity: async () => ({
        artifact: "identity-artifact",
        artifactDigest: H.artifact,
        keyId: H.key,
        sign: async () => ({ schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url: "challenge", signatureB64Url: "signature" })
      }),
      request: async (path, body) => {
        requests.push({ path, body });
        if (!body) return { ok: true, value: { applicationId: "wildz", scopes: readAuthorityScopes, keyId: H.key, unsigned: { schema: "receiz.identity.proof-authority-challenge.v123", audience: "wildz", nonce: "wallet-read-nonce-00000001", issuedAtKai: 13_731_001, expiresAtKai: 13_731_061, consent: { approved: true, statementDigest: H.authority } } } };
        return { ok: true, value: { status: "connected", scopes: readAuthorityScopes } };
      },
      challengeText: () => "canonical-challenge"
    });
    assert.equal(result, true);
    assert.equal(requests.length, 2);
    assert.equal(requests[0]?.path, `/api/auth/wildz/wallet-authority?keyId=${H.key}&artifactDigest=${H.artifact}`);
    assert.doesNotMatch(JSON.stringify(requests), /opaque-read-bearer|accessToken/);
  });

  it("lets the edge Receiz ID establish wallet authority before a remote proof session exists", async () => {
    const secret = "s".repeat(32);
    const issued = issueWildsWalletIdentityAuthorityChallenge({
      session: { keyId: H.key },
      artifactDigest: H.artifact
    }, secret);
    const authority = {
      schema: "receiz.identity.proof-authority.v123" as const,
      applicationId: "wildz",
      keyId: H.key,
      artifactDigest: H.artifact,
      grantedScopes: readAuthorityScopes,
      issuedAtKai: issued.challenge.unsigned.issuedAtKai,
      expiresAtKai: issued.challenge.unsigned.expiresAtKai,
      nonce: issued.challenge.unsigned.nonce,
      revocationHead: H.revocation,
      tokenType: "Bearer" as const,
      expiresIn: 120,
      refreshable: false as const,
      authority: { grantIsIdentityAuthority: false as const, strongerTruth: "receiz-identity-artifact" as const },
      authorityDigest: H.authority,
      accessToken: "opaque-read-bearer"
    };
    const admitted = await completeWildsWalletIdentityAuthority({
      ticket: issued.ticket,
      body: { artifact: "identity-artifact", challenge: { ...issued.challenge.unsigned, proof: { schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url: "challenge", signatureB64Url: "signature" } } }
    }, {
      secret,
      exchange: async () => authority,
      validate: async () => authority,
      loadProfile: async () => ({ id: "owner-1", handle: "explorer.receiz.id" }),
      introspect: async () => ({ active: true, sub: "owner-1", scope: readAuthorityScopes.join(" ") }),
      artifactDigest: async () => H.artifact
    });
    assert.deepEqual(admitted, {
      accessToken: "opaque-read-bearer",
      expiresIn: 120,
      grantedScopes: readAuthorityScopes,
      keyId: H.key,
      actorId: "explorer",
      profileHandle: "explorer.receiz.id"
    });
  });

  it("lets a freshly signed source Receiz ID supersede a stale proof-session projection", async () => {
    const secret = "s".repeat(32);
    const staleSession = { keyId: "e".repeat(64), actorId: "older", profileHandle: "older.receiz.id" };
    const selected = wildsWalletIdentitySessionForChallenge(staleSession, H.key);
    assert.deepEqual(selected, { keyId: H.key });
    const issued = issueWildsWalletIdentityAuthorityChallenge({ session: selected, artifactDigest: H.artifact }, secret);
    const authority = {
      schema: "receiz.identity.proof-authority.v123" as const,
      applicationId: "wildz",
      keyId: H.key,
      artifactDigest: H.artifact,
      grantedScopes: readAuthorityScopes,
      issuedAtKai: issued.challenge.unsigned.issuedAtKai,
      expiresAtKai: issued.challenge.unsigned.expiresAtKai,
      nonce: issued.challenge.unsigned.nonce,
      revocationHead: H.revocation,
      tokenType: "Bearer" as const,
      expiresIn: 300,
      refreshable: false as const,
      authority: { grantIsIdentityAuthority: false as const, strongerTruth: "receiz-identity-artifact" as const },
      authorityDigest: H.authority,
      accessToken: "fresh-source-read-bearer"
    };
    const admitted = await completeWildsWalletIdentityAuthority({
      session: staleSession,
      ticket: issued.ticket,
      body: { artifact: "fresh-identity-artifact", challenge: { ...issued.challenge.unsigned, proof: { schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url: "challenge", signatureB64Url: "signature" } } }
    }, {
      secret,
      exchange: async () => authority,
      validate: async () => authority,
      loadProfile: async () => ({ id: "owner-2", handle: "current.receiz.id" }),
      introspect: async () => ({ active: true, sub: "owner-2", scope: readAuthorityScopes.join(" ") }),
      artifactDigest: async () => H.artifact
    });
    assert.equal(admitted.keyId, H.key);
    assert.equal(admitted.profileHandle, "current.receiz.id");
  });

  it("derives exact one-operation transfer authority from the edge Receiz ID", async () => {
    let challengeInput: unknown = null;
    const consent = await authorizeWildsWalletTransferWithIdentity(H.key, {
      attempt: "v1.exact-attempt",
      recipientUsername: "friend",
      amountPhiMicro: "2500000",
      rail: "settlement"
    }, {
      loadIdentity: async () => ({
        artifact: "identity-artifact",
        artifactDigest: H.artifact,
        keyId: H.key,
        sign: async (challengeB64Url) => ({ schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url, signatureB64Url: "signature" })
      }),
      statementDigest: async () => H.authority,
      createChallenge: (input) => {
        challengeInput = input;
        return {
          challenge: {
            schema: "receiz.identity.proof-authority-challenge.v123",
            audience: "wildz",
            nonce: "transfer-nonce-00000001",
            issuedAtKai: 13_731_001,
            expiresAtKai: 13_731_061,
            consent: { approved: true, statementDigest: H.authority }
          },
          challengeB64Url: "canonical-transfer-challenge"
        };
      }
    });
    assert.equal(consent.artifact, "identity-artifact");
    assert.deepEqual(challengeInput, {
      applicationId: "wildz",
      artifactDigest: H.artifact,
      scopes: ["receiz:settlement.read", "receiz:settlement.write"],
      consentStatementDigest: H.authority,
      ttlPulses: 60
    });
    assert.deepEqual(consent.challenge.consent, { approved: true, statementDigest: H.authority });
    assert.equal(consent.challenge.proof.keyId, H.key);
  });
});

describe("registered wallet application binding", () => {
  it("signs the configured Receiz client instead of the Wildz namespace", () => {
    const issued = issueWildsWalletIdentityAuthorityChallenge({
      session: { keyId: H.key }, artifactDigest: H.artifact,
      applicationId: "rc_PtuBxB_Gbm9OkFeflZiwCz-d"
    }, "s".repeat(32));
    assert.equal(issued.challenge.applicationId, "rc_PtuBxB_Gbm9OkFeflZiwCz-d");
    assert.equal(issued.challenge.unsigned.audience, "rc_PtuBxB_Gbm9OkFeflZiwCz-d");
  });
  it("rejects a ticket issued to a different application before exchange", async () => {
    const issued = issueWildsWalletIdentityAuthorityChallenge({
      session: { keyId: H.key }, artifactDigest: H.artifact, applicationId: "rc_PtuBxB_Gbm9OkFeflZiwCz-d"
    }, "s".repeat(32));
    let exchanged = false;
    await assert.rejects(completeWildsWalletIdentityAuthority({ticket: issued.ticket, body: {}}, {
      secret: "s".repeat(32), applicationId: "rc_JtTHw4BrHKXqtISBZcGUvlQd",
      exchange: async () => { exchanged = true; return null; },
      validate: async () => { throw new Error("unexpected"); },
      loadProfile: async () => null, introspect: async () => null,
      artifactDigest: async () => H.artifact
    }), /binding_invalid/);
    assert.equal(exchanged, false);
  });
});

describe("wallet remote binding recovery", () => {
  const readAuthorityScopes = ["openid", "profile", "receiz:wallet.read"];
  for (const mode of ["recovered", "still-unbound", "scope-denied"] as const) {
    it(`reconnects at most once with a fresh signed challenge: ${mode}`, async () => {
      let challenges = 0;
      let completions = 0;
      let reconnects = 0;
      let signatures = 0;
      const operation = authorizeWildsWalletReadWithIdentity(H.key, {
        loadIdentity: async () => ({
          artifact: "identity-artifact", artifactDigest: H.artifact, keyId: H.key,
          sign: async (challengeB64Url) => { signatures++; return { schema: "receiz.identity.login_proof.v1", keyId: H.key, alg: "Ed25519", challengeB64Url, signatureB64Url: "signature" }; }
        }),
        request: async (_path, body) => {
          if (body === undefined) {
            challenges++;
            return { ok: true, value: { applicationId: "rc_registered", keyId: H.key, scopes: readAuthorityScopes, unsigned: {
              schema: "receiz.identity.proof-authority-challenge.v123", audience: "rc_registered", nonce: `fresh-nonce-${challenges}`,
              issuedAtKai: 13_731_001, expiresAtKai: 13_731_061, consent: { approved: true, statementDigest: H.authority }
            } } };
          }
          completions++;
          return mode === "recovered" && completions === 2
            ? { ok: true, value: { status: "connected", scopes: readAuthorityScopes } }
            : { ok: false, value: { error: mode === "scope-denied" ? "SCOPE_NOT_GRANTED" : "IDENTITY_NOT_BOUND" } };
        },
        reconnect: async () => { reconnects++; return true; },
        challengeText: basis => JSON.stringify(basis)
      });
      if (mode === "recovered") assert.equal(await operation, true);
      else await assert.rejects(operation, mode === "scope-denied" ? /SCOPE_NOT_GRANTED/ : /IDENTITY_NOT_BOUND/);
      assert.equal(reconnects, mode === "scope-denied" ? 0 : 1);
      assert.equal(challenges, mode === "scope-denied" ? 1 : 2);
      assert.equal(signatures, challenges);
    });
  }
});

for(const stale of [false,true])it("Studio funding reuses only the exact unsigned preview and renews a replaced ticket once · "+(stale?"replaced":"fresh"),async()=>{
  const issue=()=>issueWildsWalletIdentityAuthorityChallenge({session:{keyId:H.key},artifactDigest:H.artifact,purpose:"market-funding"},"s".repeat(32)).challenge;
  const challenge=issue();
  const calls:string[]=[];
  const authorized=await authorizeWildsWalletReadWithIdentity(H.key,{
    loadIdentity:async()=>({artifact:"public-artifact",artifactDigest:H.artifact,keyId:H.key,
      sign:async()=>({schema:"receiz.identity.login_proof.v1",keyId:H.key,alg:"Ed25519",challengeB64Url:"challenge",signatureB64Url:"signature"})}),
    challengeText:()=>"canonical-challenge",
    request:async(path,body)=>{
      assert.match(path,/purpose=market-funding/);
      calls.push(body?path.endsWith("&studio=1")?"preview":"complete":"get");
      if(!body)return {ok:true,value:issue()};
      if(stale && calls.length===1)return {ok:false,value:{error:"receiz_wallet_identity_authority_challenge_invalid"}};
      return {ok:true,value:{status:"connected",scopes:challenge.scopes}};
    }
  },"market-funding",challenge);
  assert.equal(authorized,true);
  assert.deepEqual(calls,stale?["preview","get","complete"]:["preview"]);
});
