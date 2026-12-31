type GameplaySource = Readonly<{
  session: Readonly<{ keyId: string; actorId: string }>;
  restoreEpoch: number;
}>;

/** A delayed old game callback must never write into a newly activated seal. */
export function isCurrentWildzGameplaySource(current: GameplaySource | null, source: GameplaySource) {
  return current !== null && current.session.keyId === source.session.keyId
    && current.session.actorId === source.session.actorId
    && current.restoreEpoch === source.restoreEpoch;
}

// Scoped to the explicit activation event. No player data, persisted flags,
// account bootstrap, transport status or reconnect can manufacture a login.
export function createWildzLoginRead() {
  let pending: GameplaySource | null = null;
  return {
    activate({session,restoreEpoch}:GameplaySource) {
      pending = {session:{keyId:session.keyId,actorId:session.actorId},restoreEpoch};
    },
    take(current:GameplaySource) {
      const requested = pending;
      pending = null;
      return requested !== null && isCurrentWildzGameplaySource(current,requested);
    }
  };
}
