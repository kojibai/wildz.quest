import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

test("Worldmakers rebuilds both published workshop archives and reproduces exact addresses and contacts", () => {
  execFileSync(process.execPath, ["scripts/worldmakers-study.mjs"], { timeout: 30000 });
  const study = JSON.parse(readFileSync("public/releases/v14/study.json", "utf8"));
  assert.equal(study.remoteRegionDigits, 301);
  assert.equal(study.displacementMicrometres, 1);
  const [cabin, pavilion] = study.designs;
  assert.deepEqual([cabin.components, cabin.flatContacts, cabin.profiles], [42, 77, 20]);
  assert.deepEqual([pavilion.components, pavilion.flatContacts, pavilion.profiles], [28, 36, 11]);
  assert.deepEqual(cabin.withoutFlatContactBelow, ["P0008", "P0024", "P0027"]);
  assert.ok(cabin.contacts.some((c:{a:string;b:string;areaMm2:number}) =>
    c.a === "P0018" && c.b === "P0017" && c.areaMm2 === 25600));
});

test("the Worldmakers press manifest names the published files and exact download bytes", async () => {
  const { createHash } = await import("node:crypto");
  const release = JSON.parse(readFileSync("public/releases/v14/release.json", "utf8"));
  assert.equal(release.version, JSON.parse(readFileSync("package.json", "utf8")).version);
  assert.equal(release.film.durationSeconds, 81);
  assert.equal(release.assets.length, 9);
  for (const asset of release.assets) {
    const url = new URL(asset.url);
    assert.equal(url.origin, "https://wildz.quest");
    const bytes = readFileSync("public" + url.pathname);
    assert.equal(bytes.length, asset.bytes, asset.url);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256, asset.url);
  }
});
