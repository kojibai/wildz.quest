import type {WildsDirectMessage} from "../play/wilds-messenger-core";
import {sameWildzPlayerCoordinate} from "../../lib/receiz/wildz-player-coordinate";

// Private message locations are only for finding the four originals that
// the existing gift reader requires. Never use them to release a card.
export type GiftLocation = {
  conversationId: string;
  clientMessageId: string;
  legId: string;
  role: "source" | "accepted" | "sender" | "recipient";
  assetId?: string;
};
type Parts = Partial<Record<GiftLocation["role"], GiftLocation>>;

export async function readPrivateGiftHistory(input: {
  owner: string;
  keyId: string;
  ids: ReadonlySet<string>;
  needed?(id:string, sourceSha:string):Promise<boolean>;
  signal: AbortSignal;
  current(): boolean;
  open(id:string, messages:WildsDirectMessage[]):Promise<void>;
}, fetcher = globalThis.fetch) {
  const live = () => !input.signal.aborted && input.current();
  const read = async (query: URLSearchParams) => {
    if (!live()) return null;
    const response = await fetcher("/api/wilds/messages/inbox?" + query, {
      cache:"no-store", credentials:"same-origin", signal:input.signal,
      headers:{"x-wildz-gift-history":"1"}
    });
    if (!response.ok || !live()) return null;
    const result = await response.json();
    if (!live() || result?.keyId !== input.keyId || typeof result.owner !== "string"
      || !sameWildzPlayerCoordinate(result.owner,input.owner)) return null;
    return result;
  };
  const pending = new Map<string, Parts>();
  const checked = new Set<string>();
  const needs = (id:string) => input.ids.has(id) && !checked.has(id);
  const seen = new Set<string>();
  let before = "";
  while (live() && checked.size < input.ids.size && !seen.has(before)) {
    seen.add(before);
    const page = await read(new URLSearchParams(before ? {before} : {}));
    if (!Array.isArray(page?.locations)) return;
    for (const row of page.locations as GiftLocation[]) {
      if (!live()) return;
      const key = JSON.stringify([row.conversationId,row.legId]);
      const parts = pending.get(key) ?? {};
      // Tied timestamps are ordered by message UUID, even across pages.
      // Let any of the four originals complete the exchange.
      if (row.assetId && !needs(row.assetId)) { pending.delete(key); continue; }
      parts[row.role] ??= row;
      const {accepted,source,sender,recipient} = parts;
      if (!accepted || !source || !sender || !recipient) {
        pending.set(key,parts);
        continue;
      }
      pending.delete(key);
      const id = sender.assetId;
      if (!id || !needs(id) || recipient.assetId !== id) continue;
      const sourceSha = source.clientMessageId.split(":").at(-1);
      if (!sourceSha || !/^[a-f0-9]{64}$/.test(sourceSha)) continue;
      if (input.needed && !await input.needed(id,sourceSha)) {
        checked.add(id);
        continue;
      }
      // Keep at most a single exchange in memory. Reopen each exact private
      // original by its native thread and message ID, never from a public URL.
      const exact = async ({conversationId,clientMessageId}: GiftLocation): Promise<WildsDirectMessage | null> => {
        const result = await read(new URLSearchParams({conversationId,clientMessageId}));
        const message = result?.message;
        return message?.nativeOriginal && message.clientMessageId === clientMessageId ? message : null;
      };
      // Two bounded reads per round. Missing approval never starts file reads.
      const [from,to] = await Promise.all([exact(sender),exact(recipient)]);
      if (!from || !to || !live()) continue;
      const [original,next] = await Promise.all([exact(source),exact(accepted)]);
      if (original && next && live()) {
        await input.open(id,[from,to,original,next]);
        checked.add(id);
      }
    }
    if (typeof page.before !== "string" || !page.before) return;
    before = page.before;
  }
}
