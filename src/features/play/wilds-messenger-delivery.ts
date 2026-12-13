export class WildsMessageZeroWriteError extends Error {
  readonly writesOnFailure = 0;
}

// Scope this to one messenger and actor. The next poll must always be able
// to see new messages, even after a failed request or an empty response.
export function createWildsInboxReader<T>(read: (query: string) => Promise<T>) {
  const pending = new Map<string, Promise<T>>();
  return (query: string) => {
    const current = pending.get(query);
    if (current) return current;
    const operation = read(query).finally(() => pending.delete(query));
    pending.set(query, operation);
    return operation;
  };
}

export function wildsMessageRequestFailure(value: unknown): Error {
  const result = value && typeof value === "object" ? value as { error?: unknown; writesOnFailure?: unknown } : null;
  const code = typeof result?.error === "string" ? result.error : "wilds_message_request_failed";
  const message = code === "receiz_recipient_binding_unavailable"
    ? "The verified recipient identity is unavailable. No creature offer was issued."
    : code === "wilds_recipient_binding_invalid"
      ? "The recipient's verified identity does not match this username. No creature offer was issued."
      : code;
  return result?.writesOnFailure === 0 ? new WildsMessageZeroWriteError(message) : Error(message);
}

export function assertWildsPrivateMessagePublished(value: unknown) {
  const result = value && typeof value === "object" ? value as { published?: unknown; mode?: unknown } : null;
  if (result?.published !== true || result.mode !== "receiz_synced") throw Error("wilds_private_delivery_pending");
}


// The protected thread actions reject these codes before appending a message.
export async function retryWildsWalletMessageAfterAuthorityRefusal<T>(
  dispatch: () => Promise<T>,
  renew: () => Promise<boolean>,
): Promise<T> {
  try {
    return await dispatch();
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "";
    if (code !== "receiz_wallet_authority_required" && code !== "wilds_wallet_bearer_identity_required") throw cause;
    if (!await renew()) throw cause;
    return dispatch();
  }
}
