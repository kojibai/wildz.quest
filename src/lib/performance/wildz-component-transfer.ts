import { isAdmittedWildsCard } from "../../features/play/admitted-inventory";
import { yieldOpeningPaint } from "../../features/play/schedule-after-paint";
import { retainedProofIndex } from "../../features/play/wilds-received-proof-immutability";
import { yieldWildzForeground } from "./wildz-foreground-yield";
import type { PlayState } from "../../features/play/game-state";

export type WorldSave = { playState: Pick<PlayState, "ownedWorldAdditions"> & Partial<Pick<PlayState, "inventory">> };
export type ComponentTransfer = { port: MessagePort; count: number; cards?: number };

// A full Vault can take several frames just to clone into postMessage.
// Capture order synchronously. Only immutable admitted objects may follow later.
function retainedCards(inventory: PlayState["inventory"] | undefined) {
  if (!inventory || inventory.length < 1024) return;
  const snapshot = inventory.slice();
  for (const card of snapshot) if (!isAdmittedWildsCard(card)) return;
  return snapshot;
}

/** Snapshot mutable state in the original post. Only rows already retained by
 * the source reader can cross in later tasks. No second resident world index. */
export function postWildzSave<T extends WorldSave>(
  input: T, post: (snapshot: T, transfer?: ComponentTransfer) => void, active: () => boolean
) {
  if (typeof MessageChannel === "undefined") return post(input);
  const world = input.playState.ownedWorldAdditions;
  const table = world?.constructionComponents;
  const rows = table && retainedProofIndex(table);
  const keys = rows ? Object.keys(rows) : [];
  const cards = retainedCards(input.playState.inventory);
  if (keys.length < 4 && !cards) return post(input);

  const { port1, port2 } = new MessageChannel();
  try {
    post({ ...input, playState: { ...input.playState,
      ...(keys.length ? { ownedWorldAdditions: { ...world, constructionComponents: {} } } : {}),
      ...(cards ? { inventory: [] } : {})
    } }, { port: port2, count: keys.length + (cards?.length ?? 0), ...(cards ? { cards: cards.length } : {}) });
  } catch (error) {
    port1.close();
    port2.close();
    throw error;
  }

  async function send() {
    try {
      let started = performance.now();
      for (let at = 0; at < keys.length; at += 2) {
        if (!active()) return port1.postMessage(null);
        port1.postMessage(keys.slice(at, at + 2).map(id => [id, rows![id]]));
        if ((at + 2 < keys.length || cards) && performance.now() - started >= 2) {
          await yieldWildzForeground();
          started = performance.now();
        }
      }
      if (!cards) return;
      for (let offset = 0; offset < cards.length; offset += 32) {
        if (!active()) return port1.postMessage(null);
        port1.postMessage({ offset, cards: cards.slice(offset, offset + 32) });
        // Boosted continuations can all run before the next animation
        // callback. Give a visible game a bounded paint opportunity.
        if (offset + 32 < cards.length && performance.now() - started >= 3) {
          if (typeof document !== "undefined" && document.visibilityState === "visible") await yieldOpeningPaint();
          else await yieldWildzForeground();
          started = performance.now();
        }
      }
    } catch {
      // The worker must reject a partial snapshot before entering storage.
      port1.postMessage(null);
    } finally { port1.close(); }
  }
  void send();
}
