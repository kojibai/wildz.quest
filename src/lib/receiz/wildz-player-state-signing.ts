import { assertWildzPublicationIdentity } from "./wildz-publication-identity";
import { createReceizAppStateFeed, createReceizClient, createReceizPublicStoreStateRecord, RECEIZ_PUBLIC_STORE_STATE_FEED_SCHEMA } from "@receiz/sdk";
import type { JsonObject, ReceizKeyFile, ReceizPublicStoreSignedPublish } from "@receiz/sdk";
import { canonicalPortableCardJson } from "../../features/play/portable-card";
import { parseWildzPlayerCoordinate } from "./wildz-player-coordinate";

export type WildzPlayerStatePublication = {
  sourceUrl: string;
  merchantReceizId: string;
  envelope: JsonObject;
  part?: string;
};

function publicationInput(publication: WildzPlayerStatePublication) {
  const { sourceUrl, merchantReceizId, envelope } = publication;
  const namespace = `wildz:player-state:v1:${merchantReceizId}`;
  return {
    tenantHost: new URL(sourceUrl).hostname,
    merchantReceizId,
    sourceUrl,
    namespace,
    title: "Wildz private Receiz ID continuity",
    projectionState: "published",
    platform: "Wildz",
    storeStateRecord: envelope,
    record: {},
    data: envelope
  };
}

export async function signWildzPlayerStatePublication(
  publication: WildzPlayerStatePublication,
  actorId: string,
  origin: string,
  keyFile: ReceizKeyFile
) {
  assertWildzPublicationIdentity(keyFile);
  const owner = parseWildzPlayerCoordinate(actorId);
  const part = publication.part;
  if (part !== undefined && (typeof part !== "string" || !/^[a-f0-9]{64}$/.test(part))) throw Error("wildz_player_state_part_invalid");
  if (!owner || publication.merchantReceizId !== owner.profileHandle
    || publication.sourceUrl !== new URL(`/api/wilds/player-state/source/${owner.profileHandle}${part ? "/parts/" + part : ""}`, origin).toString()
    || publication.envelope?.schema !== "wildz.roaming-transport.v1") {
    throw new Error("wildz_player_state_publication_invalid");
  }
  return createReceizClient().publicStore.signPublish({ ...publicationInput(publication), keyFile });
}

export function parseSignedWildzPlayerStatePublication(value: unknown, sourceUrl: string, merchantReceizId: string, keyId: string) {
  const signed = value as ReceizPublicStoreSignedPublish<JsonObject> | null;
  if (signed?.schema !== "receiz.public_store.signed_publish.v1" || signed.merchantReceizId !== merchantReceizId
    || signed.identityProof?.keyId !== keyId || signed.storeStateRecord?.schema !== "wildz.roaming-transport.v1") {
    throw new Error("wildz_player_state_publication_invalid");
  }
  const input = publicationInput({ sourceUrl, merchantReceizId, envelope: signed.storeStateRecord });
  const feed = createReceizAppStateFeed([createReceizPublicStoreStateRecord({
    sourceUrl, externalCreatorId: merchantReceizId, title: input.title, namespace: input.namespace,
    state: input.projectionState, platform: input.platform, record: input.record, data: input.data
  })], { schema: RECEIZ_PUBLIC_STORE_STATE_FEED_SCHEMA, externalCreatorId: merchantReceizId, namespace: input.namespace });
  if (signed.tenantHost !== input.tenantHost || canonicalPortableCardJson(signed.feed) !== canonicalPortableCardJson(feed)) {
    throw new Error("wildz_player_state_publication_invalid");
  }
  return signed;
}
