import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

test("opening a custody reader leaves ZIP cold until an actual archive read", async () => {
  const require = createRequire(import.meta.url);
  const decoder = require.resolve("jszip");
  const { verifyReceizVaultPackage, restoreVerifiedReceizVaultPackage } =
    await import("../src/lib/receiz/receiz-vault-package");
  assert.equal(require.cache[decoder], undefined);
  // A valid empty ZIP is a malformed Vault. Clearing the caller's buffer
  // after dispatch must not change which bytes reach the decoder.
  const archive = new Uint8Array(22);
  archive.set([0x50, 0x4b, 5, 6]);
  const pending = verifyReceizVaultPackage(archive);
  archive.fill(0);
  await assert.rejects(pending, /Missing root\.receizvault\.json/);
  assert.ok(require.cache[decoder]);
  await assert.rejects(restoreVerifiedReceizVaultPackage(archive), /zip/i);
});
