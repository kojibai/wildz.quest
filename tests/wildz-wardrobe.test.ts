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

test("a mixed purchase survives a close at the commit boundary with the exact look or its resumable order", async () => {
  const {purchased,artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(), store=wardrobeStore(db,artifacts);
  await store.retain(scope,aliceHandle,purchased);
  await store.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const cut=pieces.find(piece=>piece.category==="cut")!;
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(cut).cents,
    purchaseId:"market:purchase:"+"5".repeat(64),transferId:"55555555-5555-4555-8555-555555555555",
    receiptDigest:"f".repeat(64),amountPhiMicro:"3385"} as const;
  const original=await encode(await styleDocument(cut,settlement),cut.id);
  const order={purchaseId:settlement.purchaseId,total:settlement.totalCents,editions:[cut.id],leg:{amountPhiMicro:settlement.amountPhiMicro}};
  const pending="wildz:studio:order:"+scope;
  const equip={selection:{outfit:first.id,cut:cut.id},checkCurrent(){}};
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",order,pending));
  db.failNextTransactionAfterPuts(2,new Error("closed"));
  await assert.rejects(store.retainPurchase(scope,aliceHandle,[original],order,equip),/closed/);
  assert.deepEqual(await db.read("meta",pending),order);
  assert.deepEqual(await wardrobeStore(db,artifacts).readOpeningStyles(scope,aliceHandle),{outfit:first});
  const transact=db.transaction.bind(db);
  let commits=0;
  db.transaction=(stores,mode,run)=>{
    if(mode==="readwrite" && ++commits>1)throw Error("PWA closed after the first commit");
    return transact(stores,mode,run);
  };
  await wardrobeStore(db,artifacts).retainPurchase(scope,aliceHandle,[original],order,equip);
  assert.equal(commits,1);
  assert.equal(await db.read("meta",pending),null);
  assert.deepEqual(await wardrobeStore(db,artifacts).readOpeningStyles(scope,aliceHandle),{outfit:first,cut});
});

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

