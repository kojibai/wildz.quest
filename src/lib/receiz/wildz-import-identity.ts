import {
  projectReceizIdentityAccount,
  readReceizIdentityArtifact,
  type ReceizIdentityAccountProjection,
  type ReceizKeyFile,
} from "@receiz/sdk";
import { pinPlainProofData } from "../../features/play/immutable-proof-data";

// Only the importer's own SDK read can populate this map. A different
// key file, even one with the same ID, must go through the SDK again.
const projections = new WeakMap<ReceizKeyFile, ReceizIdentityAccountProjection>();

export async function readImportIdentity(bytes: Uint8Array) {
  const keyFile = await readReceizIdentityArtifact(bytes);
  const projection = await projectReceizIdentityAccount(keyFile);
  if (pinPlainProofData(keyFile) && pinPlainProofData(projection)) projections.set(keyFile, projection);
  return { keyFile, projection };
}

export async function projectImportIdentity(keyFile: ReceizKeyFile) {
  return projections.get(keyFile) ?? projectReceizIdentityAccount(keyFile);
}
