/// <reference lib="webworker" />

import type { ReceizKeyFile } from "@receiz/sdk";
import { createRetainedPortableVaultWriter } from "../../features/play/portable-vault-png";
import { verifyAndAdmitWildsCard } from "../../features/play/admitted-inventory";
import { createVaultWorkerDeltaReader, type VaultWorkerDelta } from "./wildz-vault-worker-state";
import type { createWildsPlayerVault, WildsPlayerVaultPayload } from "../../features/play/wilds-player-vault";
import {createWorkerWorkQueue} from "../../features/play/worker-work-queue";
import { createWildzIdentityBoundPreparedVault } from "./wildz-identity-vault-binding";

type ExportWorkerRequest = {
  id: string;
  artwork: ArrayBuffer;
  assetIds: string[];
  delta: VaultWorkerDelta;
  player: Omit<WildsPlayerVaultPayload, "playState"> | Omit<Parameters<typeof createWildsPlayerVault>[0], "playState">;
  keyFile: ReceizKeyFile;
  passphrase?: string;
};

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

const applyDelta = createVaultWorkerDeltaReader();
const vaultWriter = createRetainedPortableVaultWriter();
const enqueue=createWorkerWorkQueue();

workerScope.addEventListener("message", (event: MessageEvent<ExportWorkerRequest>) => {
  const input = event.data;
  void enqueue(async () => {
    try {
      for (const card of input.delta.cards?.changed ?? []) {
        if (!verifyAndAdmitWildsCard(card)) throw new Error("wilds_vault_cards_invalid");
      }
      const playState = applyDelta(input.delta);
      const raw = { ...input.player, playState };
      // A complete save already has the ordered inventory. Only a selection
      // needs another lookup. The writer retains admission for the whole state.
      let assets = playState.inventory;
      if (input.assetIds.length !== assets.length || !input.assetIds.every((id, i) => id === assets[i]!.id)) {
        const cards = new Map(playState.inventory.map(card => [card.id, card]));
        assets = input.assetIds.map(id => {
          const card = cards.get(id);
          if (!card) throw new Error("wildz_vault_worker_card_missing");
          return card;
        });
      }
      const { prepared, playerPayloadDigest } = vaultWriter.prepare(new Uint8Array(input.artwork), assets, raw);
      const bytes = await createWildzIdentityBoundPreparedVault({
        keyFile: input.keyFile,
        prepared,
        ...(input.passphrase !== undefined ? { passphrase: input.passphrase } : {})
      });
      workerScope.postMessage({ id: input.id, ok: true, bytes: bytes.buffer, playerPayloadDigest }, [bytes.buffer]);
    } catch (cause) {
      workerScope.postMessage({
        id: input.id,
        ok: false,
        error: cause instanceof Error ? cause.message : "wildz_identity_export_worker_failed"
      });
    }
  });
});