test("flight bonuses follow the seven original wing price tiers only",async()=>{
  const {piece}=await import("../src/features/wardrobe/styles");
  const {patternAt}=await import("../src/features/wardrobe/atelier");
  const tiers=new Map<number,number>();
  for(let i=0;i<2000 && tiers.size<7;i++){
    const pattern=patternAt(i,i<2?16+i:0,i%6);
    const {cents,flightBonusPercent}=craftsmanship(piece(alice.digest,"wings",pattern));
    tiers.set(cents,flightBonusPercent);
    assert.equal(craftsmanship(piece(alice.digest,"outfit",pattern)).flightBonusPercent,0);
  }
  assert.deepEqual([...tiers].sort(([a],[b])=>a-b),[[399,5],[599,10],[1197,15],[2394,20],[4788,25],[9975,35],[19950,50]]);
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

import { describeStyleListing, receivePaidStyles, releasePaidStyles, reviewStyleOrder } from "../src/features/wardrobe/checkout";
import { localSale } from "./support/wardrobe-checkout";

test("local two-piece checkout funds the difference, recovers a lost payment and finishes interrupted delivery", async () => {
  const {artifacts,original,purchased,encode}=await fixture();
  const second=pieces[4]!;
  const document=await styleDocument(second);
  const cut=await encode(document,"cut","3");
  const acceptedCut=await encode(await appendReceizPortableAssetOwnership(document,{
    ownerReceizId:aliceHandle,priorHeadReference:"cut",sourceArtifactSha256:cut.artifactSha256
  }),"accepted-cut","6");
  const house=wardrobeStore(createMemoryWildzContinuityDatabase(),artifacts);
  const operator="house/"+alice.digest;
  await house.generate(operator,tailor,first,async()=>original);
  await house.generate(operator,tailor,second,async()=>cut);
  const items=await Promise.all([original,cut].map((source,index)=>
    describeStyleListing(source,tailor,craftsmanship([first,second][index]!).cents,artifacts)));
  const total=items[0]!.cents+items[1]!.cents;
  const {order,state,reopen,assertCurrent,merchant,verifyReservation}=localSale(alice,aliceHandle,tailor,items,total-123);
  assert.throws(()=>reviewStyleOrder(order,bob));
  assert.throws(()=>reviewStyleOrder({...order,items:[items[0]!,items[0]!]},alice));
  assert.equal(JSON.stringify(order).includes(original.exactBytesB64u),false);
  assert.equal((await reopen().funding(order,false)).status,"pending");
  assert.equal(state.checkouts,0);
  const card=await reopen().funding(order,true);
  assert.equal(card.status,"checkout");
  assert.equal(card.topupUsdCents,"123");
  assert.equal((await reopen().funding(order,true)).sessionId,card.sessionId);
  state.cardPaid=true;
  assert.equal((await reopen().funding(order,false)).status,"pending");
  state.cardSettled=true;
  assert.equal((await reopen().funding(order,false)).status,"pending");
  state.balanceCents+=123;
  assert.equal((await reopen().funding(order,false)).status,"ready");
  assert.equal(state.checkouts,1);
  assert.equal(state.sends,0);
  assert.equal(state.authorizations,0);
  state.loseReply=true;
  assert.equal((await reopen().approve(order)).status,"pending");
  state.kai=order.quote.expiresAtKai+1;
  const paid=await reopen().approve(structuredClone(order));
  assert.equal(paid.status,"committed");
  assert.ok(paid.receipt?.schema==="wildz.wallet.connect-transfer-receipt.v1");
  assert.equal(state.authorizations,1);
  assert.equal(state.sends,1);
  assert.equal(state.balanceCents,0);
  assert.equal(state.creditCents,total);
  await assert.rejects(reopen().funding(order,true),/original payment/);
  const sale={order,receipt:paid.receipt,seller:tailor,payment:merchant,scope:operator,closet:house,artifacts,assertCurrent,verifyReservation};
  await assert.rejects(releasePaidStyles(sale),/proceeds/);
  state.observedBySeller=true;
  await assert.rejects(releasePaidStyles(sale),/reservation/);
  state.paid=true;
  const originals=await releasePaidStyles(sale);
  const db=createMemoryWildzContinuityDatabase();
  let interrupted=true,firstClaims=0;
  const delivery=()=>({order,originals,buyer:aliceHandle,scope,artifacts,closet:wardrobeStore(db,artifacts),
    assertCurrent,verifyReservation,ownership:{async claimBearerAsset({artifact}:{artifact:ReceizOpenedArtifact["sealedArtifact"]}){
      const outfit=artifact.artifactSha256===original.artifactSha256;
      if(outfit) firstClaims++;
      else if(interrupted) throw Error("offline");
      const {opened}=await openStyle(outfit?purchased:acceptedCut,artifacts);
      if(opened.sealedArtifact.kind!=="receiz.native-record-seal") throw Error("Missing seal");
      return opened.sealedArtifact;
    }}});
  await assert.rejects(receivePaidStyles({...delivery(),originals:[original,original]}),/edition/);
  assert.equal(firstClaims,0);
  await assert.rejects(receivePaidStyles(delivery()),/offline/);
  assert.deepEqual((await delivery().closet.loadCloset(scope,aliceHandle)).pieces,[first]);
  interrupted=false;
  await receivePaidStyles(delivery());
  await receivePaidStyles({...delivery(),verifyReservation:async()=>{throw Error("offline");}});
  assert.equal(firstClaims,1);
  assert.equal(state.sends,1);
  await delivery().closet.saveEquipped(scope,aliceHandle,{outfit:first.id,cut:second.id});
  state.current=false;
  assert.deepEqual(await delivery().closet.readEquipped(scope,aliceHandle),{outfit:first,cut:second});
});

test("resale pays the player from balance once and verifies the exact new owner on cold reopen", async () => {
  const {artifacts,purchased,sold}=await fixture();
  const seller=wardrobeStore(createMemoryWildzContinuityDatabase(),artifacts);
  await seller.retain(scope,aliceHandle,purchased);
  await seller.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const item=await describeStyleListing(purchased,aliceHandle,655,artifacts);
  const {order,state,reopen,assertCurrent,merchant,verifyReservation}=localSale(bob,bobHandle,aliceHandle,[item],800);
  assert.equal((await reopen().funding(order,true)).status,"ready");
  assert.equal(state.checkouts,0);
  const [paid,duplicate]=await Promise.all([reopen().approve(order),reopen().approve(order)]);
  assert.equal(paid.status,"committed");
  assert.equal(duplicate.status,"committed");
  assert.equal(state.sends,1);
  assert.equal(state.creditCents,655);
  assert.equal(state.balanceCents,145);
  assert.ok(paid.receipt?.schema==="wildz.wallet.connect-transfer-receipt.v1");
  state.observedBySeller=state.paid=true;
  const release={order,receipt:paid.receipt,seller:aliceHandle,payment:merchant,scope,closet:seller,artifacts,assertCurrent,verifyReservation};
  const originals=await releasePaidStyles(release);
  const other=bob.identityRef+"/"+bob.digest;
  const db=createMemoryWildzContinuityDatabase();
  const closet=wardrobeStore(db,artifacts);
  const delivery={order,originals,buyer:bobHandle,scope:other,artifacts,closet,assertCurrent,verifyReservation};
  const claim=(source:typeof sold)=>async()=>{
    const {opened}=await openStyle(source,artifacts);
    if(opened.sealedArtifact.kind!=="receiz.native-record-seal") throw Error("Missing seal");
    return opened.sealedArtifact;
  };
  await assert.rejects(receivePaidStyles({...delivery,ownership:{claimBearerAsset:claim(purchased)}}));
  assert.deepEqual((await closet.loadCloset(other,bobHandle)).pieces,[]);
  await receivePaidStyles({...delivery,ownership:{claimBearerAsset:claim(sold)}});
  await closet.saveEquipped(other,bobHandle,{outfit:first.id});
  assert.deepEqual(await wardrobeStore(db,artifacts).readEquipped(other,bobHandle),{outfit:first});
  await seller.retain(scope,aliceHandle,sold);
  await assert.rejects(releasePaidStyles(release),/changed owners/);
  assert.deepEqual(await seller.readEquipped(scope,aliceHandle),{});
});

test("the reviewed order, active buyer, current quote and approvals must still match before dispatch", async () => {
  const {artifacts,original}=await fixture();
  await assert.rejects(describeStyleListing(original,tailor,1,artifacts));
  const item=await describeStyleListing(original,tailor,craftsmanship(first).cents,artifacts);
  const {order,state,reopen}=localSale(alice,aliceHandle,tailor,[item],800);
  await assert.rejects(reopen().approve({...order,reservationHead:"d".repeat(64)}),/changed/);
  state.current=false;
  await assert.rejects(reopen().approve(order),/Buyer changed/);
  state.current=true;
  state.reserved=false;
  await assert.rejects(reopen().funding(order,true),/reservation/);
  state.reserved=true;
  state.approved=false;
  await assert.rejects(reopen().approve(order),/approval/);
  state.approved=true;
  state.afterConsent=()=>{state.reserved=false;};
  assert.equal((await reopen().approve(order)).status,"failed");
  state.reserved=true;
  state.kai=order.quote.expiresAtKai;
  await assert.rejects(reopen().approve(order),/fresh quote/);
  assert.equal(state.checkouts,0);
  assert.equal(state.sends,0);
});

test("made-to-order styles seal directly to the buyer and reopen from exact offline originals",async()=>{
  const {issuePurchasedDesign}=await import("../src/lib/receiz/wildz-studio-sale");
  const {reviewStudioCart,studioOrder}=await import("../src/features/wardrobe/primary");
  const {artifacts,encode}=await fixture();
  const ids=Object.values(selectedIds(randomLook(pieces,{},()=>0)));
  const cart={character:alice,ids,cents:3385,photo:false};
  const quote={schema:"wildz.market.connect-quote.v128" as const,amountPhiMicro:"3385",usdPerPhiMicrocents:"1000000000000",
    ownerHandle:aliceHandle,priceUsdCents:"3385",issuedAtKai:100,expiresAtKai:220,basisDigest:"b".repeat(64)};
  const order=studioOrder(cart,alice.identityRef,aliceHandle,quote);
  const {orderFor}=reviewStudioCart(cart,alice.identityRef,aliceHandle);
  assert.deepEqual(orderFor(quote),order);
  const renewal={...quote,issuedAtKai:220,expiresAtKai:340};
  assert.deepEqual(orderFor(renewal),studioOrder(cart,alice.identityRef,aliceHandle,renewal));
  assert.notEqual(orderFor(renewal).operationNonce,order.operationNonce);
  assert.throws(()=>orderFor({...quote,ownerHandle:bobHandle}));
  assert.throws(()=>orderFor({...quote,priceUsdCents:"1",amountPhiMicro:"1"}));
  assert.equal(order.leg.recipientHandle,tailor);
  assert.throws(()=>studioOrder({...cart,cents:1},alice.identityRef,aliceHandle,quote));
  assert.throws(()=>studioOrder(cart,bob.identityRef,aliceHandle,quote));
  assert.throws(()=>studioOrder(cart,alice.identityRef,bobHandle,quote));
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:3385,purchaseId:order.purchaseId,
    transferId:"55555555-5555-4555-8555-555555555555",receiptDigest:"f".repeat(64),amountPhiMicro:"3385"} as const;
  const originals=[];
  for(const piece of order.items){
    const doc=await styleDocument(piece,settlement);
    const expected=await encode(doc,piece.id);
    const buyer:Parameters<typeof issuePurchasedDesign>[3]={artifacts,assets:{async createProofObject(input,options){
      assert.equal(doc.ownership.ownerReceizId,aliceHandle);
      assert.deepEqual(input.payload.bytes,serializeReceizPortableAssetDocument(doc));
      assert.equal(options.idempotencyKey,"wildz:studio:1:"+piece.id);
      const {sealedArtifact}=await artifacts.verifyAndOpen(new File(["sealed:"+piece.id+":11"],expected.filename));
      if(sealedArtifact.kind!=="receiz.native-record-seal")throw Error();
      return sealedArtifact;
    }}};
    const result=await issuePurchasedDesign(piece,alice.identityRef,settlement,buyer);
    const source=await openStyle(result,artifacts);
    assert.equal(source.derived.genesisOwnerReceizId,aliceHandle);
    assert.equal(source.derived.appendCount,0);
    originals.push(result);
  }
  const db=createMemoryWildzContinuityDatabase(),closet=wardrobeStore(db,artifacts);
  await assert.rejects(closet.retainPurchase(scope,aliceHandle,originals.slice(1),order));
  await assert.rejects(closet.retainPurchase(scope,bobHandle,originals,order));
  await assert.rejects(closet.retainPurchase(scope,aliceHandle,originals,{...order,purchaseId:"wrong"}));
  assert.equal((await closet.loadCloset(scope,aliceHandle)).pieces.length,0);
  await closet.retainPurchase(scope,aliceHandle,originals,order);
  await closet.retainPurchase(scope,aliceHandle,originals,order);
  await closet.saveEquipped(scope,aliceHandle,selectedIds(randomLook(pieces,{},()=>0)));
  assert.deepEqual(Object.values(selectedIds(await wardrobeStore(db,artifacts).readEquipped(scope,aliceHandle))),ids);
  assert.equal(db.dump().meta.filter(([key])=>String(key).includes("styles:original:")).length,5);
});

test("Studio uses the real SDK buyer seal and its credential-free issuance verification on retry",async t=>{
  const {createWildzReceizBearerClient}=await import("../src/lib/receiz/wildz-receiz-bearer-session");
  const {issuePurchasedDesign}=await import("../src/lib/receiz/wildz-studio-sale");
  const {artifacts,encode}=await fixture();
  const sale={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(first).cents,
    purchaseId:"market:purchase:"+"d".repeat(64),transferId:"55555555-5555-4555-8555-555555555555",
    receiptDigest:"b".repeat(64),amountPhiMicro:"10000"} as const;
  const document=await styleDocument(first,sale);
  const original=await encode(document,first.id);
  const bytes=new TextEncoder().encode("sealed:"+first.id+":11");
  const evidence=(await artifacts.verifyAndOpen(new File([bytes],original.filename))).verification;
  const calls:string[]=[], keys=new Set<string>();
  const session={schema:"wildz.receiz.chat-session.v1",origin:"https://receiz.example",userId:"11111111-1111-4111-8111-111111111111",
    keyId:alice.identityRef,profileHandle:aliceHandle,cookie:"buyer-fixture",issuedAt:Date.now()} as const;
  let deny=true, omitHistory=false;
  const verification=()=>({...evidence,assetContinuity:omitHistory?undefined:evidence.assetContinuity,bundle:{...evidence.bundle,
        signatureV4:{version:1},nativeRecordSeal:{...evidence.bundle?.nativeRecordSeal as object,schema:"receiz.native_record_seal.v1",ownerReceizId:aliceHandle,
          recordId:"record:test",payload:{filename:"wildz-"+first.id+".receizbundle",mimeType:"application/vnd.receiz.portable-asset.v1+json",sha256:original.payloadSha256}},
        receizClaimId:first.id,verifyPath:"/v/test",artifactSha256Basis:original.payloadSha256}});
  const transport:typeof fetch=async(url,init)=>{
    const path=new URL(String(url)).pathname;
    calls.push(path);
    const headers=new Headers(init?.headers);
    assert.equal(init?.redirect,"error");
    assert.equal(init?.cache,"no-store");
    assert.equal(headers.has("authorization"),false);
    const file=(init?.body as FormData).get("file") as File;
    const body=new Uint8Array(await file.arrayBuffer());
    if(path==="/api/document-verify"){
      assert.deepEqual(body,bytes);
      assert.equal(headers.has("cookie"),false);
      if(deny)return Response.json({ok:false},{status:422});
      return Response.json(verification());
    }
    assert.equal(path,"/api/sdk/v1/assets/seal");
    assert.equal(headers.get("cookie"),"receiz_session=buyer-fixture");
    keys.add(headers.get("x-idempotency-key")!);
    assert.deepEqual(body,serializeReceizPortableAssetDocument(document));
    return new Response(bytes,{headers:{"content-type":"application/vnd.receiz.bundle+json",
      "content-disposition":'attachment; filename="actual.receizbundle"',"x-receiz-continuity":"native-record-seal",
      "x-receiz-owner":aliceHandle,"x-receiz-record-id":"record:test","x-receiz-claim-id":first.id,
      "x-receiz-verify-path":"/v/test","x-receiz-signature-version":"4"}});
  };
  const sdk=createWildzReceizBearerClient(session,transport);
  const deliver=()=>issuePurchasedDesign(first,alice.identityRef,sale,{assets:sdk.assets,artifacts:{async verifyAndOpen(){throw Error("Duplicate server open");}}});
  await assert.rejects(deliver);
  assert.deepEqual(calls,["/api/sdk/v1/assets/seal","/api/document-verify"]);
  deny=false;
  const held=await deliver();
  assert.equal(held.artifactSha256,original.artifactSha256);
  assert.deepEqual([...keys],["wildz:studio:1:"+first.id]);
  assert.equal((await openStyle(held,artifacts)).derived.genesisOwnerReceizId,aliceHandle);
  const form=new FormData();form.set("file","bad");
  await assert.rejects(sdk.request("/api/document-verify",{method:"POST",body:form}));
  await assert.rejects(sdk.request("/api/document-verify?extra=1",{method:"POST",body:form}));
  assert.equal(calls.length,4);
  omitHistory=true;
  await assert.rejects(deliver,/complete ownership continuity/);
  const local=createWildzReceizBearerClient(session,transport,"local");
  const before=calls.length;
  // The real pinned local reader must reject the simulated seal.
  await assert.rejects(issuePurchasedDesign(first,alice.identityRef,sale,local));
  assert.deepEqual(calls.slice(before),["/api/sdk/v1/assets/seal"]);
  // Substitute only the fixture signature reader. Keep the real SDK's
  // issuance, payload binding, continuity checks and transport in place.
  const reader=t.mock.method(Object.getPrototypeOf(local),"verifyAndOpenArtifact",async(file:File)=>{
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
    return {verification:verification()};
  });
  await assert.rejects(issuePurchasedDesign(first,alice.identityRef,sale,local),/complete ownership continuity/);
  omitHistory=false;
  assert.deepEqual(await issuePurchasedDesign(first,alice.identityRef,sale,local),held);
  assert.equal(reader.mock.callCount(),2);
  assert.deepEqual(calls.slice(before),Array(3).fill("/api/sdk/v1/assets/seal"));
});

for(const mode of ["reopen","automatic","inline","background","switched"])test('a five-piece random look reviews one wallet snapshot, confirms once, and recovers interrupted delivery · '+mode,async()=>{
  const {studioRequest}=await import('../src/features/wardrobe/studio-request');
  const {mountFrameComponent}=await import('./support/frame-component-harness');
  const {primaryDesigns,studioOrder}=await import('../src/features/wardrobe/primary');
  const {deriveWildzMarketConnectQuoteV128}=await import('../src/lib/receiz/wildz-market-quote-v128');
  const {marketFundingShortfallV128}=await import('../src/lib/receiz/wildz-market-funding-v128');
  const {artifacts,encode}=await fixture();
  let verifications=0;
  const counted:WildsWalletBearerOpenPort={verifyAndOpen(...args){verifications++;return artifacts.verifyAndOpen(...args);}};
  const db=createMemoryWildzContinuityDatabase(),closet=wardrobeStore(db,counted);
  const selection=selectedIds(randomLook(pieces,{},()=>.4));
  const ids=Object.values(selection),cents=reviewPrimary(alice,ids,new Set()).total;
  assert.equal(ids.length,5);
  const cart={character:alice,ids,photo:false,cents};
  const wallet={ok:true,wallet:{userId:"alice",balancePhiMicro:"100000",balanceUsd:"1000.00",quote:{usdPerPhiMicrocents:"1000000000000"}}};
  const quote=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:"alice",ownerHandle:aliceHandle,priceUsdCents:String(cents),currentKai:1});
  const order=studioOrder(cart,alice.identityRef,aliceHandle,quote);
  const pendingKey=()=>'wildz:studio:order:'+scope;
  const readStudioOrder=()=>db.read("meta",pendingKey());
  let sends=0,quotes=0,locks=0,observations=0,deliveries=0,done=false;
  const payment={receipt:{schema:'wildz.wallet.connect-transfer-receipt.v1',attempt:'attempt'},status:'committed'};
  const staged={status:"staged",rail:"settlement",attempt:payment.receipt.attempt,amountPhiMicro:quote.amountPhiMicro,expiresAtKai:121};
  let prepare:()=>Promise<void>=async()=>{throw Error("Missing inline price check");};
  const mount=()=>mountFrameComponent('src/features/wardrobe/StudioPurchase.tsx',['StudioPurchase'],{
    AbortController,setTimeout:(run:typeof prepare,delay:number)=>{assert.equal(delay,0);prepare=run;return 1;},clearTimeout:()=>{},
    Error,db,pendingKey,readStudioOrder,primaryDesigns,studioOrder,css:{},WildzPrice:'price',
    authorizeWildsWalletReadWithIdentity:async()=>{throw Error("unexpected duplicate wallet authorization");},
    createWildzMarketFundingBrowserV128:()=>{throw Error('unnecessary second pricing pass');},
    createWildsWalletConnectPhiPort:({beforeSubmit,studioReview}:{studioReview?:{attemptId:string;staged:unknown};beforeSubmit:(leg:unknown,receipt:unknown)=>Promise<void>})=>({
      submissionPhase:()=>sends?'submitted':'none',
      sendPhi:async(leg:unknown)=>{
        assert.deepEqual(leg,order.leg);
        assert.equal(studioReview?.attemptId,order.leg.attemptId);
        assert.deepEqual(studioReview?.staged,staged);
        await beforeSubmit(leg,payment.receipt);
        sends++;
        return payment;
      },
      observePhi:async()=>{observations++;return payment;}
    }),
    studioRequest:async(...[_owner,_key,_cart,action,extra,options]:Parameters<typeof studioRequest>)=>{
      if(action==='quote'){quotes++;return {quote,staged,topupUsdCents:marketFundingShortfallV128(wallet,quote).toString()};}
      if(action==='lock'){locks++;return {locked:true};}
      assert.equal(action,'deliver');
      const paid={state:'committed',recipient:tailor,buyer:aliceHandle,totalCents:cents,purchaseId:order.purchaseId,
        transferId:'55555555-5555-4555-8555-555555555555',receiptDigest:'f'.repeat(64),amountPhiMicro:quote.amountPhiMicro} as const;
      const complete=async()=>({originals:await Promise.all(order.items.map(async item=>encode(await styleDocument(item,paid),item.id)))});
      if(mode==="reopen"){
        if(!deliveries++)throw Error('Interrupted delivery');
        return complete();
      }
      return studioRequest(_owner,_key,_cart,action,extra,{...options,fetcher:async(_url,init)=>{
        const body=JSON.parse(String(init?.body));
        assert.equal(body.action,"deliver");
        assert.equal(body.attempt,staged.attempt);
        assert.deepEqual(body.quote,quote);
        const headers={"x-wildz-studio-transfer":paid.transferId};
        if(!deliveries++)return new Response('{"originals":[',{headers});
        assert.ok(await readStudioOrder());
        assert.equal(verifications,0);
        return Response.json(await complete(),{headers});
      }});
    },retainPurchase:closet.retainPurchase,saveEquipped:closet.saveEquipped
  });
  let ui=mount();
  let handoffs=0,finished=0;
  const onSettled=mode==="background"||mode==="switched"?()=>{
    handoffs++;
    assert.deepEqual([locks,sends,deliveries,verifications],[1,1,1,0]);
    ui.unmount();
    return {
      checkCurrent(){if(mode==="switched")throw Error("identity changed");},
      finish(saved?:import("../src/features/wardrobe/styles").Look){
        finished++;
        if(saved){assert.deepEqual(selectedIds(saved),selection);done=true;}
      }
    };
  }:undefined;
  const render=(resuming=false)=>{
    const tree=ui.render({cart,owner:aliceHandle,scope,keyId:alice.identityRef,selection,busy:false,onBusy(){},onComplete(){done=true;},resuming,onSettled,
      prepareOnOpen:mode==="inline",details:mode==="inline"?()=>{}:undefined});
    ui.flushEffects();
    return {button:tree.props.children[1].props.children.at(-1).props,note:tree.props.children[0]?.props.children};
  };
  if(mode==="inline"){
    assert.equal(render().button.disabled,true);
    assert.equal(quotes,0);
    await prepare();
    assert.deepEqual([quotes,locks,sends],[1,0,0]);
    assert.ok(!await readStudioOrder());
  }else await render().button.onClick();
  const review=render();
  assert.equal(review.button.children,mode==="inline"?"Buy now":'Confirm purchase',review.note);
  assert.equal(sends,0);
  await Promise.all([review.button.onClick(),review.button.onClick()]);
  if(onSettled)assert.deepEqual([handoffs,finished],[1,1]);
  if(mode==="switched"){
    assert.deepEqual([done,deliveries,sends,verifications],[false,1,1,0]);
    assert.ok(await readStudioOrder());
    assert.deepEqual(await closet.readEquipped(scope,aliceHandle),{});
    return;
  }
  if(mode==="reopen"){
    assert.equal(render().note,'Interrupted delivery');
    assert.ok(await readStudioOrder());
    ui.unmount();ui=mount();
    const resume=render(true);
    assert.equal(resume.button.children,'Check order');
    await resume.button.onClick();
  }
  assert.equal(done,true,render().note);
  assert.deepEqual([quotes,locks,sends,observations,deliveries],[1,1,1,mode==="reopen"?1:0,2]);
  assert.equal(verifications,5);
  assert.deepEqual(selectedIds(await wardrobeStore(db,counted).readEquipped(scope,aliceHandle)),selection);
  assert.equal(verifications,10);
  assert.ok(!await readStudioOrder());
  const reopened=wardrobeStore(db,artifacts);
  const opening=await reopened.readOpeningStyles(scope,aliceHandle);
  assert.deepEqual(selectedIds(opening),selection);
  assert.deepEqual(await reopened.readOpeningStyles(scope,bobHandle),{});
  assert.deepEqual(await reopened.readOpeningStyles(alice.identityRef+"/other",aliceHandle),{});
  const orders=await reopened.readStylePurchases(alice.identityRef,aliceHandle);
  assert.equal(orders.length,1);
  assert.equal(orders[0].purchaseId,order.purchaseId);
  assert.equal(orders[0].totalCents,cents);
  assert.equal(orders[0].amountPhiMicro,quote.amountPhiMicro);
  assert.equal(orders[0].issuedPulse,11);
  assert.deepEqual(orders[0].pieces.map(piece=>piece.id),order.editions);
  assert.deepEqual(await reopened.readStylePurchases(alice.identityRef,bobHandle),[]);
  assert.deepEqual(await reopened.readStylePurchases(bob.identityRef,aliceHandle),[]);
  ui.unmount();
});

