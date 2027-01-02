import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { canonicalPortableCardJson, digestCarriedHistory, sha256PortableBasis } from "../src/features/play/portable-card";
import { encodeProofJson } from "../src/features/play/retained-proof-json";
import { digestOpeningText } from "../src/lib/performance/wildz-opening-digest";
import { createWildzImportTextDigest } from "../src/lib/receiz/wildz-document-digest";

const expected = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

test("large proof JSON offers disjoint input pages even when a surrogate pair straddles a boundary", () => {
  const value = JSON.stringify("a".repeat(65534) + "🌿" + "界".repeat(2_000_000));
  const original = TextEncoder.prototype.encodeInto;
  let offered = 0;
  TextEncoder.prototype.encodeInto = function (input, destination) {
    assert.ok(input.length <= 64 * 1024, "bound the input page before calling WebKit");
    assert.equal(input, value.slice(offered, offered + input.length));
    offered += input.length;
    const result = original.call(this, input, destination);
    assert.equal(result.read, input.length);
    return result;
  };
  try {
    const bytes = encodeProofJson(value);
    assert.equal(offered, value.length);
    assert.ok(Buffer.from(bytes).equals(Buffer.from(value, "utf8")));
  } finally {
    TextEncoder.prototype.encodeInto = original;
  }
});

test("portable and import digests consume each input once without rescanning shrinking suffixes", async () => {
  const digest = await createWildzImportTextDigest();
  const original = TextEncoder.prototype.encodeInto;
  let offered = 0;
  const encode = TextEncoder.prototype.encode;
  let widestExcess = 0;
  TextEncoder.prototype.encode = function (input) {
    offered += input?.length ?? 0;
    return encode.call(this, input);
  };

  TextEncoder.prototype.encodeInto = function (input, destination) {
    offered += input.length;
    widestExcess = Math.max(widestExcess, input.length - destination.byteLength);
    return original.call(this, input, destination);
  };
  try {
    const text = "a".repeat(32767) + "🌿" + "b".repeat(1024 * 1024) + "雪";
    const reference = expected(text);
    assert.equal(sha256PortableBasis(text), "sha256:" + reference);
    assert.equal(await digest(text), reference);
    assert.equal(Buffer.from(await digestOpeningText(text, {})).toString("hex"), reference);
    assert.equal(widestExcess, 0);
    assert.equal(offered, 3 * text.length);
    const history = {history: [{body: text}, {body: text}]};
    const basis = canonicalPortableCardJson(history);
    offered = 0;
    assert.equal(digestCarriedHistory(history), "sha256:" + expected(basis));
    assert.equal(offered, basis.length);
    assert.equal(widestExcess, 0);
  } finally {
    TextEncoder.prototype.encode = encode;
    TextEncoder.prototype.encodeInto = original;
  }
});

test("history bytes survive UTF-8 splits, trailing surrogates and partially occupied pages", async () => {
  const digest = await createWildzImportTextDigest();
  for (const offset of [0, 1, 2, 3, 4, 63, 64]) {
    for (const suffix of ["🌿医é", "\uD800", "\uDC00", "\uD800\uD800🌙", ""]) {
      const text = "a".repeat(32768 - offset) + suffix + "界".repeat(12000) + suffix;
      assert.equal(sha256PortableBasis(text), "sha256:" + expected(text));
      assert.equal(await digest(text), expected(text));
      const data = { history: [{ body: "🌿".repeat(4100) }, { body: text }] };
      assert.equal(digestCarriedHistory(data), "sha256:" + expected(canonicalPortableCardJson(data)));
    }
  }
  assert.equal(await digest(""), expected(""));
});
