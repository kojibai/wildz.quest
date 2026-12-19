/// <reference lib="webworker" />

import { createWildzPlayerProjection, type WildzPlayerProjectionMessage } from "./wildz-player-state-projection";
import type { WildzPlayerStateSigningMessage } from "./wildz-player-state-serializer";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const project = createWildzPlayerProjection();

workerScope.addEventListener("message", async (event: MessageEvent<WildzPlayerProjectionMessage | WildzPlayerStateSigningMessage>) => {
  try {
    const message = event.data;
    if ("publication" in message) {
      const { signWildzPlayerStatePublication } = await import("../receiz/wildz-player-state-signing");
      const signed = await signWildzPlayerStatePublication(message.publication, message.actorId, message.origin, message.keyFile);
      workerScope.postMessage({ id: message.id, ok: true, body: JSON.stringify({ signedPublication: signed, part: message.publication.part }) });
    } else {
      // Encode in message order to preserve the worker's inventory/atlas deltas.
      const player = project(message);
      const body = message.keyFile
        ? await (await import("../receiz/wildz-bound-player")).encodeBoundPlayer(player,message.keyFile)
        : JSON.stringify({ player });
      workerScope.postMessage({ id: message.id, ok: true, body });
    }
  } catch (cause) {
    workerScope.postMessage({
      id: event.data.id,
      ok: false,
      error: cause instanceof Error ? cause.message : "wildz_player_state_serialization_failed"
    });
  }
});