test("Trail Bean checkout binds one exact lot, survives cold restore and cannot credit a transfer twice", async()=>{
  const {encode,artifacts}=await fixture();
  const {studioOrder,primaryDesigns}=await import('../src/features/wardrobe/primary');
  const {beanDocument,openBeanDelivery}=await import('../src/features/wardrobe/trail-bean-order');
  const {createOwnerBoundInitialPlayState,serializePlayState,restorePlayState}=await import('../src/features/play/game-state');
  const {deriveWildzMarketConnectQuoteV128}=await import('../src/lib/receiz/wildz-market-quote-v128');
  const cart={character:alice,ids:[],photo:false,cents:17,beans:{quantity:17,lot:"d".repeat(32)}};
  const wallet={ok:true,wallet:{userId:"alice",balancePhiMicro:"0",balanceUsd:"0.00",quote:{usdPerPhiMicrocents:"10000000000"}}};
  const quote=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:"alice",ownerHandle:aliceHandle,priceUsdCents:"17",currentKai:1});
  const order=studioOrder(cart,alice.identityRef,aliceHandle,quote);
  assert.equal(order.leg.recipientHandle,tailor);
  for(const changed of [{photo:true},{ids:["bad"]},{cents:16},{beans:{...cart.beans,quantity:18}},
    {beans:{...cart.beans,lot:"wrong"}},{beans:{...cart.beans,quantity:121},cents:121}]){
    assert.throws(()=>primaryDesigns({...cart,...changed},alice.identityRef,aliceHandle));
  }
  const paid={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:17,purchaseId:order.purchaseId,
    transferId:"55555555-5555-4555-8555-555555555555",receiptDigest:"f".repeat(64),amountPhiMicro:quote.amountPhiMicro} as const;
  const raw=await encode(await beanDocument(order,17,paid),"bean-lot");
  const open=()=>openBeanDelivery(raw,cart,alice.identityRef,aliceHandle,quote,artifacts);
  const delivered=await open();
  const state=createOwnerBoundInitialPlayState(aliceHandle);
  const next=delivered.credit(state);
  assert.equal(next.beans,state.beans+17);
  assert.equal(next.fusionSparks,state.fusionSparks);
  assert.equal(next.inventory,state.inventory);
  assert.equal(next.beanPurchases?.[paid.transferId],raw.artifactSha256);
  assert.throws(()=>delivered.credit(createOwnerBoundInitialPlayState(bobHandle)));
  const restored=restorePlayState(serializePlayState(next),aliceHandle);
  assert.equal((await open()).credit(restored),restored);
  await assert.rejects(openBeanDelivery(raw,{...cart,beans:{quantity:17,lot:"e".repeat(32)}},alice.identityRef,aliceHandle,quote,artifacts));
  await assert.rejects(openBeanDelivery({...raw,artifactSha256:"0".repeat(64)},cart,alice.identityRef,aliceHandle,quote,artifacts));
  await assert.rejects(beanDocument(order,17,{...paid,totalCents:1}));
});

test('Check order reopens a blocked five-piece purchase without sending until a fresh confirmation',async()=>{
  const {mountFrameComponent}=await import('./support/frame-component-harness');
  const {primaryDesigns,studioOrder}=await import('../src/features/wardrobe/primary');
  const {createWildsWalletConnectPhiPort:port}=await import('../src/features/play/wallet/wilds-wallet-connect-phi-port');
  const {deriveWildzMarketConnectQuoteV128}=await import('../src/lib/receiz/wildz-market-quote-v128');
  const {artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),closet=wardrobeStore(db,artifacts);
  const selection=selectedIds(randomLook(pieces,{},()=>.4)),ids=Object.values(selection);
  const cents=reviewPrimary(alice,ids,new Set()).total;
  const cart={character:alice,ids,photo:false,cents},keyId=alice.identityRef;
  const review=(pulse:number)=>{
    const wallet={ok:true,wallet:{userId:"alice",balancePhiMicro:String(100000+pulse),balanceUsd:"1000.00",quote:{usdPerPhiMicrocents:"1000000000000"}}};
    const quote=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:'alice',ownerHandle:aliceHandle,priceUsdCents:String(cents),currentKai:pulse});
    return {quote,staged:{status:'staged',rail:'settlement',attempt:'v3.attempt-'+pulse,amountPhiMicro:quote.amountPhiMicro,expiresAtKai:pulse+120},topupUsdCents:'0'};
  };
  const initial=review(1),old=studioOrder(cart,keyId,aliceHandle,initial.quote);
  const pendingKey=()=>'wildz:studio:order:'+scope,readStudioOrder=()=>db.read("meta",pendingKey());
  await db.transaction(['meta'],'readwrite',tx=>tx.put('meta',{cart,selection,...initial,purchaseId:old.purchaseId},pendingKey()));
  let saved:unknown={schema:'wildz.wallet.connect-phi-recovery.v1',ownerHandle:aliceHandle,keyId,
    entries:[{phase:'submitted',leg:old.leg,attempt:initial.staged.attempt}]};
  let sends=0,locks=0,reads=0,consents=0,done=false;
  const mount=()=>mountFrameComponent('src/features/wardrobe/StudioPurchase.tsx',['StudioPurchase'],{
    Error,db,pendingKey,readStudioOrder,primaryDesigns,studioOrder,css:{},WildzPrice:'price',
    authorizeWildsWalletReadWithIdentity:async()=>true,
    createWildsWalletConnectPhiPort:(input:Parameters<typeof port>[0])=>port({...input,
      store:{load:()=>saved,write:(_,record)=>{saved=record;},withLock:(_,work)=>work()},
      authorization:{authorize:async()=>{consents++;return {artifact:'synthetic',challenge:{}};}},
      fetcher:async path=>{
        assert.equal(path,'/api/wilds/wallet/transfer/execute');
        sends++;return Response.json({status:'unknown'},{status:202});
      }}),
    studioRequest:async(_owner:string,_key:string,_cart:unknown,action:string,body:{quote:typeof initial.quote})=>{
      if(action==='lock'){locks++;return {locked:true};}
      assert.equal(action,'deliver');
      if(!sends)return {review:review(201+100*reads++)};
      const order=studioOrder(cart,keyId,aliceHandle,body.quote);
      const paid={state:'committed',recipient:tailor,buyer:aliceHandle,totalCents:cents,purchaseId:order.purchaseId,
        transferId:'55555555-5555-4555-8555-555555555555',receiptDigest:'f'.repeat(64),amountPhiMicro:order.leg.amountPhiMicro} as const;
      return {originals:await Promise.all(order.items.map(async item=>encode(await styleDocument(item,paid),item.id)))};
    },retainPurchase:closet.retainPurchase,saveEquipped:closet.saveEquipped
  });
  let ui=mount();
  const render=()=>{
    const tree=ui.render({cart,owner:aliceHandle,scope,keyId,selection,busy:false,onBusy(){},onComplete(){done=true;},resuming:true});
    ui.flushEffects();
    return {button:tree.props.children[1].props.children.at(-1).props,note:tree.props.children[0].props.children};
  };
  for(let i=0;i<2;i++){
    if(i){ui.unmount();ui=mount();}
    const check=render();
    assert.equal(check.button.children,'Check order');
    await check.button.onClick();
    assert.equal(render().button.children,'Confirm purchase',render().note);
    assert.deepEqual([locks,sends,consents],[0,0,0]);
  }
  const confirm=render().button;
  await Promise.all([confirm.onClick(),confirm.onClick()]);
  assert.equal(done,true,render().note);
  assert.deepEqual([locks,sends,consents],[1,1,1]);
  assert.deepEqual(selectedIds(await closet.readEquipped(scope,aliceHandle)),selection);
  assert.ok(!await readStudioOrder());
  ui.unmount();
});

test("Studio reuses authenticated sessions and renews only explicit pre-action challenges once",async()=>{
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const cart={character:alice,ids:[first.id],photo:false,cents:399};
  const challenge=()=>Response.json({code:"STUDIO_WALLET_SESSION_REQUIRED",error:"Reconnect"},{status:401});
  let renewals=0;
  const status:string[]=[];
  const bodies:string[]=[];
  const replies=[Response.json({quote:1}),challenge(),Response.json({originals:[]}),challenge(),challenge(),
    challenge(),challenge(),Response.json({error:"Wrong owner"},{status:403})];
  const options={
    onRefresh:()=>status.push("connecting"),onRefreshed:()=>status.push("connected"),
    authorize:async(key:string)=>{assert.equal(key,alice.identityRef);renewals++;return true;},
    fetcher:async(_input:RequestInfo|URL,init?:RequestInit)=>{
      assert.ok(init?.signal);
      bodies.push(String(init.body));
      return replies.shift()!;
    }
  };
  const request=(action:"quote"|"deliver"|"lock"|"release")=>
    studioRequest(aliceHandle,alice.identityRef,cart,action,{attempt:"original"},options);
  assert.deepEqual(await request("quote"),{quote:1});
  assert.equal(renewals,0);
  await request("deliver");
  assert.equal(renewals,1);
  assert.deepEqual(status,["connecting","connected"]);
  assert.equal(bodies[1],bodies[2]);
  await assert.rejects(request("quote"),/Reconnect/);
  for(const action of ["lock","release"] as const)await assert.rejects(request(action),/Reconnect/);
  await assert.rejects(request("deliver"),/Wrong owner/);
  assert.equal(renewals,2);
  assert.equal(bodies.length,8);
});

