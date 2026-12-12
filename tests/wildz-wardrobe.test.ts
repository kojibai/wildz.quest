import { test } from "node:test";
import assert from "node:assert/strict";
import { appendReceizPortableAssetOwnership, deriveReceizPortableOwnershipContinuity, receizBase64UrlEncode,
  serializeReceizPortableAssetDocument, type ReceizOpenedArtifact, type ReceizPortableAssetDocument } from "@receiz/sdk";
import { generateWildzCharacter } from "../src/features/identity/wildz-genesis";
import { projectWildsExplorerAppearance } from "../src/features/play/wilds-explorer-appearance";
import { categories, collection, craftsmanship, dress, priceLook, randomLook, reviewPrimary, selectedIds, tailor } from "../src/features/wardrobe/styles";
import { wardrobeStore } from "../src/features/wardrobe/custody";
import { openStyle, openStyleTransfer, styleDocument } from "../src/lib/receiz/wildz-wardrobe";
import { sha256WildzArtifactBytes } from "../src/lib/receiz/wildz-artifact-custody";
import type { WildsWalletBearerOpenPort } from "../src/features/play/wallet/wilds-wallet-bearer-gift-proof";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";

const explorer = (identityRef:string) => generateWildzCharacter({identityRef, kaiPulse:"1000", gender:"female",version:1});
const alice = explorer("a".repeat(64)), bob = explorer("b".repeat(64));
const aliceHandle = "alice.receiz.id", bobHandle = "bobby.receiz.id";
const scope = alice.identityRef + "/" + alice.digest;
const pieces = collection(alice);
const first = pieces[0]!;

test("one-of-one primary reviews bind exact editions to an explorer and exclude prior sales", () => {
  assert.deepEqual(pieces,collection(structuredClone(alice)));
  assert.equal(new Set([...pieces,...collection(bob)].map(p=>p.id)).size,40);
  const issued = new Set<string>();
  const ids = Object.values(selectedIds(randomLook(pieces,{},()=>0)));
  const order = reviewPrimary(alice,ids,issued);
  assert.deepEqual(order.items.map(item=>craftsmanship(item).cents),[599,1494,99,894,299]);
  assert.equal(order.total,3385);
  assert.equal(order.seller,tailor);
  assert.throws(()=>reviewPrimary(bob,ids,issued));
  assert.throws(()=>reviewPrimary(alice,[first.id,first.id],issued));
  assert.throws(()=>reviewPrimary(alice,[first.id,pieces[1]!.id],issued));
  issued.add(first.id);
  assert.throws(()=>reviewPrimary(alice,ids,issued));
});

test("preview shuffles every slot, prices only new pieces and leaves genesis untouched", () => {
  const before = structuredClone(alice);
  const look = randomLook(pieces,{},()=>0);
  const next = randomLook(pieces,look,()=>0);
  for (const key of categories) assert.notEqual(look[key]!.id,next[key]!.id);
  assert.equal(priceLook(look,[first]).total,2786);
  assert.equal(priceLook(look,pieces).total,0);
  const base = projectWildsExplorerAppearance(alice);
  const wearing = dress(base,look);
  assert.equal(wearing.outfitPrimary,look.outfit!.color);
  assert.equal(wearing.trim,look.trim!.color);
  assert.equal(wearing.hair,look.dye!.color);
  assert.equal(wearing.boots,look.boots!.color);
  assert.equal(wearing.hairProfile,look.cut!.profile);
  assert.deepEqual(alice,before);
  assert.deepEqual(dress(base,{}),base);
});

