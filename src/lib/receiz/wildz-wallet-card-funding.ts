import { embeddedCheckoutOptions, readBankeizCheckout, type BankeizCheckout } from "@bankeiz/payments/embedded";
import type { CheckoutRequest } from "@receiz/sdk";
import { validateWildzCardCheckoutUrlV128 } from "./wildz-card-checkout-url-v128";

export type WildzWalletDeposit = Readonly<{ reference: string; cents: string }>;
type CheckoutSession = WildzWalletDeposit & Readonly<{ sessionId: string } & ({ mode: "embedded"; checkoutUrl?: never } | { mode?: "hosted"; checkoutUrl: string })>;
export type WildzWalletFundingResult =
  | { status: "checkout"; checkout: CheckoutSession; embedded?: BankeizCheckout }
  | { status: "open"; embedded?: BankeizCheckout }
  | { status: "settling" | "expired" }
  | { status: "credited"; amountPhiMicro: string };

export function parseWildzDepositAmount(value: string) {
  const dollars = value.trim();
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(dollars)) return null;
  const [whole, fraction = ""] = dollars.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return cents >= 50n && cents <= 10_000_000n ? cents.toString() : null;
}

export function isWildzDepositBasis<T>(value: T): value is T & WildzWalletDeposit {
  const input = value as Partial<WildzWalletDeposit> | null;
  return !!input && typeof input.reference === "string" && /^[a-f0-9-]{36}$/.test(input.reference)
    && typeof input.cents === "string" && /^[1-9]\d{1,7}$/.test(input.cents)
    && BigInt(input.cents) >= 50n && BigInt(input.cents) <= 10_000_000n;
}

const sessionIdValid = (value: unknown): value is string => typeof value === "string" && /^cs_[a-zA-Z0-9_]{8,200}$/.test(value);
export function isWildzDepositSession(value: unknown): value is CheckoutSession {
  if (!isWildzDepositBasis(value)) return false;
  const session = value as Partial<CheckoutSession>;
  if (!sessionIdValid(session.sessionId)) return false;
  if (session.mode === "embedded") return session.checkoutUrl === undefined;
  try { return validateWildzCardCheckoutUrlV128(session.checkoutUrl, session.sessionId) === session.checkoutUrl; }
  catch { return false; }
}

const asRecord = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

export async function prepareWildzWalletCardFunding(input: unknown, context: {
  origin: string;
  embedded?: boolean;
  userId: string;
  profileHandle: string;
  checkout(body: CheckoutRequest): Promise<unknown>;
  check(sessionId: string): Promise<unknown>;
}): Promise<WildzWalletFundingResult> {
  const request = asRecord(input);
  if (!request || !isWildzDepositBasis(request)) throw Error("Choose a valid deposit amount.");
  if (request.ownerHandle !== context.profileHandle) throw Error("This deposit belongs to another Wallet.");
  const keys = Object.keys(request).sort().join(",");
  if (request.action === "start" && keys === "action,cents,ownerHandle,reference") {
    const cents = BigInt(request.cents);
    const amountUsd = `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
    const returnUrl = `${context.origin}/?walletDeposit=1`;
    const result = asRecord(await context.checkout({
      accountFunding: true,
      amountUsd,
      currency: "usd",
      ...(context.embedded ? embeddedCheckoutOptions(context.origin) : { uiMode: "hosted" as const }),
      referenceId: request.reference,
      description: "Wildz Wallet deposit",
      successUrl: returnUrl,
      cancelUrl: returnUrl
    }));
    const checkout = asRecord(result?.checkout);
    if (context.embedded && result?.ok === true && checkout?.mode === "embedded" && checkout.currency === "usd"
      && checkout.amountUsdCents === request.cents && checkout.referenceId === request.reference && sessionIdValid(checkout.sessionId)) {
      const saved = { reference: request.reference, cents: request.cents, sessionId: checkout.sessionId, mode: "embedded" as const };
      return { status: "checkout", checkout: saved, embedded: readBankeizCheckout(checkout, context.origin) };
    }
    const exact = { reference: request.reference, cents: request.cents, sessionId: checkout?.sessionId, checkoutUrl: checkout?.url };
    if (result?.ok !== true || checkout?.mode !== "hosted" || checkout.currency !== "usd"
      || checkout.amountUsdCents !== request.cents || checkout.referenceId !== request.reference || !isWildzDepositSession(exact)) {
      throw Error("Receiz did not confirm the original checkout.");
    }
    return { status: "checkout", checkout: exact };
  }
  if (request.action !== "check" || keys !== "action,cents,ownerHandle,reference,sessionId" || !sessionIdValid(request.sessionId)) {
    throw Error("Open the original deposit to check its status.");
  }
  const result = asRecord(await context.check(request.sessionId));
  const session = asRecord(result?.session);
  if (result?.ok !== true || !session || session.sessionId !== request.sessionId || session.referenceId !== request.reference
    || session.currency !== "usd" || session.amountUsdCents !== request.cents) throw Error("Receiz returned a different deposit session.");
  if (session.isPaid !== true) {
    if (session.isPaid === false && result.settlement == null) {
      if (session.state === "expired") return { status: "expired" };
      if (session.state === "open" && context.embedded && session.mode === "embedded" && session.embedUrl)
        return { status: "open", embedded: readBankeizCheckout(session, context.origin) };
      if (session.state === "open") return { status: "open" };
    }
    return { status: "settling" };
  }
  const settlement = asRecord(result?.settlement);
  if (!settlement) return { status: "settling" };
  if (settlement.userId !== context.userId || settlement.amountUsdCents !== request.cents
    || typeof settlement.amountPhiMicro !== "string" || !/^[1-9]\d{0,39}$/.test(settlement.amountPhiMicro)) {
    throw Error("Receiz returned a deposit for another account or amount.");
  }
  return { status: "credited", amountPhiMicro: settlement.amountPhiMicro };
}
