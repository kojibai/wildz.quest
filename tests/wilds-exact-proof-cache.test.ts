import assert from "node:assert/strict";
import { test } from "node:test";
import { createWildsExactProofCache } from "../src/features/play/wilds-exact-proof-cache";
import { projectWildsOwnedWorldAdditions } from "../src/features/play/wilds-player-world-additions";
import { initialWildsWorldProjection } from "../src/features/play/wilds-world-state";
import { constructionProofDigest } from "../src/features/play/wilds-construction-project";

test("equal worker clones reuse verification but every nested data change revalidates", () => {
  const cache = createWildsExactProofCache();
  let calls = 0;
  const verify = (record: { head: string; nested: { owner: string } }) => { calls++; return record.nested.owner === "owner"; };
  const source = { head: "same-head", nested: { owner: "owner" } };
  assert.equal(cache.verify(source, verify), true);
  assert.equal(cache.verify(structuredClone(source), verify), true);
  assert.equal(calls, 1);
  source.nested.owner = "intruder";
  assert.equal(cache.verify(source, verify), false);
  assert.equal(calls, 2);
  const otherVerify = () => false;
  assert.equal(cache.verify({ head: "same-head", nested: { owner: "owner" } }, otherVerify), false);
});

test("deeply immutable plain proofs reuse validation without another full descriptor walk", () => {
  const cache = createWildsExactProofCache();
  let inspections = 0, verifications = 0;
  const nested = new Proxy(Object.freeze({ owner: "owner" }), {
    getOwnPropertyDescriptor(target, key) { inspections++; return Reflect.getOwnPropertyDescriptor(target, key); }
  });
  const proof = Object.freeze({ nested });
  const verify = (value: typeof proof) => { verifications++; return value.nested.owner === "owner"; };
  assert.equal(cache.verify(proof, verify), true);
  const firstInspections = inspections;
  assert.ok(firstInspections > 0);
  assert.equal(cache.verify(proof, verify), true);
  assert.equal(verifications, 1);
  assert.equal(inspections, firstInspections, "immutable proof data cannot change and needs no repeated traversal");
});

test("freezing only the proof root never hides mutable nested evidence", () => {
  const cache = createWildsExactProofCache();
  const proof = Object.freeze({ nested: { owner: "owner" } });
  const verify = (value: typeof proof) => value.nested.owner === "owner";
  assert.equal(cache.verify(proof, verify), true);
  proof.nested.owner = "intruder";
  assert.equal(cache.verify(proof, verify), false);
  const accessor = Object.freeze({ get owner() { return proof.nested.owner; } });
  const accessorVerify = (value: typeof accessor) => value.owner === "owner";
  assert.equal(cache.verify(accessor, accessorVerify), false);
  proof.nested.owner = "owner";
  assert.equal(cache.verify(accessor, accessorVerify), true);
});

test("immutable identity reuse respects eviction, validator identity, and disabled caching", () => {
  const cache = createWildsExactProofCache({ maxEntries: 1 });
  const first = Object.freeze({ value: "first" }), second = Object.freeze({ value: "second" });
  let calls = 0;
  const verify = () => { calls++; return true; };
  cache.verify(first, verify); cache.verify(first, verify);
  assert.equal(calls, 1);
  cache.verify(second, verify); cache.verify(first, verify);
  assert.equal(calls, 3, "evicted identity tokens cannot retain keys or skip validation");
  assert.equal(cache.verify(first, () => false), false);
  const disabled = createWildsExactProofCache({ maxEntries: 0 });
  const before = calls;
  disabled.verify(first, verify); disabled.verify(first, verify);
  assert.equal(calls, before + 2);
  assert.deepEqual(disabled.stats(), { entries: 0, bytes: 0 });
});

test("getters, toJSON, non-data prototypes, symbols, hidden fields and sparse arrays never use the cache", () => {
  const cache = createWildsExactProofCache();
  let calls = 0, getterCalls = 0;
  const verify = (_record: unknown) => { calls++; return true; };
  const getter = { nested: { get owner() { getterCalls++; return "owner"; } } };
  const values: unknown[] = [getter, { nested: { toJSON() { return {}; } } }, new Date(), { [Symbol("hidden")]: 1 },
    Object.defineProperty({}, "hidden", { value: 1 }), Array(2), { value: undefined }, { value: Infinity }];
  for (const value of values) { cache.verify(value, verify); cache.verify(value, verify); }
  assert.equal(calls, values.length * 2);
  assert.equal(getterCalls, 0, "cache inspection never invokes accessors");
  assert.equal(cache.stats().entries, 0);
});

