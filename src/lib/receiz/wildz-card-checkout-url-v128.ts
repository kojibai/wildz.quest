/** Hosted checkout navigation is restricted to Stripe's HTTPS checkout host. */
export function validateWildzCardCheckoutUrlV128(value:unknown,sessionId?:string){
 if(typeof value!=='string')throw Error('The hosted card checkout URL is missing.');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.port||url.username||url.password)throw Error('The hosted card checkout URL is invalid.');
 // When the hosted URL carries the checkout ID, it must name the
 // same session we will later check. Keep provider query and fragment intact.
 const hostedId = /^\/c\/pay\/(cs_[^/]+)/.exec(decodeURIComponent(url.pathname))?.[1];
 if(sessionId && hostedId && hostedId!==sessionId)throw Error('The hosted card checkout session changed.');
 return url.toString();
}
