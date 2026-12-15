import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

test("the WebKit worker reads the same Kokoro dictionary without intermediate blobs", async () => {
  const load = (await import(pathToFileURL(resolve("scripts/phonemizer-stream-loader.mjs")).href)).default;
  const local = createRequire(resolve("package.json"));
  const file = createRequire(local.resolve("kokoro-js")).resolve("phonemizer").replace(/\.cjs$/, ".js");
  const js = load(readFileSync(file, "utf8"));
  assert.doesNotMatch(js, /new Blob/);
  const original = await import(pathToFileURL(file).href);
  const worker = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  for (const phrase of ["Hello.", "I'm curious. What caught your eye out here?", "I can feel the drops."]) {
    const expected = await original.phonemize(phrase);
    assert.ok(expected.length);
    assert.deepEqual(await worker.phonemize(phrase), expected);
  }
});
