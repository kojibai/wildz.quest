import type { ComponentTransfer, WorldSave } from "./wildz-component-transfer";

/** Fill only this request's private structured clone. Publication and the
 * existing durable verifier run only after the whole index has arrived. */
export function receiveWildzComponents(input: WorldSave, { port, count, cards = 0 }: ComponentTransfer) {
  const table = input.playState.ownedWorldAdditions?.constructionComponents;
  const inventory = input.playState.inventory;
  return new Promise<void>((resolve, reject) => {
    let remaining = count - cards;
    const fail = () => { port.close(); reject(Error("wildz_incomplete_component_transfer")); };
    if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(cards) || cards < 0 || remaining < 0
      || (remaining && (!table || Object.keys(table).length))
      || (cards && (!Array.isArray(inventory) || inventory.length))) return fail();
    port.onmessageerror = fail;
    port.onmessage = ({ data }) => {
      if (remaining) {
        if (!table || !Array.isArray(data) || !data.length || data.length > remaining) return fail();
        for (const entry of data) {
          if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string"
            || Object.hasOwn(table, entry[0]) || !entry[1] || typeof entry[1] !== "object") return fail();
          Object.defineProperty(table, entry[0], { value: entry[1], enumerable: true, configurable: true, writable: true });
        }
        remaining -= data.length;
      } else {
        if (!inventory || data?.offset !== inventory.length || !Array.isArray(data.cards)
          || !data.cards.length || data.cards.length > 32 || inventory.length + data.cards.length > cards) return fail();
        for (const card of data.cards) {
          if (!card || typeof card !== "object") return fail();
          inventory.push(card);
        }
      }
      if (!remaining && (!cards || inventory?.length === cards)) { port.close(); resolve(); }
    };
  });
}
