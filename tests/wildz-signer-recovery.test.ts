import assert from "node:assert/strict";
import { test } from "node:test";
import { createReceizMemorySealStore, createReceizOfflineSealer } from "@receiz/sdk/offline";
import { sealWithWildzSigner, setupWildzSigner } from "../src/lib/receiz/local-seal/store";

const input = { filename: "test.txt", bytes: new Uint8Array([1]), mimeType: "text/plain" };

test("held signers go directly to SDK seal without a local-only ready gate, re-enrollment or proof retry", async () => {
  for (const failure of ["KAI_RECONNECT_REQUIRED", "offline_seal_certificate_invalid", "offline_seal_signature_failed", "offline_seal_output_verification_failed"]) {
    let calls = 0;
    const sealer = {
      async seal() { calls++; throw Error(failure); },
      async enroll() { assert.fail("must not enroll an existing signer"); }
    };
    await assert.rejects(sealWithWildzSigner(sealer, { load: async () => assert.fail("unexpected second read") }, input, true), { message: failure });
    assert.equal(calls, 1);
  }
});

test("only explicit Save can enroll a missing device and only one rejected fresh certificate can be retried", async () => {
  const store = createReceizMemorySealStore();
  let requests = 0;
  const sealer = createReceizOfflineSealer({ store, resources: { wasm: new Uint8Array(), zkey: new Uint8Array() },
    fetch: async () => { requests++; return Response.json({ cert: {} }); } });
  await assert.rejects(sealWithWildzSigner(sealer, store, input, false), /offline_seal_enrollment_required/);
  assert.equal(requests, 0);
  await assert.rejects(sealWithWildzSigner(sealer, store, input, true), /offline_seal_certificate_invalid/);
  assert.equal(requests, 2);
  assert.equal(await store.load(), null);
});

test("one fresh setup can recover, while stored custody and unrelated setup errors are never retried", async () => {
  let attempts = 0;
  const rejected = Error("offline_seal_certificate_invalid");
  await setupWildzSigner({ async enroll() { if (++attempts === 1) throw rejected; } }, { load: async () => null });
  assert.equal(attempts, 2);
  const { privateKey } = await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]);
  const held = createReceizMemorySealStore();
  await held.save({ privateKey, cert: {
    version: 1, certType: "receiz.device.v1", alg: "Ed25519", issuerKid: "test", certId: "already-held",
    subjectPublicKeyRawB64u: "", issuedAtMs: 1, expiresAtMs: 2, sig: ""
  } });
  for (const failure of [rejected, Error("offline_seal_enrollment_failed:429"), Error("KAI_RECONNECT_REQUIRED")]) {
    attempts = 0;
    const store = failure === rejected ? held : createReceizMemorySealStore();
    await assert.rejects(setupWildzSigner({ async enroll() { attempts++; throw failure; } }, store), failure);
    assert.equal(attempts, 1);
  }
});
