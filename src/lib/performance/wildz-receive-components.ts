import type { ComponentTransfer } from "./wildz-component-transfer";
import type { PlayState } from "../../features/play/game-state";

/** Fill only this request's private structured clone. Publication and the
 * existing durable verifier run only after the whole index has arrived. */
export function receiveWildzComponents(input: { playState: Pick<PlayState, "ownedWorldAdditions"> },
  { port, count }: ComponentTransfer) {
  const table = input.playState.ownedWorldAdditions.constructionComponents;
  return new Promise<void>((resolve, reject) => {
    let remaining = count;
    const fail = () => { port.close(); reject(Error("wildz_incomplete_component_transfer")); };
    if (!Number.isSafeInteger(count) || count < 1 || !table || Object.keys(table).length) return fail();
    port.onmessageerror = fail;
    port.onmessage = ({ data }) => {
      if (!Array.isArray(data) || !data.length || data.length > remaining) return fail();
      for (const entry of data) {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string"
          || Object.hasOwn(table, entry[0]) || !entry[1] || typeof entry[1] !== "object") return fail();
        Object.defineProperty(table, entry[0], { value: entry[1], enumerable: true, configurable: true, writable: true });
      }
      remaining -= data.length;
      if (!remaining) { port.close(); resolve(); }
    };
  });
}
