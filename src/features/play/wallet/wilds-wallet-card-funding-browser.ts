"use client";

import { defaultContinuityDatabase as database } from "@/lib/receiz/wildz-active-identity";
import { isWildzDepositBasis, isWildzDepositSession, type WildzWalletDeposit, type WildzWalletFundingResult } from "@/lib/receiz/wildz-wallet-card-funding";
import { authorizeWildsWalletReadWithIdentity } from "./wilds-wallet-read-authorization";

type Scope = Readonly<{ keyId: string; ownerHandle: string }>;
type Deposit = { stage: "submitting"; basis: WildzWalletDeposit }
  | { stage: "checkout"; checkout: Extract<WildzWalletFundingResult, { status: "checkout" }>["checkout"] };
const keyFor = ({ keyId, ownerHandle }: Scope) => JSON.stringify(["wildz.wallet-card-deposit.v1", keyId, ownerHandle]);
const depositRef = (value?: Deposit | null) => value?.stage === "submitting" ? value.basis.reference : value?.checkout.reference;

export async function readWalletDeposit(scope: Scope): Promise<Deposit | null> {
  const saved = await database.read<Deposit>("meta", keyFor(scope));
  if (saved === null) return null;
  if (saved && (saved.stage === "submitting" && isWildzDepositBasis(saved.basis)
    || saved.stage === "checkout" && isWildzDepositSession(saved.checkout))) return saved;
  throw Error("The saved deposit could not be read. Keep this device to recover it.");
}

async function replaceDeposit(scope: Scope, expected: string | undefined, next?: Deposit) {
  const key = keyFor(scope);
  await database.transaction(["meta"], "readwrite", async tx => {
    const current = await tx.get<Deposit>("meta", key);
    // A damaged record with no usable reference is still occupied.
    if (expected === undefined ? current !== null : depositRef(current) !== expected) throw Error("This Wallet deposit changed in another tab. Reopen the Wallet.");
    if (next) await tx.put("meta", next, key);
    else await tx.delete("meta", key);
  });
}

class NotDispatched extends Error {}

async function requestFunding(scope: Scope, input: Record<string, unknown>) {
  const response = await fetch("/api/wilds/wallet/funding", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", "x-wildz-checkout": "embedded" },
    body: JSON.stringify({ ...input, ownerHandle: scope.ownerHandle })
  });
  const result = await response.json();
  if (!response.ok) {
    if (result?.dispatched === false) throw new NotDispatched("Receiz could not open this Wallet deposit. Check your connection and try again.");
    throw Error("Receiz is still confirming the original deposit.");
  }
  return result as WildzWalletFundingResult;
}

export async function startWalletDeposit(scope: Scope, cents: string, isCurrent: () => boolean) {
  if (!await authorizeWildsWalletReadWithIdentity(scope.keyId, undefined, "market-funding") || !isCurrent()) {
    throw Error("Open the same Receiz ID to continue.");
  }
  const basis = { reference: crypto.randomUUID(), cents };
  if (!isWildzDepositBasis(basis)) throw Error("Choose a valid deposit amount.");
  await replaceDeposit(scope, undefined, { stage: "submitting", basis });
  try {
    if (!isCurrent()) throw new NotDispatched("Reopen the same Wallet to add funds.");
    const result = await requestFunding(scope, { action: "start", ...basis });
    if (result.status !== "checkout" || !isWildzDepositSession(result.checkout)
      || result.checkout.reference !== basis.reference || result.checkout.cents !== basis.cents) {
      throw Error("Receiz is still confirming the original deposit.");
    }
    const saved = { stage: "checkout", checkout: result.checkout } as const;
    await replaceDeposit(scope, basis.reference, saved);
    return { ...saved, embedded: result.embedded };
  } catch (error) {
    if (error instanceof NotDispatched) await replaceDeposit(scope, basis.reference);
    throw error;
  }
}

export async function checkWalletDeposit(scope: Scope, saved: Extract<Deposit, { stage: "checkout" }>, isCurrent: () => boolean) {
  if (!await authorizeWildsWalletReadWithIdentity(scope.keyId, undefined, "market-funding") || !isCurrent()) {
    throw Error("Open the same Receiz ID to check your deposit.");
  }
  const { reference, cents, sessionId } = saved.checkout;
  const result = await requestFunding(scope, { action: "check", reference, cents, sessionId });
  if (result.status === "checkout" || !["open", "settling", "expired", "credited"].includes(result.status)) {
    throw Error("Receiz could not confirm the original deposit.");
  }
  // Leave recovery intact if the wallet closed or the identity changed mid-read.
  if (isCurrent() && (result.status === "credited" || result.status === "expired")) await replaceDeposit(scope, reference);
  return result;
}
