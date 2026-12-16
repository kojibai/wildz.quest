export function creationSessionExpired(cause: unknown) {
  const message = cause instanceof Error ? cause.message : String(cause);
  return /^(?:unauthorized|receiz_authority_required|receiz_wallet_authority_required|receiz_wallet_token_expired|401)$/i.test(message.trim())
    || !!cause && typeof cause === 'object' && 'status' in cause && cause.status === 401;
}

/** Only retry the same journal intent. The store pins the original command and
 * the material exchange recovers accepted attempts before any publication. */
export async function withCreationSessionRecovery<T>(
  admit: () => Promise<T>, reconnect: () => Promise<boolean>, current: () => boolean
): Promise<T> {
  try {
    return await admit();
  } catch (error) {
    if (!creationSessionExpired(error) || !current()) throw error;
    if (!await reconnect().catch(() => false) || !current()) throw error;
    return admit();
  }
}
