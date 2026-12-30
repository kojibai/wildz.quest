// Public build discovery for an already-open, possibly older app shell.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ manifest: process.env.NEXT_PUBLIC_WILDZ_SHELL_ASSET_MANIFEST });
}
