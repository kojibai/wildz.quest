/// <reference lib="webworker" />

import { createWorkerWorkQueue } from "../../features/play/worker-work-queue";
import { restoreWorkerInventory } from "./wildz-worker-inventory";
import { createPlayerRunWriter } from "./wildz-player-runs";
import { createWildzPlayerProjection, type WildzPlayerProjectionMessage } from "./wildz-player-state-projection";
import type { WildzPlayerStateSigningMessage } from "./wildz-player-state-serializer";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const project = createWildzPlayerProjection();
const write = createPlayerRunWriter();
const enqueue = createWorkerWorkQueue();

// Wait for each part receipt before producing another run. The window
// retains its existing owner, online and cancellation checks for every POST.
function stage(id:string, run:string, index:number) {
  return new Promise<unknown>((resolve,reject)=>{
    const {port1,port2} = new MessageChannel();
    port1.onmessage = event => { port1.close(); resolve(event.data); };
    port1.onmessageerror = () => { port1.close(); reject(Error("wildz_player_state_run_invalid")); };
    workerScope.postMessage({id,run,index},[port2]);
  });
}

workerScope.addEventListener("message", async (event: MessageEvent<WildzPlayerProjectionMessage | WildzPlayerStateSigningMessage>) => {
  try {
    const message = event.data;
    if ("publication" in message) {
      const { signWildzPlayerStatePublication } = await import("../receiz/wildz-player-state-signing");
      const signed = await signWildzPlayerStatePublication(message.publication, message.actorId, message.origin, message.keyFile);
      workerScope.postMessage({ id: message.id, ok: true, body: JSON.stringify({ signedPublication: signed, part: message.publication.part }) });
    } else {
      // Serialize projections, but allow signing replies to pass during a
      // staged write. The write itself can be waiting on such a signature.
      await enqueue(async () => {
        if (message.keyFile && !message.inventoryDelta && !message.reuseInventory) {
          await restoreWorkerInventory({keyId:message.keyFile.keyId, actorId:message.input.playerId},message.input.playState.inventory,undefined,message.input.playState);
        }
        const player = project(message);
        if (message.resetRuns) write.clear();
        const bound = message.keyFile
          ? await (await import("../receiz/wildz-bound-player")).bindWildzPlayer(player,message.keyFile)
          : null;
        const body = bound && message.incremental
          ? await write(bound,JSON.stringify([player.playerId,bound.binding.keyId]),(run,index)=>stage(message.id,run,index))
          : JSON.stringify(bound ?? {player});
        workerScope.postMessage({ id: message.id, ok: true, body });
      });
    }
  } catch (cause) {
    workerScope.postMessage({
      id: event.data.id,
      ok: false,
      error: cause instanceof Error ? cause.message : "wildz_player_state_serialization_failed"
    });
  }
});