test("LRU entries and retained exact keys stay within both configured bounds", () => {
  const cache = createWildsExactProofCache({ maxEntries: 2, maxBytes: 120 });
  let calls = 0;
  const verify = (_record: unknown) => { calls++; return true; };
  cache.verify({ value: "one" }, verify);
  cache.verify({ value: "two" }, verify);
  cache.verify({ value: "three" }, verify);
  assert.ok(cache.stats().entries <= 2);
  assert.ok(cache.stats().bytes <= 120);
  const before = calls;
  cache.verify({ value: "one" }, verify);
  assert.equal(calls, before + 1, "oldest exact record was evicted");
  cache.verify({ value: "x".repeat(1000) }, verify);
  cache.verify({ value: "x".repeat(1000) }, verify);
  assert.equal(calls, before + 3, "oversized values always revalidate");
  assert.ok(cache.stats().bytes <= 120);
});

test("owned projection admits exact cloned material then rejects nested tampering under the same head", () => {
  const basis = { schema: "wildz.material-lot.v1" as const, lotId: `wildz:material:stone:${"a".repeat(64)}`, kind: "stone" as const,
    quantity: 1 as const, quality: 1 as const, ownerReceizId: "owner", source: { sourceId: "source:test", sourceHead: `sha256:${"a".repeat(64)}`,
      admittedSourceHead: `sha256:${"b".repeat(64)}`, kaiUPulse: 1 }, contributors: { explorerReceizId: "owner" }, authority: "source-proof-object" as const };
  const lot = { ...basis, head: constructionProofDigest(basis) };
  const world = { ...initialWildsWorldProjection(), materialLots: { [lot.lotId]: lot } };
  assert.equal(Object.keys(projectWildsOwnedWorldAdditions(world, "owner").materialLots).length, 1);
  const cloned = structuredClone(world);
  assert.equal(Object.keys(projectWildsOwnedWorldAdditions(cloned, "owner").materialLots).length, 1);
  cloned.materialLots[lot.lotId]!.source.kaiUPulse = 2;
  assert.deepEqual(projectWildsOwnedWorldAdditions(cloned, "owner").materialLots, {});
});

test("cached type guards retain narrowing and recheck altered nested proof data", () => {
  const cache = createWildsExactProofCache();
  let calls = 0;
  const guard = cache.guard((value: unknown): value is { nested: { owner: string } } => {
    calls++;
    return !!value && typeof value === "object" && (value as { nested?: { owner?: string } }).nested?.owner === "owner";
  });
  const proof: unknown = { nested: { owner: "owner" } };
  assert.ok(guard(proof));
  assert.equal(proof.nested.owner, "owner");
  assert.ok(guard(structuredClone(proof)));
  assert.equal(calls, 1);
  proof.nested.owner = "changed";
  assert.equal(guard(proof), false);
  assert.equal(calls, 2);
});

test("construction history cache rejects changed permissions under a previously verified head", async () => {
  const { createWildsConstructionProject } = await import("../src/features/play/wilds-construction-project");
  const { mergeWildsConstructionPersistence } = await import("../src/features/play/wilds-construction-persistence");
  const { preserveWildsConstructionHistory } = await import("../src/features/play/wilds-world-outbox");
  const project = createWildsConstructionProject({ ownerReceizId: "owner", name: "Home", region: { x: 0, z: 0 }, kaiUPulse: 1 });
  const world = { ...initialWildsWorldProjection(), constructionProjects: { [project.projectId]: project } };
  const clone = structuredClone(world);
  assert.equal(mergeWildsConstructionPersistence({}, clone).constructionProjects[project.projectId]?.head, project.head);
  assert.equal(preserveWildsConstructionHistory(world, clone), clone);
  Object.assign(clone.constructionProjects[project.projectId]!.permissions, { remove: !project.permissions.remove });
  assert.deepEqual(mergeWildsConstructionPersistence({}, clone).constructionProjects, {});
  assert.equal(preserveWildsConstructionHistory(world, clone), world);
});