test("automatic recovery stops at a changed order, a conflicting transfer, or two retries and never retries other actions",async()=>{
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const cart={character:alice,ids:[first.id],photo:false,cents:399};
  let calls=0,checks=0;
  const options={resumeDelivery:async()=>{checks++;return true;},fetcher:async()=>{calls++;return new Response(null,{status:503});}};
  for(const action of ["lock","release","quote","portrait"] as const)
    await assert.rejects(studioRequest(aliceHandle,alice.identityRef,cart,action,{},options));
  const deliver=(overrides:NonNullable<Parameters<typeof studioRequest>[5]>)=>
    studioRequest(aliceHandle,alice.identityRef,cart,"deliver",{attempt:"original"},{...options,...overrides});
  await assert.rejects(deliver({fetcher:async()=>Response.json({error:"Wrong owner"},{status:409})}),/Wrong owner/);
  assert.deepEqual([calls,checks],[4,0]);
  await assert.rejects(deliver({resumeDelivery:async()=>false}),/interrupted/);
  assert.equal(calls,5);
  await assert.rejects(deliver({}),/interrupted/);
  assert.deepEqual([calls,checks],[8,2]);
  let n=0;
  await assert.rejects(deliver({fetcher:async()=>new Response(n++?"{}":"{",{headers:{"x-wildz-studio-transfer":String(n)}})}),/transfer changed/);
  assert.equal(n,2);
});

test("replacing a preview cancels only its quote and leaves delivery intact",async()=>{
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const cart={character:alice,ids:[first.id],photo:false,cents:399};
  const preview=new AbortController();
  const calls:string[]=[];
  const options={quoteSignal:preview.signal,fetcher:async(_url:RequestInfo|URL,init?:RequestInit)=>{
    const {action}=JSON.parse(String(init?.body));
    calls.push(action);
    if(action==="quote")preview.abort();
    init?.signal?.throwIfAborted();
    return Response.json({action});
  }};
  await assert.rejects(studioRequest(aliceHandle,alice.identityRef,cart,"quote",{},options));
  assert.deepEqual(await studioRequest(aliceHandle,alice.identityRef,cart,"deliver",{attempt:"original"},options),{action:"deliver"});
  assert.deepEqual(calls,["quote","deliver"]);
});

test("a stalled Studio response returns to the same order without replaying the request",async t=>{
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const cart={character:alice,ids:[first.id],photo:false,cents:399};
  const deadlines:number[]=[];
  t.mock.method(AbortSignal,"timeout",(ms:number)=>{deadlines.push(ms);return AbortSignal.abort();});
  let calls=0;
  const fetcher=async(_input:RequestInfo|URL,init?:RequestInit)=>{
    calls++;init?.signal?.throwIfAborted();throw Error("Expected request deadline");
  };
  await assert.rejects(studioRequest(aliceHandle,alice.identityRef,cart,"quote",{},{fetcher}),/No payment was sent/);
  await assert.rejects(studioRequest(aliceHandle,alice.identityRef,cart,"deliver",{attempt:"original"},{fetcher}),/Check order/);
  assert.deepEqual(deadlines,[12000,30000]);
  assert.equal(calls,2);
});

test("Studio reports settlement before the slowest piece, keeps cart order and rejects a partial or non-JSON delivery",async()=>{
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const {streamStudioOutfit}=await import("../src/lib/receiz/wildz-studio-sale");
  const items=reviewPrimary(alice,Object.values(selectedIds(randomLook(pieces,{},()=>.4))),new Set()).items;
  const cart={character:alice,ids:items.map(item=>item.id),photo:false,cents:priceLook(Object.fromEntries(items.map(i=>[i.category,i])),[]).total};
  const id="55555555-5555-4555-8555-555555555555";
  let release!:()=>void,started=0;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  const reported:string[]=[];
  const deliver=(response:Response)=>studioRequest(aliceHandle,alice.identityRef,cart,"deliver",{attempt:"original"},{
    fetcher:async()=>response,onPaid:transfer=>reported.push(transfer)
  });
  const pending=deliver(streamStudioOutfit(id,items,async item=>{
    started++;if(item===items[0])await hold;return item.id;
  }));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started,5);
  assert.deepEqual(reported,[id]);
  release();
  assert.deepEqual((await pending).originals,cart.ids);
  await assert.rejects(deliver(streamStudioOutfit(id,items,async item=>{
    if(item===items[3])throw Error("failed seal");return item.id;
  })),/Payment verified/);
  await assert.rejects(deliver(new Response("Gateway timeout",{status:504})),/same order/);
  assert.deepEqual(reported,[id,id]);
});

test("13 Sovereign pieces start together, survive the old cutoff and resume only missing editions",async t=>{
  const {inspiration}=await import("../src/features/wardrobe/atelier");
  const {styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {extendedCodes}=await import("../src/features/wardrobe/styles");
  const {streamStudioOutfit}=await import("../src/lib/receiz/wildz-studio-sale");
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const {items,total}=priceLook(styleSet(alice.digest,inspiration(alice),{},new Set(),new Set(),17,undefined,()=>0),[]);
  const ids=items.map(item=>item.id);
  assert.deepEqual([items.length,total],[13,131850]);
  const cart={character:alice,ids,designs:extendedCodes(items),photo:false,cents:total};
  const transfer="55555555-5555-4555-8555-555555555555";
  const requests:string[][]=[],progress:number[]=[],paid:string[]=[];
  let release!:()=>void,started=0;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  t.mock.timers.enable({apis:["setTimeout"]});
  const task=studioRequest(aliceHandle,alice.identityRef,cart,"deliver",{attempt:"original"},{
    onPaid:id=>paid.push(id),onProgress:n=>progress.push(n),resumeDelivery:async()=>true,
    fetcher:async(_url,init)=>{
      const {action,remaining,attempt}=JSON.parse(String(init?.body));
      assert.deepEqual([action,attempt],["deliver","original"]);
      requests.push(remaining);
      return streamStudioOutfit(transfer,items,async item=>{
        started++;
        if(requests.length===1 && item.id===ids[0])await gate;
        return item.id;
      },remaining);
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started,13);
  assert.equal(progress.at(-1),12);
  t.mock.timers.tick(19_000);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(500);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,1);
  t.mock.timers.tick(80_000);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(500);
  assert.deepEqual((await task).originals,ids);
  release();
  assert.deepEqual(requests,[ids,[ids[0]]]);
  assert.equal(started,14);
  assert.deepEqual(paid,[transfer]);
  assert.deepEqual(progress,ids.map((_,i)=>i+1));
  assert.throws(()=>streamStudioOutfit(transfer,items,async()=>null,["foreign"]));
  assert.throws(()=>streamStudioOutfit(transfer,items,async()=>null,[ids[0],ids[0]]));
});

for(const journal of ["lost","unreadable"])test(`a paid Studio order with a ${journal} send journal recovers by its exact attempt without another payment`,async()=>{
  const {mountFrameComponent}=await import("./support/frame-component-harness");
  const {primaryDesigns,studioOrder}=await import("../src/features/wardrobe/primary");
  const {deriveWildzMarketConnectQuoteV128}=await import("../src/lib/receiz/wildz-market-quote-v128");
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const {streamStudioOutfit}=await import("../src/lib/receiz/wildz-studio-sale");
  const {artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),closet=wardrobeStore(db,artifacts);
  const selection=selectedIds(randomLook(pieces,{},()=>.4));
  const ids=Object.values(selection),cents=reviewPrimary(alice,ids,new Set()).total;
  const cart={character:alice,ids,photo:false,cents};
  const wallet={ok:true,wallet:{userId:"alice",balancePhiMicro:"100000",balanceUsd:"1000.00",quote:{usdPerPhiMicrocents:"1000000000000"}}};
  const quote=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:"alice",ownerHandle:aliceHandle,priceUsdCents:String(cents),currentKai:1});
  const order=studioOrder(cart,alice.identityRef,aliceHandle,quote);
  const staged={attempt:"v3.exact.saved.attempt"};
  const pendingKey=()=>"wildz:studio:order:"+scope;
  const readStudioOrder=()=>db.read("meta",pendingKey());
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{cart,selection,quote,staged,purchaseId:order.purchaseId},pendingKey()));
  const paid={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:cents,purchaseId:order.purchaseId,
    transferId:"55555555-5555-4555-8555-555555555555",receiptDigest:"f".repeat(64),amountPhiMicro:quote.amountPhiMicro} as const;
  const actions:string[]=[];
  let done=false;
  const ui=mountFrameComponent("src/features/wardrobe/StudioPurchase.tsx",["StudioPurchase"],{
    Error,db,pendingKey,readStudioOrder,primaryDesigns,studioOrder,css:{},WildzPrice:"price",
    createWildsWalletConnectPhiPort:()=>({submissionPhase:()=>{if(journal==="unreadable")throw SyntaxError("Invalid JSON");return "none";},sendPhi:()=>{actions.push("send");throw Error("unexpected payment");}}),
    studioRequest:(...[owner,key,cart,action,extra,options]:Parameters<typeof studioRequest>)=>studioRequest(owner,key,cart,action,extra,{
      ...options,fetcher:async(_url,init)=>{
        const body=JSON.parse(String(init?.body));actions.push(body.action);
        assert.equal(body.attempt,staged.attempt);
        return streamStudioOutfit(paid.transferId,order.items,async item=>encode(await styleDocument(item,paid),item.id));
      }
    }),
    prepareOriginal:closet.prepareOriginal,retainPurchase:closet.retainPurchase
  });
  const render=()=>ui.render({cart,owner:aliceHandle,scope,keyId:alice.identityRef,selection,busy:false,onBusy(){},onComplete(){done=true;},resuming:true,prepareOnOpen:true});
  render();ui.flushEffects();
  for(let i=0;i<100&&!done;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(done,true,render().props.children[0].props.children);
  assert.deepEqual(actions,["deliver"]);
  assert.ok(!await readStudioOrder());
  assert.deepEqual(selectedIds(await wardrobeStore(db,artifacts).readEquipped(scope,aliceHandle)),selection);
  ui.unmount();
});

test("pre-purchase identity reopens later Studio deliveries once, offline, without checkout or lost custody",async()=>{
  const {restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {studioDigest,PHOTO_FACE_CENTS}=await import("../src/features/wardrobe/primary");
  const {photoPassDocument,passKey,openPhotoPass}=await import("../src/features/wardrobe/photo-pass");
  const {artifacts,encode}=await fixture();
  const purchased=[first,pieces[4]];
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,
    totalCents:purchased.reduce((n,item)=>n+craftsmanship(item).cents,0),purchaseId:"market:purchase:"+"1".repeat(64),
    transferId:"55555555-5555-4555-8555-555555555555",receiptDigest:"f".repeat(64),amountPhiMicro:"3385"} as const;
  const rows=await Promise.all(purchased.map(async item=>{
    const original=await encode(await styleDocument(item,settlement),item.id);
    return {id:item.id,payloadSha256:original.payloadSha256,bytes:original.exactBytesB64u};
  }));
  const id=studioDigest(["photo-face",alice.identityRef]);
  const pass=await encode(await photoPassDocument(alice.identityRef,{...settlement,totalCents:PHOTO_FACE_CENTS,
    purchaseId:"market:purchase:"+"2".repeat(64),transferId:"75555555-5555-4555-8555-555555555555"}),id);
  const photo={id,payloadSha256:pass.payloadSha256,bytes:pass.exactBytesB64u};
  const db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,artifacts);
  const refresh=(originals:unknown[],owner=aliceHandle,signal=new AbortController().signal)=>restoreStudio(alice,owner,signal,store,async(url,init)=>{
    assert.equal(init?.method??"GET","GET");
    assert.equal(new URL(String(url),"https://wildz.quest").pathname,"/api/wilds/wardrobe/restore");
    return Response.json({originals});
  });
  assert.equal(await refresh([rows[0]]),false);
  assert.equal(await refresh([...rows,photo],bobHandle),false);
  assert.equal(await refresh([...rows,photo],aliceHandle,AbortSignal.abort()),false);
  assert.equal(await refresh([rows[0],{...rows[1],bytes:rows[0].bytes}]),false);
  assert.equal(db.dump().meta.length,0);
  const repeated=await Promise.all([refresh([...rows,photo]),refresh([...rows,photo])]);
  assert.equal(repeated.filter(Boolean).length,1);
  const reopened=wardrobeStore(db,artifacts);
  await assert.rejects(restoreStudio(alice,aliceHandle,new AbortController().signal,reopened,async url=>{
    const requested=new URL(String(url),"https://wildz.quest").searchParams.getAll("edition");
    assert.ok(!requested.includes(id) && !requested.includes(first.id));
    throw Error("offline");
  }),/offline/);
  assert.equal((await reopened.loadCloset(scope,aliceHandle)).pieces.length,2);
  assert.equal((await reopened.readStylePurchases(alice.identityRef,aliceHandle)).length,1);
  assert.equal((await openPhotoPass(await db.read("meta",passKey(alice.identityRef)),alice.identityRef,aliceHandle,undefined,artifacts)).artifactSha256,pass.artifactSha256);
  const held=await reopened.heldStyle(scope,aliceHandle,first.id);
  const successor=await appendReceizPortableAssetOwnership(await styleDocument(first,settlement),{
    ownerReceizId:bobHandle,priorHeadReference:first.id,sourceArtifactSha256:held.original.artifactSha256});
  await reopened.retain(scope,aliceHandle,await encode(successor,"resale","15"));
  assert.equal(await refresh(rows),false);
  assert.deepEqual((await reopened.loadCloset(scope,aliceHandle)).pieces.map(item=>item.id),[purchased[1].id]);
});

