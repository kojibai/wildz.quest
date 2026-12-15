// Run after pnpm test. This creates only a disposable local identity.
import { mkdir, writeFile } from "node:fs/promises";
import { createReceizIdentityKeyFile } from "@receiz/sdk";
import { admitLegacyCard } from "../.test-build/src/features/play/living-card-proof.js";
import { createOwnerBoundInitialPlayState } from "../.test-build/src/features/play/game-state.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { createRetainedPortableVaultWriter } from "../.test-build/src/features/play/card-export.js";
import { createWildzIdentityBoundPreparedVault } from "../.test-build/src/lib/receiz/wildz-identity-vault-binding.js";

const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "pressure-test", username: "keeper" } });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const exportedAt = "2026-09-15T00:00:00.000Z";
const initial = createOwnerBoundInitialPlayState("keeper", exportedAt);
await mkdir("tmp", { recursive: true });
for (const [mode, formId, player] of [
  ["flight", "voltray-1", { x: 6176, z: -34860 }],
  ["swim", "ledgerfox-1", { x: 4996, z: 4932 }]
]) {
  const inventory = Array.from({ length: 256 }, (_, i) => sealCollectedCard({
    formId, ownerReceizId: "keeper", encounterId: "pressure:" + i, capturedAt: exportedAt
  }));
  inventory[0] = admitLegacyCard(inventory[0], exportedAt);
  inventory[1] = initial.inventory[0];
  const { prepared } = createRetainedPortableVaultWriter().prepare(new Uint8Array(png), inventory, {
    playerId: "keeper", exportedAt,
    playState: {
      ...initial, inventory, player, siteSpace: { ...initial.siteSpace, position: { ...player, y: .8 } },
      selectedCardId: inventory[0].manifest.familyId, selectedAssetId: inventory[0].id
    },
    settings: { avatarStyle: null, movementMode: "walk", audio: {} }, personalEvents: [],
    canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: []
  });
  const bytes = await createWildzIdentityBoundPreparedVault({ prepared, keyFile });
  await writeFile("tmp/gameplay-soak-" + mode + ".png", bytes, { mode: 0o600 });
}
