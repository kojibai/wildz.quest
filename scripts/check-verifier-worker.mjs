import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

// web-worker starts a thread at its own __filename. A bundled Next chunk
// exits without ever replying to the SDK verifier. Check the serverless
// deployment traces, not only module resolution in the development tree.
const entry = realpathSync(createRequire(import.meta.url).resolve("web-worker"));
for (const route of ["document-verify", "market/claims", "wilds/wallet/bearer/claim"]) {
  const trace = resolve(".next/server/app/api", route, "route.js.nft.json");
  const { files } = JSON.parse(readFileSync(trace, "utf8"));
  if (!files.some(file => file.endsWith("web-worker/cjs/node.js")
    && realpathSync(resolve(dirname(trace), file)) === entry)) {
    throw new Error(`Missing standalone verifier worker in /api/${route}`);
  }
}
