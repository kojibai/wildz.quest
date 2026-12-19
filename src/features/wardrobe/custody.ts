import { defaultContinuityDatabase } from "../../lib/receiz/wildz-active-identity";
import { createReceizClient } from "@receiz/sdk";
import { avatarKey, portraitKey, type WildzSavedAppearance } from "./appearance";
import { safeAvatarImageUrl, canonicalWildzHandle, type PublicWildzProfile } from "../profile/public-profile";
import type { WildzContinuityDatabase, WildzContinuityTransaction } from "../../lib/storage/wildz-indexed-db";
import { followsStyle, openStyle, openStyleTransfer, type StyleOriginal, type StudioSettlement } from "../../lib/receiz/wildz-wardrobe";
import type { WildsWalletBearerOpenPort } from "../play/wallet/wilds-wallet-bearer-gift-proof";
import { selectedIds, styleSlots, craftsmanship, designCode, fromDesignCode, lookKey, resolveLook, tailor, type Selection, type Piece } from "./styles";
import { isFaceFit } from "./face-fit";
import { openPhotoPass, passKey } from "./photo-pass";

const headsKey = (keyId:string) => "wildz:styles:heads:" + keyId;
const closetKey = (scope:string) => headsKey(scope.slice(0,scope.lastIndexOf("/")));
const draftKey = (scope:string) => "wildz:styles:draft:" + scope;
const pendingKey = (scope:string) => "wildz:styles:issue:" + scope;
const sourceKey = (digest:string) => "wildz:styles:original:" + digest;
type Heads = Record<string,string>;
export type StylePurchase = StudioSettlement & {
  issuedPulse:number|null;
  pieces:Pick<Piece,"id"|"name"|"category">[];
};

// An explicit empty outfit, removed photo or cleared fit is a real choice.
// Prefer it over an older save or a delayed publication.
async function applyPreferences(tx:WildzContinuityTransaction,scope:string,
  value:Pick<WildzSavedAppearance,"avatar"|"selection"|"portrait">, advance=false) {
  const keyId=scope.split("/")[0];
  let changed=false;
  const fill=async (key:string, item:unknown)=>{
    if(item!==undefined && (advance || await tx.get("meta",key)===null)) {
      await tx.put("meta",item,key);
      changed=true;
    }
  };
  await fill(lookKey(scope),value.selection);
  await fill(portraitKey(scope),value.portrait===null ? false : value.portrait);
  await fill(avatarKey(keyId),value.avatar===null ? "" : value.avatar);
  return changed;
}