// Only the root signature verifier is a fixture, matching the bearer gift tests.
// The installed SDK derives the ownership chain, hashes and canonical documents.
async function fixture() {
  const sources = new Map<string, ReceizOpenedArtifact>();
  const encode = async (doc: ReceizPortableAssetDocument, head: string, kai = "11") => {
    const payload = serializeReceizPortableAssetDocument(doc), bytes = new TextEncoder().encode(`sealed:${head}:${kai}`);
    const artifactSha256 = await sha256WildzArtifactBytes(bytes), payloadSha256 = await sha256WildzArtifactBytes(payload);
    const derived = await deriveReceizPortableOwnershipContinuity(doc);
    const continuity = { schema: "receiz.native_ownership_continuity.v1", ...derived, headReference: head };
    const verification = { ok: true, integrity: { ok: true, errors: [] }, kind: "bundle", errors: [], warnings: [], bundle: { kaiPulseEternal: kai, nativeRecordSeal: { ownershipContinuity: continuity } }, assetContinuity: { state: "verified", carrier: "portable_asset", ...derived, headReference: head, historyComplete: true, document: doc } };
    const opened = { sealedArtifact: { kind: "receiz.native-record-seal", artifact: new Blob([bytes]), filename: "source.receized", mimeType: "application/json", artifactSha256, payloadSha256, continuity: { carrier: "native-record-seal", ownerReceizId: doc.ownership.ownerReceizId, recordId: head, claimId: head, verifyPath: `/v/${head}`, signatureVersion: 4 }, verification }, verifiedPayload: { bytes: payload, filename: "source.json", mimeType: "application/json", sha256: payloadSha256 }, verification, legacyCompatibility: "current-native" } as unknown as ReceizOpenedArtifact;
    sources.set(artifactSha256, opened);
    return { schema: "receiz.sealed-artifact-bytes.v124" as const, exactBytesB64u: receizBase64UrlEncode(bytes), filename: "source.receized", mimeType: "application/json", artifactSha256, payloadSha256 };
  };
  const artifacts: WildsWalletBearerOpenPort = { async verifyAndOpen(file) { const sha = await sha256WildzArtifactBytes(new Uint8Array(await file.arrayBuffer())); const found = sources.get(sha); if (!found) throw Error("unverified fixture root"); return found; } };
  const document = await styleDocument(first);
  const original = await encode(document,"merchant","3");
  const delivered = await appendReceizPortableAssetOwnership(document,{
    ownerReceizId:aliceHandle, priorHeadReference:"merchant", sourceArtifactSha256:original.artifactSha256
  });
  const purchased = await encode(delivered,"purchase","6");
  const transferred = await appendReceizPortableAssetOwnership(delivered,{
    ownerReceizId:bobHandle, priorHeadReference:"purchase",sourceArtifactSha256:purchased.artifactSha256
  });
  const sold = await encode(transferred,"sale","9");
  return {original, purchased, sold, artifacts, encode, document};
}

test("native custody reopens offline, retains both originals and rejects a post-sale rollback", async () => {
  const {original,purchased,sold,artifacts} = await fixture();
  const db = createMemoryWildzContinuityDatabase();
  const store = wardrobeStore(db,artifacts);
  const selection = {outfit:first.id};
  await store.saveDraft(scope,selection);
  await assert.rejects(store.saveEquipped(scope,aliceHandle,selection));
  await assert.rejects(store.retain(scope,aliceHandle,original));
  await assert.rejects(store.retain(scope,aliceHandle,sold));
  assert.equal((await openStyleTransfer(original,purchased,aliceHandle,artifacts)).item.id,first.id);
  await assert.rejects(openStyleTransfer(original,sold,bobHandle,artifacts));
  await store.retain(scope,aliceHandle,purchased);
  await store.saveEquipped(scope,aliceHandle,selection);
  const reopened = wardrobeStore(db,artifacts);
  assert.deepEqual(await reopened.readEquipped(scope,aliceHandle),{outfit:first});
  assert.deepEqual(await reopened.readEquipped(scope,bobHandle),{});
  assert.equal((await openStyleTransfer(purchased,sold,bobHandle,artifacts)).item.id,first.id);
  await reopened.retain(scope,aliceHandle,sold);
  await assert.rejects(reopened.retain(scope,aliceHandle,purchased));
  assert.deepEqual(await reopened.readEquipped(scope,aliceHandle),{});
  assert.equal((await reopened.loadCloset(scope,aliceHandle)).issued.has(first.id),true);
  await assert.rejects(reopened.saveEquipped(scope,aliceHandle,selection));
  const other = bob.identityRef+"/"+bob.digest;
  await store.retain(other,bobHandle,sold);
  assert.deepEqual((await store.loadCloset(other,bobHandle)).pieces,[first]);
  assert.equal(db.dump().meta.filter(([key])=>String(key).includes("styles:original:")).length,2);
});

