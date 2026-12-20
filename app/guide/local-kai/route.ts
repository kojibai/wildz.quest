import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Build the exact, self-contained SDK example as an attachment. Opening it
// from disk keeps its local-only Kai policy and storage outside the game.
export const dynamic = "force-static";

export async function GET() {
  const bytes = await readFile(join(process.cwd(), "node_modules/@receiz/sdk/examples/kai-peer.html"));
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": 'attachment; filename="receiz-local-kai.html"',
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex"
  } });
}
