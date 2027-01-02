import type { ReceizKeyFile } from "@receiz/sdk";

// Shared by the public publishers, including independent card and player
// workers. Never exclude a real owner by the public username alone.
export function assertWildzPublicationIdentity(keyFile: ReceizKeyFile) {
  const seat = /^pressure-test(?:-([0-9]+))?$/.exec(keyFile.owner.uid ?? "");
  if (seat && keyFile.owner.username === "keeper" + (seat[1] ?? "")) {
    throw new Error("wildz_local_fixture_publication_disabled");
  }
}