test("an unrelated issuer, substitution or corrupted bytes cannot grant a wardrobe piece", async () => {
  const {original,artifacts,document,encode} = await fixture();
  const forged = await encode({...document,ownership:{...document.ownership,ownerReceizId:bobHandle}},"forged");
  await assert.rejects(openStyle(forged,artifacts));
  await assert.rejects(openStyle({...original,artifactSha256:"f".repeat(64)},artifacts));
  await assert.rejects(styleDocument({...first,color:"#ffffff"}));
});

test("a woven edition uses the original mesh budget and remains stable across wearers",async () => {
  const {createWildsExplorerTorso} = await import("../src/features/play/wilds-explorer-face");
  const {projectWildsExplorerAnatomy} = await import("../src/features/play/wilds-explorer-anatomy");
  const torso = (identity:string,edition?:string) => createWildsExplorerTorso(projectWildsExplorerAnatomy(identity),1,.76,false,edition);
  const plain = torso("alice"), custom = torso("alice",first.id), resale = torso("bobby",first.id), other = torso("alice",pieces[1]!.id);
  assert.equal(custom.index?.count,plain.index?.count);
  assert.equal(plain.getAttribute("color"),undefined);
  assert.deepEqual(custom.getAttribute("color").array,resale.getAttribute("color").array);
  assert.notDeepEqual(custom.getAttribute("color").array,other.getAttribute("color").array);
  for (const mesh of [plain,custom,resale,other]) mesh.dispose();
});

test("all five cosmetic grades carry their score and correct rounded price across owners",()=>{
  const bands = [1,501,801,951,991];
  for (const [i,score] of bands.entries()) {
    const suffix = Math.ceil((score-1)*0x100000000/1000).toString(16).padStart(8,"0");
    const item = {...first,id:first.id.slice(0,-8)+suffix};
    const grade = craftsmanship(item);
    assert.equal(grade.score,score);
    assert.equal(grade.rank,i);
    assert.equal(grade.cents,[399,599,1197,2394,4788][i]);
    assert.equal(priceLook({outfit:item},[item]).total,0);
  }
});

test("only an approved @wildz design reaches the native seal with stable bytes and retry key", async () => {
  const {issueHouseOriginal} = await import("../src/lib/receiz/wildz-wardrobe-issuer");
  const {designCode,fromDesignCode} = await import("../src/features/wardrobe/styles");
  const {original,purchased,document,artifacts} = await fixture();
  const request = {code:designCode(first),confirmEdition:first.id};
  assert.deepEqual(fromDesignCode(request.code),first);
  const keys:string[] = [];
  let returned = original;
  const sdk:Parameters<typeof issueHouseOriginal>[0] = {
    artifacts, assets:{async createProofObject(input,options) {
      assert.deepEqual(input.payload.bytes,serializeReceizPortableAssetDocument(document));
      assert.equal(input.payload.mimeType,"application/vnd.receiz.portable-asset.v1+json");
      assert.equal(options.filename,"wildz-style-"+first.id+".receizbundle");
      keys.push(options.idempotencyKey);
      const file = new File([new TextEncoder().encode(returned===original?"sealed:merchant:3":"sealed:purchase:6")],returned.filename);
      const opened = await artifacts.verifyAndOpen(file);
      if (opened.sealedArtifact.kind !== "receiz.native-record-seal") throw Error("Expected a native seal.");
      return opened.sealedArtifact;
    }}
  };
  await assert.rejects(issueHouseOriginal(sdk,aliceHandle,request));
  for(const malformed of [{...request,owner:aliceHandle},{...request,price:1},{...request,confirmEdition:pieces[1]!.id},
    {...request,code:request.code+"."},{...request,code:"WZ1.bad.trim.0"},null]) {
    await assert.rejects(issueHouseOriginal(sdk,tailor,malformed));
  }
  assert.equal(keys.length,0);
  assert.deepEqual(await issueHouseOriginal(sdk,tailor,request),original);
  assert.deepEqual(await issueHouseOriginal(sdk,tailor,request),original);
  assert.deepEqual(keys,Array(2).fill("wildz:style:1:"+first.id));
  returned=purchased;
  await assert.rejects(issueHouseOriginal(sdk,tailor,request));
});