// Only locators and appearance preferences are mutable. Each retained original
// remains byte-exact. Every reopen independently verifies the selected sources.
export function wardrobeStore(database: WildzContinuityDatabase, artifacts?: WildsWalletBearerOpenPort) {
  // Start the same SDK open when a stream row lands. Consume it once for
  // this exact immutable transport object. Nothing is indexed by edition.
  const opening=new WeakMap<StyleOriginal,ReturnType<typeof openStyle>>();
  function prepareOriginal(value:unknown){
    if(!value || typeof value!=="object")return;
    const original=Object.freeze(value) as StyleOriginal;
    const task=openStyle(original,artifacts);
    opening.set(original,task);
    // The stream may fail before retainPurchase can observe the rejection.
    void task.catch(()=>{});
  }
  function openDelivered(original:StyleOriginal){
    const task=opening.get(original);
    opening.delete(original);
    return task??openStyle(original,artifacts);
  }
  async function verifyHead(id:string, sha:string, original:unknown) {
    const source = await openStyle(original,artifacts);
    if (source.original.artifactSha256 !== sha || source.item.id !== id)
      throw Error("Invalid wardrobe original.");
    return source;
  }
  async function openHead(id:string, sha:string) {
    return verifyHead(id,sha,await database.read("meta",sourceKey(sha)));
  }

  // Rebuild receipts from the same held originals used by Owned. A five-piece
  // order carries one settlement five times. Never sum those copies.
  async function readStylePurchases(keyId:string,handle:string,signal?:AbortSignal) {
    const heads=Object.entries(await database.read<Heads>("meta",headsKey(keyId))??{});
    const orders=new Map<string,StylePurchase>();
    for(let i=0;i<heads.length&&!signal?.aborted;i+=4){
      const sources=await Promise.allSettled(heads.slice(i,i+4).map(([id,sha])=>openHead(id,sha)));
      for(const result of sources){
        if(result.status!=="fulfilled")continue;
        const {item,purchase,acceptedKai,derived}=result.value;
        if(!purchase || purchase.buyer!==handle)continue;
        const order:StylePurchase=orders.get(purchase.transferId)??{...purchase,issuedPulse:null,pieces:[]};
        if(order.purchaseId!==purchase.purchaseId || order.receiptDigest!==purchase.receiptDigest ||
           order.amountPhiMicro!==purchase.amountPhiMicro || order.totalCents!==purchase.totalCents)continue;
        // A later ownership append has its own timestamp, not the issue time.
        if(!derived.appendCount && Number.isSafeInteger(Number(acceptedKai)*1_000_000))
          order.issuedPulse=Math.max(order.issuedPulse??0,Number(acceptedKai));
        order.pieces.push({id:item.id,name:item.name,category:item.category});
        orders.set(purchase.transferId,order);
      }
    }
    return Array.from(orders.values());
  }

  async function retain(scope:string, handle:string, original:StyleOriginal) {
    return retainOpened(scope,handle,await openStyle(original,artifacts));
  }

  async function retainOpened(scope:string, handle:string, source:Awaited<ReturnType<typeof openStyle>>) {
    const {id} = source.item;
    const key = closetKey(scope);
    const before = (await database.read<Heads>("meta",key))?.[id];
    const previous = before && await openHead(id,before);
    if ((!source.derived.appendCount && handle !== tailor && source.purchase?.buyer!==handle) || (source.derived.ownerReceizId !== handle && (!previous || previous.derived.ownerReceizId !== handle))
      || (previous && !followsStyle(previous,source))) throw Error("This original cannot replace the current wardrobe piece.");
    await database.transaction(["meta"],"readwrite",async tx => {
      const heads = await tx.get<Heads>("meta",key) ?? {};
      if (handle === tailor && await tx.get("meta",pendingKey(scope)) === designCode(source.item))
        await tx.delete("meta",pendingKey(scope));
      if (heads[id] === source.original.artifactSha256) return;
      if (heads[id] !== before) throw Error("Wardrobe changed.");
      await tx.put("meta",source.original,sourceKey(source.original.artifactSha256));
      heads[id] = source.original.artifactSha256;
      await tx.put("meta",heads,key);
    });
    return source.item;
  }

  // A confirmed multi-piece order is either fully held locally or retried as
  // the same payment. Do not expose a partial cart to the next startup.
  async function retainPurchase(scope:string,owner:string,originals:StyleOriginal[]|"held",order:{purchaseId:string;transferId?:string;total:number;editions:string[];leg:{amountPhiMicro:string}},
    equip?:{selection:Selection;checkCurrent():void}) {
    if(!order.editions.length || (originals!=="held" && (!Array.isArray(originals)||originals.length!==order.editions.length)))
      throw Error("Incomplete Studio delivery.");
    const key=closetKey(scope);
    // Restoration may have already delivered the complete order before this
    // tab reopened. Bind those exact local originals to the saved purchase.
    const selection=equip && {...equip.selection};
    const carried=selection && Object.values(selection).some(id=>!order.editions.includes(id))
      ? readSelected(scope,owner,selection,order.editions).catch(()=>null) : null;
    const held=originals==="held"?await database.read<Heads>("meta",key):undefined;
    const [opened,previous]=await Promise.all([
      Promise.all(order.editions.map((id,i)=>originals==="held"
        ? openHead(id,held?.[id]??"") : openDelivered(originals[i]))),
      carried
    ]);
    const first=opened[0].purchase;
    for (const [i,source] of opened.entries()){
      if (source.item.id!==order.editions[i] || source.derived.ownerReceizId!==owner || source.derived.appendCount!==0 ||
          source.purchase?.purchaseId!==order.purchaseId || source.purchase.totalCents!==order.total || source.purchase.amountPhiMicro!==order.leg.amountPhiMicro ||
          source.purchase.receiptDigest!==first?.receiptDigest || source.purchase.transferId!==first.transferId ||
          (order.transferId!==undefined && source.purchase.transferId!==order.transferId))
        throw Error("The delivered piece does not match your order.");
    }
    // A PWA can close between any two transactions. Save a mixed look in
    // the same commit as the new originals and the paid-order acknowledgement.
    // A transferred or unavailable old piece cannot block retaining a purchase.
    const look=selection && resolveLook(selection,[...opened.map(source=>source.item),...(previous?.pieces??[])]);
    equip?.checkCurrent();
    const equipped=await database.transaction(["meta"],"readwrite",async tx=>{
      const pending="wildz:studio:order:"+scope;
      const [stored,saved]=await Promise.all([tx.get<Heads>("meta",key),tx.get<{purchaseId:string}>("meta",pending)]);
      const heads=stored??{};
      const complete=selection && look && Object.keys(look).length===Object.keys(selection).length
        && !previous?.pieces.some(item=>heads[item.id]!==previous.heads[item.id]);
      for (const {original,item} of opened){
        const sha=original.artifactSha256;
        if(held && heads[item.id]===sha)continue;
        if(held || (heads[item.id] && heads[item.id]!==sha))throw Error("This piece already has another owner record.");
      }
      const writes=held?[]:opened.map(({original,item})=>{
        heads[item.id]=original.artifactSha256;
        return tx.put("meta",original,sourceKey(original.artifactSha256));
      });
      if(!held)writes.push(tx.put("meta",heads,key));
      if(complete)writes.push(tx.put("meta",selection,lookKey(scope)));
      if(saved?.purchaseId===order.purchaseId)writes.push(tx.delete("meta",pending));
      await Promise.all(writes);
      return complete ? look : undefined;
    });
    if(equip && !equipped)throw Error("Your purchase is saved. Revisit Studio to choose an available look.");
    return equipped;
  }

  // An older Identity Seal has no authority to replace a later transfer or
  // reset a look. Merge only complete, verified primary orders into empty slots.
  async function restorePurchases(keyId:string,owner:string,editions:ReadonlySet<string>,photoId:string,
    originals:ReadonlyMap<string,StyleOriginal>,signal:AbortSignal) {
    const orders=new Map<string,Awaited<ReturnType<typeof openStyle>>[]>();
    let pass:StyleOriginal|undefined;
    // Match the bounded SDK work used by the Owned reader. Keep grouping
    // deterministic even when one verification finishes out of order.
    const rows=[...originals].filter(([id])=>editions.has(id));
    for(let i=0;i<rows.length;i+=4){
      signal.throwIfAborted();
      const results=await Promise.allSettled(rows.slice(i,i+4).map(async ([id,value])=>{
        if(id===photoId){pass=await openPhotoPass(value,keyId,owner,undefined,artifacts);return;}
        return {id,source:await openStyle(value,artifacts)};
      }));
      signal.throwIfAborted();
      for(const result of results){
        if(result.status!=="fulfilled" || !result.value)continue;
        const {id,source}=result.value;
        if(source.item.id!==id || source.purchase?.buyer!==owner || source.derived.ownerReceizId!==owner ||
          source.derived.appendCount!==0)continue;
        const transfer=source.purchase.transferId;
        const group=orders.get(transfer)??[];
        group.push(source);
        orders.set(transfer,group);
      }
    }
    const complete=[...orders.values()].filter(group=>{
      const first=group[0].purchase!;
      return group.every(({purchase})=>purchase?.purchaseId===first.purchaseId &&
        purchase.receiptDigest===first.receiptDigest && purchase.totalCents===first.totalCents &&
        purchase.amountPhiMicro===first.amountPhiMicro) &&
        new Set(group.map(s=>s.item.category)).size===group.length &&
        group.reduce((total,s)=>total+craftsmanship(s.item).cents,0)===first.totalCents;
    });
    if(!complete.length && !pass)return false;
    return database.transaction(["meta"],"readwrite",async tx=>{
      const heads=await tx.get<Heads>("meta",headsKey(keyId))??{};
      let changed=false;
      for(const group of complete){
        if(group.some(({item,original})=>heads[item.id] && heads[item.id]!==original.artifactSha256))continue;
        for(const {item,original} of group){
          if(heads[item.id])continue;
          await tx.put("meta",original,sourceKey(original.artifactSha256));
          heads[item.id]=original.artifactSha256;
          changed=true;
        }
      }
      if(changed)await tx.put("meta",heads,headsKey(keyId));
      if(pass && !await tx.get("meta",passKey(keyId))){
        await tx.put("meta",pass,passKey(keyId));
        changed=true;
      }
      signal.throwIfAborted();
      return changed;
    });
  }

  async function hasStyleHeads(keyId:string,ids:readonly string[]){
    const heads=await database.read<Heads>("meta",headsKey(keyId));
    return ids.length>0 && ids.every(id=>!!heads?.[id]);
  }

  async function missingPurchases(keyId:string,ids:readonly string[],photoId:string){
    const [heads,photo]=await Promise.all([database.read<Heads>("meta",headsKey(keyId)),database.read("meta",passKey(keyId))]);
    const missing=ids.filter(id=>!heads?.[id]);
    if(!photo)missing.push(photoId);
    return new Set(missing);
  }

  async function readPieces(heads:Heads,handle:string,ids:string[]) {
    const pieces: Piece[] = [];
    // Use the same bounded verification window as receipt reconstruction.
    // Preserve order and never reuse evidence across deliveries.
    for(let i=0;i<ids.length;i+=4){
      const batch=await Promise.all(ids.slice(i,i+4).map(async id=>{
        const digest=heads[id];
        if(!digest)return;
        const source=await openHead(id,digest);
        if(source.derived.ownerReceizId===handle)return source.item;
      }));
      for(const item of batch)if(item)pieces.push(item);
    }
    return pieces;
  }

  async function readSelected(scope:string,handle:string,requested?:Selection,exclude:readonly string[]=[]) {
    // One consistent read for the selection, its heads and only the worn
    // originals. Keep SDK work outside the IndexedDB transaction.
    const held=await database.transaction(["meta"],"readonly",async tx=>{
      const selection=requested??await tx.get<Selection>("meta",lookKey(scope));
      if(!selection)return null;
      const heads=await tx.get<Heads>("meta",closetKey(scope))??{};
      const rows=await Promise.all(styleSlots.map(async slot=>{
        const id=selection[slot], sha=id && !exclude.includes(id) && heads[id];
        if(id && sha)return {id,sha,original:await tx.get("meta",sourceKey(sha))};
      }));
      return {selection,heads,rows};
    });
    if(!held)return null;
    const pieces=await Promise.all(held.rows.map(async row=>{
      if(!row)return [];
      const source=await verifyHead(row.id,row.sha,row.original);
      return source.derived.ownerReceizId===handle ? [source.item] : [];
    }));
    return {selection:held.selection,heads:held.heads,pieces:pieces.flat()};
  }

  // Read the committed preferences and their exact source bytes in one
  // snapshot. Do not serialize a preview, a pending purchase or a draft.
  async function captureAppearance(scope:string, handle:string, avatar?:string|null):Promise<WildzSavedAppearance> {
    const [keyId,characterDigest] = scope.split("/");
    const saved = await database.transaction(["meta"],"readonly",async tx=>{
      const [heads,selection,portrait,pass,picture] = await Promise.all([
        tx.get<Heads>("meta",headsKey(keyId)), tx.get<Selection>("meta",lookKey(scope)),
        tx.get("meta",portraitKey(scope)), tx.get<StyleOriginal>("meta",passKey(keyId)),
        tx.get<string>("meta",avatarKey(keyId))
      ]);
      const rows = await Promise.all(Object.entries(heads ?? {}).map(async ([id,sha]) =>
        ({id,sha,original:await tx.get<StyleOriginal>("meta",sourceKey(sha))})));
      return {rows,selection,portrait,pass,picture};
    });
    const originals:StyleOriginal[] = [];
    for (let i=0;i<saved.rows.length;i+=4) {
      const sources=await Promise.all(saved.rows.slice(i,i+4).map(row=>verifyHead(row.id,row.sha,row.original)));
      for(const source of sources) if(source.derived.ownerReceizId===handle) originals.push(source.original);
    }
    const photo = saved.picture ?? avatar;
    return {
      keyId, characterDigest, originals,
      ...(photo !== undefined ? {avatar:safeAvatarImageUrl(photo)} : {}),
      ...(saved.selection ? {selection:saved.selection} : {}),
      ...(isFaceFit(saved.portrait) ? {portrait:saved.portrait} : saved.portrait===false ? {portrait:null} : {}),
      ...(saved.pass ? {pass:await openPhotoPass(saved.pass,keyId,handle,undefined,artifacts)} : {})
    };
  }

  // Imported preferences select verified pieces. They never issue a style,
  // authorize a sale, grant Photo Face, or supersede a later held transfer.
  async function prepareAppearance(scope:string, handle:string, saved:WildzSavedAppearance) {
    const [keyId,characterDigest]=scope.split("/");
    if (saved.keyId!==keyId || saved.characterDigest!==characterDigest || !Array.isArray(saved.originals)
      || (saved.avatar!=null && safeAvatarImageUrl(saved.avatar)!==saved.avatar)
      || (saved.portrait!=null && !isFaceFit(saved.portrait))
      || (saved.selection!==undefined && (!saved.selection || typeof saved.selection!=="object" ||
        Object.entries(saved.selection).some(([slot,id])=>!styleSlots.some(key=>key===slot) ||
          typeof id!=="string" || !/^[a-f0-9]{64}$/.test(id))))) throw Error("wildz_restore_appearance_invalid");
    const pass=saved.pass && await openPhotoPass(saved.pass,keyId,handle,undefined,artifacts);
    const held=await database.read<Heads>("meta",headsKey(keyId)) ?? {};
    const accepted=new Map<string,StyleOriginal>();
    const seen=new Set<string>();
    for (let i=0;i<saved.originals.length;i+=4) {
      const sources=await Promise.all(saved.originals.slice(i,i+4).map(value=>openStyle(value,artifacts)));
      for(const source of sources) {
        const {item,original,derived,purchase}=source;
        if (seen.has(item.id) || derived.ownerReceizId!==handle ||
          (!derived.appendCount && handle!==tailor && purchase?.buyer!==handle)) throw Error("wildz_restore_appearance_invalid");
        seen.add(item.id);
        const previous=held[item.id];
        if (previous===original.artifactSha256) continue;
        if (previous && !followsStyle(await openHead(item.id,previous),source)) continue;
        accepted.set(item.id,original);
      }
    }
    // No SDK work inside the owner's atomic activation transaction.
    return async (tx:WildzContinuityTransaction, advance=false)=>{
      const heads=await tx.get<Heads>("meta",headsKey(keyId)) ?? {};
      for (const [id,original] of accepted) {
        if (heads[id]!==held[id]) throw Error("Wardrobe changed.");
        await tx.put("meta",original,sourceKey(original.artifactSha256));
        heads[id]=original.artifactSha256;
      }
      if(accepted.size)await tx.put("meta",heads,headsKey(keyId));
      if(pass && !await tx.get("meta",passKey(keyId)))await tx.put("meta",pass,passKey(keyId));
      await applyPreferences(tx,scope,saved,advance);
    };
  }

  // Legacy publications supply cosmetic hints only. readSelected and
  // readOpeningStyles still open each original before rendering anything.
  async function recoverPublishedAppearance(scope:string,handle:string,profile:PublicWildzProfile,hasAvatar:boolean) {
    const [,digest]=scope.split("/");
    if(profile.username!==canonicalWildzHandle(handle.replace(/\.receiz\.id$/,"")) || !digest || profile.explorer?.digest!==digest)return false;
    const look=profile.explorer.look;
    const avatar=hasAvatar ? null : safeAvatarImageUrl(profile.avatarImageUrl);
    const selection=look && selectedIds(look);
    return database.transaction(["meta"],"readwrite",async tx=>{
      const changed=await applyPreferences(tx,scope,{
        avatar:avatar??undefined, portrait:isFaceFit(look?.portrait)?look?.portrait:undefined,
        selection:selection && Object.keys(selection).length ? selection : undefined
      });
      const wanted=await tx.get<Selection>("meta",lookKey(scope));
      const heads=await tx.get<Heads>("meta",closetKey(scope));
      const pending=selection && styleSlots.some(slot=>{
        const id=selection[slot];
        return id && wanted?.[slot]===id && !heads?.[id];
      });
      return {changed,pending:Boolean(pending)};
    });
  }

  async function readEquipped(scope:string,handle:string) {
    const held=await readSelected(scope,handle);
    return held ? resolveLook(held.selection,held.pieces) : {};
  }

  async function readOpeningStyles(scope:string,handle:string) {
    const keyId=scope.slice(0,scope.lastIndexOf("/"));
    const localPortrait=async()=>{
      const fit=await database.read("meta",portraitKey(scope));
      if(!isFaceFit(fit))return;
      const pass=await database.read("meta",passKey(keyId));
      if(pass && await openPhotoPass(pass,keyId,handle,undefined,artifacts))return fit;
    };
    const [look,portrait]=await Promise.all([
      readEquipped(scope,handle),localPortrait().catch(()=>undefined)
    ]);
    return portrait?{...look,portrait}:look;
  }

  async function loadCloset(scope:string,handle:string) {
    const [storedHeads,selected,saved]=await database.transaction(["meta"],"readonly",tx=>Promise.all([
      tx.get<Heads>("meta",closetKey(scope)),
      tx.get<Selection>("meta",lookKey(scope)),
      tx.get<Selection & {designs?:string[]}>("meta",draftKey(scope))
    ]));
    const heads=storedHeads??{};
    const pieces = await readPieces(heads,handle,Object.keys(heads));
    const {designs,...ids}=saved??{};
    const draft=saved?ids:null;
    return {pieces,issued:new Set(Object.keys(heads)),equipped:resolveLook(selected??{},pieces),draft,designs};
  }

  async function saveEquipped(scope:string,handle:string,requested:Selection) {
    const key = closetKey(scope);
    const held=await readSelected(scope,handle,{...requested});
    if(!held)throw Error("Missing wardrobe originals.");
    const {selection,heads,pieces}=held;
    const look = resolveLook(selection,pieces);
    if (Object.keys(look).length !== Object.keys(selection).length) throw Error("Missing wardrobe originals.");
    await database.transaction(["meta"],"readwrite",async tx => {
      const current = await tx.get<Heads>("meta",key);
      if (pieces.some(item => current?.[item.id] !== heads[item.id])) throw Error("Wardrobe changed.");
      await tx.put("meta",selection,lookKey(scope));
    });
    return look;
  }
  function saveDraft(scope:string, selection:Selection, designs:string[] = []) {
    return database.transaction(["meta"],"readwrite",tx => tx.put("meta",{...selection,designs},draftKey(scope)));
  }
  async function pendingDesign(scope:string) {
    const code = await database.read<string>("meta",pendingKey(scope));
    return code ? fromDesignCode(code) : null;
  }

  async function generate(scope:string, handle:string, item:Piece,
    seal:(request:{code:string;confirmEdition:string})=>Promise<StyleOriginal>) {
    const code = designCode(item);
    if (handle !== tailor || fromDesignCode(code).id !== item.id) throw Error("Invalid house design.");
    // A pending recipe only allows resuming a lost response. It never grants custody.
    const digest = await database.transaction(["meta"],"readwrite",async tx => {
      const pending = await tx.get<string>("meta",pendingKey(scope));
      if (pending && pending !== code) throw Error("Resolve the previous edition first.");
      const held = (await tx.get<Heads>("meta",closetKey(scope)))?.[item.id];
      if (!held) await tx.put("meta",code,pendingKey(scope));
      else if (pending === code) await tx.delete("meta",pendingKey(scope));
      return held;
    });
    if (digest) {
      const held = await openHead(item.id,digest);
      if (held.derived.ownerReceizId !== tailor || held.derived.appendCount) throw Error("Already transferred.");
    } else {
      const source = await openStyle(await seal({code,confirmEdition:item.id}),artifacts);
      if (source.item.id !== item.id || source.derived.ownerReceizId !== tailor || source.derived.appendCount)
        throw Error("Unexpected edition.");
      await retainOpened(scope,handle,source);
    }
  }
  async function heldStyle(scope:string, handle:string, id:string) {
    const digest = (await database.read<Heads>("meta",closetKey(scope)))?.[id];
    if (!digest) throw Error("Missing piece.");
    const source = await openHead(id,digest);
    const seal = source.opened.sealedArtifact;
    if (source.derived.ownerReceizId !== handle || seal.kind !== "receiz.native-record-seal")
      throw Error("The selected piece changed owners.");
    return {seal,original:source.original};
  }
  async function backupOriginal(scope:string, handle:string, id:string) {
    const source = await heldStyle(scope,handle,id);
    return createReceizClient().artifacts.download(source.seal);
  }

  async function receivedTransfer(scope:string, buyer:string, source:Awaited<ReturnType<typeof openStyle>>) {
    const id = source.item.id;
    const digest = (await database.read<Heads>("meta",closetKey(scope)))?.[id];
    if (!digest) return false;
    const previous = await openHead(id,digest);
    // The buyer can buy back a piece that they previously sold.
    if (followsStyle(previous,source)) return false;
    await openStyleTransfer(source.original,previous.original,buyer,artifacts);
    return true;
  }

  async function retainTransfer(scope:string, buyer:string, previous:StyleOriginal, next:StyleOriginal) {
    const accepted = await openStyleTransfer(previous,next,buyer,artifacts);
    return retainOpened(scope,buyer,accepted);
  }
  return {recoverPublishedAppearance,captureAppearance,prepareAppearance,restorePurchases,hasStyleHeads,missingPurchases,readOpeningStyles,readStylePurchases,prepareOriginal,retainPurchase,heldStyle, receivedTransfer, retainTransfer, retain, readEquipped, loadCloset, saveEquipped, saveDraft, generate, pendingDesign, backupOriginal};
}
export const {recoverPublishedAppearance,captureAppearance,readOpeningStyles,readStylePurchases,prepareOriginal,retainPurchase,retain, readEquipped, loadCloset, saveEquipped, saveDraft, generate, pendingDesign, backupOriginal} = wardrobeStore(defaultContinuityDatabase);