for(const via of ["reconnect","slow stream"])test("paid delivery picks up 13 recovered originals without reopening · "+via,async t=>{
  const {watchPaidStyles,restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {studioRequest}=await import("../src/features/wardrobe/studio-request");
  const {styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {inspiration}=await import("../src/features/wardrobe/atelier");
  const {extendedCodes}=await import("../src/features/wardrobe/styles");
  const {artifacts,encode}=await fixture();
  let opens=0,active=0,peak=0;
  const keyId=alice.identityRef, db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,{
    async verifyAndOpen(file){
      opens++;
      peak=Math.max(peak,++active);
      try {
        await new Promise<void>(resolve=>setImmediate(resolve));
        return await artifacts.verifyAndOpen(file);
      } finally {active--;}
    }
  });
  const look=styleSet(alice.digest,inspiration(alice),{},new Set(),new Set(),17,undefined,()=>0);
  const {items,total}=priceLook(look,[]),ids=items.map(p=>p.id);
  const cart={character:alice,ids,designs:extendedCodes(items),photo:false,cents:total};
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:total,
    purchaseId:"market:purchase:"+"6".repeat(64),transferId:"35555555-5555-4555-8555-555555555555",
    receiptDigest:"a".repeat(64),amountPhiMicro:"3000"} as const;
  const rows=await Promise.all(items.map(async item=>{
    const original=await encode(await styleDocument(item,settlement),item.id);
    return {id:item.id,payloadSha256:original.payloadSha256,bytes:original.exactBytesB64u};
  }));
  const firstRow=await encode(await styleDocument(items[0],settlement),ids[0]);
  const key="wildz:studio:order:"+scope;
  const order={purchaseId:settlement.purchaseId,transferId:settlement.transferId,total,editions:ids,leg:{amountPhiMicro:settlement.amountPhiMicro}};
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",order,key));
  const events=new EventTarget();
  let requests=0,lookups=0,closed=false;
  t.mock.timers.enable({apis:["setTimeout"]});
  const pending=studioRequest(aliceHandle,keyId,cart,"deliver",{attempt:"original"},{
    onProgress:(_count,original)=>store.prepareOriginal(original),
    watch:(key,owner,ids,signal,ready,parts)=>watchPaidStyles(key,owner,ids,signal,ready,parts,events,store,async(url,init)=>{
      assert.equal(init?.method??"GET","GET");
      assert.deepEqual(new URL(String(url),"https://wildz.quest").searchParams.getAll("edition"),cart.ids.slice(1));
      lookups++;
      return Response.json({originals:rows.slice(lookups===1?2:1).reverse()});
    }),
    fetcher:async(_url,init)=>{
      requests++;
      assert.equal(JSON.parse(String(init?.body)).action,"deliver");
      return new Response(new ReadableStream({start(controller){
        if(via==="slow stream")
          controller.enqueue(new TextEncoder().encode(JSON.stringify({id:ids[0],original:firstRow})+"\n"));
        init!.signal!.addEventListener("abort",()=>{closed=true;controller.close();});
      }}),{headers:{"content-type":"application/x-ndjson","x-wildz-studio-transfer":order.transferId}});
    }
  });
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await flush();
  if(via==="reconnect"){
    assert.equal(await restoreStudio(alice,aliceHandle,new AbortController().signal,store,async url=>{
      const query=new URL(String(url),"https://wildz.quest").searchParams;
      return Response.json(query.has("discover")?{originals:[],hints:ids}:{originals:rows});
    }),true);
    assert.equal(peak,4);
    assert.equal(opens,13);
    events.dispatchEvent(new Event("wildz:studio:restored:"+keyId));
  }else{
    for(let i=0;i<20 && !opens;i++)await flush();
    assert.equal(opens,1);
    t.mock.timers.tick(5000);
    await flush();
    assert.equal(closed,false);
    assert.equal((await store.loadCloset(scope,aliceHandle)).pieces.length,0);
    t.mock.timers.tick(12000);
    await flush();
    assert.equal(lookups,2);
  }
  const {originals}=await pending;
  assert.equal(originals==="held",via==="reconnect");
  assert.equal(closed,true);
  await assert.rejects(wardrobeStore(db,artifacts).retainPurchase(scope,aliceHandle,originals,{...order,transferId:"another"}));
  assert.ok(await db.read("meta",key));
  let commits=0;
  const transact=db.transaction.bind(db);
  db.transaction=(stores,mode,run)=>{
    if(mode==="readwrite")commits++;
    return transact(stores,mode,run);
  };
  assert.deepEqual(await store.retainPurchase(scope,aliceHandle,originals,order,{selection:selectedIds(look),checkCurrent(){}}),look);
  assert.equal(commits,1);
  if(via==="slow stream")assert.equal(opens,13);
  assert.ok(!await db.read("meta",key));
  assert.deepEqual(await wardrobeStore(db,artifacts).readOpeningStyles(scope,aliceHandle),look);
  t.mock.timers.tick(120000);
  await flush();
  assert.deepEqual([requests,lookups],[1,via==="reconnect"?0:2]);
});

