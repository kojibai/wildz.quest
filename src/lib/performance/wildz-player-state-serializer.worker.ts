/// <reference lib="webworker" />

import { createWildzPlayerProjectionEncoder, type WildzPlayerProjectionMessage } from "./wildz-player-state-projection";
import type { WildzPlayerStateSigningMessage } from "./wildz-player-state-serializer";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const encode = createWildzPlayerProjectionEncoder();

workerScope.addEventListener("message", async (event: MessageEvent<WildzPlayerProjectionMessage | WildzPlayerStateSigningMessage>) => {
  try {
    const message = event.data;
    if ("publication" in message) {
      const { signWildzPlayerStatePublication } = await import("../receiz/wildz-player-state-signing");
      const signed = await signWildzPlayerStatePublication(message.publication, message.actorId, message.origin, message.keyFile);
      workerScope.postMessage({ id: message.id, ok: true, body: JSON.stringify({ signedPublication: signed, part: message.publication.part }) });
    } else workerScope.postMessage({ id: message.id, ok: true, body: encode(message) });
  } catch (cause) {
    workerScope.postMessage({
      id: event.data.id,
      ok: false,
      error: cause instanceof Error ? cause.message : "wildz_player_state_serialization_failed"
    });
  }
});
