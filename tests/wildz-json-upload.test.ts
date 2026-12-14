import assert from "node:assert/strict";
import { test } from "node:test";
import { wildzJsonUploadBody } from "../src/lib/performance/wildz-json-upload";

test("small heartbeats stay compact and large signed JSON uploads retain every byte", async () => {
  const small = '{"cardRef":{"assetId":"example"}}';
  assert.equal(wildzJsonUploadBody(small), small);
  const signed = JSON.stringify({ text: "Φ🦊\r\n".repeat(50000), proof: "unchanged" });
  const body = wildzJsonUploadBody(signed);
  assert.ok(body instanceof Blob);
  assert.equal(body.type, "application/json");
  assert.deepEqual(new Uint8Array(await body.arrayBuffer()), new TextEncoder().encode(signed));
});