test("signature cuts and pigments vary by explorer without rewriting a sold first-series recipe",async()=>{
  const {inspiration,patternAt,styleSlots,isSignature}=await import("../src/features/wardrobe/atelier");
  const {piece,designCode,fromDesignCode}=await import("../src/features/wardrobe/styles");
  const {styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {bodyGeometry,flightWingGeometry}=await import("../src/features/wardrobe/adornments");
  const original=piece("a".repeat(64),"outfit",18665127);
  assert.deepEqual(original,{origin:"a".repeat(64),category:"outfit",pattern:18665127,
    id:"f682a3efe30a64609d6574d3a4a9f720b88732fe696da2318ea09bf75fb32a28",
    name:"Sovereign Jersey",color:"#3f26c7",contrast:"#ffcf63",profile:"atlas-rover"});
  assert.equal(isSignature(patternAt(inspiration(alice,undefined,true),17,5)),false);
  const colors=new Set<string>(),cuts=new Set<string>();
  for(let i=0;i<128;i++){
    const player=explorer(i.toString(16).padStart(64,"0"));
    const pattern=patternAt(inspiration(player),17,5);
    const item=piece(player.digest,"outfit",pattern);
    assert.ok(isSignature(pattern));
    assert.equal(item.name,original.name);
    assert.deepEqual(fromDesignCode(designCode(item)),item);
    colors.add(item.color+item.contrast);
    const jacket=bodyGeometry(false,undefined,undefined,undefined,undefined,item);
    cuts.add(jacket.getAttribute("position").array.join(","));
    jacket.dispose();
  }
  assert.equal(colors.size,128);
  assert.equal(cuts.size,128);
  const pattern=patternAt(inspiration(alice),17,5);
  const wings=piece(alice.digest,"wings",pattern);
  const matched=styleSet(alice.digest,inspiration(bob),{wings},new Set(),new Set(),-1,wings);
  assert.ok(styleSlots.every(slot=>matched[slot]?.pattern===pattern));
  const rig=flightWingGeometry(wings);
  const reloaded=flightWingGeometry(fromDesignCode(designCode(wings)));
  const other=flightWingGeometry(piece(bob.digest,"wings",pattern));
  assert.deepEqual(rig.getAttribute("position").array,reloaded.getAttribute("position").array);
  assert.notDeepEqual(rig.getAttribute("position").array,other.getAttribute("position").array);
  for(const geometry of [rig,reloaded,other])geometry.dispose();
});

test("personal racks cover thirteen paid slots, remain stable and isolate explorers and creature palettes",async()=>{
  const {styleSlots,designCode,fromDesignCode,extendedCodes}=await import("../src/features/wardrobe/styles");
  const {inspiration,themes,patternAt}=await import("../src/features/wardrobe/atelier");
  const {browseEditions,sortEditions,styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {sealCollectedCard}=await import("../src/features/play/portable-card");
  const {creatureForms}=await import("../src/features/play/creature-catalog");
  const {primaryDesigns}=await import("../src/features/wardrobe/primary");
  const card=sealCollectedCard({formId:creatureForms.find(entry=>entry.stage===1)!.id,ownerReceizId:aliceHandle,
    encounterId:"personal-studio",capturedAt:"2026-01-01T00:00:00.000Z"});
  const source=inspiration(alice,card);
  assert.equal(source,inspiration(structuredClone(alice),structuredClone(card)));
  assert.notEqual(source,inspiration(alice));
  assert.notEqual(source,inspiration(bob,card));
  const all=styleSlots.flatMap(slot=>browseEditions(alice.digest,source,slot,[],new Set(),-1));
  for(const slot of styleSlots){
    const rack=browseEditions(alice.digest,source,slot,pieces,new Set(),-1);
    const paged=Array.from({length:Math.ceil(rack.length/12)},(_,page)=>
      browseEditions(alice.digest,source,slot,pieces,new Set(),-1,page)).flat();
    assert.deepEqual(paged,rack);
  }
  assert.equal(styleSlots.length,13);
  assert.equal(themes.length,18);
  assert.equal(new Set(all.map(p=>p.id)).size,1404);
  for(const item of all){
    assert.ok(craftsmanship(item).cents>0);
    assert.deepEqual(fromDesignCode(designCode(item)),item);
    assert.match(item.color,/^#[a-f0-9]{6}$/);
    assert.notEqual(item.id,fromDesignCode(designCode(item).replace(alice.digest,bob.digest)).id);
  }
  const ranked=sortEditions(all,"price");
  assert.equal(craftsmanship(ranked.at(-1)!).cents,19950);
  const locked=new Set(["outfit"] as const);
  const look=styleSet(alice.digest,source,{outfit:first},locked,new Set(),17,undefined,()=>0);
  assert.equal(look.outfit,first);
  assert.equal(look.wings!.pattern,patternAt(source,17,0));
  const issued=new Set([look.wings!.id]);
  assert.ok(!browseEditions(alice.digest,source,"wings",[],issued,-1).some(row=>issued.has(row.id)));
  const {items,total}=priceLook(look,[]);
  const ids=items.map(i=>i.id), designs=extendedCodes(items);
  const cart={character:alice,ids,designs,cents:total,photo:false};
  assert.deepEqual(primaryDesigns(cart,alice.identityRef,aliceHandle).items,items);
  assert.throws(()=>primaryDesigns({...cart,cents:total-1},alice.identityRef,aliceHandle));
  assert.throws(()=>reviewPrimary(alice,ids,issued,designs));
  assert.throws(()=>reviewPrimary(alice,ids,new Set(),designs.slice(1)));
  assert.throws(()=>reviewPrimary(bob,ids,new Set(),designs));
  assert.throws(()=>reviewPrimary(alice,ids,new Set(),[...designs,designs[0]]));
});

test("expanded designs restore across lookup pages only as a complete verified order, then equip and reopen offline",async()=>{
  const {inspiration}=await import("../src/features/wardrobe/atelier");
  const {styleSet,previewDesigns}=await import("../src/features/wardrobe/studio-catalog");
  const {extendedCodes}=await import("../src/features/wardrobe/styles");
  const {restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {fieldLookHint}=await import("../src/features/wardrobe/field-look");
  const {sanitizePublicWildzProfile}=await import("../src/features/profile/public-profile");
  const {artifacts,encode}=await fixture();
  const look=styleSet(alice.digest,inspiration(alice),{outfit:first},new Set(["outfit"]),new Set(),16,undefined,()=>0);
  const selection=selectedIds(look),{items,total}=priceLook(look,[]);
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:total,
    purchaseId:"market:purchase:"+"3".repeat(64),transferId:"25555555-5555-4555-8555-555555555555",
    receiptDigest:"f".repeat(64),amountPhiMicro:"3385"} as const;
  const rows=await Promise.all(items.map(async item=>{
    const original=await encode(await styleDocument(item,settlement),item.id);
    return {id:item.id,payloadSha256:original.payloadSha256,bytes:original.exactBytesB64u};
  }));
  const hints=[...Array.from({length:20},(_,i)=>i.toString(16).padStart(64,"0")),...rows.map(r=>r.id)];
  const db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,artifacts);
  await store.saveDraft(scope,selection,extendedCodes(items));
  const draft=await store.loadCloset(scope,aliceHandle);
  assert.equal(previewDesigns(alice.digest,draft.designs,draft.issued).length,12);
  await assert.rejects(store.saveEquipped(scope,aliceHandle,selection));
  let reading=0,peakReads=0;
  const refresh=(complete:boolean)=>restoreStudio(alice,aliceHandle,new AbortController().signal,store,async url=>{
    const query=new URL(String(url),"https://wildz.quest").searchParams;
    const ids=query.getAll("edition");
    assert.ok(ids.length<=21);
    peakReads=Math.max(peakReads,++reading);
    await new Promise<void>(resolve=>setImmediate(resolve));
    reading--;
    return Response.json({originals:rows.filter((r,i)=>ids.includes(r.id) && (complete||i<12)),hints:query.has("discover")?hints:[]});
  });
  assert.equal(await refresh(false),false);
  assert.equal((await store.loadCloset(scope,aliceHandle)).pieces.length,0);
  assert.equal(await refresh(true),true);
  assert.equal(peakReads,2);
  const localOrder={purchaseId:settlement.purchaseId,total,editions:items.map(item=>item.id),leg:{amountPhiMicro:settlement.amountPhiMicro}};
  const key="wildz:studio:order:"+scope;
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",localOrder,key));
  await assert.rejects(store.retainPurchase(scope,aliceHandle,"held",{...localOrder,total:total+1}));
  assert.ok(await db.read("meta",key));
  assert.deepEqual(await store.retainPurchase(scope,aliceHandle,"held",localOrder,{selection,checkCurrent(){}}),look);
  assert.ok(!await db.read("meta",key));
  assert.deepEqual(await store.saveEquipped(scope,aliceHandle,selection),look);
  const reopened=wardrobeStore(db,artifacts);
  const transact=db.transaction.bind(db), read=db.read.bind(db);
  let reads=0;
  db.transaction=(stores,mode,run)=>{assert.equal(mode,"readonly");reads++;return transact(stores,mode,run);};
  db.read=(store,key)=>{reads++;return read(store,key);};
  const worn=await reopened.readOpeningStyles(scope,aliceHandle);
  assert.equal(reads,2,"one selected-source transaction and the independent portrait lookup");
  db.transaction=transact;
  db.read=read;
  assert.deepEqual(worn,look);
  const peer=sanitizePublicWildzProfile({username:"alice",explorer:{...alice,look:worn}});
  assert.equal(fieldLookHint(peer.explorer?.look),fieldLookHint(look));
  assert.deepEqual(peer.explorer?.look,look);
  assert.equal("identityRef" in peer.explorer!,false);
  assert.equal(priceLook(look,(await reopened.loadCloset(scope,aliceHandle)).pieces).total,0);
});

test("collector construction fits all forms in two indexed meshes and leaves the shared fabric unchanged",async()=>{
  const {headGeometry,bodyGeometry}=await import("../src/features/wardrobe/adornments");
  const {textile}=await import("../src/features/wardrobe/textiles");
  const {inspiration}=await import("../src/features/wardrobe/atelier");
  const {styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {projectWildsExplorerAnatomy}=await import("../src/features/play/wilds-explorer-anatomy");
  const {createWildsExplorerTorso}=await import("../src/features/play/wilds-explorer-face");
  const anatomy=projectWildsExplorerAnatomy(aliceHandle);
  const plain=createWildsExplorerTorso(anatomy);
  for(const theme of [0,16,17])for(let i=0;i<6;i++){
    const look=styleSet(alice.digest,inspiration(alice),{},new Set(),new Set(),theme,undefined,()=>i/6);
    const head=headGeometry(anatomy,look.head,look.frames,look.ears);
    const body=bodyGeometry(true,look.wings,look.neck,look.belt,look.trim,look.outfit);
    const jacket=textile(plain,look.outfit);
    assert.ok((head.index!.count+body.index!.count)/3<7500);
    for(const geometry of [head,body,jacket]){
      const positions=geometry.getAttribute("position");
      assert.equal(positions.count,geometry.getAttribute("color").count);
      assert.ok(positions.array.every(Number.isFinite));
      assert.ok(geometry.getAttribute("color").array.every(Number.isFinite));
      assert.ok(geometry.index!.array.every(index=>index<positions.count));
      geometry.dispose();
    }
    assert.equal(plain.hasAttribute("color"),false);
  }
  plain.dispose();
});

test("nearby published original outfits and portrait changes invalidate the visual hint", async()=>{
  const {fieldLookHint, validFieldHint}=await import("../src/features/wardrobe/field-look");
  assert.equal(fieldLookHint(undefined),undefined);
  assert.ok(validFieldHint(fieldLookHint({})));
  const portrait={version:"wildz.face-fit.v1",skin:"#996655",jaw:.8,cheek:.98,faceHeight:1,temple:.97,eyeSpacing:.08,
    eyeSize:.033,eyeHeight:.54,eyeTilt:.02,noseWidth:.03,noseLength:.04,mouthWidth:.05,lipFullness:.01,chin:.011,browTilt:.01} as const;
  assert.notEqual(fieldLookHint({portrait}),fieldLookHint({}));
  assert.notEqual(fieldLookHint({portrait}),fieldLookHint({portrait:{...portrait,jaw:.86}}));
  assert.equal(fieldLookHint({portrait}),fieldLookHint({portrait:JSON.parse(JSON.stringify(portrait))}));
});

test("cold opening projects exact admitted clothing without replaying its native proof",async()=>{
  const {artifacts,encode}=await fixture();
  const original=await encode(await styleDocument(first,{
    state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(first).cents,
    purchaseId:"market:purchase:"+first.id,transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"b".repeat(64),amountPhiMicro:"3385"
  }),first.id);
  const db=createMemoryWildzContinuityDatabase();
  const writer=wardrobeStore(db,artifacts);
  const saved={keyId:alice.identityRef,characterDigest:alice.digest,originals:[original],selection:{outfit:first.id}};
  await db.transaction(["meta"],"readwrite",await writer.prepareAppearance(scope,aliceHandle,saved));
  let opens=0;
  const cold=()=>wardrobeStore(db,{async verifyAndOpen(file){
    opens++;return artifacts.verifyAndOpen(file);
  }});
  assert.deepEqual(await cold().readOpeningStyles(scope,aliceHandle),{outfit:first});
  assert.deepEqual(await cold().readOpeningStyles(scope,aliceHandle),{outfit:first});
  assert.equal(opens,0);
  assert.deepEqual(await cold().readOpeningStyles(scope,bobHandle),{});
  assert.equal(opens,1);
  const [key]=db.dump().meta.find(([k])=>String(k).includes(":studio-receipt:"))!;
  await db.transaction(["meta"],"readwrite",tx=>tx.delete("meta",key));
  assert.deepEqual(await cold().readOpeningStyles(scope,aliceHandle),{outfit:first});
  assert.deepEqual(await cold().readOpeningStyles(scope,aliceHandle),{outfit:first});
  assert.equal(opens,2,"an older install learns its missing display record once");
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...original,exactBytesB64u:"bad"},
    "wildz:styles:original:"+original.artifactSha256));
  await assert.rejects(cold().readOpeningStyles(scope,aliceHandle));
});

test("restored Studio receipts reuse only the exact device-admitted original on cold Ledger open",async()=>{
  const {artifacts,encode}=await fixture();
  const purchased=await encode(await styleDocument(first,{
    state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(first).cents,
    purchaseId:"market:purchase:"+first.id,transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"b".repeat(64),amountPhiMicro:"3385"
  }),first.id);
  const db=createMemoryWildzContinuityDatabase();
  const writer=wardrobeStore(db,artifacts);
  const saved={keyId:alice.identityRef,characterDigest:alice.digest,originals:[purchased]};
  await db.transaction(["meta"],"readwrite",await writer.prepareAppearance(scope,aliceHandle,saved));
  let opens=0;
  const read=(owner=aliceHandle)=>wardrobeStore(db,{async verifyAndOpen(file){
    opens++;return artifacts.verifyAndOpen(file);
  }}).readStylePurchases(alice.identityRef,owner);
  const orders=await read();
  assert.equal(orders.length,1);
  assert.equal(orders[0].pieces[0].id,first.id);
  assert.deepEqual(await read(),orders);
  assert.equal(opens,0,"cold Ledger replayed an admitted receipt");
  assert.deepEqual(await read(bobHandle),[]);
  assert.equal(opens,1,"a different account must not reuse this checkpoint");
  const address="wildz:styles:original:"+purchased.artifactSha256;
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...purchased,exactBytesB64u:"bad"},address));
  assert.deepEqual(await read(),[]);
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",purchased,address));
  const [key,head]=db.dump().meta.find(([k])=>String(k).includes(":studio-receipt:"))!;
  const memory=head as {coordinates:string[]};
  memory.coordinates[0]="forged";
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",memory,key));
  const before=opens;
  assert.deepEqual(await read(),orders);
  assert.equal(opens,before+1,"a mutated checkpoint must take the SDK path");
  assert.deepEqual(await read(),orders);
  assert.equal(opens,before+1,"the repaired checkpoint must survive cold reopen");
  await db.transaction(["meta"],"readwrite",tx=>tx.delete("meta",key));
  assert.deepEqual(await read(),orders);
  assert.deepEqual(await read(),orders);
  assert.equal(opens,before+2,"an older installation learns each missing receipt once");
});

test("private appearance reopens offline with exact originals, fit and photo, without rolling back a transfer",async()=>{
  const {artifacts,encode,purchased,sold}=await fixture();
  const {studioDigest,PHOTO_FACE_CENTS}=await import("../src/features/wardrobe/primary");
  const {photoPassDocument,passKey}=await import("../src/features/wardrobe/photo-pass");
  const {avatarKey,portraitKey}=await import("../src/features/wardrobe/appearance");
  const from=createMemoryWildzContinuityDatabase(), store=wardrobeStore(from,artifacts);
  await store.retain(scope,aliceHandle,purchased);
  await store.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const settlement={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:PHOTO_FACE_CENTS,
    purchaseId:"market:purchase:"+"8".repeat(64),transferId:"55555555-5555-4555-8555-555555555555",
    receiptDigest:"f".repeat(64),amountPhiMicro:"3385"} as const;
  const pass=await encode(await photoPassDocument(alice.identityRef,settlement),studioDigest(["photo-face",alice.identityRef]));
  const portrait={version:"wildz.face-fit.v1",skin:"#996655",jaw:.8,cheek:.98,faceHeight:1,temple:.97,eyeSpacing:.08,
    eyeSize:.033,eyeHeight:.54,eyeTilt:.02,noseWidth:.03,noseLength:.04,mouthWidth:.05,lipFullness:.01,chin:.011,browTilt:.01} as const;
  await from.transaction(["meta"],"readwrite",async tx=>{
    await tx.put("meta",pass,passKey(alice.identityRef));
    await tx.put("meta",portrait,portraitKey(scope));
  });
  const avatar="data:image/png;base64,YWJj";
  const saved=await store.captureAppearance(scope,aliceHandle,avatar);
  assert.deepEqual(saved.originals,[purchased]);
  assert.deepEqual(saved.pass,pass);
  const to=createMemoryWildzContinuityDatabase(), remote=wardrobeStore(to,artifacts);
  await assert.rejects(remote.prepareAppearance(scope,bobHandle,saved));
  await assert.rejects(remote.prepareAppearance(scope,aliceHandle,{...saved,keyId:bob.identityRef}));
  await assert.rejects(remote.prepareAppearance(scope,aliceHandle,{...saved,originals:[{...purchased,exactBytesB64u:"bad"}]}));
  assert.equal(to.dump().meta.length,0);
  const restore=async()=>to.transaction(["meta"],"readwrite",await remote.prepareAppearance(scope,aliceHandle,structuredClone(saved)));
  await restore();
  const cold=wardrobeStore(to,artifacts);
  assert.deepEqual(await cold.readOpeningStyles(scope,aliceHandle),{outfit:first,portrait});
  assert.equal(await to.read("meta",avatarKey(alice.identityRef)),avatar);
  await cold.retain(scope,aliceHandle,sold);
  await restore();
  assert.deepEqual(await cold.readOpeningStyles(scope,aliceHandle),{portrait});
});

