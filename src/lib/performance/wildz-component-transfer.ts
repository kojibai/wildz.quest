import { retainedProofIndex } from "../../features/play/wilds-received-proof-immutability";
import { yieldWildzForeground } from "./wildz-foreground-yield";
import type { PlayState } from "../../features/play/game-state";

export type WorldSave = { playState: Pick<PlayState, "ownedWorldAdditions"> };
export type ComponentTransfer = { port: MessagePort; count: number };

/** Snapshot mutable state in the original post. Only rows already retained by
 * the source reader can cross in later tasks. No second resident world index. */
export function postWildzSave<T extends WorldSave>(
  input: T, post: (snapshot: T, transfer?: ComponentTransfer) => void, active: () => boolean
) {
  const world = input.playState.ownedWorldAdditions;
  const table = world?.constructionComponents;
  const rows = table && typeof MessageChannel !== "undefined" && retainedProofIndex(table);
  const keys = rows && Object.keys(rows);
  if (!rows || !keys || keys.length < 4) return post(input);

  const { port1, port2 } = new MessageChannel();
  try {
    post({ ...input, playState: { ...input.playState,
      ownedWorldAdditions: { ...world, constructionComponents: {} } } }, { port: port2, count: keys.length });
  } catch (error) {
    port1.close();
    port2.close();
    throw error;
  }

  async function send(snapshot: NonNullable<typeof table>, ids: string[]) {
    try {
      let started = performance.now();
      for (let at = 0; at < ids.length; at += 2) {
        if (!active()) return;
        port1.postMessage(ids.slice(at, at + 2).map(id => [id, snapshot[id]]));
        if (at + 2 < ids.length && performance.now() - started >= 2) {
          await yieldWildzForeground();
          started = performance.now();
        }
      }
    } catch {
      // The worker must reject a partial snapshot before entering storage.
      port1.postMessage(null);
    } finally { port1.close(); }
  }
  void send(rows, keys);
}
