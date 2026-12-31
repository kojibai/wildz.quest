import assert from "node:assert/strict";
import {test} from "node:test";
import {exchangesFor} from "../src/features/play/wilds-exchange-history";
import {appendWildsDirectMessage} from "../src/features/play/wilds-messenger-ledger";
import {mergeWildsConversations,retainWildsMessages} from "../src/features/play/wilds-messenger-core";
import {admitWildzMarketOfferMessage,projectWildzMarketOffers,wildzMarketOfferMessageId} from "../src/features/market/wildz-market-offers";
import {sanitizePublicWildzProfile} from "../src/features/profile/public-profile";

const digest="a".repeat(64);
const buyer={handle:"artbuyer.receiz.id",id:"artbuyer.receiz.id"};
const seller={handle:"artmaker.receiz.id",id:"artmaker.receiz.id"};
const offer={schema:"wildz.print-offer.v1",offerId:"market:offer:fieldprint-001",assetId:"print:"+digest,title:"First light",
  proofDigest:"sha256:"+digest,buyerHandle:buyer.handle,ownerHandle:seller.handle,claimHead:null,claimKaiUPulse:null,priceUsdCents:"1234"};
const admit=(term:unknown)=>admitWildzMarketOfferMessage({kind:"market-offer",offer:term},buyer.handle,seller.handle);

test("print proposals stay in the private conversation, never becoming creature purchases or payments",()=>{
  const context=admit(offer);
  for(const field of [{buyerHandle:seller.handle},{ownerHandle:buyer.handle},{claimHead:"invalid"},{priceUsdCents:"0"},{assetId:"wilds:"+"a".repeat(24)},{proofDigest:"sha256:"+"b".repeat(64)}]){
    assert.throws(()=>admit({...offer,...field}));
  }
  assert.throws(()=>admitWildzMarketOfferMessage({kind:"market-offer-response",offer,outcome:"accepted",listingId:"market:listing:"+digest},seller.handle,buyer.handle));
  const input={context,clientMessageId:wildzMarketOfferMessageId(context),sender:buyer,recipient:seller,body:"One signed copy."};
  const {conversation,message}=appendWildsDirectMessage(input);
  assert.equal(appendWildsDirectMessage(input).message.id,message.id);
  assert.deepEqual(projectWildzMarketOffers([conversation],buyer.handle,[]),[]);
  const chat=Array.from({length:1100},(_,i)=>({...message,id:"msg-"+i,context:undefined,createdAt:new Date(Date.parse(message.createdAt)+i+1).toISOString()}));
  const thread=mergeWildsConversations(conversation,{...conversation,messages:chat});
  const cached={...thread,messages:retainWildsMessages(thread.messages,120)};
  assert.equal(cached.messages.length,121);
  for(const actor of [buyer.id,seller.id]){
    const rows=exchangesFor([cached,cached],actor);
    assert.equal(rows.length,1);
    assert.equal(rows[0]?.status,"Offered");
    assert.equal(rows[0]?.fields["Field print"],offer.proofDigest);
    assert.match(rows[0]!.fields.Price,/12\.34/);
    assert.doesNotMatch(JSON.stringify(rows),/One signed copy/);
  }
  assert.deepEqual(exchangesFor([cached],"unrelated"),[]);
  assert.deepEqual(exchangesFor([{...cached,messages:[{...message,recipientId:"outsider"}]}],buyer.id),[]);
});
test("profile previews expose only a bounded framed reproduction and its signed file reference",()=>{
  const preview={digest,title:"First light",image:"data:image/jpeg;base64,AAAA"};
  const source={username:"artmaker"};
  const legacy=sanitizePublicWildzProfile(source);
  assert.ok(!("featuredPrints" in legacy));
  const profile=sanitizePublicWildzProfile({...source,featuredPrints:[{...preview,voice:"secret",position:{x:320},original:"private"},preview]});
  assert.deepEqual(profile.featuredPrints,[preview]);
  for(const field of [{digest:"weak"},{image:"https://external.invalid/img.jpg"},{image:preview.image+"x".repeat(55000)}]){
    assert.deepEqual(sanitizePublicWildzProfile({...source,featuredPrints:[{...preview,...field}]}),legacy);
  }
});

test("opening history formats the original transaction timestamp and keeps unrelated threads private", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { WildsExchangeHistory } = await import("../src/features/play/WildsExchangeHistory");
  const context = admit({ ...offer, offerId: "market:offer:fieldprint-date" });
  const { conversation, message } = appendWildsDirectMessage({
    context, clientMessageId: wildzMarketOfferMessageId(context), sender: buyer, recipient: seller, body: "Private"
  });
  const view = (actor: string) => renderToStaticMarkup(createElement(WildsExchangeHistory, {
    actor, threads: [conversation], close() {}
  }));
  assert.doesNotMatch(view("unrelated"), /<time/);
  const expected = new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
  }).format(Date.parse(message.createdAt));
  assert.ok(view(buyer.id).includes(expected));
  assert.ok(view(seller.id).includes(expected));
});