test("a published outfit recovers only on the matching character after original delivery and honors removal",async()=>{
  const {createOwnerPublicWildzProfile}=await import("../src/features/profile/public-profile");
  const {avatarKey}=await import("../src/features/wardrobe/appearance");
  const {artifacts,purchased}=await fixture();
  const db=createMemoryWildzContinuityDatabase(), store=wardrobeStore(db,artifacts);
  const profile=createOwnerPublicWildzProfile({username:"alice",avatarImageUrl:"data:image/jpeg;base64,YWJj",explorer:alice,
    look:{outfit:first},assets:[]});
  assert.equal(await store.recoverPublishedAppearance(scope,bobHandle,profile,false),false);
  assert.equal(await store.recoverPublishedAppearance(alice.identityRef+"/"+bob.digest,aliceHandle,profile,false),false);
  assert.equal(db.dump().meta.length,0);
  assert.deepEqual(await store.recoverPublishedAppearance(scope,aliceHandle,profile,false),{changed:true,pending:true});
  assert.equal(await db.read("meta",avatarKey(alice.identityRef)),profile.avatarImageUrl);
  assert.deepEqual(await store.readOpeningStyles(scope,aliceHandle),{});
  await store.retain(scope,aliceHandle,purchased);
  assert.deepEqual(await store.readOpeningStyles(scope,aliceHandle),{outfit:first});
  await store.saveEquipped(scope,aliceHandle,{});
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta","",avatarKey(alice.identityRef)));
  assert.deepEqual(await store.recoverPublishedAppearance(scope,aliceHandle,profile,false),{changed:false,pending:false});
  assert.deepEqual(await store.readOpeningStyles(scope,aliceHandle),{});
  assert.equal((await store.captureAppearance(scope,aliceHandle)).avatar,null);
});

test("Studio opens one hosted deposit on a double tap, reopens offline and stages the funded look without sending",async()=>{
  const {mountFrameComponent}=await import("./support/frame-component-harness");
  const {primaryDesigns,studioOrder}=await import("../src/features/wardrobe/primary");
  const {deriveWildzMarketConnectQuoteV128}=await import("../src/lib/receiz/wildz-market-quote-v128");
  const {marketFundingShortfallV128,prepareWildzMarketFundingV128}=await import("../src/lib/receiz/wildz-market-funding-v128");
  const {marketFundingStore}=await import("../src/features/market/wildz-market-funding-browser-v128");
  const {createWildzMarketFundingPortV128}=await import("../src/features/market/wildz-market-funding-port-v128");
  const {formatWildsUsdCents}=await import("../src/features/play/wallet/wilds-wallet-format");
  const db=createMemoryWildzContinuityDatabase(),store=marketFundingStore(db);
  const pendingKey=()=>"wildz:studio:order:"+scope;
  const readStudioOrder=()=>db.read<{purchaseId:string;staged?:{attempt:string}}>("meta",pendingKey());
  const selection=selectedIds(randomLook(pieces,{},()=>.4));
  const ids=Object.values(selection),cents=reviewPrimary(alice,ids,new Set()).total;
  const cart={character:alice,ids,photo:false,cents};
  const owner={ownerReceizId:"alice",profileHandle:aliceHandle};
  const sessionId="cs_test_12345678",url="https://checkout.stripe.com/c/pay/"+sessionId;
  let referenceId="",paid=false,offline=false,creates=0,quotes=0,checks=0,sends=0;
  const panelKey=mountFrameComponent("src/features/wardrobe/ExplorerStudio.tsx",["studioPanelKey"]).invoke;
  const previewKey=panelKey(scope,aliceHandle,selection);
  let submitted:string|undefined;
  const navigations:string[]=[];
  const page=new EventTarget(),visibility=Object.assign(new EventTarget(),{hidden:false});
  const wallet=()=>({ok:true,wallet:{userId:"alice",balanceUsd:paid?(cents/100).toFixed(2):"0.00",
    balancePhiMicro:paid?String(cents*4000):"0",quote:{usdPerPhiMicrocents:quotes?"249999999":"250000000"}}});
  const mount=()=>mountFrameComponent("src/features/wardrobe/StudioPurchase.tsx",["StudioPurchase"],{
    Error,db,pendingKey,readStudioOrder,primaryDesigns,studioOrder,css:{},WildzPrice:"price",formatWildsUsdCents,
    document:visibility,window:Object.assign(page,{location:{assign:(target:string)=>navigations.push(target)}}),
    createWildsWalletConnectPhiPort:()=>({submissionPhase:()=>"none",sendPhi:()=>{sends++;throw Error("unexpected send");}}),
    createWildzMarketFundingBrowserV128:()=>createWildzMarketFundingPortV128({store,keyId:alice.identityRef,ownerHandle:aliceHandle,
      currentIdentity:()=>({keyId:alice.identityRef,ownerHandle:aliceHandle}),authorize:async()=>{
        if(!resuming && !creates){
          // Refresh the parent from the real pending write before auth finishes.
          const saved=(await readStudioOrder())!.purchaseId;
          assert.equal(submitted,saved);
          assert.equal(panelKey(scope,aliceHandle,selection,saved,submitted),previewKey);
          assert.notEqual(panelKey(scope,aliceHandle,selection,saved,undefined),previewKey);
          assert.notEqual(panelKey(scope,aliceHandle,selection,"different",submitted),previewKey);
          assert.notEqual(panelKey(scope,bobHandle,selection,saved,submitted),previewKey);
          assert.notEqual(panelKey(scope,aliceHandle,{},saved,submitted),previewKey);
        }
        return true;
      },
      request:r=>prepareWildzMarketFundingV128(r,owner,{
        origin:"https://wildz.quest",currentKai:()=>102,walletSummary:async()=>wallet(),
        checkout:async input=>{
          creates++;assert.equal(input.uiMode,"hosted");assert.equal(input.amountUsd,(cents/100).toFixed(2));
          assert.equal((await readStudioOrder())?.purchaseId,r.purchaseId);
          referenceId=input.referenceId;
          return {ok:true,checkout:{mode:"hosted",sessionId,url,amountUsdCents:String(cents),currency:"usd",referenceId}};
        },
        checkoutSession:async()=>{
          if(offline)throw Error("offline");
          checks++;
          return {ok:true,session:{sessionId,referenceId,amountUsdCents:String(cents),currency:"usd",isPaid:paid,state:paid?"paid":"open",checkoutUrl:url},
            settlement:paid?{userId:"alice",amountUsdCents:String(cents),amountPhiMicro:String(cents*4000)}:null};
        }
      })}),
    studioRequest:async(_owner:string,_key:string,_cart:unknown,action:string)=>{
      assert.equal(action,"quote");
      const w=wallet();
      const quote=deriveWildzMarketConnectQuoteV128(w,{ownerUserId:"alice",ownerHandle:aliceHandle,priceUsdCents:String(cents),currentKai:100+quotes++});
      return {quote,topupUsdCents:marketFundingShortfallV128(w,quote).toString(),staged:paid?{attempt:"funded"}:undefined};
    }
  });
  let ui=mount(),resuming=false;
  const render=()=>{
    const tree=ui.render({cart,selection,owner:aliceHandle,keyId:alice.identityRef,scope,busy:false,
      onBusy(value:boolean,id?:string){if(value && !resuming)submitted=id;},resuming,prepareOnOpen:true});
    ui.flushEffects();
    return {button:tree.props.children[1].props.children.at(-1).props,note:tree.props.children[0].props.children};
  };
  const settle=async()=>{
    render();
    for(let i=0;i<50 && render().button.disabled;i++)await new Promise(resolve=>setTimeout(resolve,2));
    return render();
  };
  const initial=await settle();
  assert.equal(initial.button.children,"Add "+formatWildsUsdCents(String(cents))+" by card",initial.note);
  assert.equal(creates,0);
  await Promise.all([initial.button.onClick(),initial.button.onClick()]);
  assert.deepEqual(navigations,[url]);
  const original=await readStudioOrder();
  // An in-app browser may foreground the existing document and fire both
  // signals. Only observe the same session once, without navigating again.
  render();
  visibility.hidden=true;
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.equal(checks,0);
  visibility.hidden=false;
  visibility.dispatchEvent(new Event("visibilitychange"));
  page.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}));
  assert.equal((await settle()).button.children,initial.button.children);
  assert.equal(checks,1);
  assert.deepEqual(navigations,[url]);
  ui.unmount();resuming=true;offline=true;ui=mount();
  assert.equal((await settle()).note,"offline");
  assert.deepEqual(await readStudioOrder(),original);
  ui.unmount();offline=false;ui=mount();
  const cancelled=await settle();
  assert.equal(cancelled.button.children,initial.button.children,cancelled.note);
  assert.deepEqual(navigations,[url]);
  await cancelled.button.onClick();
  assert.deepEqual(navigations,[url,url]);
  ui.unmount();paid=true;ui=mount();
  const funded=await settle();
  assert.equal(funded.button.children,"Confirm purchase",funded.note);
  assert.equal((await readStudioOrder())?.staged?.attempt,"funded");
  assert.deepEqual([quotes,creates,checks,sends],[2,1,4,0]);
  ui.unmount();
});

test("Owned keeps verified pieces and the equipped look when another original cannot open",async()=>{
  const {artifacts,encode,purchased}=await fixture();
  const db=createMemoryWildzContinuityDatabase();
  const store=wardrobeStore(db,artifacts);
  await store.retain(scope,aliceHandle,purchased);
  await store.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const next=pieces[4]!;
  const order={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(next).cents,
    purchaseId:"market:purchase:"+"4".repeat(64),transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"a".repeat(64),amountPhiMicro:"3385"} as const;
  const original=await encode(await styleDocument(next,order),next.id);
  await store.retain(scope,aliceHandle,original);
  const damaged="wildz:styles:original:"+original.artifactSha256;
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",purchased,damaged));
  const reopened=wardrobeStore(db,artifacts);
  const held=await reopened.loadCloset(scope,aliceHandle);
  assert.deepEqual(held.pieces,[first]);
  assert.deepEqual(held.equipped,{outfit:first});
  assert.equal(held.incompleteLook,false);
  assert.deepEqual([...held.unavailable],[next.id]);
  assert.ok(held.issued.has(next.id));
  await assert.rejects(reopened.saveEquipped(scope,aliceHandle,{cut:next.id}));
  await assert.rejects(reopened.captureAppearance(scope,aliceHandle));
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",original,damaged));
  assert.deepEqual((await reopened.loadCloset(scope,aliceHandle)).pieces,[first,next]);
  await assert.rejects(reopened.loadCloset(scope,aliceHandle,AbortSignal.abort()),{name:"AbortError"});
});

test("Owned reuses only byte-identical verified originals and never follows an old head after a sale",async()=>{
  const {artifacts,purchased,sold}=await fixture();
  const db=createMemoryWildzContinuityDatabase();
  const writer=wardrobeStore(db,artifacts);
  await writer.retain(scope,aliceHandle,purchased);
  let opens=0;
  const reader=wardrobeStore(db,{async verifyAndOpen(file){
    opens++;
    return artifacts.verifyAndOpen(file);
  }});
  assert.deepEqual((await reader.loadCloset(scope,aliceHandle)).pieces,[first]);
  let reads=0;
  const transact=db.transaction.bind(db);
  db.transaction=(stores,mode,run)=>{reads++;return transact(stores,mode,run);};
  for(let i=0;i<50;i++)assert.deepEqual((await reader.loadCloset(scope,aliceHandle)).pieces,[first]);
  assert.equal(reads,50,"one snapshot per reopen");
  db.transaction=transact;
  assert.equal(opens,1);
  assert.deepEqual((await reader.loadCloset(scope,bobHandle)).pieces,[]);
  await reader.saveEquipped(scope,aliceHandle,{outfit:first.id});
  assert.equal(opens,2,"a command always opens the original");
  const key="wildz:styles:original:"+purchased.artifactSha256;
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...purchased,exactBytesB64u:sold.exactBytesB64u},key));
  const changed=await reader.loadCloset(scope,aliceHandle);
  assert.equal(changed.incompleteLook,true);
  assert.deepEqual(changed.pieces,[]);
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",purchased,key));
  await writer.retain(scope,aliceHandle,sold);
  assert.deepEqual((await reader.loadCloset(scope,aliceHandle)).pieces,[]);
  assert.deepEqual((await wardrobeStore(db,artifacts).loadCloset(scope,aliceHandle)).pieces,[]);
});