test("the house starts empty and recovers one original across lost replies, cold starts and transfer", async () => {
  const {original,purchased,artifacts} = await fixture();
  const db = createMemoryWildzContinuityDatabase();
  const reopen = () => wardrobeStore(db,artifacts);
  const operator = "wildz-key/"+alice.digest;
  assert.deepEqual((await reopen().loadCloset(operator,tailor)).pieces,[]);
  let requests = 0;
  const seal = async () => { requests++; return original; };
  await assert.rejects(reopen().generate(operator,aliceHandle,first,seal));
  assert.equal(requests,0);
  await assert.rejects(reopen().generate(operator,tailor,first,async()=>{throw Error("lost reply");}));
  assert.deepEqual(await reopen().pendingDesign(operator),first);
  assert.deepEqual((await reopen().loadCloset(operator,tailor)).pieces,[]);
  await assert.rejects(reopen().generate(operator,tailor,pieces[1]!,seal));
  await assert.rejects(reopen().generate(operator,tailor,first,async()=>purchased));
  assert.equal(requests,0);
  await reopen().generate(operator,tailor,first,seal);
  assert.equal(await reopen().pendingDesign(operator),null);
  await reopen().generate(operator,tailor,first,async()=>{throw Error("offline");});
  assert.deepEqual((await reopen().loadCloset(operator,tailor)).pieces,[first]);
  assert.equal(db.dump().meta.filter(([key])=>String(key).includes("styles:original:")).length,1);
  await reopen().retain(operator,tailor,purchased);
  assert.deepEqual((await reopen().loadCloset(operator,tailor)).pieces,[]);
  await assert.rejects(reopen().generate(operator,tailor,first,seal));
  await assert.rejects(reopen().retain(operator,tailor,original));
  assert.equal(requests,1);
  assert.equal(db.dump().meta.filter(([key])=>String(key).includes("styles:original:")).length,2);
});

test("house issuance refuses cross-site, unauthenticated and altered approvals before sealing", async () => {
  const {NextRequest} = await import("next/server");
  const {POST} = await import("../app/api/wilds/wardrobe/issue/route");
  const {designCode} = await import("../src/features/wardrobe/styles");
  const review = {code:designCode(first),confirmEdition:first.id};
  const call = (body:unknown,origin="https://wildz.quest") => POST(new NextRequest("https://wildz.quest/api/wilds/wardrobe/issue", {
    method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)
  }));
  assert.equal((await call(review,"https://other.example")).status,403);
  assert.equal((await call({...review,recipient:aliceHandle})).status,400);
  assert.equal((await call({...review,code:"!".repeat(1000)})).status,400);
  const denied = await call(review);
  assert.equal(denied.status,403);
  assert.match(denied.headers.get("cache-control")!,/no-store/);
  assert.deepEqual(await denied.json(),{ok:false});
});
