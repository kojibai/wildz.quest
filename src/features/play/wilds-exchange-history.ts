import type { WildsConversation, WildsDirectMessage } from "./wilds-messenger-core";
import { formatWildsPhiExact,formatWildsUsdCents } from "./wallet/wilds-wallet-format";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

export type ExchangeNote=Readonly<{
  id:string;at:string;title:string;status:string;sender:string;recipient:string;
  fields:Record<string,string>;creature?:boolean;
}>;

// Display only. Never use a conversation, a receipt number, or a participant
// name as a custody decision. Only take explicitly public descriptive fields.
function describe(message:WildsDirectMessage):ExchangeNote|undefined {
  const c=message.context;
  if(!c || message.deletedAt || message.editedAt || !Number.isFinite(Date.parse(message.createdAt)))return;
  const note=(title:string,status:string,fields:Record<string,string>,creature=false,reverse=false):ExchangeNote=>({
    id:message.id,at:message.createdAt,title,status,creature,fields,
    sender:reverse?message.recipientHandle:message.senderHandle,
    recipient:reverse?message.senderHandle:message.recipientHandle,
  });
  switch(c.kind){
    case "group-invite":return;
    case "card-offer":return note(c.offer.card.manifest.name,"Offered",{
      Creature:c.offer.card.id,Transfer:c.offer.instrument.plan.transferId},true);
    case "card-transfer":{
      // The receiver posts the acknowledgment. The creature travelled the other way.
      if(!sameWildzPlayerCoordinate(c.sourceHandle,message.recipientHandle) ||
         !sameWildzPlayerCoordinate(c.targetHandle,message.senderHandle))return;
      return note(c.card.manifest.name,"Received",{
        Creature:c.card.id,Transfer:c.transferId,Receipt:c.receiptId,
        "Previous keeper":c.priorOwnerReceizId,"Next keeper":c.nextOwnerReceizId},true,true);
    }
    case "phi-transfer":return note("Φ"+formatWildsPhiExact(c.amountPhiMicro),"Paid",{Receipt:c.transferReference});
    case "portable-claim":return note(c.title,"Claimed",{Claim:c.claimId,Receipt:c.executionId},false,true);
    case "resource-offer":return note(c.title,"Offered",{Claim:c.claimId});
    case "market-offer":
    case "market-offer-response":
      return note(c.offer.title,c.kind==="market-offer"?"Offered":c.outcome,{
        ...(c.offer.schema==="wildz.print-offer.v1"?{"Field print":c.offer.proofDigest}:{}),
        Price:formatWildsUsdCents(c.offer.priceUsdCents),Offer:c.offer.offerId,
        Buyer:c.offer.buyerHandle,Keeper:c.offer.ownerHandle});
    case "trade-package":return note(c.stage==="offer"?"Trade offer":"Counteroffer","Proposed",{
      Offered:"Φ"+formatWildsPhiExact(c.draft.offered.phiMicro),
      Items:String(c.draft.offered.assets.length),Requested:"Φ"+formatWildsPhiExact(c.draft.requestedPhiMicro),
      Note:c.draft.requestNote,Reference:c.draft.attemptId});
    case "trade-staged-approval":return note(c.plan.agreement.purpose==="gift"?"Gift":"Trade","Approved",{
      Agreement:c.plan.tradeId,Approval:c.approval.approvalId,Stages:String(c.plan.legs.length)});
    case "trade-staged-progress":return note("Trade update",c.outcome.status,{Agreement:c.tradeId,Stage:c.legId});
    case "trade-bearer-source":return note("Creature gift","Offered",{Agreement:c.tradeId,Stage:c.legId},true);
    case "trade-bearer-accepted":return note("Creature gift","Received",{
      Agreement:c.tradeId,Stage:c.legId,Receipt:c.original.artifactSha256},true,true);
    case "trade-resource-source":return note("Supply parcel","Offered",{Agreement:c.tradeId,Stage:c.legId});
    case "trade-resource-accepted":return note("Supply parcel","Received",{
      Agreement:c.tradeId,Stage:c.legId,Parcel:c.receipt.packageId,Receipt:c.receipt.acceptedAppendId},false,true);
  }
}

export function exchangesFor(conversations:readonly WildsConversation[],actor:string){
  const seen=new Set<string>();
  const entries:ExchangeNote[]=[];
  for(const thread of conversations){
    if(!thread.participants.some(p=>p.id===actor))continue;
    for(const message of thread.messages){
      if(!message.context || message.conversationId!==thread.id ||
        ![message.senderId,message.recipientId].includes(actor) ||
        !thread.participants.some(p=>p.id===message.senderId) ||
        !thread.participants.some(p=>p.id===message.recipientId))continue;
      try{
        const row=describe(message);
        if(!row)continue;
        const id=JSON.stringify([thread.id,message.context.kind,row.fields.Receipt || row.id]);
        if(seen.has(id))continue;
        seen.add(id);entries.push(row);
      }catch{ /* A damaged preview cannot hide the remaining entries. */ }
    }
  }
  return entries.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
}