test("recovery completes a paid order split between a held original and a later delivery",async()=>{
  const {restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,artifacts);
  const other=pieces[4]!;
  const order={state:"committed",recipient:tailor,buyer:aliceHandle,
    totalCents:craftsmanship(first).cents+craftsmanship(other).cents,
    purchaseId:"market:purchase:"+"5".repeat(64),transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"a".repeat(64),amountPhiMicro:"3385"} as const;
  const held=await encode(await styleDocument(first,order),first.id);
  await store.retain(scope,aliceHandle,held);
  await store.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const recover=async(receiptDigest:string)=>{
    const source=await encode(await styleDocument(other,{...order,receiptDigest}),other.id);
    return restoreStudio(alice,aliceHandle,new AbortController().signal,store,async url=>{
      const ids=new URL(String(url),"https://wildz.quest").searchParams.getAll("edition");
      assert.ok(!ids.includes(first.id));
      return Response.json({originals:ids.includes(other.id)
        ? [{id:other.id,payloadSha256:source.payloadSha256,bytes:source.exactBytesB64u}]:[]});
    });
  };
  assert.equal(await recover("b".repeat(64)),false);
  assert.equal(await recover(order.receiptDigest),true);
  const cold=await wardrobeStore(db,artifacts).loadCloset(scope,aliceHandle);
  assert.deepEqual(cold.pieces,[first,other]);
  assert.deepEqual(cold.equipped,{outfit:first});
  assert.deepEqual(await db.read("meta","wildz:styles:original:"+held.artifactSha256),held);
});

test("a saved wing locates a missing purchase without an index but cannot grant it",async()=>{
  const {restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {createOwnerPublicWildzProfile}=await import("../src/features/profile/public-profile");
  const {inspiration}=await import("../src/features/wardrobe/atelier");
  const {styleSet}=await import("../src/features/wardrobe/studio-catalog");
  const {artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,artifacts);
  const wings=styleSet(alice.digest,inspiration(alice),{},new Set(),new Set(),16,undefined,()=>0).wings!;
  const profile=createOwnerPublicWildzProfile({username:"alice",explorer:alice,look:{wings},assets:[]});
  await store.recoverPublishedAppearance(scope,aliceHandle,profile,false);
  assert.deepEqual((await store.loadCloset(scope,aliceHandle)).pieces,[]);
  const order={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(wings).cents,
    purchaseId:"market:purchase:"+"8".repeat(64),transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"b".repeat(64),amountPhiMicro:"3385"} as const;
  const original=await encode(await styleDocument(wings,order),wings.id);
  let reads=0;
  const recover=()=>restoreStudio(alice,aliceHandle,new AbortController().signal,store,async url=>{
    const ids=new URL(String(url),"https://wildz.quest").searchParams.getAll("edition");
    if(!ids.includes(wings.id))return Response.json({originals:[]});
    reads++;
    return Response.json({originals:[{id:wings.id,payloadSha256:original.payloadSha256,bytes:original.exactBytesB64u}]});
  });
  assert.equal(await recover(),true);
  assert.equal(await recover(),false);
  assert.equal(reads,1);
  assert.deepEqual(await wardrobeStore(db,artifacts).readOpeningStyles(scope,aliceHandle),{wings});
});

test("Studio opens one indexed page and the worn item, without losing sort, off-page custody or legacy originals",async()=>{
  const {sortEditions,pageSize}=await import("../src/features/wardrobe/studio-catalog");
  const {piece}=await import("../src/features/wardrobe/styles");
  const {artifacts,encode,purchased,sold}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),writer=wardrobeStore(db,artifacts);
  await db.transaction(["meta"],"readwrite",async tx=>{
    await tx.put("meta",purchased,"wildz:styles:original:"+purchased.artifactSha256);
    await tx.put("meta",{[first.id]:purchased.artifactSha256},"wildz:styles:heads:"+alice.identityRef);
  });
  const base={source:0,sort:"featured",page:0,include:[]} as const;
  assert.deepEqual((await writer.loadCloset(scope,aliceHandle,undefined,{...base,include:[]})).pieces,[first]);
  await writer.saveEquipped(scope,aliceHandle,{outfit:first.id});
  const editions=[first];
  for(let i=0;i<40;i++){
    const item=piece(alice.digest,i%2?"wings":"boots",1000+i);
    const order={state:"committed",recipient:tailor,buyer:aliceHandle,totalCents:craftsmanship(item).cents,
      purchaseId:"market:purchase:"+item.id,transferId:"65555555-5555-4555-8555-"+String(i).padStart(12,"0"),
      receiptDigest:"b".repeat(64),amountPhiMicro:"3385"} as const;
    const original=await encode(await styleDocument(item,order),item.id);
    await writer.retain(scope,aliceHandle,original);
    editions.push(item);
  }
  let opens=0;
  const cold=wardrobeStore(db,{async verifyAndOpen(file){opens++;return artifacts.verifyAndOpen(file);}});
  // Supply IndexedDB's optional key-range reader only for this fixture.
  const transaction=db.transaction.bind(db);
  db.transaction=(stores,mode,operation)=>transaction(stores,mode,tx=>operation({
    ...tx,
    async getAllKeysByPrefix(store,prefix,limit){
      return (await tx.getAllKeys!(store)).filter(key=>typeof key==="string" && key.startsWith(prefix)).sort().slice(0,limit);
    }
  }));
  const newer=await cold.readStylePurchases(alice.identityRef,aliceHandle,undefined,true,11_000_001);
  assert.deepEqual(newer,[]);
  assert.equal(opens,0,"older purchases cannot enter the preview");
  const recent=await cold.readStylePurchases(alice.identityRef,aliceHandle,undefined,true,11_000_000);
  assert.equal(opens,3);
  assert.deepEqual(recent.flatMap(order=>order.pieces.map(piece=>piece.id)),editions.slice(-3).map(piece=>piece.id));
  assert.deepEqual(await cold.readStylePurchases(alice.identityRef,aliceHandle,undefined,true),recent);
  assert.equal(opens,3,"reopening the wallet must reuse exactly matched held originals");
  const controller=new AbortController();
  controller.abort();
  assert.deepEqual(await cold.readStylePurchases(alice.identityRef,aliceHandle,controller.signal,true),[]);
  assert.equal(opens,3);
  const target=editions.at(-1)!;
  const head=await db.read<{sha:string}>("meta","wildz:styles:heads:"+alice.identityRef+":id:"+target.id);
  assert.ok(head);
  const address="wildz:styles:original:"+head.sha;
  const original=await db.read<typeof purchased>("meta",address);
  assert.ok(original);
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...original,exactBytesB64u:purchased.exactBytesB64u},address));
  const changed=await cold.readStylePurchases(alice.identityRef,aliceHandle,undefined,true);
  assert.equal(changed.some(order=>order.pieces.some(piece=>piece.id===target.id)),false,"a matching locator cannot authenticate changed bytes");
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",original,address));
  assert.deepEqual(await cold.readStylePurchases(alice.identityRef,aliceHandle,undefined,true),recent);
  const another=wardrobeStore(db,{async verifyAndOpen(file){opens++;return artifacts.verifyAndOpen(file);}});
  opens=0;
  const together=await Promise.all([true,true].map(preview=>another.readStylePurchases(alice.identityRef,aliceHandle,undefined,preview)));
  assert.deepEqual(together,[recent,recent]);
  assert.equal(opens,3,"concurrent projections share only the same exact originals");
  opens=0;
  const query={...base,include:[],page:2};
  const page=await cold.loadCloset(scope,aliceHandle,undefined,query);
  assert.equal(opens,pageSize+1);
  assert.equal(page.shelf?.total,41);
  assert.deepEqual(page.equipped,{outfit:first});
  assert.deepEqual(page.shelf?.ids,editions.slice(24,36).map(p=>p.id));
  assert.equal(page.issued.size,41);
  await cold.loadCloset(scope,aliceHandle,undefined,query);
  assert.equal(opens,pageSize+1);
  for(const sort of ["price","rare"] as const){
    const result=await cold.loadCloset(scope,aliceHandle,undefined,{...query,page:1,slot:"wings",sort,include:[editions[1].id]});
    const wings=sortEditions(editions.filter(e=>e.category==="wings"),sort);
    assert.equal(result.shelf?.filtered,20);
    assert.deepEqual(result.shelf?.ids,wings.slice(12).map(e=>e.id));
    assert.ok(result.pieces.some(p=>p.id===editions[1].id));
  }
  await writer.retain(scope,aliceHandle,sold);
  const after=await cold.loadCloset(scope,aliceHandle,undefined,{...query,page:0});
  assert.equal(after.shelf?.total,40);
  assert.deepEqual(after.equipped,{});
  assert.ok(!after.pieces.some(item=>item.id===first.id));
  assert.equal((await cold.captureAppearance(scope,aliceHandle)).originals.length,40);
});

test("jumping to the millionth locator seeks into its block and reads only one page",async()=>{
  const {shelfWindow}=await import("../src/features/wardrobe/wardrobe-index");
  const total=1_000_000;
  const blockCounts:Record<number,number>={};
  for(let i=0;i<total;i+=1024)blockCounts[i/1024]=Math.min(1024,total-i);
  let ranges=0;
  const tx={
    async get(_store:string,key:string){
      if(key.endsWith(":totals"))return {seq:total,counts:{[aliceHandle+"/all"]:total}};
      return key.startsWith("blocks:")?blockCounts:null;
    },
    async getAllByPrefix(_store:string,prefix:string,limit:number,after:string,skip:number){
      ranges++;
      assert.ok(skip<1024);
      assert.equal(limit,12);
      const start=Number(after.slice(prefix.length))+skip;
      return Array.from({length:Math.min(limit,total-start)},(_,i)=>String(start+i+1));
    }
  } as unknown as import("../src/lib/storage/wildz-indexed-db").WildzContinuityTransaction;
  const page=await shelfWindow(tx,"example",aliceHandle,alice.digest,{source:0,sort:"featured",page:83333,include:[]});
  assert.deepEqual(page?.ids,["999997","999998","999999","1000000"]);
  assert.equal(ranges,1);
});

test("sign-in discovery handles overlapping pages, complete orders across pages and a warm device",async()=>{
  const {restoreStudio}=await import("../src/features/wardrobe/restore-studio");
  const {piece}=await import("../src/features/wardrobe/styles");
  const {artifacts,encode}=await fixture();
  const db=createMemoryWildzContinuityDatabase(),store=wardrobeStore(db,artifacts);
  const items=[piece(alice.digest,"wings",1032),piece(alice.digest,"boots",1027)];
  const order={state:"committed",recipient:tailor,buyer:aliceHandle,
    totalCents:items.reduce((n,p)=>n+craftsmanship(p).cents,0),
    purchaseId:"market:purchase:"+"b".repeat(64),transferId:"65555555-5555-4555-8555-555555555555",
    receiptDigest:"a".repeat(64),amountPhiMicro:"3385"} as const;
  const rows=await Promise.all(items.map(async item=>{
    const original=await encode(await styleDocument(item,order),item.id);
    return {id:item.id,payloadSha256:original.payloadSha256,bytes:original.exactBytesB64u};
  }));
  const fetched:string[]=[];
  const recover=()=>restoreStudio(alice,aliceHandle,new AbortController().signal,store,async url=>{
    const params=new URL(String(url),"https://wildz.quest").searchParams;
    const ids=params.getAll("edition");
    if(params.has("discover")){
      if(params.get("cursor")==="0")return Response.json({originals:[],hints:[items[0].id],next:"18181818181818181818"});
      assert.equal(params.get("cursor"),"18181818181818181818");
      return Response.json({originals:[],hints:items.map(item=>item.id),next:"0"});
    }
    fetched.push(...ids);
    return Response.json({originals:rows.filter(row=>ids.includes(row.id))});
  });
  assert.ok(await recover());
  assert.equal(await recover(),false);
  assert.deepEqual(fetched,items.map(p=>p.id));
  assert.deepEqual((await wardrobeStore(db,artifacts).loadCloset(scope,aliceHandle)).pieces,items);
});