test("construction can reuse a large frozen row without retaining its serialized bytes", () => {
  const cache = createWildsExactProofCache({ maxBytes: 1000, maxEntries: 3, frozenIdentityOnly: true });
  let calls = 0;
  const verify = (row: { nested: { owner: string } }) => {
    calls++;
    return row.nested.owner === "owner";
  };
  const proof = (i: number, owner = "owner") => Object.freeze({ i, head: "a".repeat(375), nested: Object.freeze({owner}) });
  const a = proof(1), b = proof(2), c = proof(3);
  for (const row of [a,b,c,a,b,c]) assert.equal(cache.verify(row,verify),true);
  assert.equal(calls,3);
  assert.equal(cache.stats().entries,3);
  assert.ok(cache.stats().bytes < 1000);
  assert.equal(cache.verify(proof(1,"other"),verify),false);
  assert.equal(cache.verify(a,verify),true);
  assert.equal(calls,5,"capacity eviction still forces full verification");
  assert.equal(cache.verify(a,()=>false),false);
  const mutable = Object.freeze({nested:{owner:"owner"}});
  assert.equal(cache.verify(mutable,verify),true);
  mutable.nested.owner = "other";
  assert.equal(cache.verify(mutable,verify),false);
  const oversized = Object.freeze({...a,head:"c".repeat(1000)});
  const before=calls;
  cache.verify(oversized,verify);
  cache.verify(oversized,verify);
  assert.equal(calls,before+2);
});

test("transfer clone churn cannot evict immutable construction tokens for byte pressure alone", () => {
  const cache = createWildsExactProofCache({maxBytes:1000,maxEntries:4,frozenIdentityOnly:true});
  const row = Object.freeze({body:"x".repeat(390)});
  let held=0;
  const check = (input: typeof row) => {
    if (input === row) held++;
    return input.body === row.body;
  };
  assert.ok(cache.verify(row,check));
  for(let i=0;i<30;i++) assert.equal(cache.verify({body:"y".repeat(390)+i},check),false);
  assert.ok(cache.verify(row,check));
  assert.equal(held,1);
  assert.ok(cache.stats().bytes <= 1000);
});

test("exact keys preserve unusual own fields and reject non-data, hidden and sparse entries",()=>{
  const cache=createWildsExactProofCache();
  const source=JSON.parse('{"__proto__":{"v":1},"constructor":2,"values":[0,-0]}');
  assert.equal(cache.exactKey(source),'{"__proto__":{"v":1},"constructor":2,"values":[0,-0]}');
  assert.notEqual(cache.exactKey(source),cache.exactKey({constructor:2,values:[0,-0]}));
  assert.equal(cache.exactKey([,1]),null);
  assert.equal(cache.exactKey(Object.assign([1],{extra:1})),null);
  assert.equal(cache.exactKey({[Symbol()]:1}),null);
  assert.equal(cache.exactKey(Object.defineProperty({},'hidden',{value:1})),null);
  let reads=0;
  assert.equal(cache.exactKey({get value(){reads++;return 1;}}),null);
  assert.equal(reads,0);
  const mutable=Object.seal({v:1});
  const verify=(data:typeof mutable)=>data.v===1;
  assert.equal(cache.verify(mutable,verify),true);
  mutable.v=2;
  assert.equal(cache.verify(mutable,verify),false);
});

test("strict world rows share only the same validator result on the exact immutable object", async () => {
  const { freezePlainProof } = await import("../src/features/play/immutable-proof-data");
  const cache = createWildsExactProofCache({ frozenIdentityOnly: true, maxBytes: 1 });
  const row = { head: "same", body: { owner: "first", history: ["a", "b"] } };
  let calls = 0;
  const owns = (input: typeof row) => {
    calls++;
    return input.body.owner === "first" && input.body.history.join() === "a,b";
  };
  freezePlainProof(row);
  assert.equal(cache.verify(row, owns), true);
  assert.equal(cache.verify(row, owns), true);
  assert.equal(calls, 1);
  assert.equal(cache.verify(row, () => false), false);
  const other = structuredClone(row);
  freezePlainProof(other);
  assert.equal(cache.verify(other, owns), true);
  assert.equal(calls, 2);
  for (const body of [
    { owner: "second", history: ["a", "b"] }, { owner: "first", history: ["b"] },
    { owner: "first", history: ["a", "c", "b"] }, { owner: "first", history: ["b", "a"] }
  ]) {
    const changed = { ...row, body };
    freezePlainProof(changed);
    assert.equal(cache.verify(changed, owns), false);
  }
  assert.equal(calls, 6);
  assert.equal(cache.stats().bytes, 0);
});
