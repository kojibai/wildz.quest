import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GET } from "../app/guide/local-kai/route";

test("the advanced guide offers the unmodified offline peer tool only as an explicit download", async () => {
  const guide = await readFile("app/guide/page.tsx", "utf8");
  assert.match(guide, /<details id="nearby">[\s\S]*?<details className=\{styles.technical\}>[\s\S]*?<a href="\/guide\/local-kai" download=/);
  assert.doesNotMatch(guide, /<iframe|RTCPeerConnection|kai-peer\.html/);
  const response = await GET();
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="receiz-local-kai.html"');
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile("node_modules/@receiz/sdk/examples/kai-peer.html"));
});
