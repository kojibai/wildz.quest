import { createReceizClient, RECEIZ_DEFAULT_BASE_URL } from "@receiz/sdk";
import { WILDZ_RECEIZ_APPLICATION_ID } from "./wildz-application";
import { parseWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { WILDZ_PRODUCT } from "../wildz/product";
import { parsePublicWildsCardRecord } from "../../features/play/public-card-record";

// Same anonymous public source as the profile, independent of commerce
// credentials. The browser only needs this on a failed Wildz delivery.
export function publicCardReader(signal?: AbortSignal) {
  const { appState } = createReceizClient({
    baseUrl: process.env.RECEIZ_BASE_URL || RECEIZ_DEFAULT_BASE_URL,
    applicationId: WILDZ_RECEIZ_APPLICATION_ID,
    ...(signal ? { fetchImpl: (input: RequestInfo | URL, init?: RequestInit) =>
      fetch(input, { ...init, credentials: "omit", signal }) } : {})
  });
  return { readAppStateByUrl: (url: string) => appState.byUrl(url) };
}

export async function recoverPublishedProfileCard(id: string, handle: string, signal: AbortSignal) {
  const owner = parseWildzPlayerCoordinate(handle);
  if (!owner || !/^wilds:[a-f0-9]{24}$/.test(id) || signal.aborted) return null;
  const url = `${WILDZ_PRODUCT.origin}/u/${owner.actorId}/cards/${encodeURIComponent(id)}`;
  const source = await publicCardReader(signal).readAppStateByUrl(url);
  const record = !signal.aborted && parsePublicWildsCardRecord(source);
  return record && record.sourceUrl === url && record.assetId === id ? record : null;
}
