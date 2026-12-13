// integrations/payments/src/embedded.ts
var receiz = "https://receiz.com";
function embeddedCheckoutOptions(origin) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin || url.hostname.includes("*"))
    throw Error("Use your registered HTTPS app origin.");
  return { uiMode: "embedded", embedOrigin: origin };
}
function readBankeizCheckout(input, origin) {
  const { sessionId, amountUsdCents, clientSecret, embedUrl } = input ?? {};
  if (typeof sessionId !== "string" || !/^cs_[a-zA-Z0-9_]{8,200}$/.test(sessionId) || typeof clientSecret !== "string" || !clientSecret.startsWith(sessionId + "_secret_") || !/^cs_[a-zA-Z0-9_]+_secret_[a-zA-Z0-9_]+$/.test(clientSecret) || typeof amountUsdCents !== "string" || !/^[1-9]\d{0,7}$/.test(amountUsdCents) || typeof embedUrl !== "string") throw Error("Invalid embedded checkout session.");
  const url = new URL(embedUrl);
  if (url.origin !== receiz || url.username || url.password || url.hash || url.pathname !== "/payments/embed/checkout" || url.searchParams.size !== 2 || !url.searchParams.get("client_id") || url.searchParams.get("parent_origin") !== embeddedCheckoutOptions(origin).embedOrigin)
    throw Error("Checkout does not belong to this app.");
  return { sessionId, amountUsdCents, clientSecret, embedUrl };
}
function mountBankeizCheckout(target, input, events) {
  const { sessionId, amountUsdCents, clientSecret, embedUrl } = readBankeizCheckout(input, window.location.origin);
  const frame = document.createElement("iframe");
  frame.title = "Secure card checkout";
  frame.allow = "payment";
  frame.referrerPolicy = "no-referrer";
  frame.setAttribute("credentialless", "");
  frame.style.cssText = "width:100%;height:100%;border:0;display:block";
  const url = new URL(embedUrl);
  url.hash = new URLSearchParams({ client_secret: clientSecret, session_id: sessionId, amount_usd_cents: amountUsdCents }).toString();
  frame.src = url.href;
  let done = false;
  const timer = window.setTimeout(() => events.onError(), 2e4);
  const receive = (event) => {
    if (done || event.origin !== receiz || !frame.contentWindow || event.source !== frame.contentWindow || event.data?.source !== "receiz-pay-embed" || event.data.sessionId !== sessionId) return;
    switch (event.data.type) {
      case "checkout-ready":
        window.clearTimeout(timer);
        events.onReady?.();
        break;
      case "checkout-error":
        window.clearTimeout(timer);
        events.onError();
        break;
      case "checkout-complete":
        done = true;
        window.clearTimeout(timer);
        events.onCheck(sessionId);
        break;
    }
  };
  window.addEventListener("message", receive);
  target.appendChild(frame);
  return () => {
    done = true;
    window.clearTimeout(timer);
    window.removeEventListener("message", receive);
    frame.remove();
  };
}
export {
  embeddedCheckoutOptions,
  mountBankeizCheckout,
  readBankeizCheckout
};
//# sourceMappingURL=embedded.js.map
